export type ThemePref = "light" | "dark" | "system";

const PREF_KEY = "bioloom-theme-pref";
const LEGACY_PREF_KEY = "orf-theme-pref";
const RESOLVED_KEY = "bioloom-theme";
const LEGACY_RESOLVED_KEY = "orf-theme";

function mq(): MediaQueryList | null {
  try {
    return matchMedia("(prefers-color-scheme: dark)");
  } catch {
    return null;
  }
}

export function themePref(): ThemePref {
  try {
    const v = localStorage.getItem(PREF_KEY) || localStorage.getItem(LEGACY_PREF_KEY) || "light";
    if (v === "dark" || v === "system" || v === "light") return v;
  } catch {
    /* ignore */
  }
  return "light";
}

export function resolveTheme(pref: ThemePref = themePref()): "light" | "dark" {
  if (pref === "system") return mq()?.matches ? "dark" : "light";
  return pref;
}

export function applyThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(PREF_KEY, pref);
    localStorage.setItem(LEGACY_PREF_KEY, pref);
  } catch {
    /* ignore */
  }
  setTheme(resolveTheme(pref));
}

export function setTheme(theme: "light" | "dark"): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(RESOLVED_KEY, theme);
    localStorage.setItem(LEGACY_RESOLVED_KEY, theme);
  } catch {
    /* ignore */
  }
}

export function bootTheme(): void {
  setTheme(resolveTheme());
  const m = mq();
  if (!m) return;
  m.addEventListener("change", () => {
    if (themePref() === "system") setTheme(resolveTheme("system"));
  });
}
