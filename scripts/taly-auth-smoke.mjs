import { chromium, devices } from "playwright";

const baseUrl = process.argv[2] || process.env.AUTH_SMOKE_BASE_URL || "http://127.0.0.1:4173";
const viewports = [
  ["iPhone mobile", devices["iPhone 14"]],
  ["iPad", devices["iPad Pro 11"]],
  ["desktop", { viewport: { width: 1440, height: 900 }, userAgent: "Mozilla/5.0 TALY desktop auth smoke" }],
];

async function runProviderSmoke(browser, label, provider) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });

  await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "networkidle" });
  const button = page.getByRole("button", { name: new RegExp(`Continue with ${label}`, "i") });
  await button.waitFor({ state: "visible", timeout: 10_000 });
  await button.click();
  await page.waitForURL((url) => url.hostname !== "127.0.0.1" || url.pathname !== "/auth/signin", { timeout: 15_000 });
  const redirectedUrl = page.url();
  const openedProvider =
    redirectedUrl.includes("accounts.google.com") ||
    redirectedUrl.includes("appleid.apple.com") ||
    redirectedUrl.includes("/auth/v1/authorize");

  await context.close();
  return {
    provider,
    openedProvider,
    redirectedUrl,
    consoleErrors: errors,
  };
}

async function runCallbackErrorSmoke(browser, label, provider) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "networkidle" });
  await page.evaluate((nextProvider) => window.localStorage.setItem("taly:last-oauth-provider", nextProvider), provider);
  await page.goto(`${baseUrl}/auth/callback?error=access_denied`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1_000);
  const bodyText = await page.locator("body").innerText({ timeout: 10_000 });
  await context.close();
  return {
    provider,
    cleanErrorShown:
      bodyText.includes(`${label} sign-in was canceled`) ||
      bodyText.includes(`${label} sign-in could not be completed. Please try again.`),
  };
}

const browser = await chromium.launch();
const results = [];

try {
  for (const [name, options] of viewports) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Continue with Google/i }).waitFor({ state: "visible", timeout: 10_000 });
    await page.getByRole("button", { name: /Continue with Apple/i }).waitFor({ state: "visible", timeout: 10_000 });
    results.push({ viewport: name, authScreenReady: true });
    await context.close();
  }

  results.push(await runProviderSmoke(browser, "Google", "google"));
  results.push(await runProviderSmoke(browser, "Apple", "apple"));
  results.push(await runCallbackErrorSmoke(browser, "Google", "google"));
  results.push(await runCallbackErrorSmoke(browser, "Apple", "apple"));
} finally {
  await browser.close();
}

console.log(JSON.stringify(results, null, 2));
