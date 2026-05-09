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

const failures = [];
const results = [];

function fail(label, details) {
  failures.push({ label, ...details });
}

function isIgnoredConsole(text) {
  return /favicon|ResizeObserver loop|WebSocket connection to 'ws:\/\/127\.0\.0\.1:5173\//i.test(text);
}

async function waitForFeed(page) {
  await page.goto(`${baseUrl}/battles`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => Boolean(document.querySelector(".taly-v2-card")), null, { timeout: 15000 });
  await page.waitForTimeout(400);
}

async function checkGuestMenu(page, deviceName) {
  await waitForFeed(page);
  const menuButton = page.getByRole("button", { name: /guest menu|sign in|profile/i }).first();
  await menuButton.click({ timeout: 3000 });
  await page.waitForTimeout(300);

  const state = await page.evaluate(() => {
    const profileButton = document.querySelector(".profile-menu-button");
    const menuTop = document.querySelector(".taly-v2-account-menu-top");
    return {
      profileButtonLabel: profileButton?.getAttribute("aria-label") || "",
      profileButtonImages: profileButton?.querySelectorAll("img").length || 0,
      profileButtonGuestIcon: Boolean(profileButton?.querySelector(".taly-v2-account-avatar-guest, .profile-menu-icon-shell")),
      menuTopImages: menuTop?.querySelectorAll("img").length || 0,
      menuTopGuestIcon: Boolean(menuTop?.querySelector(".taly-v2-account-avatar-guest, .profile-menu-icon-shell")),
      menuText: document.body.innerText,
    };
  });

  if (state.profileButtonImages > 0 || !state.profileButtonGuestIcon) {
    fail(`${deviceName}: logged-out profile button uses avatar image`, state);
  }
  if (state.menuTopImages > 0 || !state.menuTopGuestIcon || !/sign in to personalize/i.test(state.menuText)) {
    fail(`${deviceName}: logged-out menu top uses wrong identity UI`, state);
  }

  return state;
}

async function checkAuthLayout(page, deviceName) {
  await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);

  const layout = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const controls = Array.from(document.querySelectorAll("button, input, a"))
      .filter((node) => {
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      })
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          text: (node.textContent || node.getAttribute("aria-label") || node.getAttribute("placeholder") || "").replace(/\s+/g, " ").trim(),
          tag: node.tagName.toLowerCase(),
          left: Math.round(rect.left),
          top: Math.round(rect.top),
          right: Math.round(rect.right),
          bottom: Math.round(rect.bottom),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          scrollWidth: node.scrollWidth,
          scrollHeight: node.scrollHeight,
        };
      });

    return {
      path: location.pathname,
      hasGoogle: /continue with google/i.test(document.body.innerText),
      hasApple: /continue with apple/i.test(document.body.innerText),
      hasEmail: /or use email/i.test(document.body.innerText),
      clipped: controls.filter((item) => item.scrollWidth > item.width + 4 || item.scrollHeight > item.height + 4),
      offscreen: controls.filter((item) => item.left < -2 || item.right > vw + 2 || item.top < -2 || item.bottom > vh + 240),
    };
  });

  if (!layout.hasGoogle || !layout.hasApple || !layout.hasEmail) {
    fail(`${deviceName}: auth providers or email form missing`, layout);
  }
  if (layout.clipped.length || layout.offscreen.length) {
    fail(`${deviceName}: auth layout clipped/offscreen`, layout);
  }

  return layout;
}

async function checkOAuthProvider(browser, provider) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  let authorizeUrl = "";
  await page.route("**/auth/v1/authorize**", async (route) => {
    authorizeUrl = route.request().url();
    await route.fulfill({ status: 204, body: "" });
  });
  await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.getByRole("button", { name: new RegExp(`continue with ${provider}`, "i") }).click({ timeout: 3000 });
  await page.waitForTimeout(1500);

  const url = authorizeUrl || page.url();
  const parsed = new URL(url);
  const ok =
    parsed.hostname.endsWith("supabase.co") &&
    parsed.pathname.includes("/auth/v1/authorize") &&
    parsed.searchParams.get("provider") === provider.toLowerCase() &&
    parsed.searchParams.get("redirect_to") === "https://www.talyvote.com/auth/callback";

  if (!ok) {
    fail(`oauth ${provider}: did not produce valid authorize redirect`, { url });
  }
  await context.close();
  return { provider, ok, url };
}

const browser = await chromium.launch({ headless: true });

for (const device of devices) {
  const context = await browser.newContext(device);
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !isIgnoredConsole(message.text())) {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const guestMenu = await checkGuestMenu(page, device.name);
  const authLayout = await checkAuthLayout(page, device.name);

  if (consoleErrors.length) {
    fail(`${device.name}: console errors`, { consoleErrors });
  }
  if (pageErrors.length) {
    fail(`${device.name}: page errors`, { pageErrors });
  }

  results.push({ device: device.name, guestMenu, authLayout, consoleErrors, pageErrors });
  await context.close();
}

results.push({ oauth: await checkOAuthProvider(browser, "Google") });
results.push({ oauth: await checkOAuthProvider(browser, "Apple") });

await browser.close();

const report = { baseUrl, generatedAt: new Date().toISOString(), results, failures };
console.log(JSON.stringify(report, null, 2));

if (failures.length) {
  process.exitCode = 1;
}
