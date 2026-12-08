/**
 * Tools the user has open. Each stays loaded (hidden) when another page is shown,
 * so switching tools from the sidebar keeps what was typed and found.
 */
const MAX_OPEN = 8;

let serial = 0;

export const openTools = $state<{ list: { id: string; key: number }[] }>({ list: [] });

/** Add a tool, or bring it to the end of the list. `fresh` reloads it (used when data is passed to it). */
export function keepOpen(id: string, fresh = false): void {
  const list = openTools.list;
  const at = list.findIndex((t) => t.id === id);
  if (at >= 0 && !fresh) return;
  if (at >= 0) list.splice(at, 1);
  list.push({ id, key: ++serial });
  // Drop the oldest tool when too many are open, so memory stays low on phones.
  while (list.length > MAX_OPEN) list.shift();
}

export function closeTool(id: string): void {
  const at = openTools.list.findIndex((t) => t.id === id);
  if (at >= 0) openTools.list.splice(at, 1);
}
