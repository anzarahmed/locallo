const MSG91_FLOW_URL = 'https://control.msg91.com/api/v5/flow';

export type OtpPurpose = 'SELLER_LOGIN' | 'CUSTOMER_LOGIN' | 'SELLER_MOBILE_VERIFICATION';

const TEMPLATE_ID_ENV: Record<OtpPurpose, string> = {
  SELLER_LOGIN: 'MSG91_SELLER_LOGIN_TEMPLATE_ID',
  CUSTOMER_LOGIN: 'MSG91_CUSTOMER_LOGIN_TEMPLATE_ID',
  SELLER_MOBILE_VERIFICATION: 'MSG91_SELLER_MOBILE_VERIFICATION_TEMPLATE_ID',
};

interface Msg91Response {
  type: 'success' | 'error';
  message: string;
  request_id?: string;
}
  
export async function sendOtp(
  countryCode: string,
  phoneNumber: string,
  otp: string,
  purpose: OtpPurpose,
): Promise<void> {
  const mobile = `${countryCode.replace('+', '')}${phoneNumber}`;
  const templateIdEnv = TEMPLATE_ID_ENV[purpose];
  const templateId = process.env[templateIdEnv];

  if (!process.env.MSG91_AUTH_KEY || !templateId) {
    throw new Error(`MSG91 AUTH_KEY or ${templateIdEnv} missing`);
  }

  const url = `${MSG91_FLOW_URL}?authkey=${encodeURIComponent(process.env.MSG91_AUTH_KEY)}&accept=application/json&content-type=application/json`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      template_id: templateId,
      recipients: [
        {
          mobiles: mobile,
          alphanumeric: otp,
        },
      ],
    }),
  });

  const text = await response.text();
  let data: Msg91Response;
  try {
    data = JSON.parse(text) as Msg91Response;
  } catch {
    console.error('[MSG91] non-JSON response:', { mobile, status: response.status, body: text });
    throw new Error(`MSG91: unexpected response (HTTP ${response.status})`);
  }

  console.log('[MSG91]', { mobile, status: response.status, response: data });

  if (!response.ok || data.type === 'error') {
    throw new Error(`MSG91: ${data.message}`);
  }
}
