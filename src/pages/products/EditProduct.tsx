import { useCallback, useEffect, useRef, useState, type JSX, type ChangeEvent } from 'react';
import { useNavigate, useParams, useBlocker } from 'react-router-dom';
import { useFormik, type FormikHelpers } from 'formik';
import { ArrowLeft, Camera, X, Plus, Loader2, ChevronDown, ChevronRight, Eye, Star, Info } from 'lucide-react';
import {
  getProfile, getSellerProduct, updateProduct, uploadProductImage, createVariant, getProductReviews, getProductLimits, getSettings,
} from '../../services/sellerService';
import { editProductSchema, editProductSchemaSkipStock, type AddProductFormValues } from '../../validation/productSchemas';
import { useToast } from '../../hooks/useToast';
import { ApiError } from '../../lib/axios';
import { resolveImage, validateImageFile } from '../../lib/imageUtils';
import { normalizeAttrValues, buildRequiredAttrErrors, type AttrValue } from '../../lib/attributeUtils';
import { inputCls } from '../../lib/classUtils';
import { toTitleCase } from '../../lib/textFormat';
import { MAX_SECONDARY_IMAGES } from '../../constants';
import {
  generateCombinations, getCombinationKey, hasStockDependentAttr, carryOverComboStocks,
  buildProductVariantAttrs, validateComboStocks, type VariantSelections,
} from '../../lib/variantUtils';
import FormField from '../../components/ui/FormField';
import AttrInput from '../../components/ui/AttrInput';
import ConfirmLeaveModal from '../../components/ui/ConfirmLeaveModal';
import type { SellerCategory, AttributeField, AttributeFieldOption, ProductReview, CategoryLimit, BrandOption } from '../../types';
import { formatDate } from '../../lib/dateFormat';

const EMPTY_VALUES: AddProductFormValues = {
  name: '', description: '', categoryId: 0, brandId: null, sellingPrice: '', mrp: '', costPrice: '', stock: '',
};

const REVIEWS_PAGE_SIZE = 10;

function limitNote(hasVariantFields: boolean, remaining: number): string {
  if (!hasVariantFields) return 'Editing this product doesn\'t use any.';
  return remaining > 0
    ? 'Each new variant group uses 1 permanently — deleting it later won\'t restore it.'
    : 'New variant groups can\'t be added until your limit is increased.';
}

export default function EditProduct(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();

  const [pageLoading, setPageLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [categories, setCategories] = useState<SellerCategory[]>([]);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [categoryLimit, setCategoryLimit] = useState<CategoryLimit | null>(null);
  const [primaryImage, setPrimaryImage] = useState<string | null>(null);
  const [primaryImageError, setPrimaryImageError] = useState<string | null>(null);
  const [secondaryImages, setSecondaryImages] = useState<string[]>([]);
  const [secondaryImageError, setSecondaryImageError] = useState<string | null>(null);
  const [isReplacingPrimary, setIsReplacingPrimary] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [attributeSchema, setAttributeSchema] = useState<AttributeField[]>([]);
  const [attributes, setAttributes] = useState<Record<string, AttrValue>>({});
  const [attrErrors, setAttrErrors] = useState<Record<string, string>>({});
  const [initialValues, setInitialValues] = useState<AddProductFormValues>(EMPTY_VALUES);
  const [hasVariants, setHasVariants] = useState(false);
  const [variantCount, setVariantCount] = useState(0);
  const [viewCount, setViewCount] = useState(0);
  const [variantSelections, setVariantSelections] = useState<VariantSelections>({});
  const [comboStocks, setComboStocks] = useState<Record<string, string>>({});
  const [comboStockErrors, setComboStockErrors] = useState<Record<string, string>>({});
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewSummary, setReviewSummary] = useState({ avgRating: 0, reviewCount: 0 });
  const [reviewsTotal, setReviewsTotal] = useState(0);
  const [reviewsPage, setReviewsPage] = useState(1);
  const [reviewsLoading, setReviewsLoading] = useState(true);

  const initialPrimaryImageRef = useRef<string | null>(null);
  const initialSecondaryImagesRef = useRef<string[]>([]);
  const initialAttributesRef = useRef<Record<string, AttrValue>>({});

  const variantFields = attributeSchema.filter(f => f.isVariant === true);
  const nonVariantFields = attributeSchema.filter(f => !f.isVariant);
  const stockDependent = hasStockDependentAttr(variantFields);
  const combinations = generateCombinations(variantFields, variantSelections);
  const visibleAttributeFields = attributeSchema.filter(f => !f.isVariant || !hasVariants);
  const usesComboStock = !hasVariants && stockDependent && combinations.length > 0;
  const stockNotEditable = hasVariants || usesComboStock;
  const sdFields = variantFields.filter(f => f.isStockDependent === true);
  const firstSdField = sdFields.at(0);

  useEffect(() => {
    async function load(): Promise<void> {
      try {
        const [{ product }, profileData, limitData, settingsData] = await Promise.all([
          getSellerProduct(id!),
          getProfile(),
          // the notice is informational — the server still enforces limits on submit
          getProductLimits().catch(() => null),
          getSettings().catch(() => null),
        ]);
        setCategories(profileData.profile.categories);
        setBrands(settingsData?.brandList ?? []);
        setCategoryLimit(limitData?.limits.find(l => l.categoryId === product.categoryId) ?? null);
        const allImages = product.images ?? [];
        const primary = allImages[0] ?? null;
        const secondary = allImages.slice(1, 1 + MAX_SECONDARY_IMAGES);
        setPrimaryImage(primary);
        setSecondaryImages(secondary);
        initialPrimaryImageRef.current = primary;
        initialSecondaryImagesRef.current = secondary;
        const count = product.variants?.length ?? 0;
        setHasVariants(count > 0);
        setVariantCount(count);
        setViewCount(product.viewCount ?? 0);
        const schema = product.category?.attributeSchema ?? [];
        setAttributeSchema(schema);
        const normalizedAttrs = normalizeAttrValues(product.attributes ?? {}, schema);
        setAttributes(normalizedAttrs);
        initialAttributesRef.current = normalizedAttrs;
        setAttrErrors({});
        setInitialValues({
          name:         product.name,
          description:  product.description ?? '',
          categoryId:   product.categoryId,
          brandId:      product.brandId ?? null,
          sellingPrice: String(product.sellingPrice),
          mrp:          product.mrp      != null ? String(product.mrp)      : '',
          costPrice:    product.costPrice != null ? String(product.costPrice) : '',
          stock:        String(product.stock),
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          toast.error(err instanceof ApiError ? err.message : 'Failed to load product');
          navigate('/products');
        }
      } finally {
        setPageLoading(false);
      }
    }
    void load();
  }, [id]); // toast and navigate are stable

  async function loadReviews(page: number): Promise<void> {
    try {
      const res = await getProductReviews(id!, { page, limit: REVIEWS_PAGE_SIZE });
      setReviewSummary(res.summary);
      setReviewsTotal(res.total);
      setReviews(prev => (page === 1 ? res.reviews : [...prev, ...res.reviews]));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to load reviews');
    } finally {
      setReviewsLoading(false);
    }
  }

  useEffect(() => {
    if (!id) return;
    setReviewsLoading(true);
    setReviewsPage(1);
    void loadReviews(1);
  }, [id]); // toast is stable

  function handleLoadMoreReviews(): void {
    const next = reviewsPage + 1;
    setReviewsPage(next);
    void loadReviews(next);
  }

  const form = useFormik<AddProductFormValues>({
    initialValues,
    enableReinitialize: true,
    validationSchema: stockNotEditable ? editProductSchemaSkipStock : editProductSchema,
    validateOnBlur: true,
    validateOnChange: false,
    onSubmit: handleSubmit,
  });

  function computeDirty(): boolean {
    if (form.dirty) return true;
    if (primaryImage !== initialPrimaryImageRef.current) return true;
    if (JSON.stringify(secondaryImages) !== JSON.stringify(initialSecondaryImagesRef.current)) return true;
    if (JSON.stringify(attributes) !== JSON.stringify(initialAttributesRef.current)) return true;
    if (Object.values(variantSelections).some(v => Array.isArray(v) ? v.length > 0 : !!v)) return true;
    if (Object.keys(comboStocks).length > 0) return true;
    return false;
  }

  // Kept in sync after every render so the blocker (and the save flow, which
  // flips it off imperatively right before its own navigate) always reads the
  // latest dirty state without waiting on a re-render.
  const dirtyRef = useRef(false);
  useEffect(() => {
    dirtyRef.current = computeDirty();
  });

  // A stable function form (rather than a boolean re-passed each render) so the
  // blocker is registered with the router once and evaluates dirtyRef.current
  // fresh at the moment of every navigation attempt — sidebar/bottom-nav links,
  // programmatic navigate() calls, and browser back/forward alike.
  const blocker = useBlocker(useCallback(() => dirtyRef.current, []));

  function confirmLeave(): void {
    blocker.proceed?.();
  }

  function cancelLeave(): void {
    blocker.reset?.();
  }

  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent): void {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  function clearAttrError(key: string): void {
    setAttrErrors(prev => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function setVariantSelection(key: string, value: string | string[]): void {
    const nextSelections: VariantSelections = { ...variantSelections, [key]: value };
    setVariantSelections(nextSelections);
    clearAttrError(key);
    const nextCombinations = generateCombinations(variantFields, nextSelections);
    setComboStocks(prev => carryOverComboStocks(prev, combinations, nextCombinations, sdFields));
    setComboStockErrors({});
  }

  function setComboStock(key: string, value: string): void {
    setComboStocks(prev => ({ ...prev, [key]: value }));
    setComboStockErrors(prev => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function handlePrimaryReplace(file: File): Promise<void> {
    setIsReplacingPrimary(true);
    try {
      const { url } = await uploadProductImage(file);
      setPrimaryImage(url);
      setPrimaryImageError(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to upload image');
    } finally {
      setIsReplacingPrimary(false);
    }
  }

  function handlePrimaryChange(e: ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const invalid = validateImageFile(file);
    if (invalid) {
      setPrimaryImageError(invalid);
      return;
    }
    void handlePrimaryReplace(file);
  }

  async function handleSecondaryUpload(file: File): Promise<void> {
    setIsUploading(true);
    try {
      const { url } = await uploadProductImage(file);
      setSecondaryImages(prev => [...prev, url]);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to upload image');
    } finally {
      setIsUploading(false);
    }
  }

  function handleSecondaryChange(e: ChangeEvent<HTMLInputElement>): void {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    const slots = MAX_SECONDARY_IMAGES - secondaryImages.length;
    const toUpload = files.slice(0, slots);
    const invalidMessages: string[] = [];
    for (const f of toUpload) {
      const invalid = validateImageFile(f);
      if (invalid) {
        invalidMessages.push(`${f.name}: ${invalid}`);
        continue;
      }
      void handleSecondaryUpload(f);
    }
    setSecondaryImageError(invalidMessages.length > 0 ? invalidMessages.join('; ') : null);
  }

  function setAttr(key: string, value: AttrValue): void {
    setAttributes(prev => ({ ...prev, [key]: value }));
    clearAttrError(key);
  }

  function collectAttrErrors(): Record<string, string> {
    // Variant options aren't editable once a product has its own variant rows —
    // skip their required check here, they're enforced on the Variants page.
    const attrCheck: Record<string, unknown> = {
      ...attributes,
      ...buildProductVariantAttrs(variantFields, variantSelections),
    };
    return buildRequiredAttrErrors(attributeSchema, attrCheck, hasVariants);
  }

  function handleSaveClick(): void {
    // Surface image/attribute/combo-stock errors on the same click that triggers
    // Formik validation, so all errors show together rather than one submit apart.
    setPrimaryImageError(primaryImage ? null : 'Primary image is required');
    setAttrErrors(collectAttrErrors());
    if (usesComboStock) {
      setComboStockErrors(validateComboStocks(combinations, comboStocks));
    }
    void form.submitForm();
  }

  async function handleSubmit(
    values: AddProductFormValues,
    helpers: FormikHelpers<AddProductFormValues>,
  ): Promise<void> {
    if (!primaryImage) {
      setPrimaryImageError('Primary image is required');
      helpers.setSubmitting(false);
      return;
    }

    const hasCombinations = !hasVariants && combinations.length > 0;
    const usePerComboStock = hasCombinations && stockDependent;
    const nonVariantAttrs = Object.fromEntries(
      nonVariantFields.flatMap(f => f.key in attributes ? [[f.key, attributes[f.key]]] : []),
    );
    const productAttrs: Record<string, unknown> = {
      ...nonVariantAttrs,
      ...(hasCombinations ? buildProductVariantAttrs(variantFields, variantSelections) : {}),
    };

    const nextAttrErrors = collectAttrErrors();
    setAttrErrors(nextAttrErrors);
    if (Object.keys(nextAttrErrors).length > 0) {
      helpers.setSubmitting(false);
      return;
    }

    if (usePerComboStock) {
      const nextComboStockErrors = validateComboStocks(combinations, comboStocks);
      setComboStockErrors(nextComboStockErrors);
      if (Object.keys(nextComboStockErrors).length > 0) {
        helpers.setSubmitting(false);
        return;
      }
    }

    try {
      await updateProduct(id!, {
        name:         values.name,
        description:  values.description,
        brandId:      values.brandId,
        sellingPrice: Number(values.sellingPrice),
        mrp:          values.mrp      ? Number(values.mrp)      : undefined,
        costPrice:    Number(values.costPrice),
        ...(hasVariants || usePerComboStock ? {} : { stock: Number(values.stock) }),
        images:       [primaryImage, ...secondaryImages],
        attributes:   productAttrs,
      });

      if (hasCombinations) {
        const sellingPrice = Number(values.sellingPrice);
        const mrp = values.mrp ? Number(values.mrp) : undefined;
        await Promise.all(combinations.map(combo => {
          const key = getCombinationKey(combo);
          return createVariant(id!, {
            attributes:   combo,
            images:       [primaryImage, ...secondaryImages],
            sellingPrice,
            ...(mrp !== undefined ? { mrp } : {}),
            stock:        usePerComboStock ? Number(comboStocks[key] ?? 0) : 0,
          });
        }));
      }

      toast.success('Product updated successfully.');
      dirtyRef.current = false;
      navigate(hasVariants || hasCombinations ? `/products/${id}/variants` : '/products');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update product';
      helpers.setStatus(msg);
      toast.error(msg);
    }
  }

  /* ── Not found ── */
  if (!pageLoading && notFound) {
    return (
      <div className="min-h-screen bg-gray-100 flex flex-col items-center justify-center gap-4 p-8">
        <p className="text-gray-500 text-sm font-medium">Product not found</p>
        <button
          onClick={() => navigate('/products')}
          className="text-sm font-semibold text-teal-600 hover:text-teal-700"
        >
          ← Back to Products
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 pb-28">
      {/* Teal header */}
      <div
        className="px-5 md:px-8 pt-8 pb-6 flex items-center gap-4"
        style={{
          background: 'linear-gradient(150deg, #26B8B2 0%, #1A9E98 45%, #14817C 100%)',
          borderRadius: '0 0 28px 28px',
        }}
      >
        <button
          type="button"
          onClick={() => navigate('/products')}
          className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-white hover:bg-white/30 transition-colors shrink-0"
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-white text-[20px] font-bold flex-1">Edit Product</h1>
        {!pageLoading && (
          <span className="flex items-center gap-1.5 text-white/90 text-xs font-semibold bg-white/15 rounded-full px-3 py-1.5 shrink-0">
            <Eye size={13} />
            {viewCount} views
          </span>
        )}
      </div>

      {pageLoading ? (
        <FormSkeleton />
      ) : (
        <div className="px-4 md:px-8 pt-5 max-w-2xl mx-auto space-y-4">
          {/* Primary Image */}
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <p className="text-sm font-semibold text-gray-700 mb-3">
              Primary Image
              <span className="text-rose-400 ml-0.5">*</span>
            </p>

            {primaryImage ? (
              <div className="flex items-center gap-3">
                <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-gray-100 shrink-0">
                  <img
                    src={resolveImage(primaryImage)}
                    alt="Primary product image"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPrimaryImage(null)}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/50 flex items-center justify-center text-white hover:bg-black/70 transition-colors"
                  >
                    <X size={11} />
                  </button>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-2">Main display image for your product</p>
                  <label className={`inline-flex items-center gap-1.5 text-xs font-semibold text-teal-600 cursor-pointer hover:text-teal-700 ${isReplacingPrimary ? 'pointer-events-none opacity-50' : ''}`}>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePrimaryChange}
                      className="hidden"
                    />
                    {isReplacingPrimary ? (
                      <><Loader2 size={12} className="animate-spin" /> Uploading…</>
                    ) : (
                      'Replace image'
                    )}
                  </label>
                </div>
              </div>
            ) : (
              <label className={`flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed py-10 cursor-pointer hover:border-teal-400 transition-colors ${primaryImageError ? 'border-rose-300' : 'border-gray-200'} ${isReplacingPrimary ? 'pointer-events-none opacity-70' : ''}`}>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePrimaryChange}
                  className="hidden"
                />
                {isReplacingPrimary ? (
                  <>
                    <Loader2 size={32} className="text-teal-500 animate-spin" />
                    <p className="text-sm font-semibold text-gray-500">Uploading…</p>
                  </>
                ) : (
                  <>
                    <div className="w-14 h-14 rounded-full bg-teal-50 flex items-center justify-center">
                      <Camera size={24} className="text-teal-500" />
                    </div>
                    <p className="text-sm font-semibold text-gray-600">Upload primary photo</p>
                  </>
                )}
              </label>
            )}

            {primaryImageError && (
              <p className="text-xs text-rose-500 mt-1.5">{primaryImageError}</p>
            )}
          </div>

          {/* Additional Images */}
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <div className="flex items-baseline gap-1.5 mb-3">
              <p className="text-sm font-semibold text-gray-700">Additional Images (up to {MAX_SECONDARY_IMAGES})</p>
            </div>

            {secondaryImages.length === 0 && !isUploading ? (
              <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-200 py-7 cursor-pointer hover:border-teal-400 transition-colors">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleSecondaryChange}
                  className="hidden"
                />
                <div className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center">
                  <Plus size={20} className="text-gray-400" />
                </div>
                <p className="text-xs text-gray-400">Add extra photos of your product</p>
              </label>
            ) : (
              <div className="flex gap-2 flex-wrap">
                {secondaryImages.map((url, i) => (
                  <div key={url} className="relative w-20 h-20 rounded-xl overflow-hidden bg-gray-100 shrink-0">
                    <img
                      src={resolveImage(url)}
                      alt={`Secondary ${i + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setSecondaryImages(prev => prev.filter(u => u !== url))}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/50 flex items-center justify-center text-white hover:bg-black/70 transition-colors"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
                {secondaryImages.length < MAX_SECONDARY_IMAGES && (
                  <label className={`w-20 h-20 rounded-xl border-2 border-dashed border-gray-200 flex items-center justify-center cursor-pointer hover:border-teal-400 transition-colors shrink-0 ${isUploading ? 'pointer-events-none opacity-60' : ''}`}>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleSecondaryChange}
                      className="hidden"
                    />
                    {isUploading
                      ? <Loader2 size={18} className="text-teal-400 animate-spin" />
                      : <Plus size={20} className="text-gray-300" />
                    }
                  </label>
                )}
              </div>
            )}

            {secondaryImageError && (
              <p className="text-xs text-rose-500 mt-2">{secondaryImageError}</p>
            )}
          </div>

          {/* Basic info */}
          <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
            <FormField label="Product Name" required error={form.touched.name ? form.errors.name : undefined}>
              <input
                name="name"
                value={form.values.name}
                onChange={form.handleChange}
                onBlur={form.handleBlur}
                className={inputCls(!!form.touched.name && !!form.errors.name)}
              />
            </FormField>

            <FormField label="Description" required error={form.touched.description ? form.errors.description : undefined}>
              <textarea
                name="description"
                value={form.values.description}
                onChange={form.handleChange}
                onBlur={form.handleBlur}
                rows={4}
                className={`${inputCls(!!form.touched.description && !!form.errors.description)} resize-none`}
              />
            </FormField>

            {!hasVariants && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Selling Price (₹)" required error={form.touched.sellingPrice ? form.errors.sellingPrice as string : undefined}>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm select-none">₹</span>
                      <input
                        name="sellingPrice"
                        type="number"
                        min={0}
                        step="0.01"
                        value={form.values.sellingPrice}
                        onChange={form.handleChange}
                        onBlur={form.handleBlur}
                        className={`${inputCls(!!form.touched.sellingPrice && !!form.errors.sellingPrice)} pl-7`}
                      />
                    </div>
                  </FormField>
                  <FormField label="MRP (₹)" error={form.touched.mrp ? form.errors.mrp as string : undefined}>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm select-none">₹</span>
                      <input
                        name="mrp"
                        type="number"
                        value={form.values.mrp}
                        readOnly
                        className={`${inputCls(false)} pl-7 bg-gray-50 text-gray-500 cursor-not-allowed`}
                      />
                    </div>
                  </FormField>
                </div>

                <FormField label="Cost Price (₹)" required error={form.touched.costPrice ? form.errors.costPrice as string : undefined}>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm select-none">₹</span>
                    <input
                      name="costPrice"
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.values.costPrice}
                      onChange={form.handleChange}
                      onBlur={form.handleBlur}
                      className={`${inputCls(!!form.touched.costPrice && !!form.errors.costPrice)} pl-7`}
                    />
                  </div>
                </FormField>
              </>
            )}

            {/* Simple stock — hidden when the category drives per-combination stock */}
            {(hasVariants || !stockDependent || combinations.length === 0) && (
              <FormField
                label="Stock"
                required={!hasVariants}
                error={!hasVariants && form.touched.stock ? form.errors.stock as string : undefined}
              >
                {hasVariants ? (
                  <div className="w-full border border-gray-200 rounded-xl text-sm px-3 py-2.5 bg-gray-50 flex items-center justify-between">
                    <span className="font-semibold text-gray-700">{form.values.stock}</span>
                    <span className="text-xs text-gray-400">Sum of variants</span>
                  </div>
                ) : (
                  <input
                    name="stock"
                    type="number"
                    min={0}
                    step="1"
                    value={form.values.stock}
                    onChange={form.handleChange}
                    onBlur={form.handleBlur}
                    className={inputCls(!!form.touched.stock && !!form.errors.stock)}
                  />
                )}
              </FormField>
            )}
          </div>

          {/* Category */}
          <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
            <FormField label="Category">
              <div>
                <div className="relative">
                  <select
                    value={form.values.categoryId}
                    disabled
                    className="w-full appearance-none bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-gray-500 cursor-not-allowed pr-8"
                  >
                    <option value={0} disabled>Select a category</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-300 pointer-events-none" />
                </div>
                {categoryLimit && (
                  <div className="flex items-start gap-2.5 mt-3 px-3.5 py-3 rounded-xl bg-teal-50 text-teal-700">
                    <Info size={16} className="shrink-0 mt-0.5" />
                    <p className="text-sm font-semibold leading-snug">
                      {categoryLimit.remaining} of {categoryLimit.limit} listings left in {categoryLimit.categoryName}.
                      {' '}{limitNote(variantFields.length > 0, categoryLimit.remaining)}
                    </p>
                  </div>
                )}
              </div>
            </FormField>
          </div>

          {/* Brand + Product Attributes — the brand selector sits at the top of the same
              card, followed by every field from the category's attributeSchema, in
              schema-defined order (variant and non-variant fields interleaved), matching
              the mobile app's Add Product screen; variant fields are omitted once the
              product already has its own variant rows (edited on the Variants page instead) */}
          {((Number(form.values.categoryId) > 0 && brands.length > 0) || visibleAttributeFields.length > 0) && (
            <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
              {Number(form.values.categoryId) > 0 && brands.length > 0 && (
                <FormField label="Brand">
                  <div className="relative">
                    <select
                      value={form.values.brandId ?? 0}
                      onChange={e => {
                        const id = Number(e.target.value);
                        void form.setFieldValue('brandId', id > 0 ? id : null);
                      }}
                      className={`${inputCls(false)} appearance-none pr-8`}
                    >
                    <option value={0} disabled hidden>Select brand</option>
                    {form.values.brandId && (
                      <option value={0}>
                        Not a brand
                      </option>
                    )}
                      {brands.map(brand => (
                        <option key={brand.id} value={brand.id}>{brand.name}</option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  </div>
                </FormField>
              )}
              {visibleAttributeFields.map(field => (
                field.isVariant ? (
                  <div key={field.key} className="space-y-4">
                    <VariantOptionField
                      field={field}
                      value={variantSelections[field.key]}
                      onChange={v => setVariantSelection(field.key, v)}
                      error={attrErrors[field.key]}
                    />
                    {usesComboStock && field.key === firstSdField?.key && (
                      <div className="space-y-3">
                        <p className="text-xs font-semibold text-gray-500">Stock per {field.label}</p>
                        {combinations.map(combo => (
                          <CombinationStockRow
                            key={getCombinationKey(combo)}
                            combo={combo}
                            sdFields={sdFields}
                            stock={comboStocks[getCombinationKey(combo)] ?? ''}
                            error={comboStockErrors[getCombinationKey(combo)]}
                            onChange={v => setComboStock(getCombinationKey(combo), v)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <AttrInput
                    key={field.key}
                    field={field}
                    value={attributes[field.key] ?? (field.type === 'multiselect' ? [] : '')}
                    onChange={v => setAttr(field.key, v)}
                    error={attrErrors[field.key]}
                  />
                )
              ))}
            </div>
          )}

          {/* Variants link */}
          {variantFields.length > 0 && (
            <button
              type="button"
              onClick={() => navigate(`/products/${id}/variants`, { state: { from: `/products/${id}/edit` } })}
              className="w-full bg-white rounded-2xl shadow-sm px-4 py-3.5 flex items-center justify-between hover:bg-gray-50 transition-colors text-left"
            >
              <div>
                <p className="text-sm font-semibold text-gray-700">Variants</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {variantCount > 0
                    ? `${variantCount} variant${variantCount === 1 ? '' : 's'} · tap to manage`
                    : 'Add size, color & other options with separate stock'}
                </p>
              </div>
              <ChevronRight size={18} className="text-gray-400 shrink-0" />
            </button>
          )}

          {/* Reviews */}
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-gray-700">Customer Reviews</p>
              {!reviewsLoading && reviewSummary.reviewCount > 0 && (
                <div className="flex items-center gap-1 text-xs font-semibold text-gray-600">
                  <Star size={13} className="text-amber-400 fill-amber-400" />
                  {reviewSummary.avgRating.toFixed(1)}
                  <span className="text-gray-400 font-normal">({reviewSummary.reviewCount})</span>
                </div>
              )}
            </div>

            {reviewsLoading ? (
              <div className="space-y-3 animate-pulse">
                {[0, 1].map(i => (
                  <div key={i} className="flex gap-3">
                    <div className="w-9 h-9 rounded-full bg-gray-100 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-24 bg-gray-100 rounded" />
                      <div className="h-3 w-full bg-gray-100 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : reviews.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-4">No reviews yet</p>
            ) : (
              <div className="space-y-4">
                {reviews.map(r => (
                  <div key={r.id} className="pb-4 border-b border-gray-50 last:border-0 last:pb-0">
                    <div className="flex items-start gap-3">
                      {r.customer.image ? (
                        <img
                          src={r.customer.image}
                          alt={r.customer.name}
                          className="w-9 h-9 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-teal-50 text-teal-600 text-xs font-bold flex items-center justify-center shrink-0">
                          {r.customer.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-gray-700 truncate">{r.customer.name}</p>
                          <span className="text-xs text-gray-400 shrink-0">
                            {formatDate(r.createdAt)}
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5 mt-0.5">
                          {[1, 2, 3, 4, 5].map(i => (
                            <Star
                              key={i}
                              size={12}
                              className={i <= Math.round(r.rating) ? 'text-amber-400 fill-amber-400' : 'text-gray-200 fill-gray-200'}
                            />
                          ))}
                        </div>
                        <p className="text-sm text-gray-600 mt-1.5 whitespace-pre-wrap">{r.review}</p>
                        {r.images.length > 0 && (
                          <div className="flex gap-2 mt-2 flex-wrap">
                            {r.images.map((img, i) => (
                              <img
                                key={i}
                                src={img}
                                alt={`Review attachment ${i + 1}`}
                                className="w-14 h-14 rounded-lg object-cover"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {reviews.length < reviewsTotal && (
                  <button
                    type="button"
                    onClick={handleLoadMoreReviews}
                    className="w-full text-xs font-semibold text-teal-600 hover:text-teal-700 py-2"
                  >
                    Load more reviews
                  </button>
                )}
              </div>
            )}
          </div>

          {form.status && (
            <p className="text-sm text-rose-500 text-center px-2">{form.status as string}</p>
          )}
        </div>
      )}

      {/* Sticky submit */}
      <div className="fixed bottom-0 left-0 right-0 md:left-60 bg-white border-t border-gray-100 px-4 py-3 z-20">
        <div className="max-w-2xl mx-auto">
          <button
            type="button"
            onClick={handleSaveClick}
            disabled={form.isSubmitting || pageLoading}
            className="w-full py-3.5 rounded-2xl text-white text-sm font-bold disabled:opacity-60 transition-opacity hover:opacity-90"
            style={{ background: 'linear-gradient(135deg, #1B9E98 0%, #157A75 100%)' }}
          >
            {form.isSubmitting ? 'Saving…' : 'Update Product'}
          </button>
        </div>
      </div>

      {blocker.state === 'blocked' && (
        <ConfirmLeaveModal onConfirm={confirmLeave} onCancel={cancelLeave} />
      )}
    </div>
  );
}

/* ── Variant option field ── */
interface VariantOptionFieldProps {
  field: AttributeField;
  value: string | string[] | undefined;
  onChange: (v: string | string[]) => void;
  error?: string;
}

function VariantOptionField({ field, onChange, value, error }: VariantOptionFieldProps): JSX.Element {
  const labelEl = (
    <div className="mb-1.5">
      <span className="text-xs font-semibold text-gray-500">{field.label}</span>
      {field.required && <span className="text-rose-400 ml-0.5">*</span>}
    </div>
  );

  let body: JSX.Element;

  if (field.type === 'multiselect' && field.options && field.options.length > 0) {
    const selected = Array.isArray(value) ? value : [];
    body = (
      <div className="flex flex-wrap gap-2">
        {field.options.map((opt: AttributeFieldOption) => {
          const active = selected.includes(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(active ? selected.filter(v => v !== opt.value) : [...selected, opt.value])}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-teal-600 border-teal-600 text-white'
                  : 'bg-white border-gray-200 text-gray-600 hover:border-teal-400'
              }`}
            >
              {toTitleCase(opt.label)}
            </button>
          );
        })}
      </div>
    );
  } else if ((field.type === 'select' || field.type === 'color') && field.options && field.options.length > 0) {
    const selected = typeof value === 'string' ? value : '';
    body = (
      <div className="flex flex-wrap gap-2">
        {field.options.map((opt: AttributeFieldOption) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(selected === opt.value ? '' : opt.value)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              selected === opt.value
                ? 'bg-teal-600 border-teal-600 text-white'
                : 'bg-white border-gray-200 text-gray-600 hover:border-teal-400'
            }`}
          >
            {toTitleCase(opt.label)}
          </button>
        ))}
      </div>
    );
  } else {
    const strVal = typeof value === 'string' ? value : '';
    body = (
      <input
        type={field.type === 'number' ? 'number' : 'text'}
        value={strVal}
        onChange={e => onChange(e.target.value)}
        placeholder={field.type === 'number' ? (field.unit ? `Value in ${field.unit}` : '0') : field.label}
        className={inputCls(!!error)}
      />
    );
  }

  return (
    <div>
      {labelEl}
      {body}
      {error && <p className="text-xs text-rose-500 mt-1.5">{error}</p>}
    </div>
  );
}

/* ── Stock input per stock-dependent value (e.g. "Stock – S") ── */
interface CombinationStockRowProps {
  combo: Record<string, string>;
  sdFields: AttributeField[];
  stock: string;
  error?: string;
  onChange: (v: string) => void;
}

function CombinationStockRow({ combo, sdFields, stock, error, onChange }: CombinationStockRowProps): JSX.Element {
  const label = sdFields
    .filter(f => combo[f.key] !== undefined)
    .map(f => toTitleCase(f.options?.find(o => o.value === combo[f.key])?.label ?? combo[f.key]))
    .join(' / ');
  return (
    <FormField label={`Stock – ${label}`} error={error}>
      <input
        type="number"
        min={0}
        step="1"
        value={stock}
        onChange={e => onChange(e.target.value)}
        placeholder="0"
        className={inputCls(!!error)}
      />
    </FormField>
  );
}

/* ── Loading skeleton ── */
function FormSkeleton(): JSX.Element {
  return (
    <div className="px-4 md:px-8 pt-5 max-w-2xl mx-auto space-y-4 animate-pulse">
      <div className="bg-white rounded-2xl shadow-sm p-4">
        <div className="h-4 w-28 bg-gray-100 rounded mb-3" />
        <div className="flex items-center gap-3">
          <div className="w-24 h-24 rounded-xl bg-gray-100" />
          <div className="space-y-2">
            <div className="h-3 w-40 bg-gray-100 rounded" />
            <div className="h-3 w-20 bg-gray-100 rounded" />
          </div>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-sm p-4">
        <div className="h-4 w-36 bg-gray-100 rounded mb-3" />
        <div className="flex gap-2">
          <div className="w-20 h-20 rounded-xl bg-gray-100" />
          <div className="w-20 h-20 rounded-xl bg-gray-100 border-2 border-dashed border-gray-200" />
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
        <div className="h-4 w-20 bg-gray-100 rounded" />
        <div className="space-y-1.5">
          <div className="h-3 w-24 bg-gray-100 rounded" />
          <div className="h-10 bg-gray-100 rounded-xl" />
        </div>
        <div className="space-y-1.5">
          <div className="h-3 w-24 bg-gray-100 rounded" />
          <div className="h-24 bg-gray-100 rounded-xl" />
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
        <div className="h-4 w-36 bg-gray-100 rounded" />
        <div className="h-10 bg-gray-100 rounded-xl" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-10 bg-gray-100 rounded-xl" />
          <div className="h-10 bg-gray-100 rounded-xl" />
        </div>
        <div className="h-10 bg-gray-100 rounded-xl" />
      </div>
      <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
        <div className="h-4 w-20 bg-gray-100 rounded" />
        <div className="h-10 bg-gray-100 rounded-xl" />
      </div>
    </div>
  );
}
