import fs from "node:fs";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Connect, Plugin } from "vite";
import { defineConfig } from "vite";
import { orfLegacyPlugin } from "./vite-plugin-orf-legacy.ts";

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

export default defineConfig({
  plugins: [svelte(), pwaPlugin(), orfLegacyPlugin(repoRoot)],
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
