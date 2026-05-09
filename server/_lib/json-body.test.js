import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";

import telemetryHandler from "../_routes/telemetry/events.js";
import { DEFAULT_JSON_BODY_MAX_BYTES, buildStripeIdempotencyKey, readJsonBody } from "./stripe.js";

function createLargeReadable(size) {
  const req = Readable.from([Buffer.alloc(size, "a")]);
  req.method = "POST";
  req.url = "/api/telemetry/events";
  req.headers = {};
  return req;
}

function createResponseCapture() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(value) {
      this.body = String(value || "");
    },
    json() {
      return JSON.parse(this.body || "{}");
    },
  };
}

test("readJsonBody rejects oversized JSON streams with a 413 error", async () => {
  await assert.rejects(
    () => readJsonBody(createLargeReadable(DEFAULT_JSON_BODY_MAX_BYTES + 1)),
    (error) => {
      assert.equal(error.statusCode, 413);
      return true;
    },
  );
});

test("telemetry route returns 413 for oversized JSON bodies", async () => {
  const req = createLargeReadable(DEFAULT_JSON_BODY_MAX_BYTES + 1);
  const res = createResponseCapture();

  await telemetryHandler(req, res);

  assert.equal(res.statusCode, 413);
  assert.equal(res.json().error, "Telemetry payload is too large.");
});

test("buildStripeIdempotencyKey is stable for the same checkout attempt", () => {
  const first = buildStripeIdempotencyKey(
    "plan-checkout",
    ["user-123", "pro", "monthly", "price_live_123"],
    "plan-pro-monthly-browser-attempt",
  );
  const second = buildStripeIdempotencyKey(
    "plan-checkout",
    ["user-123", "pro", "monthly", "price_live_123"],
    "plan-pro-monthly-browser-attempt",
  );

  assert.equal(first, second);
  assert.ok(first.startsWith("taly:plan-checkout:plan-pro-monthly-browser-attempt:"));
  assert.ok(first.length <= 250);
});

test("buildStripeIdempotencyKey separates different checkout attempts", () => {
  const first = buildStripeIdempotencyKey("coins-checkout", ["user-123", "coin-100"], "attempt-one");
  const second = buildStripeIdempotencyKey("coins-checkout", ["user-123", "coin-100"], "attempt-two");

  assert.notEqual(first, second);
});
