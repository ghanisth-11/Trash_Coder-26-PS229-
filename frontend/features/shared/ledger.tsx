'use client';

import { ArrowDownLeft, ArrowUpRight, WalletCards } from 'lucide-react';
import { Card, EmptyState, Loadable, PageHeader, Stat } from '@/components/ui';
import { api } from '@/lib/api';
import { inr, newestFirst, shortDate, weight } from '@/lib/format';
import { categoryLabel } from '@/lib/materials';
import { useT } from '@/lib/language';
import { useData } from '@/lib/use-data';

/** Completed deals, one entry per side. */
export function Ledger() {
  const t = useT();
  const { data, error, loading, reload } = useData(() => api.ledger().then((p) => newestFirst(p.items)));
  const credit = data?.filter((e) => e.direction === 'credit').reduce((s, e) => s + e.amount, 0) ?? 0;
  const debit = data?.filter((e) => e.direction === 'debit').reduce((s, e) => s + e.amount, 0) ?? 0;

  return (
    <div className="page">
      <PageHeader title={t('Ledger')} subtitle={t('Every completed deal, recorded once both sides confirm the handover.')} />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        <div className="stats">
          <Stat icon={<ArrowDownLeft size={18} />} label={t('Received')} value={inr(credit)} />
          <Stat icon={<ArrowUpRight size={18} />} label={t('Paid')} value={inr(debit)} />
          <Stat icon={<WalletCards size={18} />} label={t('Entries')} value={data?.length ?? 0} />
        </div>
        <Card>
          {data && data.length === 0 ? (
            <EmptyState icon={<WalletCards size={28} />} title={t('No completed deals yet')} />
          ) : (
            <ul className="list">
              {data?.map((entry) => (
                <li key={entry.id} className="list-row">
                  <span className={`ledger-icon ${entry.direction}`} aria-hidden>
                    {entry.direction === 'credit' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                  </span>
                  <div className="grow">
                    <b>{entry.summary?.name ?? t('Deal')}</b>
                    <span className="muted small">
                      {entry.summary ? `${t(categoryLabel(entry.summary.category))} · ${weight(entry.summary.weight)} · ` : ''}
                      {shortDate(entry.ts)}
                    </span>
                  </div>
                  <b className={entry.direction === 'credit' ? 'amount-in' : 'amount-out'}>
                    {entry.direction === 'credit' ? '+' : '−'}
                    {inr(entry.amount)}
                  </b>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Loadable>
    </div>
  );
}
