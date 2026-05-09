import { chromium } from "playwright";

const baseUrl = process.env.TALY_AUDIT_BASE_URL || "https://www.talyvote.com";

const providers = ["Google", "Apple"];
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
const results = [];
const failures = [];

const browser = await chromium.launch({ headless: true });

for (const device of devices) {
  for (const provider of providers) {
    const context = await browser.newContext(device);
    const page = await context.newPage();
    const consoleErrors = [];
    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });

    await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    const startedAt = Date.now();
    await page.getByRole("button", { name: new RegExp(`continue with ${provider}`, "i") }).click({ timeout: 3000 });

    await page
      .waitForURL((url) => url.hostname.includes("supabase.co") || url.hostname.includes(provider.toLowerCase()), {
        timeout: 7000,
      })
      .catch(() => {});

    const elapsedMs = Date.now() - startedAt;
    const finalUrl = page.url();
    const ok =
      elapsedMs < 7000 &&
      (finalUrl.includes("/auth/v1/authorize") ||
        finalUrl.includes("accounts.google.com") ||
        finalUrl.includes("appleid.apple.com"));

    const result = { device: device.name, provider, ok, elapsedMs, finalUrl, consoleErrors };
    results.push(result);
    if (!ok) {
      failures.push(result);
    }
    await context.close();
  }
}

await browser.close();

console.log(JSON.stringify({ baseUrl, generatedAt: new Date().toISOString(), results, failures }, null, 2));

if (failures.length) {
  process.exitCode = 1;
}
