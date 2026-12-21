import crypto from 'crypto';
import type { Transaction } from 'sequelize';
import sequelize from '../../config/database';
import { Admin } from '../../models/Admin';
import { AdminMfaChallenge } from '../../models/AdminMfaChallenge';
import { createAdminSession, hashToken } from '../../utils/session';
import { sendAdminEmail } from '../../utils/mailer';
import { adminMfaCodeEmail } from '../../utils/emailTemplates/admin/adminMfaCodeEmail';

function positiveIntEnv(name: string, fallback: number): number {
  const value = parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const MFA_OTP_TTL_SECONDS = positiveIntEnv('MFA_OTP_TTL_SECONDS', 600);
const MFA_OTP_MAX_ATTEMPTS = positiveIntEnv('MFA_OTP_MAX_ATTEMPTS', 5);
const MFA_LOCK_MINUTES = positiveIntEnv('MFA_LOCK_MINUTES', 15);
const MFA_RESEND_COOLDOWN_SECONDS = positiveIntEnv('MFA_RESEND_COOLDOWN_SECONDS', 30);
const MFA_MAX_SENDS = positiveIntEnv('MFA_MAX_SENDS', 5);
const MFA_SEND_WINDOW_MINUTES = positiveIntEnv('MFA_SEND_WINDOW_MINUTES', 60);
const MFA_LOCK_MS = MFA_LOCK_MINUTES * 60_000;
const MFA_SEND_WINDOW_MS = MFA_SEND_WINDOW_MINUTES * 60_000;

export interface AdminMfaChallengeResult {
  mfaRequired: true;
  challengeToken: string;
  maskedEmail: string;
  codeExpiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface AdminSessionResult {
  token: string;
  admin: {
    id: string;
    email: string;
    role: string;
  };
}

function mfaError(
  message: string,
  status: number,
  code: string,
  data?: Record<string, number>,
): Error {
  return Object.assign(new Error(message), {
    status,
    errors: [code],
    ...(data ? { data } : {}),
  });
}

function secondsUntil(date: Date, now: Date): number {
  return Math.max(0, Math.ceil((date.getTime() - now.getTime()) / 1000));
}

function describeWait(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

function lockedError(lockedUntil: Date, now: Date): Error {
  const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000));
  return mfaError(
    `Too many incorrect attempts. Please try again in ${describeWait(retryAfterSeconds)}.`,
    429,
    'mfa_locked',
    { retryAfterSeconds },
  );
}

function resendLimitedError(reason: 'cooldown' | 'quota', retryAfterSeconds: number): Error {
  const message = reason === 'quota'
    ? `Too many verification codes requested. Please try again in ${describeWait(retryAfterSeconds)}.`
    : `Please wait ${describeWait(retryAfterSeconds)} before requesting a new code.`;
  return mfaError(message, 429, 'mfa_resend_limited', { retryAfterSeconds });
}

function challengeInvalidError(): Error {
  return mfaError(
    'Verification session is invalid or has expired. Please sign in again.',
    400,
    'mfa_challenge_invalid',
  );
}

function getOtpSecret(): string {
  const secret = process.env.MFA_OTP_SECRET?.trim();
  if (!secret) {
    console.error('[adminMfa] MFA_OTP_SECRET is not configured');
    throw Object.assign(new Error('Verification is temporarily unavailable'), { status: 500 });
  }
  return secret;
}

function generateOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

function generateChallengeToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function hashOtp(secret: string, salt: string, otp: string): string {
  return crypto.createHmac('sha256', secret).update(`${salt}:${otp}`).digest('hex');
}

function otpMatches(storedHash: string, salt: string, otp: string): boolean {
  const expected = Buffer.from(storedHash, 'hex');
  const actual = Buffer.from(hashOtp(getOtpSecret(), salt, otp), 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

function activeWindowStart(challenge: AdminMfaChallenge, now: Date): Date | null {
  if (!challenge.sendWindowStartedAt) return null;
  return now.getTime() - challenge.sendWindowStartedAt.getTime() < MFA_SEND_WINDOW_MS
    ? challenge.sendWindowStartedAt
    : null;
}

function sendGate(
  challenge: AdminMfaChallenge | null,
  now: Date,
): { canSend: boolean; waitSeconds: number; reason: 'cooldown' | 'quota' | null } {
  if (!challenge) return { canSend: true, waitSeconds: 0, reason: null };

  const cooldownEndsAt = challenge.lastSentAt
    ? new Date(challenge.lastSentAt.getTime() + MFA_RESEND_COOLDOWN_SECONDS * 1000)
    : null;
  const cooldownWait = cooldownEndsAt && cooldownEndsAt > now ? secondsUntil(cooldownEndsAt, now) : 0;

  const windowStart = activeWindowStart(challenge, now);
  const quotaWait = windowStart && challenge.sendCount >= MFA_MAX_SENDS
    ? secondsUntil(new Date(windowStart.getTime() + MFA_SEND_WINDOW_MS), now)
    : 0;

  const waitSeconds = Math.max(cooldownWait, quotaWait);
  const reason = waitSeconds === 0
    ? null
    : quotaWait >= cooldownWait
      ? 'quota'
      : 'cooldown';

  return { canSend: waitSeconds === 0, waitSeconds, reason };
}

function hasActiveCode(challenge: AdminMfaChallenge, now: Date): boolean {
  return Boolean(challenge.otpHash && challenge.otpSalt && challenge.otpExpiresAt && challenge.otpExpiresAt > now);
}

function challengeResponse(
  challenge: AdminMfaChallenge,
  challengeToken: string,
  email: string,
  now: Date,
): AdminMfaChallengeResult {
  const codeExpiresInSeconds = challenge.otpExpiresAt
    ? secondsUntil(challenge.otpExpiresAt, now)
    : 0;

  return {
    mfaRequired: true,
    challengeToken,
    maskedEmail: maskEmail(email),
    codeExpiresInSeconds,
    resendAfterSeconds: sendGate(challenge, now).waitSeconds,
  };
}

function issuedCodeValues(
  challenge: AdminMfaChallenge | null,
  tokenHash: string,
  secret: string,
  now: Date,
): {
  tokenHash: string;
  otpHash: string;
  otpSalt: string;
  otpExpiresAt: Date;
  failedAttempts: number;
  lockedUntil: null;
  sendCount: number;
  sendWindowStartedAt: Date;
  lastSentAt: Date;
  otp: string;
} {
  const otp = generateOtp();
  const salt = crypto.randomBytes(16).toString('hex');
  const windowStart = challenge ? activeWindowStart(challenge, now) : null;

  return {
    tokenHash,
    otpHash: hashOtp(secret, salt, otp),
    otpSalt: salt,
    otpExpiresAt: new Date(now.getTime() + MFA_OTP_TTL_SECONDS * 1000),
    failedAttempts: 0,
    lockedUntil: null,
    sendCount: windowStart && challenge ? challenge.sendCount + 1 : 1,
    sendWindowStartedAt: windowStart ?? now,
    lastSentAt: now,
    otp,
  };
}

async function rotateTokenOnly(
  challenge: AdminMfaChallenge,
  transaction: Transaction,
): Promise<{ challengeToken: string; tokenHash: string }> {
  const challengeToken = generateChallengeToken();
  const tokenHash = hashToken(challengeToken);
  await challenge.update({ tokenHash }, { transaction });
  return { challengeToken, tokenHash };
}

async function sendChallengeCode(admin: Admin, challengeToken: string, otp: string): Promise<void> {
  try {
    const expiresInMinutes = Math.max(1, Math.ceil(MFA_OTP_TTL_SECONDS / 60));
    await sendAdminEmail(admin.email, adminMfaCodeEmail(otp, expiresInMinutes));
  } catch (err: unknown) {
    console.error('[adminMfa] verification email delivery failed', {
      adminId: admin.id,
      error: err instanceof Error ? err.name : 'unknown',
    });
    await AdminMfaChallenge.update(
      { otpHash: null, otpSalt: null, otpExpiresAt: null },
      { where: { adminId: admin.id, tokenHash: hashToken(challengeToken) } },
    ).catch(() => undefined);
    throw mfaError('Unable to send verification code. Please try again later.', 503, 'mfa_delivery_failed');
  }
}

async function findChallengeAdminId(challengeToken: string): Promise<string> {
  const challenge = await AdminMfaChallenge.findOne({
    where: { tokenHash: hashToken(challengeToken) },
    attributes: ['adminId'],
  });
  if (!challenge) throw challengeInvalidError();
  return challenge.adminId;
}

export async function startAdminMfa(admin: Admin): Promise<AdminMfaChallengeResult> {
  const issued = await sequelize.transaction(async (transaction) => {
    const lockedAdmin = await Admin.findByPk(admin.id, { transaction, lock: true });
    if (
      !lockedAdmin ||
      !lockedAdmin.isActive ||
      lockedAdmin.email !== admin.email ||
      lockedAdmin.passwordHash !== admin.passwordHash
    ) {
      throw Object.assign(new Error('Invalid credentials'), { status: 401 });
    }

    const now = new Date();
    let challenge = await AdminMfaChallenge.findByPk(admin.id, { transaction, lock: true });

    if (challenge?.lockedUntil && challenge.lockedUntil > now) {
      throw lockedError(challenge.lockedUntil, now);
    }

    const gate = sendGate(challenge, now);
    if (challenge && hasActiveCode(challenge, now) && !gate.canSend) {
      const { challengeToken } = await rotateTokenOnly(challenge, transaction);
      return {
        response: challengeResponse(challenge, challengeToken, lockedAdmin.email, now),
        shouldSend: false as const,
      };
    }

    if (!gate.canSend) {
      throw resendLimitedError(gate.reason ?? 'cooldown', gate.waitSeconds);
    }

    const challengeToken = generateChallengeToken();
    const values = issuedCodeValues(challenge, hashToken(challengeToken), getOtpSecret(), now);
    const { otp, ...challengeValues } = values;

    if (challenge) {
      await challenge.update(challengeValues, { transaction });
    } else {
      challenge = await AdminMfaChallenge.create({
        adminId: lockedAdmin.id,
        ...challengeValues,
      }, { transaction });
    }

    return {
      response: challengeResponse(challenge, challengeToken, lockedAdmin.email, now),
      shouldSend: true as const,
      admin: lockedAdmin,
      otp,
    };
  });

  if (issued.shouldSend) {
    await sendChallengeCode(issued.admin, issued.response.challengeToken, issued.otp);
  }

  return issued.response;
}

export async function resendAdminMfa(challengeToken: string): Promise<AdminMfaChallengeResult> {
  const adminId = await findChallengeAdminId(challengeToken);

  const issued = await sequelize.transaction(async (transaction) => {
    const lockedAdmin = await Admin.findByPk(adminId, { transaction, lock: true });
    const challenge = await AdminMfaChallenge.findByPk(adminId, { transaction, lock: true });
    const tokenHash = hashToken(challengeToken);

    if (!lockedAdmin || !lockedAdmin.isActive || !challenge || challenge.tokenHash !== tokenHash) {
      throw challengeInvalidError();
    }

    const now = new Date();
    if (challenge.lockedUntil && challenge.lockedUntil > now) {
      throw lockedError(challenge.lockedUntil, now);
    }

    const gate = sendGate(challenge, now);
    if (!gate.canSend) {
      throw resendLimitedError(gate.reason ?? 'cooldown', gate.waitSeconds);
    }

    const nextToken = generateChallengeToken();
    const values = issuedCodeValues(challenge, hashToken(nextToken), getOtpSecret(), now);
    const { otp, ...challengeValues } = values;
    await challenge.update(challengeValues, { transaction });

    return {
      response: challengeResponse(challenge, nextToken, lockedAdmin.email, now),
      admin: lockedAdmin,
      otp,
    };
  });

  await sendChallengeCode(issued.admin, issued.response.challengeToken, issued.otp);
  return issued.response;
}

export async function verifyAdminMfa(challengeToken: string, otp: string): Promise<AdminSessionResult> {
  const tokenHash = hashToken(challengeToken);
  const existing = await AdminMfaChallenge.findOne({
    where: { tokenHash },
    attributes: ['adminId'],
  });
  if (!existing) throw challengeInvalidError();

  type VerifyOutcome = { error: Error } | { result: AdminSessionResult };

  const outcome = await sequelize.transaction<VerifyOutcome>(async (transaction) => {
    const admin = await Admin.findByPk(existing.adminId, { transaction, lock: true });
    const challenge = await AdminMfaChallenge.findByPk(existing.adminId, { transaction, lock: true });

    if (!challenge || challenge.tokenHash !== tokenHash) {
      return { error: challengeInvalidError() };
    }

    if (!admin || !admin.isActive) {
      await challenge.destroy({ transaction });
      return { error: challengeInvalidError() };
    }

    const now = new Date();
    if (challenge.lockedUntil && challenge.lockedUntil > now) {
      return { error: lockedError(challenge.lockedUntil, now) };
    }

    if (!challenge.otpHash || !challenge.otpSalt || !challenge.otpExpiresAt || challenge.otpExpiresAt <= now) {
      return {
        error: mfaError(
          'Verification code has expired. Please request a new code.',
          410,
          'mfa_code_expired',
        ),
      };
    }

    if (!otpMatches(challenge.otpHash, challenge.otpSalt, otp)) {
      const attempts = challenge.failedAttempts + 1;
      if (attempts >= MFA_OTP_MAX_ATTEMPTS) {
        const lockedUntil = new Date(now.getTime() + MFA_LOCK_MS);
        await challenge.update({
          failedAttempts: attempts,
          lockedUntil,
          otpHash: null,
          otpSalt: null,
          otpExpiresAt: null,
        }, { transaction });
        return { error: lockedError(lockedUntil, now) };
      }

      await challenge.update({ failedAttempts: attempts }, { transaction });
      const attemptsLeft = MFA_OTP_MAX_ATTEMPTS - attempts;
      return {
        error: mfaError(
          `Invalid verification code. ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left.`,
          422,
          'mfa_code_invalid',
          { attemptsLeft },
        ),
      };
    }

    await challenge.destroy({ transaction });
    const token = await createAdminSession(admin.id, admin.role, transaction);

    return {
      result: {
        token,
        admin: { id: admin.id, email: admin.email, role: admin.role },
      },
    };
  });

  if ('error' in outcome) throw outcome.error;
  return outcome.result;
}

export async function clearAdminMfaChallenge(adminId: string, transaction?: Transaction): Promise<void> {
  await AdminMfaChallenge.destroy({
    where: { adminId },
    ...(transaction ? { transaction } : {}),
  });
}
