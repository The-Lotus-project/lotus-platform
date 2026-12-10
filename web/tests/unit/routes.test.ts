import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { handleAccountDeletion } from '@/lib/server/accountDeletion';
import { handleCleanup } from '@/lib/server/cleanup';

const UID = '3f1c7a52-8d1e-4c34-9b0a-0d7c2f9b1e11';
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://lotus.example/api/account/delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'lotus.example', ...headers },
    body: JSON.stringify(body),
  });

function fakeAdmin() {
  const removed: string[] = [];
  const deleteUser = vi.fn(async () => ({ error: null }));
  const storage = {
    from: (bucket: string) => ({
      list: vi.fn(async () => ({ data: removed.some((r) => r.startsWith(bucket)) ? [] : [{ name: 'a.jpg' }], error: null })),
      remove: vi.fn(async (paths: string[]) => {
        removed.push(...paths.map((p) => `${bucket}:${p}`));
        return { error: null };
      }),
    }),
  };
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    if (fn === 'purge_expired_stories') return { data: [{ bucket: 'stories', path: `${UID}/old.jpg` }], error: null };
    if (fn === 'list_orphaned_media')
      return {
        data:
          args.p_bucket === 'post-images'
            ? [{ path: `${UID}/orphan.jpg` }]
            : args.p_bucket === 'reels'
              ? [{ path: `${UID}/post-video.mp4` }, { path: `${UID}/unused.mp4` }]
              : [],
        error: null,
      };
    return { data: null, error: { code: '42883' } };
  });
  const upserts: Record<string, unknown>[] = [];
  const from = vi.fn(() => ({
    upsert: vi.fn(async (row: Record<string, unknown>) => {
      upserts.push(row);
      return { error: null };
    }),
    // posts.video_url: a post video that list_orphaned_media() does not know about.
    select: () => ({
      neq: () => ({
        limit: async () => ({ data: [{ video_url: `https://x.supabase.co/storage/v1/object/public/reels/${UID}/post-video.mp4` }], error: null }),
      }),
    }),
  }));
  return { client: { auth: { admin: { deleteUser } }, storage, rpc, from } as unknown as SupabaseClient, removed, deleteUser, rpc, upserts };
}

describe('POST /api/account/delete', () => {
  it('requires the typed confirmation', async () => {
    const r = await handleAccountDeletion(post({ confirm: 'yes' }), { currentUserId: async () => UID, admin: fakeAdmin().client });
    expect(r.status).toBe(400);
  });
  it('requires a session and never trusts an id from the body', async () => {
    const admin = fakeAdmin();
    const r = await handleAccountDeletion(post({ confirm: 'DELETE', userId: UID }), { currentUserId: async () => null, admin: admin.client });
    expect(r.status).toBe(401);
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });
  it('refuses cross-site requests', async () => {
    const r = await handleAccountDeletion(post({ confirm: 'DELETE' }, { origin: 'https://evil.example' }), { currentUserId: async () => UID, admin: fakeAdmin().client });
    expect(r.status).toBe(403);
  });
  it('says when the service role is not configured', async () => {
    const r = await handleAccountDeletion(post({ confirm: 'DELETE' }), { currentUserId: async () => UID, admin: null });
    expect(r.status).toBe(501);
    expect(((await r.json()) as { error: { kind: string } }).error.kind).toBe('not_configured');
  });
  it('removes the member’s files and deletes only the signed-in member', async () => {
    const admin = fakeAdmin();
    const r = await handleAccountDeletion(post({ confirm: 'DELETE' }, { origin: 'https://lotus.example' }), { currentUserId: async () => UID, admin: admin.client });
    expect(r.status).toBe(200);
    expect(admin.deleteUser).toHaveBeenCalledWith(UID);
    expect(admin.removed).toContain(`avatars:${UID}/a.jpg`);
  });
});

describe('/api/cron/cleanup', () => {
  const SECRET = 'a-very-long-cron-secret-123';
  const req = (auth?: string) => new Request('https://lotus.example/api/cron/cleanup', { headers: auth ? { authorization: auth } : {} });

  it('is off without a CRON_SECRET and refuses a wrong secret', async () => {
    expect((await handleCleanup(req(`Bearer ${SECRET}`), { admin: fakeAdmin().client, cronSecret: undefined })).status).toBe(501);
    expect((await handleCleanup(req('Bearer wrong'), { admin: fakeAdmin().client, cronSecret: SECRET })).status).toBe(401);
    expect((await handleCleanup(req(), { admin: fakeAdmin().client, cronSecret: SECRET })).status).toBe(401);
  });
  it('purges expired stories and orphaned files through the Storage API', async () => {
    const admin = fakeAdmin();
    const r = await handleCleanup(req(`Bearer ${SECRET}`), { admin: admin.client, cronSecret: SECRET });
    expect(r.status).toBe(200);
    expect(admin.removed).toEqual(expect.arrayContaining([`stories:${UID}/old.jpg`, `post-images:${UID}/orphan.jpg`, `reels:${UID}/unused.mp4`]));
    // A video used by a post is never deleted, even when the database list misses it.
    expect(admin.removed).not.toContain(`reels:${UID}/post-video.mp4`);
    const body = (await r.json()) as { report: Record<string, number> };
    expect(body.report.storiesDeleted).toBe(1);
    // The run is remembered for Admin Panel > System & Infrastructure.
    expect(admin.upserts[0].key).toBe('cron_cleanup_last_run');
    expect(JSON.parse(String(admin.upserts[0].value)).report.storiesDeleted).toBe(1);
  });
});
