// Renders an SVG file to a square PNG with a transparent background, using Chromium from Playwright.
// Usage: node brand/render_svg.mjs in.svg out.png size
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const [src, out, sizeArg] = process.argv.slice(2);
const size = Number(sizeArg);
const svg = readFileSync(src, "utf8").replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  const png = await page.locator("svg").screenshot({ omitBackground: true });
  writeFileSync(out, png);
} finally {
  await browser.close();
}
