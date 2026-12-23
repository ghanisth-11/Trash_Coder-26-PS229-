/** Category slugs used across listings, shops, batches and price references. */
export const categories = [
  'electronic-battery',
  'ram-storage',
  'integrated-circuits',
  'ewaste-cables',
  'copper-scrap',
  'paper',
  'cardboard',
  'plastic',
  'metal',
  'glass',
  'mixed',
  'other',
] as const;
export type Category = (typeof categories)[number];

/** Categories a collector can list directly without a photo check. */
export const knownCategories = [
  'paper',
  'cardboard',
  'plastic',
  'metal',
  'glass',
  'mixed',
  'other',
] as const;

export const ewasteCategories = [
  'electronic-battery',
  'ram-storage',
  'integrated-circuits',
  'ewaste-cables',
] as const;

export const isEwasteCategory = (category: string) =>
  (ewasteCategories as readonly string[]).includes(category);

/** Copper, PCBs and precious metals always need an operator check. */
export const isHighValueMaterial = (text: string) =>
  /copper|pcb|gold|silver|platinum|palladium/i.test(text);

const aliases: Record<string, string> = {
  'RAM / Storage': 'ram-storage',
  'ICs / Integrated Circuits': 'integrated-circuits',
  'Electronic Battery': 'electronic-battery',
  'E-waste Cables': 'ewaste-cables',
  'Copper Scrap': 'copper-scrap',
};

/** Normalises an AI or display label into a category slug. */
export function slug(value: string) {
  return (
    aliases[value] ??
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  );
}
