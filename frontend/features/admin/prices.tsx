'use client';

import { useState } from 'react';
import { Button, Card, Field, Loadable, Modal, Notice, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { humanize, inr, shortDate, unitLabel } from '@/lib/format';
import { categoryLabel, shopCategories } from '@/lib/materials';
import { useT } from '@/lib/language';
import type { PriceReference, PriceUnit } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';

/** Reference rates. A manual rate replaces the AI estimate for new lots in that category. */
export function AdminPrices() {
  const t = useT();
  const { data, error, loading, reload } = useData(() => api.prices().then((p) => p.items));
  const [editing, setEditing] = useState<string | null>(null);
  const byCategory = new Map(data?.map((p) => [p.category, p]) ?? []);
  const rows = [...new Set([...shopCategories, ...byCategory.keys()])];

  return (
    <div className="page">
      <PageHeader title={t('Prices')} subtitle={t('Reference rates used to price new lots. Your rate overrides the AI estimate.')} />
      <Card>
        <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('Material')}</th>
                  <th>{t('Aggregator pays')}</th>
                  <th>{t('Recycler pays')}</th>
                  <th>{t('Source')}</th>
                  <th>
                    <span className="sr-only">{t('Edit')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((category) => {
                  const price = byCategory.get(category);
                  return (
                    <tr key={category}>
                      <td>
                        <b>{t(categoryLabel(category))}</b>
                      </td>
                      <td>{price ? `${inr(price.buyPrice)} / ${t(unitLabel(price.priceUnit))}` : '—'}</td>
                      <td>{price ? `${inr(price.sellPrice)} / ${t(unitLabel(price.priceUnit))}` : '—'}</td>
                      <td className="muted small">
                        {price ? `${t(price.source === 'operator_manual' ? 'Manual' : 'AI estimate')} · ${shortDate(price.lastUpdated)}` : t('Not set')}
                      </td>
                      <td>
                        <Button size="sm" variant="secondary" onClick={() => setEditing(category)}>
                          {t('Edit')}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Loadable>
      </Card>
      {editing && (
        <EditPrice
          key={editing}
          category={editing}
          current={byCategory.get(editing)}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}

function EditPrice({
  category,
  current,
  onClose,
  onDone,
}: {
  category: string;
  current?: PriceReference;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const [buyPrice, setBuyPrice] = useState(current ? String(current.buyPrice) : '');
  const [sellPrice, setSellPrice] = useState(current ? String(current.sellPrice) : '');
  const [priceUnit, setPriceUnit] = useState<PriceUnit>(current?.priceUnit ?? 'per_kg');
  const [priceNote, setPriceNote] = useState(current?.source === 'operator_manual' ? current.priceNote : '');
  const { busy, error, run } = useAction();
  return (
    <Modal open title={`${t('Rate for')} ${t(categoryLabel(category))}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await run(() =>
            api.setReferencePrice(category, { buyPrice: Number(buyPrice), sellPrice: Number(sellPrice), priceUnit, priceNote }),
          );
          if (done) onDone();
        }}
      >
        <div className="grid-3">
          <Field label={t('Aggregator pays (₹)')}>
            <input type="number" min={0} step="0.5" required value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} />
          </Field>
          <Field label={t('Recycler pays (₹)')}>
            <input type="number" min={0} step="0.5" required value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} />
          </Field>
          <Field label={t('Per')}>
            <select value={priceUnit} onChange={(e) => setPriceUnit(e.target.value as PriceUnit)}>
              {(['per_kg', 'per_piece', 'per_lot'] as const).map((u) => (
                <option key={u} value={u}>
                  {t(humanize(unitLabel(u)))}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={t('Note')} hint={t('Shown to buyers, e.g. Delhi market rate, December')}>
          <input required maxLength={500} value={priceNote} onChange={(e) => setPriceNote(e.target.value)} />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy} full>
          {t('Save rate')}
        </Button>
      </form>
    </Modal>
  );
}
