/**
 * App-wide settings that are fixed in the build. Change values here, not in the tools.
 */

/**
 * EBI asks every job (Clustal Omega, MUSCLE, BLAST) for a contact email, in case a job causes trouble.
 * This is the app's own address. A user can set their own in Settings; see ebiEmail().
 */
export const EBI_DEFAULT_EMAIL = "bioloom.app@gmail.com";

const EBI_EMAIL_KEY = "bioloom-ebi-email";

/** A simple shape check, the same kind EBI does: something@something.tld, no spaces. */
export function isEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}

/** The address saved in Settings, or "" when none is saved. */
export function savedEbiEmail(): string {
  try {
    return localStorage.getItem(EBI_EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

/** Save the user's address. An empty value goes back to the default. */
export function setEbiEmail(v: string): void {
  const t = v.trim();
  try {
    if (t) localStorage.setItem(EBI_EMAIL_KEY, t);
    else localStorage.removeItem(EBI_EMAIL_KEY);
  } catch {
    /* storage blocked: the default is used */
  }
}

/** The address sent with EBI jobs: the user's if it is set and valid, otherwise the default. */
export function ebiEmail(): string {
  const v = savedEbiEmail();
  return v && isEmail(v) ? v.trim() : EBI_DEFAULT_EMAIL;
}
