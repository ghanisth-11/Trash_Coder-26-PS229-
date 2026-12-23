'use client';

import { Archive, Camera, Handshake, IndianRupee, Plus, ScanLine, Truck, WalletCards } from 'lucide-react';
import { Button, ButtonLink, Card, EmptyState, Loadable, PageHeader, Stat, Status, Thumb } from '@/components/ui';
import { api } from '@/lib/api';
import { categoryLabel } from '@/lib/materials';
import { inr, lotTotal, newestFirst, timeAgo, weight } from '@/lib/format';
import { useT } from '@/lib/language';
import { useProfile, useSession } from '@/lib/session';
import { useAction, useData } from '@/lib/use-data';

export function Home() {
  const t = useT();
  const profile = useProfile();
  const { setProfile } = useSession();
  const toggle = useAction();
  const { data, error, loading, reload } = useData(async () => {
    const [lots, deals, ledger, pickups] = await Promise.all([
      api.myListings(),
      api.deals(),
      api.ledger(),
      api.pickups(),
    ]);
    return { lots: lots.items, deals: deals.items, ledger: ledger.items, pickups: pickups.items };
  });

  const live = data?.lots.filter((l) => ['priced', 'listed', 'assigned', 'qc_pending', 'draft'].includes(l.status)) ?? [];
  const openDeals = data?.deals.filter((d) => d.status === 'offered' || d.status === 'locked') ?? [];
  const earned = data?.ledger.filter((e) => e.direction === 'credit').reduce((sum, e) => sum + e.amount, 0) ?? 0;
  const pending = data?.pickups.filter((p) => p.status === 'assigned') ?? [];
  const needsAnswer = openDeals.filter((d) => d.status === 'offered' && d.side === 'seller');

  return (
    <div className="page">
      <PageHeader
        title={`${t('Namaste')}, ${profile.name.split(' ')[0]}`}
        subtitle={profile.locality || t('Sell your scrap at a fair, visible price.')}
        actions={
          <Button
            variant={profile.available ? 'secondary' : 'primary'}
            size="sm"
            busy={toggle.busy}
            onClick={async () => {
              const next = await toggle.run(() => api.updateProfile({ available: !profile.available }));
              if (next) setProfile(next);
            }}
          >
            <Truck size={16} aria-hidden />
            {profile.available ? t('Available for pickups') : t('Not taking pickups')}
          </Button>
        }
      />

      <div className="hero-actions">
        <ButtonLink href="/kabadiwala/create-lot">
          <Plus size={18} aria-hidden /> {t('Sell scrap')}
        </ButtonLink>
        <ButtonLink href="/kabadiwala/scan" variant="secondary">
          <ScanLine size={18} aria-hidden /> {t('Scan material')}
        </ButtonLink>
        <ButtonLink href="/kabadiwala/prices" variant="secondary">
          <IndianRupee size={18} aria-hidden /> {t('Today’s rates')}
        </ButtonLink>
      </div>

      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {needsAnswer.length > 0 && (
          <Card className="card-highlight" title={t('Offers waiting for you')}>
            <p className="muted">
              {needsAnswer.length === 1
                ? t('A buyer made an offer on one of your lots.')
                : `${needsAnswer.length} ${t('buyers made offers on your lots.')}`}
            </p>
            <ButtonLink href="/kabadiwala/deals" size="sm">
              <Handshake size={16} aria-hidden /> {t('Review offers')}
            </ButtonLink>
          </Card>
        )}
        <div className="stats">
          <Stat icon={<Archive size={18} />} label={t('Active lots')} value={live.length} href="/kabadiwala/lots" />
          <Stat icon={<Handshake size={18} />} label={t('Open deals')} value={openDeals.length} href="/kabadiwala/deals" />
          <Stat icon={<WalletCards size={18} />} label={t('Earned')} value={inr(earned)} href="/kabadiwala/ledger" />
          <Stat icon={<Truck size={18} />} label={t('Pickups to do')} value={pending.length} href="/kabadiwala/pickups" />
        </div>
        <Card title={t('Recent lots')} action={<ButtonLink href="/kabadiwala/lots" variant="ghost" size="sm">{t('See all')}</ButtonLink>}>
          {data && data.lots.length === 0 ? (
            <EmptyState
              icon={<Camera size={28} />}
              title={t('No lots yet')}
              copy={t('List your first lot and buyers nearby will see it.')}
              action={<ButtonLink href="/kabadiwala/create-lot">{t('Sell scrap')}</ButtonLink>}
            />
          ) : (
            <ul className="list">
              {newestFirst(data?.lots ?? []).slice(0, 4).map((lot) => (
                <li key={lot.id} className="list-row">
                  <Thumb src={lot.photoUrl[0]} alt={lot.name} size={52} />
                  <div className="grow">
                    <b>{lot.name}</b>
                    <span className="muted small">
                      {t(categoryLabel(lot.category))} · {weight(lot.weight)} · {timeAgo(lot.createdAt)}
                    </span>
                  </div>
                  <div className="end">
                    <Status status={lot.status} />
                    {lot.status !== 'draft' && lot.status !== 'qc_pending' && <b>{inr(lotTotal(lot))}</b>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {toggle.error && <p className="field-error">{toggle.error}</p>}
      </Loadable>
    </div>
  );
}
