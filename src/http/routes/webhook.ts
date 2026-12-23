import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { AppError, ensure } from '../../domain/index.js';
import type { Services } from '../../services/index.js';

const WEBHOOK_TIMEOUT_MS = 4000;

const envelope = z
  .object({
    webhookId: z.string().min(1).max(200),
    sessionId: z.string().min(1).max(100),
    event: z.string().min(1).max(120),
    timestamp: z.number().finite(),
    payload: z
      .object({
        message: z
          .object({
            id: z.string().min(1).max(500),
            from: z.string().regex(/^\d{7,15}@c\.us$/),
            body: z.string().max(4000).optional(),
            caption: z.string().max(4000).optional(),
            // Shared WhatsApp locations arrive with these fields.
            lat: z.union([z.number().finite(), z.string().max(40)]).optional(),
            lng: z.union([z.number().finite(), z.string().max(40)]).optional(),
            loc: z.string().max(4000).optional(),
            fromMe: z.boolean().default(false),
            isGroupMsg: z.boolean().default(false),
          })
          .passthrough(),
      })
      .passthrough(),
  })
  .passthrough();

export function secretsMatch(received: string, expected: string | undefined) {
  if (!expected) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * OpenWA webhook. Authenticated by a shared header, deduplicated by session and
 * message ID, and acknowledged only after the message is durably queued.
 */
export function webhookRoutes(services: Services, validate?: (secret: string) => boolean) {
  const router = Router();
  router.post('/whatsapp/openwa/webhook', async (req, res) => {
    const secret = req.get('x-webhook-secret') ?? '';
    const valid = validate
      ? validate(secret)
      : secretsMatch(secret, process.env.OPENWA_WEBHOOK_SECRET);
    ensure(valid, 403, 'INVALID_WEBHOOK_SECRET', 'Invalid OpenWA webhook secret');
    const event = envelope.parse(req.body);
    const message = event.payload.message;
    if (event.event !== 'message.received' || message.fromMe || message.isGroupMsg) {
      res.status(204).end();
      return;
    }
    const payload: Record<string, string> = {
      From: `whatsapp:+${message.from.slice(0, message.from.indexOf('@'))}`,
      Body: message.body || message.caption || '',
    };
    if (message.lat !== undefined) payload.Latitude = String(message.lat);
    if (message.lng !== undefined) payload.Longitude = String(message.lng);
    if (message.loc) {
      payload.Address = message.loc;
      payload.Label = message.loc;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        services.queue.enqueueInbound(`${event.sessionId}:${message.id}`, payload),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () => reject(new AppError(503, 'QUEUE_BUSY', 'Please retry webhook delivery')),
            WEBHOOK_TIMEOUT_MS,
          );
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
    res.status(204).end();
  });
  return router;
}
