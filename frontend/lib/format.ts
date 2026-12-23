import type { PriceUnit } from './types';

export const inr = (amount: number) =>
  `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const unitLabel = (unit: PriceUnit) =>
  unit === 'per_kg' ? 'kg' : unit === 'per_piece' ? 'piece' : 'lot';

export const weight = (kg: number) =>
  `${kg.toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg`;

/** "paper", "copper-scrap" → "Paper", "Copper scrap" */
export const humanize = (value: string) => {
  const text = value.replace(/[-_]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * Dates and relative times follow the app language (set by LanguageProvider
 * before it renders). Digits stay Latin, matching prices and weights.
 */
let locale = 'en-IN-u-nu-latn';
let relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
export function setFormatLanguage(language: string) {
  const next = `${language}-IN-u-nu-latn`;
  if (next === locale) return;
  locale = next;
  relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
}

export function timeAgo(iso: string, now = Date.now()) {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const steps: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of steps)
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  return relative.format(0, 'second'); // "now", "अभी", …
}

/** Address plus locality, leaving out the locality when the address already names it. */
export function place({ address, locality }: { address: string; locality: string }) {
  const showLocality = locality && !address.toLowerCase().includes(locality.toLowerCase());
  return [address, showLocality ? locality : ''].filter(Boolean).join(', ');
}

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export const newestFirst = <T extends { createdAt?: string; ts?: string }>(items: T[]) =>
  [...items].sort((a, b) => (b.createdAt ?? b.ts ?? '').localeCompare(a.createdAt ?? a.ts ?? ''));

/** What an aggregator pays for a whole lot: the QC total, or rate × units. */
export function lotTotal(listing: {
  finalPrice: number | null;
  buyPrice: number;
  priceUnit: PriceUnit;
  weight: number;
  quantity: number;
}) {
  if (listing.finalPrice !== null) return listing.finalPrice;
  const units =
    listing.priceUnit === 'per_kg' ? listing.weight : listing.priceUnit === 'per_piece' ? listing.quantity : 1;
  return Math.round(listing.buyPrice * units * 100) / 100;
}
