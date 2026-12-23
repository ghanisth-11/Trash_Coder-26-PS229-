import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../domain/index.js';
import { validateImageInput, type ImageInput } from './types.js';

/** Uploads lot photos to Cloudinary and returns the secure URL. */
export function cloudinaryUploader() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  return async (input: ImageInput): Promise<string> => {
    const image = validateImageInput(input);
    if (!process.env.CLOUDINARY_API_SECRET)
      throw new AppError(503, 'UPLOAD_UNAVAILABLE', 'Image storage is not configured');
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'kabadiwala-connect',
          resource_type: 'image',
          timeout: 30000,
          ...(process.env.CLOUDINARY_UPLOAD_PRESET
            ? { upload_preset: process.env.CLOUDINARY_UPLOAD_PRESET }
            : {}),
        },
        (error, result) => {
          if (error || !result) reject(new AppError(503, 'UPLOAD_FAILED', 'Image upload failed'));
          else resolve(result.secure_url);
        },
      );
      stream.end(image.buffer);
    });
  };
}
