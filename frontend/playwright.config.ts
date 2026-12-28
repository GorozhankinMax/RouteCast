import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:5180";
const server = "http://127.0.0.1:8010";
export default defineConfig({
  testDir: "./e2e",
  testIgnore: process.env.LIVE_TEST ? [] : ["**/live.spec.ts"],
  expect: { timeout: 6000 },
  timeout: 65000,
  workers: 1,
  webServer: [
    {
      command:
        (process.platform === "win32"
          ? "..\\.venv\\Scripts\\python.exe"
          : "../.venv/bin/python") +
        " manage.py runserver 127.0.0.1:8010 --noreload",
      cwd: "../backend",
      env: {
        CORS_ORIGINS: baseURL,
        ...(process.env.LIVE_TEST ? {} : { TOMTOM_API_KEY: "" }),
      },
      url: server + "/api/health/",
    },
    {
      command: "npm run dev -- --port 5180 --bypass-lock",
      env: { VITE_API_BASE_URL: server },
      url: baseURL,
    },
  ],
  use: {
    baseURL,
    channel: process.env.CI ? undefined : "chrome",
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
});
