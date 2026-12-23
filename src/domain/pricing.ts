import type { Geo, Listing, Role } from './types.js';

export const roundMoney = (value: number) => Math.round(value * 100) / 100;

/** Great-circle distance in kilometres. */
export function distanceKm(a: Geo, b: Geo): number {
  const r = Math.PI / 180;
  const d =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(d), Math.sqrt(1 - d));
}

/**
 * The total price a buyer pays for a listing. An operator's QC price is already
 * a lot total. Otherwise middlemen pay the buy rate and recyclers the sell rate,
 * multiplied by weight, quantity or one, depending on the unit.
 */
export function totalPrice(listing: Listing, buyerRole: Role): number {
  if (listing.finalPrice !== null) return listing.finalPrice;
  const rate = buyerRole === 'middleman' ? listing.buyPrice : listing.sellPrice;
  const units =
    listing.priceUnit === 'per_kg'
      ? listing.weight
      : listing.priceUnit === 'per_piece'
        ? listing.quantity
        : 1;
  return roundMoney(rate * units);
}

/** Mixed lots and e-waste must go through a middleman before a recycler buys them. */
export const needsMiddlemanProcessing = (listing: Pick<Listing, 'isEwaste' | 'category'>) =>
  listing.isEwaste || listing.category === 'mixed';
