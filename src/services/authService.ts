import { apiPost } from '../lib/axios';
import { PATHS } from '../api/paths';
import type { Admin } from '../types';

export type CaptchaVersion = 'v2' | 'v3';

export interface MfaChallenge {
  mfaRequired: true;
  challengeToken: string;
  maskedEmail: string;
  codeExpiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface AdminSession {
  token: string;
  admin: Admin;
}

export function beginLogin(
  email: string,
  password: string,
  captchaToken?: string,
  captchaVersion?: CaptchaVersion,
): Promise<MfaChallenge> {
  return apiPost<MfaChallenge>(PATHS.AUTH.LOGIN, { email, password, captchaToken, captchaVersion });
}

export function verifyMfa(challengeToken: string, otp: string): Promise<AdminSession> {
  return apiPost<AdminSession>(PATHS.AUTH.MFA_VERIFY, { challengeToken, otp });
}

export function resendMfa(
  challengeToken: string,
  captchaToken?: string,
  captchaVersion?: CaptchaVersion,
): Promise<MfaChallenge> {
  return apiPost<MfaChallenge>(PATHS.AUTH.MFA_RESEND, {
    challengeToken,
    captchaToken,
    captchaVersion,
  });
}

export function forgotPassword(
  email: string,
  captchaToken?: string,
  captchaVersion?: CaptchaVersion,
): Promise<null> {
  return apiPost<null>(PATHS.AUTH.FORGOT_PASSWORD, { email, captchaToken, captchaVersion });
}

export function resetPassword(token: string, password: string): Promise<null> {
  return apiPost<null>(PATHS.AUTH.RESET_PASSWORD, { token, password });
}

export function logout(token: string): Promise<null> {
  return apiPost<null>(PATHS.AUTH.LOGOUT, undefined, { Authorization: `Bearer ${token}` });
}
