import { chromium, webkit, devices } from "playwright";

const baseUrl = "http://127.0.0.1:5173/auth/signin";
const providers = [
  { label: "Google", expected: ["google", "accounts.google.com", "supabase.co/auth/v1/authorize"] },
  { label: "Apple", expected: ["apple", "appleid.apple.com", "supabase.co/auth/v1/authorize"] },
];

async function runProviderCheck(browserType, contextOptions, browserLabel, provider) {
  const browser = await browserType.launch({ headless: true });
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const logs = [];
  const errors = [];
  const providerRequests = [];

  page.on("console", (message) => {
    logs.push(message.text());
  });
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  page.on("request", (request) => {
    const url = request.url();
    if (provider.expected.some((part) => url.toLowerCase().includes(part))) {
      providerRequests.push(url);
    }
  });

  try {
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: `Continue with ${provider.label}` }).click({ noWaitAfter: true });
    await page.waitForURL(
      (url) => {
        const value = url.toString().toLowerCase();
        return !value.startsWith("http://127.0.0.1:5173") && provider.expected.some((part) => value.includes(part));
      },
      { timeout: 12_000, waitUntil: "commit" },
    );

    return {
      browser: browserLabel,
      provider: provider.label,
      ok: true,
      url: page.url().replace(/([?&](?:code|token|access_token|refresh_token|id_token)=)[^&#]+/gi, "$1[redacted]"),
      authLogs: logs.filter((line) => line.includes("[TALY_AUTH_DEBUG]")),
      providerRequests,
      errors,
    };
  } catch (error) {
    const stuckText = await page.locator("text=/Opening (Google|Apple)/").count().catch(() => 0);
    const openedProvider = providerRequests.length > 0;
    return {
      browser: browserLabel,
      provider: provider.label,
      ok: openedProvider && stuckText === 0,
      url: page.url(),
      stuckOpeningTextCount: stuckText,
      message: error instanceof Error ? error.message : String(error),
      authLogs: logs.filter((line) => line.includes("[TALY_AUTH_DEBUG]")),
      providerRequests,
      errors,
    };
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

const matrix = [
  { browserType: chromium, contextOptions: {}, browserLabel: "desktop-chrome" },
  { browserType: chromium, contextOptions: devices["iPhone 15 Pro"], browserLabel: "mobile-chrome-emulated" },
  { browserType: webkit, contextOptions: devices["iPhone 15 Pro"], browserLabel: "mobile-safari-webkit" },
];

const results = [];
for (const item of matrix) {
  for (const provider of providers) {
    results.push(await runProviderCheck(item.browserType, item.contextOptions, item.browserLabel, provider));
  }
}

console.log(JSON.stringify(results, null, 2));

if (results.some((result) => !result.ok)) {
  process.exitCode = 1;
}
