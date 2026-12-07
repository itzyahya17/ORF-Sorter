import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  webServer: [
    {
      command: "python app/orf_sorter.py --no-browser --port 47313",
      url: "http://127.0.0.1:47313/api/ping",
      reuseExistingServer: true,
      timeout: 30_000,
    },
    {
      command: "npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
  use: {
    baseURL: "http://127.0.0.1:47313",
  },
});
