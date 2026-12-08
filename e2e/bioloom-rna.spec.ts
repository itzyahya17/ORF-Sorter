import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

const fixtures = path.resolve(__dirname, "../frontend/tests/fixtures");
const cors = { "Access-Control-Allow-Origin": "*" };

test.describe("BioLoom RNA", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("bioloom-tour", "1");
      for (const k of ["rna-structure", "ncrna"]) localStorage.setItem("bioloom-tour-" + k, "1");
      localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    });
  });

  test("folds the example RNA with RNAfold in WebAssembly", async ({ page }) => {
    await page.goto("/tools/rna-structure");
    await page.getByRole("button", { name: "Example" }).click();
    await expect(page.locator(".tiles")).toContainText("-34.60 kcal/mol");
    await page.locator(".svg circle").nth(5).click();
    await expect(page.locator(".info")).toContainText("Base 6 (G): paired with 67 (C)");
    await page.getByRole("button", { name: "Dot-bracket" }).click();
    await expect(page.locator("pre.db")).toContainText("lowest free energy");
    // With pair probabilities off, only the most stable structure is worked out.
    await page.getByRole("checkbox", { name: /Pair probabilities/ }).uncheck();
    await expect(page.locator(".tiles")).not.toContainText("Share of this structure");
  });

  test("ncRNA search lists RNAcentral results and opens one to fold", async ({ page }) => {
    await page.route("https://www.ebi.ac.uk/ebisearch/**", (route) =>
      route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: readFileSync(path.join(fixtures, "rnacentral_search.json"), "utf8") }),
    );
    await page.route("https://rest.ensembl.org/**", (route) =>
      route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify([{ seq: "TGTCGGGTAGCTTATCAGACTGATGTTGACTGTTGAATCTCATGGCAACACCAGTCGATGGGCTGTCTGACA" }]) }),
    );
    await page.goto("/tools/ncrna?q=mir-21");
    await expect(page.locator(".hits li").first()).toContainText("hsa-mir-21 precursor");
    await expect(page.getByRole("link", { name: "miRBase hsa-mir-21" })).toBeVisible();
    await page.getByRole("button", { name: "Fold in RNA structure" }).first().click();
    await expect(page).toHaveURL(/rna-structure/);
    await expect(page.locator(".tiles")).toContainText("-34.60 kcal/mol");
  });
});
