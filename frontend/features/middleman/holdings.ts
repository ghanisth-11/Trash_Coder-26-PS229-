import { api } from '@/lib/api';
import type { Listing } from '@/lib/types';

/** Mirrors src/domain/pricing.ts: mixed lots and e-waste are sorted before batching. */
export const needsProcessing = (l: Listing) => l.isEwaste || l.category === 'mixed';

/** A purchased lot that can go straight into a category batch (src/services/inventory.ts). */
export const isBatchReady = (l: Listing) =>
  l.status === 'sold' &&
  !l.inventoryId &&
  !l.processedInto?.length &&
  (!needsProcessing(l) || Boolean(l.middlemanInspectedAt));

/** A purchased mixed or e-waste lot that must be split first. */
export const isAwaitingProcessing = (l: Listing) =>
  l.status === 'sold' &&
  !l.inventoryId &&
  needsProcessing(l) &&
  !l.middlemanInspectedAt &&
  !l.processedInto?.length;

/** Bought but not yet handed over. */
export const isIncoming = (l: Listing) => l.status === 'assigned';

/** What a recycler would pay for the lot at its listed sell rate. */
export function recyclerValue(l: Listing) {
  if (l.finalPrice !== null) return l.finalPrice;
  const units = l.priceUnit === 'per_kg' ? l.weight : l.priceUnit === 'per_piece' ? l.quantity : 1;
  return Math.round(l.sellPrice * units * 100) / 100;
}

export const loadHoldings = () =>
  api.inventory().then(({ batches, unaggregated }) => ({ batches: batches.items, lots: unaggregated.items }));
