// Link preview picture (1200 x 630) for chat apps and social sites. Usage: node brand/make_social.mjs
import { readFileSync, copyFileSync } from "node:fs";
import { chromium } from "@playwright/test";
const logo = readFileSync("brand/logos/bioloom-app.svg", "utf8").replace(/width="\d+" height="\d+"/, 'width="300" height="300"');
const html = `<html><body style="margin:0;width:1200px;height:630px;display:flex;align-items:center;gap:64px;padding:0 96px;box-sizing:border-box;background:linear-gradient(135deg,#0F3B39,#0B5E57);font-family:'Segoe UI',Arial,sans-serif;color:#fff">
<div style="flex:0 0 300px;height:300px">${logo}</div>
<div><div style="font-size:96px;font-weight:700;letter-spacing:-1px">BioLoom</div>
<div style="font-size:36px;color:#BFE6E0;margin-top:12px;line-height:1.3">Bioinformatics workbench.<br>Files stay on your device.</div>
<div style="font-size:28px;color:#FFD15C;margin-top:28px">bioloom.pages.dev</div></div></body></html>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.screenshot({ path: "brand/logos/bioloom-social.png" });
await b.close();
copyFileSync("brand/logos/bioloom-social.png", "frontend/public/brand/logos/bioloom-social.png");
