import type { PriceReference } from '../domain/index.js';
import type { Context } from './context.js';

/** Reference prices. Manual operator/admin prices outrank AI estimates. */
export class Prices {
  constructor(private readonly ctx: Context) {}

  async list() {
    return (await this.ctx.store.query('priceReference')).sort((a, b) =>
      a.category.localeCompare(b.category),
    );
  }

  async setManual(
    category: string,
    input: Pick<PriceReference, 'buyPrice' | 'sellPrice' | 'priceUnit' | 'priceNote'>,
  ) {
    const price: PriceReference = {
      ...input,
      id: category,
      category,
      currency: 'INR',
      marketTrend: 'stable',
      source: 'operator_manual',
      lastUpdated: this.ctx.now(),
    };
    await this.ctx.store.run(async (tx) => tx.set('priceReference', category, price));
    return price;
  }
}
