import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const fixtures = path.resolve(__dirname, "../frontend/tests/fixtures");
const fx = (name: string) => readFileSync(path.join(fixtures, name), "utf8");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "*" };

/** Replay saved replies so the test does not depend on outside sites. UniProt and EBI fail on purpose. */
async function mockApis(page: Page) {
  await page.route("https://eutils.ncbi.nlm.nih.gov/**", (route) => {
    const url = new URL(route.request().url());
    const empty = JSON.stringify({ esearchresult: { count: "0", idlist: [] } });
    if (url.pathname.endsWith("esearch.fcgi")) {
      const db = url.searchParams.get("db");
      const body =
        db === "protein" ? JSON.stringify({ esearchresult: { count: "1", idlist: ["4504671"] } }) : empty;
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body });
    }
    if (url.pathname.endsWith("esummary.fcgi"))
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: fx("ncbi-protein-summary.json") });
    return route.fulfill({ status: 200, headers: cors, contentType: "text/plain", body: ">NP_000870.1 interleukin-5\nMALWMRLLPLLALLALWGPDPAAA\n" });
  });
  await page.route("https://search.rcsb.org/**", (route) =>
    route.fulfill({
      status: 200,
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify({ total_count: 1, result_set: [{ identifier: "1A3N", score: 1 }] }),
    }),
  );
  await page.route("https://data.rcsb.org/**", (route) =>
    route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: fx("rcsb-entries.json") }),
  );
  await page.route("https://files.rcsb.org/**", (route) =>
    route.fulfill({ status: 200, headers: cors, contentType: "text/plain", body: "data_1A3N\n#\n" }),
  );
  await page.route("https://rest.ensembl.org/**", (route) =>
    route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: "[]" }),
  );
  await page.route("https://rest.uniprot.org/**", (route) => route.abort("connectionrefused"));
  await page.route("https://www.ebi.ac.uk/**", (route) => route.abort("connectionrefused"));
}

test.describe("BioLoom search", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("bioloom-tour", "1");
      localStorage.setItem("bioloom-tour-search", "1");
      localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    });
    await mockApis(page);
  });

  test("groups results, survives a failed source, and saves to the project", async ({ page }) => {
    await page.goto("/tools/search");
    await page.getByRole("searchbox", { name: "Search term" }).fill("1A3N");
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();

    const pdb = page.getByRole("region", { name: "RCSB PDB" });
    await expect(pdb.getByText("Deoxy human hemoglobin")).toBeVisible();
    await expect(page.getByRole("region", { name: "NCBI Protein" }).getByText("interleukin-5 precursor [Homo sapiens]")).toBeVisible();
    // UniProt is down in this test: the page shows a retry instead of breaking.
    await expect(page.getByRole("region", { name: "UniProt" }).getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByRole("region", { name: "AlphaFold DB" })).toContainText("UniProt");

    await pdb.getByText("Deoxy human hemoglobin").click();
    const detail = page.getByRole("complementary", { name: "Result details" });
    await expect(detail).toContainText("X-ray diffraction");
    await expect(detail).toContainText("1.80 Å");
    await detail.getByRole("button", { name: /Structure \(mmCIF\)/ }).click();
    await expect(detail.getByRole("status")).toContainText("Saved 1A3N.cif");
    await expect(page).toHaveURL(/q=1A3N/);
  });

  test("phone layout opens details full screen", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/tools/search?q=1A3N");
    await page.getByRole("region", { name: "RCSB PDB" }).getByText("Deoxy human hemoglobin").click();
    const detail = page.getByRole("complementary", { name: "Result details" });
    const box = await detail.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(359);
    await detail.getByRole("button", { name: "Close details" }).click();
    await expect(detail).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(overflow).toBe(false);
  });
});
