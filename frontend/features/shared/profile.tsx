'use client';

import { useState } from 'react';
import { LocateFixed, LogOut, WalletCards } from 'lucide-react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { roleName } from '@/components/shell';
import { Button, ButtonLink, Card, Field, Notice, PageHeader, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { useT } from '@/lib/language';
import { useProfile, useSession } from '@/lib/session';
import type { Geo } from '@/lib/types';
import { useAction } from '@/lib/use-data';
import { currentPosition } from '../auth/onboarding';

export function ProfilePage() {
  const t = useT();
  const profile = useProfile();
  const { setProfile, signOut } = useSession();
  const [name, setName] = useState(profile.name);
  const [locality, setLocality] = useState(profile.locality);
  const [address, setAddress] = useState(profile.address);
  const [geo, setGeo] = useState<Geo | null>(profile.geo);
  const [available, setAvailable] = useState(profile.available);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const buyer = profile.role === 'middleman' || profile.role === 'recycler';

  return (
    <div className="page narrow">
      <PageHeader title={t('Profile')} />
      <Card>
        <div className="profile-head">
          <span className="avatar avatar-lg" aria-hidden>
            {profile.name.charAt(0).toUpperCase()}
          </span>
          <div className="grow">
            <b>{profile.name}</b>
            <span className="muted small">
              {t(roleName(profile.role))} · {profile.email || profile.phone}
            </span>
            <span className="muted small">
              {t('Member since')} {shortDate(profile.createdAt)}
            </span>
          </div>
          {buyer && <Status status={profile.verificationStatus} />}
        </div>
        {buyer && profile.verificationStatus !== 'verified' && (
          <Notice tone={profile.verificationStatus === 'rejected' ? 'error' : 'warning'}>
            {profile.verificationStatus === 'rejected'
              ? t('An admin could not verify this account. Contact support to try again.')
              : t('An admin will verify your business before you can buy or sell.')}
          </Notice>
        )}
      </Card>
      <Card title={t('Details')}>
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            setSaved(false);
            const next = await run(() =>
              api.updateProfile({
                name,
                locality,
                address,
                geo,
                ...(profile.role === 'kabadiwala' ? { available } : {}),
              }),
            );
            if (next) {
              setProfile(next);
              setSaved(true);
            }
          }}
        >
          <Field label={t('Name')}>
            <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t('Locality')}>
            <input maxLength={120} value={locality} onChange={(e) => setLocality(e.target.value)} />
          </Field>
          <Field label={t('Address')}>
            <textarea rows={2} maxLength={500} value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
          <div className="row">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const next = await currentPosition();
                if (next) setGeo(next);
              }}
            >
              <LocateFixed size={16} aria-hidden /> {geo ? t('Update my location') : t('Use my location')}
            </Button>
            {geo && (
              <span className="muted small">
                {geo.lat.toFixed(4)}, {geo.lng.toFixed(4)}
              </span>
            )}
          </div>
          {profile.role === 'kabadiwala' && (
            <label className="check">
              <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} />
              {t('Available for WhatsApp pickup requests')}
            </label>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          {saved && <Notice tone="success">{t('Saved')}</Notice>}
          <Button type="submit" busy={busy}>
            {t('Save')}
          </Button>
        </form>
      </Card>
      <Card title={t('App')}>
        <div className="stack">
          <LanguageSwitcher />
          {profile.role !== 'operator' && profile.role !== 'admin' && (
            <ButtonLink href={`/${profile.role}/ledger`} variant="secondary">
              <WalletCards size={16} aria-hidden /> {t('Ledger')}
            </ButtonLink>
          )}
          <Button variant="danger" onClick={() => void signOut()}>
            <LogOut size={16} aria-hidden /> {t('Logout')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
