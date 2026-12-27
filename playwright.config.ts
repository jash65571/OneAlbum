import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  retries: 0,
  timeout: 45000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4218/OneAlbum/",
    channel:
      process.env.ALBUMDAYS_CHROME === "1"
        ? "chrome"
        : process.platform === "win32"
          ? "msedge"
          : undefined,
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
