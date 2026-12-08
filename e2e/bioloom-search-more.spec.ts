import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

const fixtures = path.resolve(__dirname, "../frontend/tests/fixtures");
const fx = (name: string) => readFileSync(path.join(fixtures, name), "utf8");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "*" };

test.describe("BioLoom NCBI, PubMed and species tools", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("bioloom-tour", "1");
      for (const k of ["ncbi-databases", "pubmed", "species-genomes"]) localStorage.setItem("bioloom-tour-" + k, "1");
      localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    });
    await page.route("https://eutils.ncbi.nlm.nih.gov/**", (route) => {
      const url = new URL(route.request().url());
      const json = (body: string) => route.fulfill({ status: 200, headers: cors, contentType: "application/json", body });
      if (url.pathname.endsWith("esearch.fcgi") && url.searchParams.get("retmax") === "0")
        return json(JSON.stringify({ esearchresult: { count: url.searchParams.get("db") === "gene" ? "19190" : "0" } }));
      if (url.pathname.endsWith("esearch.fcgi")) return json(fx("pubmed_search.json"));
      if (url.pathname.endsWith("esummary.fcgi")) return json(fx("pubmed_summary.json"));
      return route.fulfill({ status: 200, headers: cors, contentType: "text/xml", body: fx("pubmed_abstract.xml") });
    });
    await page.route("https://rest.ensembl.org/**", (route) => {
      const u = route.request().url();
      const body = u.includes("info/species")
        ? JSON.stringify({ species: [{ name: "saccharomyces_cerevisiae", display_name: "Saccharomyces cerevisiae", common_name: "yeast", assembly: "R64-1-1", division: "EnsemblFungi", taxon_id: "4932" }] })
        : u.includes("info/assembly")
          ? fx("ensembl_assembly_yeast.json")
          : fx("ensembl_symbol_brca2.json");
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body });
    });
  });

  test("counts hits in every NCBI database", async ({ page }) => {
    await page.goto("/tools/ncbi-databases?q=dnaA");
    await expect(page.locator(".sum")).toContainText(/19,190 records in 1 of \d+ databases for dnaA/, { timeout: 30000 });
    await expect(page.getByRole("button", { name: "Download" })).toBeVisible();
  });

  test("PubMed lists articles and opens an abstract", async ({ page }) => {
    await page.goto("/tools/pubmed?q=CRISPR");
    await page.getByText("Various Aspects of a Gene Editing System-CRISPR-Cas9.").click();
    await expect(page.getByText(/DnaA binds & opens the strands/)).toBeVisible();
  });

  test("species genomes shows chromosome statistics", async ({ page }) => {
    await page.goto("/tools/species-genomes");
    await page.locator("select").first().selectOption({ label: "Fungi" });
    await expect(page.locator(".tiles")).toContainText("Chromosomes16");
    await expect(page.locator(".tiles")).toContainText("12.16 Mb");
  });
});
