import { test, expect, type Page } from "@playwright/test";

const TOOLS = ["dot-plot", "scoring-matrix", "align-algorithms", "guides"];

async function quiet(page: Page) {
  await page.addInitScript((tools) => {
    localStorage.setItem("bioloom-tour", "1");
    localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    for (const t of tools) localStorage.setItem(`bioloom-tour-${t}`, "1");
  }, TOOLS);
}

test.describe("BioLoom dot plot and Learn tools", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test("dot plot draws the haemoglobin example and reads positions on tap", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/dot-plot");
    await page.getByRole("button", { name: /Example: Human haemoglobin/ }).click();
    await expect(page.getByText(/Same strand: \d+ windows/)).toBeVisible({ timeout: 20_000 });
    const box = (await page.locator("canvas").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByText(/^At HBA_HUMAN \d+, HBB_HUMAN \d+\.$/)).toBeVisible();
  });

  test("scoring matrix explains a tapped cell", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/scoring-matrix");
    await page.getByRole("button", { name: "W and W: 11" }).click();
    await expect(page.getByText(/Tryptophan kept as tryptophan scores 11/)).toBeVisible();
    await page.getByRole("combobox").selectOption("PAM250");
    await page.getByRole("button", { name: "W and W: 17" }).click();
    await expect(page.getByText(/scores 17/)).toBeVisible();
  });

  test("step-by-step alignment shows the working and the final score", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/align-algorithms");
    await page.getByRole("button", { name: "Next cell" }).click();
    await expect(page.getByText(/Diagonal: 0 \+ score\(G, G\) = 0 \+ 1 = 1/)).toBeVisible();
    await page.getByRole("button", { name: "Fill all" }).click();
    await expect(page.getByText(/Score in the bottom right cell: -1/)).toBeVisible();
    await page.getByRole("button", { name: "Local (Smith-Waterman)" }).click();
    await page.getByRole("button", { name: "Fill all" }).click();
    await expect(page.getByText(/Highest cell: 2/)).toBeVisible();
  });

  test("every new tool fits a phone screen", async ({ page }) => {
    await quiet(page);
    await page.setViewportSize({ width: 360, height: 800 });
    for (const t of TOOLS) {
      await page.goto(`/tools/${t}`);
      await expect(page.locator("h1")).toBeVisible();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide, t).toBeLessThanOrEqual(360);
    }
  });
});
