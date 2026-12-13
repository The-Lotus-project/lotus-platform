'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CREATOR_STATUS_LABELS } from '@/lib/lotus';
import { PenIcon, ShieldIcon, UserIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import { useSession } from '@/components/app/SessionProvider';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import ProfileEditor from '@/modules/profile/modals/ProfileEditor';
import { ProfilePrivacySection } from './PrivacySections';
import { SectionHead } from './SettingsView';
import styles from './settings.module.css';

/**
 * Profile settings: only what is about your profile. Your details, your Content Creator
 * status, and who can see your About, Soulmates and Present Address.
 */
export default function ProfileSettingsView() {
  const { me, setMe, creator } = useSession();
  const [editing, setEditing] = useState(false);
  const t = useT();

  return (
    <div className={ui.page}>
      <Link href="/settings" className={styles.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="Profile settings" subtitle="Your profile details and who can see them." />

      <section className={ui.card} aria-labelledby="s-profile">
        <SectionHead id="s-profile" icon={<UserIcon />} title="Profile" text="How other devotees see you." />
        <dl className={styles.dl}>
          <div>
            <dt>Full name</dt>
            <dd>{me.fullName}</dd>
          </div>
          <div>
            <dt>Username</dt>
            <dd>@{me.username}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{me.role || '—'}</dd>
          </div>
          <div>
            <dt>Present Address</dt>
            <dd>{me.location || '—'}</dd>
          </div>
        </dl>
        <div className={ui.row}>
          <button type="button" className={ui.btn} onClick={() => setEditing(true)}>
            <PenIcon /> Edit profile
          </button>
          <Link href="/profile" className={ui.btnGhost}>
            View my profile
          </Link>
        </div>
      </section>


      <ProfilePrivacySection />

      <section className={ui.card} aria-labelledby="s-creator">
        <SectionHead id="s-creator" icon={<ShieldIcon />} title="Content Creator" text="Creators publish posts, reels and stories, and create communities. The form is approved automatically." />
        {!creator && <p className={ui.muted}>Checking your status…</p>}
        {creator && (
          <p className={ui.prose}>
            {creator.isAdmin
              ? 'You are a LOTUS administrator and can publish and review applications.'
              : creator.canPublish
                ? 'You are an approved Content Creator.'
                : creator.application
                  ? `Your application is ${CREATOR_STATUS_LABELS[creator.application.status]}.`
                  : 'You have not completed the Content Creator form yet. Press the + button at the top to fill it in.'}
          </p>
        )}
        {creator?.isAdmin && (
          <Link href="/admin" className={ui.btnGhost} style={{ marginTop: '1.2rem' }}>
            Open Admin Panel
          </Link>
        )}
      </section>


      {editing && <ProfileEditor profile={me} initial="basic" onClose={() => setEditing(false)} onSaved={setMe} />}
    </div>
  );
}
