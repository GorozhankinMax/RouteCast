import { test, expect } from "@playwright/test";
test("live truck routing and corridor", async ({ page }) => {
  test.skip(!process.env.LIVE_TEST, "Uses real provider quota");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  for (const [name, q] of [
    ["Origin", "Chicago, IL"],
    ["Destination", "Detroit, MI"],
  ]) {
    await page.getByLabel(name, { exact: true }).fill(q);
    await page.getByRole("option").first().click({ timeout: 15000 });
  }
  await page.getByLabel("Load weight").fill("40000");
  const result = page.waitForResponse((r) =>
    r.url().endsWith("trips/analyze/"),
  );
  const grid = page.waitForResponse(
    (r) => r.url().endsWith("weather/corridor/"),
    { timeout: 45000 },
  );
  await page.getByText("Analyze routes").click();
  const a = await (await result).json();
  console.log(
    "Live",
    a.status,
    a.routes?.map((r: any) => [
      r.eta_quality,
      r.checkpoints.length,
      r.forecast_coverage,
    ]),
    a.recommended_route_id,
    a.message,
  );
  expect(a.mode).toBe("live");
  expect(a.routes).toHaveLength(3);
  const g = await (await grid).json();
  console.log("Grid", g.cells?.length, g.coverage, g.message);
  expect(g.timestamps).toHaveLength(49);
  await page.waitForTimeout(3800);
  await page.screenshot({ path: "../.local/live.png" });
});
