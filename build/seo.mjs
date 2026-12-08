// Search engine files for the BioLoom website: robots.txt, sitemap.xml, and one HTML file per tool
// with its own title, description and link preview, so Google can list each tool on its own.
// Run by build/make_site.py after the site folder is made: node build/seo.mjs <site folder>
// When the site moves to its own domain, change SITE_URL only.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

export const SITE_URL = "https://bioloom.pages.dev";

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(process.argv[2] || path.join(here, "site"));
const { tools } = await import(pathToFileURL(path.join(here, "..", "frontend", "src", "lib", "tools.ts")).href);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The same title the app sets while the page is open (frontend/src/lib/router.ts). */
const toolTitle = (t) => `${t.name} · Free online tool · BioLoom`;
const toolDescription = (t) => `${t.blurb} Free, runs in your browser, no sign-up. Part of BioLoom, a bioinformatics workbench.`;

function page(html, { title, description, url }) {
  const set = (re, value, label) => {
    if (!re.test(html)) throw new Error(`seo.mjs: ${label} not found in index.html`);
    html = html.replace(re, value);
  };
  set(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, "title");
  set(/(<meta name="description" content=")[^"]*/, `$1${esc(description)}`, "description");
  set(/(<meta property="og:title" content=")[^"]*/, `$1${esc(title)}`, "og:title");
  set(/(<meta property="og:description" content=")[^"]*/, `$1${esc(description)}`, "og:description");
  set(/(<meta property="og:url" content=")[^"]*/, `$1${url}`, "og:url");
  return html.replace("</title>", `</title>\n    <link rel="canonical" href="${url}" />`);
}

const index = fs.readFileSync(path.join(site, "index.html"), "utf8");
const ready = tools.filter((t) => t.status === "ready");

// Home keeps its own text; it only gets its canonical address.
fs.writeFileSync(path.join(site, "index.html"), index.replace("</title>", `</title>\n    <link rel="canonical" href="${SITE_URL}/" />`));

// tools/<id>.html is served at /tools/<id> by Cloudflare Pages.
fs.mkdirSync(path.join(site, "tools"), { recursive: true });
for (const t of ready) {
  const url = `${SITE_URL}${t.route}`;
  fs.writeFileSync(path.join(site, "tools", `${t.id}.html`), page(index, { title: toolTitle(t), description: toolDescription(t), url }));
}

const urls = ["/", ...ready.map((t) => t.route), "/download", "/privacy"];
const sitemap =
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join("\n") +
  `\n</urlset>\n`;
fs.writeFileSync(path.join(site, "sitemap.xml"), sitemap);
fs.writeFileSync(path.join(site, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);

console.log(`seo: ${ready.length} tool pages, sitemap with ${urls.length} addresses, robots.txt`);
