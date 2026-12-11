'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  MARITAL_STATUSES,
  MAX_ROLES,
  PROFILE_ROLES,
  compactNumber,
  parseRoles,
  type Community,
  type Course,
  type Profile,
} from '@/lib/lotus';
import { CameraIcon, CheckIcon, CloseIcon, LinkIcon, PlusIcon, SearchIcon, UsersIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import ImageCropper from '@/components/media/ImageCropper';
import SkillsCertificates from '../sections/SkillsCertificates';
import styles from '../profile.module.css';

export const EDITOR_SECTIONS = [
  { id: 'photo', label: 'Profile Image' },
  { id: 'cover', label: 'Banner/Cover Image' },
  { id: 'basic', label: 'Basic Information' },
  { id: 'skills', label: 'Skills & Certificates' },
  { id: 'courses', label: 'Courses' },
  { id: 'role', label: 'Role' },
  { id: 'links', label: 'Links' },
  { id: 'communities', label: 'Add Your Communities' },
] as const;
export type EditorSection = (typeof EDITOR_SECTIONS)[number]['id'];

const USERNAME = /^[a-z0-9_.]{3,30}$/;
const MAX_LINKS = 5;
const MAX_MB = 8;

/**
 * Profile Editing Interface: every editable part of the profile in one place.
 * Each section saves on its own, with the same checks as before (and again in the database).
 */
export default function ProfileEditor({
  profile,
  initial = 'photo',
  onClose,
  onSaved,
}: {
  profile: Profile;
  initial?: EditorSection;
  onClose: () => void;
  onSaved: (p: Profile) => void;
}) {
  const t = useT();
  const [section, setSection] = useState<EditorSection>(initial);

  return (
    <Modal title={t('Edit Profile')} onClose={onClose} wide>
      <div className={styles.editor}>
        <nav className={styles.editorNav} aria-label={t('Profile editor sections')}>
          {EDITOR_SECTIONS.map((s) => (
            <button key={s.id} type="button" className={`${styles.editorTab} ${section === s.id ? styles.editorTabOn : ''}`} aria-current={section === s.id ? 'true' : undefined} onClick={() => setSection(s.id)}>
              {t(s.label)}
            </button>
          ))}
        </nav>
        <div className={styles.editorBody}>
          <h3 className={styles.editorTitle}>{t(EDITOR_SECTIONS.find((s) => s.id === section)!.label)}</h3>
          {section === 'photo' && <ImageSection profile={profile} kind="avatar" onSaved={onSaved} />}
          {section === 'cover' && <ImageSection profile={profile} kind="cover" onSaved={onSaved} />}
          {section === 'basic' && <BasicSection profile={profile} onSaved={onSaved} />}
          {section === 'skills' && <SkillsCertificates profile={profile} isMe />}
          {section === 'courses' && <CoursesSection profile={profile} />}
          {section === 'role' && <RoleSection profile={profile} onSaved={onSaved} />}
          {section === 'links' && <LinksSection profile={profile} onSaved={onSaved} />}
          {section === 'communities' && <CommunitiesSection profile={profile} />}
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

/** Upload → crop and position → preview → save. Also used by the camera buttons on the profile. */
export function ImageSection({ profile, kind, onSaved, autoPick }: { profile: Profile; kind: 'avatar' | 'cover'; onSaved: (p: Profile) => void; autoPick?: boolean }) {
  const { api, notify } = useSession();
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const current = kind === 'avatar' ? profile.avatarUrl : profile.coverUrl;

  useEffect(() => {
    if (autoPick) input.current?.click();
  }, [autoPick]);

  const pick = (f: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return notify(t('Please choose an image file.'), 'error');
    if (f.size > MAX_MB * 1024 * 1024) return notify(`Images must be ${MAX_MB} MB or smaller.`, 'error');
    setFile(f);
  };

  const save = async (cropped: File) => {
    setBusy(true);
    try {
      const url = await api.uploadImage(kind === 'avatar' ? 'avatars' : 'covers', cropped);
      const p = await api.updateProfile(kind === 'avatar' ? { avatarUrl: url } : { coverUrl: url });
      onSaved(p);
      setFile(null);
      notify(kind === 'avatar' ? t('Profile photo updated.') : t('Cover photo updated.'));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Upload failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.editorStack}>
      {file ? (
        <ImageCropper
          file={file}
          aspect={kind === 'avatar' ? 1 : 4}
          outputWidth={kind === 'avatar' ? 600 : 1600}
          round={kind === 'avatar'}
          busy={busy}
          onCancel={() => setFile(null)}
          onConfirm={save}
        />
      ) : (
        <>
          <div className={kind === 'avatar' ? styles.editorAvatar : styles.editorCover}>
            {current ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={current} alt="" />
            ) : (
              <span aria-hidden>{kind === 'avatar' ? profile.fullName.slice(0, 1).toUpperCase() : ''}</span>
            )}
          </div>
          <div className={styles.editorActions}>
            <button type="button" className={styles.btnPrimary} onClick={() => input.current?.click()}>
              <CameraIcon /> {current ? t('Upload a new image') : t('Upload an image')}
            </button>
          </div>
          <p className={styles.editorHint}>
            {kind === 'avatar' ? t('A square photo works best. You can crop it before saving.') : t('A wide picture works best. You can crop it before saving.')} JPG, PNG, WebP · {MAX_MB} MB.
          </p>
        </>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

function BasicSection({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const { api, notify } = useSession();
  const t = useT();
  const [form, setForm] = useState({
    fullName: profile.fullName,
    username: profile.username,
    bio: profile.bio,
    location: profile.location,
    maritalStatus: profile.maritalStatus as string,
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const username = form.username.trim().toLowerCase();
    if (!form.fullName.trim()) return setError(t('Please enter your full name.'));
    if (!USERNAME.test(username)) return setError(t('Username must be 3–30 characters: lowercase letters, numbers, _ or .'));
    setSaving(true);
    setError(null);
    try {
      const p = await api.updateProfile({
        fullName: form.fullName.trim(),
        username,
        bio: form.bio.trim(),
        location: form.location.trim(),
        maritalStatus: form.maritalStatus as Profile['maritalStatus'],
      });
      onSaved(p);
      notify(t('Profile saved.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <label>
        {t('Full name')}
        <input value={form.fullName} onChange={set('fullName')} maxLength={80} required autoComplete="name" />
      </label>
      <label>
        {t('Username')}
        <span className={styles.prefixed}>
          <i>@</i>
          <input value={form.username} onChange={set('username')} maxLength={30} required autoComplete="username" />
        </span>
      </label>
      <label>
        {t('Bio')}
        <textarea value={form.bio} onChange={set('bio')} maxLength={200} rows={3} placeholder="Hare Krishna! Always chanting and serving." />
        <small>{form.bio.length}/200</small>
      </label>
      <label>
        {t('Present Address')} <small style={{ alignSelf: 'flex-start' }}>({t('choose who sees it in Settings')})</small>
        <input value={form.location} onChange={set('location')} maxLength={120} placeholder="Mayapur, West Bengal" autoComplete="address-level2" />
      </label>
      <label>
        {t('Marital Status')}
        <select value={form.maritalStatus} onChange={set('maritalStatus')}>
          <option value="">{t('Not shown')}</option>
          {MARITAL_STATUSES.map((m) => (
            <option key={m} value={m}>
              {t(m)}
            </option>
          ))}
        </select>
      </label>
      <p className={styles.readOnly}>
        {t('Email')}: <b>{profile.email}</b> ({t('private, only you can see it; change it in Settings')})
      </p>
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.editorActions}>
        <button type="submit" className={styles.btnPrimary} disabled={saving}>
          {saving ? t('Saving…') : t('Save changes')}
        </button>
      </div>
    </form>
  );
}

function CoursesSection({ profile }: { profile: Profile }) {
  const { api } = useSession();
  const t = useT();
  const [courses, setCourses] = useState<Course[] | null>(null);
  useEffect(() => {
    api.listCourses(profile.id).then(setCourses).catch(() => setCourses([]));
  }, [api, profile.id]);
  return (
    <div className={styles.editorStack}>
      <p className={styles.editorHint}>{t('Courses are added to your profile by LOTUS administrators when you take or complete them.')}</p>
      {!courses && <p className={styles.emptySmall}>{t('Loading…')}</p>}
      {courses?.length === 0 && <p className={styles.emptySmall}>{t('You have not started a course yet.')}</p>}
      {courses?.map((c) => (
        <div key={c.id} className={styles.course}>
          <div>
            <b>{c.title}</b>
            <small>{c.provider}</small>
          </div>
          <div className={styles.bar} role="progressbar" aria-valuenow={c.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.title} progress`}>
            <span style={{ width: `${c.progress}%` }} />
          </div>
          <em>{c.progress}%</em>
        </div>
      ))}
    </div>
  );
}

function RoleSection({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const { api, notify } = useSession();
  const t = useT();
  const [chosen, setChosen] = useState<string[]>(() => parseRoles(profile.role).filter((r) => (PROFILE_ROLES as readonly string[]).includes(r)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const legacy = parseRoles(profile.role).filter((r) => !(PROFILE_ROLES as readonly string[]).includes(r));

  const toggle = (r: string) => {
    setError(null);
    setChosen((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : cur.length >= MAX_ROLES ? (setError(t(`You can choose up to ${MAX_ROLES} roles.`)), cur) : [...cur, r]));
  };
  const save = async () => {
    if (!chosen.length) return setError(t('Choose at least one role.'));
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.updateProfile({ roles: chosen }));
      notify(t('Role saved.'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your role.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.editorStack}>
      <p className={styles.editorHint}>{t(`Choose up to ${MAX_ROLES} roles. They appear under your name.`)}</p>
      {legacy.length > 0 && (
        <p className={styles.editorHint}>
          {t('Your current role')}: <b>{profile.role}</b>
        </p>
      )}
      <div className={styles.roleGrid} role="group" aria-label={t('Roles')}>
        {PROFILE_ROLES.map((r) => {
          const on = chosen.includes(r);
          return (
            <button key={r} type="button" className={`${styles.roleChip} ${on ? styles.roleChipOn : ''}`} aria-pressed={on} onClick={() => toggle(r)}>
              {on && <CheckIcon />} {t(r)}
            </button>
          );
        })}
      </div>
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.editorActions}>
        <span className={styles.editorHint}>{chosen.length ? chosen.map(t).join(', ') : t('No role chosen')}</span>
        <button type="button" className={styles.btnPrimary} onClick={save} disabled={saving || !chosen.length}>
          {saving ? t('Saving…') : t('Save role')}
        </button>
      </div>
    </div>
  );
}

function LinksSection({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const { api, notify } = useSession();
  const t = useT();
  const [links, setLinks] = useState<string[]>(() => (profile.links.length ? profile.links : ['']));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setAt = (i: number, v: string) => setLinks((cur) => cur.map((x, j) => (j === i ? v : x)));
  const save = async () => {
    const clean = links.map((l) => l.trim()).filter(Boolean);
    const bad = clean.find((l) => !/^(https?:\/\/)?[^\s/$.?#][^\s]*\.[^\s]+$/i.test(l));
    if (bad) return setError(`${t('This does not look like a web address')}: ${bad}`);
    setSaving(true);
    setError(null);
    try {
      const p = await api.updateProfile({ links: clean });
      onSaved(p);
      setLinks(p.links.length ? p.links : ['']);
      notify(t('Links saved.'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your links.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.editorStack}>
      <p className={styles.editorHint}>{t(`Add up to ${MAX_LINKS} links, for example your website, YouTube channel or temple page.`)}</p>
      {links.map((l, i) => (
        <div key={i} className={styles.linkRow}>
          <LinkIcon aria-hidden />
          <label className="sr-only" htmlFor={`link-${i}`}>
            {t('Link')} {i + 1}
          </label>
          <input id={`link-${i}`} value={l} onChange={(e) => setAt(i, e.target.value)} maxLength={200} placeholder="https://example.com" inputMode="url" />
          <button type="button" className={styles.linkRemove} onClick={() => setLinks((cur) => (cur.length > 1 ? cur.filter((_, j) => j !== i) : ['']))} aria-label={`${t('Remove link')} ${i + 1}`}>
            <CloseIcon />
          </button>
        </div>
      ))}
      {links.length < MAX_LINKS && (
        <button type="button" className={styles.btnOutline} onClick={() => setLinks((cur) => [...cur, ''])}>
          <PlusIcon /> {t('Add a link')}
        </button>
      )}
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.editorActions}>
        <button type="button" className={styles.btnPrimary} onClick={save} disabled={saving}>
          {saving ? t('Saving…') : t('Save links')}
        </button>
      </div>
    </div>
  );
}

function CommunitiesSection({ profile }: { profile: Profile }) {
  const { api, notify } = useSession();
  const t = useT();
  const [all, setAll] = useState<Community[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api
      .listAllCommunities('')
      .then(setAll)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load communities.'));
  }, [api, profile.id]);

  const mine = useMemo(() => (all ?? []).filter((c) => c.joined), [all]);
  const q = query.trim().toLowerCase();
  const results = useMemo(() => (q ? (all ?? []).filter((c) => c.name.toLowerCase().includes(q)) : []), [all, q]);
  // Suggestions: the most popular communities you have not joined yet.
  const suggested = useMemo(() => (all ?? []).filter((c) => !c.joined).slice(0, 4), [all]);

  const toggle = async (c: Community) => {
    setBusy(c.id);
    try {
      await api.setCommunityMembership(c.id, !c.joined);
      setAll((cur) => cur?.map((x) => (x.id === c.id ? { ...x, joined: !c.joined, memberCount: x.memberCount + (c.joined ? -1 : 1) } : x)) ?? cur);
      notify(c.joined ? `You left ${c.name}.` : `You joined ${c.name}.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update membership.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const row = (c: Community) => (
    <div key={c.id} className={styles.commRow}>
      {c.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.imageUrl} alt="" />
      ) : (
        <span className={styles.commNoImg} aria-hidden>
          <UsersIcon />
        </span>
      )}
      <span className={styles.commText}>
        <b>{c.name}</b>
        <small>
          {compactNumber(c.memberCount)} {t('Members')}
        </small>
      </span>
      <button type="button" className={c.joined ? styles.btnOutline : styles.btnPrimary} onClick={() => toggle(c)} disabled={busy === c.id} aria-pressed={c.joined} aria-label={`${c.joined ? t('Leave') : t('Join')} ${c.name}`}>
        {busy === c.id ? '…' : c.joined ? t('Joined') : t('Join')}
      </button>
    </div>
  );

  if (error) return <p className={styles.error}>{error}</p>;
  if (!all) return <p className={styles.emptySmall}>{t('Loading…')}</p>;
  if (all.length === 0)
    return (
      <div className={styles.editorStack}>
        <p className={styles.emptySmall}>{t('There are no communities on LOTUS yet.')}</p>
        <Link href="/groups" className={styles.btnOutline}>
          {t('Discover communities')}
        </Link>
      </div>
    );

  return (
    <div className={styles.editorStack}>
      <label className={styles.commSearch}>
        <SearchIcon aria-hidden />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search communities')} aria-label={t('Search communities')} />
      </label>
      {q && (
        <Group title={t('Search results')}>{results.length ? results.map(row) : <p className={styles.emptySmall}>{t('No communities match.')}</p>}</Group>
      )}
      <Group title={`${t('Your communities')} (${mine.length})`}>
        {mine.length ? mine.map(row) : <p className={styles.emptySmall}>{t('You have not joined a community yet.')}</p>}
      </Group>
      {!q && suggested.length > 0 && <Group title={t('Suggested for you')}>{suggested.map(row)}</Group>}
      <Link href="/groups" className={styles.btnOutline}>
        {t('Discover and join more communities')}
      </Link>
      <p className={styles.editorHint}>{t('Communities you join are shown on your profile.')}</p>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.commGroup}>
      <h4>{title}</h4>
      {children}
    </section>
  );
}
