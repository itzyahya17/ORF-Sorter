import { svelte } from "@sveltejs/vite-plugin-svelte";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { orfLegacyPlugin } from "./vite-plugin-orf-legacy.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");

export default defineConfig({
  plugins: [svelte(), orfLegacyPlugin(repoRoot)],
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
