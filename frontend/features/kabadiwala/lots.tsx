'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { Button, ButtonLink, Card, EmptyState, Loadable, Modal, Notice, PageHeader, Segmented, Status, Thumb } from '@/components/ui';
import { api } from '@/lib/api';
import { categoryLabel } from '@/lib/materials';
import { humanize, inr, lotTotal, newestFirst, timeAgo, unitLabel, weight } from '@/lib/format';
import { useT } from '@/lib/language';
import type { Listing, PriceUnit } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';
import { PriceFields } from './sell';

type Tab = 'active' | 'sold' | 'closed';
const tabOf = (lot: Listing): Tab =>
  lot.status === 'sold' ? 'sold' : lot.status === 'cancelled' ? 'closed' : 'active';

const statusHelp: Partial<Record<Listing['status'], string>> = {
  draft: 'No market price yet. Set your price to put it on sale.',
  qc_pending: 'A QC operator is checking this lot and will set the price.',
  listed: 'In the shop. Buyers nearby can see it.',
  assigned: 'Reserved by a buyer. Check your deals.',
};

export function Lots() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('active');
  const [pricing, setPricing] = useState<Listing | null>(null);
  const [withdrawing, setWithdrawing] = useState<Listing | null>(null);
  const withdraw = useAction();
  const { data, error, loading, reload } = useData(() => api.myListings().then((p) => newestFirst(p.items)));
  const lots = data?.filter((l) => tabOf(l) === tab) ?? [];
  const count = (which: Tab) => data?.filter((l) => tabOf(l) === which).length;

  return (
    <div className="page">
      <PageHeader
        title={t('My Lots')}
        actions={
          <ButtonLink href="/kabadiwala/create-lot" size="sm">
            <Plus size={16} aria-hidden /> {t('Sell scrap')}
          </ButtonLink>
        }
      />
      <Segmented
        label={t('Lots')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'active', label: t('Active'), count: count('active') },
          { value: 'sold', label: t('Sold'), count: count('sold') },
          { value: 'closed', label: t('Withdrawn'), count: count('closed') },
        ]}
      />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {lots.length === 0 ? (
          <EmptyState
            title={tab === 'active' ? t('No active lots') : tab === 'sold' ? t('Nothing sold yet') : t('No withdrawn lots')}
            action={tab === 'active' ? <ButtonLink href="/kabadiwala/create-lot">{t('Sell scrap')}</ButtonLink> : undefined}
          />
        ) : (
          <div className="cards">
            {lots.map((lot) => (
              <article key={lot.id} className="card lot">
                <div className="lot-top">
                  <Thumb src={lot.photoUrl[0]} alt={lot.name} size={72} />
                  <div className="grow">
                    <b>{lot.name}</b>
                    <span className="muted small">
                      {t(categoryLabel(lot.category))}
                      {lot.subType ? ` · ${humanize(lot.subType)}` : ''} · {weight(lot.weight)}
                      {lot.quantity > 1 ? ` · ${lot.quantity} ${t('pcs')}` : ''}
                    </span>
                    <span className="muted small">{timeAgo(lot.createdAt)}</span>
                  </div>
                  <Status status={lot.status} />
                </div>
                {lot.aiDescription && <p className="small">{lot.aiDescription}</p>}
                {lot.status !== 'draft' && lot.status !== 'qc_pending' && (
                  <div className="lot-price">
                    <span className="muted small">
                      {lot.finalPrice !== null
                        ? t('QC price for the lot')
                        : `${inr(lot.buyPrice)} / ${t(unitLabel(lot.priceUnit))}`}
                    </span>
                    <b>{inr(lotTotal(lot))}</b>
                  </div>
                )}
                {statusHelp[lot.status] && <p className="muted small">{t(statusHelp[lot.status]!)}</p>}
                {(lot.status === 'draft' || (lot.status === 'listed' && !lot.dealId)) && (
                  <div className="row end">
                    <Button variant="ghost" size="sm" onClick={() => setWithdrawing(lot)}>
                      {t('Withdraw')}
                    </Button>
                    {lot.status === 'draft' && lot.type === 'known' && (
                      <Button size="sm" onClick={() => setPricing(lot)}>
                        {t('Set price')}
                      </Button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </Loadable>

      <PriceDraft lot={pricing} onClose={() => setPricing(null)} onDone={() => void reload()} />
      <Modal
        open={!!withdrawing}
        title={t('Withdraw this lot?')}
        onClose={() => setWithdrawing(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setWithdrawing(null)}>
              {t('Keep it')}
            </Button>
            <Button
              variant="danger"
              busy={withdraw.busy}
              onClick={async () => {
                if (!withdrawing) return;
                const done = await withdraw.run(() => api.withdrawListing(withdrawing.id));
                if (done) {
                  setWithdrawing(null);
                  void reload();
                }
              }}
            >
              {t('Withdraw')}
            </Button>
          </>
        }
      >
        <p>{t('Buyers will no longer see it in the shop.')}</p>
        {withdraw.error && <Notice tone="error">{withdraw.error}</Notice>}
      </Modal>
    </div>
  );
}

function PriceDraft({ lot, onClose, onDone }: { lot: Listing | null; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [buyPrice, setBuyPrice] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [priceUnit, setPriceUnit] = useState<PriceUnit>('per_kg');
  const { busy, error, run } = useAction();
  return (
    <Modal open={!!lot} title={t('Set your price')} onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!lot) return;
          const done = await run(() =>
            api.priceDraft(lot.id, { buyPrice: Number(buyPrice), sellPrice: Number(sellPrice), priceUnit }),
          );
          if (done) {
            onClose();
            onDone();
          }
        }}
      >
        <p className="muted">{t('Aggregators pay the first rate and recyclers the second.')}</p>
        <PriceFields {...{ buyPrice, setBuyPrice, sellPrice, setSellPrice, priceUnit, setPriceUnit }} />
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy} full>
          {t('Put on sale')}
        </Button>
      </form>
    </Modal>
  );
}

export function LotSuccess() {
  const t = useT();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    setId(new URLSearchParams(window.location.search).get('id'));
  }, []);
  const { data } = useData(
    async () => (id ? ((await api.myListings()).items.find((l) => l.id === id) ?? null) : null),
    [id],
  );
  return (
    <div className="page narrow">
      <Card className="success">
        <CheckCircle2 size={44} className="success-icon" aria-hidden />
        <h1>
          {data?.status === 'qc_pending'
            ? t('Your lot is sent for a QC check')
            : data?.status === 'draft'
              ? t('Your lot is saved')
              : t('Your lot is listed')}
        </h1>
        {data && (
          <>
            <p>
              <b>{data.name}</b> · {weight(data.weight)}
            </p>
            <Status status={data.status} />
            {statusHelp[data.status] && <p className="muted">{t(statusHelp[data.status]!)}</p>}
            {data.aiFailed && (
              <Notice tone="warning">{t('The photo check did not finish. A QC operator will review it by hand.')}</Notice>
            )}
          </>
        )}
        <div className="row center">
          <ButtonLink href="/kabadiwala/lots" variant="secondary">
            {t('My Lots')}
          </ButtonLink>
          <ButtonLink href="/kabadiwala/create-lot">{t('Sell another')}</ButtonLink>
        </div>
      </Card>
    </div>
  );
}
