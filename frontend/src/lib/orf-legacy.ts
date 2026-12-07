/** Paths served from the legacy ORF Sorter `web/` folder (same origin). */
export const ORF_EMBED_PATH = "/orf-embed/";

/** Session key with project file ids that ORF Sorter should analyse when it opens (set by Gene prediction). */
export const ORF_OPEN_KEY = "bioloom-orf-open";

export const ORF_ROOT_FILES = new Set([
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

export const ORF_ROOT_DIRS = ["icons", "core", "api", "desktop", "sample_data"];

export function isOrfLegacyPath(pathname: string): boolean {
  if (pathname === "/orf-embed" || pathname === "/orf-embed/") return true;
  const bare = pathname.replace(/^\//, "");
  if (ORF_ROOT_FILES.has(bare)) return true;
  return ORF_ROOT_DIRS.some((d) => pathname === `/${d}` || pathname.startsWith(`/${d}/`));
}
