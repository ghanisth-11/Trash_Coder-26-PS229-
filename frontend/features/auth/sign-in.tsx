'use client';

import { useState } from 'react';
import { Archive, KeyRound, LogIn, PlayCircle, Recycle, Truck, UserPlus } from 'lucide-react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { Logo } from '@/components/shell';
import { Button, Field, Notice, Segmented } from '@/components/ui';
import { usingAuthEmulator } from '@/lib/firebase';
import { useT } from '@/lib/language';
import { authErrorMessage, useSession } from '@/lib/session';

/**
 * One-tap demo sign-ins, one per marketplace role, shown to everyone. The
 * accounts are created by `npm run seed-demo` (or automatically in local mode).
 */
const demoAccounts = [
  { label: 'Collector', email: 'kabadiwala@demo.local', password: 'kabadiwala123', icon: Truck },
  { label: 'Aggregator', email: 'middleman@demo.local', password: 'middleman123', icon: Archive },
  { label: 'Recycler', email: 'recycler@demo.local', password: 'recycler123', icon: Recycle },
];
/**
 * Staff accounts can change other people's data, so they are for development
 * only. The NODE_ENV check keeps them out of the production bundle entirely.
 */
const staffAccounts =
  process.env.NODE_ENV === 'production'
    ? []
    : [
        { label: 'QC Operator', email: 'operator@demo.local', password: 'operator123' },
        { label: 'Administrator', email: 'admin@demo.local', password: 'admin123' },
      ];
const showStaff =
  staffAccounts.length > 0 &&
  (usingAuthEmulator || process.env.NEXT_PUBLIC_ENABLE_DEV_ROLE_SWITCH === 'true');

export function SignIn() {
  const t = useT();
  const { signIn, signUp } = useSession();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(nextEmail = email, nextPassword = password, nextMode = mode) {
    setBusy(true);
    setError(null);
    try {
      if (nextMode === 'signIn') await signIn(nextEmail, nextPassword);
      else await signUp(nextEmail, nextPassword);
    } catch (reason) {
      setError(t(authErrorMessage(reason)));
      setBusy(false);
    }
  }

  function enterDemo(account: { email: string; password: string }) {
    setMode('signIn');
    setEmail(account.email);
    setPassword(account.password);
    void submit(account.email, account.password, 'signIn');
  }

  return (
    <div className="auth">
      <section className="auth-visual" aria-hidden>
        <div className="auth-visual-copy">
          <Logo />
          <h2>{t('From the street corner to the recycler, fairly priced.')}</h2>
          <p>{t('Collectors list scrap, aggregators sort it, recyclers buy it in bulk.')}</p>
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-top">
          <span className="auth-logo">
            <Logo />
          </span>
          <LanguageSwitcher compact />
        </div>
        <div className="auth-form">
          <h1>{mode === 'signIn' ? t('Welcome back') : t('Create your account')}</h1>
          <p className="muted">
            {mode === 'signIn'
              ? t('Sign in with your email and password.')
              : t('Use your email. You will choose your role next.')}
          </p>
          <Segmented
            label={t('Account')}
            value={mode}
            onChange={(next) => {
              setMode(next);
              setError(null);
            }}
            options={[
              { value: 'signIn', label: t('Sign in') },
              { value: 'signUp', label: t('Create account') },
            ]}
          />
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Field label={t('Email')}>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label={t('Password')} hint={mode === 'signUp' ? t('At least 6 characters.') : undefined}>
              <input
                type="password"
                autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
                minLength={6}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            {error && <Notice tone="error">{error}</Notice>}
            <Button type="submit" busy={busy} full>
              {mode === 'signIn' ? <LogIn size={17} aria-hidden /> : <UserPlus size={17} aria-hidden />}
              {mode === 'signIn' ? t('Sign in') : t('Create account')}
            </Button>
          </form>
          <section className="demo" aria-labelledby="demo-title">
            <p id="demo-title">
              <PlayCircle size={15} aria-hidden /> {t('Try a demo account')}
            </p>
            <div className="demo-grid">
              {demoAccounts.map(({ icon: Icon, ...account }) => (
                <button
                  key={account.email}
                  type="button"
                  className="demo-card"
                  disabled={busy}
                  onClick={() => enterDemo(account)}
                >
                  <Icon size={20} aria-hidden />
                  {t(account.label)}
                </button>
              ))}
            </div>
          </section>
          {showStaff && (
            <div className="demo">
              <p>
                <KeyRound size={15} aria-hidden /> {t('Demo accounts')}
              </p>
              <div className="chips">
                {staffAccounts.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    className="chip"
                    disabled={busy}
                    onClick={() => enterDemo(account)}
                  >
                    {t(account.label)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
