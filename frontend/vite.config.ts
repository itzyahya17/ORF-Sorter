import { createHash } from "node:crypto";
import fs from "node:fs";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Connect, Plugin } from "vite";
import { defineConfig } from "vite";
import { orfLegacyPlugin } from "./vite-plugin-orf-legacy.ts";
import { SEARCH_ORIGINS } from "./src/tools/search/sources.ts";

/** Outside sites used by tools other than Search: ESMFold predicts structures for the Structure tool. */
const TOOL_ORIGINS = ["https://api.esmatlas.com"];

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");

function pwaTypes(dir: string): Connect.NextHandleFunction {
  return (req, res, next) => {
    const url = (req.url || "").split("?")[0];
    if (url !== "/manifest.webmanifest" && url !== "/bioloom-sw.js") return next();
    const file = path.join(dir, url.slice(1));
    if (!fs.existsSync(file)) return next();
    res.statusCode = 200;
    res.setHeader(
      "Content-Type",
      url.endsWith(".js") ? "text/javascript; charset=utf-8" : "application/manifest+json",
    );
    res.setHeader("Cache-Control", "no-cache");
    res.end(fs.readFileSync(file));
  };
}

function pwaPlugin(): Plugin {
  return {
    name: "pwa-types",
    configureServer(server) {
      server.middlewares.use(pwaTypes(path.join(here, "public")));
    },
    configurePreviewServer(server) {
      server.middlewares.use(pwaTypes(path.join(here, "dist")));
    },
  };
}

/** Strict Content Security Policy for the built shell. Outside sites are listed only where a tool needs them. */
function cspPlugin(): Plugin {
  return {
    name: "bioloom-csp",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(raw) {
        // One kind of line ending, so the hash matches the page on every computer (Git may write CRLF on Windows).
        const html = raw.replace(/\r\n/g, "\n");
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          (m) => `'sha256-${createHash("sha256").update(m[1], "utf8").digest("base64")}'`,
        );
        const policy = [
          "default-src 'self'",
          `script-src 'self' 'wasm-unsafe-eval' ${hashes.join(" ")}`.trim(),
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self'",
          `connect-src 'self' ${[...SEARCH_ORIGINS, ...TOOL_ORIGINS].join(" ")}`,
          "worker-src 'self' blob:",
          "frame-src 'self'",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'none'",
        ].join("; ");
        return html.replace("<head>", `<head>
    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

export default defineConfig({
  plugins: [svelte(), pwaPlugin(), orfLegacyPlugin(repoRoot), cspPlugin()],
  publicDir: "public",
  resolve: {
    alias: {
      "@brand": path.resolve(here, "../brand"),
    },
  },
  server: {
    fs: {
      allow: [".."],
    },
  },
  preview: {
    // ORF legacy assets are served by the plugin from ../web
  },
  appType: "spa",
});
