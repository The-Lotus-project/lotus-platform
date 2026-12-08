'use client';

import { useRef, useState } from 'react';
import type { ImageBucket } from '@/lib/lotus/api';
import { ImageIcon, TrashIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import ui from './ui.module.css';

const MAX_MB = 8;

/** Uploads one image to Supabase Storage straight away and reports its public URL. */
export default function ImageField({
  label,
  value,
  onChange,
  bucket = 'post-images',
  onBusy,
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  bucket?: ImageBucket;
  onBusy?: (busy: boolean) => void;
}) {
  const { api } = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please choose an image file.');
    if (file.size > MAX_MB * 1024 * 1024) return setError(`Images must be ${MAX_MB} MB or smaller.`);
    setError(null);
    setUploading(true);
    onBusy?.(true);
    try {
      onChange(await api.uploadImage(bucket, file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setUploading(false);
      onBusy?.(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className={ui.field}>
      <span className={ui.label}>{label}</span>
      {value && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" className={ui.cover} />
      )}
      <div className={ui.row}>
        <button type="button" className={ui.btnGhost} onClick={() => input.current?.click()} disabled={uploading}>
          <ImageIcon /> {uploading ? 'Uploading…' : value ? 'Change image' : 'Upload image'}
        </button>
        {value && !uploading && (
          <button type="button" className={ui.btnDanger} onClick={() => onChange('')}>
            <TrashIcon /> Remove
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} aria-label={label} />
      {error ? <span className={ui.error}>{error}</span> : <span className={ui.hint}>JPG, PNG or WebP, up to {MAX_MB} MB.</span>}
    </div>
  );
}
