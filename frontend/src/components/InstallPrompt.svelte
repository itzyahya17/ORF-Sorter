<script lang="ts">
  import { onMount } from "svelte";
  import { getEnv } from "../lib/desktop";
  import { install, promptInstall } from "../lib/install.svelte";

  /** `ready`: the welcome walkthrough, privacy notice and cookie note are done, so the offer may show. */
  let { ready = true, onVisible }: { ready?: boolean; onVisible?: (open: boolean) => void } = $props();

  // Don't ask again: never shown again by itself. (A new key: the old "Not now" used to mean never.)
  const NEVER = "bioloom-install-never";
  // Not now: shown again from this visit number on (3 visits later).
  const LATER = "bioloom-install-later";
  // Visits to the site in this browser, counted once per page load.
  const VISITS = "bioloom-visits";
  const LATER_VISITS = 3;

  let eligible = $state(false);
  let desktop = $state(false);
  let closed = $state(false);
  let visit = 0;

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

  // How to install here: the browser's own dialog when it offers one, otherwise the way that works on this device.
  const mode = $derived(
    install.can ? "prompt" : install.ios ? "ios" : install.android ? "android" : install.windows ? "windows" : "other",
  );
  const show = $derived(
    !desktop && !install.standalone && !install.installed && (install.asked || (ready && eligible && !closed)),
  );
  $effect(() => onVisible?.(show));

  onMount(() => {
    visit = Number(read(VISITS) || 0) + 1;
    write(VISITS, String(visit));
    eligible = read(NEVER) !== "1" && visit >= Number(read(LATER) || 0);
    void getEnv().then((env) => (desktop = env.desktop));
  });

  function hide() {
    closed = true;
    install.asked = false;
  }
  /** The cross: hidden for now, offered again next visit. */
  function closeForNow() {
    hide();
  }
  /** Not now: offered again after a few more visits. */
  function later() {
    write(LATER, String(visit + LATER_VISITS));
    hide();
  }
  /** Don't ask again: never offered again by itself (the sidebar button still works). */
  function never() {
    write(NEVER, "1");
    hide();
  }

  async function installNow() {
    const r = await promptInstall();
    if (r === "accepted") hide();
    else if (r === "dismissed") later();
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
          {#if mode === "ios"}
            Tap Share, then Add to Home Screen. It opens like an app.
          {:else if mode === "android"}
            Open the browser menu (⋮), then tap Install app or Add to Home screen.
          {:else if mode === "windows"}
            Get the Windows app, or use Install in the address bar of Chrome or Edge.
          {:else if mode === "other"}
            In Chrome or Edge, click Install in the address bar. It opens like an app.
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
      {#if mode === "prompt"}
        <button type="button" class="primary" onclick={installNow}>Install</button>
      {:else if mode === "windows"}
        <a class="primary" href="/download">Download</a>
      {/if}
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
    text-decoration: none;
    text-align: center;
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
