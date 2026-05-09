import { verifyMuxWebhookSignature, processMuxWebhookEvent } from "../../server/_lib/mux-video.js";
import { sendMonitoringAlert } from "../../server/_lib/monitoring-alerts.js";

export const config = {
  api: {
    bodyParser: false,
  },
};

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const rawBody = await readRawBody(req);
    const signatureHeader = String(req.headers["mux-signature"] || "");

    if (!verifyMuxWebhookSignature(rawBody, signatureHeader)) {
      sendJson(res, 401, { error: "Invalid Mux webhook signature." });
      return;
    }

    const event = rawBody ? JSON.parse(rawBody) : {};
    const result = await processMuxWebhookEvent(event);

    sendJson(res, 200, {
      ok: true,
      ...result,
    });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Mux webhook failed.";
    await sendMonitoringAlert({
      source: "mux-webhook",
      severity: "error",
      title: "Mux webhook failure",
      summary: message,
      details: {
        message,
        name: error?.name || "",
        statusCode: error?.statusCode || "",
      },
      dedupeKey: `mux-webhook:${error?.statusCode || error?.name || message}`,
    });
    sendJson(res, 400, {
      error: "Mux webhook could not be processed.",
      diagnosticCode: "mux-webhook-failed",
    });
  }
}
