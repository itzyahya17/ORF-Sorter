import { chromium } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "play", "graphics");
const base = "http://127.0.0.1:5173";

const shots = [
  { name: "phone-home.png", width: 360, height: 800, path: "/" },
  { name: "phone-settings.png", width: 360, height: 800, path: "/settings" },
  { name: "phone-projects.png", width: 412, height: 915, path: "/projects" },
  { name: "phone-privacy.png", width: 360, height: 800, path: "/privacy" },
  { name: "tablet-home.png", width: 768, height: 1024, path: "/" },
  { name: "tablet-settings.png", width: 1024, height: 768, path: "/settings" },
];

const browser = await chromium.launch();
for (const shot of shots) {
  const page = await browser.newPage({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: shot.width < 500 ? 3 : 2,
  });
  await page.addInitScript(() => {
    localStorage.setItem("bioloom-tour", "1");
    localStorage.setItem("bioloom-install-dismiss", "1");
  });
  await page.goto(base + shot.path, { waitUntil: "networkidle" });
  await page.screenshot({ path: path.join(out, shot.name) });
  await page.close();
}
await browser.close();
console.log("Wrote screenshots to", out);
