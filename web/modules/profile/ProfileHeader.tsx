'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { FriendStatus, Profile } from '@/lib/lotus';
import { BanIcon, CameraIcon, ChatIcon, DotsIcon, FlagIcon, GearIcon, PenIcon, UserPlusIcon, VerifiedIcon } from '@/components/app/AppIcons';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import EditProfileModal from './modals/EditProfileModal';
import styles from './profile.module.css';

const MAX_MB = 8;

/** Cover photo, profile photo, name, bio and the Edit Profile / friend buttons. */
export default function ProfileHeader({ profile, isMe, onUpdated }: { profile: Profile; isMe: boolean; onUpdated: (p: Profile) => void }) {
  const { api, notify, creator } = useSession();
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [reporting, setReporting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState<'avatar' | 'cover' | null>(null);
  const [friend, setFriend] = useState<FriendStatus>('self');
  const avatarInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isMe) return setFriend('self');
    api.getFriendStatus(profile.id).then(setFriend).catch(() => setFriend('none'));
    api.isBlocked(profile.id).then(setBlocked).catch(() => setBlocked(false));
  }, [api, isMe, profile.id]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [menu]);

  const toggleBlock = async () => {
    setMenu(false);
    if (!blocked && !window.confirm(`Block ${profile.fullName}? You will no longer see each other's posts or stories, they cannot message you, and any friendship ends.`)) return;
    try {
      if (blocked) await api.unblockMember(profile.id);
      else await api.blockMember(profile.id);
      setBlocked(!blocked);
      if (!blocked) setFriend('none');
      notify(blocked ? `${profile.fullName} is unblocked.` : `${profile.fullName} is blocked.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Something went wrong.', 'error');
    }
  };

  const toggleVerified = async () => {
    setMenu(false);
    try {
      await api.setProfileVerified(profile.id, !profile.isVerified);
      onUpdated({ ...profile, isVerified: !profile.isVerified });
      notify(profile.isVerified ? 'Verification removed.' : `${profile.fullName} is now verified.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not change verification.', 'error');
    }
  };

  const upload = async (kind: 'avatar' | 'cover', file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return notify('Please choose an image file.', 'error');
    if (file.size > MAX_MB * 1024 * 1024) return notify(`Images must be ${MAX_MB} MB or smaller.`, 'error');
    setUploading(kind);
    try {
      const url = await api.uploadImage(kind === 'avatar' ? 'avatars' : 'covers', file);
      const p = await api.updateProfile(kind === 'avatar' ? { avatarUrl: url } : { coverUrl: url });
      onUpdated(p);
      notify(kind === 'avatar' ? 'Profile photo updated.' : 'Cover photo updated.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Upload failed.', 'error');
    } finally {
      setUploading(null);
    }
  };

  const friendAction = async () => {
    try {
      if (friend === 'none') {
        await api.sendFriendRequest(profile.id);
        setFriend('request_sent');
        notify('Friend request sent.');
      } else if (friend === 'request_received') {
        await api.respondFriendRequest(profile.id, true);
        setFriend('friends');
        notify(`You and ${profile.fullName} are now friends.`);
      } else if (friend === 'request_sent' || friend === 'friends') {
        const msg = friend === 'friends' ? `Remove ${profile.fullName} from your friends?` : 'Cancel your friend request?';
        if (!window.confirm(msg)) return;
        await api.removeFriend(profile.id);
        setFriend('none');
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Something went wrong.', 'error');
    }
  };

  const friendLabel = { none: 'Add Friend', request_sent: 'Request Sent', request_received: 'Accept Request', friends: 'Friends', self: '' }[friend];
  const site = profile.website.trim();

  return (
    <>
      <div className={styles.cover}>
        {profile.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.coverUrl} alt="" />
        ) : (
          <div className={styles.coverEmpty} />
        )}
        {isMe && (
          <button type="button" className={styles.coverBtn} onClick={() => coverInput.current?.click()} disabled={uploading === 'cover'}>
            <CameraIcon /> {uploading === 'cover' ? 'Uploading…' : 'Change cover'}
          </button>
        )}
      </div>

      <div className={styles.info}>
        <div className={styles.photo}>
          {profile.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.avatarUrl} alt={profile.fullName} />
          ) : (
            <span>{profile.fullName.slice(0, 1).toUpperCase()}</span>
          )}
        </div>
        {isMe && (
          <button
            type="button"
            className={styles.camera}
            onClick={() => avatarInput.current?.click()}
            disabled={uploading === 'avatar'}
            aria-label="Change profile photo"
            title="Change profile photo"
          >
            <CameraIcon />
          </button>
        )}

        <h1 className={styles.name}>
          {profile.fullName} {profile.isVerified && <VerifiedIcon className={styles.verified} />}
        </h1>
        <p className={styles.meta}>
          <span>@{profile.username}</span>
          {profile.role && (
            <>
              <i>•</i>
              <span>{profile.role}</span>
            </>
          )}
        </p>
        {profile.bio && <p className={styles.bio}>{profile.bio}</p>}
        {site && (
          <a className={styles.site} href={/^https?:\/\//.test(site) ? site : `https://${site}`} target="_blank" rel="noopener noreferrer">
            {site.replace(/^https?:\/\//, '')}
          </a>
        )}

        <div className={styles.headBtns}>
          {isMe ? (
            <>
              <button type="button" className={styles.btnPrimary} onClick={() => setEditing(true)}>
                <PenIcon /> Edit Profile
              </button>
              <Link href="/settings" className={styles.btnGhost} aria-label="Settings" title="Settings">
                <GearIcon />
              </Link>
            </>
          ) : (
            <>
              <button
                type="button"
                className={friend === 'friends' || friend === 'request_sent' ? styles.btnOutline : styles.btnPrimary}
                onClick={friendAction}
              >
                <UserPlusIcon /> {friendLabel}
              </button>
              {!blocked && (
                <Link href={`/messenger?to=${profile.id}`} className={styles.btnGhost} aria-label={`Message ${profile.fullName}`} title="Message">
                  <ChatIcon />
                </Link>
              )}
              <div className={styles.moreWrap} ref={menuRef}>
                <button type="button" className={styles.btnGhost} onClick={() => setMenu((m) => !m)} aria-label="More options" aria-expanded={menu} aria-haspopup="menu">
                  <DotsIcon />
                </button>
                {menu && (
                  <div className={styles.moreMenu} role="menu">
                    <button type="button" role="menuitem" onClick={toggleBlock}>
                      <BanIcon /> {blocked ? 'Unblock' : 'Block'} {profile.fullName.split(' ')[0]}
                    </button>
                    <button type="button" role="menuitem" onClick={() => (setMenu(false), setReporting(true))}>
                      <FlagIcon /> Report profile
                    </button>
                    {creator?.isAdmin && (
                      <button type="button" role="menuitem" onClick={toggleVerified}>
                        <VerifiedIcon /> {profile.isVerified ? 'Remove verification' : 'Verify member'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <input ref={avatarInput} type="file" accept="image/*" hidden onChange={(e) => upload('avatar', e.target.files?.[0])} />
      <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => upload('cover', e.target.files?.[0])} />

      {reporting && <ReportModal targetType="profile" targetId={profile.id} onClose={() => setReporting(false)} />}
      {editing && <EditProfileModal profile={profile} onClose={() => setEditing(false)} onSaved={(p) => (onUpdated(p), setEditing(false))} />}
    </>
  );
}
