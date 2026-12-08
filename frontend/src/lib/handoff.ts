import type { DataKind } from "./tools";

/** One item passed from one tool to the next, for example a sequence from Search. */
export type Handoff = {
  kind: DataKind;
  name: string;
  text: string;
  fromTool: string;
  /** The tool that should open it. That tool is opened fresh, so it reads the item at once. */
  toTool?: string;
  /** Optional second file, for example a gene file (GFF3) that goes with a genome. */
  extra?: { name: string; text: string };
  /** For pages with two sequence boxes: what goes in the second box. */
  second?: { name: string; text: string };
};

const KEY = "bioloom-handoff";

// Kept in memory as well, because a whole genome can be too big for session storage.
let pending: Handoff | null = null;

export function setHandoff(item: Handoff): void {
  pending = item;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(item));
  } catch {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }
}

function read(): Handoff | null {
  if (pending) return pending;
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Handoff) : null;
  } catch {
    return null;
  }
}

/** The tool a waiting item is meant for, without taking it. */
export function handoffTarget(): string | undefined {
  return read()?.toTool;
}

/** Read and clear the pending item, if it is one this tool accepts. */
export function takeHandoff(accepts: DataKind[]): Handoff | null {
  const item = read();
  if (!item || !accepts.includes(item.kind)) return null;
  pending = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return item;
}
