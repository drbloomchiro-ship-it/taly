import { chromium } from "playwright";

const baseUrl = process.env.TALY_AUDIT_BASE_URL || "http://127.0.0.1:5173";
const soundPreferenceKey = "taly-video-sound-on-v10";
const profileAvatarPath = "/brand/taly-icon-192.png";
const demoAvatarPaths = new Set([
  "/profile-avatars/cora-profile.jpeg",
  "/profile-avatars/cora-profile-v2.jpeg",
  "/profile-avatars/sagem-profile.jpeg",
  "/profile-avatars/sagem-profile-v2.jpeg",
  "/profile-avatars/taly-profile-video.jpeg",
]);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
});
await context.addInitScript(() => {
  window.localStorage.removeItem("taly-v2-local-votes");
  window.localStorage.removeItem("taly-v2-saved-battles");
});
const page = await context.newPage();
const actions = [];
const failures = [];

async function loadFeed() {
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
  await page.waitForFunction(() => Boolean(document.querySelector(".taly-v2-card")), null, { timeout: 12000 });
  await page.waitForTimeout(300);
}

async function firstVisible(selector) {
  const locators = page.locator(selector);
  const count = await locators.count();

  for (let index = 0; index < count; index += 1) {
    const locator = locators.nth(index);
    if (await locator.isVisible().catch(() => false)) {
      await locator.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
      return locator;
    }
  }

  return null;
}

async function readToast() {
  return page.locator(".taly-v2-toast").first().innerText({ timeout: 1200 }).catch(() => "");
}

function record(label, ok, details = {}) {
  actions.push({ label, ok, ...details });
  if (!ok) {
    failures.push(label);
  }
}

function parseCompactCount(text = "") {
  const match = String(text || "")
    .trim()
    .match(/^([\d.]+)\s*([KM])?$/i);

  if (!match) {
    return Number.NaN;
  }

  const value = Number(match[1]);
  const suffix = (match[2] || "").toUpperCase();

  if (!Number.isFinite(value)) {
    return Number.NaN;
  }

  if (suffix === "M") {
    return value * 1_000_000;
  }

  if (suffix === "K") {
    return value * 1_000;
  }

  return value;
}

async function clickAndVerify(label, selector, verify, readBefore = null) {
  await loadFeed();
  const locator = await firstVisible(selector);

  if (!locator) {
    record(label, false, { selector, reason: "button not found" });
    return;
  }

  const before = readBefore ? await readBefore(locator) : undefined;
  await locator.click({ timeout: 2200 });
  await page.waitForTimeout(700);

  const details = await verify(locator, before).catch((error) => ({ ok: false, reason: error.message }));
  record(label, Boolean(details.ok), { selector, ...details });
}

await loadFeed();
const avatarReport = await page.evaluate(() =>
  Array.from(document.querySelectorAll(".taly-v2-card")).map((card, index) => {
    const avatars = Array.from(card.querySelectorAll(".taly-v2-avatar"));
    const profileButtons = Array.from(card.querySelectorAll(".taly-v2-action-avatar"));
    const images = avatars.filter((avatar) => avatar.tagName.toLowerCase() === "img");
    const loadedImages = images.filter((image) => image.getAttribute("src") && (!image.complete || image.naturalWidth > 0));

    return {
      index,
      avatars: avatars.length,
      profileButtons: profileButtons.length,
      images: images.length,
      loadedImages: loadedImages.length,
    };
  }),
);
record("one profile avatar button on every video card", avatarReport.every((card) => card.profileButtons === 1 && card.avatars > 0 && card.images === card.avatars && card.loadedImages === card.images), {
  avatarReport,
});

const votingAvatarReport = await page.evaluate(({ profileAvatarPath, demoAvatarPaths }) =>
  Array.from(document.querySelectorAll(".taly-v2-card")).map((card, index) => {
    const imageSources = Array.from(
      card.querySelectorAll(".taly-v2-action-avatar img.taly-v2-avatar, .taly-v2-vote-buttons img.taly-v2-avatar"),
    ).map((image) => {
      try {
        return new URL(image.getAttribute("src") || "", window.location.href).pathname;
      } catch {
        return image.getAttribute("src") || "";
      }
    });
    const voteButtons = Array.from(card.querySelectorAll(".taly-v2-vote-buttons button"));
    const voteLabels = voteButtons.map((button) => button.getAttribute("aria-label") || "");
    const voteImageSources = voteButtons.map((button) => {
      const image = button.querySelector("img.taly-v2-avatar");
      if (!image) {
        return "";
      }

      try {
        return new URL(image.getAttribute("src") || "", window.location.href).href;
      } catch {
        return image.getAttribute("src") || "";
      }
    });
    const fallbackSources = imageSources.filter((src) => src.includes("/profile-avatars/"));
    const distinctVoteLabels = new Set(voteLabels).size === voteLabels.length;
    const demoSources = imageSources.filter((src) => demoAvatarPaths.includes(src));

    return {
      index,
      imageSources,
      fallbackSources,
      demoSources,
      voteLabels,
      voteImageSources,
      distinctVoteLabels,
      regularFallbacks: fallbackSources.filter((src) => src === profileAvatarPath).length,
    };
  }),
  { profileAvatarPath, demoAvatarPaths: Array.from(demoAvatarPaths) },
);
record(
  "video and vote avatar buttons use user pictures or TALY icon fallback",
  votingAvatarReport.every((card) =>
    card.distinctVoteLabels &&
    card.demoSources.length === 0 &&
    card.fallbackSources.every((src) => src === profileAvatarPath)
  ),
  { votingAvatarReport },
);

await clickAndVerify("vote button switches video side", ".taly-v2-vote-buttons button:nth-child(2)", async () => {
  const side = await page.locator(".taly-v2-card").first().getAttribute("data-side");
  return { ok: side === "B", side };
});

await clickAndVerify("sound toggle", ".taly-v2-sound-button", async () => {
  const preference = await page.evaluate((key) => window.localStorage.getItem(key), soundPreferenceKey);
  return { ok: preference === "off" || preference === "on", preference };
});

await clickAndVerify("profile action", ".taly-v2-action-avatar", async () => ({
  ok: (await page.locator(".taly-v2-profile-sheet").count()) > 0,
  profileSheetOpen: (await page.locator(".taly-v2-profile-sheet").count()) > 0,
}));

const profileSheetAvatarReport = await page.evaluate(({ profileAvatarPath, demoAvatarPaths }) => {
  const image = document.querySelector(".taly-v2-profile-panel > img.taly-v2-avatar");
  let pathname = "";

  if (image) {
    try {
      pathname = new URL(image.getAttribute("src") || "", window.location.href).pathname;
    } catch {
      pathname = image.getAttribute("src") || "";
    }
  }

  return {
    hasImage: Boolean(image),
    pathname,
    fallbackIsRegularProfile: !pathname.includes("/profile-avatars/") || pathname === profileAvatarPath,
    usesDemoProfile: demoAvatarPaths.includes(pathname),
  };
}, { profileAvatarPath, demoAvatarPaths: Array.from(demoAvatarPaths) });
record(
  "profile sheet uses regular profile picture",
  profileSheetAvatarReport.hasImage &&
    profileSheetAvatarReport.fallbackIsRegularProfile &&
    !profileSheetAvatarReport.usesDemoProfile,
  { profileSheetAvatarReport },
);

await clickAndVerify("vote action", '.taly-v2-actions button[aria-label^="Vote for"]', async () => {
  const toast = await readToast();
  return { ok: /vote/i.test(toast), toast };
});

await clickAndVerify("comment action", '.taly-v2-actions button[aria-label="Open comments"]', async () => {
  const panel = page.locator(".taly-v2-comments-panel").first();
  const panelOpen = await panel.isVisible({ timeout: 1200 }).catch(() => false);
  const panelText = panelOpen ? await panel.innerText({ timeout: 1200 }).catch(() => "") : "";
  return {
    ok: panelOpen && /comments/i.test(panelText) && /post/i.test(panelText),
    panelOpen,
    panelText,
  };
});

await loadFeed();
const giftButton = await firstVisible('.taly-v2-actions button[aria-label*="Send gift" i]');
if (!giftButton) {
  record("gift action", false, { selector: '.taly-v2-actions button[aria-label*="Send gift" i]', reason: "button not found" });
} else {
  const beforeText = await giftButton.innerText();
  await giftButton.click({ timeout: 2200 });
  await page.waitForSelector(".taly-v2-gift-tray .taly-v2-gift-option", { timeout: 2200 });
  const giftOption = page.locator(".taly-v2-gift-tray .taly-v2-gift-option").first();
  const optionLabel = await giftOption.getAttribute("aria-label");
  const optionCoinsText = await giftOption.locator("span").innerText();
  await giftOption.click({ timeout: 2200 });
  await page.waitForTimeout(700);

  const labelText = await giftButton.innerText();
  const beforeCount = parseCompactCount(beforeText);
  const afterCount = parseCompactCount(labelText);
  const optionCoins = parseCompactCount(optionCoinsText);
  const expectedMinimum = Number.isFinite(beforeCount) && Number.isFinite(optionCoins) ? beforeCount + optionCoins : Number.NaN;
  const countAdvanced = Number.isFinite(expectedMinimum) && Number.isFinite(afterCount) ? afterCount >= expectedMinimum : true;
  const toast = await readToast();

  const loggedOutGiftGate = /sign in to send gifts/i.test(toast);

  record("gift action", loggedOutGiftGate || (/gift|rose|star|fire|medal|trophy|present/i.test(toast) && countAdvanced), {
    selector: '.taly-v2-actions button[aria-label*="Send gift" i]',
    toast,
    beforeText,
    optionLabel,
    optionCoinsText,
    labelText,
    loggedOutGiftGate,
  });
}

await clickAndVerify("save action", '.taly-v2-actions button[aria-label="Save battle"]', async () => {
  const toast = await readToast();
  const unsaveVisible = (await page.locator('.taly-v2-actions button[aria-label="Unsave battle"]').count()) > 0;
  return { ok: unsaveVisible && /saved/i.test(toast), toast, unsaveVisible };
});

await clickAndVerify("share action", 'button[aria-label="Share battle"]', async () => {
  const toast = await readToast();
  const modalOpen = (await page.locator('[role="dialog"], .taly-share-modal').count()) > 0;
  return { ok: modalOpen || /share ready|link copied/i.test(toast), toast, modalOpen };
});

await clickAndVerify("hashtags action", '.taly-v2-actions button[aria-label="Hashtags"]', async () => {
  const toast = await readToast();
  return { ok: /hashtag|#/i.test(toast), toast };
});

await clickAndVerify("vote dock", '.taly-v2-vote-buttons button[aria-label^="Vote for"]', async () => {
  const toast = await readToast();
  return { ok: /vote/i.test(toast), toast };
});

await loadFeed();
const searchSelector = 'button[aria-label="Search"]';
const searchButton = await firstVisible(searchSelector);
if (!searchButton) {
  record("header search", false, { selector: searchSelector, reason: "button not found" });
} else {
  const clicked = await searchButton.click({ timeout: 2200, force: true, noWaitAfter: true }).then(() => true).catch(() => false);
  const searchDialog = page.getByRole("dialog", { name: /search taly battles/i }).first();
  const dialogOpened = await searchDialog.isVisible({ timeout: 1800 }).catch(() => false);
  if (dialogOpened) {
    await page.getByLabel(/search battles/i).fill("cora").catch(() => {});
    await page.keyboard.press("Enter").catch(() => {});
  }
  await page.waitForTimeout(700);
  const toast = await readToast();
  const searchHandled = dialogOpened && /battle found|no matching battle/i.test(toast);
  record("header search", searchHandled, {
    selector: searchSelector,
    toast,
    clicked: clicked || searchHandled,
    dialogOpened,
  });
}

await clickAndVerify("header ai", 'button[aria-label="TALY AI"]', async () => {
  const panelOpen = await page.locator(".taly-v2-ai-panel").isVisible({ timeout: 1800 }).catch(() => false);
  const inputVisible = await page.getByLabel(/ask taly ai/i).isVisible({ timeout: 1200 }).catch(() => false);
  return { ok: panelOpen && inputVisible, panelOpen, inputVisible };
});

await clickAndVerify("header menu", 'button[aria-label="Menu"]', async () => {
  const menuOpen = (await page.locator("#taly-v2-primary-menu").count()) > 0;
  return { ok: menuOpen, menuOpen };
});

await context.close();
await browser.close();

const report = {
  baseUrl,
  generatedAt: new Date().toISOString(),
  actions,
  failures,
};

console.log(JSON.stringify(report, null, 2));

if (failures.length > 0) {
  process.exitCode = 1;
}
