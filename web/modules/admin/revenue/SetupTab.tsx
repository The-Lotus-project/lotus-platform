'use client';

import { useState } from 'react';
import { useSession } from '@/components/app/SessionProvider';
import { ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { listFinanceTeam, setFinanceRole, type FinanceRole } from '@/lib/lotus/revenueApi';
import panel from '../panel.module.css';
import { errText } from './format';
import css from './revenue.module.css';

/** What each revenue stream needs before it can start. Nothing here is switched on yet. */
const STREAMS: { name: string; state: 'ready' | 'later' | 'blocked'; note: string }[] = [
  { name: 'Direct advertising (sidebar and feed)', state: 'ready', note: 'Works now: payments are agreed and received outside LOTUS (bank transfer or UPI), then recorded and verified here.' },
  { name: 'Sponsored content and brand partnerships', state: 'ready', note: 'Managed as campaigns; sponsored items are always labelled.' },
  { name: 'Premium membership (optional)', state: 'blocked', note: 'Needs a payment gateway account, plan and price decisions, and refund and cancellation terms.' },
  { name: 'Courses', state: 'blocked', note: 'Needs a payment gateway and course access rules. Courses are awarded by admins today.' },
  { name: 'Events and ticketing', state: 'blocked', note: 'Needs a payment gateway, ticket and refund rules.' },
  { name: 'Marketplace commission', state: 'later', note: 'Members trade directly today. A commission would need marketplace payments and seller agreements.' },
  { name: 'Creator monetization', state: 'later', note: 'Needs payouts to creators (KYC, TDS) and a creator agreement.' },
  { name: 'Google AdSense', state: 'later', note: 'Subject to Google’s eligibility review of the live site with its own domain, privacy policy and enough original content.' },
];
const STATE_LABEL = { ready: 'Available now', later: 'Later', blocked: 'Needs payment gateway' } as const;

const CHECKS: string[] = [
  'Business registration in the name that will receive money (proprietorship, LLP, company or trust/section 8).',
  'Current bank account in that name, and PAN.',
  'GST: registration is needed once turnover crosses the threshold. Ask a CA about the rate for advertising services (usually 18%) and when to register.',
  'Invoices with GSTIN, HSN/SAC code and tax shown, numbered in sequence.',
  'TDS on payments to creators or vendors where it applies.',
  'Privacy policy and Terms updated for advertising, payments and refunds (Digital Personal Data Protection Act, 2023).',
  'Refund and cancellation policy published before taking any online payment (payment gateways require it).',
  'Advertising rules: clearly labelled sponsored content, no misleading claims (ASCI code, Consumer Protection Act).',
];

export function SetupTab({ isSuper, canView }: { isSuper: boolean; canView: boolean }) {
  return (
    <>
      <section className={panel.card}>
        <h2 className={panel.cardTitle}>Payment gateway</h2>
        <div className={panel.settingRows}>
          <div className={panel.settingRow}>
            <span>Status</span>
            <span>
              <span className={`${panel.pill} ${panel.pillGrey}`}>Not connected</span>
            </span>
          </div>
          <div className={panel.settingRow}>
            <span>Live payments</span>
            <span>Off. LOTUS shows no checkout and stores no card, UPI or bank details.</span>
          </div>
          <div className={panel.settingRow}>
            <span>To connect one</span>
            <span>
              Open a merchant account (for example Razorpay, Cashfree, PayU or PhonePe) in the business’s name and complete its KYC. Then the checkout is built so that a payment counts only after the
              gateway’s signed server notification (webhook) confirms it; a success message in the browser is never trusted. Secret keys stay on the server.
            </span>
          </div>
        </div>
      </section>

      <section className={panel.card}>
        <h2 className={panel.cardTitle}>Revenue streams</h2>
        <div className={panel.tableWrap}>
          <table className={panel.table}>
            <tbody>
              {STREAMS.map((s) => (
                <tr key={s.name}>
                  <td>
                    <b>{s.name}</b>
                    <small className={panel.rowNote}>{s.note}</small>
                  </td>
                  <td>
                    <span className={`${panel.pill} ${s.state === 'ready' ? '' : s.state === 'blocked' ? panel.pillOff : panel.pillGrey}`}>{STATE_LABEL[s.state]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canView && <FinanceTeam isSuper={isSuper} />}

      <section className={panel.card}>
        <h2 className={panel.cardTitle}>Legal and accounting checklist</h2>
        <p className={ui.muted}>General points to discuss with a chartered accountant and a lawyer before taking money. They are not legal or tax advice.</p>
        <ul className={css.checks}>
          {CHECKS.map((c) => (
            <li key={c}>
              <span aria-hidden>☐</span>
              <span>{c}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const ROLES: Record<FinanceRole, string> = { none: 'No finance access', viewer: 'Finance viewer (read only)', manager: 'Finance manager (records and verifies)' };

function FinanceTeam({ isSuper }: { isSuper: boolean }) {
  const { notify } = useSession();
  const team = useLoad(listFinanceTeam, []);
  const [busy, setBusy] = useState<string | null>(null);
  const change = async (userId: string, role: FinanceRole) => {
    setBusy(userId);
    try {
      await setFinanceRole(userId, role);
      notify('Finance access updated.');
      team.reload();
    } catch (e) {
      notify(errText(e), 'error');
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className={panel.card}>
      <h2 className={panel.cardTitle}>Who can see the money</h2>
      <p className={ui.muted}>Super Admins always have full finance access. {isSuper ? 'Give other administrators access only if they need it.' : 'Only a Super Admin can change this.'}</p>
      {team.loading && <Loading lines={2} />}
      {team.error && <ErrorState message={team.error} onRetry={team.reload} />}
      {team.data && (
        <div className={panel.tableWrap}>
          <table className={panel.table}>
            <tbody>
              {team.data.map((m) => (
                <tr key={m.userId}>
                  <td>
                    <b>{m.fullName || m.username || 'Administrator'}</b>
                    <small className={panel.rowNote}>
                      {m.username ? `@${m.username} · ` : ''}
                      {m.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                    </small>
                  </td>
                  <td>
                    {m.role === 'super_admin' || !isSuper ? (
                      <span className={`${panel.pill} ${m.financeRole === 'none' ? panel.pillGrey : ''}`}>{m.role === 'super_admin' ? 'Full access' : ROLES[m.financeRole]}</span>
                    ) : (
                      <select
                        className={ui.select}
                        style={{ width: 'auto' }}
                        value={m.financeRole}
                        disabled={busy === m.userId}
                        onChange={(e) => change(m.userId, e.target.value as FinanceRole)}
                        aria-label={`Finance access for ${m.fullName || m.username}`}
                      >
                        {Object.entries(ROLES).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
