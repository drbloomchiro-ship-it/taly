import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL || "";
const supabaseAnonKey =
  import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const SUPABASE_CLIENT_CACHE_KEY = "__talySupabaseClientPkceNoUrlSessionV2";

type CachedSupabaseClient = ReturnType<typeof createClient> | null;

function readCachedSupabaseClient(): CachedSupabaseClient | undefined {
  if (typeof globalThis === "undefined") {
    return undefined;
  }

  return (globalThis as typeof globalThis & Record<string, CachedSupabaseClient | undefined>)[SUPABASE_CLIENT_CACHE_KEY];
}

function writeCachedSupabaseClient(value: CachedSupabaseClient) {
  if (typeof globalThis === "undefined") {
    return;
  }

  (globalThis as typeof globalThis & Record<string, CachedSupabaseClient | undefined>)[SUPABASE_CLIENT_CACHE_KEY] = value;
}

const cachedSupabaseClient = readCachedSupabaseClient();

export const supabase =
  cachedSupabaseClient !== undefined
    ? cachedSupabaseClient
    : supabaseUrl && supabaseAnonKey
      ? createClient(supabaseUrl, supabaseAnonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
            flowType: "pkce",
          },
        })
      : null;

if (cachedSupabaseClient === undefined) {
  writeCachedSupabaseClient(supabase as CachedSupabaseClient);
}
