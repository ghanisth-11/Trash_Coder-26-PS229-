'use client';

import { Check, ChevronDown, Languages } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { languageByCode, languages } from '@/lib/i18n';
import { useLanguage } from '@/lib/language';

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const selected = languageByCode(language);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) =>
      !root.current?.contains(event.target as Node) && setOpen(false);
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={`lang${compact ? ' lang-compact' : ''}`} ref={root}>
      <button
        type="button"
        className="lang-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('language')}
        onClick={() => setOpen((v) => !v)}
      >
        <Languages size={17} aria-hidden />
        <span>{selected.nativeLabel}</span>
        <ChevronDown size={15} aria-hidden />
      </button>
      {open && (
        <div className="lang-menu" role="listbox" aria-label={t('chooseLanguage')}>
          {languages.map((item) => (
            <button
              type="button"
              role="option"
              aria-selected={item.code === language}
              key={item.code}
              onClick={() => {
                setLanguage(item.code);
                setOpen(false);
              }}
            >
              <span>
                <b>{item.nativeLabel}</b>
                <small>{item.label}</small>
              </span>
              {item.code === language && <Check size={16} aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
