'use client';

import { Handshake, Layers, Recycle, ShoppingBag, Split, Star, WalletCards } from 'lucide-react';
import { ButtonLink, Card, Loadable, PageHeader, Stat, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { inr, newestFirst, timeAgo } from '@/lib/format';
import { useT } from '@/lib/language';
import { useProfile } from '@/lib/session';
import { useData } from '@/lib/use-data';
import { isAwaitingProcessing, isBatchReady } from '../middleman/holdings';

/** Home for aggregators (middlemen) and recyclers. */
export function BuyerDashboard() {
  const t = useT();
  const profile = useProfile();
  const middleman = profile.role === 'middleman';
  const base = `/${profile.role}`;
  const { data, error, loading, reload } = useData(async () => {
    const [deals, ledger, shop, inventory, priority] = await Promise.all([
      api.deals(),
      api.ledger(),
      api.collectorShop(profile.role as 'middleman' | 'recycler').catch(() => null),
      middleman ? api.inventory() : Promise.resolve(null),
      middleman ? Promise.resolve(null) : api.subscriptions(),
    ]);
    return { deals: deals.items, ledger: ledger.items, shop: shop?.items ?? [], inventory, priority: priority?.items ?? [] };
  });

  const open = data?.deals.filter((d) => d.status === 'offered' || d.status === 'locked') ?? [];
  const spent = data?.ledger.filter((e) => e.direction === 'debit').reduce((s, e) => s + e.amount, 0) ?? 0;
  const earned = data?.ledger.filter((e) => e.direction === 'credit').reduce((s, e) => s + e.amount, 0) ?? 0;
  const lots = data?.inventory?.unaggregated.items ?? [];

  return (
    <div className="page">
      <PageHeader
        title={`${t('Namaste')}, ${profile.name.split(' ')[0]}`}
        subtitle={middleman ? t('Buy from collectors, sort, and sell category lots to recyclers.') : t('Buy sorted material from collectors and aggregators.')}
        actions={
          <ButtonLink href={`${base}/collector-shop`} size="sm">
            <ShoppingBag size={16} aria-hidden /> {t('Collector Shop')}
          </ButtonLink>
        }
      />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        <div className="stats">
          <Stat icon={<ShoppingBag size={18} />} label={t('Lots in the shop')} value={data?.shop.length ?? 0} href={`${base}/collector-shop`} />
          <Stat icon={<Handshake size={18} />} label={t('Open orders')} value={open.length} href={`${base}/orders`} />
          <Stat icon={<WalletCards size={18} />} label={t('Spent')} value={inr(spent)} href={`${base}/ledger`} />
          {middleman ? (
            <Stat icon={<WalletCards size={18} />} label={t('Earned')} value={inr(earned)} href={`${base}/ledger`} />
          ) : (
            <Stat icon={<Star size={18} />} label={t('Priority categories')} value={data?.priority.length ?? 0} href="/recycler/priority" />
          )}
        </div>
        {middleman && data && (
          <div className="stats">
            <Stat icon={<Split size={18} />} label={t('Needs sorting')} value={lots.filter(isAwaitingProcessing).length} href="/middleman/e-waste" />
            <Stat icon={<Layers size={18} />} label={t('Ready to batch')} value={lots.filter(isBatchReady).length} href="/middleman/create-batch" />
          </div>
        )}
        {!middleman && (
          <Card title={t('Aggregator Shop')} action={<ButtonLink href="/recycler/middleman-shop" size="sm" variant="secondary"><Recycle size={16} aria-hidden /> {t('Open')}</ButtonLink>}>
            <p className="muted">{t('Sorted, single-material category lots ready for recycling.')}</p>
          </Card>
        )}
        <Card title={t('Recent orders')} action={<ButtonLink href={`${base}/orders`} size="sm" variant="ghost">{t('See all')}</ButtonLink>}>
          {data && data.deals.length === 0 ? (
            <p className="muted">{t('No orders yet. Buy a lot from the shop to start.')}</p>
          ) : (
            <ul className="list">
              {newestFirst(data?.deals ?? []).slice(0, 5).map((deal) => (
                <li key={deal.id} className="list-row">
                  <div className="grow">
                    <b>{deal.summary?.name ?? t('Lot')}</b>
                    <span className="muted small">
                      {deal.counterpartyName ?? '—'} · {timeAgo(deal.createdAt)}
                    </span>
                  </div>
                  <div className="end">
                    <Status status={deal.status} />
                    <b>{inr(deal.agreedPrice)}</b>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Loadable>
    </div>
  );
}
