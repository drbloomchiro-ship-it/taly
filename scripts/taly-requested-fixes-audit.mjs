import { chromium } from "playwright";

const baseUrl = process.env.TALY_AUDIT_BASE_URL || "http://127.0.0.1:5173";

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

async function waitForApp(page) {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(350);
}

async function firstVisible(page, selector) {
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

async function getVisibleHeaderLabels(page) {
  return await page.evaluate(() => {
    const header = Array.from(document.querySelectorAll(".app-header")).find((node) => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
    });

    if (!header) {
      return [];
    }

    return Array.from(header.querySelectorAll("button, a"))
      .filter((node) => {
        const rect = node.getBoundingClientRect();
        const style = window.getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      })
      .map((node) => (node.getAttribute("aria-label") || node.textContent || "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
  });
}

async function auditBattles(page) {
  await page.goto(`${baseUrl}/battles`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  await page.waitForSelector(".taly-v2-card", { timeout: 15000 });

  const giftButton = await firstVisible(page, '.taly-v2-actions button[aria-label*="Send gift" i]');
  if (!giftButton) {
    return { ok: false, reason: "gift button missing" };
  }
  await giftButton.click({ timeout: 3000 });
  await page.waitForSelector(".taly-v2-gift-tray", { timeout: 5000 });
  const giftState = await page.evaluate(() => {
    const panel = document.querySelector(".taly-v2-gift-tray");
    const list = document.querySelector(".taly-v2-gift-list");
    const options = Array.from(document.querySelectorAll(".taly-v2-gift-option"));
    const optionRects = options.map((node) => {
      const rect = node.getBoundingClientRect();
      return { top: Math.round(rect.top), bottom: Math.round(rect.bottom), width: Math.round(rect.width), height: Math.round(rect.height) };
    });
    const panelRect = panel?.getBoundingClientRect();
    const listStyle = list ? window.getComputedStyle(list) : null;
    return {
      visible: Boolean(panelRect && panelRect.width > 180 && panelRect.height > 260),
      width: Math.round(panelRect?.width || 0),
      height: Math.round(panelRect?.height || 0),
      optionCount: options.length,
      text: panel?.textContent?.replace(/\s+/g, " ").trim() || "",
      gridTemplateColumns: listStyle?.gridTemplateColumns || "",
      verticalRows: optionRects.length >= 2 ? optionRects[1].top > optionRects[0].top + 18 : false,
      optionRects,
    };
  });

  const commentButton = await firstVisible(page, '.taly-v2-actions button[aria-label="Open comments"]');
  if (!commentButton) {
    return { ok: false, giftState, reason: "comment button missing" };
  }
  await commentButton.click({ timeout: 3000 });
  await page.waitForSelector(".taly-v2-comments-panel", { timeout: 5000 });
  const commentState = await page.evaluate(() => {
    const panel = document.querySelector(".taly-v2-comments-panel");
    const rect = panel?.getBoundingClientRect();
    return {
      visible: Boolean(rect && rect.width > 220 && rect.height > 180),
      width: Math.round(rect?.width || 0),
      height: Math.round(rect?.height || 0),
      hasTextarea: Boolean(panel?.querySelector("textarea")),
      hasClose: Boolean(Array.from(panel?.querySelectorAll("button") || []).some((button) => /close/i.test(button.textContent || ""))),
      text: panel?.textContent?.replace(/\s+/g, " ").trim() || "",
    };
  });

  return {
    ok:
      giftState.visible &&
      giftState.optionCount >= 6 &&
      giftState.verticalRows &&
      /send gift/i.test(giftState.text) &&
      /balance/i.test(giftState.text) &&
      commentState.visible &&
      commentState.hasTextarea &&
      commentState.hasClose &&
      /comments/i.test(commentState.text) &&
      /no comments yet/i.test(commentState.text),
    giftState,
    commentState,
  };
}

async function auditLeaderboards(page) {
  await page.goto(`${baseUrl}/leaderboards?commentSmoke=1`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  await page.waitForSelector(".leaderboard-ranked-list-board .leaderboard-ranked-row", { timeout: 15000 });

  const leaderboardState = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll(".leaderboard-ranked-list-board .leaderboard-ranked-row"));
    const avatars = rows
      .map((row) => row.querySelector(".leaderboard-ranked-visual.kind-creator .profile-avatar"))
      .filter(Boolean);
    const avatarStates = avatars.map((avatar) => {
      const rect = avatar.getBoundingClientRect();
      const style = window.getComputedStyle(avatar);
      const isImage = avatar.tagName.toLowerCase() === "img";
      return {
        tag: avatar.tagName.toLowerCase(),
        src: avatar.getAttribute("src") || "",
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        objectFit: style.objectFit,
        loaded: !isImage || (avatar.complete && avatar.naturalWidth > 0 && avatar.naturalHeight > 0),
      };
    });
    const visibleCrowns = Array.from(document.querySelectorAll(".leaderboard-ranked-list-board .leaderboard-rank-crown")).filter((node) => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity || 1) !== 0;
    });
    return {
      rowCount: rows.length,
      avatarStates,
      visibleCrowns: visibleCrowns.length,
    };
  });

  return {
    ok:
      leaderboardState.rowCount > 0 &&
      leaderboardState.avatarStates.length > 0 &&
      leaderboardState.avatarStates.every((avatar) => avatar.width >= 48 && avatar.height >= 48 && avatar.objectFit === "cover" && avatar.loaded) &&
      leaderboardState.visibleCrowns === 0,
    leaderboardState,
  };
}

async function auditCreatorHeader(page) {
  await page.goto(`${baseUrl}/battles`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll(".app-header")).some((node) => {
        const rect = node.getBoundingClientRect();
        const style = window.getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      }),
    null,
    { timeout: 15000 },
  );
  const battlesHeader = await getVisibleHeaderLabels(page);

  await page.goto(`${baseUrl}/creator-studio`, { waitUntil: "domcontentloaded" });
  await waitForApp(page);
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll(".app-header")).some((node) => {
        const rect = node.getBoundingClientRect();
        const style = window.getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      }),
    null,
    { timeout: 15000 },
  );
  const studioHeader = await getVisibleHeaderLabels(page);
  const studioHeaderState = await page.evaluate(() => {
    const header = Array.from(document.querySelectorAll(".app-header")).find((node) => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
    });
    const menu = header?.querySelector('button[aria-label="Menu"]');
    const menuRect = menu?.getBoundingClientRect();
    const headerRect = header?.getBoundingClientRect();
    return {
      menuVisible: Boolean(menuRect && menuRect.width > 24 && menuRect.height > 24),
      headerWidth: Math.round(headerRect?.width || 0),
      headerHeight: Math.round(headerRect?.height || 0),
    };
  });

  const required = ["Menu", "Home", "Battles", "Create", "Leaderboard", "Search", "Notifications", "TALY AI"];
  const battlesCore = battlesHeader.filter((label) => required.includes(label));
  const studioCore = studioHeader.filter((label) => required.includes(label));

  return {
    ok: required.every((label) => battlesCore.includes(label) && studioCore.includes(label)) && studioHeaderState.menuVisible,
    battlesHeader,
    studioHeader,
    studioHeaderState,
  };
}

async function auditDevice(browser, device) {
  const context = await browser.newContext({
    viewport: device.viewport,
    isMobile: device.isMobile,
    hasTouch: device.hasTouch,
    userAgent: device.userAgent,
    deviceScaleFactor: device.name === "desktop" ? 1 : 2,
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !/Failed to load resource/i.test(message.text())) {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const results = {
    battles: await auditBattles(page),
    leaderboards: await auditLeaderboards(page),
    creatorHeader: await auditCreatorHeader(page),
  };

  const screenshotPath = `/tmp/taly-requested-${device.name}.png`;
  await page.screenshot({ path: screenshotPath, fullPage: false }).catch(() => {});
  await context.close();

  return {
    device: device.name,
    viewport: device.viewport,
    consoleErrors,
    pageErrors,
    screenshotPath,
    results,
  };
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

const failures = [];
for (const result of results) {
  if (result.consoleErrors.length) {
    failures.push(`${result.device}: console errors: ${result.consoleErrors.slice(0, 3).join(" | ")}`);
  }
  if (result.pageErrors.length) {
    failures.push(`${result.device}: page errors: ${result.pageErrors.slice(0, 3).join(" | ")}`);
  }
  for (const [name, check] of Object.entries(result.results)) {
    if (!check.ok) {
      failures.push(`${result.device}/${name}: ${check.reason || "check failed"}`);
    }
  }
}

console.log(JSON.stringify({ baseUrl, generatedAt: new Date().toISOString(), results, failures }, null, 2));

if (failures.length) {
  process.exitCode = 1;
}
