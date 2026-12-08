// Link preview picture (1200 x 1200) for chat apps and social sites. Usage: node brand/make_social.mjs
import { readFileSync, copyFileSync } from "node:fs";
import { chromium } from "@playwright/test";
// Square, with the logo in the middle: WhatsApp and most chat apps crop previews to a square.
const logo = readFileSync("brand/logos/bioloom-app.svg", "utf8").replace(/width="\d+" height="\d+"/, 'width="760" height="760"');
const html = `<html><body style="margin:0;width:1200px;height:1200px;display:grid;place-items:center;background:radial-gradient(circle at 50% 45%,#13615A,#0F3B39 70%)">${logo}</body></html>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 1200 } });
await p.setContent(html);
await p.screenshot({ path: "brand/logos/bioloom-social.png" });
await b.close();
copyFileSync("brand/logos/bioloom-social.png", "frontend/public/brand/logos/bioloom-social.png");
