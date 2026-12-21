import { Router } from 'express';
import { login, verifyLoginMfa, resendLoginMfa, logout, forgotPassword, resetPassword } from '../../controllers/admin/adminController';
import { addSeller, getSellers, getSeller, adminEditSeller, removeSeller, patchSellerStatus, patchSellerBrands, uploadKycDocument, uploadSellerPhoto, setKycVerification, rejectKycDocuments, uploadBrandDocument } from '../../controllers/seller/sellerController';
import { getCategories, addCategory, editCategory, removeCategory, uploadCategoryIcon } from '../../controllers/admin/categoryController';
import { getMasterCategories, addMasterCategory, editMasterCategory, removeMasterCategory, uploadMasterCategoryIcon } from '../../controllers/admin/masterCategoryController';
import { getBrands, addBrand, editBrand, removeBrand, uploadBrandLogo } from '../../controllers/admin/brandController';
import { getBanners, addBanner, editBanner, removeBanner, uploadBannerImage } from '../../controllers/admin/bannerController';
import { getOffers, getOffer, addOffer, editOffer, toggleOfferStatus, removeOffer } from '../../controllers/admin/offerController';
import { getFaqs, addFaq, editFaq, removeFaq } from '../../controllers/admin/faqController';
import { getCmsPages, addCmsPage, editCmsPage, removeCmsPage } from '../../controllers/admin/cmsPageController';
import {
  getProducts as getAdminProducts,
  getProduct  as getAdminProduct,
  toggleProduct, deleteProduct,
} from '../../controllers/admin/productController';
import { getPayments } from '../../controllers/admin/paymentController';
import { getAppConfigs, editAppConfig } from '../../controllers/admin/appConfigController';
import { requestOtp as requestMobileOtp, verifyOtp as verifyMobileOtp } from '../../controllers/admin/mobileVerificationController';
import { getCustomers, getCustomer, patchCustomerStatus } from '../../controllers/admin/customerController';
import {
  getSubAdmins, addSubAdmin, editSubAdmin, removeSubAdmin, patchSubAdminStatus,
} from '../../controllers/admin/subAdminController';
import {
  fetchRolePermissions, saveRolePermissions, fetchMyPermissions,
} from '../../controllers/admin/rolePermissionController';
import { getRecentActivity, getDashboardStats } from '../../controllers/admin/dashboardController';
import { validate } from '../../middleware/validate';
import upload, { uploadIcon, uploadDocument } from '../../middleware/upload';
import { requireAdmin, requireSuperAdmin, requirePermission } from '../../middleware/auth';
import { verifyRecaptcha } from '../../middleware/recaptcha';
import { adminMfaVerifyLimiter, adminMfaResendLimiter } from '../../middleware/adminMfaRateLimit';
import { adminLoginSchema, forgotPasswordSchema, resetPasswordSchema } from '../../validation/admin/adminSchemas';
import { adminMfaVerifySchema, adminMfaResendSchema } from '../../validation/admin/adminMfaSchemas';
import { createSellerSchema, adminUpdateSellerSchema, updateSellerBrandsSchema, rejectKycDocumentsSchema } from '../../validation/seller/sellerSchemas';
import { createCategorySchema, updateCategorySchema } from '../../validation/admin/categorySchemas';
import { createMasterCategorySchema, updateMasterCategorySchema } from '../../validation/admin/masterCategorySchemas';
import { createBrandSchema, updateBrandSchema } from '../../validation/admin/brandSchemas';
import { createBannerSchema, updateBannerSchema } from '../../validation/admin/bannerSchemas';
import { createOfferSchema, updateOfferSchema } from '../../validation/admin/offerSchemas';
import { createFaqSchema, updateFaqSchema } from '../../validation/admin/faqSchemas';
import { createCmsPageSchema, updateCmsPageSchema } from '../../validation/admin/cmsPageSchemas';
import { requestMobileOtpSchema, verifyMobileOtpSchema } from '../../validation/admin/mobileVerificationSchemas';
import { createSubAdminSchema, updateSubAdminSchema } from '../../validation/admin/subAdminSchemas';
import { updateRolePermissionsSchema } from '../../validation/admin/rolePermissionSchemas';
import { updateAppConfigSchema } from '../../validation/admin/appConfigSchemas';
import { runTestCronSchema } from '../../validation/admin/testCronSchemas';
import { getTestCronJobs, postRunTestCronJob } from '../../controllers/admin/testCronController';

const router = Router();

// Public auth
router.post('/login',                  validate(adminLoginSchema),     verifyRecaptcha('login'),           login);
router.post('/login/mfa/verify',       adminMfaVerifyLimiter, validate(adminMfaVerifySchema), verifyLoginMfa);
router.post('/login/mfa/resend',       adminMfaResendLimiter, validate(adminMfaResendSchema), verifyRecaptcha('admin_mfa_resend'), resendLoginMfa);
router.post('/forgot-password',        validate(forgotPasswordSchema), verifyRecaptcha('forgot_password'), forgotPassword);
router.post('/reset-password',         validate(resetPasswordSchema),  resetPassword);

// Mobile OTP (admin-initiated, any admin role)
router.post('/mobile/request-otp', requireAdmin, validate(requestMobileOtpSchema), requestMobileOtp);
router.post('/mobile/verify-otp',  requireAdmin, validate(verifyMobileOtpSchema),  verifyMobileOtp);

// My permissions (any authenticated admin)
router.post('/logout',         requireAdmin, logout);
router.get('/me/permissions', requireAdmin, fetchMyPermissions);

// Dashboard (any authenticated admin)
router.get('/dashboard/recent-activity', requireAdmin, getRecentActivity);
router.get('/dashboard/stats',           requireAdmin, getDashboardStats);

// Sub-admin management (super_admin only)
router.get   ('/sub-admins',          requireAdmin, requireSuperAdmin, getSubAdmins);
router.post  ('/sub-admins',          requireAdmin, requireSuperAdmin, validate(createSubAdminSchema), addSubAdmin);
router.put   ('/sub-admins/:id',      requireAdmin, requireSuperAdmin, validate(updateSubAdminSchema), editSubAdmin);
router.delete('/sub-admins/:id',      requireAdmin, requireSuperAdmin, removeSubAdmin);
router.patch ('/sub-admins/:id/status', requireAdmin, requireSuperAdmin, patchSubAdminStatus);

// Role permissions (super_admin only)
router.get('/roles/:role/permissions', requireAdmin, requireSuperAdmin, fetchRolePermissions);
router.put('/roles/:role/permissions', requireAdmin, requireSuperAdmin, validate(updateRolePermissionsSchema), saveRolePermissions);

// Sellers
router.post  ('/sellers/photo',       requireAdmin, upload.single('photo'), uploadSellerPhoto);
router.post  ('/sellers',             requireAdmin, requirePermission('sellers', 'add'),    validate(createSellerSchema),     addSeller);
router.get   ('/sellers',             requireAdmin, requirePermission('sellers', 'list'),   getSellers);
router.get   ('/sellers/:id',         requireAdmin, requirePermission('sellers', 'view'),   getSeller);
router.put   ('/sellers/:id',         requireAdmin, requirePermission('sellers', 'edit'),   validate(adminUpdateSellerSchema), adminEditSeller);
router.delete('/sellers/:id',         requireAdmin, requirePermission('sellers', 'delete'), removeSeller);
router.patch ('/sellers/:id/status',  requireAdmin, requirePermission('sellers', 'edit'),   patchSellerStatus);
router.post  ('/sellers/:id/kyc/documents', requireAdmin, requirePermission('sellers', 'edit'), upload.single('document'), uploadKycDocument);
router.patch ('/sellers/:id/kyc/verify',    requireAdmin, requirePermission('sellers', 'edit'), setKycVerification);
router.post  ('/sellers/:id/kyc/reject',    requireAdmin, requirePermission('sellers', 'edit'), validate(rejectKycDocumentsSchema), rejectKycDocuments);
router.patch ('/sellers/:id/brands',        requireAdmin, requireSuperAdmin, validate(updateSellerBrandsSchema), patchSellerBrands);
router.post  ('/sellers/:id/brands/:brandId/documents', requireAdmin, requireSuperAdmin, uploadDocument.single('document'), uploadBrandDocument);

// Customers
router.get   ('/customers',           requireAdmin, requirePermission('customers', 'list'),   getCustomers);
router.get   ('/customers/:id',       requireAdmin, requirePermission('customers', 'view'),   getCustomer);
router.patch ('/customers/:id/status',requireAdmin, requirePermission('customers', 'edit'),   patchCustomerStatus);

// Master Categories (GET is public — used for the Category form's dropdown)
router.get   ('/master-categories',          getMasterCategories);
router.post  ('/master-categories/icon',     requireAdmin, uploadIcon.single('icon'), uploadMasterCategoryIcon);
router.post  ('/master-categories',          requireAdmin, requirePermission('masterCategories', 'add'),    validate(createMasterCategorySchema), addMasterCategory);
router.put   ('/master-categories/:id',      requireAdmin, requirePermission('masterCategories', 'edit'),   validate(updateMasterCategorySchema), editMasterCategory);
router.delete('/master-categories/:id',      requireAdmin, requirePermission('masterCategories', 'delete'), removeMasterCategory);

// Categories (GET is public — used for dropdowns in other UIs)
router.get   ('/categories',          getCategories);
router.post  ('/categories/icon',     requireAdmin, uploadIcon.single('icon'), uploadCategoryIcon);
router.post  ('/categories',          requireAdmin, requirePermission('categories', 'add'),    validate(createCategorySchema), addCategory);
router.put   ('/categories/:id',      requireAdmin, requirePermission('categories', 'edit'),   validate(updateCategorySchema), editCategory);
router.delete('/categories/:id',      requireAdmin, requirePermission('categories', 'delete'), removeCategory);

// Brands
router.get   ('/brands',              requireAdmin, requirePermission('brands', 'list'),   getBrands);
router.post  ('/brands/logo',         requireAdmin, uploadIcon.single('logo'), uploadBrandLogo);
router.post  ('/brands',              requireAdmin, requirePermission('brands', 'add'),    validate(createBrandSchema), addBrand);
router.put   ('/brands/:id',          requireAdmin, requirePermission('brands', 'edit'),   validate(updateBrandSchema), editBrand);
router.delete('/brands/:id',          requireAdmin, requirePermission('brands', 'delete'), removeBrand);

// Banners
router.get   ('/banners',             requireAdmin, requirePermission('banners', 'list'),   getBanners);
router.post  ('/banners/image',       requireAdmin, upload.single('image'), uploadBannerImage);
router.post  ('/banners',             requireAdmin, requirePermission('banners', 'add'),    validate(createBannerSchema), addBanner);
router.put   ('/banners/:id',         requireAdmin, requirePermission('banners', 'edit'),   validate(updateBannerSchema), editBanner);
router.delete('/banners/:id',         requireAdmin, requirePermission('banners', 'delete'), removeBanner);

// Offers
router.get   ('/offers',              requireAdmin, requirePermission('offers', 'list'),   getOffers);
router.get   ('/offers/:id',          requireAdmin, requirePermission('offers', 'view'),   getOffer);
router.post  ('/offers',              requireAdmin, requirePermission('offers', 'add'),    validate(createOfferSchema), addOffer);
router.put   ('/offers/:id',          requireAdmin, requirePermission('offers', 'edit'),   validate(updateOfferSchema), editOffer);
router.patch ('/offers/:id/toggle',   requireAdmin, requirePermission('offers', 'edit'),   toggleOfferStatus);
router.delete('/offers/:id',          requireAdmin, requirePermission('offers', 'delete'), removeOffer);

// FAQs
router.get   ('/faqs',                requireAdmin, requirePermission('faqs', 'list'),   getFaqs);
router.post  ('/faqs',                requireAdmin, requirePermission('faqs', 'add'),    validate(createFaqSchema), addFaq);
router.put   ('/faqs/:id',            requireAdmin, requirePermission('faqs', 'edit'),   validate(updateFaqSchema), editFaq);
router.delete('/faqs/:id',            requireAdmin, requirePermission('faqs', 'delete'), removeFaq);

// CMS Pages
router.get   ('/cms-pages',           requireAdmin, requirePermission('cmsPages', 'list'),   getCmsPages);
router.post  ('/cms-pages',           requireAdmin, requirePermission('cmsPages', 'add'),    validate(createCmsPageSchema), addCmsPage);
router.put   ('/cms-pages/:id',       requireAdmin, requirePermission('cmsPages', 'edit'),   validate(updateCmsPageSchema), editCmsPage);
router.delete('/cms-pages/:id',       requireAdmin, requirePermission('cmsPages', 'delete'), removeCmsPage);

// Products
router.get   ('/products',              requireAdmin, requirePermission('products', 'list'),   getAdminProducts);
router.get   ('/products/:id',          requireAdmin, requirePermission('products', 'view'),   getAdminProduct);
router.patch ('/products/:id/toggle',   requireAdmin, requirePermission('products', 'edit'),   toggleProduct);
router.delete('/products/:id',          requireAdmin, requirePermission('products', 'delete'), deleteProduct);

// Payments (super_admin only)
router.get   ('/payments',              requireAdmin, requireSuperAdmin,   getPayments);

// App configs — version / force update / maintenance per app + platform (super_admin only)
router.get   ('/app-configs',           requireAdmin, requireSuperAdmin,   getAppConfigs);
router.put   ('/app-configs/:app',      requireAdmin, requireSuperAdmin,   validate(updateAppConfigSchema), editAppConfig);

// Temporary QA helper: run a notification cron job on demand. Public on purpose — remove before production.
router.get ('/test/crons',     getTestCronJobs);
router.post('/test/crons/run', validate(runTestCronSchema), postRunTestCronJob);

export default router;
