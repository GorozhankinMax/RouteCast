import { test, expect } from "@playwright/test";
for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [768, 1024],
  [320, 670],
]) {
  test("trip " + width, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 160));
    });
    let calls = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/")) calls++;
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByText("Plan your trip")).toBeVisible();
    await expect(page.locator("canvas")).toBeVisible();
    const snap = async (name: string) => {
      await page.waitForTimeout(4200);
      if (process.env.UPDATE_SCREENSHOTS && (width === 1440 || width === 390))
        await page.screenshot({
          path: "../docs/" + name + "-" + width + ".png",
        });
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll(".scroll,.timeline")].every(
              (e) => e.scrollWidth <= e.clientWidth + 1,
            ),
        ),
      ).toBeTruthy();
    };
    if (width === 1440) await snap("planner");
    await button("Try an example").click();
    await expect(page.getByText("Recommended")).toBeVisible();
    await expect(page.getByText(/Demo data/)).toBeVisible();
    await expect(
      page.getByRole("slider", { name: "Forecast hour" }),
    ).toBeVisible({ timeout: 12000 });
    if (width < 801) await button("Toggle trip panel").click();
    await snap("trip");
    const slider = page.getByRole("slider", { name: "Forecast hour" });
    const count = calls;
    if (width === 1440) {
      const map = page.locator("canvas.maplibregl-canvas");
      await map.click({ position: { x: 891, y: 266 } });
      await expect(page.locator(".active .card")).toContainText("Route 1");
      await map.click({ position: { x: 425, y: 369 } });
      await expect(page.getByLabel("Checkpoint details")).toBeVisible();
      await button("Close details").click();
      const t = Date.now();
      await slider.press("Home");
      for (let i = 1; i <= 48; i++) {
        await slider.press("ArrowRight");
        await expect(slider).toHaveValue(String(i));
      }
      console.log("49 slider states in ms", Date.now() - t);
      await expect(page.locator("canvas.maplibregl-canvas")).toHaveCount(1);
      await button("Zoom in").click();
      await button("Fit routes").click();
    }
    await slider.press("End");
    await expect(slider).toHaveValue("48");
    await button("Переключить на русский").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    await expect(
      page.getByRole("slider", { name: "Час прогноза" }),
    ).toHaveValue("48");
    await button("Дождь").click();
    if (width < 801)
      await button("Свернуть или раскрыть панель поездки").click();
    await expect(page.getByText("Рекомендуем")).toBeVisible();
    await expect(page.locator(".active .card")).toContainText(
      width === 1440 ? "Маршрут 1" : "Маршрут 3",
    );
    if (width !== 1440)
      await expect(page.locator(".breakdown")).toContainText(
        "По сравнению с маршрутом",
      );
    await expect(page.locator(".scroll")).toBeVisible();
    expect(
      await page
        .locator(".scroll")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBeTruthy();
    if (width < 801)
      await button("Свернуть или раскрыть панель поездки").click();
    await page.screenshot({ path: test.info().outputPath("ru.png") });
    await button("Switch to English").click();
    await expect(button("Rain")).toHaveAttribute("aria-pressed", "true");
    await button("Map layers").click();
    await page.getByLabel("Opacity", { exact: true }).press("ArrowLeft");
    await button("Close layers").click();
    await button("Play").click();
    await page.waitForTimeout(790);
    await button("Pause").click();
    expect(calls).toBe(count);
    if (width < 801) await button("Toggle trip panel").click();
    await page.locator(".card").filter({ hasText: "Route 1" }).click();
    await page.locator("article .stops summary").click();
    await page.locator("details button").nth(3).click();
    await expect(page.getByLabel("Checkpoint details")).toBeVisible();
    await button("Close details").click();
    if (width < 801) await button("Toggle trip panel").click();
    await button("Dark theme").click();
    if (width < 801) await button("Toggle trip panel").click();
    await snap("dark");
    if (width < 801) await button("Toggle trip panel").click();
    await button("Edit trip").click();
    await page.getByLabel("Load weight").fill("30000");
    await expect(page.getByText(/Results outdated/)).toBeVisible();
    await button("Analyze routes").click();
    await expect(page.getByText(/Results outdated/)).toHaveCount(0);
    await button("Exit demo").click();
    await expect(page.getByLabel("Origin", { exact: true })).toHaveValue("");
    await page.getByLabel("Load weight").fill("34567");
    await button("Переключить на русский").click();
    await expect(page.getByLabel("Вес груза")).toHaveValue("34567");
    await button("Рассчитать маршруты").click();
    await expect(page.getByRole("alert")).toContainText("Выберите оба адреса");
    await page.reload();
    await expect(page.getByText("План поездки")).toBeVisible();
    await button("Switch to English").click();
    await expect(button("Light theme")).toBeVisible();
    expect(errors).toEqual([]);
  });
}
