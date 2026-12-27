import { defineConfig } from "@playwright/test";
// A branded channel is only valid for Chromium. Browser projects keep the
// selection identical in the CLI process and all Playwright workers.
const channel =
  process.env.ALBUMDAYS_CHROME === "1"
    ? "chrome"
    : process.platform === "win32"
      ? "msedge"
      : undefined;
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  projects: [
    { name: "chromium", use: { browserName: "chromium", channel } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  retries: 0,
  timeout: 45000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4218/OneAlbum/",
    launchOptions: {
      // Capture the actual file for byte comparisons even when Firefox on
      // Windows would open the saved WebP in a separate preview tab.
      firefoxUserPrefs: {
        "browser.download.viewableInternally.enabledTypes": "",
      },
    },
    reducedMotion: "reduce",
  },
  webServer: {
    command: "node tests/serve.cjs",
    url: "http://127.0.0.1:4218/OneAlbum/",
    reuseExistingServer: !process.env.CI,
  },
});
