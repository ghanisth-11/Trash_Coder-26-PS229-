'use client';

import { Layers, PackageOpen, Split, Truck } from 'lucide-react';
import { ButtonLink, Card, EmptyState, Loadable, PageHeader, Stat, Status, Thumb } from '@/components/ui';
import { categoryLabel } from '@/lib/materials';
import { humanize, timeAgo, weight } from '@/lib/format';
import { useT } from '@/lib/language';
import type { Listing } from '@/lib/types';
import { useData } from '@/lib/use-data';
import { isAwaitingProcessing, isBatchReady, isIncoming, loadHoldings } from './holdings';

function LotRows({ lots }: { lots: Listing[] }) {
  const t = useT();
  return (
    <ul className="list">
      {lots.map((lot) => (
        <li key={lot.id} className="list-row">
          <Thumb src={lot.photoUrl[0]} alt={lot.name} size={48} />
          <div className="grow">
            <b>{lot.name}</b>
            <span className="muted small">
              {t(categoryLabel(lot.category))}
              {lot.condition && lot.condition !== 'unknown' ? ` · ${t(humanize(lot.condition))}` : ''} · {weight(lot.weight)} ·{' '}
              {timeAgo(lot.updatedAt)}
            </span>
          </div>
          <Status status={lot.status} label={lot.status === 'sold' ? 'In stock' : lot.status === 'assigned' ? 'Awaiting handover' : undefined} />
        </li>
      ))}
    </ul>
  );
}

export function Inventory() {
  const t = useT();
  const { data, error, loading, reload } = useData(loadHoldings);
  const ready = data?.lots.filter(isBatchReady) ?? [];
  const sorting = data?.lots.filter(isAwaitingProcessing) ?? [];
  const incoming = data?.lots.filter(isIncoming) ?? [];
  const batches = data?.batches.filter((b) => b.status !== 'sold') ?? [];

  return (
    <div className="page">
      <PageHeader
        title={t('Inventory')}
        subtitle={t('Lots you bought, from handover to sorted category lots.')}
        actions={
          <ButtonLink href="/middleman/create-batch" size="sm">
            <Layers size={16} aria-hidden /> {t('Create category lot')}
          </ButtonLink>
        }
      />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        <div className="stats">
          <Stat icon={<Truck size={18} />} label={t('Awaiting handover')} value={incoming.length} href="/middleman/orders" />
          <Stat icon={<Split size={18} />} label={t('Needs sorting')} value={sorting.length} href="/middleman/e-waste" />
          <Stat icon={<PackageOpen size={18} />} label={t('Ready to batch')} value={ready.length} href="/middleman/create-batch" />
          <Stat icon={<Layers size={18} />} label={t('Category lots')} value={batches.length} href="/middleman/batches" />
        </div>
        {data && data.lots.length === 0 && (
          <EmptyState
            title={t('Nothing in stock')}
            copy={t('Buy lots from the Collector Shop to fill your inventory.')}
            action={<ButtonLink href="/middleman/collector-shop">{t('Open Collector Shop')}</ButtonLink>}
          />
        )}
        {sorting.length > 0 && (
          <Card title={t('Needs sorting')} action={<ButtonLink href="/middleman/e-waste" size="sm" variant="secondary">{t('Sort now')}</ButtonLink>}>
            <p className="muted small">{t('Mixed and e-waste lots are split into single materials before they can be sold on.')}</p>
            <LotRows lots={sorting} />
          </Card>
        )}
        {ready.length > 0 && (
          <Card title={t('Ready to batch')} action={<ButtonLink href="/middleman/create-batch" size="sm" variant="secondary">{t('Create category lot')}</ButtonLink>}>
            <LotRows lots={ready} />
          </Card>
        )}
        {incoming.length > 0 && (
          <Card title={t('Awaiting handover')} action={<ButtonLink href="/middleman/orders" size="sm" variant="secondary">{t('Orders')}</ButtonLink>}>
            <p className="muted small">{t('Confirm the handover in Orders once you receive each lot.')}</p>
            <LotRows lots={incoming} />
          </Card>
        )}
      </Loadable>
    </div>
  );
}
