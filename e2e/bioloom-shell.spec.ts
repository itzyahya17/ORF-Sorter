import { test, expect } from "@playwright/test";

test.describe("BioLoom shell", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("bioloom-tour", "1");
      localStorage.setItem("bioloom-tour-orf-sorter", "1");
    });
  });

  test("home shows sections and ORF Sorter ready", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/BioLoom/i);
    await expect(page.getByRole("heading", { name: "BioLoom" })).toBeVisible();
    await expect(page.getByRole("button", { name: /ORF Sorter/i })).toBeVisible();
    // Every tool is ready since Chat 9b, so no card says "Coming soon".
    await expect(page.getByRole("button", { name: /RNA structure/i })).toBeVisible();
    await expect(page.getByText("Coming soon")).toHaveCount(0);
  });

  test("settings can set theme", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Dark Dark background, easier on the eyes at night." }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("projects page creates a project", async ({ page }) => {
    await page.goto("/projects");
    await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
    await page.getByLabel("New project name").fill("Shell test project");
    await page.getByRole("button", { name: "Create" }).click();
    await expect(page.getByRole("button", { name: /Shell test project/i })).toBeVisible();
  });

  test("ORF Sorter tool route embeds legacy app", async ({ page }) => {
    await page.goto("/tools/orf-sorter");
    await expect(page.getByRole("heading", { name: "ORF Sorter" })).toBeVisible();
    const frame = page.frameLocator('iframe[title="ORF Sorter"]');
    await expect(frame.getByText(/ORF Sorter|Starting ORF Sorter|Welcome/i).first()).toBeVisible({
      timeout: 90_000,
    });
  });
});
