// Takes the app pictures for the product report from a running BioLoom site.
// Usage: node docs/report/shots.mjs http://127.0.0.1:8788
import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";
const B = process.argv[2] || "http://127.0.0.1:8788";
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "img");
const TOOLS = ["search","gene-predict","rna-structure","dot-plot","protein-props","multiple-align","structure","compare-genomes","orf-sorter"];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
await p.addInitScript((tools) => {
  localStorage.setItem("bioloom-tour", "1");
  localStorage.setItem("bioloom-install-dismiss", "1");
  for (const t of tools) localStorage.setItem(`bioloom-tour-${t}`, "1");
}, TOOLS);
const shot = (n) => p.screenshot({ path: path.join(OUT, n + ".png") });
const step = async (name, fn) => { try { await fn(); console.log("ok", name); } catch (e) { console.log("FAILED", name, String(e).split("\n")[0]); } };

await step("home", async () => { await p.goto(B + "/"); await p.waitForTimeout(800); await shot("home"); });
await step("gene-predict", async () => {
  await p.goto(B + "/tools/gene-predict");
  await p.getByRole("button", { name: /Example/ }).first().click();
  await p.getByRole("button", { name: "Find genes" }).click();
  await p.getByRole("application", { name: /Genome map/ }).waitFor({ timeout: 90000 });
  await p.waitForTimeout(1500); await shot("gene-predict");
});
await step("rna", async () => {
  await p.goto(B + "/tools/rna-structure");
  await p.getByRole("button", { name: "Example" }).click();
  await p.locator(".tiles").getByText("kcal/mol").first().waitFor({ timeout: 30000 });
  await p.waitForTimeout(800); await shot("rna-structure");
});
await step("dot-plot", async () => {
  await p.goto(B + "/tools/dot-plot");
  await p.getByRole("button", { name: /Example/ }).first().click();
  const run = p.getByRole("button", { name: /^(Draw|Plot|Make)/ }).first();
  if (await run.isVisible().catch(() => false)) await run.click();
  await p.waitForTimeout(4000); await shot("dot-plot");
});
await step("protein-props", async () => {
  await p.goto(B + "/tools/protein-props");
  await p.getByRole("button", { name: "Example" }).click();
  await p.waitForTimeout(2500); await shot("protein-props");
});
await step("multiple-align", async () => {
  await p.goto(B + "/tools/multiple-align");
  await p.getByRole("button", { name: "Example" }).click();
  await p.getByRole("button", { name: "In this browser" }).click();
  await p.getByRole("button", { name: "Align", exact: true }).click();
  await p.waitForTimeout(5000); await shot("multiple-align");
});
await step("structure", async () => {
  await p.goto(B + "/tools/structure");
  const box = p.getByRole("textbox").first();
  await box.fill("4HHB");
  await p.getByRole("button", { name: "Show", exact: true }).click();
  await p.waitForTimeout(9000); await shot("structure");
});
await b.close();
