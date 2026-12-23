import { AppError, type AiPipeline, type Detection, type Price } from '../domain/index.js';

export interface ImageInput {
  buffer: Buffer;
  mimetype: string;
}

export interface AIResult {
  description: string;
  detection: Detection;
  price: Price;
  provenance: Omit<AiPipeline, 'status' | 'attemptedAt' | 'completedAt' | 'failureCode'>;
}

/** Every outside service the marketplace talks to. Tests replace these. */
export interface Integrations {
  /** Stores an image and returns its public HTTPS URL. */
  upload(image: ImageInput): Promise<string>;
  /** Describes, classifies and prices a photo of scrap. */
  detect(image: ImageInput): Promise<AIResult>;
  /** Estimates reference unit prices for a category. */
  estimate(category: string): Promise<Price>;
  /** Sends a WhatsApp text. */
  send(to: string, text: string): Promise<void>;
}

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/**
 * Accepts JPEG, PNG and WebP by their file signature, not the declared MIME
 * type, and returns the detected type.
 */
export function validateImageInput(image: ImageInput): ImageInput {
  const b = image.buffer;
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  if (!b.length || b.length > MAX_IMAGE_BYTES || !(jpeg || png || webp))
    throw new AppError(
      400,
      'INVALID_IMAGE',
      'Only JPEG, PNG and WebP images up to 8 MB are accepted',
    );
  return { buffer: b, mimetype: jpeg ? 'image/jpeg' : png ? 'image/png' : 'image/webp' };
}
