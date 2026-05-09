import assert from "node:assert/strict";
import test from "node:test";

import { isAuthorizedCronRequest } from "./economy-router.js";
import { requireAdminAuditToken } from "../server/_lib/legal.js";
import { isAuthorizedMonitoringRequest } from "./monitoring/production-health.js";

const ORIGINAL_ENV = {
  CRON_SECRET: process.env.CRON_SECRET,
  NODE_ENV: process.env.NODE_ENV,
  TALY_ADMIN_AUDIT_TOKEN: process.env.TALY_ADMIN_AUDIT_TOKEN,
  TALY_ALLOW_LEGACY_ADMIN_TOKEN: process.env.TALY_ALLOW_LEGACY_ADMIN_TOKEN,
  VERCEL_ENV: process.env.VERCEL_ENV,
};

function restoreEnv() {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function withEnv(env, fn) {
  for (const key of Object.keys(ORIGINAL_ENV)) {
    delete process.env[key];
  }
  Object.assign(process.env, env);

  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      return result.finally(restoreEnv);
    }
    restoreEnv();
    return result;
  } catch (error) {
    restoreEnv();
    throw error;
  }
}

test("production cron auth rejects spoofed Vercel cron headers when CRON_SECRET is missing", () => {
  withEnv({ VERCEL_ENV: "production" }, () => {
    const req = {
      headers: {
        "x-vercel-cron": "1",
        "user-agent": "vercel-cron/1.0",
      },
    };

    assert.equal(isAuthorizedCronRequest(req), false);
    assert.equal(isAuthorizedMonitoringRequest(req), false);
  });
});

test("production cron auth rejects spoofed Vercel cron headers when CRON_SECRET is configured", () => {
  withEnv({ VERCEL_ENV: "production", CRON_SECRET: "configured-secret" }, () => {
    const req = {
      headers: {
        "x-vercel-cron": "1",
        "user-agent": "vercel-cron/1.0",
      },
    };

    assert.equal(isAuthorizedCronRequest(req), false);
    assert.equal(isAuthorizedMonitoringRequest(req), false);
  });
});

test("production cron auth accepts only the configured bearer secret", () => {
  withEnv({ VERCEL_ENV: "production", CRON_SECRET: "configured-secret" }, () => {
    const req = {
      headers: {
        authorization: "Bearer configured-secret",
      },
    };

    assert.equal(isAuthorizedCronRequest(req), true);
    assert.equal(isAuthorizedMonitoringRequest(req), true);
  });
});

test("production admin audit auth rejects legacy static admin tokens", async () => {
  await withEnv({ VERCEL_ENV: "production", TALY_ADMIN_AUDIT_TOKEN: "legacy-token" }, async () => {
    await assert.rejects(
      () =>
        requireAdminAuditToken({
          headers: {
            "x-taly-admin-token": "legacy-token",
          },
        }),
      (error) => {
        assert.equal(error.statusCode, 401);
        return true;
      },
    );
  });
});
