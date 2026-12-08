import { describe, expect, it } from 'vitest';
import { LotusError, toLotusError } from '@/lib/lotus/errors';

describe('toLotusError', () => {
  it('maps database codes to kinds', () => {
    expect(toLotusError({ code: 'PT429', message: 'You are doing that too often (posts per hour). Please wait a little and try again.' }).kind).toBe('rate_limited');
    expect(toLotusError({ code: '42501', message: 'new row violates row-level security policy for table "posts"' }).kind).toBe('forbidden');
    expect(toLotusError({ code: '23505', message: 'duplicate key value violates unique constraint "x"' }).kind).toBe('conflict');
    expect(toLotusError({ code: '23514', message: 'Comments are 1 to 2,000 characters.' }).kind).toBe('validation');
    expect(toLotusError({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }).kind).toBe('not_found');
    expect(toLotusError({ code: 'PGRST301', message: 'JWT expired' }).kind).toBe('unauthenticated');
    expect(toLotusError(new TypeError('Failed to fetch')).kind).toBe('network');
  });

  it('says which feature is not set up when a migration is missing', () => {
    const e = toLotusError({ code: 'PGRST205', message: "Could not find the table 'public.story_views' in the schema cache" }, 'Story views');
    expect(e.kind).toBe('not_configured');
    expect(e.message).toBe('Story views is not set up yet. Please run the LOTUS database migrations in Supabase.');
  });

  it('shows LOTUS messages but never raw SQL', () => {
    expect(toLotusError({ code: '23514', message: 'Website must start with http:// or https://.' }).message).toBe('Website must start with http:// or https://.');
    const raw = toLotusError({ code: '42501', message: 'new row violates row-level security policy for table "messages"' });
    expect(raw.message).toBe('You do not have permission to do that.');
    expect(raw.message).not.toMatch(/messages|policy/);
    const internal = toLotusError({ code: 'XX000', message: 'relation "public.x" has no column y' });
    expect(internal.kind).toBe('server');
    expect(internal.message).toBe('Something went wrong on our side. Please try again.');
  });

  it('passes LotusErrors through', () => {
    const e = new LotusError('validation', 'x');
    expect(toLotusError(e)).toBe(e);
  });
});
