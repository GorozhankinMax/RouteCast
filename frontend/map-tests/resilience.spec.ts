import {
  test,
  expect,
  type Page,
  chromium,
  firefox,
  webkit,
} from "@playwright/test";
const canvas = "canvas.maplibregl-canvas";
const chrome = process.env.CI ? undefined : "chrome";
const software = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
];
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function analyze(page: Page) {
  await button(page, "Try an example").click();
  await expect(page.locator(".card")).toHaveCount(3);
  await expect(page.getByText("Recommended")).toBeVisible();
  await expect(page.getByLabel("Forecast hour")).toBeVisible({
    timeout: 15000,
  });
}
async function checkMap(page: Page) {
  const map = page.locator(canvas);
  await expect(map).toHaveCount(1);
  await expect(page.locator("[data-map-error]")).toHaveCount(0);
  await expect(async () => {
    await map.click({ position: { x: 425, y: 369 }, timeout: 1300 });
    await expect(page.getByLabel("Checkpoint details")).toBeVisible({
      timeout: 800,
    });
  }).toPass({ timeout: 18000 });
  await button(page, "Close details").click();
}
async function diagnostics(page: Page) {
  return page.locator(canvas).evaluate((c: HTMLCanvasElement) => {
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return [
      gl.getParameter(gl.VERSION),
      ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unreported",
    ];
  });
}
for (const { name, engine, channel, args } of [
  { name: "Chrome", engine: chromium, channel: chrome, args: [] },
  {
    name: "Chrome GPU disabled",
    engine: chromium,
    channel: chrome,
    args: ["--disable-gpu"],
  },
  {
    name: "Chromium software",
    engine: chromium,
    channel: undefined,
    args: software,
  },
  { name: "Firefox", engine: firefox, channel: undefined, args: [] },
  { name: "WebKit", engine: webkit, channel: undefined, args: [] },
]) {
  test(name, async ({ baseURL }) => {
    const browser = await engine.launch({ channel, args });
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(baseURL!);
      await analyze(page);
      await checkMap(page);
      console.log(name, browser.version(), await diagnostics(page));
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  });
}
test("WebGL blocked: 2D map renders routes, checkpoints and forecast", async ({
  baseURL,
}) => {
  const b = await chromium.launch({
    channel: chrome,
    args: ["--disable-webgl"],
  });
  try {
    const page = await b.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(baseURL!);
    await expect(page.locator(".leaflet-tile-loaded").first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator(canvas)).toHaveCount(0);
    await expect(page.locator("[data-map-error]")).toHaveCount(0);
    await analyze(page);
    await page.locator(".card").first().click();
    await expect(page.locator(".active .card")).toContainText("Route 1");
    await button(page, "Toggle trip panel").click();
    await expect(page.locator(".alternative")).toHaveCount(2);
    const cells = page.locator(".weather-cell");
    await expect(cells.first()).toBeAttached();
    const shades = () =>
      cells.evaluateAll((paths) =>
        paths.map((path) => path.getAttribute("fill")),
      );
    const before = await shades();
    await page.getByLabel("Forecast hour").press("End");
    await expect.poll(shades).not.toEqual(before);
    await page.locator(".checkpoint").first().click({ timeout: 5000 });
    await expect(page.getByLabel("Checkpoint details")).toBeVisible();
    await button(page, "Close details").click();
    await button(page, "Zoom in").click();
    await button(page, "Fit routes").click();
  } finally {
    await b.close();
  }
});
test.use({ launchOptions: { args: software } });
test.describe("faults", () => {
  test("one failed tile is nonfatal, context loss and restoration preserve layers", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let injected = false;
    await page.route(/\/\d+\/\d+\/\d+\.pbf/, (route) => {
      if (injected) return route.continue();
      injected = true;
      return route.fulfill({
        status: 503,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    await page.goto("/");
    await analyze(page);
    await checkMap(page);
    expect(injected).toBe(true);
    await page.locator(canvas).evaluate((c: HTMLCanvasElement) => {
      const ext = c.getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
      Object.assign(window, { restore: () => ext.restoreContext() });
      ext.loseContext();
    });
    await expect(page.locator('[data-map-error="context"]')).toBeVisible();
    await page.getByLabel("Forecast hour").press("End");
    await page.locator(".card").first().click();
    await page.evaluate(() =>
      (window as Window & { restore: () => void }).restore(),
    );
    await expect(page.locator("[data-map-error]")).toHaveCount(0);
    await checkMap(page);
    await expect(page.getByLabel("Forecast hour")).toHaveValue("48");
    await expect(page.locator(".active .card")).toContainText("Route 1");
    expect(errors).toEqual([]);
  });
  test("network and invalid style are distinct, retry disposes the old map", async ({
    page,
  }) => {
    let attempt = 0;
    await page.route("**/styles/positron", (r) => {
      if (++attempt === 1) return r.abort("failed");
      if (attempt === 2)
        return r.fulfill({
          json: { version: 5, layers: [] },
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      return r.continue();
    });
    await page.goto("/");
    for (const kind of ["network", "style"]) {
      await expect(
        page.locator('[data-map-error="' + kind + '"]'),
      ).toBeVisible();
      const old = await page.locator(canvas).elementHandle();
      await button(page, "Retry").click();
      await expect
        .poll(() =>
          old!.evaluate(
            (el: HTMLCanvasElement) =>
              !el.isConnected && el.getContext("webgl2")!.isContextLost(),
          ),
        )
        .toBe(true);
    }
    await analyze(page);
    await checkMap(page);
  });
});

test("WebGL 1 fallback and manual retry during context loss", async ({
  baseURL,
}) => {
  const b = await chromium.launch({ args: [...software, "--disable-webgl2"] });
  try {
    const page = await b.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const tile = () =>
      page.waitForResponse(
        (r) => r.ok() && /\/\d+\/\d+\/\d+\.pbf/.test(r.url()),
        { timeout: 15000 },
      );
    await Promise.all([tile(), page.goto(baseURL!)]);
    expect((await diagnostics(page))?.[0]).toContain("WebGL 1");
    const old = await page.locator(canvas).elementHandle();
    await old!.evaluate((c: HTMLCanvasElement) =>
      c.getContext("webgl")!.getExtension("WEBGL_lose_context")!.loseContext(),
    );
    await expect(page.locator('[data-map-error="context"]')).toBeVisible();
    await Promise.all([tile(), button(page, "Retry").click()]);
    await expect(page.locator(canvas)).toBeVisible();
    await expect(page.locator(canvas)).toHaveCount(1);
    expect(await old!.evaluate((c) => c.isConnected)).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await b.close();
  }
});
