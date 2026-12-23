import { cloudinaryUploader } from './cloudinary.js';
import { gemini } from './gemini.js';
import { openwaSender } from './openwa.js';
import type { Integrations } from './types.js';

export * from './types.js';
export { defaultModel, PROMPT_VERSION } from './gemini.js';

/** The production integrations: Cloudinary, Gemini and OpenWA. */
export function realIntegrations(): Integrations {
  const ai = gemini();
  return {
    upload: cloudinaryUploader(),
    detect: ai.detect,
    estimate: (category) => ai.estimate(category),
    send: openwaSender(),
  };
}
