import twilio from 'twilio';
import { createLogger } from '@/lib/logger';

const logger = createLogger('whatsapp');

let twilioClient: ReturnType<typeof twilio> | null = null;

function getClient(): ReturnType<typeof twilio> {
  if (!twilioClient) {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;

    if (!accountSid || !authToken) {
      throw new Error('Twilio credentials not configured');
    }

    twilioClient = twilio(accountSid, authToken);
  }
  return twilioClient;
}

export async function sendWhatsApp(toPhone: string, message: string): Promise<void> {
  const from = process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886';

  // Normalize Indian phone number to E.164
  const normalizedPhone = normalizePhone(toPhone);
  const to = `whatsapp:${normalizedPhone}`;

  try {
    const client = getClient();
    const msg = await client.messages.create({
      from,
      to,
      body: message,
    });

    logger.info({ sid: msg.sid, to }, 'WhatsApp message sent');
  } catch (err) {
    logger.error({ err, to }, 'Failed to send WhatsApp message');
    throw err;
  }
}

export async function sendSMS(toPhone: string, message: string): Promise<void> {
  const from = process.env.TWILIO_SMS_FROM;
  if (!from) throw new Error('TWILIO_SMS_FROM not configured');

  const normalizedPhone = normalizePhone(toPhone);

  try {
    const client = getClient();
    const msg = await client.messages.create({
      from,
      to: normalizedPhone,
      body: message,
    });

    logger.info({ sid: msg.sid, to: normalizedPhone }, 'SMS sent');
  } catch (err) {
    logger.error({ err }, 'Failed to send SMS');
    throw err;
  }
}

function normalizePhone(phone: string): string {
  // Strip spaces and dashes
  const stripped = phone.replace(/[\s\-()]/g, '');

  // If already E.164
  if (stripped.startsWith('+')) return stripped;

  // Indian number without country code
  if (stripped.length === 10) return `+91${stripped}`;

  // If starts with 91 (Indian)
  if (stripped.startsWith('91') && stripped.length === 12) return `+${stripped}`;

  return stripped;
}
