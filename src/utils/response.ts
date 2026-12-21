import type { Response } from 'express';

export function sendSuccess<T>(res: Response, data: T, message = '', status = 200): void {
  const body: { success: true; message: string; data: T } = { success: true, message, data };
  res.status(status).json(body);
}

export function sendError(
  res: Response,
  message: string,
  status = 500,
  errors?: string[],
): void {
  const body: { success: false; message: string; errors?: string[] } = { success: false, message };
  if (errors) body.errors = errors;
  res.status(status).json(body);
}

export function handleServiceError(err: unknown, res: Response, fallback = 'Internal server error'): void {
  const e = err as { message?: string; status?: number; data?: unknown; errors?: string[] };
  if (e.data !== undefined || e.errors !== undefined) {
    res.status(e.status ?? 500).json({
      success: false,
      message: e.message ?? fallback,
      ...(e.errors !== undefined ? { errors: e.errors } : {}),
      ...(e.data !== undefined ? { data: e.data } : {}),
    });
    return;
  }
  sendError(res, e.message ?? fallback, e.status ?? 500);
}
