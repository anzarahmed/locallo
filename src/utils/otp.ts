function otpBypassConfig(): { mobile: string; code: string } | null {
  const mobile = process.env.OTP_BYPASS_MOBILE?.trim();
  const code = process.env.OTP_BYPASS_CODE?.trim();
  return mobile && code ? { mobile, code } : null;
}

export function isOtpBypassed(phoneNumber: string): boolean {
  return otpBypassConfig()?.mobile === phoneNumber;
}

export function generateOtp(phoneNumber?: string): string {
  const bypass = otpBypassConfig();
  if (phoneNumber && bypass && phoneNumber === bypass.mobile) return bypass.code;
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function makeOtpExpiresAt(): Date {
  const ttl = parseInt(process.env.OTP_TTL_SECONDS ?? '300', 10);
  return new Date(Date.now() + ttl * 1000);
}
