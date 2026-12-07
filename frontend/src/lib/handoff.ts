import type { DataKind } from "./tools";

/** One item passed from one tool to the next, for example a sequence from Search. */
export type Handoff = {
  kind: DataKind;
  name: string;
  text: string;
  fromTool: string;
};

const KEY = "bioloom-handoff";

export function setHandoff(item: Handoff): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(item));
  } catch {
    /* Too big for session storage; the tool opens empty. */
  }
}

/** Read and clear the pending item, if it is one this tool accepts. */
export function takeHandoff(accepts: DataKind[]): Handoff | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const item = JSON.parse(raw) as Handoff;
    if (!accepts.includes(item.kind)) return null;
    sessionStorage.removeItem(KEY);
    return item;
  } catch {
    return null;
  }
}
