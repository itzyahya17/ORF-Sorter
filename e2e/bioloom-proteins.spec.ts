import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";

const TOOLS = ["structure", "protein-props", "domains", "signal-peptide"];
const fixture = (name: string) => readFileSync(`frontend/tests/fixtures/${name}`, "utf8");

async function quiet(page: Page) {
  await page.addInitScript((tools) => {
    localStorage.setItem("bioloom-tour", "1");
    localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    for (const t of tools) localStorage.setItem(`bioloom-tour-${t}`, "1");
  }, TOOLS);
}

// A tiny AlphaFold-style model: three residues with pLDDT in the B-factor column.
const MODEL = [
  "ATOM      1  N   MET A   1      11.104  13.207   2.100  1.00 95.10           N",
  "ATOM      2  CA  MET A   1      12.560  13.207   2.100  1.00 95.10           C",
  "ATOM      3  C   MET A   1      13.100  14.600   2.100  1.00 95.10           C",
  "ATOM      4  N   VAL A   2      14.400  14.700   2.300  1.00 91.00           N",
  "ATOM      5  CA  VAL A   2      15.100  15.900   2.500  1.00 91.00           C",
  "ATOM      6  C   VAL A   2      16.500  15.600   3.000  1.00 91.00           C",
  "ATOM      7  N   LEU A   3      17.300  16.600   3.300  1.00 60.00           N",
  "ATOM      8  CA  LEU A   3      18.700  16.400   3.800  1.00 60.00           C",
  "END",
].join("\n");

test.describe("BioLoom protein tools", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test("protein properties of the example match ProtParam", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/protein-props");
    await page.getByRole("button", { name: "Example" }).click();
    await expect(page.locator(".tile").nth(2)).toContainText("8.72");
    await expect(page.getByText("15,257.36 Da")).toBeVisible();
    await page.getByRole("button", { name: "19 (membrane)" }).click();
    await expect(page.getByRole("img", { name: /Hydropathy along HBA_HUMAN, window 19/ })).toBeVisible();
  });

  test("structure: an AlphaFold model by UniProt accession", async ({ page }) => {
    await quiet(page);
    await page.route("https://alphafold.ebi.ac.uk/api/prediction/P69905", (route) =>
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify([{ entryId: "AF-P69905-F1", pdbUrl: "https://alphafold.ebi.ac.uk/files/AF-P69905-F1-model_v6.pdb", uniprotDescription: "Hemoglobin subunit alpha", organismScientificName: "Homo sapiens", globalMetricValue: 98.06 }]),
      }),
    );
    await page.route("https://alphafold.ebi.ac.uk/files/AF-P69905-F1-model_v6.pdb", (route) => route.fulfill({ contentType: "text/plain", body: MODEL }));
    await page.goto("/tools/structure");
    await page.getByLabel("PDB ID or UniProt accession").fill("P69905");
    await page.getByRole("button", { name: "Show", exact: true }).click();
    await expect(page.getByText("AlphaFold DB model AF-P69905-F1")).toBeVisible();
    await expect(page.getByText("Average confidence 98.1")).toBeVisible();
    await expect(page.getByText("Model confidence (pLDDT):")).toBeVisible();
    await expect(page.getByLabel("File to export")).toContainText("Picture (PNG)");
  });

  test("structure: a file that is not a structure is refused", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/structure");
    await page.locator('input[type="file"]').setInputFiles({ name: "notes.pdb", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await expect(page.getByRole("alert")).toContainText("does not look like a PDB or mmCIF");
  });

  test("domains: InterPro lookup draws the map and the table", async ({ page }) => {
    await quiet(page);
    await page.route("https://www.ebi.ac.uk/interpro/api/protein/uniprot/P04637", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ metadata: { accession: "P04637", name: "Cellular tumor antigen p53", length: 393, source_organism: { scientificName: "Homo sapiens" } } }) }),
    );
    await page.route("https://www.ebi.ac.uk/interpro/api/entry/all/protein/uniprot/P04637?page_size=200", (route) => route.fulfill({ contentType: "application/json", body: fixture("interpro_p53.json") }));
    await page.goto("/tools/domains");
    await page.getByLabel("UniProt accession").fill("P04637");
    await page.getByRole("button", { name: "Look up" }).click();
    await expect(page.getByText("9 InterPro entries, 13 member database matches")).toBeVisible();
    await expect(page.getByRole("cell", { name: "p53, DNA-binding domain" })).toBeVisible();
    await page.getByLabel(/Show member database matches/).check();
    await expect(page.getByRole("link", { name: "PF00870" })).toBeVisible();
  });

  test("signal peptide: Phobius at EBI finds the signal and the helix", async ({ page }) => {
    await quiet(page);
    let checks = 0;
    await page.route("https://www.ebi.ac.uk/Tools/services/rest/phobius/**", async (route) => {
      const url = route.request().url();
      if (url.endsWith("/run")) return route.fulfill({ body: "phobius-R20261208-000000-0001-1-p1m", contentType: "text/plain" });
      if (url.includes("/status/")) return route.fulfill({ body: ++checks < 2 ? "RUNNING" : "FINISHED", contentType: "text/plain" });
      return route.fulfill({ body: fixture("phobius_glpa.txt"), contentType: "text/plain" });
    });
    await page.goto("/tools/signal-peptide");
    await page.getByRole("button", { name: "Example" }).click();
    await page.getByRole("button", { name: "Predict" }).click();
    await expect(page.getByRole("status")).toContainText(/Phobius at EBI|Sending/);
    await expect(page.getByText(/Signal peptide at 1-19, cut after residue 19\. 1 membrane helix/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("cell", { name: "Membrane helix" })).toBeVisible();
  });

  test("every protein tool fits a phone screen", async ({ page }) => {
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
