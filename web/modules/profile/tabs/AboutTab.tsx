'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { compactNumber, type Community, type Profile } from '@/lib/lotus';
import { ClockIcon, MailIcon, PinIcon, UserIcon, UsersIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import ProfileEditor, { type EditorSection } from '../modals/ProfileEditor';
import CreatorCommunities from '../sections/CreatorCommunities';
import ProfilePosts from '../sections/ProfilePosts';
import SkillsCertificates from '../sections/SkillsCertificates';
import styles from '../profile.module.css';

/** About tab: Basic Info, Skills & Certificates, Communities, then the member's posts right below. */
export default function AboutTab({ profile, isMe, onUpdated }: { profile: Profile; isMe: boolean; onUpdated: (p: Profile) => void }) {
  const { api } = useSession();
  const [editing, setEditing] = useState<EditorSection | null>(null);
  // Communities this member belongs to (only those you are allowed to see).
  const [comms, setComms] = useState<Community[]>([]);
  useEffect(() => {
    api.listMemberCommunities(profile.id).then(setComms).catch(() => setComms([]));
  }, [api, profile.id, editing]);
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
              <button type="button" onClick={() => setEditing('basic')}>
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

      {(comms.length > 0 || isMe) && (
        <section className={styles.panel} aria-labelledby="member-comms">
          <div className={styles.cardHead}>
            <h2 id="member-comms">Communities</h2>
            {isMe && (
              <button type="button" onClick={() => setEditing('communities')}>
                Add
              </button>
            )}
          </div>
          {comms.length === 0 ? (
            <p className={styles.emptySmall}>You have not added a community yet.</p>
          ) : (
            <div className={styles.aboutComms}>
              {comms.map((c) => (
                <Link key={c.id} href={`/groups/${c.id}`} className={styles.commRow}>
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
                    <small>{compactNumber(c.memberCount)} Members</small>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      <CreatorCommunities profileId={profile.id} isMe={isMe} />

      <ProfilePosts profile={profile} />

      {editing && <ProfileEditor profile={profile} initial={editing} onClose={() => setEditing(null)} onSaved={onUpdated} />}
    </>
  );
}
