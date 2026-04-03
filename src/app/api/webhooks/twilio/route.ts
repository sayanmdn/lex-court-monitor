import { NextRequest, NextResponse } from 'next/server';
import { createLogger } from '@/lib/logger';

const logger = createLogger('twilio-webhook');

// Twilio sends form-encoded data for incoming WhatsApp messages
export async function POST(req: NextRequest) {
  const body = await req.text();
  const params = new URLSearchParams(body);

  const from = params.get('From') ?? '';
  const messageBody = params.get('Body') ?? '';
  const messageSid = params.get('MessageSid') ?? '';

  logger.info({ from, messageSid }, 'Incoming WhatsApp message');

  // Auto-reply for common commands
  const response = handleIncomingMessage(from, messageBody.trim().toUpperCase());

  // Return TwiML response
  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${response ? `<Message>${response}</Message>` : ''}
</Response>`;

  return new NextResponse(twiml, {
    headers: { 'Content-Type': 'text/xml' },
  });
}

function handleIncomingMessage(from: string, message: string): string | null {
  switch (message) {
    case 'STOP':
    case 'UNSUBSCRIBE':
      return 'You have been unsubscribed from eCourts Tracker notifications.';
    case 'START':
    case 'SUBSCRIBE':
      return 'Welcome back to eCourts Tracker! You will receive case update notifications.';
    case 'HELP':
      return `eCourts Tracker Commands:
STOP - Stop notifications
START - Resume notifications
HELP - Show this message

Visit ${process.env.NEXT_PUBLIC_APP_URL} to manage your cases.`;
    default:
      return null;
  }
}
