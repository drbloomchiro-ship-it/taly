const PUBLIC_PROFILES_TIMEOUT_MS = 4500;
const PUBLIC_PROFILES_MAX_LOOKUPS = 100;

function normalizeLookupValue(value = "") {
  return String(value || "").trim();
}

export function normalizePublicProfileHandle(value = "") {
  return normalizeLookupValue(value).replace(/^@/, "").toLowerCase();
}

function uniqueLimited(values = [], normalizer = normalizeLookupValue) {
  return [
    ...new Set(
      values
        .map(normalizer)
        .filter(Boolean),
    ),
  ].slice(0, PUBLIC_PROFILES_MAX_LOOKUPS);
}

export function normalizePublicProfile(profile = {}) {
  const id = normalizeLookupValue(profile?.id || profile?.user_id || profile?.userId);
  const username = normalizePublicProfileHandle(profile?.username || profile?.handle);
  const displayName = normalizeLookupValue(
    profile?.display_name || profile?.displayName || profile?.name || username || "TALY Creator",
  );
  const avatarUrl = normalizeLookupValue(profile?.avatar_url || profile?.avatarUrl || profile?.avatar);

  if (!id && !username) {
    return null;
  }

  return {
    id,
    username,
    display_name: displayName,
    displayName,
    avatar_url: avatarUrl,
    avatarUrl,
  };
}

export async function loadPublicProfiles({ ids = [], handles = [] } = {}) {
  if (typeof fetch !== "function") {
    return [];
  }

  const profileIds = uniqueLimited(ids);
  const profileHandles = uniqueLimited(handles, normalizePublicProfileHandle);

  if (profileIds.length === 0 && profileHandles.length === 0) {
    return [];
  }

  const params = new URLSearchParams();
  if (profileIds.length > 0) {
    params.set("ids", profileIds.join(","));
  }
  if (profileHandles.length > 0) {
    params.set("handles", profileHandles.join(","));
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error("Public profile lookup timed out."));
  }, PUBLIC_PROFILES_TIMEOUT_MS);

  try {
    const response = await fetch(`/api/economy/public-profiles?${params.toString()}`, {
      cache: "no-store",
      credentials: "omit",
      headers: {
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return [];
    }

    const payload = await response.json();
    return Array.isArray(payload?.profiles)
      ? payload.profiles.map((profile) => normalizePublicProfile(profile)).filter(Boolean)
      : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

export function publicProfilesById(profiles = []) {
  return new Map(
    profiles
      .map((profile) => normalizePublicProfile(profile))
      .filter((profile) => profile?.id)
      .map((profile) => [profile.id, profile]),
  );
}

export function publicProfilesByHandle(profiles = []) {
  return new Map(
    profiles
      .map((profile) => normalizePublicProfile(profile))
      .filter((profile) => profile?.username)
      .map((profile) => [profile.username, profile]),
  );
}
