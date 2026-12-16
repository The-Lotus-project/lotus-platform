'use client';

import { useEffect, useRef, useState } from 'react';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import ImageField from '@/components/ui/ImageField';
import { Notice } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { useLoad } from '@/components/ui/useLoad';
import {
  listCommunityCards,
  myAdminCommunityIds,
  requestSuperLink,
  saveCommunitySettings,
  setCommunityParent,
  type CommunityInfo,
  type CommunityPosting,
  type CommunityVisibility,
} from '@/lib/lotus/communityApi';
import styles from './communities.module.css';

/**
 * Create a community (LOTUS admins) or edit its settings (community admins and LOTUS admins).
 * The database decides who may save what: a community's own admin (or a LOTUS admin) can turn on Super Community.
 * A new community always starts as a normal community; the upgrade to Super Community is only in its settings.
 */
export default function CommunityFormModal({
  community,
  onClose,
  onSaved,
}: {
  community?: CommunityInfo;
  onClose: () => void;
  onSaved: (id: string) => void;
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
  const [isSuper, setIsSuper] = useState(community?.isSuper ?? false);
  // Communities picked in the "Add communities" dropdown (16 Dec), linked when the settings are saved.
  const [picked, setPicked] = useState<string[]>([]);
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
        { name, description, imageUrl, coverUrl, rules, category, visibility, posting, isSuper },
        upgraded,
      );
      notify(community ? 'Community updated.' : 'Community created.');
      if (isSuper && picked.length) await linkPicked(id);
      onSaved(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the community.');
      setSaving(false);
    }
  };

  // Your own communities join at once; someone else's joins when its admin accepts (LOTUS admins add directly).
  const linkPicked = async (superId: string) => {
    let added = 0;
    let asked = 0;
    for (const childId of picked) {
      try {
        if (lotusAdmin) {
          await setCommunityParent(childId, superId);
          added++;
        } else if ((await requestSuperLink(superId, childId)) === 'added') added++;
        else asked++;
      } catch (e) {
        notify(e instanceof Error ? e.message : 'A community could not be added.', 'error');
      }
    }
    if (added) notify(added === 1 ? '1 community added.' : `${added} communities added.`);
    if (asked) notify(asked === 1 ? 'Request sent. The community joins when its admin accepts.' : `${asked} requests sent. Each community joins when its admin accepts.`);
  };

  return (
    <Modal
      title={community ? 'Community settings' : 'Create a community'}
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
            {community && (
              <label className={ui.field}>
                <span className={ui.label}>Community type</span>
                <select className={ui.select} value={isSuper ? 'super' : 'regular'} onChange={(e) => setIsSuper(e.target.value === 'super')} disabled={Boolean(community.parentId)}>
                  <option value="regular">Regular community</option>
                  <option value="super">Super Community: add other communities under it, with a central feed</option>
                </select>
                {community.parentId && <span className={ui.hint}>It belongs to a Super Community itself, so it cannot become one.</span>}
              </label>
            )}
            {community && isSuper && (
              <SuperLinkPicker community={community} lotusAdmin={lotusAdmin} picked={picked} onChange={setPicked} />
            )}
          </>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}

/**
 * "Add communities" (16 Dec): a dropdown with a search box under Community type. Pick any number of
 * communities; they are linked to this Super Community when the settings are saved.
 */
function SuperLinkPicker({
  community,
  lotusAdmin,
  picked,
  onChange,
}: {
  community: CommunityInfo;
  lotusAdmin: boolean;
  picked: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const options = useLoad(async () => {
    const [all, adminOf] = await Promise.all([listCommunityCards(), lotusAdmin ? Promise.resolve(null) : myAdminCommunityIds()]);
    return all.filter((x) => !x.isSuper && !x.parentId && x.id !== community.id).map((x) => ({ ...x, own: !adminOf || adminOf.has(x.id) }));
  }, [community.id, lotusAdmin]);

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const toggle = (id: string) => onChange(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const term = query.trim().toLowerCase();
  const shown = (options.data ?? []).filter((x) => !term || x.name.toLowerCase().includes(term));
  const name = (id: string) => options.data?.find((x) => x.id === id)?.name ?? '';

  return (
    <div className={ui.field} ref={wrap}>
      <span className={ui.label}>Add communities</span>
      <button
        type="button"
        className={`${ui.select} ${styles.pickBox}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span>{picked.length ? `${picked.length} selected` : 'Select or search communities…'}</span>
        <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div className={styles.pickPanel}>
          <input
            ref={search}
            className={ui.input}
            value={query}
            placeholder="Search communities"
            aria-label="Search communities"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}
          />
          <div className={styles.pickList} role="listbox" aria-multiselectable="true" aria-label="Communities">
            {options.loading && <p className={ui.hint}>Loading…</p>}
            {options.error && <p className={ui.hint}>{options.error}</p>}
            {options.data && shown.length === 0 && <p className={ui.hint}>{term ? 'No community matches your search.' : 'No community is free to add.'}</p>}
            {shown.map((x) => (
              <label key={x.id} className={styles.pickItem} role="option" aria-selected={picked.includes(x.id)}>
                <input type="checkbox" checked={picked.includes(x.id)} onChange={() => toggle(x.id)} />
                <span>
                  {x.name}
                  {!x.own && <small> · its admin is asked first</small>}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
      {picked.length > 0 && (
        <div className={styles.pickChips}>
          {picked.map((id) => (
            <span key={id} className={styles.pickChip}>
              {name(id)}
              <button type="button" onClick={() => toggle(id)} aria-label={`Remove ${name(id)}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <span className={ui.hint}>
        {community.children.length
          ? `Already in it: ${community.children.map((k) => k.name).join(', ')}. `
          : ''}
        The communities you pick are added when you save. Your own join at once; another admin&apos;s community joins when its admin accepts.
      </span>
    </div>
  );
}
