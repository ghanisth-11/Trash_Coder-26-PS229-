'use client';

import { useState } from 'react';
import { Factory, LocateFixed, LogOut, Recycle, Truck } from 'lucide-react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { Logo } from '@/components/shell';
import { Button, Field, Notice } from '@/components/ui';
import { api } from '@/lib/api';
import { useT } from '@/lib/language';
import { useSession } from '@/lib/session';
import type { Geo, SelfServiceRole } from '@/lib/types';
import { useAction } from '@/lib/use-data';

const roles: Array<{ role: SelfServiceRole; title: string; copy: string; icon: React.ReactNode }> = [
  {
    role: 'kabadiwala',
    title: 'Collector',
    copy: 'I collect scrap from homes and shops and want to sell it.',
    icon: <Truck size={22} />,
  },
  {
    role: 'middleman',
    title: 'Aggregator',
    copy: 'I buy from collectors, sort lots and sell in bulk.',
    icon: <Recycle size={22} />,
  },
  {
    role: 'recycler',
    title: 'Recycler',
    copy: 'I buy sorted material for recycling or processing.',
    icon: <Factory size={22} />,
  },
];

/** Reads the device location once; resolves null when unavailable or refused. */
export function currentPosition(): Promise<Geo | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { timeout: 10000, maximumAge: 600000 },
    );
  });
}

export function Onboarding() {
  const t = useT();
  const { user, setProfile, signOut } = useSession();
  const [role, setRole] = useState<SelfServiceRole | null>(null);
  const [name, setName] = useState(user?.displayName ?? '');
  const [locality, setLocality] = useState('');
  const [address, setAddress] = useState('');
  const [geo, setGeo] = useState<Geo | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoMissing, setGeoMissing] = useState(false);
  const { busy, error, run } = useAction();

  async function locate() {
    setLocating(true);
    const position = await currentPosition();
    setGeo(position);
    setGeoMissing(!position);
    setLocating(false);
  }

  async function submit() {
    if (!role) return;
    const profile = await run(() =>
      api.createProfile({ role, name, locality, address, geo, available: role === 'kabadiwala' }),
    );
    if (profile) setProfile(profile);
  }

  return (
    <div className="onboarding">
      <header className="onboarding-top">
        <Logo />
        <div className="row">
          <LanguageSwitcher compact />
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            <LogOut size={16} aria-hidden /> {t('Logout')}
          </Button>
        </div>
      </header>
      <form
        className="onboarding-body stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <h1>{t('Set up your account')}</h1>
          <p className="muted">{t('Choose how you use Kabadiwala Connect. An admin can change this later.')}</p>
        </div>
        <fieldset className="role-grid">
          <legend className="sr-only">{t('Role')}</legend>
          {roles.map((option) => (
            <label key={option.role} className={`role-card${role === option.role ? ' selected' : ''}`}>
              <input
                type="radio"
                name="role"
                value={option.role}
                checked={role === option.role}
                onChange={() => setRole(option.role)}
              />
              <span className="role-icon" aria-hidden>
                {option.icon}
              </span>
              <b>{t(option.title)}</b>
              <span>{t(option.copy)}</span>
            </label>
          ))}
        </fieldset>
        {role && role !== 'kabadiwala' && (
          <Notice>{t('Buyer accounts are checked by an admin before you can buy or sell.')}</Notice>
        )}
        <div className="grid-2">
          <Field label={t('Your name or business name')}>
            <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t('Locality')} hint={t('Area or neighbourhood, e.g. Lajpat Nagar')}>
            <input maxLength={120} value={locality} onChange={(e) => setLocality(e.target.value)} />
          </Field>
        </div>
        <Field label={t('Address')}>
          <textarea rows={2} maxLength={500} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <div className="row">
          <Button variant="secondary" busy={locating} onClick={() => void locate()}>
            <LocateFixed size={16} aria-hidden /> {geo ? t('Location saved') : t('Use my location')}
          </Button>
          <span className="muted small">
            {geoMissing
              ? t('Location is unavailable. You can add it later from your profile.')
              : t('Helps match you with nearby buyers and pickups.')}
          </span>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy} disabled={!role || !name.trim()} full>
          {t('Continue')}
        </Button>
      </form>
    </div>
  );
}
