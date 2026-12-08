<script lang="ts">
  import { onMount } from "svelte";
  import type { Route } from "../lib/router";
  import { goBack, navigate } from "../lib/router";
  import { getEnv } from "../lib/desktop";
  import { install, promptInstall } from "../lib/install.svelte";
  import { openTools } from "../lib/open-tools.svelte";
  import { getTool, relatedTools, SECTION_ORDER, sectionIcon, type ToolDef, type ToolSection } from "../lib/tools";

  let {
    route,
    open = false,
    slim = false,
    onToggleSlim,
    onOpen,
    onWalkthrough,
    onClose,
    onCloseTool,
  }: {
    route: Route;
    open?: boolean;
    slim?: boolean;
    onToggleSlim?: () => void;
    /** Phones: widen the icon strip over the page. */
    onOpen?: () => void;
    onWalkthrough: () => void;
    onClose?: () => void;
    onCloseTool?: (id: string) => void;
  } = $props();

  const current = $derived(route.name === "tool" ? route.tool : null);
  const currentId = $derived(current?.id ?? "");
  const related = $derived(current ? relatedTools(current.id) : null);
  const relatedIds = $derived(new Set(related ? [...related.next, ...related.before, ...related.section].map((t) => t.id) : []));
  // Other open tools that are not in the related list, so the user can get back to them.
  const openList = $derived(
    openTools.list.map((t) => getTool(t.id)).filter((t): t is ToolDef => !!t && t.id !== currentId && !relatedIds.has(t.id)),
  );

  function closeOne(id: string) {
    onCloseTool?.(id);
    if (id === currentId) go("/");
  }

  let narrow = $state(false);
  let desktop = $state(false);
  void getEnv().then((env) => (desktop = env.desktop));
  const showGetApp = $derived(!desktop && !install.standalone && !install.installed);

  /** Get the app: the browser's install dialog when it offers one, the steps on iPhone, else the Windows download page. */
  async function getApp() {
    onClose?.();
    if (install.can) {
      await promptInstall();
      return;
    }
    // No install dialog from this browser: the card explains the way that works here.
    install.asked = true;
  }

  onMount(() => {
    const mq = window.matchMedia("(max-width: 860px)");
    const sync = () => (narrow = mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  });

  // Computers: the user picks wide or icons only. Phones: always the icon strip, widened over the page when open.
  const isSlim = $derived(narrow ? !open : slim);
  function toggle() {
    if (!narrow) onToggleSlim?.();
    else if (open) onClose?.();
    else onOpen?.();
  }

  function go(path: string) {
    navigate(path);
    onClose?.();
  }

  /** Opens All tools at this section. */
  function goSection(sec: ToolSection) {
    if (route.name !== "home") navigate("/");
    onClose?.();
    requestAnimationFrame(() => document.getElementById(`sec-${sec}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

</script>

{#if open}
  <button type="button" class="scrim" aria-label="Close menu" onclick={() => onClose?.()}></button>
{/if}

<aside class:open class:slim={isSlim}>
  <div class="brand">
    <button type="button" class="home-link" onclick={() => go("/")} aria-label="BioLoom home">
      <img src="/brand/logos/bioloom-mark-dark.svg" width="30" height="30" alt="" />
      <span>BioLoom</span>
    </button>
    <button type="button" class="slim-toggle" onclick={toggle} aria-label={isSlim ? "Widen the sidebar" : "Shrink the sidebar"} title={isSlim ? "Widen the sidebar" : "Shrink the sidebar"} aria-expanded={!isSlim}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={isSlim ? "M6 3.5 10.5 8 6 12.5" : "M10 3.5 5.5 8l4.5 4.5"} fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </button>
  </div>

  {#if current && related}
    <div class="navrow">
      <button type="button" class="back" aria-label="Back" title="Back to the last page" onclick={() => { goBack(); onClose?.(); }}>
        <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M13 8H3.5M7.5 3.5 3 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
      <button type="button" class="back home" aria-label="Home" title="Home: all tools" onclick={() => go("/")}>
        <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M2.5 7.5 8 3l5.5 4.5M4 6.5V13h3v-3.2h2V13h3V6.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
    </div>
    <div class="here" title={current.name}>
      <img src={current.icon} width="28" height="28" alt="" />
      <div><b>{current.name}</b><span>{current.section}</span></div>
    </div>
    {#snippet group(title: string, list: ToolDef[], icon?: string)}
      {#if list.length}
        <p class="label">{#if icon}<img src={icon} width="14" height="14" alt="" />{/if}{title}</p>
        <nav class="list" aria-label={title}>
          {#each list as t (t.id)}
            <button type="button" class="tool" title={t.name} onclick={() => go(t.route)}>
              <img src={t.icon} width="20" height="20" alt="" />
              <span>{t.name}</span>
            </button>
          {/each}
        </nav>
      {/if}
    {/snippet}
    {@render group("Next steps", related.next)}
    {@render group("Comes before", related.before)}
    {@render group(`More in ${current.section}`, related.section, sectionIcon(current.section))}
  {:else}
    <nav aria-label="Main">
      <button type="button" title="All tools" aria-current={route.name === "home" ? "page" : undefined} onclick={() => go("/")}>
        <img src="/brand/icons/home.svg" width="20" height="20" alt="" />
        <span class="txt">All tools</span>
      </button>
      <button type="button" title="Projects" aria-current={route.name === "projects" ? "page" : undefined} onclick={() => go("/projects")}>
        <img src="/brand/icons/projects.svg" width="20" height="20" alt="" />
        <span class="txt">Projects</span>
      </button>
      <button type="button" title="Settings" aria-current={route.name === "settings" ? "page" : undefined} onclick={() => go("/settings")}>
        <img src="/brand/icons/settings.svg" width="20" height="20" alt="" />
        <span class="txt">Settings</span>
      </button>
      <button type="button" title="Walkthrough" onclick={() => onWalkthrough()}>
        <img src="/brand/icons/walkthrough.svg" width="20" height="20" alt="" />
        <span class="txt">Walkthrough</span>
      </button>
      {#if showGetApp}
        <button type="button" title="Get the app" onclick={getApp}>
          <img src="/brand/icons/get-app.svg" width="20" height="20" alt="" />
          <span class="txt">Get the app</span>
        </button>
      {/if}
    </nav>
    <p class="label">Sections</p>
    <nav class="list" aria-label="Sections">
      {#each SECTION_ORDER as sec}
        <button type="button" class="tool" title={sec} onclick={() => goSection(sec)}>
          <img src={sectionIcon(sec)} width="20" height="20" alt="" />
          <span>{sec}</span>
        </button>
      {/each}
    </nav>
  {/if}

  {#if openList.length}
    <p class="label">Still open</p>
    <ul class="open-tools" aria-label="Still open">
      {#each openList as t (t.id)}
        <li>
          <button type="button" class="tool" title={t.name} onclick={() => go(t.route)}>
            <img src={t.icon} width="20" height="20" alt="" />
            <span>{t.name}</span>
          </button>
          <button type="button" class="x" aria-label={`Close ${t.name}`} title="Close" onclick={() => closeOne(t.id)}>
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if current}
    <nav class="foot" aria-label="Main">
      <button type="button" title="All tools" onclick={() => go("/")}><img src="/brand/icons/home.svg" width="20" height="20" alt="" /><span>All tools</span></button>
      <button type="button" title="Projects" onclick={() => go("/projects")}><img src="/brand/icons/projects.svg" width="20" height="20" alt="" /><span>Projects</span></button>
      <button type="button" title="Settings" onclick={() => go("/settings")}><img src="/brand/icons/settings.svg" width="20" height="20" alt="" /><span>Settings</span></button>
      <button type="button" title="Walkthrough" onclick={() => onWalkthrough()}><img src="/brand/icons/walkthrough.svg" width="20" height="20" alt="" /><span>Walkthrough</span></button>
    </nav>
  {/if}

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
    padding: 0 2px 4px;
  }
  .home-link {
    display: flex;
    align-items: center;
    gap: 9px;
    background: none;
    border: 0;
    padding: 2px 4px;
    color: #fff;
    font-family: var(--disp);
    font-size: 19px;
    font-weight: 600;
    border-radius: 8px;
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
    flex: 0 0 auto;
    border-radius: 5px;
  }
  nav button[aria-current="page"],
  nav button:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #fff;
  }
  .label {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 6px 6px -6px;
    font-size: 11px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.7;
  }
  .navrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .back {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #fff;
    border-radius: 999px;
  }
  .back:hover,
  .back:focus-visible {
    background: rgba(255, 255, 255, 0.16);
  }
  .here {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.07);
  }
  .here div {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .here b {
    color: #fff;
    font-size: 14.5px;
  }
  .here span {
    font-size: 12px;
    opacity: 0.7;
  }
  .list {
    gap: 1px;
  }
  .foot {
    margin-top: auto;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 2px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    padding-top: 10px;
  }
  .foot button {
    flex-direction: column;
    gap: 3px;
    font-size: 10.5px;
    padding: 6px 2px;
    text-align: center;
    justify-content: center;
    min-height: 48px;
  }
  .foot + .copy {
    margin-top: 0;
    padding-top: 2px;
  }
  .tool {
    min-height: 34px;
    padding: 6px 8px;
    font-size: 13.5px;
    gap: 9px;
  }
  .tool span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .open-tools {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .open-tools li {
    display: flex;
    align-items: center;
    border-radius: 8px;
  }
  .open-tools li:hover {
    background: rgba(255, 255, 255, 0.1);
  }
  .open-tools .tool {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: 0;
    color: inherit;
    display: flex;
    align-items: center;
    text-align: left;
  }
  .x {
    flex: 0 0 auto;
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    background: none;
    border: 0;
    color: inherit;
    opacity: 0.65;
    border-radius: 6px;
    margin-right: 2px;
  }
  .x:hover,
  .x:focus-visible {
    opacity: 1;
    background: rgba(255, 255, 255, 0.12);
  }
  /* Always at the bottom of the open sidebar (hidden only when it is shrunk to icons). */
  .copy {
    margin: auto 0 0;
    font-size: 12.5px;
    opacity: 0.85;
    padding: 10px 6px 0;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    flex: 0 0 auto;
  }

  .slim-toggle {
    margin-left: auto;
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    background: transparent;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 8px;
    color: #fff;
    flex: 0 0 auto;
  }
  .slim-toggle:hover,
  .slim-toggle:focus-visible {
    background: rgba(255, 255, 255, 0.12);
  }

  /* Shrunk sidebar: icons only, names in the tooltip. Computers only; phones use the menu. */
  aside.slim {
    padding: 14px 10px;
    align-items: center;
    gap: 10px;
  }
  aside.slim .brand {
    flex-direction: column;
    gap: 10px;
    padding: 0;
  }
  aside.slim .slim-toggle {
    margin: 0;
  }
  aside.slim .home-link span,
  aside.slim .txt,
  aside.slim .label,
  aside.slim .here div,
  aside.slim .tool span,
  aside.slim .foot span,
  aside.slim .copy,
  aside.slim .x {
    display: none;
  }
  aside.slim nav,
  aside.slim .open-tools {
    width: 100%;
    align-items: center;
  }
  aside.slim nav button,
  aside.slim .tool {
    justify-content: center;
    padding: 8px;
    width: 44px;
    min-height: 40px;
  }
  aside.slim .navrow {
    flex-direction: column;
    gap: 6px;
  }
  aside.slim .here {
    padding: 6px;
  }
  aside.slim .list::before,
  aside.slim .open-tools::before {
    content: "";
    display: block;
    width: 28px;
    margin: 0 auto 4px;
    border-top: 1px solid rgba(255, 255, 255, 0.16);
  }
  aside.slim .foot {
    grid-template-columns: 1fr;
    width: 100%;
    justify-items: center;
  }
  aside.slim .foot button {
    min-height: 40px;
  }

  /* Short screens: tighter rows so the sidebar fits without scrolling. */
  @media (max-height: 760px) {
    aside {
      gap: 6px;
      padding-top: 12px;
      padding-bottom: 10px;
    }
    nav button {
      min-height: 34px;
      padding-top: 6px;
      padding-bottom: 6px;
    }
    .tool {
      min-height: 28px;
      padding-top: 3px;
      padding-bottom: 3px;
    }
    .label {
      margin-top: 2px;
    }
    aside.slim nav button,
    aside.slim .tool {
      min-height: 34px;
      padding: 5px 8px;
    }
    aside.slim .navrow {
      gap: 4px;
    }
    .copy {
      padding-top: 4px;
    }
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
    /* Phones: a strip of icons that is always there, widened over the page with the arrow. */
    aside {
      position: fixed;
      inset: 0 auto 0 0;
      width: min(300px, 86vw);
      z-index: 50;
      padding-top: calc(14px + env(safe-area-inset-top));
      padding-bottom: calc(14px + env(safe-area-inset-bottom));
      box-shadow: var(--shadow);
    }
    aside.slim {
      width: 60px;
      padding-left: 8px;
      padding-right: 8px;
      box-shadow: none;
    }
    .tool {
      min-height: 44px;
    }
    .back {
      width: 44px;
      height: 44px;
    }
    .x {
      width: 44px;
      height: 44px;
    }
    .slim-toggle {
      width: 40px;
      height: 40px;
    }
  }
</style>
