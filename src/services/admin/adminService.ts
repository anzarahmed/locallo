import bcrypt from 'bcrypt';
import crypto from 'crypto';
import sequelize from '../../config/database';
import { Admin } from '../../models/Admin';
import { Session } from '../../models/Session';
import { hashToken } from '../../utils/session';
import { sendPasswordResetEmail } from '../../utils/mailer';
import { clearAdminMfaChallenge, startAdminMfa } from './adminMfaService';
import type { AdminMfaChallengeResult } from './adminMfaService';

export async function loginAdmin(email: string, password: string): Promise<AdminMfaChallengeResult> {
  const admin = await Admin.findOne({ where: { email } });

  if (!admin || !admin.isActive) {
    throw Object.assign(new Error('Invalid credentials'), { status: 401 });
  }

  const passwordMatch = await bcrypt.compare(password, admin.passwordHash);
  if (!passwordMatch) {
    throw Object.assign(new Error('Invalid credentials'), { status: 401 });
  }

  return startAdminMfa(admin);
}

export async function logoutAdmin(token: string): Promise<void> {
  await Session.destroy({ where: { tokenHash: hashToken(token), actorType: 'admin' } });
}

export async function forgotAdminPassword(email: string): Promise<void> {
  const admin = await Admin.findOne({ where: { email, isActive: true } });

  if (!admin) {
    throw Object.assign(new Error('No account found with that email'), { status: 404 });
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  await admin.update({
    resetToken: tokenHash,
    resetTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  const resetUrl = `${process.env.ADMIN_PANEL_URL}/reset-password?token=${rawToken}`;
  await sendPasswordResetEmail(email, resetUrl);
}

export async function resetAdminPassword(rawToken: string, newPassword: string): Promise<void> {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const admin = await Admin.findOne({ where: { resetToken: tokenHash } });

  if (
    !admin ||
    !admin.resetTokenExpiresAt ||
    admin.resetTokenExpiresAt < new Date()
  ) {
    throw Object.assign(new Error('Invalid or expired reset token'), { status: 400 });
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await sequelize.transaction(async (transaction) => {
    await admin.update(
      { passwordHash, resetToken: null, resetTokenExpiresAt: null },
      { transaction },
    );
    await clearAdminMfaChallenge(admin.id, transaction);
  });
}
