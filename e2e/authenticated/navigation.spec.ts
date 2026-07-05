import { test, expect } from "@playwright/test";

test.describe("authenticated navigation", () => {
  test("sidebar links reach key student pages", async ({ page }) => {
    await page.goto("/dashboard");

    await page.getByRole("link", { name: /^overview$/i }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.getByRole("link", { name: /units & modules/i }).click();
    await expect(page).toHaveURL(/\/search\/syllabus$/);

    await page.getByRole("link", { name: /^reports$/i }).click();
    await expect(page).toHaveURL(/\/insights$/);

    await page.getByRole("link", { name: /^saved$/i }).click();
    await expect(page).toHaveURL(/\/bookmarks$/);

    await page.getByRole("link", { name: /subscriptions/i }).click();
    await expect(page).toHaveURL(/\/subscriptions$/);
  });

  test("past year papers section is reachable", async ({ page }) => {
    await page.goto("/dashboard");

    await page.getByRole("link", { name: /top questions/i }).click();
    await expect(page).toHaveURL(/\/questions\/most-appeared$/);

    await page.getByRole("link", { name: /paper archive/i }).click();
    await expect(page).toHaveURL(/\/questions\/browse-paper$/);
  });
});
