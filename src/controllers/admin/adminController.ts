import type { Request, Response } from 'express';
import { loginAdmin, logoutAdmin, forgotAdminPassword, resetAdminPassword } from '../../services/admin/adminService';
import { resendAdminMfa, verifyAdminMfa } from '../../services/admin/adminMfaService';
import { sendSuccess, handleServiceError } from '../../utils/response';

export async function login(req: Request, res: Response): Promise<void> {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const result = await loginAdmin(email, password);
    sendSuccess(res, result, 'Verification code sent');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function verifyLoginMfa(req: Request, res: Response): Promise<void> {
  try {
    const { challengeToken, otp } = req.body as { challengeToken: string; otp: string };
    const result = await verifyAdminMfa(challengeToken, otp);
    sendSuccess(res, result, 'Login successful');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function resendLoginMfa(req: Request, res: Response): Promise<void> {
  try {
    const { challengeToken } = req.body as { challengeToken: string };
    const result = await resendAdminMfa(challengeToken);
    sendSuccess(res, result, 'Verification code sent');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  try {
    await logoutAdmin(req.headers.authorization!.slice(7));
    sendSuccess(res, null, 'Logged out successfully');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  try {
    const { email } = req.body as { email: string };
    await forgotAdminPassword(email);
    sendSuccess(res, null, 'If that email exists, a reset link has been sent');
  } catch (err: unknown) {
    console.error('[forgotPassword]', err);
    handleServiceError(err, res);
  }
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  try {
    const { token, password } = req.body as { token: string; password: string };
    await resetAdminPassword(token, password);
    sendSuccess(res, null, 'Password reset successfully');
  } catch (err: unknown) {
    handleServiceError(err, res);
  }
}
