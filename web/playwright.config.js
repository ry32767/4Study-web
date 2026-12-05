import { defineConfig } from "@playwright/test";

const port = Number(process.env.FOUR_STUDY_UI_PORT ?? 5173);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error(
    "FOUR_STUDY_UI_PORT must be a localhost port from 1024 to 65535",
  );
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  workers: 2,
  testDir: "./tests",
  testMatch: "**/*.spec.js",
  use: {
    baseURL: url,
    browserName: "chromium",
    channel: process.platform === "win32" ? "msedge" : undefined,
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    env: { VITE_STUDY_MODE: "local", FOUR_STUDY_UI_TEST: "1" },
    url,
    reuseExistingServer: !process.env.CI,
  },
});
