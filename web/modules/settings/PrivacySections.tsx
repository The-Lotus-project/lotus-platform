'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { UserSettings } from '@/lib/lotus';
import { BanIcon, BellIcon, TrashIcon } from '@/components/app/AppIcons';
import Avatar from '@/components/app/Avatar';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading, Notice } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import styles from './settings.module.css';

function Head({ id, icon, title, text }: { id: string; icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className={styles.head}>
      <span className={styles.icon} aria-hidden>
        {icon}
      </span>
      <div>
        <h2 id={id} className={ui.h2}>
          {title}
        </h2>
        <p className={ui.muted}>{text}</p>
      </div>
    </div>
  );
}

const TOGGLES: { key: keyof Omit<UserSettings, 'allowMessagesFrom' | 'presentAddressVisibility'>; label: string }[] = [
  { key: 'notifyComments', label: 'Comments and replies on my posts' },
  { key: 'notifyReactions', label: 'Namaste and other reactions' },
  { key: 'notifyShares', label: 'When someone shares my post' },
  { key: 'notifyFriendRequests', label: 'Soulmate requests and accepted requests' },
];

/** Notification and messaging preferences. The database honours them when it creates notifications and conversations. */
export function PreferencesSection() {
  const { api, notify } = useSession();
  const settings = useLoad(() => api.getSettings(), [api]);
  const [saving, setSaving] = useState(false);

  const save = async (patch: Partial<UserSettings>) => {
    const prev = settings.data;
    if (!prev) return;
    settings.setData({ ...prev, ...patch });
    setSaving(true);
    try {
      settings.setData(await api.saveSettings(patch));
    } catch (e) {
      settings.setData(prev);
      notify(e instanceof Error ? e.message : 'Could not save your settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={ui.card} aria-labelledby="s-prefs" aria-busy={saving}>
      <Head id="s-prefs" icon={<BellIcon />} title="Notifications & privacy" text="Choose what LOTUS tells you about, who can start a conversation with you, and who can see your Present Address." />
      {settings.loading && <Loading lines={3} />}
      {settings.error && <ErrorState message={settings.error} onRetry={settings.reload} />}
      {settings.data && (
        <div className={ui.stack}>
          <fieldset className={ui.stack} style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className={ui.label}>Notify me about</legend>
            {TOGGLES.map((t) => (
              <label key={t.key} className={ui.check}>
                <input type="checkbox" checked={settings.data![t.key]} onChange={(e) => save({ [t.key]: e.target.checked })} />
                {t.label}
              </label>
            ))}
          </fieldset>
          <label className={ui.field}>
            <span className={ui.label}>Who can message me</span>
            <select
              className={ui.select}
              value={settings.data.allowMessagesFrom}
              onChange={(e) => save({ allowMessagesFrom: e.target.value as UserSettings['allowMessagesFrom'] })}
            >
              <option value="everyone">Every LOTUS member</option>
              <option value="friends">Only my Soulmates</option>
            </select>
            <span className={ui.hint}>Existing conversations stay open.</span>
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Who can see my Present Address</span>
            <select
              className={ui.select}
              value={settings.data.presentAddressVisibility}
              onChange={(e) => save({ presentAddressVisibility: e.target.value as UserSettings['presentAddressVisibility'] })}
            >
              <option value="everyone">Every LOTUS member</option>
              <option value="friends">Only my Soulmates</option>
              <option value="only_me">Only me</option>
            </select>
            <span className={ui.hint}>LOTUS administrators can still see it, to keep the community safe.</span>
          </label>
        </div>
      )}
    </section>
  );
}

/** Members you blocked: they cannot message you or send requests, and you no longer see each other's posts. */
export function BlockedSection() {
  const { api, notify } = useSession();
  const blocked = useLoad(() => api.listBlocked(), [api]);

  const unblock = async (id: string, name: string) => {
    try {
      await api.unblockMember(id);
      blocked.setData((cur) => cur?.filter((p) => p.id !== id) ?? cur);
      notify(`${name} is unblocked.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not unblock.', 'error');
    }
  };

  return (
    <section className={ui.card} aria-labelledby="s-blocked">
      <Head id="s-blocked" icon={<BanIcon />} title="Blocked members" text="Block someone from the menu on their profile." />
      {blocked.loading && <Loading lines={2} />}
      {blocked.error && <ErrorState message={blocked.error} onRetry={blocked.reload} />}
      {!blocked.loading && !blocked.error && blocked.data?.length === 0 && <EmptyState title="You have not blocked anyone." />}
      {blocked.data && blocked.data.length > 0 && (
        <ul className={ui.list}>
          {blocked.data.map((p) => (
            <li key={p.id} className={ui.listRow}>
              <Avatar user={p} size={40} />
              <span className={ui.listMain}>
                <b>{p.fullName}</b>
                <small>@{p.username}</small>
              </span>
              <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => unblock(p.id, p.fullName)}>
                Unblock
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Permanently deletes the account (server route with the service role; Terms: account termination). */
export function DeleteAccountSection() {
  const { api } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount(confirm);
      router.replace('/');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your account could not be deleted.');
      setBusy(false);
    }
  };

  return (
    <section className={ui.card} aria-labelledby="s-delete">
      <Head id="s-delete" icon={<TrashIcon />} title="Delete account" text="Permanently remove your profile, posts, comments, messages and other content." />
      {!open ? (
        <button type="button" className={ui.btnDanger} onClick={() => setOpen(true)}>
          Delete my account…
        </button>
      ) : (
        <div className={ui.stack}>
          <Notice tone="error">This cannot be undone. Your posts, stories, comments, reactions, messages and listings are deleted with your account.</Notice>
          <label className={ui.field}>
            <span className={ui.label}>Type DELETE to confirm</span>
            <input className={ui.input} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          </label>
          {error && (
            <p className={ui.error} role="alert">
              {error}
            </p>
          )}
          <div className={ui.row}>
            <button type="button" className={ui.btnGhost} onClick={() => (setOpen(false), setConfirm(''), setError(null))} disabled={busy}>
              Cancel
            </button>
            <button type="button" className={ui.btnDanger} onClick={remove} disabled={busy || confirm.trim() !== 'DELETE'}>
              {busy ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
