import { getSupabaseClient } from "./supabaseClient.js";

export async function getFreshBillingSession() {
  const supabase = getSupabaseClient();
  if (!supabase?.auth) {
    return null;
  }

  const currentSession = (await supabase.auth.getSession().catch(() => null))?.data?.session || null;

  return currentSession?.access_token ? currentSession : null;
}

export async function resolveBillingAuthSession({ accessToken = "", userId = "", userEmail = "" } = {}) {
  const freshSession = await getFreshBillingSession();
  const token = String(freshSession?.access_token || accessToken || "").trim();
  const resolvedUserId = String(freshSession?.user?.id || userId || "").trim();
  const resolvedEmail = String(freshSession?.user?.email || userEmail || "").trim().toLowerCase();

  return {
    session: freshSession,
    accessToken: token,
    userId: resolvedUserId,
    userEmail: resolvedEmail,
    authorizationHeaders: token ? { Authorization: `Bearer ${token}` } : {},
  };
}
