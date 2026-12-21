import * as Yup from 'yup';

export const adminMfaVerifySchema = Yup.object({
  challengeToken: Yup.string().trim().min(32, 'Invalid verification session').max(256).required('Verification session is required'),
  otp: Yup.string().matches(/^\d{6}$/, 'Enter the 6-digit verification code').required('Verification code is required'),
});

export const adminMfaResendSchema = Yup.object({
  challengeToken: Yup.string().trim().min(32, 'Invalid verification session').max(256).required('Verification session is required'),
  captchaToken: Yup.string().optional(),
  captchaVersion: Yup.string().oneOf(['v2', 'v3']).optional(),
});
