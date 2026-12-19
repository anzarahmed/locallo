const MSG91_FLOW_URL = 'https://control.msg91.com/api/v5/flow';

interface Msg91Response {
  type: 'success' | 'error';
  message: string;
  request_id?: string;
}
  
export async function sendOtp(countryCode: string, phoneNumber: string, otp: string): Promise<void> {
  const mobile = `${countryCode.replace('+', '')}${phoneNumber}`;

  if (!process.env.MSG91_AUTH_KEY || !process.env.MSG91_TEMPLATE_ID) {
    throw new Error('MSG91 AUTH_KEY or TEMPLATE_ID missing');
  }

  const url = `${MSG91_FLOW_URL}?authkey=${encodeURIComponent(process.env.MSG91_AUTH_KEY)}&accept=application/json&content-type=application/json`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      template_id: process.env.MSG91_TEMPLATE_ID,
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
