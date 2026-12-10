'use client';

import { useState } from 'react';
import { REPORT_REASONS, type ReportReason, type ReportTarget } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import ui from '@/components/ui/ui.module.css';

const REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam or misleading links',
  harassment: 'Harassment or bullying',
  hate: 'Hate speech or disrespect of any tradition',
  violence: 'Violence or threats',
  nudity: 'Nudity or sexual content',
  misinformation: 'False information',
  scam: 'Scam or fraud',
  copyright: 'Copyright or someone else’s work',
  other: 'Something else',
};

const WHAT: Record<ReportTarget, string> = {
  post: 'post',
  comment: 'comment',
  story: 'story',
  reel: 'reel',
  listing: 'listing',
  community_post: 'discussion',
  community: 'community',
  message: 'message',
  profile: 'profile',
  ad: 'advertisement',
};

/** Report something to the LOTUS moderators (Terms §13). The database stores a snapshot for review. */
export default function ReportModal({ targetType, targetId, onClose }: { targetType: ReportTarget; targetId: string; onClose: () => void }) {
  const { api, notify } = useSession();
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!reason) return setError('Please choose a reason.');
    setBusy(true);
    setError(null);
    try {
      await api.reportContent({ targetType, targetId, reason, details });
      notify('Thank you. Our moderators will review your report. 🙏');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your report could not be sent.');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Report ${WHAT[targetType]}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={shell.primaryBtn} onClick={submit} disabled={busy || !reason}>
            {busy ? 'Sending…' : 'Send report'}
          </button>
        </>
      }
    >
      <div className={ui.stack}>
        <p className={ui.muted}>Reports are private. The member is not told who reported them.</p>
        <fieldset className={ui.stack} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className={ui.label}>Why are you reporting this?</legend>
          {REPORT_REASONS.map((r) => (
            <label key={r} className={ui.check}>
              <input type="radio" name="report-reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
              {REASON_LABELS[r]}
            </label>
          ))}
        </fieldset>
        <label className={ui.field}>
          <span className={ui.label}>Anything else moderators should know? (optional)</span>
          <textarea className={ui.textarea} value={details} maxLength={1000} rows={3} onChange={(e) => setDetails(e.target.value)} />
        </label>
        {error && (
          <p className={ui.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
