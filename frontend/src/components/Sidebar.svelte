<script lang="ts">
  import { onMount } from "svelte";
  import type { Route } from "../lib/router";
  import { navigate } from "../lib/router";
  import { SECTION_ORDER } from "../lib/tools";

  let {
    route,
    open = false,
    onWalkthrough,
    onClose,
  }: {
    route: Route;
    open?: boolean;
    onWalkthrough: () => void;
    onClose?: () => void;
  } = $props();

  let narrow = $state(false);

  onMount(() => {
    const mq = window.matchMedia("(max-width: 860px)");
    const sync = () => (narrow = mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  });

  function go(path: string) {
    navigate(path);
    onClose?.();
  }

  function sectionActive(section: string): boolean {
    return route.name === "tool" && route.tool.section === section;
  }
</script>

{#if open}
  <button type="button" class="scrim" aria-label="Close menu" onclick={() => onClose?.()}></button>
{/if}

<aside class:open aria-hidden={narrow && !open ? true : undefined}>
  <div class="brand">
    <img src="/brand/logos/bioloom-app-small.svg" width="28" height="28" alt="" />
    <span>BioLoom</span>
    <button type="button" class="close-nav" onclick={() => onClose?.()}>Close</button>
  </div>

  <nav aria-label="Main">
    <button type="button" aria-current={route.name === "home" ? "page" : undefined} onclick={() => go("/")}>
      <img src="/brand/icons/home.svg" width="18" height="18" alt="" />
      Home
    </button>
    <button
      type="button"
      aria-current={route.name === "projects" ? "page" : undefined}
      onclick={() => go("/projects")}
    >
      <img src="/brand/icons/projects.svg" width="18" height="18" alt="" />
      Projects
    </button>
    <button
      type="button"
      aria-current={route.name === "settings" ? "page" : undefined}
      onclick={() => go("/settings")}
    >
      <img src="/brand/icons/settings.svg" width="18" height="18" alt="" />
      Settings
    </button>
    <button type="button" onclick={() => onWalkthrough()}>
      <img src="/brand/icons/walkthrough.svg" width="18" height="18" alt="" />
      Walkthrough
    </button>
  </nav>

  <p class="label">Sections</p>
  <nav class="sections" aria-label="Sections">
    {#each SECTION_ORDER as section}
      <button
        type="button"
        class:on={sectionActive(section)}
        onclick={() => {
          go("/");
          queueMicrotask(() => document.getElementById(`sec-${section}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
        }}
      >
        {section}
      </button>
    {/each}
  </nav>

  <p class="copy">© Yahya Automation</p>
</aside>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && open) onClose?.();
  }}
/>

<style>
  .scrim {
    display: none;
  }
  aside {
    background: var(--side);
    color: var(--sidetx);
    padding: 18px 14px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    overflow: auto;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    color: #fff;
    font-family: var(--disp);
    font-size: 18px;
    font-weight: 600;
    padding: 2px 6px;
  }
  .close-nav {
    display: none;
    margin-left: auto;
    background: transparent;
    border: 1px solid rgba(255, 255, 255, 0.25);
    color: #fff;
    border-radius: 8px;
    padding: 6px 10px;
    font-size: 13px;
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  nav button {
    background: transparent;
    border: 0;
    color: inherit;
    text-align: left;
    padding: 9px 10px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 40px;
  }
  nav button img {
    opacity: 0.9;
    flex: 0 0 auto;
  }
  nav button[aria-current="page"],
  nav button.on,
  nav button:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #fff;
  }
  .label {
    margin: 8px 6px 0;
    font-size: 11px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.7;
  }
  .sections button {
    padding-left: 12px;
  }
  .copy {
    margin-top: auto;
    font-size: 12px;
    opacity: 0.75;
    padding: 8px 6px 0;
  }

  @media (max-width: 860px) {
    .scrim {
      display: block;
      position: fixed;
      inset: 0;
      z-index: 40;
      background: rgba(8, 16, 20, 0.45);
      border: 0;
      padding: 0;
    }
    aside {
      position: fixed;
      inset: 0 auto 0 0;
      width: min(300px, 86vw);
      z-index: 50;
      transform: translateX(-105%);
      transition: transform 0.2s ease;
      box-shadow: var(--shadow);
    }
    aside.open {
      transform: translateX(0);
      visibility: visible;
    }
    aside:not(.open) {
      visibility: hidden;
      pointer-events: none;
    }
    .close-nav {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
  }
</style>
