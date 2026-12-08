'use client';

import { useState } from 'react';
import type { CommunityDetail } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import ImageField from '@/components/ui/ImageField';
import { Notice } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';

/** Create or edit a community (administrators only; enforced by RLS). */
export default function CommunityFormModal({
  community,
  onClose,
  onSaved,
}: {
  community?: CommunityDetail;
  onClose: () => void;
  onSaved: (c: CommunityDetail) => void;
}) {
  const { api, notify } = useSession();
  const [name, setName] = useState(community?.name ?? '');
  const [description, setDescription] = useState(community?.description ?? '');
  const [imageUrl, setImageUrl] = useState(community?.imageUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameError = name.trim().length < 3 ? 'Give the community a name of at least 3 characters.' : null;

  const save = async () => {
    setTouched(true);
    if (nameError) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await api.saveCommunity({ id: community?.id, name, description, imageUrl });
      notify(community ? 'Community updated.' : 'Community created.');
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the community.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={community ? 'Edit community' : 'Create a community'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={save} disabled={saving || uploading}>
            {saving ? 'Saving…' : community ? 'Save changes' : 'Create community'}
          </button>
        </>
      }
    >
      <div className={ui.stack}>
        <label className={ui.field}>
          <span className={ui.label}>Name</span>
          <input
            className={`${ui.input} ${touched && nameError ? ui.invalid : ''}`}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={touched && Boolean(nameError)}
          />
          {touched && nameError && <span className={ui.error}>{nameError}</span>}
        </label>
        <label className={ui.field}>
          <span className={ui.label}>About this community</span>
          <textarea className={ui.textarea} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
          <span className={ui.hint}>{description.length}/1000</span>
        </label>
        <ImageField label="Community image" value={imageUrl} onChange={setImageUrl} onBusy={setUploading} />
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}
