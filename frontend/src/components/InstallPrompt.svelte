<script lang="ts">
  import { onMount } from "svelte";
  import { getEnv } from "../lib/desktop";

  /** `ready`: the welcome walkthrough, privacy notice and cookie note are done, so the offer may show. */
  let { ready = true, onVisible }: { ready?: boolean; onVisible?: (open: boolean) => void } = $props();

  interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  }

  // Don't ask again: never shown again.
  const DISMISS = "bioloom-install-dismiss";
  // Not now: shown again from this visit number on (3 visits later).
  const LATER = "bioloom-install-later";
  // Visits to the site in this browser, counted once per page load.
  const VISITS = "bioloom-visits";
  const LATER_VISITS = 3;

  let can = $state(false);
  let ios = $state(false);
  let closed = $state(false);
  let visit = 0;
  let deferred: BeforeInstallPromptEvent | null = null;

  const read = (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  const write = (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  };

  const show = $derived(ready && can && !closed);
  $effect(() => onVisible?.(show));

  onMount(() => {
    visit = Number(read(VISITS) || 0) + 1;
    write(VISITS, String(visit));
    const standalone =
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || read(DISMISS) === "1") return;
    if (visit < Number(read(LATER) || 0)) return;

    const ua = navigator.userAgent;
    const apple =
      /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    void getEnv().then((env) => {
      if (env.desktop || standalone) return;
      if (apple) {
        ios = true;
        can = true;
      }
    });

    const onPrompt = (event: Event) => {
      event.preventDefault();
      deferred = event as BeforeInstallPromptEvent;
      ios = false;
      can = true;
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  });

  /** The cross: hidden for now, offered again next visit. */
  function closeForNow() {
    closed = true;
  }
  /** Not now: offered again after a few more visits. */
  function later() {
    write(LATER, String(visit + LATER_VISITS));
    closed = true;
  }
  /** Don't ask again: never offered again in this browser. */
  function never() {
    write(DISMISS, "1");
    closed = true;
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    deferred = null;
    if (choice.outcome === "accepted") closed = true;
    else later();
  }
</script>

{#if show}
  <div class="install" role="region" aria-label="Install BioLoom">
    <button type="button" class="x" aria-label="Close" title="Close (ask again next time)" onclick={closeForNow}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
    </button>
    <div class="top">
      <img src="/brand/logos/bioloom-app.svg" width="44" height="44" alt="" />
      <div>
        <b>Install BioLoom</b>
        <p>
          {#if ios}
            Tap Share, then Add to Home Screen. It opens like an app.
          {:else}
            Opens like an app, in its own window. Your files stay here.
          {/if}
        </p>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="link" onclick={never}>Don't ask again</button>
      <span class="grow"></span>
      <button type="button" class="ghost" onclick={later}>Not now</button>
      {#if !ios}<button type="button" class="primary" onclick={install}>Install</button>{/if}
    </div>
  </div>
{/if}

<style>
  .install {
    position: fixed;
    z-index: 35;
    right: 16px;
    bottom: calc(16px + env(safe-area-inset-bottom));
    width: min(360px, calc(100% - 32px));
    padding: 14px 14px 12px;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--rule);
    border-radius: 14px;
    box-shadow: var(--shadow);
  }
  .top {
    display: flex;
    gap: 12px;
    align-items: center;
    padding-right: 22px;
  }
  .top img {
    flex: 0 0 auto;
    border-radius: 10px;
  }
  .top b {
    font-size: 15px;
  }
  .top p {
    margin: 2px 0 0;
    color: var(--ink2);
    font-size: 13px;
    line-height: 1.4;
  }
  .x {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink3);
  }
  .x:hover,
  .x:focus-visible {
    background: var(--bg);
    color: var(--ink);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
  }
  .grow {
    flex: 1;
  }
  .primary,
  .ghost,
  .link {
    white-space: nowrap;
  }
  .primary,
  .ghost {
    border-radius: 8px;
    padding: 7px 14px;
    font-weight: 650;
    font-size: 13.5px;
  }
  .primary {
    background: var(--std);
    color: var(--on-std);
    border: 0;
  }
  .ghost {
    background: transparent;
    border: 1px solid var(--rule);
    color: inherit;
  }
  .link {
    background: none;
    border: 0;
    padding: 6px 2px;
    color: var(--ink3);
    font-size: 12.5px;
    text-decoration: underline;
  }
  @media (max-width: 860px) {
    .install {
      /* Keep clear of the sidebar's icon strip on phones. */
      left: 70px;
      right: 10px;
      width: auto;
    }
    .x {
      width: 40px;
      height: 40px;
      top: 4px;
      right: 4px;
    }
    /* Two big buttons on one row, the quiet link under them. */
    .actions {
      flex-wrap: wrap;
    }
    .grow {
      display: none;
    }
    .primary,
    .ghost {
      flex: 1;
      min-height: 44px;
    }
    .link {
      order: 3;
      flex-basis: 100%;
      text-align: center;
      min-height: 36px;
    }
  }
</style>
