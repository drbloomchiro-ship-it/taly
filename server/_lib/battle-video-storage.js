export const BATTLE_VIDEOS_BUCKET = "battle-videos";
export const BATTLE_VIDEO_MAX_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024;
export const BATTLE_VIDEO_GLOBAL_LIMIT_FALLBACK_BYTES = 50 * 1024 * 1024;
export const BATTLE_VIDEO_ALLOWED_MIME_TYPES = Object.freeze([
  "video/mp4",
  "video/quicktime",
  "video/x-quicktime",
  "video/mov",
  "video/webm",
  "video/x-m4v",
  "video/mpeg",
  "video/mpg",
  "video/hevc",
  "video/h265",
  "video/3gpp",
  "video/3gpp2",
  "application/quicktime",
]);

const SUPABASE_MANAGEMENT_API_BASE_URL = "https://api.supabase.com/v1";
const BATTLE_VIDEO_BUCKET_OPTIONS = Object.freeze({
  public: true,
  fileSizeLimit: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
  allowedMimeTypes: BATTLE_VIDEO_ALLOWED_MIME_TYPES,
});

let battleVideosBucketReadyPromise = null;
let supabaseGlobalStorageLimitReadyPromise = null;
let battleVideosStoragePoliciesReadyPromise = null;

function parsePositiveByteLimit(value, fallback) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

function getGlobalLimitFallbackBytes() {
  return parsePositiveByteLimit(
    process.env.SUPABASE_STORAGE_GLOBAL_LIMIT_BYTES,
    BATTLE_VIDEO_GLOBAL_LIMIT_FALLBACK_BYTES,
  );
}

function getSupabaseManagementAccessToken() {
  return (
    process.env.SUPABASE_MANAGEMENT_ACCESS_TOKEN ||
    process.env.SUPABASE_ACCESS_TOKEN ||
    process.env.SUPABASE_PAT ||
    ""
  ).trim();
}

function getSupabaseProjectRef() {
  const configuredRef = String(process.env.SUPABASE_PROJECT_REF || "").trim();
  if (configuredRef) {
    return configuredRef;
  }

  const configuredUrl = String(
    process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      "",
  ).trim();

  try {
    const hostname = new URL(configuredUrl).hostname;
    return hostname.split(".")[0] || "";
  } catch {
    return "";
  }
}

async function fetchSupabaseManagementStorageConfig(projectRef, accessToken, init = {}) {
  return fetch(`${SUPABASE_MANAGEMENT_API_BASE_URL}/projects/${projectRef}/config/storage`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
}

async function runSupabaseManagementSql(projectRef, accessToken, query) {
  return fetch(`${SUPABASE_MANAGEMENT_API_BASE_URL}/projects/${projectRef}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
    }),
  });
}

async function ensureSupabaseGlobalStorageLimit() {
  const accessToken = getSupabaseManagementAccessToken();
  const projectRef = getSupabaseProjectRef();

  if (!accessToken || !projectRef || typeof fetch !== "function") {
    return {
      ok: false,
      action: "management-token-missing",
    };
  }

  const configResponse = await fetchSupabaseManagementStorageConfig(projectRef, accessToken);
  if (configResponse.ok) {
    const config = await configResponse.json().catch(() => ({}));
    const currentLimit = Number(config?.fileSizeLimit || 0);
    if (Number.isFinite(currentLimit) && currentLimit >= BATTLE_VIDEO_MAX_UPLOAD_BYTES) {
      return {
        ok: true,
        action: "global-limit-already-ready",
        maxUploadBytes: currentLimit,
      };
    }
  }

  const updateResponse = await fetchSupabaseManagementStorageConfig(projectRef, accessToken, {
    method: "PATCH",
    body: JSON.stringify({
      fileSizeLimit: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
    }),
  });

  if (!updateResponse.ok) {
    const responseText = await updateResponse.text().catch(() => "");
    return {
      ok: false,
      action: "global-limit-update-failed",
      status: updateResponse.status,
      error: responseText.slice(0, 400),
    };
  }

  return {
    ok: true,
    action: "global-limit-updated",
    maxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
  };
}

async function ensureSupabaseGlobalStorageLimitOnce() {
  if (!supabaseGlobalStorageLimitReadyPromise) {
    supabaseGlobalStorageLimitReadyPromise = ensureSupabaseGlobalStorageLimit().catch((error) => ({
      ok: false,
      action: "global-limit-update-error",
      error: getStorageErrorMessage(error),
    }));
  }

  return supabaseGlobalStorageLimitReadyPromise;
}

function getStorageErrorMessage(error) {
  return String(error?.message || error?.error || error?.statusCode || error || "").trim();
}

function isMissingBucketError(error) {
  const message = getStorageErrorMessage(error).toLowerCase();
  const status = Number(error?.status || error?.statusCode || 0);

  return status === 404 || message.includes("not found") || message.includes("does not exist");
}

function isStorageGlobalLimitError(error) {
  const message = getStorageErrorMessage(error).toLowerCase();
  const status = Number(error?.status || error?.statusCode || 0);

  return status === 413 || message.includes("maximum allowed size") || message.includes("global");
}

async function reconcileBattleVideosBucketAtCurrentGlobalLimit(supabaseAdmin, originalError) {
  const { data: bucket, error: getBucketError } = await supabaseAdmin.storage.getBucket(BATTLE_VIDEOS_BUCKET);

  if (getBucketError && !isMissingBucketError(getBucketError)) {
    throw originalError;
  }

  const currentLimit = Number(bucket?.file_size_limit || bucket?.fileSizeLimit || 0);
  const configuredFallbackLimit = getGlobalLimitFallbackBytes();
  const fallbackLimit =
    Number.isFinite(currentLimit) && currentLimit > 0
      ? Math.min(currentLimit, configuredFallbackLimit)
      : configuredFallbackLimit;
  const { error: fallbackUpdateError } = await supabaseAdmin.storage.updateBucket(BATTLE_VIDEOS_BUCKET, {
    public: true,
    allowedMimeTypes: BATTLE_VIDEO_ALLOWED_MIME_TYPES,
  });

  return {
    ok: false,
    action: fallbackUpdateError ? "global-limit-blocked" : "global-limit-blocked-mime-updated",
    maxUploadBytes: fallbackLimit,
    targetMaxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
    bucketReportedMaxUploadBytes: Number.isFinite(currentLimit) && currentLimit > 0 ? currentLimit : 0,
    error: getStorageErrorMessage(originalError),
    fallbackError: fallbackUpdateError ? getStorageErrorMessage(fallbackUpdateError) : "",
  };
}

async function createOrUpdateBattleVideosBucket(supabaseAdmin) {
  const globalLimitRepair = await ensureSupabaseGlobalStorageLimitOnce();
  const { error: updateError } = await supabaseAdmin.storage.updateBucket(
    BATTLE_VIDEOS_BUCKET,
    BATTLE_VIDEO_BUCKET_OPTIONS,
  );

  if (!updateError) {
    return {
      ok: true,
      action: "updated",
      maxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
      targetMaxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
      globalLimitRepairAction: globalLimitRepair.action,
    };
  }

  if (isStorageGlobalLimitError(updateError)) {
    return {
      ...(await reconcileBattleVideosBucketAtCurrentGlobalLimit(supabaseAdmin, updateError)),
      globalLimitRepairAction: globalLimitRepair.action,
    };
  }

  if (!isMissingBucketError(updateError)) {
    throw updateError;
  }

  const { error: createError } = await supabaseAdmin.storage.createBucket(
    BATTLE_VIDEOS_BUCKET,
    BATTLE_VIDEO_BUCKET_OPTIONS,
  );

  if (!createError) {
    return {
      ok: true,
      action: "created",
      maxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
      targetMaxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
      globalLimitRepairAction: globalLimitRepair.action,
    };
  }

  if (isStorageGlobalLimitError(createError)) {
    return {
      ...(await reconcileBattleVideosBucketAtCurrentGlobalLimit(supabaseAdmin, createError)),
      globalLimitRepairAction: globalLimitRepair.action,
    };
  }

  if (!/already exists|duplicate/i.test(getStorageErrorMessage(createError))) {
    throw createError;
  }

  const { error: retryUpdateError } = await supabaseAdmin.storage.updateBucket(
    BATTLE_VIDEOS_BUCKET,
    BATTLE_VIDEO_BUCKET_OPTIONS,
  );

  if (retryUpdateError) {
    throw retryUpdateError;
  }

  return {
    ok: true,
    action: "updated-after-create-race",
    maxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
    targetMaxUploadBytes: BATTLE_VIDEO_MAX_UPLOAD_BYTES,
    globalLimitRepairAction: globalLimitRepair.action,
  };
}

export async function ensureBattleVideosBucketReady(supabaseAdmin) {
  if (!supabaseAdmin?.storage) {
    throw new Error("Supabase storage admin is not configured.");
  }

  if (!battleVideosBucketReadyPromise) {
    battleVideosBucketReadyPromise = createOrUpdateBattleVideosBucket(supabaseAdmin).catch((error) => {
      battleVideosBucketReadyPromise = null;
      throw error;
    });
  }

  return battleVideosBucketReadyPromise;
}

function buildBattleVideosStoragePoliciesSql() {
  return `
do $$
begin
  drop policy if exists "TALY battle videos are publicly readable" on storage.objects;
  drop policy if exists "Battle videos are publicly viewable" on storage.objects;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'TALY users upload their own battle videos'
  ) then
    create policy "TALY users upload their own battle videos"
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = '${BATTLE_VIDEOS_BUCKET}'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'TALY users update their own battle videos'
  ) then
    create policy "TALY users update their own battle videos"
      on storage.objects
      for update
      to authenticated
      using (
        bucket_id = '${BATTLE_VIDEOS_BUCKET}'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = '${BATTLE_VIDEOS_BUCKET}'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'TALY users delete their own battle videos'
  ) then
    create policy "TALY users delete their own battle videos"
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = '${BATTLE_VIDEOS_BUCKET}'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
end
$$;
`;
}

async function ensureBattleVideosStoragePolicies() {
  const accessToken = getSupabaseManagementAccessToken();
  const projectRef = getSupabaseProjectRef();

  if (!accessToken || !projectRef || typeof fetch !== "function") {
    return {
      ok: false,
      action: "management-token-missing",
    };
  }

  const response = await runSupabaseManagementSql(
    projectRef,
    accessToken,
    buildBattleVideosStoragePoliciesSql(),
  );

  if (!response.ok) {
    const responseText = await response.text().catch(() => "");
    return {
      ok: false,
      action: "storage-policy-repair-failed",
      status: response.status,
      error: responseText.slice(0, 400),
    };
  }

  return {
    ok: true,
    action: "storage-policies-ready",
  };
}

export async function ensureBattleVideosStoragePoliciesReady() {
  if (!battleVideosStoragePoliciesReadyPromise) {
    battleVideosStoragePoliciesReadyPromise = ensureBattleVideosStoragePolicies().catch((error) => ({
      ok: false,
      action: "storage-policy-repair-error",
      error: getStorageErrorMessage(error),
    }));
  }

  return battleVideosStoragePoliciesReadyPromise;
}

export function resetBattleVideosBucketReadyCacheForTests() {
  battleVideosBucketReadyPromise = null;
  supabaseGlobalStorageLimitReadyPromise = null;
  battleVideosStoragePoliciesReadyPromise = null;
}
