'use client';

import { useState } from 'react';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import ImageField from '@/components/ui/ImageField';
import { Notice } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { saveCommunitySettings, type CommunityInfo, type CommunityPosting, type CommunityVisibility } from '@/lib/lotus/communityApi';

/**
 * Create a community (LOTUS admins) or edit its settings (community admins and LOTUS admins).
 * The database decides who may save what: only LOTUS admins can turn on Super Community.
 */
export default function CommunityFormModal({
  community,
  onClose,
  onSaved,
  superDefault = false,
}: {
  community?: CommunityInfo;
  onClose: () => void;
  onSaved: (id: string) => void;
  superDefault?: boolean;
}) {
  const { notify, creator } = useSession();
  const lotusAdmin = Boolean(creator?.isAdmin);
  const upgraded = community?.upgraded ?? true;
  const [name, setName] = useState(community?.name ?? '');
  const [description, setDescription] = useState(community?.description ?? '');
  const [imageUrl, setImageUrl] = useState(community?.imageUrl ?? '');
  const [coverUrl, setCoverUrl] = useState(community?.coverUrl ?? '');
  const [rules, setRules] = useState(community?.rules ?? '');
  const [category, setCategory] = useState(community?.category ?? '');
  const [visibility, setVisibility] = useState<CommunityVisibility>(community?.visibility ?? 'public');
  const [posting, setPosting] = useState<CommunityPosting>(community?.posting ?? 'members');
  const [isSuper, setIsSuper] = useState(community?.isSuper ?? superDefault);
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameError = name.trim().length < 3 ? 'Give the community a name of at least 3 characters.' : null;
  const busy = (b: boolean) => setUploading((n) => n + (b ? 1 : -1));

  const save = async () => {
    setTouched(true);
    if (nameError) return;
    setSaving(true);
    setError(null);
    try {
      const id = await saveCommunitySettings(
        community?.id ?? null,
        { name, description, imageUrl, coverUrl, rules, category, visibility, posting, isSuper: lotusAdmin ? isSuper : undefined },
        upgraded,
      );
      notify(community ? 'Community updated.' : 'Community created.');
      onSaved(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the community.');
      setSaving(false);
    }
  };

  return (
    <Modal
      title={community ? 'Community settings' : isSuper ? 'Create a Super Community' : 'Create a community'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={save} disabled={saving || uploading > 0}>
            {saving ? 'Saving…' : community ? 'Save changes' : 'Create'}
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
          <textarea className={ui.textarea} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
          <span className={ui.hint}>{description.length}/2000</span>
        </label>
        <ImageField label="Logo" value={imageUrl} onChange={setImageUrl} onBusy={busy} />
        {upgraded && (
          <>
            <ImageField label="Cover photo" value={coverUrl} onChange={setCoverUrl} onBusy={busy} />
            <label className={ui.field}>
              <span className={ui.label}>Category</span>
              <input className={ui.input} value={category} maxLength={40} placeholder="Education, Kirtan, Seva…" onChange={(e) => setCategory(e.target.value)} />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Community rules</span>
              <textarea className={ui.textarea} value={rules} maxLength={3000} rows={5} placeholder="One rule per line" onChange={(e) => setRules(e.target.value)} />
              <span className={ui.hint}>{rules.length}/3000 · shown on the About & Rules tab</span>
            </label>
            <div className={ui.formGrid}>
              <label className={ui.field}>
                <span className={ui.label}>Who can see posts</span>
                <select className={ui.select} value={visibility} onChange={(e) => setVisibility(e.target.value as CommunityVisibility)}>
                  <option value="public">Public: every LOTUS member</option>
                  <option value="private">Private: members only (joining needs approval)</option>
                </select>
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Who can post</span>
                <select className={ui.select} value={posting} onChange={(e) => setPosting(e.target.value as CommunityPosting)}>
                  <option value="members">All members</option>
                  <option value="moderators">Moderators and admins only</option>
                </select>
              </label>
            </div>
            {lotusAdmin && (
              <label className={ui.check}>
                <input type="checkbox" checked={isSuper} onChange={(e) => setIsSuper(e.target.checked)} disabled={Boolean(community?.parentId)} />
                <span>
                  Super Community: other communities can be grouped under it, and it gets a central feed.
                  {community?.parentId && ' (It belongs to a Super Community itself, so this is off.)'}
                </span>
              </label>
            )}
          </>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}
