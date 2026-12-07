import { getEnv } from "./desktop";

export type ProjectMeta = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  path?: string;
};

export type ProjectFile = {
  id: string;
  projectId: string;
  name: string;
  mime: string;
  size: number;
  createdAt: number;
  sourceTool?: string;
  path?: string;
};

const DB_NAME = "bioloom-projects";
const DB_VERSION = 1;
const META = "projects";
const FILES = "files";
const BLOBS = "blobs";
const ACTIVE_KEY = "bioloom-active-project";

type Listener = () => void;
const listeners = new Set<Listener>();

function notify(): void {
  for (const fn of listeners) fn();
}

export function onProjectsChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function useDisk(): Promise<boolean> {
  const env = await getEnv();
  return env.desktop;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META)) {
        db.createObjectStore(META, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(FILES)) {
        const store = db.createObjectStore(FILES, { keyPath: "id" });
        store.createIndex("byProject", "projectId", { unique: false });
      }
      if (!db.objectStoreNames.contains(BLOBS)) {
        db.createObjectStore(BLOBS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Could not open projects database"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Project write failed"));
    tx.onabort = () => reject(tx.error || new Error("Project write aborted"));
  });
}

function reqOf<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Project read failed"));
  });
}

function uid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_KEY, id);
    else localStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* ignore */
  }
  notify();
}

export async function projectsNeedSetup(): Promise<boolean> {
  if (!(await useDisk())) return false;
  const r = await fetch("/api/bioloom/projects");
  const d = await r.json();
  return !!d.needs_setup;
}

export async function listProjects(): Promise<ProjectMeta[]> {
  if (await useDisk()) {
    const r = await fetch("/api/bioloom/projects");
    const d = await r.json();
    if (d.needs_setup) return [];
    return (d.projects as ProjectMeta[]) || [];
  }
  const db = await openDb();
  const list = await reqOf(db.transaction(META).objectStore(META).getAll());
  db.close();
  return (list as ProjectMeta[]).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function createProject(name: string): Promise<ProjectMeta> {
  if (await useDisk()) {
    const r = await fetch("/api/bioloom/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() || "Untitled project" }),
    });
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    setActiveProjectId(d.id);
    notify();
    return d as ProjectMeta;
  }
  const trimmed = name.trim() || "Untitled project";
  const now = Date.now();
  const project: ProjectMeta = {
    id: uid(),
    name: trimmed,
    createdAt: now,
    updatedAt: now,
  };
  const db = await openDb();
  const tx = db.transaction(META, "readwrite");
  tx.objectStore(META).put(project);
  await txDone(tx);
  db.close();
  setActiveProjectId(project.id);
  notify();
  return project;
}

export async function renameProject(id: string, name: string): Promise<void> {
  if (await useDisk()) {
    const r = await fetch("/api/bioloom/project_rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name }),
    });
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    notify();
    return;
  }
  const db = await openDb();
  const tx = db.transaction(META, "readwrite");
  const store = tx.objectStore(META);
  const cur = (await reqOf(store.get(id))) as ProjectMeta | undefined;
  if (!cur) {
    db.close();
    throw new Error("Project not found");
  }
  cur.name = name.trim() || cur.name;
  cur.updatedAt = Date.now();
  store.put(cur);
  await txDone(tx);
  db.close();
  notify();
}

export async function deleteProject(id: string): Promise<void> {
  if (await useDisk()) {
    const r = await fetch("/api/bioloom/project_delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    if (getActiveProjectId() === id) setActiveProjectId(null);
    notify();
    return;
  }
  const db = await openDb();
  const files = (await reqOf(
    db.transaction(FILES).objectStore(FILES).index("byProject").getAll(id),
  )) as ProjectFile[];
  const tx = db.transaction([META, FILES, BLOBS], "readwrite");
  tx.objectStore(META).delete(id);
  for (const f of files) {
    tx.objectStore(FILES).delete(f.id);
    tx.objectStore(BLOBS).delete(f.id);
  }
  await txDone(tx);
  db.close();
  if (getActiveProjectId() === id) setActiveProjectId(null);
  notify();
}

export async function listFiles(projectId: string): Promise<ProjectFile[]> {
  if (await useDisk()) {
    const r = await fetch("/api/bioloom/projects/" + encodeURIComponent(projectId) + "/files");
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    return (d.files as ProjectFile[]) || [];
  }
  const db = await openDb();
  const list = await reqOf(
    db.transaction(FILES).objectStore(FILES).index("byProject").getAll(projectId),
  );
  db.close();
  return (list as ProjectFile[]).sort((a, b) => b.createdAt - a.createdAt);
}

export async function addFile(
  projectId: string,
  file: File | Blob,
  name: string,
  sourceTool?: string,
): Promise<ProjectFile> {
  if (await useDisk()) {
    const q =
      "/api/bioloom/projects/" +
      encodeURIComponent(projectId) +
      "/files?name=" +
      encodeURIComponent(name) +
      (sourceTool ? "&tool=" + encodeURIComponent(sourceTool) : "");
    const r = await fetch(q, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    notify();
    return d as ProjectFile;
  }
  const meta: ProjectFile = {
    id: uid(),
    projectId,
    name,
    mime: file.type || "application/octet-stream",
    size: file.size,
    createdAt: Date.now(),
    sourceTool,
  };
  const db = await openDb();
  const tx = db.transaction([FILES, BLOBS, META], "readwrite");
  tx.objectStore(FILES).put(meta);
  tx.objectStore(BLOBS).put({ id: meta.id, blob: file });
  const project = (await reqOf(tx.objectStore(META).get(projectId))) as ProjectMeta | undefined;
  if (project) {
    project.updatedAt = Date.now();
    tx.objectStore(META).put(project);
  }
  await txDone(tx);
  db.close();
  notify();
  return meta;
}

export async function getFileBlob(fileId: string): Promise<Blob | null> {
  if (await useDisk()) {
    const r = await fetch("/api/bioloom/files/" + encodeURIComponent(fileId));
    if (!r.ok) return null;
    return r.blob();
  }
  const db = await openDb();
  const row = (await reqOf(db.transaction(BLOBS).objectStore(BLOBS).get(fileId))) as
    | { id: string; blob: Blob }
    | undefined;
  db.close();
  return row?.blob || null;
}

export async function deleteFile(fileId: string): Promise<void> {
  if (await useDisk()) {
    const r = await fetch("/api/bioloom/file_delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: fileId }),
    });
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    notify();
    return;
  }
  const db = await openDb();
  const tx = db.transaction([FILES, BLOBS], "readwrite");
  tx.objectStore(FILES).delete(fileId);
  tx.objectStore(BLOBS).delete(fileId);
  await txDone(tx);
  db.close();
  notify();
}

export async function ensureDefaultProject(): Promise<ProjectMeta> {
  if (await useDisk()) {
    if (await projectsNeedSetup()) {
      throw new Error("Choose a projects folder in Settings first.");
    }
  }
  const existing = await listProjects();
  if (existing.length) {
    const active = getActiveProjectId();
    if (!active || !existing.some((p) => p.id === active)) setActiveProjectId(existing[0].id);
    return existing.find((p) => p.id === getActiveProjectId()) || existing[0];
  }
  return createProject("My project");
}

export function formatBytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  if (n >= 1e3) return `${Math.max(1, Math.round(n / 1e3))} KB`;
  return `${n} B`;
}
