export interface Seller {
  id: string;
  mobile: string;
  countryCode: string;
  fullName: string | null;
  businessName?: string | null;
  isVerified: boolean;
  isActive: boolean;
}

export interface AuthState {
  seller: Seller | null;
  token: string | null;
}

export type AttributeFieldType = 'text' | 'textarea' | 'number' | 'select' | 'multiselect' | 'color';

export interface AttributeFieldOption {
  label: string;
  value: string;
}

export interface AttributeField {
  key: string;
  label: string;
  type: AttributeFieldType;
  required: boolean;
  isVariant?: boolean;
  isStockDependent?: boolean;
  unit?: string;
  options?: AttributeFieldOption[];
}

export interface SellerCategory {
  id: number;
  name: string;
  slug: string;
  attributeSchema?: AttributeField[];
}

export interface BrandOption {
  id: number;
  name: string;
}

export interface ImageAnalysisResult {
  imageUrl: string;
  suggestions: {
    name: string | null;
    description: string | null;
    categoryId: number | null;
    categorySlug: string | null;
    categoryName: string | null;
    confidence: 'high' | 'medium' | 'low';
    attributes: Record<string, unknown>;
  } | null;
  attributeSchema: AttributeField[];
}

export interface SellerProfile {
  id: number;
  businessName: string | null;
  email: string | null;
  bio: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: number | null;
  long: number | null;
  categoryIds: number[];
  categories: SellerCategory[];
  workingHours: Record<string, unknown> | null;
  isVerified: boolean;
  isActive: boolean;
  kycDocuments?: Partial<KycDocuments> | null;
  kycRejection?: KycRejection | null;
}

export interface ProfileResponse {
  id: string;
  mobile: string;
  countryCode: string;
  fullName: string | null;
  photo: string | null;
  isActive: boolean;
  profile: SellerProfile;
  unreadNotificationCount: number;
}

export interface Product {
  id: string;
  name: string;
  description: string | null;
  sellingPrice: number;
  mrp: number | null;
  costPrice: number | null;
  stock: number;
  images: string[];
  thumbnails: string[];
  isActive: boolean;
  categoryId: number;
  brandId?: number | null;
  brandName?: string | null;
  category?: SellerCategory;
  attributes?: Record<string, unknown>;
  variants?: Array<{ id: string }>;
  variantCount?: number;
  activeVariantCount?: number;
  hasVariants?: boolean;
  isBoosted?: boolean;
  viewCount?: number;
  avgRating?: number;
  reviewCount?: number;
  wishlistCount?: number;
  pickupAddress?: string | null;
  pickupLat?: number | string | null;
  pickupLong?: number | string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface TopProduct {
  id: string;
  title: string;
  image: string | null;
  totalStock: number;
  isActive: boolean;
  avgRating: number;
  reviewCount: number;
}

export interface SoldLog {
  id: string;
  productId: string | null;
  variantId: string | null;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  productName: string;
  variantInfo: Record<string, unknown> | null;
  soldAt: string;
  productImage: string | null;
}

export interface SoldLogsResponse {
  logs: SoldLog[];
  total: number;
  page: number;
  limit: number;
}

export interface PurchaseLog {
  id: string;
  productId: string | null;
  variantId: string | null;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  productName: string;
  variantInfo: Record<string, unknown> | null;
  purchasedAt: string;
  productImage: string | null;
}

export interface CategoryLimit {
  categoryId: number;
  categoryName: string;
  limit: number;
  used: number;
  remaining: number;
}

export type ProductLimitReason = 'product' | 'variant_group' | 'initial_balance';

export interface ProductLimitLog {
  id: string;
  categoryId: number | null;
  categoryName: string;
  productId: string | null;
  productName: string;
  groupLabel: string | null;
  reason: ProductLimitReason;
  units: number;
  usedAfter: number;
  limitAtTime: number | null;
  remainingAfter: number | null;
  createdAt: string;
}

export interface ProductLimitLogsResponse {
  logs: ProductLimitLog[];
  total: number;
  page: number;
  limit: number;
}

export interface PurchaseLogsResponse {
  logs: PurchaseLog[];
  total: number;
  page: number;
  limit: number;
}

export interface ProductsResponse {
  products: Product[];
  total: number;
  page: number;
  limit: number;
}

export interface DashboardStats {
  totalViews: number;
  viewsGrowthPercent: number;
  wishlistSaves: number;
  wishlistGrowthPercent: number;
  totalProducts: number;
  productsAddedThisWeek: number;
  avgRating: number;
  reviewCount: number;
}

export interface CustomDayTime {
  open: string;
  close: string;
  isClosed: boolean;
}

export interface CustomDayOverride {
  date: string;
  time: CustomDayTime;
}

export type OfferType = 'percentage_off' | 'flat_amount_off' | 'bogo';

export interface PercentageOffConfig {
  discountPercent: number;
  maxDiscountCap?: number;
}

export interface FlatAmountOffConfig {
  flatAmount: number;
}

export interface BogoConfig {
  buyQty: number;
  getQty: number;
  getDiscountPercent: number;
}

export type OfferConfig = PercentageOffConfig | FlatAmountOffConfig | BogoConfig;

export interface Offer {
  id: number;
  title: string;
  description: string | null;
  startDate: string;
  endDate: string;
  offerType: OfferType;
  config: OfferConfig;
  isActive: boolean;
  hasStarted: boolean;
}

export type BoostAudienceType = 'pan_india' | 'state' | 'city';
export type BoostStatus = 'pending' | 'active' | 'completed' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'cancelled';

export interface ProductBoost {
  id: string;
  productId: string;
  variantId: string | null;
  // Every option of the promoted group; null for a whole-product boost.
  variantIds: string[] | null;
  variant?: { id: string; attributes: Record<string, unknown>; isActive: boolean } | null;
  audienceType: BoostAudienceType;
  state: string | null;
  city: string | null;
  dailyBudget: number;
  estimatedImpressionsMin: number;
  estimatedImpressionsMax: number;
  impressionCount: number;
  status: BoostStatus;
  razorpayOrderId: string;
  paymentStatus: PaymentStatus;
  amount: number;
  currency: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  productId: string | null;
  variantId: string | null;
  productName: string;
  productImage: string | null;
  audienceType: BoostAudienceType;
  state: string | null;
  city: string | null;
  dailyBudget: number;
  impressionCount: number;
  status: BoostStatus;
  paymentStatus: PaymentStatus;
  amount: number;
  currency: string;
  createdAt: string;
}

export interface PaymentsResponse {
  payments: Payment[];
  total: number;
  page: number;
  limit: number;
}

export type NotificationFilter = 'all' | 'offers' | 'other';

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  referenceType: string | null;
  referenceId: string | null;
  offerType: OfferType | null;
  productId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationsResponse {
  notifications: Notification[];
  total: number;
  page: number;
  limit: number;
  unreadCount: number;
}

export interface OffersResponse {
  offers: Offer[];
  total: number;
  page: number;
  limit: number;
}

export interface AcceptedOffer extends Offer {
  acceptedCount: number;
}

export interface AcceptedOffersResponse {
  offers: AcceptedOffer[];
  total: number;
  page: number;
  limit: number;
}

export interface OfferDetailResponse {
  offer: Offer;
  acceptedProducts: Product[];
  acceptedProductIds: string[];
}

export interface ProductReview {
  id: string;
  customer: {
    id: string | null;
    name: string;
    image: string | null;
  };
  rating: number;
  review: string;
  images: string[];
  createdAt: string;
}

export interface ProductReviewsResponse {
  reviews: ProductReview[];
  total: number;
  page: number;
  limit: number;
  summary: {
    avgRating: number;
    reviewCount: number;
  };
}

export interface Ledger {
  id: string;
  name: string;
  isDefault: boolean;
  createdAt: string;
}

export interface Expense {
  id: string;
  ledgerId: string;
  ledger: { id: string; name: string };
  amount: number;
  description: string | null;
  expenseDate: string;
  createdAt: string;
}

export interface ExpensesResponse {
  expenses: Expense[];
  total: number;
  page: number;
  limit: number;
}

export type PnlPeriod = 'today' | 'this_month' | 'this_quarter' | 'financial_year' | 'custom';

export interface PnlExpenseItem {
  ledgerId: string;
  ledgerName: string;
  amount: number;
}

export interface PnlSummary {
  totalSales: number;
  totalCost: number;
  totalExpenses: number;
  totalPurchases: number;
  expenses: PnlExpenseItem[];
  openingStockValue: number;
  closingStockValue: number;
  grossProfit: number;
  netProfitLoss: number;
  from: string;
  to: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  attributes: Record<string, unknown>;
  images: string[];
  thumbnails: string[];
  stock: number;
  sellingPrice: number;
  mrp: number | null;
  isActive: boolean;
  createdAt: string;
}

export interface CmsPageSummary {
  id: number;
  title: string;
  slug: string;
  updatedAt: string;
}

export interface CmsPage extends CmsPageSummary {
  content: string;
}

export type KycDocumentType = 'aadhar' | 'aadharBack' | 'pan' | 'registrationCertificate' | 'other';

export type KycDocuments = Record<KycDocumentType, string | null>;

export interface KycRejection {
  documentTypes: KycDocumentType[];
  reason: string | null;
  rejectedAt: string;
  revoked?: boolean;
}

export interface KycDocumentsResponse {
  isVerified: boolean;
  kycDocuments: KycDocuments;
  kycRejection: KycRejection | null;
}
