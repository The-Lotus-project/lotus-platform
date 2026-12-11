'use client';

import { useState } from 'react';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import {
  ADVERTISER_KINDS,
  CAMPAIGN_KINDS,
  listAdvertisers,
  listCampaigns,
  PAYMENT_STATUS,
  PLACEMENTS,
  PRICING,
  saveAdvertiser,
  saveCampaign,
  type Advertiser,
  type Campaign,
} from '@/lib/lotus/revenueApi';
import panel from '../panel.module.css';
import { errText, fmtDate, inr } from './format';

const NEW_ADVERTISER: Omit<Advertiser, 'id'> = { name: '', kind: 'business', contactName: '', email: '', phone: '', website: '', gstNumber: '', notes: '', status: 'active' };
const NEW_CAMPAIGN: Omit<Campaign, 'id'> = {
  advertiserId: '',
  name: '',
  kind: 'direct',
  placement: 'right_rail',
  status: 'draft',
  startsOn: null,
  endsOn: null,
  pricing: 'fixed',
  rate: 0,
  budget: 0,
  paymentStatus: 'unpaid',
  invoiceRef: '',
  notes: '',
};
const STATUS: Record<Campaign['status'], string> = { draft: 'Draft', active: 'Active', paused: 'Paused', ended: 'Ended' };

/** Advertiser Management, campaigns and Brand Partnerships. */
export function AdvertisersTab({ canManage }: { canManage: boolean }) {
  const data = useLoad(() => Promise.all([listAdvertisers(), listCampaigns()]).then(([advertisers, campaigns]) => ({ advertisers, campaigns })), []);
  const [adv, setAdv] = useState<(Omit<Advertiser, 'id'> & { id?: string }) | null>(null);
  const [camp, setCamp] = useState<(Omit<Campaign, 'id'> & { id?: string }) | null>(null);
  const advertisers = data.data?.advertisers ?? [];
  const campaigns = data.data?.campaigns ?? [];
  const nameOf = (id: string) => advertisers.find((a) => a.id === id)?.name ?? '';

  if (data.loading && !data.data) return <Loading lines={4} />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;

  return (
    <>
      <section className={panel.card}>
        <div className={ui.spread}>
          <h2 className={panel.cardTitle}>Campaigns ({campaigns.length})</h2>
          {canManage && (
            <button type="button" className={`${ui.btn} ${ui.btnSm}`} disabled={!advertisers.length} title={advertisers.length ? undefined : 'Add an advertiser first'} onClick={() => setCamp({ ...NEW_CAMPAIGN, advertiserId: advertisers[0]?.id ?? '' })}>
              New campaign
            </button>
          )}
        </div>
        {campaigns.length === 0 ? (
          <EmptyState title="No campaigns yet" text="A campaign records what an advertiser booked: where, when, the price and whether it has been paid." />
        ) : (
          <div className={panel.tableWrap}>
            <table className={panel.table}>
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Where</th>
                  <th>Dates</th>
                  <th className={panel.num}>Price</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <b>{c.name}</b>
                      <small className={panel.rowNote}>
                        {nameOf(c.advertiserId)} · {CAMPAIGN_KINDS[c.kind]}
                      </small>
                    </td>
                    <td>{PLACEMENTS[c.placement]}</td>
                    <td>{c.startsOn || c.endsOn ? `${fmtDate(c.startsOn) || '…'} to ${fmtDate(c.endsOn) || '…'}` : 'Not set'}</td>
                    <td className={panel.num}>
                      {c.pricing === 'free' ? 'Free' : inr(c.budget || c.rate)}
                      <small className={panel.rowNote}>{PRICING[c.pricing]}</small>
                    </td>
                    <td>
                      <span className={`${panel.pill} ${c.paymentStatus === 'paid' ? '' : c.paymentStatus === 'unpaid' ? panel.pillOff : panel.pillGrey}`}>{PAYMENT_STATUS[c.paymentStatus]}</span>
                      {c.invoiceRef && <small className={panel.rowNote}>Invoice {c.invoiceRef}</small>}
                    </td>
                    <td>
                      <span className={`${panel.pill} ${c.status === 'active' ? panel.pillBrand : panel.pillGrey}`}>{STATUS[c.status]}</span>
                    </td>
                    <td>
                      {canManage && (
                        <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setCamp({ ...c })}>
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={ui.hint}>
          Marking a campaign “Paid” does not record money. Record the payment under Transactions &amp; Expenses and verify it against the bank statement; only verified records count in the figures.
        </p>
      </section>

      <section className={panel.card}>
        <div className={ui.spread}>
          <h2 className={panel.cardTitle}>Advertisers and partners ({advertisers.length})</h2>
          {canManage && (
            <button type="button" className={`${ui.btn} ${ui.btnSm}`} onClick={() => setAdv({ ...NEW_ADVERTISER })}>
              Add advertiser
            </button>
          )}
        </div>
        {advertisers.length === 0 ? (
          <EmptyState title="No advertisers yet" text="Businesses, brands, temples and communities that advertise or partner with LOTUS." />
        ) : (
          <div className={panel.tableWrap}>
            <table className={panel.table}>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th className={panel.num}>Campaigns</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {advertisers.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <b>{a.name}</b>
                      <small className={panel.rowNote}>
                        {ADVERTISER_KINDS[a.kind]}
                        {a.gstNumber ? ` · GSTIN ${a.gstNumber}` : ''}
                      </small>
                    </td>
                    <td>
                      {a.contactName || '—'}
                      <small className={panel.rowNote}>{[a.email, a.phone].filter(Boolean).join(' · ')}</small>
                    </td>
                    <td className={panel.num}>{campaigns.filter((c) => c.advertiserId === a.id).length}</td>
                    <td>
                      <span className={`${panel.pill} ${a.status === 'active' ? '' : panel.pillGrey}`}>{a.status === 'active' ? 'Active' : 'Inactive'}</span>
                    </td>
                    <td>
                      {canManage && (
                        <button type="button" className={`${ui.btnGhost} ${ui.btnSm}`} onClick={() => setAdv({ ...a })}>
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {adv && <AdvertiserForm value={adv} onClose={() => setAdv(null)} onSaved={() => (setAdv(null), data.reload())} />}
      {camp && <CampaignForm value={camp} advertisers={advertisers} onClose={() => setCamp(null)} onSaved={() => (setCamp(null), data.reload())} />}
    </>
  );
}

function useForm<T extends object>(value: T, save: (v: T) => Promise<void>, onSaved: () => void, ok: string) {
  const { notify } = useSession();
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof T>(k: K, v: T[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await save(f);
      notify(ok);
      onSaved();
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  };
  return { f, set, busy, error, submit };
}

function Footer({ onClose, onSave, busy }: { onClose: () => void; onSave: () => void; busy: boolean }) {
  return (
    <>
      <button type="button" className={ui.btnGhost} onClick={onClose}>
        Cancel
      </button>
      <button type="button" className={ui.btn} onClick={onSave} disabled={busy}>
        {busy ? 'Saving…' : 'Save'}
      </button>
    </>
  );
}

function AdvertiserForm({ value, onClose, onSaved }: { value: Omit<Advertiser, 'id'> & { id?: string }; onClose: () => void; onSaved: () => void }) {
  const { f, set, busy, error, submit } = useForm(value, saveAdvertiser, onSaved, 'Advertiser saved.');
  const text = (k: 'name' | 'contactName' | 'email' | 'phone' | 'website' | 'gstNumber', label: string, max: number, type = 'text') => (
    <label className={ui.field}>
      <span className={ui.label}>{label}</span>
      <input className={ui.input} type={type} value={f[k]} maxLength={max} onChange={(e) => set(k, e.target.value)} />
    </label>
  );
  return (
    <Modal title={value.id ? 'Edit advertiser' : 'Add advertiser'} onClose={onClose} wide footer={<Footer onClose={onClose} onSave={submit} busy={busy} />}>
      <div className={ui.formGrid}>
        {text('name', 'Name', 120)}
        <label className={ui.field}>
          <span className={ui.label}>Type</span>
          <select className={ui.select} value={f.kind} onChange={(e) => set('kind', e.target.value as Advertiser['kind'])}>
            {Object.entries(ADVERTISER_KINDS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {text('contactName', 'Contact person', 120)}
        {text('email', 'Email', 200, 'email')}
        {text('phone', 'Phone', 40, 'tel')}
        {text('website', 'Website (https://…)', 300, 'url')}
        {text('gstNumber', 'GSTIN (if registered)', 20)}
        <label className={ui.field}>
          <span className={ui.label}>Status</span>
          <select className={ui.select} value={f.status} onChange={(e) => set('status', e.target.value as Advertiser['status'])}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Notes</span>
          <textarea className={ui.textarea} rows={3} value={f.notes} maxLength={2000} onChange={(e) => set('notes', e.target.value)} />
        </label>
      </div>
      <p className={ui.hint}>Business contact details are only visible to finance administrators. Never store card or bank login details here.</p>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

function CampaignForm({ value, advertisers, onClose, onSaved }: { value: Omit<Campaign, 'id'> & { id?: string }; advertisers: Advertiser[]; onClose: () => void; onSaved: () => void }) {
  const { f, set, busy, error, submit } = useForm(value, saveCampaign, onSaved, 'Campaign saved.');
  const choice = <K extends 'kind' | 'placement' | 'status' | 'pricing' | 'paymentStatus'>(k: K, label: string, options: Record<string, string>) => (
    <label className={ui.field}>
      <span className={ui.label}>{label}</span>
      <select className={ui.select} value={f[k]} onChange={(e) => set(k, e.target.value as Campaign[K])}>
        {Object.entries(options).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <Modal title={value.id ? 'Edit campaign' : 'New campaign'} onClose={onClose} wide footer={<Footer onClose={onClose} onSave={submit} busy={busy} />}>
      <div className={ui.formGrid}>
        <label className={ui.field}>
          <span className={ui.label}>Campaign name</span>
          <input className={ui.input} value={f.name} maxLength={120} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Advertiser</span>
          <select className={ui.select} value={f.advertiserId} onChange={(e) => set('advertiserId', e.target.value)}>
            {advertisers.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        {choice('kind', 'Type', CAMPAIGN_KINDS)}
        {choice('placement', 'Where', PLACEMENTS)}
        <label className={ui.field}>
          <span className={ui.label}>Starts</span>
          <input className={ui.input} type="date" value={f.startsOn ?? ''} onChange={(e) => set('startsOn', e.target.value || null)} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Ends</span>
          <input className={ui.input} type="date" value={f.endsOn ?? ''} onChange={(e) => set('endsOn', e.target.value || null)} />
        </label>
        {choice('pricing', 'Pricing', PRICING)}
        <label className={ui.field}>
          <span className={ui.label}>Rate (₹)</span>
          <input className={ui.input} type="number" min={0} step="0.01" value={f.rate} onChange={(e) => set('rate', Number(e.target.value))} />
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Agreed total (₹)</span>
          <input className={ui.input} type="number" min={0} step="0.01" value={f.budget} onChange={(e) => set('budget', Number(e.target.value))} />
        </label>
        {choice('paymentStatus', 'Payment', PAYMENT_STATUS)}
        <label className={ui.field}>
          <span className={ui.label}>Invoice number</span>
          <input className={ui.input} value={f.invoiceRef} maxLength={60} onChange={(e) => set('invoiceRef', e.target.value)} />
        </label>
        {choice('status', 'Status', STATUS)}
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Notes</span>
          <textarea className={ui.textarea} rows={3} value={f.notes} maxLength={2000} onChange={(e) => set('notes', e.target.value)} />
        </label>
      </div>
      <p className={ui.hint}>Link the campaign’s advertisement to it when you create the ad (Advertisements tab or Advertisement &amp; Promotion).</p>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
