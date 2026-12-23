'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setFormatLanguage } from './format';
import { languages, translate, type AppLanguage } from './i18n';

const STORAGE_KEY = 'kabadiwala-language';

interface LanguageState {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
  /** Translates an English UI string, falling back to English. */
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageState>({
  language: 'en',
  setLanguage: () => {},
  t: (key) => key,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>('en');

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (languages.some((l) => l.code === saved)) setLanguageState(saved as AppLanguage);
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((next: AppLanguage) => {
    window.localStorage.setItem(STORAGE_KEY, next);
    setLanguageState(next);
  }, []);
  const value = useMemo(() => {
    // Idempotent; runs before children render so their dates use this language.
    setFormatLanguage(language);
    return { language, setLanguage, t: (key: string) => translate(language, key) };
  }, [language, setLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
export const useT = () => useContext(LanguageContext).t;
