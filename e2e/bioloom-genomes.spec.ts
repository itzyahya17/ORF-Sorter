import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";

const TOOLS = ["gene-predict", "trna", "crispr"];
// The first 60 kb of the sample M. tuberculosis genome: dnaA to the first tRNAs.
const genome = readFileSync("sample_data/NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta", "utf8");
const PIECE = ">piece\n" + genome.split("\n").slice(1).join("").slice(0, 60000) + "\n";

async function quiet(page: Page) {
  await page.addInitScript((tools) => {
    localStorage.setItem("bioloom-tour", "1");
    localStorage.setItem("bioloom-install-dismiss", "1");
    for (const t of tools) localStorage.setItem(`bioloom-tour-${t}`, "1");
  }, TOOLS);
}

test.describe("BioLoom genome tools", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test("gene prediction finds genes, tRNAs and fills the map", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/gene-predict");
    await page.getByPlaceholder(/Paste DNA/).fill(PIECE);
    await page.getByRole("button", { name: "Find genes" }).click();
    const genes = page.locator(".tile", { hasText: "Genes" }).locator(".v");
    await expect(genes).toHaveText(/^\d+$/, { timeout: 30_000 });
    expect(Number(await genes.textContent())).toBeGreaterThan(40);
    await expect(page.locator(".tile", { hasText: "tRNA" }).locator(".v")).toHaveText("3");
    await expect(page.getByRole("application", { name: /Genome map/ })).toBeVisible();
    await page.getByRole("button", { name: "1_2", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Gene 1_2" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open in ORF Sorter" })).toBeVisible();
  });

  test("CRISPR finds nothing in a piece without arrays and says so", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/crispr");
    await page.getByPlaceholder(/Paste DNA/).fill(PIECE);
    await page.getByRole("button", { name: "Find CRISPR arrays" }).click();
    await expect(page.locator(".tile", { hasText: "CRISPR arrays" }).locator(".v")).toHaveText("0", { timeout: 20_000 });
    await expect(page.getByText("Nothing found.")).toBeVisible();
  });

  test("every genome tool fits a phone screen", async ({ page }) => {
    await quiet(page);
    await page.setViewportSize({ width: 360, height: 800 });
    for (const t of TOOLS) {
      await page.goto(`/tools/${t}`);
      await expect(page.locator("h1")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), t).toBeLessThanOrEqual(360);
    }
  });
});
