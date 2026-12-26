import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  retries: 0,
  timeout: 45000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4218/OneAlbum/",
    channel: process.env.CI ? undefined : "msedge",
    reducedMotion: "reduce",
  },
  webServer: {
    command: "node tests/serve.cjs",
    url: "http://127.0.0.1:4218/OneAlbum/",
    reuseExistingServer: !process.env.CI,
  },
});
