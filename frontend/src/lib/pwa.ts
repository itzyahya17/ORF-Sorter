import { getEnv } from "./desktop";

/** Register the offline shell. Skipped in dev and in the desktop app. */
export async function registerPwa(): Promise<void> {
  if (!import.meta.env.PROD) return;
  if (!("serviceWorker" in navigator)) return;
  try {
    const env = await getEnv();
    if (env.desktop) return;
    await navigator.serviceWorker.register("/bioloom-sw.js", { scope: "/" });
  } catch {
    /* The app still works online if the worker cannot install. */
  }
}
