'use client';

import { useEffect, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { useT } from '@/lib/language';

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

/** A camera-first photo picker with a preview. */
export function PhotoInput({
  file,
  onChange,
  required = false,
}: {
  file: File | null;
  onChange: (file: File | null) => void;
  required?: boolean;
}) {
  const t = useT();
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="photo">
      {preview ? (
        <div className="photo-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={t('Selected photo')} />
          <button type="button" className="icon-btn" aria-label={t('Remove photo')} onClick={() => onChange(null)}>
            <X size={18} />
          </button>
        </div>
      ) : (
        <label className="photo-drop">
          <Camera size={28} aria-hidden />
          <b>{required ? t('Add a photo') : t('Add a photo (optional)')}</b>
          <span className="muted small">{t('JPEG, PNG or WebP, up to 8 MB')}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(event) => {
              const next = event.target.files?.[0] ?? null;
              event.target.value = '';
              if (next && next.size > MAX_PHOTO_BYTES) {
                setError(t('That photo is larger than 8 MB.'));
                return;
              }
              setError(null);
              onChange(next);
            }}
          />
        </label>
      )}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
