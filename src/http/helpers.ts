import type { Request } from 'express';
import { AppError } from '../domain/index.js';
import { validateImageInput } from '../integrations/index.js';
import * as v from '../validation.js';

/** A validated document ID from the route. */
export const param = (req: Request, key = 'id') => v.id.parse(req.params[key]);

/**
 * Cursor pagination in stable ID order: `{ items, nextCursor }`. Pass `limit`
 * (1–100) and `after` (the previous `nextCursor`).
 */
export function paginate<T extends { id: string }>(items: T[], query: unknown) {
  const { limit, after } = v.page.parse(query);
  const sorted = [...items]
    .sort((a, b) => a.id.localeCompare(b.id))
    .filter((i) => !after || i.id > after);
  return {
    items: sorted.slice(0, limit),
    nextCursor: sorted.length > limit ? sorted[limit - 1]!.id : null,
  };
}

/** The uploaded `photo`, checked by signature, or undefined. */
export function uploadedImage(req: Request) {
  if (!req.file) return undefined;
  return validateImageInput({ buffer: req.file.buffer, mimetype: req.file.mimetype });
}

/** The request body, with a multipart `geo` JSON string decoded. */
export function formBody(req: Request) {
  const body = req.body ?? {};
  if (req.is('multipart/form-data') && typeof body.geo === 'string') {
    try {
      body.geo = JSON.parse(body.geo);
    } catch {
      throw new AppError(400, 'INVALID_INPUT', 'geo must be JSON');
    }
  }
  return body;
}
