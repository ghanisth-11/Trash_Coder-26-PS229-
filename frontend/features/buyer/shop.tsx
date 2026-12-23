'use client';

import { useState } from 'react';
import { Filter, ShoppingBag } from 'lucide-react';
import { Button, ButtonLink, EmptyState, Field, Loadable, Modal, Notice, PageHeader, Thumb } from '@/components/ui';
import { api, type ShopFilters } from '@/lib/api';
import { humanize, inr, timeAgo, unitLabel, weight } from '@/lib/format';
import { categoryLabel, shopCategories } from '@/lib/materials';
import { useT } from '@/lib/language';
import { useProfile } from '@/lib/session';
import type { Deal, ShopItem } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';

type Source = 'collector' | 'middleman';

/** "lot total · ₹11 per kg": the rate behind the lot total, when the lot has units to divide by. */
function priceCaption(item: ShopItem, t: (key: string) => string) {
  const units =
    item.priceUnit === 'per_kg' ? item.weight : item.priceUnit === 'per_piece' ? item.quantity : 0;
  if (!(units > 0)) return t('lot total');
  return `${t('lot total')} · ${inr(item.price / units)} ${t('per')} ${t(unitLabel(item.priceUnit))}`;
}

export function CollectorShop() {
  return <Shop source="collector" />;
}
export function MiddlemanShop() {
  return <Shop source="middleman" />;
}

function Shop({ source }: { source: Source }) {
  const t = useT();
  const profile = useProfile();
  const role = profile.role as 'middleman' | 'recycler';
  const [filters, setFilters] = useState<ShopFilters>({});
  const [draft, setDraft] = useState<ShopFilters>({});
  const [selected, setSelected] = useState<ShopItem | null>(null);
  const { data, error, loading, reload } = useData(
    () => (source === 'collector' ? api.collectorShop(role, filters) : api.middlemanShop(filters)).then((p) => p.items),
    [filters, source],
  );
  const verified = profile.verificationStatus === 'verified';

  return (
    <div className="page">
      <PageHeader
        title={source === 'collector' ? t('Collector Shop') : t('Aggregator Shop')}
        subtitle={
          source === 'collector'
            ? t('Lots listed by collectors. Prices are for the whole lot.')
            : t('Sorted single-material lots from aggregators.')
        }
      />
      <form
        className="filters"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ ...draft });
        }}
      >
        <Field label={t('Material')}>
          <select value={draft.category ?? ''} onChange={(e) => setDraft({ ...draft, category: e.target.value || undefined })}>
            <option value="">{t('All materials')}</option>
            {shopCategories.map((c) => (
              <option key={c} value={c}>
                {t(categoryLabel(c))}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Min ₹')}>
          <input type="number" min={0} inputMode="numeric" value={draft.minPrice ?? ''} onChange={(e) => setDraft({ ...draft, minPrice: e.target.value || undefined })} />
        </Field>
        <Field label={t('Max ₹')}>
          <input type="number" min={0} inputMode="numeric" value={draft.maxPrice ?? ''} onChange={(e) => setDraft({ ...draft, maxPrice: e.target.value || undefined })} />
        </Field>
        <Button type="submit" variant="secondary">
          <Filter size={16} aria-hidden /> {t('Apply')}
        </Button>
      </form>
      {/* A pending account already sees the app-wide verification banner. */}
      {profile.verificationStatus === 'rejected' && (
        <Notice tone="warning">{t('An admin did not verify this account, so it cannot buy. Contact support to review it.')}</Notice>
      )}
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {data && data.length === 0 ? (
          <EmptyState icon={<ShoppingBag size={28} />} title={t('Nothing in the shop right now')} copy={t('New lots appear here as soon as they are priced.')} />
        ) : (
          <div className="shop-grid">
            {data?.map((item) => {
              const blocked = role === 'recycler' && item.requiresMiddlemanProcessing;
              return (
                <article key={item.id} className="card shop-item">
                  <Thumb src={item.photoUrl[0]} alt={item.name} size={320} fluid />
                  <div className="stack-sm">
                    <span className="eyebrow">{t(categoryLabel(item.category))}</span>
                    <b>{item.name}</b>
                    <span className="muted small">
                      {weight(item.weight)}
                      {item.quantity > 1 ? ` · ${item.quantity} ${source === 'middleman' ? t('source lots') : t('pcs')}` : ''}
                      {item.condition && item.condition !== 'unknown' ? ` · ${t(humanize(item.condition))}` : ''}
                      {item.createdAt ? ` · ${timeAgo(item.createdAt)}` : ''}
                    </span>
                  </div>
                  <div className="shop-price">
                    <b>{inr(item.price)}</b>
                    <span className="muted small">
                      {item.qcPriceLocked ? t('QC-checked price') : priceCaption(item, t)}
                    </span>
                  </div>
                  {blocked ? (
                    <p className="muted small">{t('Mixed and e-waste lots go to an aggregator for sorting first.')}</p>
                  ) : (
                    <Button full disabled={!verified} onClick={() => setSelected(item)}>
                      {t('Buy or offer')}
                    </Button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </Loadable>
      <OfferModal
        item={selected}
        source={source}
        role={role}
        onClose={() => setSelected(null)}
        onDone={() => void reload()}
      />
    </div>
  );
}

function OfferModal({
  item,
  source,
  role,
  onClose,
  onDone,
}: {
  item: ShopItem | null;
  source: Source;
  role: 'middleman' | 'recycler';
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const [price, setPrice] = useState('');
  const [deal, setDeal] = useState<Deal | null>(null);
  const { busy, error, run, setError } = useAction();
  const ordersPath = `/${role}/orders`;
  const close = () => {
    setPrice('');
    setDeal(null);
    setError(null);
    onClose();
  };
  const amount = price === '' ? (item?.price ?? 0) : Number(price);

  async function submit() {
    if (!item) return;
    const next = await run(() =>
      source === 'middleman'
        ? api.offerOnBatch(item.id, amount)
        : role === 'middleman'
          ? api.buyCollectorLot(item.id, amount)
          : api.offerOnListing(item.id, amount),
    );
    if (next) {
      setDeal(next);
      onDone();
    }
  }

  return (
    <Modal open={!!item} title={item?.name ?? ''} onClose={close}>
      {deal ? (
        <div className="stack">
          <Notice tone="success">
            {deal.status === 'locked'
              ? t('Reserved for you. Arrange the handover in your orders and confirm when you receive it.')
              : t('Offer sent. The seller can accept or decline it.')}
          </Notice>
          <ButtonLink href={ordersPath}>{t('Go to orders')}</ButtonLink>
        </div>
      ) : (
        item && (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="lot-price">
              <span className="muted small">{t('Asking price for the lot')}</span>
              <b>{inr(item.price)}</b>
            </div>
            {item.priceNote && <p className="muted small">{item.priceNote}</p>}
            {item.qcPriceLocked ? (
              <p className="muted small">{t('A QC operator set this price, so it cannot be negotiated.')}</p>
            ) : (
              <Field label={t('Your price for the whole lot (₹)')} hint={t('Paying the asking price reserves it at once. A lower offer waits for the seller.')}>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="1"
                  placeholder={String(item.price)}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </Field>
            )}
            {error && <Notice tone="error">{error}</Notice>}
            <Button type="submit" busy={busy} full>
              {amount >= item.price ? `${t('Buy for')} ${inr(amount)}` : `${t('Offer')} ${inr(amount)}`}
            </Button>
          </form>
        )
      )}
    </Modal>
  );
}
