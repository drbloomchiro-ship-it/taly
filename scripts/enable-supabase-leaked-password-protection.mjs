const DEFAULT_PROJECT_REF = "eqxwavbmgodghkokgxpy";
const MANAGEMENT_API_BASE_URL = "https://api.supabase.com/v1";

function readManagementToken() {
  return String(
    process.env.SUPABASE_MANAGEMENT_ACCESS_TOKEN ||
      process.env.SUPABASE_ACCESS_TOKEN ||
      process.env.SUPABASE_PAT ||
      "",
  ).trim();
}

async function patchAuthConfig({ projectRef, token }) {
  const response = await fetch(`${MANAGEMENT_API_BASE_URL}/projects/${projectRef}/config/auth`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      password_hibp_enabled: true,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      String(
        payload?.message ||
          payload?.error ||
          `Supabase Management API returned HTTP ${response.status}.`,
      ),
    );
  }

  return payload;
}

const token = readManagementToken();
const projectRef = String(process.env.SUPABASE_PROJECT_REF || DEFAULT_PROJECT_REF).trim();

if (!token) {
  console.error(
    "Missing SUPABASE_MANAGEMENT_ACCESS_TOKEN, SUPABASE_ACCESS_TOKEN, or SUPABASE_PAT.",
  );
  process.exit(1);
}

try {
  await patchAuthConfig({ projectRef, token });
  console.log(`Enabled leaked-password protection for Supabase project ${projectRef}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Unable to update Supabase Auth config.");
  process.exit(1);
}
