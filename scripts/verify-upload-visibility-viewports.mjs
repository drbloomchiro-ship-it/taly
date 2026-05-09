import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const chromePath =
  process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const devServerUrl = process.env.TALY_DEV_URL || "http://127.0.0.1:5173";
const debuggingPort = Number(process.env.TALY_CHROME_DEBUG_PORT || 9367);
const userDataDir = join(tmpdir(), `taly-upload-visibility-${Date.now()}`);

const viewports = [
  { label: "phone", width: 390, height: 844, mobile: true, deviceScaleFactor: 3 },
  { label: "ipad", width: 820, height: 1180, mobile: true, deviceScaleFactor: 2 },
  { label: "desktop", width: 1440, height: 960, mobile: false, deviceScaleFactor: 1 },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForJson(url, timeoutMs = 10000) {
  const startedAt = Date.now();
  let lastError = null;

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      lastError = error;
    }

    await sleep(120);
  }

  throw new Error(`Timed out waiting for ${url}: ${lastError?.message || "no response"}`);
}

function createCdpClient(webSocketUrl) {
  const socket = new WebSocket(webSocketUrl);
  let nextId = 1;
  const pending = new Map();

  socket.addEventListener("message", (event) => {
    const payload = JSON.parse(event.data);
    if (!payload.id || !pending.has(payload.id)) {
      return;
    }

    const { resolve, reject } = pending.get(payload.id);
    pending.delete(payload.id);

    if (payload.error) {
      reject(new Error(payload.error.message || "Chrome DevTools Protocol error"));
    } else {
      resolve(payload.result || {});
    }
  });

  const openPromise = new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  return {
    async open() {
      await openPromise;
    },
    send(method, params = {}) {
      const id = nextId;
      nextId += 1;

      const promise = new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
      });

      socket.send(JSON.stringify({ id, method, params }));
      return promise;
    },
    close() {
      socket.close();
    },
  };
}

async function createTarget(url) {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${debuggingPort}/json/new?${encodeURIComponent(url)}`, {
      method: "PUT",
    });
  } catch (error) {
    throw new Error(`Unable to create Chrome target: ${error?.message || error}`);
  }

  if (!response.ok) {
    throw new Error(`Unable to create Chrome target: ${response.status}`);
  }

  return await response.json();
}

async function evaluate(client, expression, { awaitPromise = false } = {}) {
  const result = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise,
    returnByValue: true,
  });

  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "Evaluation failed");
  }

  return result.result?.value;
}

async function waitForCondition(client, expression, timeoutMs = 12000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const value = await evaluate(client, expression);
    if (value) {
      return value;
    }
    await sleep(160);
  }

  throw new Error(`Timed out waiting for condition: ${expression}`);
}

async function collectProfileCards(client) {
  return await evaluate(
    client,
    `(() => {
      return Array.from(document.querySelectorAll(".profile-media-card")).map((card) => {
        const video = card.querySelector("video");
        const rect = video ? video.getBoundingClientRect() : null;
        return {
          title: card.querySelector(".profile-media-copy strong")?.textContent?.trim() || "",
          queued: Boolean(card.querySelector(".profile-media-queue-badge")),
          src: video?.currentSrc || video?.src || "",
          readyState: video?.readyState || 0,
          width: rect?.width || 0,
          height: rect?.height || 0,
          visible: Boolean(rect && rect.width > 40 && rect.height > 40),
          errored: Boolean(video?.error),
        };
      });
    })()`,
  );
}

async function clickProfileTab(client, tabLabel) {
  await evaluate(
    client,
    `(() => {
      const button = Array.from(document.querySelectorAll(".profile-tab-button"))
        .find((entry) => entry.textContent.trim() === ${JSON.stringify(tabLabel)});
      if (!button) return false;
      button.click();
      return true;
    })()`,
  );
  await waitForCondition(
    client,
    `Array.from(document.querySelectorAll(".profile-tab-button")).some((entry) => entry.textContent.trim() === ${JSON.stringify(tabLabel)} && entry.getAttribute("aria-selected") === "true")`,
  );
}

function assertCards(cards, expectedTitles, context) {
  for (const title of expectedTitles) {
    const card = cards.find((entry) => entry.title === title);
    if (!card) {
      throw new Error(`${context}: missing ${title}; saw ${cards.map((entry) => entry.title || "(untitled)").join(", ") || "no cards"}`);
    }

    if (!card.src || !card.visible || card.errored) {
      throw new Error(`${context}: ${title} video is not visibly loaded`);
    }
  }
}

async function collectProfileDebug(client) {
  return await evaluate(
    client,
    `(() => ({
      tabs: Array.from(document.querySelectorAll(".profile-tab-button")).map((entry) => ({
        text: entry.textContent.trim(),
        selected: entry.getAttribute("aria-selected"),
      })),
      auth: window.localStorage.getItem("taly-auth-v1"),
      profile: window.localStorage.getItem("taly-creator-profile-v1"),
      heading: document.querySelector(".profile-page-copy h2")?.textContent?.trim() || "",
      handle: document.querySelector(".profile-page-handle")?.textContent?.trim() || "",
      empty: document.querySelector(".profile-empty-state")?.textContent?.replace(/\\s+/g, " ").trim() || "",
    }))()`,
  );
}

async function runViewport(chrome, viewport) {
  const url = `${devServerUrl}/profile?uploadVisibility=1`;
  const target = await createTarget("about:blank");
  const client = createCdpClient(target.webSocketDebuggerUrl);
  await client.open();

  try {
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: viewport.deviceScaleFactor,
      mobile: viewport.mobile,
    });
    await client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        window.localStorage.setItem("taly-auth-v1", "signed-in");
        window.localStorage.setItem("taly-preview-account-v1", JSON.stringify({
          email: "uploadqa@example.test",
          displayName: "Upload QA",
          handle: "@uploadqa",
          createdAt: "2026-04-24T00:00:00.000Z"
        }));
        window.localStorage.setItem("taly-creator-profile-v1", JSON.stringify({
          displayName: "Upload QA",
          handle: "@uploadqa",
          bio: "Upload visibility QA profile",
          avatar: "",
          website: "",
          location: "",
          verified: true
        }));
      `,
    });
    await client.send("Page.navigate", { url });
    await waitForCondition(
      client,
      `document.documentElement.classList.contains("taly-app-ready") && document.querySelectorAll(".profile-tab-button").length > 0`,
    );

    const videoCards = await collectProfileCards(client);
    try {
      assertCards(
        videoCards,
        ["Upload Visibility Queued", "Upload Visibility Live Battle"],
        `${viewport.label} videos tab`,
      );
    } catch (error) {
      const debug = await collectProfileDebug(client);
      throw new Error(`${error.message}; debug=${JSON.stringify(debug)}`);
    }
    if (!videoCards.some((entry) => entry.title === "Upload Visibility Queued" && entry.queued)) {
      throw new Error(`${viewport.label} videos tab: queued upload is missing queue badge`);
    }

    await clickProfileTab(client, "Queue");
    const queueCards = await collectProfileCards(client);
    assertCards(queueCards, ["Upload Visibility Queued"], `${viewport.label} queue tab`);
    if (queueCards.some((entry) => entry.title === "Upload Visibility Live Battle")) {
      throw new Error(`${viewport.label} queue tab: live battle leaked into queue`);
    }

    await clickProfileTab(client, "Battles");
    const battleCards = await collectProfileCards(client);
    assertCards(battleCards, ["Upload Visibility Live Battle"], `${viewport.label} battles tab`);
    if (battleCards.some((entry) => entry.title === "Upload Visibility Queued")) {
      throw new Error(`${viewport.label} battles tab: queued upload leaked into battles`);
    }

    await client.send("Page.navigate", { url: `${devServerUrl}/battles?uploadVisibility=1` });
    await waitForCondition(
      client,
      `document.documentElement.classList.contains("taly-app-ready") && document.querySelectorAll(".feed-video").length > 0`,
    );
    const publicBattleVideoState = await evaluate(
      client,
      `(() => Array.from(document.querySelectorAll(".feed-card-shell")).some((card) => {
        const title = card.textContent || "";
        const videos = Array.from(card.querySelectorAll("video"));
        return title.includes("Upload Visibility Live Battle") && videos.length >= 1 && videos.some((video) => {
          const rect = video.getBoundingClientRect();
          return (video.currentSrc || video.src) && rect.width > 40 && rect.height > 40 && !video.error;
        });
      }))()`,
    );

    if (!publicBattleVideoState) {
      const battleDebug = await evaluate(
        client,
        `(() => ({
          url: location.href,
          shellCount: document.querySelectorAll(".feed-card-shell").length,
          videoCount: document.querySelectorAll(".feed-video").length,
          hasTitle: document.body.textContent.includes("Upload Visibility Live Battle"),
          text: document.body.textContent.replace(/\\s+/g, " ").trim().slice(0, 500),
          videos: Array.from(document.querySelectorAll("video")).map((video) => {
            const rect = video.getBoundingClientRect();
            return { className: video.className, src: video.currentSrc || video.src || "", width: rect.width, height: rect.height, error: Boolean(video.error) };
          }).slice(0, 6),
        }))()`,
      );
      throw new Error(`${viewport.label} public battles page: live uploaded battle videos are not visible; debug=${JSON.stringify(battleDebug)}`);
    }

    return {
      label: viewport.label,
      videos: videoCards.map((entry) => ({ title: entry.title, queued: entry.queued })),
      queue: queueCards.map((entry) => entry.title),
      battles: battleCards.map((entry) => entry.title),
    };
  } finally {
    client.close();
    await fetch(`http://127.0.0.1:${debuggingPort}/json/close/${target.id}`).catch(() => {});
  }
}

async function main() {
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    `--remote-debugging-port=${debuggingPort}`,
    `--user-data-dir=${userDataDir}`,
    "--window-size=1440,960",
    "about:blank",
  ], {
    stdio: ["ignore", "ignore", "pipe"],
  });

  let stderr = "";
  chrome.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await waitForJson(`http://127.0.0.1:${debuggingPort}/json/version`).catch((error) => {
      throw new Error(`${error.message}\nChrome stderr:\n${stderr.trim()}`);
    });
    const results = [];

    for (const viewport of viewports) {
      results.push(await runViewport(chrome, viewport));
    }

    console.log("Upload visibility viewport check passed.");
    results.forEach((result) => {
      console.log(`- ${result.label}: videos=${result.videos.length}, queue=${result.queue.length}, battles=${result.battles.length}`);
    });
  } finally {
    chrome.kill("SIGTERM");
    await rm(userDataDir, { force: true, recursive: true }).catch(() => {});
  }

  if (chrome.exitCode && chrome.exitCode !== 0) {
    throw new Error(stderr || `Chrome exited with code ${chrome.exitCode}`);
  }
}

main().catch((error) => {
  console.error(error?.stack || error?.message || error);
  process.exit(1);
});
