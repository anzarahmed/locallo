import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '../lib/axios';
import { PATHS } from '../api/paths';
import type { ProfileResponse, ProductsResponse, SellerCategory, Product, ImageAnalysisResult, ProductVariant, DashboardStats, SoldLogsResponse, PurchaseLogsResponse, CategoryLimit, ProductLimitLogsResponse, CustomDayOverride, TopProduct, ProductBoost, ProductReviewsResponse, PaymentsResponse, PaymentStatus, KycDocumentType, KycDocumentsResponse, BrandOption } from '../types';
import type { FilterTab } from '../constants';

export function getDashboardStats(): Promise<DashboardStats> {
  return apiGet(PATHS.DASHBOARD.STATS);
}

export function getTopProducts(): Promise<{ products: TopProduct[] }> {
  return apiGet(PATHS.DASHBOARD.TOP_PRODUCTS);
}

export function getProfile(): Promise<ProfileResponse> {
  return apiGet(PATHS.PROFILE);
}

export function getKycDocuments(): Promise<KycDocumentsResponse> {
  return apiGet(PATHS.KYC_DOCUMENTS);
}

export function uploadKycDocument(documentType: KycDocumentType, file: File): Promise<KycDocumentsResponse> {
  const form = new FormData();
  form.append('documentType', documentType);
  form.append('document', file);
  return apiPost<KycDocumentsResponse>(PATHS.KYC_DOCUMENTS, form);
}

export function updateProfile(data: Record<string, unknown>): Promise<ProfileResponse> {
  return apiPut(PATHS.PROFILE, data);
}

export function updateAddress(data: { address: string; lat: number; long: number }): Promise<unknown> {
  return apiPut(PATHS.ADDRESS, data);
}

export function deleteAccount(): Promise<unknown> {
  return apiDelete(PATHS.ACCOUNT);
}

export function getCategories(): Promise<{ categories: SellerCategory[] }> {
  return apiGet(PATHS.CATEGORIES);
}

export function getProducts(params?: {
  page?: number;
  limit?: number;
  filter?: FilterTab;
  sortBy?: string;
}): Promise<ProductsResponse> {
  return apiGet(PATHS.PRODUCTS, params);
}

export function toggleProduct(id: string, endBoost = false): Promise<{ cancelledBoosts?: number; endedBoosts?: number }> {
  return apiPatch(`${PATHS.PRODUCTS}/${id}/toggle${endBoost ? '?endBoost=true' : ''}`);
}

export function deleteProduct(id: string, endBoost = false): Promise<{ cancelledBoosts?: number; endedBoosts?: number } | null> {
  return apiDelete(`${PATHS.PRODUCTS}/${id}${endBoost ? '?endBoost=true' : ''}`);
}

export function uploadProductImage(file: File): Promise<{ url: string }> {
  const form = new FormData();
  form.append('image', file);
  return apiPost<{ url: string }>(PATHS.UPLOAD_IMAGE, form);
}

export function analyzeProductImage(file: File): Promise<ImageAnalysisResult> {
  const form = new FormData();
  form.append('image', file);
  return apiPost<ImageAnalysisResult>(PATHS.ANALYZE_IMAGE, form);
}

export function createProduct(data: Record<string, unknown>): Promise<{ product: Product }> {
  return apiPost<{ product: Product }>(PATHS.PRODUCTS, data);
}

export function getSellerProduct(id: string): Promise<{ product: Product }> {
  return apiGet<{ product: Product }>(`${PATHS.PRODUCTS}/${id}`);
}

export function updateProduct(id: string, data: Record<string, unknown>): Promise<{ product: Product }> {
  return apiPut<{ product: Product }>(`${PATHS.PRODUCTS}/${id}`, data);
}

export function getProductReviews(
  productId: string,
  params?: { page?: number; limit?: number },
): Promise<ProductReviewsResponse> {
  return apiGet(PATHS.PRODUCT_REVIEWS(productId), params);
}

export function getProductVariants(productId: string): Promise<{ product: Product; variants: ProductVariant[] }> {
  return apiGet(`${PATHS.PRODUCTS}/${productId}/variants`);
}

export function createVariant(productId: string, data: Record<string, unknown>): Promise<{ variant: ProductVariant }> {
  return apiPost(`${PATHS.PRODUCTS}/${productId}/variants`, data);
}

export function createBatchVariants(productId: string, data: Record<string, unknown>): Promise<{ variants: ProductVariant[] }> {
  return apiPost(`${PATHS.PRODUCTS}/${productId}/variants/batch`, data);
}

export function updateVariant(productId: string, variantId: string, data: Record<string, unknown>): Promise<{ variant: ProductVariant; siblings: ProductVariant[]; cancelledBoosts?: number; endedBoosts?: number }> {
  return apiPut(`${PATHS.PRODUCTS}/${productId}/variants/${variantId}`, data);
}

export function deleteVariant(
  productId: string,
  variantId: string,
  endBoost = false,
): Promise<{ productDeleted: boolean; cancelledBoosts?: number; endedBoosts?: number }> {
  return apiDelete(`${PATHS.PRODUCTS}/${productId}/variants/${variantId}${endBoost ? '?endBoost=true' : ''}`);
}

export function toggleVariant(
  productId: string,
  variantId: string,
  endBoost = false,
): Promise<{ variant: ProductVariant; cancelledBoosts?: number; endedBoosts?: number }> {
  return apiPatch(`${PATHS.PRODUCTS}/${productId}/variants/${variantId}/toggle${endBoost ? '?endBoost=true' : ''}`);
}

export interface NotificationSettings {
  pushNotifications: boolean;
  offersAndPromotions: boolean;
  useAiForPrimaryImage: boolean;
}

export function getCustomDay(): Promise<{ customDayOverride: CustomDayOverride | null }> {
  return apiGet(PATHS.CUSTOM_DAY);
}

export function setCustomDay(data: CustomDayOverride): Promise<{ customDayOverride: CustomDayOverride }> {
  return apiPut(PATHS.CUSTOM_DAY, data);
}

export function clearCustomDay(): Promise<{ customDayOverride: null }> {
  return apiDelete(PATHS.CUSTOM_DAY);
}

export function getSettings(): Promise<{ notificationSettings: NotificationSettings | null; brandList: BrandOption[] }> {
  return apiGet(PATHS.SETTINGS);
}

export function updateSettings(data: Partial<NotificationSettings>): Promise<{ notificationSettings: NotificationSettings }> {
  return apiPut(PATHS.SETTINGS, data);
}

export function markProductSold(productId: string, quantity: number): Promise<unknown> {
  return apiPost(PATHS.PRODUCT_SELL(productId), { quantity });
}

export function markVariantSold(productId: string, variantId: string, quantity: number): Promise<unknown> {
  return apiPost(PATHS.VARIANT_SELL(productId, variantId), { quantity });
}

export interface CreateBoostPayload {
  type: 0 | 1 | 2;
  state?: string;
  city?: string;
  budget: number;
  variantIds?: string[];
}

export function createBoost(
  productId: string,
  data: CreateBoostPayload,
): Promise<{ boost: ProductBoost; razorpayKeyId: string }> {
  return apiPost(PATHS.PRODUCT_BOOST(productId), data);
}

export function getActiveBoost(productId: string): Promise<{ boost: ProductBoost | null }> {
  return apiGet(PATHS.PRODUCT_BOOST(productId));
}

export function cancelBoost(productId: string): Promise<Record<string, never>> {
  return apiPatch(PATHS.PRODUCT_BOOST_CANCEL(productId), {});
}

export function getSoldLogs(params?: {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
}): Promise<SoldLogsResponse> {
  return apiGet(PATHS.SOLD_LOGS, params);
}

export function getPurchaseLogs(params?: {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
}): Promise<PurchaseLogsResponse> {
  return apiGet(PATHS.PURCHASE_LOGS, params);
}

export function getProductLimits(): Promise<{ limits: CategoryLimit[] }> {
  return apiGet(PATHS.PRODUCT_LIMITS);
}

export function getProductLimitLogs(params?: {
  page?: number;
  limit?: number;
  categoryId?: number;
}): Promise<ProductLimitLogsResponse> {
  return apiGet(PATHS.PRODUCT_LIMIT_LOGS, params);
}

export function getPayments(params?: { page?: number; limit?: number; paymentStatus?: PaymentStatus }): Promise<PaymentsResponse> {
  return apiGet(PATHS.PAYMENTS, params);
}
