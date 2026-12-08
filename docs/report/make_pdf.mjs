// Prints docs/report/report.html to "docs/BioLoom - Product Report.pdf" with Chromium.
// Pictures: run docs/report/shots.mjs first against a running BioLoom site.
import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "..", "BioLoom - Product Report.pdf");
const b = await chromium.launch();
const p = await b.newPage();
await p.goto(pathToFileURL(path.join(here, "report.html")).href, { waitUntil: "networkidle" });
// Every page must fit: report any page whose content runs past the footer.
const over = await p.evaluate(() => [...document.querySelectorAll(".page")].map((pg, i) => {
  const ft = pg.querySelector(".ft"); if (!ft) return null;
  const limit = ft.getBoundingClientRect().top;
  const kids = [...pg.children].filter((c) => !c.classList.contains("ft") && !c.classList.contains("hd") && !c.classList.contains("ring"));
  const bottom = Math.max(...kids.map((c) => c.getBoundingClientRect().bottom));
  return bottom > limit - 4 ? `page ${i + 1} runs ${Math.round(bottom - limit + 4)} px into the footer` : null;
}).filter(Boolean));
over.forEach((o) => console.log("Problem:", o));
await p.pdf({ path: out, format: "A4", printBackground: true, preferCSSPageSize: true });
await b.close();
console.log("Wrote", out);
