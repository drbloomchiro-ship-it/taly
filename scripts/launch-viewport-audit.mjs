import { chromium } from "playwright";

const baseUrl = process.env.TALY_AUDIT_BASE_URL || "http://127.0.0.1:5173";
const isLocalDevBase = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(baseUrl);

const devices = [
  {
    name: "mobile",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  },
  {
    name: "ipad",
    viewport: { width: 820, height: 1180 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  },
  {
    name: "desktop",
    viewport: { width: 1440, height: 1000 },
    isMobile: false,
    hasTouch: false,
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36",
  },
];

const safeButtonLabels = [
  /watch battles/i,
  /^battles$/i,
  /upload/i,
  /sign in/i,
  /create account/i,
  /continue browsing/i,
  /comments/i,
  /share/i,
  /hashtags/i,
  /retry/i,
];

const publicApiChecks = [
  { path: "/api/legal/current", okStatuses: [200] },
  { path: "/api/economy/public-feed?limit=2", okStatuses: [200] },
  { path: "/api/stripe/payout-status", okStatuses: [401] },
  { path: "/api/studio/signed-battle-upload", okStatuses: [405, 401, 400] },
];

function isIgnoredConsole(text) {
  return [
    /favicon/i,
    /ResizeObserver loop/i,
    /Failed to load resource/i,
    /Failed to load resource: the server responded with a status of 401/i,
    /WebSocket connection to 'ws:\/\/127\.0\.0\.1:5173\/' failed/i,
  ].some((pattern) => pattern.test(text));
}

async function clickFirstVisible(page, selectors) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if ((await locator.count()) === 0) {
      continue;
    }

    try {
      await locator.scrollIntoViewIfNeeded({ timeout: 1000 });
      await locator.click({ timeout: 1800 });
      return selector;
    } catch {}
  }

  return "";
}

async function clickButtonByLabel(page, labelPattern) {
  const button = page.getByRole("button", { name: labelPattern }).first();
  if ((await button.count()) === 0) {
    return false;
  }

  try {
    await button.scrollIntoViewIfNeeded({ timeout: 1000 });
    await button.click({ timeout: 1800 });
    return true;
  } catch {
    return false;
  }
}

async function waitForFeedCards(page) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const found = await page
      .waitForFunction(() => Boolean(document.querySelector("[data-battle-card-id], .taly-v2-card")), null, { timeout: 12000 })
      .then(() => true)
      .catch(() => false);

    if (found) {
      await page.waitForTimeout(500);
      return true;
    }

    const retryButton = page.getByRole("button", { name: /retry/i }).first();
    if ((await retryButton.count()) > 0) {
      await retryButton.click({ timeout: 1000 }).catch(() => {});
    } else {
      await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
    }

    await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
  }

  await page.waitForTimeout(500);
  return false;
}

async function safeBackToHome(page) {
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
  await waitForFeedCards(page);
}

async function evaluateLayout(page) {
  return await page.evaluate(() => {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const visibleButtons = Array.from(document.querySelectorAll("button, a"))
      .filter((node) => {
        const rect = node.getBoundingClientRect();
        const style = window.getComputedStyle(node);
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.top < viewportHeight &&
          rect.left < viewportWidth &&
          style.visibility !== "hidden" &&
          style.display !== "none"
        );
      })
      .slice(0, 160);

    const clippedLabels = visibleButtons
      .map((node) => {
        const rect = node.getBoundingClientRect();
        const text = (node.textContent || node.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
        const isScrollableOption = Boolean(
          node.closest(
            [
              ".app-brand-chip",
              ".creator-studio-live-scroll-row",
              ".creator-studio-live-mobile-sheet-snap-row",
              ".studio-standalone-mobile-command-row",
              ".studio-standalone-mobile-timeline-shell",
              ".taly-v2-actions",
              ".taly-v2-vote-buttons",
              ".taly-v2-sound-button",
              ".action-bubble",
              ".profile-menu-button",
            ].join(", "),
          ),
        );
        return {
          text,
          tag: node.tagName.toLowerCase(),
          width: Math.round(rect.width),
          scrollWidth: Math.round(node.scrollWidth || 0),
          height: Math.round(rect.height),
          scrollHeight: Math.round(node.scrollHeight || 0),
          isScrollableOption,
        };
      })
      .filter((entry) => entry.text && !entry.isScrollableOption && (entry.scrollWidth > entry.width + 3 || entry.scrollHeight > entry.height + 3))
      .slice(0, 12);

    const visibleRatio = (rect) => {
      const visibleWidth = Math.max(0, Math.min(rect.right, viewportWidth) - Math.max(rect.left, 0));
      const visibleHeight = Math.max(0, Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0));
      return rect.width > 0 && rect.height > 0 ? (visibleWidth * visibleHeight) / (rect.width * rect.height) : 0;
    };

    const offscreenInteractive = visibleButtons
      .map((node) => {
        const rect = node.getBoundingClientRect();
        const text = (node.textContent || node.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
        const battleCard = node.closest("[data-battle-card-id], .taly-v2-card");
        const battleCardVisibleRatio = battleCard ? visibleRatio(battleCard.getBoundingClientRect()) : 1;
        const elementVisibleRatio = visibleRatio(rect);
        const isScrollableOption = Boolean(
          node.closest(
            [
              ".app-brand-chip",
              ".creator-studio-live-scroll-row",
              ".creator-studio-live-mobile-sheet-snap-row",
              ".studio-standalone-mobile-command-row",
              ".studio-standalone-mobile-timeline-shell",
              ".taly-v2-actions",
              ".taly-v2-vote-buttons",
              ".taly-v2-sound-button",
              ".action-bubble",
              ".profile-menu-button",
            ].join(", "),
          ),
        );
        return { text, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, battleCardVisibleRatio, elementVisibleRatio, isScrollableOption };
      })
      .filter((entry) => entry.battleCardVisibleRatio >= 0.95)
      .filter((entry) => entry.elementVisibleRatio >= 0.35)
      .filter((entry) => !entry.isScrollableOption)
      .filter((entry) => entry.left < -2 || entry.right > viewportWidth + 2 || entry.top < -2 || entry.bottom > viewportHeight + 80)
      .slice(0, 12);

    const feedCards = document.querySelectorAll("[data-battle-card-id], .taly-v2-card").length;
    const videos = Array.from(document.querySelectorAll("video"));
    const activeVideos = videos.filter((video) => video.dataset.talyVideoActive === "true");
    const audibleVideos = videos.filter((video) => !video.paused && !video.muted && Number(video.volume || 0) > 0);
    const blankVideoCount = videos.filter((video) => {
      const rect = video.getBoundingClientRect();
      return rect.width < 80 || rect.height < 80;
    }).length;

    return {
      title: document.title,
      path: window.location.pathname + window.location.search + window.location.hash,
      visibleButtonCount: visibleButtons.length,
      feedCards,
      videoCount: videos.length,
      activeVideoCount: activeVideos.length,
      audibleVideoCount: audibleVideos.length,
      blankVideoCount,
      clippedLabels,
      offscreenInteractive,
      bodyTextSample: document.body.innerText.slice(0, 500),
    };
  });
}

async function auditDevice(browser, device) {
  const context = await browser.newContext({
    viewport: device.viewport,
    isMobile: device.isMobile,
    hasTouch: device.hasTouch,
    userAgent: device.userAgent,
    deviceScaleFactor: device.name === "desktop" ? 1 : 2,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const badResponses = [];

  page.on("console", (message) => {
    if (message.type() !== "error") {
      return;
    }
    const text = message.text();
    if (!isIgnoredConsole(text)) {
      consoleErrors.push(text);
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("response", (response) => {
    const status = response.status();
    const url = response.url();
    const sameOrigin = url.startsWith(baseUrl);
    const isUsefulSurface = sameOrigin || /\/api\//.test(url);
    const expectedAuthOrMethod =
      (/\/api\/stripe\/payout-status/.test(url) && status === 401) ||
      (/\/api\/studio\/signed-battle-upload/.test(url) && [400, 401, 405].includes(status)) ||
      (isLocalDevBase && /\/api\/telemetry\/events/.test(url) && status === 404);

    if (isUsefulSurface && status >= 400 && !expectedAuthOrMethod) {
      badResponses.push(`${status} ${url}`);
    }
  });
  page.on("requestfailed", (request) => {
    const failure = request.failure();
    const url = request.url();
    if (/net::ERR_ABORTED/i.test(failure?.errorText || "")) {
      return;
    }
    if (/\/(api|assets|src)\//.test(url) || url.includes(baseUrl)) {
      failedRequests.push(`${request.method()} ${url} ${failure?.errorText || ""}`);
    }
  });

  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
  await waitForFeedCards(page);

  const actions = [];
  actions.push({ action: "initial", layout: await evaluateLayout(page) });

  const watchSelector = await clickFirstVisible(page, [
    'button:has-text("Watch battles")',
    'a:has-text("Battles")',
    'button:has-text("Battles")',
    '[href*="battles"]',
  ]);
  await waitForFeedCards(page);
  actions.push({ action: "open-battles", selector: watchSelector, layout: await evaluateLayout(page) });

  await page.mouse.wheel(0, Math.round(device.viewport.height * 0.9));
  await page.waitForTimeout(900);
  actions.push({ action: "scroll-feed", layout: await evaluateLayout(page) });

  const audioClicked = await clickFirstVisible(page, [
    ".taly-v2-sound-button",
    'button[aria-label*="sound" i]',
    ".battle-audio-button",
  ]);
  await page.waitForTimeout(900);
  const audioState = await page.evaluate(() => {
    const videos = Array.from(document.querySelectorAll('video[data-taly-sound-scope="battle"]'));
    return videos.map((video) => ({
      battleId: video.dataset.talyBattleId || "",
      side: video.dataset.talyVideoSide || "",
      active: video.dataset.talyVideoActive || "",
      muted: video.muted,
      volume: Number(video.volume || 0),
      paused: video.paused,
      currentTime: Number(video.currentTime || 0),
      loop: video.loop,
      preload: video.preload,
    }));
  });
  actions.push({ action: "toggle-audio", selector: audioClicked, audioState, layout: await evaluateLayout(page) });

  const sideClicked = await clickFirstVisible(page, [
    ".taly-v2-vote-buttons button:nth-child(2)",
    'button[aria-label="Swipe right"]',
    'button[aria-label="Swipe left"]',
    ".battle-swipe-controls button",
  ]);
  await page.waitForTimeout(900);
  actions.push({ action: "switch-side", selector: sideClicked, layout: await evaluateLayout(page) });

  const avatarState = await page.evaluate(() => {
    const visibleCards = Array.from(document.querySelectorAll("[data-battle-card-id], .taly-v2-card")).filter((card) => {
      const rect = card.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
    });
    const firstCard = visibleCards[0] || document.querySelector("[data-battle-card-id], .taly-v2-card");
    const avatars = firstCard
      ? Array.from(
          firstCard.querySelectorAll(
            ".feed-actions .profile-avatar, .vote-button .profile-avatar, .taly-v2-action-avatar .taly-v2-avatar, .taly-v2-vote-buttons .taly-v2-avatar",
          ),
        )
      : [];

    return {
      battleCardId: firstCard?.getAttribute("data-battle-card-id") || "",
      avatarCount: avatars.length,
      imageAvatarCount: avatars.filter((avatar) => avatar.tagName.toLowerCase() === "img" && avatar.getAttribute("src")).length,
      fallbackAvatarCount: avatars.filter((avatar) => avatar.tagName.toLowerCase() !== "img").length,
    };
  });
  actions.push({ action: "profile-avatars", avatarState, layout: await evaluateLayout(page) });

  const giftClicked = await clickFirstVisible(page, [
    'button[aria-label*="Send gift" i]',
    ".action-bubble.gift",
  ]);
  await page.waitForTimeout(700);
  const giftState = await page.evaluate(() => ({
    panelOpen: Boolean(document.querySelector(".feed-gift-panel, .taly-v2-gift-tray")),
    giftOptionCount: document.querySelectorAll(".taly-v2-gift-option").length,
    authRoute: window.location.pathname.includes("/auth/signin"),
    coinsRoute: window.location.pathname.includes("/coins") || window.location.hash.includes("coins"),
    statusText: document.body.innerText.slice(0, 500),
  }));
  actions.push({ action: "gift", selector: giftClicked, giftState, layout: await evaluateLayout(page) });

  await safeBackToHome(page);

  const shareClicked = await clickFirstVisible(page, [
    'button[aria-label="Share battle"]',
    'button[aria-label="Share"]',
    'button:has-text("Share")',
    ".profile-media-share-button",
    ".leaderboard-card-share-button",
  ]);
  await page.waitForTimeout(700);
  actions.push({
    action: "share",
    selector: shareClicked,
    modalOpen: (await page.locator('[role="dialog"], .taly-share-modal').count()) > 0,
    layout: await evaluateLayout(page),
  });
  await page.keyboard.press("Escape").catch(() => {});

  const voteClicked = await clickFirstVisible(page, [
    'button:has-text("Vote")',
    ".vote-button",
  ]);
  await page.waitForTimeout(700);
  actions.push({ action: "vote", selector: voteClicked, layout: await evaluateLayout(page) });

  await safeBackToHome(page);
  const uploadClicked = await clickButtonByLabel(page, /upload/i);
  await page.waitForTimeout(700);
  actions.push({ action: "upload-gate", clicked: uploadClicked, layout: await evaluateLayout(page) });

  await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(900);
  actions.push({ action: "auth-signin", layout: await evaluateLayout(page) });

  await page.goto(`${baseUrl}/creator-studio`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  actions.push({ action: "creator-studio", layout: await evaluateLayout(page) });

  for (const labelPattern of safeButtonLabels.slice(0, 4)) {
    await safeBackToHome(page);
    await clickButtonByLabel(page, labelPattern);
    await page.waitForTimeout(300);
  }

  const screenshotPath = `/tmp/taly-launch-${device.name}.png`;
  await page.screenshot({ path: screenshotPath, fullPage: false });

  await context.close();

  return {
    device: device.name,
    viewport: device.viewport,
    consoleErrors,
    pageErrors,
    failedRequests,
    badResponses,
    actions,
    screenshotPath,
  };
}

async function checkPublicApis() {
  const results = [];

  for (const check of publicApiChecks) {
    const url = `${baseUrl}${check.path}`;
    try {
      const response = await fetch(url, { method: "GET" });
      const body = await response.text();
      const isViteFallback = isLocalDevBase && response.status === 200 && /^(<!doctype html|import\s)/i.test(body.trim());
      results.push({
        path: check.path,
        status: response.status,
        ok: isViteFallback || check.okStatuses.includes(response.status),
        skipped: isViteFallback,
        sample: body.slice(0, 240),
      });
    } catch (error) {
      results.push({
        path: check.path,
        status: 0,
        ok: false,
        sample: error.message,
      });
    }
  }

  return results;
}

function summarizeFailures(deviceResult) {
  const failures = [];

  if (deviceResult.consoleErrors.length > 0) {
    failures.push(`${deviceResult.device}: console errors: ${deviceResult.consoleErrors.slice(0, 3).join(" | ")}`);
  }
  if (deviceResult.pageErrors.length > 0) {
    failures.push(`${deviceResult.device}: page errors: ${deviceResult.pageErrors.slice(0, 3).join(" | ")}`);
  }
  if (deviceResult.failedRequests.length > 0) {
    failures.push(`${deviceResult.device}: failed requests: ${deviceResult.failedRequests.slice(0, 3).join(" | ")}`);
  }
  if (deviceResult.badResponses.length > 0) {
    failures.push(`${deviceResult.device}: bad responses: ${deviceResult.badResponses.slice(0, 3).join(" | ")}`);
  }

  for (const action of deviceResult.actions) {
    const layout = action.layout;
    if (!layout) {
      continue;
    }
    if (layout.visibleButtonCount < 3) {
      failures.push(`${deviceResult.device}/${action.action}: too few visible controls (${layout.visibleButtonCount})`);
    }
    if (layout.clippedLabels.length > 0) {
      failures.push(`${deviceResult.device}/${action.action}: clipped text ${JSON.stringify(layout.clippedLabels.slice(0, 2))}`);
    }
    if (layout.offscreenInteractive.length > 0) {
      failures.push(`${deviceResult.device}/${action.action}: offscreen controls ${JSON.stringify(layout.offscreenInteractive.slice(0, 2))}`);
    }
    if (layout.audibleVideoCount > 1) {
      failures.push(`${deviceResult.device}/${action.action}: more than one audible video (${layout.audibleVideoCount})`);
    }
    if (action.action === "toggle-audio") {
      const audible = action.audioState.filter((video) => !video.paused && !video.muted && video.volume > 0);
      if (audible.length > 1) {
        failures.push(`${deviceResult.device}/toggle-audio: more than one audible battle video`);
      }
      const activeAudible = audible.filter((video) => video.active === "true");
      if (audible.length === 1 && activeAudible.length !== 1) {
        failures.push(`${deviceResult.device}/toggle-audio: audible video is not the active video`);
      }
      const nonLooping = action.audioState.filter((video) => !video.loop);
      if (nonLooping.length > 0) {
        failures.push(`${deviceResult.device}/toggle-audio: battle video not set to loop`);
      }
    }
    if (action.action === "profile-avatars") {
      const avatarState = action.avatarState || {};
      if (layout.feedCards > 0 && avatarState.avatarCount === 0) {
        failures.push(`${deviceResult.device}/profile-avatars: no video profile avatars found`);
      }
      if (avatarState.avatarCount > 0 && avatarState.imageAvatarCount < avatarState.avatarCount) {
        failures.push(
          `${deviceResult.device}/profile-avatars: ${avatarState.fallbackAvatarCount} video profile avatars rendered without image sources`,
        );
      }
    }
    if (action.action === "gift") {
      const giftState = action.giftState || {};
      const giftHandled = Boolean(
        action.selector &&
          (giftState.panelOpen ||
            giftState.authRoute ||
            giftState.coinsRoute ||
            /sign in|not enough coins|gift/i.test(giftState.statusText || "")),
      );

      if (!giftHandled) {
        failures.push(`${deviceResult.device}/gift: gift button did not open a gift, auth, or coins flow`);
      }
    }
  }

  return failures;
}

const browser = await chromium.launch({ headless: true });
const results = [];

try {
  for (const device of devices) {
    results.push(await auditDevice(browser, device));
  }
} finally {
  await browser.close();
}

const apiResults = await checkPublicApis();
const failures = [
  ...results.flatMap(summarizeFailures),
  ...apiResults.filter((result) => !result.ok).map((result) => `api ${result.path}: expected allowed status, got ${result.status} ${result.sample}`),
];

const report = {
  baseUrl,
  generatedAt: new Date().toISOString(),
  apiResults,
  results,
  failures,
};

console.log(JSON.stringify(report, null, 2));

if (failures.length > 0) {
  process.exitCode = 1;
}
