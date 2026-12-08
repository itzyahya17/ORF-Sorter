import { test, expect, type Page } from "@playwright/test";

const TOOLS = ["pairwise-align", "multiple-align", "blast", "tree"];

async function quiet(page: Page) {
  await page.addInitScript((tools) => {
    localStorage.setItem("bioloom-tour", "1");
    localStorage.setItem("bioloom-install-dismiss", "1"); localStorage.setItem("bioloom-privacy-ok", "1"); localStorage.setItem("bioloom-cookies-ok", "1");
    localStorage.removeItem("bioloom-blast-last");
    for (const t of tools) localStorage.setItem(`bioloom-tour-${t}`, "1");
  }, TOOLS);
}

const HBA =
  "MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHFDLSHGSAQVKGHGKKVADALTNAVAHVDDMPNALSALSDLHAHKLRVDPVNFKLLSHCLLVTLAAHLPAEFTPAVHASLDKFLASVSTVLTSKYR";

test.describe("BioLoom alignment tools", () => {
  test.use({ baseURL: "http://127.0.0.1:5173" });

  test("pairwise example matches EMBOSS needle's score", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/pairwise-align");
    await page.getByRole("button", { name: "Example pair" }).click();
    await expect(page.locator(".tile").first()).toContainText("292.5");
    await page.getByRole("button", { name: "Local (best region)" }).click();
    await expect(page.locator(".tile").first()).toContainText("293.5");
  });

  test("align in the browser, then open the tree and export it", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/multiple-align");
    await page.getByRole("button", { name: "Example" }).click();
    await page.getByRole("button", { name: "In this browser" }).click();
    await page.getByRole("button", { name: "Align", exact: true }).click();
    await expect(page.getByRole("region", { name: "Alignment" })).toContainText("GLB5_PETMA");
    await page.getByRole("group", { name: "Next step" }).getByRole("button", { name: /^Tree/ }).click();
    await expect(page).toHaveURL(/\/tools\/tree/);
    await expect(page.getByText("Opened from Multiple align.")).toBeVisible();
    const tree = page.getByRole("img", { name: "Tree" });
    await expect(tree.locator("text", { hasText: "MYG_PHYMC" })).toBeVisible();
    // The alignment stays open in the background, so look only at the visible tool.
    const shown = page.locator(".pane:not([hidden])");
    await shown.getByLabel("File to export").selectOption({ label: "PNG picture" });
    const download = page.waitForEvent("download");
    await shown.getByRole("button", { name: "Download" }).click();
    expect((await download).suggestedFilename()).toMatch(/_tree\.png$/);
  });

  test("BLAST at EBI shows status, hits and the alignment", async ({ page }) => {
    await quiet(page);
    let checks = 0;
    await page.route("https://www.ebi.ac.uk/Tools/services/rest/ncbiblast/**", async (route) => {
      const url = route.request().url();
      if (url.endsWith("/run")) return route.fulfill({ body: "ncbiblast-R20261207-000000-0001-1-p1m", contentType: "text/plain" });
      if (url.includes("/status/")) return route.fulfill({ body: ++checks < 2 ? "RUNNING" : "FINISHED", contentType: "text/plain" });
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          program: "blastp",
          query_len: 142,
          hits: [
            { hit_acc: "P69905", hit_desc: "Hemoglobin subunit alpha", hit_os: "Homo sapiens", hit_db: "SP", hit_len: 142,
              hit_hsps: [{ hsp_score: 742, hsp_bit_score: 290.4, hsp_expect: 1e-99, hsp_identity: 100, hsp_positive: 100, hsp_gaps: 0, hsp_align_len: 142,
                hsp_query_from: 1, hsp_query_to: 142, hsp_hit_from: 1, hsp_hit_to: 142, hsp_qseq: HBA, hsp_mseq: HBA, hsp_hseq: HBA }] },
          ],
        }),
      });
    });
    await page.goto("/tools/blast");
    await page.getByRole("button", { name: "Example" }).click();
    await page.getByRole("button", { name: "EBI" }).click();
    await page.locator(".controls").getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByRole("status")).toContainText(/Searching|Sending/);
    await expect(page.getByRole("cell", { name: /Hemoglobin subunit alpha/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Match 1:")).toBeVisible();
    await expect(page.getByText(/identities 142\/142 \(100%\)/)).toBeVisible();
  });

  test("BLAST says NCBI needs the desktop app on the website", async ({ page }) => {
    await quiet(page);
    await page.goto("/tools/blast");
    await page.getByRole("button", { name: "NCBI" }).click();
    await expect(page.getByText(/NCBI BLAST works in the BioLoom desktop app/)).toBeVisible();
  });

  test("every alignment tool fits a phone screen", async ({ page }) => {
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
