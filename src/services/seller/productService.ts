import type { InferType } from 'yup';
import { Op, literal } from 'sequelize';
import { Product } from '../../models/Product';
import { Category } from '../../models/Category';
import { ProductVariant } from '../../models/ProductVariant';
import { SellerProfile } from '../../models/SellerProfile';
import { Review } from '../../models/Review';
import { User } from '../../models/User';
import type { createProductSchema, updateProductSchema } from '../../validation/seller/productSchemas';
import type { AttributeField } from '../../types';
import { normalizeImageKey, commitImages } from '../../utils/imageStorage';
import { normalizeFreeTextAttributes } from '../../utils/attributeDisplay';
import { recordPurchase } from './purchaseService';
import { cancelPendingBoosts, completeLiveBoosts, hasLiveBoost } from './boostGuards';
import { assertCanAdd, consumeGroupUnits, consumeUnit, notifyLimitThreshold, type LimitUsage } from './productLimitService';
import { newGroupLabels } from '../../utils/variantGroups';
import sequelize from '../../config/database';

type CreateProductInput = InferType<typeof createProductSchema>;
type UpdateProductInput = InferType<typeof updateProductSchema>;

function validateAttributes(
  attributes: Record<string, unknown>,
  schema: AttributeField[],
  skipVariantFields = false,
): void {
  const errors: string[] = [];

  for (const field of schema) {
    if (skipVariantFields && field.isVariant) continue;

    const value = attributes[field.key];
    const isEmpty = value === undefined || value === null || value === '' ||
      (Array.isArray(value) && value.length === 0);

    if (field.required && isEmpty) {
      errors.push(`${field.label} is required`);
      continue;
    }

    if (!isEmpty && field.options && field.options.length > 0) {
      const allowed = field.options.map(o => o.value);
      if (field.type === 'multiselect' || field.type === 'color') {
        const values = Array.isArray(value) ? value : [value];
        const invalid = (values as string[]).filter(v => !allowed.includes(v));
        if (invalid.length > 0) {
          errors.push(`${field.label} contains invalid option(s): ${invalid.join(', ')}`);
        }
      } else if (field.type === 'select') {
        // A variant select arrives as [value] (or [[values]] for a stock-dependent
        // field) from the product form — normalise to a flat list before checking.
        const values = (Array.isArray(value) ? value : [value])
          .map(v => (Array.isArray(v) ? v[0] : v));
        if (values.some(v => !allowed.includes(v as string))) {
          errors.push(`${field.label} must be one of: ${allowed.join(', ')}`);
        }
      }
    }
  }

  if (errors.length > 0) {
    throw Object.assign(new Error(errors.join('; ')), { status: 422 });
  }
}

async function requireOwnProduct(sellerId: string, productId: string): Promise<Product> {
  const product = await Product.findOne({ where: { id: productId, sellerId } });
  if (!product) {
    throw Object.assign(new Error('Product not found'), { status: 404 });
  }
  return product;
}

export async function createProduct(
  sellerId: string,
  data: CreateProductInput,
): Promise<Product> {
  const profile = await SellerProfile.findOne({ where: { userId: sellerId } });
  const assignedIds: number[] = (profile?.categoryIds as number[] | null) ?? [];
  if (!assignedIds.includes(data.categoryId)) {
    throw Object.assign(new Error('Category not assigned to your profile'), { status: 403 });
  }

  const category = await Category.findByPk(data.categoryId);
  if (!category || !category.isActive) {
    throw Object.assign(new Error('Category not found'), { status: 404 });
  }

  const schema = (category.attributeSchema as AttributeField[]) ?? [];
  if (schema.length > 0) {
    validateAttributes(data.attributes as Record<string, unknown> ?? {}, schema);
  }
  const normalizedAttributes = normalizeFreeTextAttributes(data.attributes as Record<string, unknown> ?? {}, schema);

  const hasRows = Array.isArray(data.rows) && data.rows.length > 0;
  const variantStock = hasRows
    ? data.rows!.reduce((sum, row) => sum + row.stock, 0)
    : undefined;

  // Rows normally share one group (they differ only in the stock-dependent value).
  await assertCanAdd(sellerId, category, hasRows
    ? newGroupLabels(schema, data.rows!.map(r => ({ ...normalizedAttributes, ...(r.attributes as Record<string, unknown>) })), []).length
    : 1);

  const committedImages = await commitImages((data.images ?? []).map(normalizeImageKey));

  let limitUsage: LimitUsage | null = null;
  const product = await sequelize.transaction(async (t) => {
    const created = await Product.create({
      sellerId,
      categoryId:    data.categoryId,
      brandId:       data.brandId ?? null,
      name:          data.name,
      description:   data.description,
      sellingPrice:  data.sellingPrice,
      mrp:           data.mrp ?? null,
      costPrice:     data.costPrice ?? null,
      stock:         variantStock ?? data.stock ?? 0,
      images:        committedImages,
      attributes:    normalizedAttributes,
      pickupAddress: data.pickupAddress ?? null,
      pickupLat:     data.pickupLat ?? null,
      pickupLong:    data.pickupLong ?? null,
    }, { transaction: t });

    if (hasRows) {
      // Extract non-SD variant attrs from the top-level attributes so the backend
      // can merge them into each row (rows only carry the SD-specific value).
      const sdKeys = new Set(schema.filter(f => f.isVariant && f.isStockDependent).map(f => f.key));
      const topAttrs = normalizedAttributes;
      const sharedAttrs: Record<string, string> = {};
      for (const field of schema) {
        if (!field.isVariant || sdKeys.has(field.key)) continue;
        const val = topAttrs[field.key];
        if (Array.isArray(val) && val.length === 1) sharedAttrs[field.key] = String(val[0]);
        else if (typeof val === 'string' && val)    sharedAttrs[field.key] = val;
      }

      const images = committedImages;
      const variants = data.rows!.map(row => ({
        productId:    created.id,
        attributes:   normalizeFreeTextAttributes(
          { ...sharedAttrs, ...(row.attributes as Record<string, string>) },
          schema,
        ),
        images,
        stock:        row.stock,
        sellingPrice: data.sellingPrice,
        mrp:          data.mrp ?? null,
        isActive:     true,
      }));
      const createdVariants = await ProductVariant.bulkCreate(variants, { transaction: t, returning: true });
      limitUsage = await consumeGroupUnits(
        t,
        { sellerId, category, productId: created.id, productName: created.name },
        newGroupLabels(schema, variants.map(v => v.attributes as Record<string, unknown>), []),
      );

      for (const variant of createdVariants) {
        await recordPurchase({
          sellerId,
          productId:   created.id,
          variantId:   variant.id,
          quantity:    variant.stock,
          stockBefore: 0,
          stockAfter:  variant.stock,
          productName: created.name,
          variantInfo: variant.attributes as Record<string, unknown>,
          costPriceAtPurchase: created.costPrice,
        }, t);
      }
    } else {
      limitUsage = await consumeUnit(t, {
        sellerId,
        category,
        productId:   created.id,
        productName: created.name,
        groupLabel:  null,
        reason:      'product',
      });
      await recordPurchase({
        sellerId,
        productId:   created.id,
        variantId:   null,
        quantity:    created.stock,
        stockBefore: 0,
        stockAfter:  created.stock,
        productName: created.name,
        variantInfo: null,
        costPriceAtPurchase: created.costPrice,
      }, t);
    }

    return created;
  });
  notifyLimitThreshold(limitUsage);

  const reloaded = await product.reload({ include: [{ model: Category, attributes: ['id', 'name', 'slug', 'attributeSchema'] }] });
  reloaded.setDataValue('hasVariants', hasRows);
  return reloaded;
}

type ProductFilter = 'all' | 'visible' | 'hidden' | 'active';
type ProductSortBy =
  | 'sort_newest'
  | 'sort_price_high_low'
  | 'sort_price_low_high'
  | 'sort_most_wishlisted'
  | 'sort_top_rated'
  | 'sort_stock_high_low'
  | 'sort_stock_low_high'
  | 'sort_visible_first'
  | 'sort_hidden_first'
  | 'sort_name_az';

const WISHLIST_COUNT_SQL = '(SELECT COUNT(*)::int FROM wishlists WHERE product_id = "Product".id)';
const REVIEW_COUNT_SQL = '(SELECT COUNT(*)::int FROM reviews WHERE product_id = "Product".id)';
const AVG_RATING_SQL = '(SELECT COALESCE(AVG(rating), 0) FROM reviews WHERE product_id = "Product".id)';
const TOP_SCORE_SQL = `(${WISHLIST_COUNT_SQL} + (${AVG_RATING_SQL} * ${REVIEW_COUNT_SQL}))`;

function resolveOrder(sortBy: ProductSortBy): [ReturnType<typeof literal> | string, string][] {
  switch (sortBy) {
    case 'sort_price_high_low':  return [['sellingPrice', 'DESC']];
    case 'sort_price_low_high':  return [['sellingPrice', 'ASC']];
    case 'sort_stock_high_low':  return [['stock', 'DESC']];
    case 'sort_stock_low_high':  return [['stock', 'ASC']];
    case 'sort_visible_first':   return [['isActive', 'DESC'], ['createdAt', 'DESC']];
    case 'sort_hidden_first':    return [['isActive', 'ASC'], ['createdAt', 'DESC']];
    case 'sort_name_az':         return [['name', 'ASC']];
    case 'sort_most_wishlisted': return [[literal(WISHLIST_COUNT_SQL), 'DESC'], ['createdAt', 'DESC']];
    case 'sort_top_rated':       return [[literal(AVG_RATING_SQL), 'DESC'], [literal(REVIEW_COUNT_SQL), 'DESC'], ['createdAt', 'DESC']];
    default:                     return [['createdAt', 'DESC']];
  }
}

export async function getSellerProducts(
  sellerId: string,
  page: number,
  limit: number,
  filter: ProductFilter = 'all',
  sortBy: ProductSortBy = 'sort_newest',
): Promise<{ rows: Product[]; count: number }> {
  const where: Record<string, unknown> = { sellerId };
  if (filter === 'visible') where.isActive = true;
  if (filter === 'hidden')  where.isActive = false;
  if (filter === 'active')  where.stock = { [Op.gte]: 1 };

  return Product.findAndCountAll({
    where,
    attributes: {
      include: [
        [
          literal('(SELECT COUNT(*)::int FROM product_variants WHERE product_id = "Product".id)'),
          'variantCount',
        ],
        [
          literal('(SELECT COUNT(*)::int FROM product_variants WHERE product_id = "Product".id AND is_active = true)'),
          'activeVariantCount',
        ],
        [
          literal(`EXISTS (SELECT 1 FROM product_boosts WHERE product_id = "Product".id AND status = 'active' AND payment_status = 'paid')`),
          'isBoosted',
        ],
        [literal(AVG_RATING_SQL), 'avgRating'],
        [literal(REVIEW_COUNT_SQL), 'reviewCount'],
      ],
    },
    include: [{ model: Category, attributes: ['id', 'name', 'slug', 'attributeSchema'] }],
    order: resolveOrder(sortBy),
    limit,
    offset: (page - 1) * limit,
  });
}

export async function getTopProducts(sellerId: string, limit: number): Promise<Product[]> {
  return Product.findAll({
    where: { sellerId },
    attributes: {
      include: [
        [literal(WISHLIST_COUNT_SQL), 'wishlistCount'],
        [literal(REVIEW_COUNT_SQL), 'reviewCount'],
        [literal(AVG_RATING_SQL), 'avgRating'],
      ],
    },
    order: [[literal(TOP_SCORE_SQL), 'DESC'], ['createdAt', 'DESC']],
    limit,
  });
}

const VIEW_COUNT_SQL = '(SELECT COUNT(*)::int FROM product_views WHERE product_id = "Product".id)';

export async function getSellerProduct(sellerId: string, productId: string): Promise<Product> {
  const product = await Product.findOne({
    where: { id: productId, sellerId },
    attributes: {
      include: [
        [literal(VIEW_COUNT_SQL), 'viewCount'],
        [literal(AVG_RATING_SQL), 'avgRating'],
        [literal(REVIEW_COUNT_SQL), 'reviewCount'],
        [literal(WISHLIST_COUNT_SQL), 'wishlistCount'],
      ],
    },
    include: [
      { model: Category, attributes: ['id', 'name', 'slug', 'attributeSchema'] },
      { model: ProductVariant, attributes: ['id', 'isActive'] },
    ],
  });
  if (!product) {
    throw Object.assign(new Error('Product not found'), { status: 404 });
  }
  product.setDataValue('hasVariants', (product.variants?.length ?? 0) > 0);
  product.setDataValue('activeVariantCount', (product.variants ?? []).filter(v => v.isActive).length);
  return product;
}

export async function getSellerProductReviews(
  sellerId: string,
  productId: string,
  page: number,
  limit: number,
): Promise<{ rows: Review[]; count: number; avgRating: number; reviewCount: number }> {
  await requireOwnProduct(sellerId, productId);

  const [{ rows, count }, agg] = await Promise.all([
    Review.findAndCountAll({
      where: { productId },
      include: [{ model: User, as: 'customer', attributes: ['id', 'fullName', 'profileImage'] }],
      order: [['createdAt', 'DESC']],
      limit,
      offset: (page - 1) * limit,
    }),
    Review.findOne({
      where: { productId },
      attributes: [
        [literal('COALESCE(AVG(rating), 0)'), 'avgRating'],
        [literal('COUNT(*)::int'), 'reviewCount'],
      ],
      raw: true,
    }) as unknown as Promise<{ avgRating: string; reviewCount: number } | null>,
  ]);

  return {
    rows,
    count,
    avgRating: Number(agg?.avgRating ?? 0),
    reviewCount: agg?.reviewCount ?? 0,
  };
}

export async function updateSellerProduct(
  sellerId: string,
  productId: string,
  data: UpdateProductInput,
): Promise<Product> {
  const product = await requireOwnProduct(sellerId, productId);

  const category = await Category.findByPk(product.categoryId);
  if (!category || !category.isActive) {
    throw Object.assign(new Error('Category not found'), { status: 404 });
  }

  const hasVariants = await ProductVariant.count({ where: { productId: product.id } }) > 0;

  const schema = (category.attributeSchema as AttributeField[]) ?? [];
  const variantKeys = new Set(schema.filter(f => f.isVariant).map(f => f.key));
  const existingAttrs = (product.attributes as Record<string, unknown>) ?? {};

  let mergedAttributes: Record<string, unknown> = existingAttrs;
  if (data.attributes !== undefined) {
    mergedAttributes = { ...existingAttrs };
    for (const [key, val] of Object.entries(data.attributes as Record<string, unknown>)) {
      // Once a product has its own variant rows, variant attributes live on the
      // variants, not the product — ignore them here. Before that, they're stored
      // on the product itself (same as on create) so required checks can see them.
      if (!hasVariants || !variantKeys.has(key)) mergedAttributes[key] = val;
    }
  }

  if (schema.length > 0) {
    validateAttributes(mergedAttributes, schema, hasVariants);
  }
  mergedAttributes = normalizeFreeTextAttributes(mergedAttributes, schema);

  const stockBefore = product.stock;
  const stockDelta = !hasVariants && data.stock !== undefined ? data.stock - stockBefore : 0;

  await product.update({
    ...(data.brandId       !== undefined && { brandId:       data.brandId }),
    ...(data.name          !== undefined && { name:          data.name }),
    ...(data.description   !== undefined && { description:   data.description }),
    ...(data.sellingPrice  !== undefined && { sellingPrice:  data.sellingPrice }),
    ...(data.mrp           !== undefined && { mrp:           data.mrp }),
    ...(data.costPrice     !== undefined && { costPrice:     data.costPrice }),

    ...(!hasVariants && data.stock !== undefined && { stock: data.stock }),
    ...(data.images        !== undefined && { images:        await commitImages(data.images.map(normalizeImageKey)) }),
    ...(data.attributes    !== undefined && { attributes:    mergedAttributes }),
    ...(data.pickupAddress !== undefined && { pickupAddress: data.pickupAddress }),
    ...(data.pickupLat     !== undefined && { pickupLat:     data.pickupLat }),
    ...(data.pickupLong    !== undefined && { pickupLong:    data.pickupLong }),
  });

  if (stockDelta !== 0) {
    await recordPurchase({
      sellerId,
      productId:   product.id,
      variantId:   null,
      quantity:    stockDelta,
      stockBefore,
      stockAfter:  product.stock,
      productName: product.name,
      variantInfo: null,
      costPriceAtPurchase: product.costPrice,
    });
  }

  const reloaded = await product.reload({ include: [{ model: Category, attributes: ['id', 'name', 'slug', 'attributeSchema'] }] });
  reloaded.setDataValue('hasVariants', hasVariants);
  return reloaded;
}

export const BOOST_ENDS_ON_PRODUCT_HIDE_MESSAGE =
  "The product is boosted, hiding it will end the product's promotion. Are you sure you want to hide it?";
export const BOOST_ENDS_ON_PRODUCT_DELETE_MESSAGE =
  "The product is boosted, deletion will end the product's promotion. Are you sure you want to delete it?";

// Older app builds don't send endBoost, so they get a 409 instead of silently ending a paid boost.
async function assertBoostEndConfirmed(productId: string, endBoost: boolean, message: string): Promise<void> {
  if (!endBoost && await hasLiveBoost(productId)) {
    throw Object.assign(new Error(message), { status: 409 });
  }
}

export async function toggleSellerProduct(
  sellerId: string,
  productId: string,
  endBoost: boolean,
): Promise<{ product: Product; cancelledBoosts: number; endedBoosts: number }> {
  const product = await requireOwnProduct(sellerId, productId);
  if (!product.isActive) {
    await product.update({ isActive: true });
    return { product, cancelledBoosts: 0, endedBoosts: 0 };
  }

  await assertBoostEndConfirmed(productId, endBoost, BOOST_ENDS_ON_PRODUCT_HIDE_MESSAGE);
  const { cancelledBoosts, endedBoosts } = await sequelize.transaction(async (t) => {
    const ended = await completeLiveBoosts({ productId }, t);
    const cancelled = await cancelPendingBoosts({ productId }, t);
    await product.update({ isActive: false }, { transaction: t });
    return { cancelledBoosts: cancelled, endedBoosts: ended };
  });
  return { product, cancelledBoosts, endedBoosts };
}

export async function deleteSellerProduct(
  sellerId: string,
  productId: string,
  endBoost: boolean,
): Promise<{ cancelledBoosts: number; endedBoosts: number }> {
  const product = await requireOwnProduct(sellerId, productId);
  await assertBoostEndConfirmed(productId, endBoost, BOOST_ENDS_ON_PRODUCT_DELETE_MESSAGE);

  return sequelize.transaction(async (t) => {
    // Must run before destroy: product_id is ON DELETE SET NULL, so afterwards the rows can't be matched.
    const endedBoosts = await completeLiveBoosts({ productId }, t);
    const cancelledBoosts = await cancelPendingBoosts({ productId }, t);
    await recordPurchase({
      sellerId,
      productId:   product.id,
      variantId:   null,
      quantity:    -product.stock,
      stockBefore: product.stock,
      stockAfter:  0,
      productName: product.name,
      variantInfo: null,
      costPriceAtPurchase: product.costPrice,
    }, t);

    await product.destroy({ transaction: t });
    return { cancelledBoosts, endedBoosts };
  });
}
