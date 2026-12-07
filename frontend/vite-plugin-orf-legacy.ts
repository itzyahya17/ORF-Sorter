import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Connect, Plugin, PreviewServer, ViteDevServer } from "vite";

const ORF_ROOT_FILES = new Set([
  "sw.js",
  "py-worker.js",
  "web_glue.py",
  "orf_sorter.py",
  "py-packages.json",
  "structure_map.json",
  "3Dmol-min.js",
  "preview.png",
  "_headers",
  "_redirects",
]);

const ORF_ROOT_DIRS = ["icons", "core", "api", "desktop", "sample_data"];

function contentType(file: string): string {
  const ext = path.extname(file).toLowerCase();
  const map: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".wasm": "application/wasm",
    ".py": "text/plain; charset=utf-8",
    ".map": "application/json",
    ".fa": "text/plain; charset=utf-8",
    ".fasta": "text/plain; charset=utf-8",
    ".gff": "text/plain; charset=utf-8",
    ".gff3": "text/plain; charset=utf-8",
    ".lst": "text/plain; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
  };
  return map[ext] || "application/octet-stream";
}

function sendFile(res: ServerResponse, file: string): void {
  const data = fs.readFileSync(file);
  res.statusCode = 200;
  res.setHeader("Content-Type", contentType(file));
  res.setHeader("Cache-Control", path.basename(file) === "sw.js" ? "no-cache" : "public, max-age=60");
  // Allow same-origin iframe embed of the legacy tool.
  res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
  res.end(data);
}

function resolveLegacy(repoRoot: string, webRoot: string, urlPath: string): string | null {
  const clean = decodeURIComponent(urlPath.split("?")[0]);
  if (clean === "/orf-embed" || clean === "/orf-embed/") {
    const index = path.join(webRoot, "index.html");
    return fs.existsSync(index) ? index : null;
  }
  const bare = clean.replace(/^\//, "");
  if (ORF_ROOT_FILES.has(bare)) {
    const file = path.join(webRoot, bare);
    return fs.existsSync(file) ? file : null;
  }
  for (const dir of ORF_ROOT_DIRS) {
    if (clean === `/${dir}` || clean.startsWith(`/${dir}/`)) {
      // sample_data lives at the repo root; the other trees are copied into web/
      const root = dir === "sample_data" ? repoRoot : webRoot;
      const file = path.join(root, clean.slice(1));
      if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
      return null;
    }
  }
  return null;
}

function mount(repoRoot: string, webRoot: string): Connect.NextHandleFunction {
  return (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
    try {
      const url = req.url || "/";
      const pathname = url.split("?")[0];
      if (
        pathname === "/" ||
        pathname.startsWith("/src/") ||
        pathname.startsWith("/@") ||
        pathname.startsWith("/node_modules/") ||
        pathname.startsWith("/brand/") ||
        pathname.startsWith("/assets/") ||
        pathname === "/favicon.svg" ||
        pathname === "/icons.svg"
      ) {
        return next();
      }
      if (
        pathname === "/settings" ||
        pathname === "/projects" ||
        (pathname.startsWith("/tools/") && pathname !== "/tools/orf-sorter/embed")
      ) {
        return next();
      }
      const file = resolveLegacy(repoRoot, webRoot, pathname);
      if (!file) return next();
      sendFile(res, file);
    } catch (err) {
      next(err as Error);
    }
  };
}

function attach(server: ViteDevServer | PreviewServer, repoRoot: string, webRoot: string): void {
  server.middlewares.use(mount(repoRoot, webRoot));
}

/** Serves the built ORF Sorter `web/` folder beside the BioLoom shell (same origin). */
export function orfLegacyPlugin(repoRoot: string): Plugin {
  const webRoot = path.resolve(repoRoot, "web");
  return {
    name: "orf-legacy",
    configureServer(server) {
      attach(server, repoRoot, webRoot);
    },
    configurePreviewServer(server) {
      attach(server, repoRoot, webRoot);
    },
  };
}
