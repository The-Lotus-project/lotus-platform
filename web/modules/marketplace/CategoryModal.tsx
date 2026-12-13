'use client';

import { useState } from 'react';
import type { MarketCategory } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import ImageField from '@/components/ui/ImageField';
import ui from '@/components/ui/ui.module.css';

/** New marketplace category (approved shop owners and administrators; the database refuses anyone else). */
export default function CategoryModal({ onClose, onSaved }: { onClose: () => void; onSaved: (c: MarketCategory) => void }) {
  const { api } = useSession();
  const [name, setName] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.addMarketCategory(name, imageUrl));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add the category.');
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Add a category"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={save} disabled={saving || uploading || name.trim().length < 2}>
            {saving ? 'Adding…' : 'Add category'}
          </button>
        </>
      }
    >
      <div className={ui.stack}>
        <label className={ui.field}>
          <span className={ui.label}>Category name</span>
          <input className={ui.input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Books" autoFocus />
        </label>
        <ImageField label="Picture (optional)" value={imageUrl} onChange={setImageUrl} bucket="market-images" onBusy={setUploading} />
        {error && (
          <p className={ui.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
