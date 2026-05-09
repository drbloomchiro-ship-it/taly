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
  const providedToken = String(accessToken || "").trim();
  const providedUserId = String(userId || "").trim();
  const providedEmail = String(userEmail || "").trim().toLowerCase();
  const freshSession =
    providedToken && providedUserId
      ? null
      : await getFreshBillingSession();
  const token = String(providedToken || freshSession?.access_token || "").trim();
  const resolvedUserId = String(providedUserId || freshSession?.user?.id || "").trim();
  const resolvedEmail = String(providedEmail || freshSession?.user?.email || "").trim().toLowerCase();

  return {
    session: freshSession,
    accessToken: token,
    userId: resolvedUserId,
    userEmail: resolvedEmail,
    authorizationHeaders: token ? { Authorization: `Bearer ${token}` } : {},
  };
}
