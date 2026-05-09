import { supabase } from './supabaseClient';

function isMissingSupabaseResource(error: unknown) {
  const message = String(
    (error as { message?: string; details?: string; hint?: string })?.message ||
      (error as { message?: string; details?: string; hint?: string })?.details ||
      (error as { message?: string; details?: string; hint?: string })?.hint ||
      '',
  ).toLowerCase();

  return (
    message.includes('relation') ||
    message.includes('does not exist') ||
    message.includes('schema cache') ||
    message.includes('column') ||
    message.includes('not found')
  );
}

function normalizeUsername(value: unknown) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9._]/g, '');
}

type SessionLike = {
  user?: {
    id?: string;
    email?: string | null;
    user_metadata?: Record<string, unknown>;
  };
};

type ProfileOverrides = {
  displayName?: string;
  username?: string;
  avatarUrl?: string;
};

function hasProfileOverride(overrides: ProfileOverrides, key: keyof ProfileOverrides) {
  return Object.prototype.hasOwnProperty.call(overrides, key);
}

export const createUserProfile = async (
  session: SessionLike,
  overrides: ProfileOverrides = {},
) => {
  if (!supabase) {
    return {
      data: null,
      error: new Error('Supabase is not configured.'),
    };
  }

  const user = session?.user;

  if (!user?.id) {
    return {
      data: null,
      error: new Error('No authenticated TALY user was found.'),
    };
  }

  const metadata = user.user_metadata || {};
  const hasDisplayNameOverride = hasProfileOverride(overrides, 'displayName');
  const hasUsernameOverride = hasProfileOverride(overrides, 'username');
  const hasAvatarUrlOverride = hasProfileOverride(overrides, 'avatarUrl');
  const hasCompleteProfileOverride = hasDisplayNameOverride && hasUsernameOverride && hasAvatarUrlOverride;
  let existingProfile: {
    email?: string | null;
    username?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
  } | null = null;

  if (!hasCompleteProfileOverride) {
    const { data, error } = await supabase
      .from('users')
      .select('id, email, username, display_name, avatar_url')
      .eq('id', user.id)
      .maybeSingle();

    if (error && isMissingSupabaseResource(error)) {
      return { data: null, error: null };
    }

    existingProfile = data || null;
  }

  const displayName =
    String(
      (hasDisplayNameOverride ? overrides.displayName : existingProfile?.display_name) ||
        metadata.name ||
        metadata.display_name ||
        metadata.full_name ||
        'TALY User',
    ).trim() || 'TALY User';
  const username = normalizeUsername(
    (hasUsernameOverride ? overrides.username : existingProfile?.username) ||
      metadata.username ||
      metadata.user_name ||
      metadata.preferred_username ||
      metadata.nickname ||
      metadata.nick_name,
  );
  const avatarUrl = String(
    (hasAvatarUrlOverride ? overrides.avatarUrl : existingProfile?.avatar_url) ||
      metadata.avatar_url ||
      metadata.picture ||
      '',
  ).trim();
  const nextProfile = {
    id: user.id,
    email: user.email || existingProfile?.email || null,
    display_name: displayName,
    username: username || null,
    avatar_url: avatarUrl || null,
  };

  const { data, error } = await supabase
    .from('users')
    .upsert(nextProfile, {
      onConflict: 'id',
    })
    .select('*')
    .single();

  if (error && isMissingSupabaseResource(error)) {
    return { data: null, error: null };
  }

  if (!error) {
    void supabase.auth
      .updateUser({
        data: {
          display_name: displayName,
          name: displayName,
          username: username || null,
          user_name: username || null,
          preferred_username: username || null,
          avatar_url: avatarUrl || null,
        },
      })
      .catch(() => null);
  }

  return { data, error };
};
