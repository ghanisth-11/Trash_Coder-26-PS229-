'use client';

import { LanguageProvider } from '@/lib/language';
import { SessionProvider } from '@/lib/session';

/** Lives in the root layout so sign-in state survives page changes. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LanguageProvider>
      <SessionProvider>{children}</SessionProvider>
    </LanguageProvider>
  );
}
