/**
 * The browser's "install this app" offer, shared by the install card and the sidebar's Get the app button.
 * Chrome, Edge and Android fire `beforeinstallprompt` when the site can be installed; Safari on iPhone and
 * iPad has no such event, so there the card explains Share, then Add to Home Screen.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const install = $state({
  /** The browser offered to install (an Install button works). */
  can: false,
  /** iPhone or iPad: install by hand from the Share menu. */
  ios: false,
  /** Already running as an installed app. */
  standalone: false,
  /** Already installed on this device, seen from a browser tab (Chrome and Edge can tell). */
  installed: false,
  /** Android phone or tablet: install from the browser menu when no dialog is offered. */
  android: false,
  /** Windows computer: the Windows app can be downloaded. */
  windows: false,
  /** Asked for from the sidebar: show the card now, whatever was chosen before. */
  asked: false,
});

let deferred: BeforeInstallPromptEvent | null = null;
let started = false;

/** Start listening as early as possible: the browser may fire the offer before the app has drawn. */
export function initInstall(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  install.standalone =
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ua = navigator.userAgent;
  install.ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  install.android = /Android/i.test(ua);
  install.windows = /Windows/i.test(ua);
  // The browser may hold back its install dialog (already installed, or turned down a short while ago).
  // Chrome and Edge can say whether this site is installed; the manifest lists itself for that.
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  nav.getInstalledRelatedApps?.()
    .then((apps) => {
      if (apps.length) install.installed = true;
    })
    .catch(() => {});
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    install.can = true;
    install.ios = false;
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    install.can = false;
    install.asked = false;
    install.installed = true;
  });
}

/** Shows the browser's own install dialog. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "none"> {
  if (!deferred) return "none";
  const d = deferred;
  await d.prompt();
  const choice = await d.userChoice;
  if (choice.outcome === "accepted") {
    deferred = null;
    install.can = false;
  }
  return choice.outcome;
}
