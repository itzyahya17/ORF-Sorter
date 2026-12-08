import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";

const TOOLS = ["gene-predict", "trna", "crispr", "resistance", "compare-genomes"];
// The first 60 kb of the sample M. tuberculosis genome: dnaA to the first tRNAs.
const genome = readFileSync("sample_data/NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta", "utf8");
const SEQ = genome.split("\n").slice(1).join("");
const PIECE = ">piece\n" + SEQ.slice(0, 60000) + "\n";
// 40 kb around aac(2')-Ic (316,123 to 316,668).
const AAC = ">aac_piece\n" + SEQ.slice(300000, 340000) + "\n";

async function quiet(page: Page) {
  await page.addInitScript((tools) => {
    localStorage.setItem("bioloom-tour", "1");
    localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    for (const t of tools) localStorage.setItem(`bioloom-tour-${t}`, "1");
  }, TOOLS);
}

test.describe("BioLoom genome tools", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test("gene prediction finds genes and fills the map", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/gene-predict");
    await page.getByPlaceholder(/Paste DNA/).fill(PIECE);
    await page.getByRole("button", { name: "Find genes" }).click();
    const genes = page.locator(".tile", { hasText: "Genes" }).locator(".v");
    await expect(genes).toHaveText(/^\d+$/, { timeout: 30_000 });
    expect(Number(await genes.textContent())).toBeGreaterThan(40);
    await expect(page.getByRole("application", { name: /Genome map/ })).toBeVisible();
    await page.getByRole("button", { name: "1_2", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Gene 1_2" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Next step" }).getByRole("button", { name: /^ORF Sorter/ })).toBeVisible();
  });

  test("CRISPR finds nothing in a piece without arrays and says so", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/crispr");
    await page.getByPlaceholder(/Paste DNA/).fill(PIECE);
    await page.getByRole("button", { name: "Find CRISPR arrays" }).click();
    await expect(page.locator(".tile", { hasText: "CRISPR arrays" }).locator(".v")).toHaveText("0", { timeout: 20_000 });
    await expect(page.getByText("Nothing found.")).toBeVisible();
  });

  test("resistance finds aac(2')-Ic with BLAST and AMRFinderPlus in the browser", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/resistance");
    await expect(page.getByText("What this finds")).toBeHidden();
    await page.getByPlaceholder(/Paste DNA/).fill(AAC);
    await expect(page.getByText("What this finds")).toBeVisible();
    await page.getByRole("button", { name: "Find resistance genes" }).click();
    await expect(page.locator(".tile", { hasText: "Resistance genes" }).locator(".v")).toHaveText("1", { timeout: 90_000 });
    await page.getByRole("button", { name: "aac(2')-Ic", exact: true }).click();
    await expect(page.getByText(/Same as the reference: 100.0% identical/)).toBeVisible();
    await expect(page.getByRole("link", { name: "WP_003899880.1" })).toBeVisible();
  });

  test("compare genomes finds the shared and the unique genes of two overlapping pieces", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/compare-genomes");
    const boxes = page.getByPlaceholder(/Paste DNA/);
    // 0 to 180 kb and 90 to 270 kb share the middle 90 kb (each under the 200,000 letter text box limit).
    await boxes.nth(0).fill(">first\n" + SEQ.slice(0, 180000) + "\n");
    await boxes.nth(1).fill(">second\n" + SEQ.slice(90000, 270000) + "\n");
    await page.getByRole("button", { name: "Compare genomes" }).click();
    const both = page.locator(".tile", { hasText: "In both" }).locator(".v");
    await expect(both).toHaveText(/^\d+$/, { timeout: 90_000 });
    expect(Number(await both.textContent())).toBeGreaterThan(50);
    const onlyFirst = Number(await page.locator(".tile", { hasText: "Only in first" }).locator(".v").textContent());
    expect(onlyFirst).toBeGreaterThan(50);
    await expect(page.getByRole("img", { name: "Genome comparison" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Start codons" })).toBeVisible();
    await expect(page.locator("table.data").last().locator("tbody tr").first()).toBeVisible();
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
