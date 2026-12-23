'use client';

import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, errorMessage, wakeApi } from './api';
import { getFirebaseAuth } from './firebase';
import type { Profile } from './types';

export type SessionStatus = 'loading' | 'signedOut' | 'needsProfile' | 'ready' | 'error';

interface SessionState {
  status: SessionStatus;
  user: FirebaseUser | null;
  profile: Profile | null;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Re-reads the profile from the API, e.g. after onboarding or an edit. */
  refresh: () => Promise<void>;
  setProfile: (profile: Profile) => void;
}

const SessionContext = createContext<SessionState | null>(null);

const authMessages: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/wrong-password': 'That email and password do not match.',
  'auth/user-not-found': 'No account uses that email. Create one instead.',
  'auth/email-already-in-use': 'An account already uses that email. Sign in instead.',
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
  'auth/network-request-failed': 'Cannot reach sign-in. Check your connection.',
};
export function authErrorMessage(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  return authMessages[code] ?? errorMessage(error, 'Sign-in failed. Please try again.');
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      const { profile: current } = await api.verifyToken();
      setProfile(current);
      setError(null);
      setStatus(current ? 'ready' : 'needsProfile');
    } catch (reason) {
      setError(errorMessage(reason));
      setStatus('error');
    }
  }, []);

  useEffect(wakeApi, []);

  useEffect(() => {
    let auth;
    try {
      auth = getFirebaseAuth();
    } catch (reason) {
      setError(errorMessage(reason));
      setStatus('error');
      return;
    }
    return onAuthStateChanged(auth, (next) => {
      setUser(next);
      if (!next) {
        setProfile(null);
        setStatus('signedOut');
        return;
      }
      setStatus('loading');
      void loadProfile();
    });
  }, [loadProfile]);

  const value = useMemo<SessionState>(
    () => ({
      status,
      user,
      profile,
      error,
      signIn: async (email, password) => {
        await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
      },
      signUp: async (email, password) => {
        await createUserWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
      },
      signOut: async () => {
        await firebaseSignOut(getFirebaseAuth());
      },
      refresh: loadProfile,
      setProfile: (next) => {
        setProfile(next);
        setStatus('ready');
      },
    }),
    [status, user, profile, error, loadProfile],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}

/** The signed-in profile. Only use on screens rendered after onboarding. */
export function useProfile() {
  const { profile } = useSession();
  if (!profile) throw new Error('Profile is not loaded');
  return profile;
}
