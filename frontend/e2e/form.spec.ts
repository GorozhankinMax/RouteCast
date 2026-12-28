import { test, expect } from "@playwright/test";
test("manual submit, geocoding, reverse pick and live error isolation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const places = [
    {
      label: "Chicago, IL",
      lat: 41.88,
      lon: -87.63,
      timezone: "America/Chicago",
    },
    {
      label: "Detroit, MI",
      lat: 42.33,
      lon: -83.04,
      timezone: "America/Detroit",
    },
  ];
  await page.route("**/api/geocode/**", (r) => r.fulfill({ json: places }));
  await page.route("**/api/reverse-geocode/**", (r) =>
    r.fulfill({ json: [places[1]] }),
  );
  let submissions = 0;
  await page.route("**/api/trips/analyze/", async (r) => {
    if (r.request().method() === "OPTIONS") return r.continue();
    submissions++;
    const body = r.request().postDataJSON();
    expect(body.mode).toBe("live");
    expect(body.origin.label).toBe("Chicago, IL");
    expect(body.checkpoint_interval_miles).toBe(10);
    await r.fulfill({ status: 422, json: { message: "No truck route." } });
  });
  await page.goto("/");
  const origin = page.getByLabel("Origin", { exact: true });
  await origin.fill("Chic");
  await expect(page.getByRole("option").first()).toBeVisible();
  await origin.press("Enter");
  await page.getByLabel("Pick destination on map").click();
  await page.locator("canvas").click({ position: { x: 650, y: 320 } });
  await expect(page.getByLabel("Destination", { exact: true })).toHaveValue(
    "Detroit, MI",
  );
  const swap = page.getByLabel("Swap addresses");
  await swap.click();
  await expect(origin).toHaveValue("Detroit, MI");
  await swap.click();
  await page.getByLabel("Load weight").fill("0");
  await page.getByText("10 mi", { exact: true }).click();
  expect(submissions).toBe(0);
  await page.getByText("Analyze routes").click();
  await expect(page.getByRole("alert")).toHaveText("No truck route.");
  expect(submissions).toBe(1);
  await expect(page.getByText(/Demo data/)).toHaveCount(0);
});
