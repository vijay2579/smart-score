import { test, expect } from "@playwright/test";

test.describe("dashboard", () => {
  test("shows AI insights preview and section navigation", async ({ page }) => {
    await page.goto("/dashboard");

    await expect(page.getByText(/useful ai insights/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /take a tour/i })).toBeVisible();
    await expect(page.getByRole("navigation", { name: /report sections/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /^overview$/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /^coverage$/i })).toBeVisible();
  });

  test("report section chips scroll to anchored sections", async ({ page }) => {
    await page.goto("/dashboard");

    const coverageChip = page.getByRole("button", { name: /^coverage$/i });
    await coverageChip.click();

    const coverageSection = page.locator("#report-coverage");
    await expect(coverageSection).toBeVisible();
    await expect(coverageSection).toBeInViewport();
  });
});
