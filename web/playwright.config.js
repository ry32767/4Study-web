import { defineConfig } from "@playwright/test";
export default defineConfig({
  workers: 2,
  testDir: "./tests",
  testMatch: "**/*.spec.js",
  use: {
    baseURL: "http://127.0.0.1:5173",
    browserName: "chromium",
    channel: process.platform === "win32" ? "msedge" : undefined,
  },
  webServer: {
    command: "npm run dev",
    env: { VITE_STUDY_MODE: "local", FOUR_STUDY_UI_TEST: "1" },
    url: "http://127.0.0.1:5173",
    reuseExistingServer: !process.env.CI,
  },
});
