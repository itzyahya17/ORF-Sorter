// Contact sheet of every icon at 34 and 18 px, on light and dark, for checking by eye.
// Usage: node brand/icon_sheet.mjs brand/icons out.png
import { readFileSync, readdirSync } from "node:fs";
import { chromium } from "@playwright/test";
const dir = process.argv[2], out = process.argv[3];
const names = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
const cell = (bg, fg) => names.map((n) => { const s = readFileSync(dir + "/" + n, "utf8"); return `<div style="display:inline-flex;flex-direction:column;align-items:center;width:96px;margin:6px 0;font:11px Segoe UI;color:${fg}"><div style="display:flex;gap:8px;align-items:center"><span style="width:34px;height:34px;display:block">${s.replace("<svg ", '<svg width="34" height="34" ')}</span><span style="width:18px;height:18px;display:block">${s.replace("<svg ", '<svg width="18" height="18" ')}</span></div>${n.replace(".svg", "")}</div>`; }).join("");
const html = `<body style="margin:0;width:1000px"><div style="background:#fff;padding:10px">${cell("#fff", "#333")}</div><div style="background:#18212a;padding:10px">${cell("#18212a", "#ccc")}</div></body>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1000, height: 600 } });
await p.setContent(html); await p.screenshot({ path: out, fullPage: true }); await b.close();
