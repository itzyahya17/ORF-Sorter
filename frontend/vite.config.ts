import { svelte } from "@sveltejs/vite-plugin-svelte";
import path from "node:path";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte()],
  publicDir: "public",
  resolve: {
    alias: {
      "@brand": path.resolve(__dirname, "../brand"),
    },
  },
  server: {
    fs: {
      allow: [".."],
    },
  },
});
