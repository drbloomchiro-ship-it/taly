import crypto from "node:crypto";

const APPLE_CLIENT_SECRET_TTL_SECONDS = 60 * 60 * 24 * 180;

function toBase64Url(value) {
  return Buffer.from(value)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export function normalizeApplePrivateKey(value = "") {
  return String(value || "")
    .trim()
    .replace(/\\n/g, "\n");
}

export function getAppleAuthEnv() {
  return {
    clientId: String(process.env.APPLE_CLIENT_ID || "").trim(),
    teamId: String(process.env.APPLE_TEAM_ID || "").trim(),
    keyId: String(process.env.APPLE_KEY_ID || "").trim(),
    privateKey: normalizeApplePrivateKey(process.env.APPLE_PRIVATE_KEY || ""),
    redirectUri: String(process.env.APPLE_REDIRECT_URI || "").trim(),
  };
}

export function hasAppleAuthConfig() {
  const { clientId, teamId, keyId, privateKey } = getAppleAuthEnv();
  return Boolean(clientId && teamId && keyId && privateKey);
}

export function generateAppleClientSecret({ now = Math.floor(Date.now() / 1000) } = {}) {
  const { clientId, teamId, keyId, privateKey } = getAppleAuthEnv();

  if (!clientId || !teamId || !keyId || !privateKey) {
    throw new Error("Apple Sign In is not fully configured. Add APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, and APPLE_PRIVATE_KEY.");
  }

  const header = {
    alg: "ES256",
    kid: keyId,
    typ: "JWT",
  };

  const payload = {
    iss: teamId,
    iat: now,
    exp: now + APPLE_CLIENT_SECRET_TTL_SECONDS,
    aud: "https://appleid.apple.com",
    sub: clientId,
  };

  const encodedHeader = toBase64Url(JSON.stringify(header));
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();

  const signature = signer.sign({
    key: crypto.createPrivateKey({
      key: privateKey,
      format: "pem",
    }),
    dsaEncoding: "ieee-p1363",
  });

  return `${signingInput}.${toBase64Url(signature)}`;
}
