'use client';

import { useState } from 'react';
import type { Profile } from '@/lib/lotus';
import { ClockIcon, MailIcon, PinIcon, UserIcon, UsersIcon } from '@/components/app/AppIcons';
import EditProfileModal from '../modals/EditProfileModal';
import ProfilePosts from '../sections/ProfilePosts';
import SkillsCertificates from '../sections/SkillsCertificates';
import styles from '../profile.module.css';

/** About tab: Basic Info, Skills & Certificates, then the member's posts right below. */
export default function AboutTab({ profile, isMe, onUpdated }: { profile: Profile; isMe: boolean; onUpdated: (p: Profile) => void }) {
  const [editing, setEditing] = useState(false);
  const joined = new Date(profile.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  const fields = [
    { Icon: UserIcon, label: 'Full Name', value: profile.fullName },
    // Email is private: only the member sees it.
    ...(isMe ? [{ Icon: MailIcon, label: 'Email', value: profile.email }] : []),
    { Icon: ClockIcon, label: 'Joined On', value: joined },
    { Icon: PinIcon, label: 'Present Address', value: profile.location || '—' },
    { Icon: UsersIcon, label: 'Marital Status', value: profile.maritalStatus || '—' },
  ];

  return (
    <>
      <div className={styles.row}>
        <section className={styles.basic} aria-labelledby="basic-info">
          <div className={styles.cardHead}>
            <h2 id="basic-info">Basic Info</h2>
            {isMe && (
              <button type="button" onClick={() => setEditing(true)}>
                Edit
              </button>
            )}
          </div>
          {fields.map(({ Icon, label, value }) => (
            <div key={label} className={styles.field}>
              <Icon />
              <div>
                <small>{label}</small>
                <b>{value}</b>
              </div>
            </div>
          ))}
        </section>
        <SkillsCertificates profile={profile} isMe={isMe} />
      </div>

      <ProfilePosts profile={profile} />

      {editing && <EditProfileModal profile={profile} section="basic" onClose={() => setEditing(false)} onSaved={(p) => (onUpdated(p), setEditing(false))} />}
    </>
  );
}
