type NetInfo = {
  saveData?: boolean;
  effectiveType?: string;
  type?: string;
};

/** True when a large first download should wait for a tap. */
export function needsMobileDataWarning(): boolean {
  const nav = navigator as Navigator & { connection?: NetInfo };
  const c = nav.connection;
  if (c?.saveData) return true;
  if (c?.type === "wifi" || c?.type === "ethernet") return false;
  if (c?.type === "cellular") return true;
  if (c?.effectiveType === "slow-2g" || c?.effectiveType === "2g" || c?.effectiveType === "3g") return true;
  return window.matchMedia("(max-width: 860px)").matches;
}
