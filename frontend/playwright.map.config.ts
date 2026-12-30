import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
export default defineConfig({
  ...base,
  testDir: "./map-tests",
  use: {
    baseURL: base.use?.baseURL,
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  },
});
