'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';
import { Button, Card, EmptyState, Field, Loadable, Notice, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { categoryLabel, shopCategories } from '@/lib/materials';
import { useT } from '@/lib/language';
import { useProfile } from '@/lib/session';
import { useAction, useData } from '@/lib/use-data';

const tiers = [
  { value: 3, label: 'Gold', copy: 'First pick of new lots' },
  { value: 2, label: 'Silver', copy: 'Second pick' },
  { value: 1, label: 'Basic', copy: 'After higher tiers' },
];
const inDays = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

/** New lots in a subscribed category are reserved for the highest tier first. */
export function Priority() {
  const t = useT();
  const profile = useProfile();
  const { data, error, loading, reload } = useData(() => api.subscriptions().then((p) => p.items));
  const [category, setCategory] = useState<string>('paper');
  const [tier, setTier] = useState(3);
  const [days, setDays] = useState(30);
  const save = useAction();
  const verified = profile.verificationStatus === 'verified';

  return (
    <div className="page">
      <PageHeader
        title={t('Priority')}
        subtitle={t('Get new lots in your categories reserved for you before they reach the shop.')}
      />
      <Card title={t('Your categories')}>
        <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
          {data && data.length === 0 ? (
            <EmptyState icon={<Star size={28} />} title={t('No priority categories yet')} />
          ) : (
            <ul className="list">
              {data?.map((sub) => (
                <li key={sub.id} className="list-row">
                  <div className="grow">
                    <b>{t(categoryLabel(sub.category))}</b>
                    <span className="muted small">
                      {t(tiers.find((x) => x.value === sub.premiumTier)?.label ?? '')} · {t('until')} {shortDate(sub.expiresAt)}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    busy={save.busy}
                    onClick={async () => {
                      const done = await save.run(() =>
                        api.subscribe({ category: sub.category, premiumTier: sub.premiumTier, active: false, expiresAt: sub.expiresAt }),
                      );
                      if (done) void reload();
                    }}
                  >
                    {t('Stop')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Loadable>
      </Card>
      <Card title={t('Add or change a category')}>
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            const done = await save.run(() => api.subscribe({ category, premiumTier: tier, active: true, expiresAt: inDays(days) }));
            if (done) void reload();
          }}
        >
          <div className="grid-2">
            <Field label={t('Material')}>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {shopCategories.map((c) => (
                  <option key={c} value={c}>
                    {t(categoryLabel(c))}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('For')}>
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={7}>{t('7 days')}</option>
                <option value={30}>{t('30 days')}</option>
                <option value={90}>{t('90 days')}</option>
                <option value={365}>{t('1 year')}</option>
              </select>
            </Field>
          </div>
          <div className="role-grid">
            {tiers.map((option) => (
              <label key={option.value} className={`role-card${tier === option.value ? ' selected' : ''}`}>
                <input type="radio" name="tier" checked={tier === option.value} onChange={() => setTier(option.value)} />
                <b>{t(option.label)}</b>
                <span>{t(option.copy)}</span>
              </label>
            ))}
          </div>
          {!verified && <Notice tone="warning">{t('You can buy once an admin verifies your account.')}</Notice>}
          {save.error && <Notice tone="error">{save.error}</Notice>}
          <Button type="submit" busy={save.busy} disabled={!verified}>
            {t('Save')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
