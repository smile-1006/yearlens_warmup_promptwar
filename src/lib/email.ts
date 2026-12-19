import emailjs from '@emailjs/browser';

const SERVICE_ID = import.meta.env.VITE_EMAILJS_SERVICE_ID as string | undefined;
const TEMPLATE_ID = import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string | undefined;
const PUBLIC_KEY = import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string | undefined;

export function emailConfigured(): boolean {
  return Boolean(SERVICE_ID && TEMPLATE_ID && PUBLIC_KEY);
}

export async function sendOtpEmail(
  email: string,
  name: string,
  code: string
): Promise<{ sent: boolean; error?: string }> {
  if (!emailConfigured()) return { sent: false, error: 'not configured' };
  try {
    await emailjs.send(SERVICE_ID!, TEMPLATE_ID!, {
      to_email: email,
      to_name: name,
      otp_code: code,
    }, PUBLIC_KEY!);
    return { sent: true };
  } catch (e) {
    return { sent: false, error: e instanceof Error ? e.message : 'send failed' };
  }
}
