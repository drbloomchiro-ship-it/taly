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

const testSession = {
  access_token: "stripe-audit-access-token",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: "stripe-audit-refresh-token",
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email: "stripe-audit@taly.test",
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { name: "Stripe Audit" },
  },
};

function buildSupabaseStubSource(session) {
  return `
    (() => {
      const session = ${JSON.stringify(session)};
      const ok = { data: null, error: null };
      window.localStorage.setItem("taly-auth-v1", "signed-in");
      window.localStorage.setItem("taly-preview-account-v1", JSON.stringify({
        displayName: "Stripe Audit",
        handle: "@stripeaudit",
        email: session.user.email,
        avatar: "/brand/taly-icon-192.png"
      }));
      const makeChain = () => {
        const chain = new Proxy(function () {}, {
          get(_target, prop) {
            if (prop === "then") return (resolve) => Promise.resolve(ok).then(resolve);
            if (prop === "catch") return Promise.resolve(ok).catch.bind(Promise.resolve(ok));
            if (prop === "finally") return Promise.resolve(ok).finally.bind(Promise.resolve(ok));
            if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(ok);
            if (prop === "select" || prop === "eq" || prop === "neq" || prop === "in" || prop === "order" || prop === "limit" || prop === "range" || prop === "match" || prop === "is" || prop === "gte" || prop === "lte" || prop === "insert" || prop === "update" || prop === "upsert" || prop === "delete") return () => chain;
            return () => chain;
          },
          apply() {
            return chain;
          },
        });
        return chain;
      };

      globalThis.__talySupabaseClient = {
        auth: {
          getSession: async () => ({ data: { session }, error: null }),
          getUser: async () => ({ data: { user: session.user }, error: null }),
          refreshSession: async () => ({ data: { session }, error: null }),
          signOut: async () => ({ error: null }),
          onAuthStateChange: (callback) => {
            setTimeout(() => callback("SIGNED_IN", session), 30);
            return { data: { subscription: { unsubscribe() {} } } };
          },
        },
        from: () => makeChain(),
        rpc: async () => ok,
        channel: () => ({
          on() { return this; },
          subscribe(callback) {
            setTimeout(() => callback?.("SUBSCRIBED"), 0);
            return this;
          },
          unsubscribe() {},
        }),
        removeChannel: async () => "ok",
        storage: {
          from: () => ({
            upload: async () => ok,
            getPublicUrl: () => ({ data: { publicUrl: "" } }),
            createSignedUrl: async () => ({ data: { signedUrl: "" }, error: null }),
          }),
        },
      };
      globalThis.__talySupabaseClientPkceNoUrlSessionV2 = globalThis.__talySupabaseClient;
    })();
  `;
}

async function installRoutes(page, deviceName, flow) {
  const apiHits = [];
  page.__talyStripeAuditApiHits = apiHits;
  await page.addInitScript(buildSupabaseStubSource(testSession));
  const context = page.context();
  await context.route("**/api/legal/current**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        current_documents: [],
        acceptance_required: false,
        latest_acceptance: { user_id: testSession.user.id },
      }),
    });
  });
  await context.route("**/api/stripe/checkout-coins**", async (route) => {
    const request = route.request();
    const body = request.postDataJSON();
    apiHits.push({ endpoint: "checkout-coins", body });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        session_id: `cs_test_${deviceName}_${flow}_coins`,
        checkout_url: `https://checkout.stripe.com/c/pay/cs_test_${deviceName}_${flow}_coins#fidkdWxOYHwnPyd1blpxYHZxWjA0`,
        received_pack_id: body?.packId || "",
      }),
    });
  });
  await context.route("**/api/stripe/create-checkout-session**", async (route) => {
    const request = route.request();
    const body = request.postDataJSON();
    apiHits.push({ endpoint: "create-checkout-session", body });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        session_id: `cs_test_${deviceName}_${flow}_plan`,
        url: `https://checkout.stripe.com/c/pay/cs_test_${deviceName}_${flow}_plan#fidkdWxOYHwnPyd1blpxYHZxWjA0`,
        received_plan_key: body?.planKey || "",
      }),
    });
  });
  await context.route("https://checkout.stripe.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>Stripe checkout audit</title><h1>Stripe checkout audit</h1>",
    });
  });
}

async function firstVisible(page, selector) {
  const locators = page.locator(selector);
  const count = await locators.count();
  for (let index = 0; index < count; index += 1) {
    const locator = locators.nth(index);
    if (await locator.isVisible().catch(() => false)) {
      await locator.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
      return locator;
    }
  }

  return null;
}

async function clickFirstVisible(page, selectors, label) {
  for (const selector of selectors) {
    const locator = await firstVisible(page, selector);
    if (!locator) {
      continue;
    }

    await locator.click({ timeout: 5000 });
    return { ok: true, selector };
  }

  throw new Error(`Unable to find a visible ${label} button.`);
}

async function runFlow(browser, device, flow) {
  const context = await browser.newContext(device);
  const page = await context.newPage();
  const consoleMessages = [];
  await installRoutes(page, device.name, flow);

  const popups = [];
  let stripePopupUrl = "";
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) {
      consoleMessages.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("popup", (popup) => {
    popups.push(popup.url());
    popup.waitForURL((url) => url.hostname === "checkout.stripe.com", { timeout: 7000 })
      .then(() => {
        stripePopupUrl = popup.url();
      })
      .catch(() => {
        stripePopupUrl = popup.url();
      });
  });

  if (flow === "coins") {
    await page.goto(`${baseUrl}/coins`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.waitForFunction(() => window.localStorage.getItem("taly-auth-v1") === "signed-in", null, { timeout: 10000 });
    await page.waitForFunction(
      (selectorText) =>
        Array.from(document.querySelectorAll("button")).some(
          (button) => new RegExp(selectorText, "i").test(button.textContent || "") && !button.disabled,
        ),
      "buy 100 coins",
      { timeout: 10000 },
    );
    await clickFirstVisible(page, ['button:has-text("Buy 100 Coins")'], "coins checkout");
  } else {
    await page.goto(`${baseUrl}/plans`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.waitForFunction(() => window.localStorage.getItem("taly-auth-v1") === "signed-in", null, { timeout: 10000 });
    await page.waitForFunction(
      (selectorText) =>
        Array.from(document.querySelectorAll("button")).some(
          (button) => new RegExp(selectorText, "i").test(button.textContent || "") && !button.disabled,
        ),
      "unlock elite|upgrade to elite",
      { timeout: 10000 },
    );
    await clickFirstVisible(page, ['button:has-text("Unlock Elite")', 'button:has-text("Upgrade to Elite")'], "plan checkout");
  }

  await page.waitForURL((url) => url.hostname === "checkout.stripe.com", { timeout: 7000 }).catch(() => {});
  await page.waitForTimeout(700);
  const finalUrl = page.url();
  const popupStripeOpened = stripePopupUrl.startsWith("https://checkout.stripe.com/");
  const pageState = finalUrl.startsWith("http")
    ? await page.evaluate(() => ({
        path: location.pathname,
        statusText: document.body.innerText.slice(0, 1000),
        signedIn: window.localStorage.getItem("taly-auth-v1"),
      })).catch(() => null)
    : null;
  const ok = finalUrl.startsWith("https://checkout.stripe.com/") || popupStripeOpened;
  await context.close();

  return {
    device: device.name,
    flow,
    ok,
    finalUrl,
    stripePopupUrl,
    popups,
    apiHits: page.__talyStripeAuditApiHits || [],
    consoleMessages,
    pageState,
  };
}

const browser = await chromium.launch({ headless: true });
const results = [];
const failures = [];

for (const device of devices) {
  for (const flow of ["coins", "plans"]) {
    const result = await runFlow(browser, device, flow);
    results.push(result);
    if (!result.ok) {
      failures.push(result);
    }
  }
}

await browser.close();

console.log(JSON.stringify({ baseUrl, generatedAt: new Date().toISOString(), results, failures }, null, 2));

if (failures.length) {
  process.exitCode = 1;
}
