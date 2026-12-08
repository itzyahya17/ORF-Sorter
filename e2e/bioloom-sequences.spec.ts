import { test, expect, type Page } from "@playwright/test";

const TOOLS = [
  "reverse-complement",
  "translate",
  "find-orfs",
  "gc-content",
  "codon-usage",
  "restriction-sites",
  "primer-design",
  "sequence-stats",
];

async function quiet(page: Page) {
  await page.addInitScript((tools) => {
    localStorage.setItem("bioloom-tour", "1");
    localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    for (const t of tools) localStorage.setItem(`bioloom-tour-${t}`, "1");
  }, TOOLS);
}

test.describe("BioLoom sequence tools", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test("reverse complement of pasted FASTA", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/reverse-complement");
    await page.getByRole("textbox", { name: "Sequence" }).fill(">a\nATGAAACCCRYN\n");
    await expect(page.locator("pre.out")).toHaveText(/NRYGGGTTTCAT/);
    await expect(page.getByText("1 sequence, 12 bp, DNA")).toBeVisible();
  });

  test("finds ORFs in the example and opens one", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/find-orfs");
    await page.getByRole("button", { name: "Example" }).click();
    const tiles = page.locator(".tile");
    await expect(tiles.first()).toContainText("128");
    await page.getByRole("button", { name: "ORF5", exact: true }).click();
    await expect(page.getByRole("heading", { name: /ORF5 · 694\.\.1,524/ })).toBeVisible();
  });

  test("restriction map and primer pairs from the examples", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/restriction-sites");
    await page.getByRole("button", { name: "Example" }).click();
    await expect(page.getByRole("row", { name: /EcoRI .* 721/ })).toBeVisible();
    await page.goto("/tools/primer-design");
    await page.getByRole("button", { name: "Example" }).click();
    await expect(page.getByRole("group", { name: "Primer pairs" }).getByRole("button")).toHaveCount(5);
    await page.getByRole("button", { name: "Check primers" }).click();
    await page.getByRole("button", { name: "Example" }).click();
    await expect(page.getByRole("cell", { name: "60.0 °C" }).first()).toBeVisible();
  });

  test("every tool fits a phone screen", async ({ page }) => {
    await quiet(page);
    await page.setViewportSize({ width: 360, height: 800 });
    for (const t of TOOLS) {
      await page.goto(`/tools/${t}`);
      const example = page.getByRole("button", { name: "Example" }).first();
      await example.click();
      await expect(page.locator(".results .panel, .results .tiles").first()).toBeVisible();
      const r = await page.evaluate(() => {
        const c = document.querySelector(".controls")!.getBoundingClientRect();
        const s = document.querySelector(".results")!.getBoundingClientRect();
        return { overlap: c.bottom > s.top + 1, wide: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
      });
      expect(r, t).toEqual({ overlap: false, wide: false });
    }
  });
});
