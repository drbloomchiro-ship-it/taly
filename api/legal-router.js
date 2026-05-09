import { getRequestOrigin, readJsonBody, sendJson } from "../server/_lib/stripe.js";
import {
  getCreatorAgreementStatus,
  getLegalAcceptanceStatus,
  insertCreatorAgreementAcceptance,
  insertTermsAcceptance,
  sendLegalError,
} from "../server/_lib/legal.js";
import { getSupabaseAdminClient, isMissingSupabaseResource } from "../server/_lib/supabase-admin.js";
import { requireAdminAuditToken } from "../server/_lib/legal.js";
import { AGREEMENT_VERSION, CREATOR_AGREEMENT_ACCEPTANCE_EVENT } from "../src/creatorAgreementConfig.js";

const CREATOR_AGREEMENT_TABLE = "creator_agreement_acceptances";
const RAPID_ACCEPTANCE_WINDOW_MS = 10 * 60 * 1000;
const CSV_BATCH_SIZE = 1000;

function sendLegalJson(res, statusCode, payload) {
  res.setHeader("Cache-Control", "no-store, max-age=0, must-revalidate");
  sendJson(res, statusCode, payload);
}

function sanitizeSearchValue(value = "", maxLength = 120) {
  return String(value || "")
    .replace(/[\0\r\n,*()]/g, " ")
    .trim()
    .slice(0, maxLength);
}

function parseBooleanFilter(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  if (["true", "1", "yes"].includes(normalized)) {
    return true;
  }
  if (["false", "0", "no"].includes(normalized)) {
    return false;
  }
  return null;
}

function parsePositiveInteger(value, fallback, { min = 1, max = 500 } = {}) {
  const numericValue = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(numericValue)) {
    return fallback;
  }
  return Math.min(Math.max(numericValue, min), max);
}

function escapePostgrestLikeValue(value = "") {
  return String(value || "").replace(/[%_]/g, "\\$&");
}

function isUuidLike(value = "") {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || "").trim());
}

function sanitizeRecordText(value = "", fallback = "") {
  const normalized = String(value || "").replace(/\0/g, "").trim();
  return normalized || fallback;
}

function parseMetadataJson(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return value;
}

function normalizeCreatorAgreementRecord(record = {}) {
  const metadata = parseMetadataJson(record.metadata_json);
  const fullLegalName = sanitizeRecordText(record.full_name);
  const username = sanitizeRecordText(record.username || metadata.username_snapshot);
  const displayName = sanitizeRecordText(record.display_name || metadata.display_name_snapshot);
  const agreementVersion = sanitizeRecordText(record.agreement_version, AGREEMENT_VERSION);
  const acceptedAt = sanitizeRecordText(record.accepted_at_utc || record.created_at);
  const ipAddress = sanitizeRecordText(record.ip_address);
  const sourceRoute = sanitizeRecordText(record.source_route || record.path || metadata.source_route);
  const eventName = sanitizeRecordText(record.acceptance_event_name, CREATOR_AGREEMENT_ACCEPTANCE_EVENT);
  const typedNamePresent =
    typeof record.typed_name_present === "boolean" ? record.typed_name_present : Boolean(fullLegalName);
  const consentCheckbox = typeof record.checkbox_value === "boolean" ? record.checkbox_value : false;

  return {
    ...record,
    metadata_json: metadata,
    username,
    display_name: displayName,
    full_name: fullLegalName,
    agreement_version: agreementVersion,
    accepted_at_utc: acceptedAt,
    ip_address: ipAddress,
    country: sanitizeRecordText(record.country),
    user_agent: sanitizeRecordText(record.user_agent),
    source_route: sourceRoute,
    acceptance_event_name: eventName,
    typed_name_present: typedNamePresent,
    checkbox_value: consentCheckbox,
    has_full_legal_name: Boolean(fullLegalName),
  };
}

function toTimestamp(value) {
  const parsedValue = new Date(value);
  const timestamp = parsedValue.getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function buildRecordFlags(record, relatedByUser = [], relatedByIp = []) {
  const flags = [];
  if (!record.full_name) {
    flags.push("Missing legal name");
  }
  if (!record.ip_address) {
    flags.push("Missing IP");
  }
  if (!record.agreement_version) {
    flags.push("Missing version");
  }
  if (!record.accepted_at_utc) {
    flags.push("Missing timestamp");
  }
  if (!record.typed_name_present) {
    flags.push("Typed legal name missing");
  }
  if (!record.checkbox_value) {
    flags.push("Consent checkbox was false");
  }

  const acceptedAtTimestamp = toTimestamp(record.accepted_at_utc);
  if (acceptedAtTimestamp && record.user_id) {
    const duplicateByUser = relatedByUser.some((candidate) => {
      if (!candidate || candidate.id === record.id || candidate.user_id !== record.user_id) {
        return false;
      }
      const candidateTimestamp = toTimestamp(candidate.accepted_at_utc);
      return candidateTimestamp && Math.abs(candidateTimestamp - acceptedAtTimestamp) <= RAPID_ACCEPTANCE_WINDOW_MS;
    });

    if (duplicateByUser) {
      flags.push("Duplicate rapid acceptance by same user");
    }
  }

  if (acceptedAtTimestamp && record.ip_address) {
    const sameIpDifferentUsers = relatedByIp.some((candidate) => {
      if (!candidate || candidate.id === record.id || candidate.ip_address !== record.ip_address) {
        return false;
      }
      if (!candidate.user_id || !record.user_id || candidate.user_id === record.user_id) {
        return false;
      }
      const candidateTimestamp = toTimestamp(candidate.accepted_at_utc);
      return candidateTimestamp && Math.abs(candidateTimestamp - acceptedAtTimestamp) <= RAPID_ACCEPTANCE_WINDOW_MS;
    });

    if (sameIpDifferentUsers) {
      flags.push("Multiple users from same IP in short window");
    }
  }

  const hasMissingDataFlag = flags.some((flag) =>
    ["Missing legal name", "Missing IP", "Missing version", "Missing timestamp", "Typed legal name missing"].includes(flag),
  );

  return {
    flags,
    status: flags.length === 0 ? "Valid" : hasMissingDataFlag ? "Missing data" : "Needs review",
  };
}

function formatCsvValue(value) {
  const normalized = String(value ?? "");
  if (/[",\n]/.test(normalized)) {
    return `"${normalized.replace(/"/g, "\"\"")}"`;
  }
  return normalized;
}

function buildCreatorAgreementCsv(records = []) {
  const header = [
    "Accepted At",
    "Username",
    "Display Name",
    "Legal Name",
    "User ID",
    "Agreement Version",
    "Country",
    "IP Address",
    "Consent Status",
    "Typed Name Present",
    "Event Name",
    "Source Route",
    "Status",
    "Anomaly Flags",
  ];

  const rows = records.map((record) =>
    [
      record.accepted_at_utc,
      record.username,
      record.display_name,
      record.full_name,
      record.user_id,
      record.agreement_version,
      record.country,
      record.ip_address,
      record.checkbox_value ? "True" : "False",
      record.typed_name_present ? "True" : "False",
      record.acceptance_event_name,
      record.source_route,
      record.status,
      Array.isArray(record.anomaly_flags) ? record.anomaly_flags.join(" | ") : "",
    ]
      .map(formatCsvValue)
      .join(","),
  );

  return [header.join(","), ...rows].join("\n");
}

function sendCsv(res, filename, body) {
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename=\"${filename}\"`);
  res.end(body);
}

function applyCreatorAgreementFilters(query, filters = {}) {
  let nextQuery = query;

  if (filters.search) {
    const escapedSearch = escapePostgrestLikeValue(filters.search);
    const likeValue = `*${escapedSearch}*`;
    const orParts = [
      `username.ilike.${likeValue}`,
      `display_name.ilike.${likeValue}`,
      `full_name.ilike.${likeValue}`,
    ];

    if (isUuidLike(filters.search)) {
      orParts.unshift(`user_id.eq.${filters.search}`);
    }

    nextQuery = nextQuery.or(orParts.join(","));
  }

  if (filters.agreementVersion) {
    nextQuery = nextQuery.eq("agreement_version", filters.agreementVersion);
  }

  if (filters.acceptedFrom) {
    nextQuery = nextQuery.gte("accepted_at_utc", filters.acceptedFrom);
  }

  if (filters.acceptedTo) {
    nextQuery = nextQuery.lte("accepted_at_utc", filters.acceptedTo);
  }

  if (filters.country) {
    nextQuery = nextQuery.eq("country", filters.country);
  }

  if (typeof filters.typedNamePresent === "boolean") {
    nextQuery = nextQuery.eq("typed_name_present", filters.typedNamePresent);
  }

  if (typeof filters.consentCheckbox === "boolean") {
    nextQuery = nextQuery.eq("checkbox_value", filters.consentCheckbox);
  }

  return nextQuery;
}

async function fetchSummaryViaRpc(supabase, filters = {}) {
  try {
    const { data, error } = await supabase.rpc("taly_creator_agreement_admin_summary", {
      search_text: filters.search || null,
      agreement_version_filter: filters.agreementVersion || null,
      accepted_from_filter: filters.acceptedFrom || null,
      accepted_to_filter: filters.acceptedTo || null,
      country_filter: filters.country || null,
      typed_name_present_filter:
        typeof filters.typedNamePresent === "boolean" ? filters.typedNamePresent : null,
      consent_checkbox_filter:
        typeof filters.consentCheckbox === "boolean" ? filters.consentCheckbox : null,
    });

    if (error) {
      throw error;
    }

    return Array.isArray(data) ? data[0] || null : data || null;
  } catch (error) {
    if (isMissingSupabaseResource(error)) {
      return null;
    }
    throw error;
  }
}

async function fetchFilterOptions(supabase) {
  const [versionsResult, countriesResult] = await Promise.all([
    supabase
      .from(CREATOR_AGREEMENT_TABLE)
      .select("agreement_version")
      .not("agreement_version", "is", null)
      .order("accepted_at_utc", { ascending: false })
      .limit(2500),
    supabase
      .from(CREATOR_AGREEMENT_TABLE)
      .select("country")
      .not("country", "is", null)
      .order("country", { ascending: true })
      .limit(2500),
  ]);

  if (versionsResult.error && !isMissingSupabaseResource(versionsResult.error)) {
    throw versionsResult.error;
  }

  if (countriesResult.error && !isMissingSupabaseResource(countriesResult.error)) {
    throw countriesResult.error;
  }

  const agreementVersions = Array.from(
    new Set((versionsResult.data || []).map((row) => sanitizeRecordText(row.agreement_version)).filter(Boolean)),
  );
  const countries = Array.from(
    new Set((countriesResult.data || []).map((row) => sanitizeRecordText(row.country)).filter(Boolean)),
  );

  return {
    agreement_versions: agreementVersions,
    countries,
  };
}

async function fetchRelatedRecordsForFlags(supabase, rows = []) {
  const userIds = Array.from(new Set(rows.map((row) => sanitizeRecordText(row.user_id)).filter(Boolean)));
  const ipAddresses = Array.from(new Set(rows.map((row) => sanitizeRecordText(row.ip_address)).filter(Boolean)));

  const [byUserResult, byIpResult] = await Promise.all([
    userIds.length
      ? supabase
          .from(CREATOR_AGREEMENT_TABLE)
          .select("id, user_id, ip_address, accepted_at_utc")
          .in("user_id", userIds)
          .order("accepted_at_utc", { ascending: false })
          .limit(1000)
      : Promise.resolve({ data: [], error: null }),
    ipAddresses.length
      ? supabase
          .from(CREATOR_AGREEMENT_TABLE)
          .select("id, user_id, ip_address, accepted_at_utc")
          .in("ip_address", ipAddresses)
          .order("accepted_at_utc", { ascending: false })
          .limit(1000)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (byUserResult.error && !isMissingSupabaseResource(byUserResult.error)) {
    throw byUserResult.error;
  }

  if (byIpResult.error && !isMissingSupabaseResource(byIpResult.error)) {
    throw byIpResult.error;
  }

  return {
    byUser: Array.isArray(byUserResult.data) ? byUserResult.data : [],
    byIp: Array.isArray(byIpResult.data) ? byIpResult.data : [],
  };
}

function enrichRecordsWithFlags(rows = [], relatedRecords = { byUser: [], byIp: [] }) {
  return rows.map((row) => {
    const normalizedRow = normalizeCreatorAgreementRecord(row);
    const relatedByUser = relatedRecords.byUser.filter((candidate) => candidate.user_id === normalizedRow.user_id);
    const relatedByIp = relatedRecords.byIp.filter((candidate) => candidate.ip_address === normalizedRow.ip_address);
    const { flags, status } = buildRecordFlags(normalizedRow, relatedByUser, relatedByIp);

    return {
      ...normalizedRow,
      anomaly_flags: flags,
      status,
    };
  });
}

async function fetchCreatorAgreementRows(supabase, filters, { page, pageSize }) {
  const startIndex = (page - 1) * pageSize;
  const endIndex = startIndex + pageSize - 1;

  const query = applyCreatorAgreementFilters(
    supabase
      .from(CREATOR_AGREEMENT_TABLE)
      .select("*", { count: "exact" })
      .order("accepted_at_utc", { ascending: false }),
    filters,
  ).range(startIndex, endIndex);

  const { data, error, count } = await query;
  if (error) {
    throw error;
  }

  return {
    rows: Array.isArray(data) ? data : [],
    totalCount: Number(count || 0),
  };
}

async function fetchAllCreatorAgreementRowsForExport(supabase, filters = {}) {
  const rows = [];
  let startIndex = 0;

  while (true) {
    const batchQuery = applyCreatorAgreementFilters(
      supabase
        .from(CREATOR_AGREEMENT_TABLE)
        .select("*")
        .order("accepted_at_utc", { ascending: false }),
      filters,
    ).range(startIndex, startIndex + CSV_BATCH_SIZE - 1);

    const { data, error } = await batchQuery;
    if (error) {
      throw error;
    }

    const batchRows = Array.isArray(data) ? data : [];
    rows.push(...batchRows);

    if (batchRows.length < CSV_BATCH_SIZE) {
      break;
    }

    startIndex += CSV_BATCH_SIZE;
  }

  return rows;
}

async function buildCreatorAgreementResponse(supabase, filters, { page, pageSize }) {
  const [{ rows, totalCount }, filterOptions, summary] = await Promise.all([
    fetchCreatorAgreementRows(supabase, filters, { page, pageSize }),
    fetchFilterOptions(supabase),
    fetchSummaryViaRpc(supabase, filters),
  ]);

  const relatedRecords = await fetchRelatedRecordsForFlags(supabase, rows);
  const acceptances = enrichRecordsWithFlags(rows, relatedRecords);
  const fallbackSummary = {
    total_acceptances: totalCount,
    unique_creators: new Set(acceptances.map((row) => row.user_id).filter(Boolean)).size,
    latest_agreement_version:
      acceptances.find((row) => row.agreement_version)?.agreement_version ||
      filterOptions.agreement_versions[0] ||
      AGREEMENT_VERSION,
    acceptances_last_7_days: acceptances.filter((row) => {
      const timestamp = toTimestamp(row.accepted_at_utc);
      return timestamp && timestamp >= Date.now() - 7 * 24 * 60 * 60 * 1000;
    }).length,
  };

  return {
    acceptances,
    summary: summary || fallbackSummary,
    filters: filterOptions,
    pagination: {
      page,
      page_size: pageSize,
      total: totalCount,
      total_pages: totalCount > 0 ? Math.ceil(totalCount / pageSize) : 1,
    },
  };
}

async function handleCurrent(req, res) {
  if (req.method !== "GET") {
    sendLegalJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const origin = getRequestOrigin(req);
    const url = new URL(req.url, `${origin}/`);
    const flow = String(url.searchParams.get("flow") || "").trim();
    const userId = String(url.searchParams.get("user_id") || "").trim();
    const email = String(url.searchParams.get("email") || "").trim().toLowerCase();
    const status =
      flow === "creator_agreement"
        ? await getCreatorAgreementStatus({
            origin,
            userId,
            email,
          })
        : await getLegalAcceptanceStatus({
            origin,
            userId,
            email,
          });

    sendLegalJson(res, 200, status);
  } catch (error) {
    sendLegalError(res, error, "Unable to load TALY legal document metadata.");
  }
}

async function handleAccept(req, res) {
  if (req.method !== "POST") {
    sendLegalJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const origin = getRequestOrigin(req);
    const flow = String(body?.flow || "").trim();
    const result =
      flow === "creator_agreement"
        ? await insertCreatorAgreementAcceptance(req, body, { origin })
        : await insertTermsAcceptance(req, body, { origin });

    sendLegalJson(res, 200, {
      acceptance_id: result?.acceptance?.id || null,
      acceptance: result?.acceptance || null,
      current_documents: result?.current_documents || [],
    });
  } catch (error) {
    sendLegalError(res, error, "We couldn't record your agreement right now. Please try again.");
  }
}

async function handleAcceptances(req, res) {
  if (req.method !== "GET") {
    sendLegalJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    await requireAdminAuditToken(req);

    const supabase = getSupabaseAdminClient();
    const origin = req.headers.origin || "https://www.talyvote.com";
    const url = new URL(req.url, origin);
    const flow = sanitizeRecordText(url.searchParams.get("flow"));

    if (flow && flow !== "creator_agreement") {
      sendLegalJson(res, 400, { error: "Unsupported legal acceptance flow." });
      return;
    }

    const filters = {
      search: sanitizeSearchValue(url.searchParams.get("search")),
      agreementVersion: sanitizeRecordText(url.searchParams.get("agreement_version")),
      acceptedFrom: sanitizeRecordText(url.searchParams.get("accepted_from")),
      acceptedTo: sanitizeRecordText(url.searchParams.get("accepted_to")),
      country: sanitizeRecordText(url.searchParams.get("country"), ""),
      typedNamePresent: parseBooleanFilter(url.searchParams.get("typed_name_present")),
      consentCheckbox: parseBooleanFilter(url.searchParams.get("consent_checkbox")),
    };
    const page = parsePositiveInteger(url.searchParams.get("page"), 1, { min: 1, max: 100000 });
    const pageSize = parsePositiveInteger(url.searchParams.get("page_size"), 25, { min: 1, max: 100 });
    const format = sanitizeRecordText(url.searchParams.get("format")).toLowerCase();

    if (format === "csv") {
      const rawRows = await fetchAllCreatorAgreementRowsForExport(supabase, filters);
      const relatedRecords = await fetchRelatedRecordsForFlags(supabase, rawRows);
      const acceptances = enrichRecordsWithFlags(rawRows, relatedRecords);
      sendCsv(res, "taly-creator-agreement-logs.csv", buildCreatorAgreementCsv(acceptances));
      return;
    }

    const payload = await buildCreatorAgreementResponse(supabase, filters, { page, pageSize });
    sendLegalJson(res, 200, payload);
  } catch (error) {
    if (isMissingSupabaseResource(error)) {
      sendLegalJson(res, 200, {
        acceptances: [],
        summary: {
          total_acceptances: 0,
          unique_creators: 0,
          latest_agreement_version: AGREEMENT_VERSION,
          acceptances_last_7_days: 0,
        },
        filters: {
          agreement_versions: [AGREEMENT_VERSION],
          countries: [],
        },
        pagination: {
          page: 1,
          page_size: 25,
          total: 0,
          total_pages: 1,
        },
      });
      return;
    }

    sendLegalError(res, error, "Unable to retrieve TALY creator agreement records.");
  }
}

export default async function handler(req, res) {
  const origin = getRequestOrigin(req);
  const url = new URL(req.url, `${origin}/`);
  const action = sanitizeRecordText(url.searchParams.get("action")).toLowerCase();

  if (action === "current") {
    await handleCurrent(req, res);
    return;
  }

  if (action === "accept") {
    await handleAccept(req, res);
    return;
  }

  if (action === "acceptances") {
    await handleAcceptances(req, res);
    return;
  }

  sendLegalJson(res, 404, { error: "Unknown legal route." });
}
