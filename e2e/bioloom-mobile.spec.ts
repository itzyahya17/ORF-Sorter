import { test, expect } from "@playwright/test";

test.describe("BioLoom phone layout", () => {
  test.use({
    baseURL: "http://127.0.0.1:5173",
    viewport: { width: 360, height: 800 },
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("bioloom-tour", "1");
      localStorage.setItem("bioloom-tour-orf-sorter", "1");
      localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    });
  });

  test("menu opens and pages fit the screen", async ({ page }) => {
    const pages = ["/", "/settings", "/projects", "/privacy"];
    for (const path of pages) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      );
      expect(overflow, path).toBe(false);
    }
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/");
    const widePhone = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(widePhone).toBe(false);
    await page.goto("/");
    // The sidebar stays as a strip of icons; the arrow widens it over the page and shrinks it again.
    await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
    await expect(page.getByText("Settings", { exact: true })).toBeHidden();
    await page.getByRole("button", { name: "Widen the sidebar" }).click();
    await expect(page.getByText("Settings", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Shrink the sidebar" }).click();
    await expect(page.getByText("Settings", { exact: true })).toBeHidden();
  });

  test("an open tool's sidebar shows Back, Home and related tools", async ({ page }) => {
    await page.goto("/tools/orf-sorter");
    await expect(page.getByRole("heading", { name: "ORF Sorter" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Home", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Widen the sidebar" }).click();
    await expect(page.getByRole("navigation", { name: "Next steps" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test("privacy policy is linked from settings", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("link", { name: "Privacy policy" }).click();
    await expect(page.getByRole("heading", { name: "Privacy policy" })).toBeVisible();
  });
});

test.describe("BioLoom tablet layout", () => {
  test.use({
    baseURL: "http://127.0.0.1:5173",
    viewport: { width: 768, height: 1024 },
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("bioloom-tour", "1");
      localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    });
  });

  test("home fits a tablet", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Widen the sidebar" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "BioLoom" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflow).toBe(false);
  });
});
