export const PATHS = {
  AUTH: {
    LOGIN:            '/api/admins/login',
    MFA_VERIFY:       '/api/admins/login/mfa/verify',
    MFA_RESEND:       '/api/admins/login/mfa/resend',
    LOGOUT:           '/api/admins/logout',
    FORGOT_PASSWORD:  '/api/admins/forgot-password',
    RESET_PASSWORD:   '/api/admins/reset-password',
  },
  SELLERS: {
    CREATE: '/api/admins/sellers',
    LIST:   '/api/admins/sellers',
    PHOTO:  '/api/admins/sellers/photo',
    BY_ID:    (id: string) => `/api/admins/sellers/${id}`,
    STATUS:   (id: string) => `/api/admins/sellers/${id}/status`,
    KYC_DOCUMENTS: (id: string) => `/api/admins/sellers/${id}/kyc/documents`,
    KYC_VERIFY:    (id: string) => `/api/admins/sellers/${id}/kyc/verify`,
    KYC_REJECT:    (id: string) => `/api/admins/sellers/${id}/kyc/reject`,
    BRANDS:        (id: string) => `/api/admins/sellers/${id}/brands`,
    BRAND_DOCUMENTS: (id: string, brandId: number) => `/api/admins/sellers/${id}/brands/${brandId}/documents`,
  },
  CATEGORIES: {
    LIST:   '/api/admins/categories',
    BY_ID:  (id: number) => `/api/admins/categories/${id}`,
    ICON:   '/api/admins/categories/icon',
  },
  MASTER_CATEGORIES: {
    LIST:   '/api/admins/master-categories',
    BY_ID:  (id: number) => `/api/admins/master-categories/${id}`,
    ICON:   '/api/admins/master-categories/icon',
  },
  BRANDS: {
    LIST:   '/api/admins/brands',
    BY_ID:  (id: number) => `/api/admins/brands/${id}`,
    LOGO:   '/api/admins/brands/logo',
  },
  FAQS: {
    LIST:   '/api/admins/faqs',
    BY_ID:  (id: number) => `/api/admins/faqs/${id}`,
  },
  CMS_PAGES: {
    LIST:   '/api/admins/cms-pages',
    BY_ID:  (id: number) => `/api/admins/cms-pages/${id}`,
  },
  BANNERS: {
    LIST:   '/api/admins/banners',
    BY_ID:  (id: number) => `/api/admins/banners/${id}`,
    IMAGE:  '/api/admins/banners/image',
  },
  OFFERS: {
    LIST:   '/api/admins/offers',
    BY_ID:  (id: number) => `/api/admins/offers/${id}`,
    TOGGLE: (id: number) => `/api/admins/offers/${id}/toggle`,
  },
  PRODUCTS: {
    LIST:   '/api/admins/products',
    BY_ID:  (id: string) => `/api/admins/products/${id}`,
    TOGGLE: (id: string) => `/api/admins/products/${id}/toggle`,
  },
  PAYMENTS: {
    LIST:   '/api/admins/payments',
  },
  APP_CONFIGS: {
    LIST:   '/api/admins/app-configs',
    BY_APP: (app: string) => `/api/admins/app-configs/${app}`,
  },
  CUSTOMERS: {
    LIST:   '/api/admins/customers',
    BY_ID:  (id: string) => `/api/admins/customers/${id}`,
    STATUS: (id: string) => `/api/admins/customers/${id}/status`,
  },
  MOBILE_VERIFY: {
    REQUEST: '/api/admins/mobile/request-otp',
    VERIFY:  '/api/admins/mobile/verify-otp',
  },
  ME: {
    PERMISSIONS: '/api/admins/me/permissions',
  },
  DASHBOARD: {
    RECENT_ACTIVITY: '/api/admins/dashboard/recent-activity',
    STATS: '/api/admins/dashboard/stats',
  },
  SUB_ADMINS: {
    LIST:   '/api/admins/sub-admins',
    CREATE: '/api/admins/sub-admins',
    BY_ID:  (id: string) => `/api/admins/sub-admins/${id}`,
    STATUS: (id: string) => `/api/admins/sub-admins/${id}/status`,
  },
  ROLE_PERMISSIONS: {
    BY_ROLE: (role: string) => `/api/admins/roles/${role}/permissions`,
  },
} as const;
