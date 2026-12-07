export type DesktopEnv = {
  desktop: boolean;
  installed: boolean;
  bioloom_ui: boolean;
  name: string;
  projects_folder: string;
  projects_ok: boolean;
  tour_done: boolean;
  structures: "online" | "offline";
};

export type AppSettings = {
  desktop: boolean;
  installed: boolean;
  bioloom_ui: boolean;
  input_folder: string;
  output_folder: string;
  projects_folder: string;
  input_ok: boolean;
  output_ok: boolean;
  projects_ok: boolean;
  tour_done: boolean;
  structures: "online" | "offline";
};

const browserEnv: DesktopEnv = {
  desktop: false,
  installed: false,
  bioloom_ui: true,
  name: "BioLoom",
  projects_folder: "",
  projects_ok: false,
  tour_done: false,
  structures: "online",
};

let cached: DesktopEnv | null = null;
let pending: Promise<DesktopEnv> | null = null;

export async function getEnv(force = false): Promise<DesktopEnv> {
  if (cached && !force) return cached;
  if (pending && !force) return pending;
  pending = (async () => {
    try {
      const r = await fetch("/api/env", { signal: AbortSignal.timeout(4000) });
      if (!r.ok) {
        cached = browserEnv;
        return cached;
      }
      const d = (await r.json()) as Partial<DesktopEnv>;
      cached = {
        desktop: !!d.desktop,
        installed: !!d.installed,
        bioloom_ui: d.bioloom_ui !== false,
        name: d.name || "BioLoom",
        projects_folder: d.projects_folder || "",
        projects_ok: !!d.projects_ok,
        tour_done: !!d.tour_done,
        structures: d.structures === "offline" ? "offline" : "online",
      };
      return cached;
    } catch {
      cached = browserEnv;
      return cached;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

export function isDesktopCached(): boolean {
  return !!cached?.desktop;
}

export async function loadSettings(): Promise<AppSettings> {
  const r = await fetch("/api/settings");
  if (!r.ok) throw new Error("Could not load settings");
  const d = await r.json();
  return {
    desktop: !!d.desktop,
    installed: !!d.installed,
    bioloom_ui: !!d.bioloom_ui,
    input_folder: d.input_folder || "",
    output_folder: d.output_folder || "",
    projects_folder: d.projects_folder || "",
    input_ok: !!d.input_ok,
    output_ok: !!d.output_ok,
    projects_ok: !!d.projects_ok,
    tour_done: !!d.tour_done,
    structures: d.structures === "offline" ? "offline" : "online",
  };
}

export async function setStructuresMode(mode: "online" | "offline"): Promise<void> {
  const r = await fetch("/api/prefs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structures: mode }),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  if (cached) cached.structures = mode;
}

export async function setupFolder(
  kind: "projects" | "input" | "output",
  path: string,
  create = true,
): Promise<string> {
  const r = await fetch("/api/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, path, create }),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  if (cached && kind === "projects") {
    cached.projects_folder = d.folder;
    cached.projects_ok = true;
  }
  return d.folder as string;
}

export async function openFolder(kind: "projects" | "input" | "output", path?: string): Promise<void> {
  await fetch("/api/open_folder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, path: path || "" }),
  });
}

export async function markTourDone(): Promise<void> {
  await fetch("/api/tour_done", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (cached) cached.tour_done = true;
}

export type FolderList = {
  path: string;
  parent: string | null;
  dirs: { name: string; path: string }[];
  files?: number | null;
};

export async function listFolders(path: string): Promise<FolderList> {
  const r = await fetch("/api/folders?path=" + encodeURIComponent(path || "drives"));
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d as FolderList;
}

export type PlaceSuggest = {
  label: string;
  path: string;
  exists: boolean;
  files?: number | null;
};

export async function loadLocations(): Promise<{
  desktop: string | null;
  places: { label: string; path: string }[];
  projects: PlaceSuggest[];
  input: PlaceSuggest[];
  output: PlaceSuggest[];
}> {
  const r = await fetch("/api/locations");
  return r.json();
}

/** Keep the desktop Python process alive while the window is open. */
export function startDesktopHeartbeat(): () => void {
  const ping = () => {
    void fetch("/api/ping").catch(() => {});
  };
  ping();
  const id = window.setInterval(ping, 5000);
  const onHide = () => {
    try {
      navigator.sendBeacon("/api/bye", "{}");
    } catch {
      /* ignore */
    }
  };
  window.addEventListener("pagehide", onHide);
  return () => {
    window.clearInterval(id);
    window.removeEventListener("pagehide", onHide);
  };
}
