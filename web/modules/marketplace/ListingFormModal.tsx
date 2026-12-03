'use client';

import { useRef, useState } from 'react';
import {
  LISTING_CONDITIONS,
  LISTING_CURRENCIES,
  type Listing,
  type ListingCondition,
  type ListingCurrency,
  type ListingStatus,
  type MarketCategory,
} from '@/lib/lotus';
import { CloseIcon, ImageIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import { Notice } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import styles from './marketplace.module.css';

const MAX_IMAGES = 6;
const MAX_MB = 8;

/** Create or edit a marketplace listing. Only the seller can save changes (RLS). */
export default function ListingFormModal({
  listing,
  categories,
  onClose,
  onSaved,
}: {
  listing?: Listing;
  categories: MarketCategory[];
  onClose: () => void;
  onSaved: (l: Listing) => void;
}) {
  const { api, notify } = useSession();
  const [title, setTitle] = useState(listing?.title ?? '');
  const [description, setDescription] = useState(listing?.description ?? '');
  const [categoryId, setCategoryId] = useState<string>(listing?.categoryId ?? categories[0]?.id ?? '');
  const [priceText, setPriceText] = useState(listing ? String(listing.price) : '');
  const [currency, setCurrency] = useState<ListingCurrency>(listing?.currency ?? 'INR');
  const [condition, setCondition] = useState<ListingCondition>(listing?.condition ?? 'New');
  const [location, setLocation] = useState(listing?.location ?? '');
  const [status, setStatus] = useState<ListingStatus>(listing?.status ?? 'active');
  const [images, setImages] = useState<string[]>(listing?.imageUrls ?? []);
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const amount = Number(priceText.replace(/,/g, ''));
  const errors = {
    title: title.trim().length < 3 ? 'Title must be at least 3 characters.' : null,
    price: priceText.trim() === '' || !Number.isFinite(amount) || amount < 0 ? 'Enter a price of 0 or more.' : null,
    images: images.length === 0 ? 'Add at least one photo so buyers can see the item.' : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const addImages = async (files: FileList | null) => {
    if (!files) return;
    const picked = Array.from(files).slice(0, MAX_IMAGES - images.length);
    for (const f of picked) {
      if (!f.type.startsWith('image/')) {
        notify(`${f.name} is not an image.`, 'error');
        continue;
      }
      if (f.size > MAX_MB * 1024 * 1024) {
        notify(`${f.name} is larger than ${MAX_MB} MB.`, 'error');
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const url = await api.uploadImage('market-images', f);
        setImages((cur) => [...cur, url].slice(0, MAX_IMAGES));
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Upload failed.', 'error');
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (input.current) input.current.value = '';
  };

  const save = async () => {
    setTouched(true);
    if (hasErrors) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await api.saveListing({
        id: listing?.id,
        title,
        description,
        categoryId: categoryId || null,
        price: Math.round(amount * 100) / 100,
        currency,
        condition,
        location,
        imageUrls: images,
        status,
      });
      notify(listing ? 'Listing updated.' : 'Your item is now listed.');
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the listing.');
    } finally {
      setSaving(false);
    }
  };

  const err = (k: keyof typeof errors) => touched && errors[k] && <span className={ui.error}>{errors[k]}</span>;

  return (
    <Modal
      wide
      title={listing ? 'Edit listing' : 'Sell an item'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={ui.btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={ui.btn} onClick={save} disabled={saving || uploading > 0}>
            {saving ? 'Saving…' : listing ? 'Save changes' : 'Publish listing'}
          </button>
        </>
      }
    >
      <div className={ui.formGrid}>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Title</span>
          <input className={`${ui.input} ${touched && errors.title ? ui.invalid : ''}`} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Tulsi japa mala, 108 beads" />
          {err('title')}
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Category</span>
          <select className={ui.select} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className={ui.field}>
          <span className={ui.label}>Condition</span>
          <select className={ui.select} value={condition} onChange={(e) => setCondition(e.target.value as ListingCondition)}>
            {LISTING_CONDITIONS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <div className={ui.field}>
          <span className={ui.label} id="price-label">
            Price
          </span>
          <div className={styles.priceRow}>
            <select className={ui.select} value={currency} onChange={(e) => setCurrency(e.target.value as ListingCurrency)} aria-label="Currency">
              {LISTING_CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <input
              className={`${ui.input} ${touched && errors.price ? ui.invalid : ''}`}
              inputMode="decimal"
              value={priceText}
              onChange={(e) => setPriceText(e.target.value)}
              aria-labelledby="price-label"
              placeholder="0"
            />
          </div>
          {err('price')}
        </div>
        <label className={ui.field}>
          <span className={ui.label}>Location</span>
          <input className={ui.input} value={location} maxLength={120} onChange={(e) => setLocation(e.target.value)} placeholder="City, State" />
        </label>
        <label className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Description</span>
          <textarea className={ui.textarea} value={description} maxLength={3000} onChange={(e) => setDescription(e.target.value)} placeholder="Size, material, how to collect or ship…" />
          <span className={ui.hint}>{description.length}/3000</span>
        </label>
        {listing && (
          <label className={ui.field}>
            <span className={ui.label}>Status</span>
            <select className={ui.select} value={status} onChange={(e) => setStatus(e.target.value as ListingStatus)}>
              <option value="active">Available</option>
              <option value="sold">Sold</option>
              <option value="hidden">Hidden (only you can see it)</option>
            </select>
          </label>
        )}
        <div className={`${ui.field} ${ui.full}`}>
          <span className={ui.label}>Photos</span>
          <div className={styles.thumbs}>
            {images.map((url) => (
              <span key={url} className={styles.thumb}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" />
                <button type="button" onClick={() => setImages((cur) => cur.filter((u) => u !== url))} aria-label="Remove photo">
                  <CloseIcon />
                </button>
              </span>
            ))}
            {images.length < MAX_IMAGES && (
              <button type="button" className={styles.addThumb} onClick={() => input.current?.click()} disabled={uploading > 0}>
                <ImageIcon />
                <small>{uploading ? 'Uploading…' : 'Add photos'}</small>
              </button>
            )}
          </div>
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => addImages(e.target.files)} />
          {err('images') || <span className={ui.hint}>Up to {MAX_IMAGES} photos, {MAX_MB} MB each.</span>}
        </div>
        {error && (
          <div className={ui.full}>
            <Notice tone="error">{error}</Notice>
          </div>
        )}
        <div className={ui.full}>
          <Notice>Payments are arranged directly between buyer and seller. LOTUS never asks for card or bank details in the app.</Notice>
        </div>
      </div>
    </Modal>
  );
}
