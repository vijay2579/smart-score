import { test, expect } from "@playwright/test";

test.describe("guest route guards", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("redirects unauthenticated users from dashboard to sign-in", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
  });

  test("sign-in page shows Google CTA", async ({ page }) => {
    await page.goto("/signin");
    await expect(page.getByRole("button", { name: /continue with google/i })).toBeVisible();
  });

  test("protected insights route redirects guests to sign-in", async ({ page }) => {
    await page.goto("/insights");
    await expect(page).toHaveURL(/\/signin$/);
  });
});
