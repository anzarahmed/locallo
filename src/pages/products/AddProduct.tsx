import { useEffect, useState, type JSX, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFormik, type FormikHelpers } from 'formik';
import {
  ArrowLeft, Camera, X, Plus, Sparkles, Loader2, Info, ChevronDown,
} from 'lucide-react';
import {
  getProfile, getSettings, uploadProductImage, analyzeProductImage, createProduct, getProductLimits,
} from '../../services/sellerService';
import { addProductSchema, addProductSchemaComboStock, type AddProductFormValues } from '../../validation/productSchemas';
import { useToast } from '../../hooks/useToast';
import { ApiError } from '../../lib/axios';
import { resolveImage, validateImageFile } from '../../lib/imageUtils';
import { normalizeAttrValues, buildRequiredAttrErrors, type AttrValue } from '../../lib/attributeUtils';
import { inputCls } from '../../lib/classUtils';
import { toTitleCase } from '../../lib/textFormat';
import { MAX_SECONDARY_IMAGES } from '../../constants';
import {
  generateCombinations, getCombinationKey, hasStockDependentAttr, carryOverComboStocks,
  buildProductVariantAttrs, validateComboStocks, categorySupportsVariants, type VariantSelections,
} from '../../lib/variantUtils';
import FormField from '../../components/ui/FormField';
import AttrInput from '../../components/ui/AttrInput';
import CategorySelect from './CategorySelect';
import type { SellerCategory, AttributeField, AttributeFieldOption, CategoryLimit, BrandOption } from '../../types';

interface AiHint {
  categoryName: string;
  confidence: 'high' | 'medium' | 'low';
  categoryAvailable: boolean;
  categoryFull: boolean;
}

export default function AddProduct(): JSX.Element {
  const navigate = useNavigate();
  const toast = useToast();

  const [categories, setCategories] = useState<SellerCategory[]>([]);
  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [limits, setLimits] = useState<Map<number, CategoryLimit>>(new Map());
  const [primaryImage, setPrimaryImage] = useState<string | null>(null);
  const [primaryImageError, setPrimaryImageError] = useState<string | null>(null);
  const [secondaryImages, setSecondaryImages] = useState<string[]>([]);
  const [secondaryImageError, setSecondaryImageError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [attributeSchema, setAttributeSchema] = useState<AttributeField[]>([]);
  const [attributes, setAttributes] = useState<Record<string, AttrValue>>({});
  const [attrErrors, setAttrErrors] = useState<Record<string, string>>({});
  const [aiHint, setAiHint] = useState<AiHint | null>(null);
  const [useAiForPrimaryImage, setUseAiForPrimaryImage] = useState(false);
  const [variantSelections, setVariantSelections] = useState<VariantSelections>({});
  const [comboStocks, setComboStocks] = useState<Record<string, string>>({});
  const [comboStockErrors, setComboStockErrors] = useState<Record<string, string>>({});

  const variantFields = attributeSchema.filter(f => f.isVariant === true);
  const stockDependent = hasStockDependentAttr(variantFields);
  const combinations = generateCombinations(variantFields, variantSelections);
  const usesComboStock = stockDependent && combinations.length > 0;
  const sdFields = variantFields.filter(f => f.isStockDependent === true);
  const firstSdField = sdFields.at(0);
  // Categories with variants manage stock per-variant on the Variants page instead
  // of a single top-level value, so the simple Stock field is hidden for them.
  const stockHidden = categorySupportsVariants(attributeSchema);

  useEffect(() => {
    async function load(): Promise<void> {
      try {
        const data = await getProfile();
        setCategories(data.profile.categories);
      } catch {
        // silently ignore — user can still manually select when dropdown is populated
      }
      try {
        const data = await getProductLimits();
        setLimits(new Map(data.limits.map(l => [l.categoryId, l])));
      } catch {
        // silently ignore — the server still enforces limits on submit
      }
      try {
        const { notificationSettings, brandList } = await getSettings();
        setUseAiForPrimaryImage(notificationSettings?.useAiForPrimaryImage ?? false);
        setBrands(brandList ?? []);
      } catch {
        // silently ignore — AI hint text and the brand dropdown stay hidden
      }
    }
    void load();
  }, []);

  function isCategoryFull(categoryId: number): boolean {
    return limits.get(categoryId)?.remaining === 0;
  }

  const form = useFormik<AddProductFormValues>({
    initialValues: {
      name: '',
      description: '',
      categoryId: 0,
      brandId: null,
      sellingPrice: '',
      mrp: '',
      costPrice: '',
      stock: '0',
    },
    validationSchema: stockHidden ? addProductSchemaComboStock : addProductSchema,
    validateOnBlur: true,
    validateOnChange: false,
    onSubmit: handleSubmit,
  });

  function clearAttrError(key: string): void {
    setAttrErrors(prev => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function applyCategory(id: number): void {
    const cat = categories.find(c => c.id === id);
    setAttributeSchema(cat?.attributeSchema ?? []);
    setAttributes({});
    setAttrErrors({});
    setVariantSelections({});
    setComboStocks({});
    setComboStockErrors({});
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

  async function handlePrimaryUpload(file: File): Promise<void> {
    setIsAnalyzing(true);
    try {
      const result = await analyzeProductImage(file);
      setPrimaryImage(result.imageUrl);
      setPrimaryImageError(null);

      if (result.suggestions) {
        const s = result.suggestions;
        const matchedCat = s.categoryId && !isCategoryFull(s.categoryId)
          ? categories.find(c => c.id === s.categoryId)
          : undefined;
        void form.setValues({
          name:         s.name ?? '',
          description:  s.description ?? '',
          categoryId:   matchedCat ? s.categoryId! : 0,
          brandId:      form.values.brandId,
          sellingPrice: form.values.sellingPrice,
          mrp:          form.values.mrp,
          costPrice:    form.values.costPrice,
          stock:        form.values.stock,
        });
        if (matchedCat) {
          const schema = result.attributeSchema.length > 0
            ? result.attributeSchema
            : (matchedCat.attributeSchema ?? []);
          setAttributeSchema(schema);

          // AI-detected attributes (e.g. Color) may map to either a non-variant field
          // or a variant field — route each to the state the matching input reads from,
          // otherwise a variant Color detected from the image never surfaces in the form.
          const normalized = normalizeAttrValues(s.attributes, schema);
          const variantKeys = new Set(schema.filter(f => f.isVariant).map(f => f.key));
          const nonVariantAttrs: Record<string, AttrValue> = {};
          const seededSelections: VariantSelections = {};
          for (const [key, val] of Object.entries(normalized)) {
            if (variantKeys.has(key)) {
              seededSelections[key] = Array.isArray(val) ? val : String(val);
            } else {
              nonVariantAttrs[key] = val;
            }
          }
          setAttributes(nonVariantAttrs);
          setAttrErrors({});
          setVariantSelections(seededSelections);
          setComboStocks({});
          setComboStockErrors({});
        }
        setAiHint({
          categoryName: s.categoryName ?? 'Unknown',
          confidence:   s.confidence,
          categoryAvailable: !!matchedCat,
          categoryFull:      !!s.categoryId && isCategoryFull(s.categoryId),
        });
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to upload image');
    } finally {
      setIsAnalyzing(false);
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
    void handlePrimaryUpload(file);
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

  function buildProductAttrs(): Record<string, unknown> {
    return { ...attributes, ...buildProductVariantAttrs(variantFields, variantSelections) };
  }

  function handleAddClick(): void {
    setPrimaryImageError(primaryImage ? null : 'Primary image is required');
    // Surface attribute/combo-stock errors on the same click that triggers Formik
    // validation, so all errors show together rather than one submit apart.
    setAttrErrors(buildRequiredAttrErrors(attributeSchema, buildProductAttrs()));
    if (usesComboStock) {
      setComboStockErrors(validateComboStocks(combinations, comboStocks));
    }
    void form.submitForm();
  }

  function setAttr(key: string, value: AttrValue): void {
    setAttributes(prev => ({ ...prev, [key]: value }));
    clearAttrError(key);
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

    const productAttrs = buildProductAttrs();
    const nextAttrErrors = buildRequiredAttrErrors(attributeSchema, productAttrs);
    setAttrErrors(nextAttrErrors);
    if (Object.keys(nextAttrErrors).length > 0) {
      helpers.setSubmitting(false);
      return;
    }

    const hasCombinations = combinations.length > 0;

    if (usesComboStock) {
      const nextComboStockErrors = validateComboStocks(combinations, comboStocks);
      setComboStockErrors(nextComboStockErrors);
      if (Object.keys(nextComboStockErrors).length > 0) {
        helpers.setSubmitting(false);
        return;
      }
    }

    type VRow = { attributes: Record<string, string>; stock: number };
    let productRows: VRow[] | undefined;
    if (hasCombinations) {
      const sdFieldKeys = new Set(variantFields.filter(f => f.isStockDependent).map(f => f.key));
      const hasSdFields = sdFieldKeys.size > 0;
      productRows = combinations.map(combo => ({
        // When there's an SD field, rows only carry the SD-specific attr — non-SD attrs
        // (e.g. colors) are already in the top-level attributes and the backend merges them.
        // When there's no SD field every combo is unique, so include all attrs.
        attributes: hasSdFields
          ? Object.fromEntries(Object.entries(combo).filter(([k]) => sdFieldKeys.has(k)))
          : { ...combo },
        stock: hasSdFields
          ? Number(comboStocks[getCombinationKey(combo)] ?? 0)
          : Number(values.stock),
      }));
    }

    try {
      const { product } = await createProduct({
        name:         values.name,
        description:  values.description,
        categoryId:   Number(values.categoryId),
        brandId:      values.brandId,
        sellingPrice: Number(values.sellingPrice),
        mrp:          values.mrp      ? Number(values.mrp)      : undefined,
        costPrice:    Number(values.costPrice),
        ...(!hasCombinations && { stock: Number(values.stock) }),
        images:       [primaryImage!, ...secondaryImages],
        attributes:   productAttrs,
        ...(productRows && { rows: productRows }),
      });

      toast.success('Product added successfully.');
      if (product.hasVariants) {
        navigate(`/products/${product.id}/variants`, { state: { from: '/products' } });
      } else {
        navigate('/products');
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to create product';
      helpers.setStatus(msg);
      toast.error(msg);
    }
  }

  const selectedLimit = limits.get(Number(form.values.categoryId));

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
        <h1 className="text-white text-[20px] font-bold">Add New Product</h1>
      </div>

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
                  onClick={() => { setPrimaryImage(null); setAiHint(null); }}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/50 flex items-center justify-center text-white hover:bg-black/70 transition-colors"
                >
                  <X size={11} />
                </button>
              </div>
              <div>
                <p className="text-xs text-gray-400 mb-2">Main display image for your product</p>
                <label className={`inline-flex items-center gap-1.5 text-xs font-semibold text-teal-600 cursor-pointer hover:text-teal-700 ${isAnalyzing ? 'pointer-events-none opacity-50' : ''}`}>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePrimaryChange}
                    className="hidden"
                  />
                  {isAnalyzing ? (
                    <><Loader2 size={12} className="animate-spin" /> {useAiForPrimaryImage ? 'Analyzing…' : 'Uploading…'}</>
                  ) : (
                    'Replace image'
                  )}
                </label>
              </div>
            </div>
          ) : (
            <label className={`flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed py-10 cursor-pointer hover:border-teal-400 transition-colors ${primaryImageError ? 'border-rose-300' : 'border-gray-200'} ${isAnalyzing ? 'pointer-events-none opacity-70' : ''}`}>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePrimaryChange}
                className="hidden"
              />
              {isAnalyzing ? (
                <>
                  <Loader2 size={32} className="text-teal-500 animate-spin" />
                  {useAiForPrimaryImage ? (
                    <>
                      <p className="text-sm font-semibold text-gray-500">Analyzing with AI…</p>
                      <p className="text-xs text-gray-400">This may take a few seconds</p>
                    </>
                  ) : (
                    <p className="text-sm font-semibold text-gray-500">Uploading…</p>
                  )}
                </>
              ) : (
                <>
                  <div className="w-14 h-14 rounded-full bg-teal-50 flex items-center justify-center">
                    <Camera size={24} className="text-teal-500" />
                  </div>
                  <p className="text-sm font-semibold text-gray-600">Upload primary photo</p>
                  {useAiForPrimaryImage && (
                    <p className="text-xs text-gray-400">AI will suggest name, category & details</p>
                  )}
                </>
              )}
            </label>
          )}

          {primaryImageError && (
            <p className="text-xs text-rose-500 mt-1.5">{primaryImageError}</p>
          )}
        </div>

        {/* AI banner */}
        {aiHint && (
          <div className="bg-teal-50 rounded-2xl px-4 py-3 flex items-start gap-3">
            <Sparkles size={17} className="text-teal-500 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-teal-700">AI suggestions applied</p>
              <p className="text-xs text-teal-600 mt-0.5">
                Detected: <span className="font-medium">{aiHint.categoryName}</span>
                {' · '}
                <span className={
                  aiHint.confidence === 'high'   ? 'text-teal-600'   :
                  aiHint.confidence === 'medium' ? 'text-amber-600'  : 'text-orange-500'
                }>
                  {aiHint.confidence} confidence
                </span>
                {aiHint.categoryAvailable
                  ? '. Review and adjust as needed.'
                  : aiHint.categoryFull
                    ? '. You\'ve reached your listing limit for this category — please select another one.'
                    : '. This category isn\'t in your profile — please select one manually.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAiHint(null)}
              className="text-teal-400 hover:text-teal-600 shrink-0"
            >
              <X size={14} />
            </button>
          </div>
        )}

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
              placeholder="e.g. Classic Denim Jacket"
              className={inputCls(!!form.touched.name && !!form.errors.name)}
            />
          </FormField>

          <FormField label="Description" required error={form.touched.description ? form.errors.description : undefined}>
            <textarea
              name="description"
              value={form.values.description}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              placeholder="Describe your product…"
              rows={4}
              className={`${inputCls(!!form.touched.description && !!form.errors.description)} resize-none`}
            />
          </FormField>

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
                  placeholder="0.00"
                  className={`${inputCls(!!form.touched.sellingPrice && !!form.errors.sellingPrice)} pl-7`}
                />
              </div>
            </FormField>
            <FormField label="MRP (₹)" required error={form.touched.mrp ? form.errors.mrp as string : undefined}>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm select-none">₹</span>
                <input
                  name="mrp"
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.values.mrp}
                  onChange={form.handleChange}
                  onBlur={form.handleBlur}
                  placeholder="0.00"
                  className={`${inputCls(!!form.touched.mrp && !!form.errors.mrp)} pl-7`}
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
                placeholder="0.00"
                className={`${inputCls(!!form.touched.costPrice && !!form.errors.costPrice)} pl-7`}
              />
            </div>
          </FormField>

          {/* Simple stock — hidden when the category supports variants */}
          {!stockHidden && (
            <FormField label="Stock" required error={form.touched.stock ? form.errors.stock as string : undefined}>
              <input
                name="stock"
                type="number"
                min={0}
                step="1"
                value={form.values.stock}
                onChange={form.handleChange}
                onBlur={form.handleBlur}
                placeholder="0"
                className={inputCls(!!form.touched.stock && !!form.errors.stock)}
              />
            </FormField>
          )}
        </div>

        {/* Category */}
        <div className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
          <FormField label="Category" required error={form.touched.categoryId ? form.errors.categoryId as string : undefined}>
            <div>
              <CategorySelect
                value={Number(form.values.categoryId)}
                categories={categories}
                limits={limits}
                onChange={id => {
                  void form.setFieldValue('categoryId', id);
                  applyCategory(id);
                }}
                onBlur={() => void form.setFieldTouched('categoryId')}
                hasError={!!form.touched.categoryId && !!form.errors.categoryId}
              />
              {selectedLimit && (
                <div className="flex items-start gap-2.5 mt-3 px-3.5 py-3 rounded-xl bg-teal-50 text-teal-700">
                  <Info size={16} className="shrink-0 mt-0.5" />
                  <p className="text-sm font-semibold leading-snug">
                    {selectedLimit.remaining} of {selectedLimit.limit} listings left in {selectedLimit.categoryName}.
                    {' '}Adding this product uses 1 permanently — deleting it later won't restore it.
                  </p>
                </div>
              )}
            </div>
          </FormField>
        </div>

        {/* Brand + Product Attributes — the brand selector sits at the top of the same
            card, followed by every field from the category's attributeSchema, in
            schema-defined order (variant and non-variant fields interleaved), matching
            the mobile app's Add Product screen */}
        {((Number(form.values.categoryId) > 0 && brands.length > 0) || attributeSchema.length > 0) && (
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
            {attributeSchema.map(field => (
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

        {form.status && (
          <p className="text-sm text-rose-500 text-center px-2">{form.status as string}</p>
        )}
      </div>

      {/* Sticky submit */}
      <div className="fixed bottom-0 left-0 right-0 md:left-60 bg-white border-t border-gray-100 px-4 py-3 z-20">
        <div className="max-w-2xl mx-auto">
          <button
            type="button"
            onClick={handleAddClick}
            disabled={form.isSubmitting}
            className="w-full py-3.5 rounded-2xl text-white text-sm font-bold disabled:opacity-60 transition-opacity hover:opacity-90"
            style={{ background: 'linear-gradient(135deg, #1B9E98 0%, #157A75 100%)' }}
          >
            {form.isSubmitting ? 'Adding Product…' : 'Add Product'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Variant option field — drives combination generation ── */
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
  } else if (field.type === 'select' && field.isStockDependent && field.options && field.options.length > 0) {
    // SD field (e.g. sizes): allow multiple selections so all sizes can be added at once
    const selected = Array.isArray(value) ? value : (typeof value === 'string' && value ? [value] : []);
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
