'use client';

import { useState, type FormEvent } from 'react';
import { MARITAL_STATUSES, type Profile } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import styles from '../profile.module.css';

const USERNAME = /^[a-z0-9_.]{3,30}$/;

/**
 * Two separate editors, matching what each part of the profile shows:
 *  - 'header' (Edit Profile button in the profile header): name, username, role under the name, bio and website;
 *  - 'basic'  (Edit on the Basic Info card): full name, Present Address and marital status. Email is shown read-only.
 * Fields that belong to the other section are sent back unchanged.
 */
export default function EditProfileModal({
  profile,
  section = 'header',
  onClose,
  onSaved,
}: {
  profile: Profile;
  section?: 'header' | 'basic';
  onClose: () => void;
  onSaved: (p: Profile) => void;
}) {
  const header = section === 'header';
  const { api, notify } = useSession();
  const [form, setForm] = useState({
    fullName: profile.fullName,
    username: profile.username,
    role: profile.role,
    bio: profile.bio,
    location: profile.location,
    website: profile.website,
    maritalStatus: profile.maritalStatus as string,
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const username = form.username.trim().toLowerCase();
    if (!form.fullName.trim()) return setError('Please enter your full name.');
    if (header && !USERNAME.test(username)) return setError('Username must be 3–30 characters: lowercase letters, numbers, _ or .');
    setSaving(true);
    setError(null);
    try {
      const p = await api.updateProfile({
        fullName: form.fullName.trim(),
        username: header ? username : profile.username,
        role: form.role.trim(),
        bio: form.bio.trim(),
        location: form.location.trim(),
        website: form.website.trim(),
        maritalStatus: form.maritalStatus as Profile['maritalStatus'],
      });
      notify('Profile saved.');
      onSaved(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile.');
      setSaving(false);
    }
  };

  return (
    <Modal
      title={header ? 'Edit Profile' : 'Edit Basic Info'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={styles.btnOutline} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={shell.primaryBtn} onClick={() => submit()} disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      <form className={styles.form} onSubmit={submit}>
        <label>
          Full name
          <input value={form.fullName} onChange={set('fullName')} maxLength={80} required autoComplete="name" />
        </label>
        {header ? (
          <>
            <label>
              Username
              <span className={styles.prefixed}>
                <i>@</i>
                <input value={form.username} onChange={set('username')} maxLength={30} required autoComplete="username" />
              </span>
            </label>
            <label>
              Role (under your name)
              <input value={form.role} onChange={set('role')} maxLength={40} placeholder="Devotee" />
            </label>
            <label>
              Bio
              <textarea value={form.bio} onChange={set('bio')} maxLength={200} rows={3} placeholder="Hare Krishna! Always chanting and serving." />
              <small>{form.bio.length}/200</small>
            </label>
            <label>
              Website
              <input value={form.website} onChange={set('website')} maxLength={120} placeholder="https://example.com" inputMode="url" />
            </label>
          </>
        ) : (
          <>
            <label>
              Present Address <small>(visible to other members)</small>
              <input value={form.location} onChange={set('location')} maxLength={120} placeholder="Mayapur, West Bengal" autoComplete="address-level2" />
            </label>
            <label>
              Marital Status
              <select value={form.maritalStatus} onChange={set('maritalStatus')}>
                <option value="">Not shown</option>
                {MARITAL_STATUSES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {!header && (
          <p className={styles.readOnly}>
            Email: <b>{profile.email}</b> (private, only you can see it; change it in Settings)
          </p>
        )}
        {error && <p className={styles.error}>{error}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
