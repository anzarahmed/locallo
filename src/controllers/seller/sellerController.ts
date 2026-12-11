import type { Request, Response } from 'express';
import { createSeller, getSellerList, getSellerById, adminUpdateSeller, updateSellerProfile, updateSellerAddress, toggleSellerStatus, updateSellerBrands, getSellerSettingsWithBrandIds, updateSellerSettings, getCustomDay, setCustomDay, clearCustomDay, uploadSellerKycDocument, getOwnKycDocuments as fetchOwnKycDocuments, uploadOwnKycDocument as saveOwnKycDocument, setSellerKycVerification, rejectSellerKycDocuments, uploadSellerBrandDocument, requestSellerAccountDeletion, permanentlyDeleteSellerAccount, SELLER_DELETION_HOLD_DAYS } from '../../services/seller/sellerService';
import { sendSuccess, sendError, handleServiceError } from '../../utils/response';
import { parsePagination } from '../../utils/pagination';
import { Category } from '../../models/Category';
import { Brand } from '../../models/Brand';
import type { User } from '../../models/User';
import type { SellerProfile } from '../../models/SellerProfile';
import type { KycDocumentType, KycDocuments, BrandDocumentType, BrandDocuments } from '../../types';
import { saveImage, getPresignedUrl, getPresignedUrlOrNull, getS3PresignedUrl } from '../../utils/imageStorage';
import { countUnreadNotifications } from '../../services/customer/notificationService';
import { KYC_DOCUMENT_TYPES, hasRequiredKycDocuments } from '../../utils/kyc';

const BRAND_DOCUMENT_TYPES: BrandDocumentType[] = ['certification', 'other'];

async function signKycDocuments(docs: KycDocuments): Promise<KycDocuments> {
  const entries = await Promise.all(
    KYC_DOCUMENT_TYPES.map(async (type) => [type, docs[type] ? await getS3PresignedUrl(docs[type] as string) : null] as const),
  );
  return Object.fromEntries(entries) as unknown as KycDocuments;
}

async function signBrandDocuments(docs: BrandDocuments): Promise<BrandDocuments> {
  const entries = await Promise.all(
    Object.entries(docs).map(async ([brandId, set]) => {
      const signedEntries = await Promise.all(
        (Object.keys(set) as BrandDocumentType[]).map(async (type) => [type, set[type] ? await getS3PresignedUrl(set[type] as string) : null] as const),
      );
      return [brandId, Object.fromEntries(signedEntries)] as const;
    }),
  );
  return Object.fromEntries(entries) as unknown as BrandDocuments;
}

interface CategoryObj { id: number; name: string; slug: string; attributeSchema: unknown[] }
interface BrandObj { id: number; name: string; slug: string }

async function resolveCats(ids: number[]): Promise<CategoryObj[]> {
  if (ids.length === 0) return [];
  const rows = await Category.findAll({ where: { id: ids, isActive: true }, attributes: ['id', 'name', 'slug', 'attributeSchema'] });
  return rows.map(c => ({ id: c.id, name: c.name, slug: c.slug, attributeSchema: c.attributeSchema ?? [] }));
}

async function resolveBrands(ids: number[]): Promise<BrandObj[]> {
  if (ids.length === 0) return [];
  const rows = await Brand.findAll({ where: { id: ids }, attributes: ['id', 'name', 'slug'] });
  return rows.map(b => ({ id: b.id, name: b.name, slug: b.slug }));
}

async function buildSellerResponse(user: User, profile: SellerProfile, categories: CategoryObj[], brands: BrandObj[] = []) {
  return {
    id: user.id,
    mobile: user.mobile,
    countryCode: user.countryCode,
    fullName: user.fullName,
    photo: await getPresignedUrlOrNull(user.profileImage),
    isActive: user.isActive,
    profile: { ...profile.toJSON(), categories, brands },
  };
}

export async function uploadSellerPhoto(req: Request, res: Response): Promise<void> {
  if (!req.file) {
    sendError(res, 'No photo file provided', 400);
    return;
  }
  try {
    const key = await saveImage(req.file, 'sellers');
    const url = await getPresignedUrl(key);
    sendSuccess(res, { url }, 'Photo uploaded', 201);
  } catch (err: unknown) {
    handleServiceError(err, res, 'Failed to upload photo');
  }
}

export async function getProfile(req: Request, res: Response): Promise<void> {
  try {
    const { user, profile } = await getSellerById(req.seller!.id);
    const categories = await resolveCats(profile.categoryIds ?? []);
    const response = await buildSellerResponse(user, profile, categories);
    const unreadNotificationCount = await countUnreadNotifications(req.seller!.id);
    sendSuccess(res, {
      ...response,
      unreadNotificationCount,
      requiredDocsUploaded: hasRequiredKycDocuments(profile.kycDocuments),
    }, 'Profile fetched');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function getSettings(req: Request, res: Response): Promise<void> {
  try {
    const { notificationSettings, brandIds } = await getSellerSettingsWithBrandIds(req.seller!.id);
    const brands = await resolveBrands(brandIds);
    const brandList = brands.map(({ id, name }) => ({ id, name }));
    sendSuccess(res, { notificationSettings, brandList }, 'Settings fetched');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function updateSettings(req: Request, res: Response): Promise<void> {
  try {
    const notificationSettings = await updateSellerSettings(req.seller!.id, req.body);
    sendSuccess(res, { notificationSettings }, 'Settings updated');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function addSeller(req: Request, res: Response): Promise<void> {
  try {
    const { user, profile } = await createSeller(req.body, req.admin!.id);
    const categories = await resolveCats(profile.categoryIds ?? []);
    sendSuccess(res, await buildSellerResponse(user, profile, categories), 'Seller created', 201);
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function updateSeller(req: Request, res: Response): Promise<void> {
  try {
    const { user, profile } = await updateSellerProfile(req.seller!.id, req.body);
    const categories = await resolveCats(profile.categoryIds ?? []);
    sendSuccess(res, await buildSellerResponse(user, profile, categories), 'Profile updated');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function updateAddress(req: Request, res: Response): Promise<void> {
  try {
    const profile = await updateSellerAddress(req.seller!.id, req.body);
    sendSuccess(res, { profile: profile.toJSON() }, 'Address updated');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function deleteAccount(req: Request, res: Response): Promise<void> {
  try {
    await requestSellerAccountDeletion(req.seller!.id);
    sendSuccess(res, null, `Account scheduled for deletion in ${SELLER_DELETION_HOLD_DAYS} days. Log in again during this period to reactivate it.`);
  } catch (err: unknown) {
    handleServiceError(err, res, 'Failed to delete account');
  }
}

export async function removeSeller(req: Request, res: Response): Promise<void> {
  try {
    await permanentlyDeleteSellerAccount(req.params.id as string);
    sendSuccess(res, null, 'Seller permanently deleted');
  } catch (err: unknown) {
    handleServiceError(err, res, 'Failed to delete seller');
  }
}

export async function adminEditSeller(req: Request, res: Response): Promise<void> {
  try {
    const { user, profile } = await adminUpdateSeller(req.params.id as string, req.body);
    const categories = await resolveCats(profile.categoryIds ?? []);
    sendSuccess(res, await buildSellerResponse(user, profile, categories), 'Seller updated');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function getSeller(req: Request, res: Response): Promise<void> {
  try {
    const { user, profile } = await getSellerById(req.params.id as string);
    const categories = await resolveCats(profile.categoryIds ?? []);
    const brands = await resolveBrands(profile.brandIds ?? []);
    const response = await buildSellerResponse(user, profile, categories, brands);
    response.profile.kycDocuments = await signKycDocuments(profile.kycDocuments);
    response.profile.brandDocuments = await signBrandDocuments(profile.brandDocuments);
    sendSuccess(res, response, 'Seller fetched');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function patchSellerBrands(req: Request, res: Response): Promise<void> {
  try {
    const brandIds = (req.body.brandIds as number[]) ?? [];
    const profile = await updateSellerBrands(req.params.id as string, brandIds);
    const brands = await resolveBrands(profile.brandIds ?? []);
    sendSuccess(res, { id: req.params.id, brandIds: profile.brandIds, brands }, 'Brands updated');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

function parseKycUpload(req: Request, res: Response): { documentType: KycDocumentType; file: Express.Multer.File } | null {
  const documentType = req.body?.documentType as string;
  if (!KYC_DOCUMENT_TYPES.includes(documentType as KycDocumentType)) {
    sendError(res, 'Invalid document type', 422);
    return null;
  }
  if (!req.file) {
    sendError(res, 'Document file is required', 422);
    return null;
  }
  return { documentType: documentType as KycDocumentType, file: req.file };
}

export async function uploadKycDocument(req: Request, res: Response): Promise<void> {
  try {
    const parsed = parseKycUpload(req, res);
    if (!parsed) return;
    const { kycDocuments, kycRejection } = await uploadSellerKycDocument(req.params.id as string, parsed.documentType, parsed.file);
    sendSuccess(res, { kycDocuments: await signKycDocuments(kycDocuments), kycRejection }, 'Document uploaded');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function getOwnKycDocuments(req: Request, res: Response): Promise<void> {
  try {
    const { isVerified, kycDocuments, kycRejection } = await fetchOwnKycDocuments(req.seller!.id);
    sendSuccess(res, { isVerified, kycDocuments: await signKycDocuments(kycDocuments), kycRejection }, 'KYC documents fetched');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function uploadOwnKycDocument(req: Request, res: Response): Promise<void> {
  try {
    const parsed = parseKycUpload(req, res);
    if (!parsed) return;
    const { isVerified, kycDocuments, kycRejection } = await saveOwnKycDocument(req.seller!.id, parsed.documentType, parsed.file);
    sendSuccess(res, { isVerified, kycDocuments: await signKycDocuments(kycDocuments), kycRejection }, 'Document uploaded');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function uploadBrandDocument(req: Request, res: Response): Promise<void> {
  try {
    const brandId = Number(req.params.brandId);
    if (!Number.isInteger(brandId) || brandId <= 0) {
      sendError(res, 'Invalid brand id', 422);
      return;
    }
    const documentType = req.body.documentType as string;
    if (!BRAND_DOCUMENT_TYPES.includes(documentType as BrandDocumentType)) {
      sendError(res, 'Invalid document type', 422);
      return;
    }
    if (!req.file) {
      sendError(res, 'Document file is required', 422);
      return;
    }

    const brandDocuments = await uploadSellerBrandDocument(req.params.id as string, brandId, documentType as BrandDocumentType, req.file);
    sendSuccess(res, { brandDocuments: await signBrandDocuments(brandDocuments) }, 'Document uploaded');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function rejectKycDocuments(req: Request, res: Response): Promise<void> {
  try {
    const documentTypes = req.body.documentTypes as KycDocumentType[];
    const reason = typeof req.body.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : null;
    const { kycDocuments, kycRejection } = await rejectSellerKycDocuments(req.params.id as string, documentTypes, reason);
    sendSuccess(res, { kycDocuments: await signKycDocuments(kycDocuments), kycRejection }, 'Documents rejected');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function setKycVerification(req: Request, res: Response): Promise<void> {
  try {
    const verified = Boolean(req.body.verified);
    const profile = await setSellerKycVerification(req.params.id as string, verified, req.admin!.id);
    sendSuccess(res, {
      isVerified: profile.isVerified,
      verifiedBy: profile.verifiedBy,
      verifiedAt: profile.verifiedAt,
      kycRejection: profile.kycRejection ?? null,
    }, verified ? 'Seller verified' : 'Verification revoked');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function getCustomDayOverride(req: Request, res: Response): Promise<void> {
  try {
    const customDayOverride = await getCustomDay(req.seller!.id);
    sendSuccess(res, { customDayOverride }, 'Custom day fetched');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function setCustomDayOverride(req: Request, res: Response): Promise<void> {
  try {
    const customDayOverride = await setCustomDay(req.seller!.id, req.body);
    sendSuccess(res, { customDayOverride }, 'Custom day saved');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function clearCustomDayOverride(req: Request, res: Response): Promise<void> {
  try {
    await clearCustomDay(req.seller!.id);
    sendSuccess(res, { customDayOverride: null }, 'Custom day cleared');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function patchSellerStatus(req: Request, res: Response): Promise<void> {
  try {
    const user = await toggleSellerStatus(req.params.id as string);
    sendSuccess(res, { id: user.id, isActive: user.isActive }, 'Status updated');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function getSellers(req: Request, res: Response): Promise<void> {
  try {
    const { page, limit } = parsePagination(req, 50, 10);
    const offset = (page - 1) * limit;

    const sortBy    = req.query.sortBy    ? String(req.query.sortBy)    : 'createdAt';
    const sortOrder = req.query.sortOrder === 'desc' ? 'DESC' : 'ASC';
    const isActive  = req.query.isActive === 'true'
      ? true
      : req.query.isActive === 'false'
      ? false
      : undefined;
    const categoryId    = req.query.categoryId    ? Number(req.query.categoryId)    : undefined;
    const fullName      = req.query.fullName      ? String(req.query.fullName)      : undefined;
    const businessName  = req.query.businessName  ? String(req.query.businessName)  : undefined;
    const mobile        = req.query.mobile        ? String(req.query.mobile)        : undefined;

    const { sellers, total } = await getSellerList(limit, offset, {
      sortBy, sortOrder, isActive, categoryId, fullName, businessName, mobile,
    });

    const allCategoryIds = [...new Set(sellers.flatMap(u => u.sellerProfile?.categoryIds ?? []))];
    const fetchedCats = await resolveCats(allCategoryIds);
    const categoryMap = new Map(fetchedCats.map(c => [c.id, c]));

    const allBrandIds = [...new Set(sellers.flatMap(u => u.sellerProfile?.brandIds ?? []))];
    const fetchedBrands = await resolveBrands(allBrandIds);
    const brandMap = new Map(fetchedBrands.map(b => [b.id, b]));

    const sellerRows = await Promise.all(sellers.map(async (user) => {
      const profileJson = user.sellerProfile ? user.sellerProfile.toJSON() : null;
      const categories = (user.sellerProfile?.categoryIds ?? [])
        .map(id => categoryMap.get(id))
        .filter((c): c is CategoryObj => c !== undefined);
      const brands = (user.sellerProfile?.brandIds ?? [])
        .map(id => brandMap.get(id))
        .filter((b): b is BrandObj => b !== undefined);
      return {
        id: user.id,
        mobile: user.mobile,
        countryCode: user.countryCode,
        fullName: user.fullName,
        photo: await getPresignedUrlOrNull(user.profileImage),
        businessName: user.sellerProfile?.businessName ?? null,
        email: user.sellerProfile?.email ?? null,
        isActive: user.isActive,
        createdAt: user.createdAt,
        profile: profileJson ? { ...profileJson, categories, brands } : null,
      };
    }));

    sendSuccess(
      res,
      {
        sellers: sellerRows,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      },
      'Sellers fetched',
    );
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}
