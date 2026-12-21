import rateLimit from 'express-rate-limit';
import type { RequestHandler } from 'express';

function positiveIntEnv(name: string, fallback: number): number {
  const value = parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const WINDOW_MS = positiveIntEnv('ADMIN_MFA_RATE_LIMIT_WINDOW_MS', 10 * 60_000);
const VERIFY_LIMIT = positiveIntEnv('ADMIN_MFA_VERIFY_RATE_LIMIT', 30);
const RESEND_LIMIT = positiveIntEnv('ADMIN_MFA_RESEND_RATE_LIMIT', 10);

function adminMfaLimiter(limit: number): RequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res, _next, options) => {
      res.status(options.statusCode).json({
        success: false,
        message: 'Too many verification requests. Please try again later.',
        errors: ['mfa_rate_limited'],
        data: { retryAfterSeconds: Math.ceil(options.windowMs / 1000) },
      });
    },
  });
}

export const adminMfaVerifyLimiter = adminMfaLimiter(VERIFY_LIMIT);
export const adminMfaResendLimiter = adminMfaLimiter(RESEND_LIMIT);
