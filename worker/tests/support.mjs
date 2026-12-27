import { chromium } from "@playwright/test";
export const origin = "http://localhost:8787";
export const launch = () =>
  chromium.launch(
    process.env.ALBUMDAYS_CHROME === "1"
      ? { channel: "chrome" }
      : process.platform === "win32"
        ? { channel: "msedge" }
        : {},
  );
export async function device(browser, options = {}) {
  const context = await browser.newContext(options),
    page = await context.newPage(),
    cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
        ctap2Version: "ctap2_1",
      },
    },
  );
  return { page, context, cdp, authenticatorId };
}
export async function enroll(page, recovery) {
  await page.goto(origin + "/api/test");
  return page.evaluate(async (recovery) => {
    const headers = {
      "Content-Type": "application/json",
      "X-AlbumDays": "1",
      ...(recovery ? { "X-AlbumDays-Recovery": recovery } : {}),
    };
    const r = await fetch("/api/auth/passkey/generate-register-options", {
      headers,
    });
    if (!r.ok) return r.status;
    const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(
      await r.json(),
    );
    const credential = await navigator.credentials.create({ publicKey });
    const result = await fetch("/api/auth/passkey/verify-registration", {
      headers,
      method: "POST",
      body: JSON.stringify({
        response: credential.toJSON(),
        createSession: true,
      }),
    });
    return result.status;
  }, recovery);
}
export async function request(page, route, data, extra = {}) {
  return page.evaluate(
    async ({ route, data, extra }) => {
      const r = await fetch("/api/" + route, {
        headers: {
          "Content-Type": "application/json",
          "X-AlbumDays": "1",
          ...extra,
        },
        method: data === undefined ? "GET" : "POST",
        body: JSON.stringify(data),
      });
      return { status: r.status, body: await r.json() };
    },
    { route, data, extra },
  );
}
