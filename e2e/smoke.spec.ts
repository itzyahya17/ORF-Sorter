import { test, expect } from "@playwright/test";

test("legacy ORF Sorter UI loads from the local server", async ({ page }) => {
  await page.goto("/orf-embed/");
  await expect(page).toHaveTitle(/ORF Sorter/i);
  await expect(page.getByText("ORF Sorter").first()).toBeVisible();
});
