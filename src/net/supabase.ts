/**
 * One lazily created Supabase client for the whole app (auth + realtime + future RPCs).
 * supabase-js is loaded only when something needs it, so guests who never sign in or go
 * online do not download it.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from '@/config';

let client: Promise<SupabaseClient> | null = null;

export function supabase(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        // tokens come back in the #hash (Google, email links and the Steam edge function all use it)
        flowType: 'implicit',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
        storageKey: 'jr3.auth',
      },
      realtime: { params: { eventsPerSecond: 40 } },
    }),
  );
  return client;
}
