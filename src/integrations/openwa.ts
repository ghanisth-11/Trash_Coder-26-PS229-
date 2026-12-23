import { z } from 'zod';

const sendResult = z.object({ success: z.literal(true), data: z.string().min(1) }).passthrough();

/** Normalises `whatsapp:+91…`, `+91…` or digits into a bare WhatsApp number. */
export function whatsappDigits(to: string) {
  const digits = to
    .replace(/^whatsapp:\+/, '')
    .replace(/^\+/, '')
    .replace(/\D/g, '');
  if (!/^\d{7,15}$/.test(digits)) throw new Error('Invalid WhatsApp recipient');
  return digits;
}

/** Sends a text through a private OpenWA Easy API service. */
export function openwaSender() {
  return async (to: string, text: string) => {
    const baseUrl = process.env.OPENWA_API_URL?.replace(/\/$/, '');
    const apiKey = process.env.OPENWA_API_KEY;
    if (!baseUrl || !apiKey) throw new Error('OpenWA is not configured');
    const response = await fetch(`${baseUrl}/api/sendText`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify({ to: `${whatsappDigits(to)}@c.us`, text }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('OpenWA delivery failed');
    if (!sendResult.safeParse(await response.json().catch(() => null)).success)
      throw new Error('OpenWA returned an invalid delivery response');
  };
}
