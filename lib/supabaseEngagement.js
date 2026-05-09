import { supabase } from "./supabaseClient";
import { loadPublicProfiles } from "./publicProfilesClient";

function createClientUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const randomValue = Math.floor(Math.random() * 16);
    const resolvedValue = character === "x" ? randomValue : (randomValue & 0x3) | 0x8;
    return resolvedValue.toString(16);
  });
}

function normalizeHandleValue(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^@/, "");
}

function uniqueValues(values = []) {
  return [...new Set(values.filter(Boolean))];
}

function isUuidValue(value = "") {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || "").trim(),
  );
}

async function safeRows(queryPromise) {
  const { data, error } = await queryPromise;

  if (error) {
    return [];
  }

  return Array.isArray(data) ? data : [];
}

async function safeSingle(queryPromise) {
  const { data, error } = await queryPromise;

  if (error) {
    return null;
  }

  return data || null;
}

function mapNotificationRow(notification) {
  if (!notification) {
    return null;
  }

  return {
    id: String(notification.id || ""),
    title: String(notification.title || "").trim() || "TALY update",
    detail: String(notification.detail || "").trim() || "Activity updated in TALY.",
    status: notification.read ? "Read" : "Unread",
    createdAt: notification.created_at || new Date().toISOString(),
    readAt: notification.read ? notification.read_at || notification.updated_at || notification.created_at || "" : "",
    tone: String(notification.tone || "default"),
    href: String(notification.href || "").trim() || "/notifications",
  };
}

function mapInboxThreadRow(thread) {
  if (!thread) {
    return null;
  }

  return {
    id: String(thread.id || ""),
    title: String(thread.title || "").trim() || "TALY thread",
    detail: String(thread.last_message || "").trim() || "New TALY activity",
    href: String(thread.href || "/inbox"),
    createdAt: thread.created_at || thread.updated_at || new Date().toISOString(),
    updatedAt: thread.updated_at || thread.created_at || new Date().toISOString(),
    unreadCount: Math.max(0, Number(thread.unread_count) || 0),
    readAt: Number(thread.unread_count) > 0 ? "" : thread.updated_at || thread.created_at || "",
  };
}

async function appendNotification({
  userId,
  type,
  referenceId,
  title,
  detail,
  href = "",
  tone = "default",
  actorUserId = null,
}) {
  if (!supabase || !userId || !type || !title || !detail) {
    return null;
  }

  const { data, error } = await supabase
    .from("notifications")
    .insert({
      id: createClientUuid(),
      user_id: userId,
      actor_user_id: actorUserId || null,
      type,
      reference_id: referenceId || null,
      title,
      detail,
      href: href || null,
      tone,
      read: false,
    })
    .select("*")
    .single();

  if (error || !data) {
    return null;
  }

  return data;
}

async function appendInboxThread({
  userId,
  title,
  lastMessage,
  href = "/inbox",
  referenceId = "",
}) {
  if (!supabase || !userId || !title || !lastMessage) {
    return null;
  }

  const existing =
    (referenceId &&
      (await safeSingle(
        supabase
          .from("inbox_threads")
          .select("*")
          .eq("user_id", userId)
          .eq("reference_id", referenceId)
          .maybeSingle(),
      ))) ||
    null;

  const payload = {
    id: existing?.id || createClientUuid(),
    user_id: userId,
    title,
    last_message: lastMessage,
    href,
    reference_id: referenceId || null,
    unread_count: Math.max(1, Number(existing?.unread_count || 0) + 1),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("inbox_threads")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error || !data) {
    return null;
  }

  return data;
}

export async function loadSupabaseEngagementSnapshot({
  userId = "",
  videoIds = [],
  profileHandles = [],
}) {
  const fallback = {
    followedHandles: [],
    likedVideoIds: [],
    savedVideoIds: [],
    comments: [],
    notifications: [],
    inboxThreads: [],
    blockedByOwnerHandle: {},
    profileSnapshotsByHandle: {},
    profileCountsByHandle: {},
    countsByVideoId: {},
  };

  if (!supabase) {
    return fallback;
  }

  const normalizedVideoIds = uniqueValues(videoIds.map((value) => String(value || "").trim()));
  const normalizedCommentVideoIds = normalizedVideoIds.filter(isUuidValue);
  const normalizedHandles = uniqueValues(profileHandles.map(normalizeHandleValue));

  const targetUsers =
    normalizedHandles.length > 0
      ? await loadPublicProfiles({
          handles: normalizedHandles,
        })
      : [];
  const userById = new Map(targetUsers.map((row) => [String(row.id || ""), row]));
  const userIdByHandle = new Map(
    targetUsers
      .filter((row) => row?.id && row?.username)
      .map((row) => [normalizeHandleValue(row.username), String(row.id)]),
  );
  const profileUserIds = uniqueValues([
    ...targetUsers.map((row) => String(row.id || "")),
    userId,
  ]);

  const [
    followRows,
    followerCountRows,
    followingCountRows,
    likeRows,
    saveRows,
    commentRows,
    legacyCommentRows,
    blockedRows,
    notificationRows,
    inboxThreadRows,
  ] = await Promise.all([
    userId
      ? safeRows(
          supabase
            .from("followers")
            .select("following_id, created_at")
            .eq("follower_id", userId)
            .order("created_at", { ascending: false }),
        )
      : Promise.resolve([]),
    profileUserIds.length > 0
      ? safeRows(
          supabase
            .from("followers")
            .select("following_id")
            .in("following_id", profileUserIds),
        )
      : Promise.resolve([]),
    profileUserIds.length > 0
      ? safeRows(
          supabase
            .from("followers")
            .select("follower_id")
            .in("follower_id", profileUserIds),
        )
      : Promise.resolve([]),
    normalizedVideoIds.length > 0
      ? safeRows(
          supabase
            .from("likes")
            .select("user_id, video_id, created_at")
            .in("video_id", normalizedVideoIds),
        )
      : Promise.resolve([]),
    normalizedVideoIds.length > 0
      ? safeRows(
          supabase
            .from("saves")
            .select("user_id, video_id, created_at")
            .in("video_id", normalizedVideoIds),
        )
      : Promise.resolve([]),
    normalizedCommentVideoIds.length > 0
      ? safeRows(
          supabase
            .from("comments")
            .select("id, user_id, video_id, side, content, created_at, display_name, handle, avatar_url, avatar_seed, verified")
            .in("video_id", normalizedCommentVideoIds)
            .order("created_at", { ascending: false })
            .limit(400),
        )
      : Promise.resolve([]),
    userId && normalizedVideoIds.length > 0
      ? safeRows(
          supabase
            .from("battle_comments")
            .select("id, user_id, battle_id, side, text, created_at, display_name, handle, avatar_url, avatar_seed, verified")
            .eq("user_id", userId)
            .in("battle_id", normalizedVideoIds)
            .order("created_at", { ascending: false })
            .limit(250),
        )
      : Promise.resolve([]),
    profileUserIds.length > 0
      ? safeRows(
          supabase
            .from("blocked_users")
            .select("blocker_id, blocked_id")
            .in("blocker_id", profileUserIds),
        )
      : Promise.resolve([]),
    userId
      ? safeRows(
          supabase
            .from("notifications")
            .select("*")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(40),
        )
      : Promise.resolve([]),
    userId
      ? safeRows(
          supabase
            .from("inbox_threads")
            .select("*")
            .eq("user_id", userId)
            .order("updated_at", { ascending: false })
            .limit(40),
        )
      : Promise.resolve([]),
  ]);
  const normalizedCommentRows = [
    ...(Array.isArray(commentRows) ? commentRows : []),
    ...(Array.isArray(legacyCommentRows) ? legacyCommentRows : []).map((row) => ({
      id: row?.id,
      user_id: row?.user_id,
      video_id: row?.battle_id,
      side: row?.side,
      content: row?.text,
      created_at: row?.created_at,
      display_name: row?.display_name,
      handle: row?.handle,
      avatar_url: row?.avatar_url,
      avatar_seed: row?.avatar_seed,
      verified: row?.verified,
    })),
  ];

  const relatedUserIds = uniqueValues([
    ...followRows.map((row) => String(row?.following_id || "")),
    ...normalizedCommentRows.map((row) => String(row?.user_id || "")),
    ...blockedRows.flatMap((row) => [String(row?.blocker_id || ""), String(row?.blocked_id || "")]),
  ]).filter((id) => !userById.has(id));

  if (relatedUserIds.length > 0) {
    const extraUsers = await loadPublicProfiles({
      ids: relatedUserIds,
    });

    extraUsers.forEach((row) => {
      userById.set(String(row.id || ""), row);
      if (row?.username) {
        userIdByHandle.set(normalizeHandleValue(row.username), String(row.id));
      }
    });
  }

  const profileCountsByHandle = {};

  followerCountRows.forEach((row) => {
    const profile = userById.get(String(row?.following_id || ""));
    const handle = normalizeHandleValue(profile?.username);

    if (!handle) {
      return;
    }

    profileCountsByHandle[handle] = profileCountsByHandle[handle] || { followers: 0, following: 0, userId: profile?.id || "" };
    profileCountsByHandle[handle].followers += 1;
  });

  followingCountRows.forEach((row) => {
    const profile = userById.get(String(row?.follower_id || ""));
    const handle = normalizeHandleValue(profile?.username);

    if (!handle) {
      return;
    }

    profileCountsByHandle[handle] = profileCountsByHandle[handle] || { followers: 0, following: 0, userId: profile?.id || "" };
    profileCountsByHandle[handle].following += 1;
  });

  const countsByVideoId = {};
  const likedVideoIds = [];
  const savedVideoIds = [];

  likeRows.forEach((row) => {
    const videoId = String(row?.video_id || "");

    if (!videoId) {
      return;
    }

    countsByVideoId[videoId] = countsByVideoId[videoId] || { likes: 0, saves: 0, comments: 0, commentsA: 0, commentsB: 0 };
    countsByVideoId[videoId].likes += 1;

    if (userId && String(row?.user_id || "") === userId && !likedVideoIds.includes(videoId)) {
      likedVideoIds.push(videoId);
    }
  });

  saveRows.forEach((row) => {
    const videoId = String(row?.video_id || "");

    if (!videoId) {
      return;
    }

    countsByVideoId[videoId] = countsByVideoId[videoId] || { likes: 0, saves: 0, comments: 0, commentsA: 0, commentsB: 0 };
    countsByVideoId[videoId].saves += 1;

    if (userId && String(row?.user_id || "") === userId && !savedVideoIds.includes(videoId)) {
      savedVideoIds.push(videoId);
    }
  });

  normalizedCommentRows.forEach((row) => {
    const videoId = String(row?.video_id || "");

    if (!videoId) {
      return;
    }

    countsByVideoId[videoId] = countsByVideoId[videoId] || { likes: 0, saves: 0, comments: 0, commentsA: 0, commentsB: 0 };
    countsByVideoId[videoId].comments += 1;
    countsByVideoId[videoId][row?.side === "B" ? "commentsB" : "commentsA"] += 1;
  });

  const blockedByOwnerHandle = {};

  blockedRows.forEach((row) => {
    const blockerHandle = normalizeHandleValue(userById.get(String(row?.blocker_id || ""))?.username);
    const blockedHandle = normalizeHandleValue(userById.get(String(row?.blocked_id || ""))?.username);

    if (!blockerHandle || !blockedHandle) {
      return;
    }

    blockedByOwnerHandle[blockerHandle] = blockedByOwnerHandle[blockerHandle] || [];
    if (!blockedByOwnerHandle[blockerHandle].includes(blockedHandle)) {
      blockedByOwnerHandle[blockerHandle].push(blockedHandle);
    }
  });

  const comments = normalizedCommentRows.map((row) => {
    const profile = userById.get(String(row?.user_id || ""));
    return {
      id: row?.id,
      battle_id: row?.video_id,
      side: row?.side === "B" ? "B" : "A",
      display_name: row?.display_name || profile?.display_name || "TALY Viewer",
      handle: row?.handle || (profile?.username ? `@${profile.username}` : "@viewer"),
      avatar_url: row?.avatar_url || profile?.avatar_url || "",
      avatar_seed: row?.avatar_seed || profile?.username || row?.display_name || "viewer",
      verified: Boolean(row?.verified),
      text: row?.content || "",
      created_at: row?.created_at || new Date().toISOString(),
      user_id: row?.user_id || "",
    };
  });

  const followedHandles = followRows
    .map((row) => userById.get(String(row?.following_id || ""))?.username)
    .map(normalizeHandleValue)
    .filter(Boolean);
  const profileSnapshotsByHandle = {};

  userById.forEach((profile) => {
    const handle = normalizeHandleValue(profile?.username);

    if (!handle) {
      return;
    }

    profileSnapshotsByHandle[handle] = {
      id: String(profile?.id || ""),
      userId: String(profile?.id || ""),
      displayName: String(profile?.display_name || profile?.username || "TALY Creator"),
      handle: `@${handle}`,
      avatarSrc: String(profile?.avatar_url || ""),
      avatarSeed: handle,
      bio: "",
      website: "",
      location: "",
      verified: false,
      specialties: [],
      summary: "Live TALY profile",
      stats: {
        battles: 0,
        votes: 0,
        likes: 0,
        comments: 0,
        saves: 0,
        shares: 0,
        gifts: 0,
      },
      flags: {
        source: "supabase_profile",
        accountType: "creator_profile",
      },
    };
  });

  return {
    followedHandles,
    likedVideoIds,
    savedVideoIds,
    comments,
    notifications: notificationRows.map(mapNotificationRow).filter(Boolean),
    inboxThreads: inboxThreadRows.map(mapInboxThreadRow).filter(Boolean),
    blockedByOwnerHandle,
    profileSnapshotsByHandle,
    profileCountsByHandle,
    countsByVideoId,
  };
}

export async function resolveSupabaseUserByHandle(handle = "") {
  if (!supabase) {
    return null;
  }

  const normalizedHandle = normalizeHandleValue(handle);

  if (!normalizedHandle) {
    return null;
  }

  const [profile] = await loadPublicProfiles({
    handles: [normalizedHandle],
  });

  return profile || null;
}

export async function toggleSupabaseFollow({
  followerId,
  followingId,
  actorDisplayName = "Someone",
}) {
  if (!supabase || !followerId || !followingId || followerId === followingId) {
    return { active: false, count: 0, error: true };
  }

  const existing = await safeSingle(
    supabase
      .from("followers")
      .select("id")
      .eq("follower_id", followerId)
      .eq("following_id", followingId)
      .maybeSingle(),
  );

  let active = false;

  if (existing?.id) {
    const { error } = await supabase.from("followers").delete().eq("id", existing.id);
    if (error) {
      return { active: true, count: 0, error: true };
    }
  } else {
    const { error } = await supabase.from("followers").insert({
      id: createClientUuid(),
      follower_id: followerId,
      following_id: followingId,
    });

    if (error) {
      return { active: false, count: 0, error: true };
    }

    active = true;

    await appendNotification({
      userId: followingId,
      actorUserId: followerId,
      type: "follow",
      referenceId: followerId,
      title: "New follower",
      detail: `${actorDisplayName} followed you on TALY.`,
      href: "/notifications",
      tone: "winner",
    });

    await appendInboxThread({
      userId: followingId,
      title: "New follower",
      lastMessage: `${actorDisplayName} followed you on TALY.`,
      href: "/inbox",
      referenceId: `follow:${followerId}`,
    });
  }

  const count =
    (await safeRows(
      supabase
        .from("followers")
        .select("id")
        .eq("following_id", followingId),
    )) || [];

  return {
    active,
    count: count.length,
    error: false,
  };
}

export async function toggleSupabaseVideoReaction({
  tableName,
  userId,
  videoId,
  ownerUserId = "",
  actorDisplayName = "Someone",
}) {
  if (!supabase || !userId || !videoId || !["likes", "saves"].includes(tableName)) {
    return { active: false, count: 0, error: true };
  }

  const existing = await safeSingle(
    supabase
      .from(tableName)
      .select("id")
      .eq("user_id", userId)
      .eq("video_id", videoId)
      .maybeSingle(),
  );

  let active = false;

  if (existing?.id) {
    const { error } = await supabase.from(tableName).delete().eq("id", existing.id);
    if (error) {
      return { active: true, count: 0, error: true };
    }
  } else {
    const { error } = await supabase.from(tableName).insert({
      id: createClientUuid(),
      user_id: userId,
      video_id: videoId,
    });

    if (error) {
      return { active: false, count: 0, error: true };
    }

    active = true;

    if (tableName === "likes" && ownerUserId && ownerUserId !== userId) {
      await appendNotification({
        userId: ownerUserId,
        actorUserId: userId,
        type: "like",
        referenceId: videoId,
        title: "New like",
        detail: `${actorDisplayName} liked your video.`,
        href: "/notifications",
        tone: "winner",
      });
    }
  }

  const count =
    (await safeRows(
      supabase
        .from(tableName)
        .select("id")
        .eq("video_id", videoId),
    )) || [];

  return {
    active,
    count: count.length,
    error: false,
  };
}

export async function insertSupabaseCommentRecord({
  id = "",
  userId,
  videoId,
  side = "A",
  content,
  createdAt = "",
  ownerUserId = "",
  actorProfile = {},
}) {
  if (!supabase || !userId || !videoId || !String(content || "").trim()) {
    return null;
  }

  const safeActorProfile = actorProfile && typeof actorProfile === "object" ? actorProfile : {};
  const payload = {
    id: String(id || "").trim() || createClientUuid(),
    user_id: userId,
    video_id: String(videoId),
    side: side === "B" ? "B" : "A",
    content: String(content).trim(),
    display_name: String(safeActorProfile["displayName"] || "").trim() || "TALY Viewer",
    handle: String(safeActorProfile["handle"] || "").trim() || "@viewer",
    avatar_url: String(safeActorProfile["avatarUrl"] || "").trim() || null,
    avatar_seed: String(safeActorProfile["avatarSeed"] || "").trim() || null,
    verified: Boolean(safeActorProfile["verified"]),
    created_at: String(createdAt || "").trim() || new Date().toISOString(),
  };

  let savedComment = null;

  if (isUuidValue(payload.video_id)) {
    const { data, error } = await supabase
      .from("comments")
      .insert(payload)
      .select("*")
      .single();

    savedComment = error ? null : data || null;
  }

  if (!savedComment) {
    const legacyPayload = {
      id: payload.id,
      battle_id: payload.video_id,
      side: payload.side,
      user_id: payload.user_id,
      display_name: payload.display_name,
      handle: payload.handle,
      avatar_url: payload.avatar_url,
      avatar_seed: payload.avatar_seed,
      verified: payload.verified,
      text: payload.content,
      created_at: payload.created_at,
    };
    const { data: legacyData, error: legacyError } = await supabase
      .from("battle_comments")
      .insert(legacyPayload)
      .select("*")
      .single();

    if (legacyError || !legacyData) {
      return null;
    }

    savedComment = {
      ...legacyData,
      video_id: legacyData.battle_id,
      content: legacyData.text,
    };
  }

  if (ownerUserId && ownerUserId !== userId) {
    await appendNotification({
      userId: ownerUserId,
      actorUserId: userId,
      type: "comment",
      referenceId: videoId,
      title: "New comment",
      detail: `${payload.display_name} commented on your video.`,
      href: "/notifications",
      tone: "default",
    });

    await appendInboxThread({
      userId: ownerUserId,
      title: "New comment",
      lastMessage: payload.content,
      href: "/inbox",
      referenceId: `comment:${videoId}:${userId}`,
    });
  }

  return savedComment;
}

export async function deleteSupabaseCommentRecord({ commentId, userId }) {
  if (!supabase || !commentId || !userId) {
    return false;
  }

  const [{ error }, { error: legacyError }] = await Promise.all([
    supabase
      .from("comments")
      .delete()
      .eq("id", commentId)
      .eq("user_id", userId),
    supabase
      .from("battle_comments")
      .delete()
      .eq("id", commentId)
      .eq("user_id", userId),
  ]);

  return !error || !legacyError;
}

export async function blockSupabaseUser({ blockerId, blockedId }) {
  if (!supabase || !blockerId || !blockedId || blockerId === blockedId) {
    return false;
  }

  const { error } = await supabase.from("blocked_users").upsert(
    {
      id: createClientUuid(),
      blocker_id: blockerId,
      blocked_id: blockedId,
    },
    { onConflict: "blocker_id,blocked_id" },
  );

  return !error;
}

export async function replaceSupabaseNotifications(userId, notifications = []) {
  if (!supabase || !userId) {
    return false;
  }

  const rows = notifications
    .map((entry) => ({
      id: String(entry.id || createClientUuid()),
      user_id: userId,
      type: String(entry.type || "system"),
      reference_id: entry.referenceId || null,
      title: String(entry.title || "").trim() || "TALY update",
      detail: String(entry.detail || "").trim() || "Activity updated in TALY.",
      href: String(entry.href || "") || null,
      tone: String(entry.tone || "default"),
      read: Boolean(entry.readAt),
      read_at: entry.readAt || null,
      created_at: entry.createdAt || new Date().toISOString(),
    }))
    .slice(0, 40);

  const existingRows = (await safeRows(
    supabase.from("notifications").select("id").eq("user_id", userId),
  )) || [];
  const keepIds = new Set(rows.map((row) => row.id));
  const staleIds = existingRows.map((row) => row.id).filter((id) => !keepIds.has(id));

  if (staleIds.length > 0) {
    await supabase.from("notifications").delete().eq("user_id", userId).in("id", staleIds);
  }

  if (!rows.length) {
    return true;
  }

  const { error } = await supabase.from("notifications").upsert(rows, { onConflict: "id" });
  return !error;
}

export async function replaceSupabaseInboxThreads(userId, threads = []) {
  if (!supabase || !userId) {
    return false;
  }

  const rows = threads
    .map((entry) => ({
      id: String(entry.id || createClientUuid()),
      user_id: userId,
      title: String(entry.title || "").trim() || "TALY thread",
      last_message: String(entry.detail || entry.lastMessage || "").trim() || "New TALY activity",
      unread_count: Math.max(0, Number(entry.unreadCount) || 0),
      href: String(entry.href || "/inbox"),
      reference_id: entry.referenceId || null,
      updated_at: entry.updatedAt || entry.createdAt || new Date().toISOString(),
      created_at: entry.createdAt || entry.updatedAt || new Date().toISOString(),
    }))
    .slice(0, 40);

  const existingRows = (await safeRows(
    supabase.from("inbox_threads").select("id").eq("user_id", userId),
  )) || [];
  const keepIds = new Set(rows.map((row) => row.id));
  const staleIds = existingRows.map((row) => row.id).filter((id) => !keepIds.has(id));

  if (staleIds.length > 0) {
    await supabase.from("inbox_threads").delete().eq("user_id", userId).in("id", staleIds);
  }

  if (!rows.length) {
    return true;
  }

  const { error } = await supabase.from("inbox_threads").upsert(rows, { onConflict: "id" });
  return !error;
}

export async function markSupabaseNotificationsRead(userId) {
  if (!supabase || !userId) {
    return false;
  }

  const { error } = await supabase
    .from("notifications")
    .update({
      read: true,
      read_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("read", false);

  return !error;
}

export async function markSupabaseInboxThreadsRead(userId) {
  if (!supabase || !userId) {
    return false;
  }

  const { error } = await supabase
    .from("inbox_threads")
    .update({
      unread_count: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .gt("unread_count", 0);

  return !error;
}
