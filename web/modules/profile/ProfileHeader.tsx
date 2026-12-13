'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { FriendStatus, Profile } from '@/lib/lotus';
import { BanIcon, CameraIcon, ChatIcon, DotsIcon, FlagIcon, GearIcon, LinkIcon, PenIcon, UserPlusIcon, VerifiedIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import ImageCropper from '@/components/media/ImageCropper';
import { useSession } from '@/components/app/SessionProvider';
import ReportModal from '@/components/moderation/ReportModal';
import ProfileEditor from './modals/ProfileEditor';
import styles from './profile.module.css';

const MAX_MB = 8;

/** Cover photo, profile photo, name, bio, links and the edit icon / Soulmate buttons. */
export default function ProfileHeader({ profile, isMe, onUpdated }: { profile: Profile; isMe: boolean; onUpdated: (p: Profile) => void }) {
  const { api, notify, creator } = useSession();
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [reporting, setReporting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState<'avatar' | 'cover' | null>(null);
  const [cropping, setCropping] = useState<{ kind: 'avatar' | 'cover'; file: File } | null>(null);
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
    if (!blocked && !window.confirm(`Block ${profile.fullName}? You will no longer see each other's posts or stories, they cannot message you, and any Soulmate connection ends.`)) return;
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

  // Pick a picture, then crop / position it and see a preview before it is uploaded.
  const pick = (kind: 'avatar' | 'cover', input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return notify('Please choose an image file.', 'error');
    if (file.size > MAX_MB * 1024 * 1024) return notify(`Images must be ${MAX_MB} MB or smaller.`, 'error');
    setCropping({ kind, file });
  };

  const upload = async (kind: 'avatar' | 'cover', file: File) => {
    setUploading(kind);
    try {
      const url = await api.uploadImage(kind === 'avatar' ? 'avatars' : 'covers', file);
      const p = await api.updateProfile(kind === 'avatar' ? { avatarUrl: url } : { coverUrl: url });
      onUpdated(p);
      notify(kind === 'avatar' ? 'Profile photo updated.' : 'Cover photo updated.');
      setCropping(null);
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
        notify('Soulmate request sent.');
      } else if (friend === 'request_received') {
        await api.respondFriendRequest(profile.id, true);
        setFriend('friends');
        notify(`You and ${profile.fullName} are now Soulmates.`);
      } else if (friend === 'request_sent' || friend === 'friends') {
        const msg = friend === 'friends' ? `Remove ${profile.fullName} from your Soulmates?` : 'Cancel your Soulmate request?';
        if (!window.confirm(msg)) return;
        await api.removeFriend(profile.id);
        setFriend('none');
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Something went wrong.', 'error');
    }
  };

  const friendLabel = { none: 'Add Soulmate', request_sent: 'Request Sent', request_received: 'Accept Request', friends: 'Soulmates', self: '' }[friend];
  const links = (profile.links.length ? profile.links : [profile.website]).map((l) => l.trim()).filter(Boolean);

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

      <div className={`${styles.info} ${isMe ? '' : styles.infoTall}`}>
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
        {links.length > 0 && (
          <p className={styles.links} aria-label="Links">
            {links.map((l) => (
              <a key={l} className={styles.site} href={/^https?:\/\//.test(l) ? l : `https://${l}`} target="_blank" rel="noopener noreferrer">
                <LinkIcon aria-hidden /> {l.replace(/^https?:\/\//, '').replace(/\/$/, '')}
              </a>
            ))}
          </p>
        )}

        <div className={styles.headBtns}>
          {isMe ? (
            <div className={styles.headRow}>
              <button type="button" className={styles.btnGhost} onClick={() => setEditing(true)} aria-label="Edit profile" title="Edit profile">
                <PenIcon />
              </button>
              <Link href="/settings/profile" className={styles.btnGhost} aria-label="Profile settings" title="Profile settings">
                <GearIcon />
              </Link>
            </div>
          ) : (
            <>
              {/* Message and the three-dot menu on top; the Soulmate button sits below them, clear of the name. */}
              <div className={styles.headRow}>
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
              </div>
              <button
                type="button"
                className={`${friend === 'friends' || friend === 'request_sent' ? styles.btnOutline : styles.btnPrimary} ${styles.soulmateBtn}`}
                onClick={friendAction}
              >
                <UserPlusIcon /> {friendLabel}
              </button>
            </>
          )}
        </div>
      </div>

      <input ref={avatarInput} type="file" accept="image/*" hidden onChange={(e) => pick('avatar', e.target)} />
      <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => pick('cover', e.target)} />

      {reporting && <ReportModal targetType="profile" targetId={profile.id} onClose={() => setReporting(false)} />}
      {editing && <ProfileEditor profile={profile} onClose={() => setEditing(false)} onSaved={onUpdated} />}
      {cropping && (
        <Modal title={cropping.kind === 'avatar' ? 'Profile photo' : 'Cover photo'} onClose={() => !uploading && setCropping(null)} wide>
          <ImageCropper
            file={cropping.file}
            aspect={cropping.kind === 'avatar' ? 1 : 4}
            outputWidth={cropping.kind === 'avatar' ? 600 : 1600}
            round={cropping.kind === 'avatar'}
            busy={uploading !== null}
            onCancel={() => setCropping(null)}
            onConfirm={(f) => upload(cropping.kind, f)}
          />
        </Modal>
      )}
    </>
  );
}
