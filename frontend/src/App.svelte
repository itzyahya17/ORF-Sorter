<script lang="ts">
  import { onMount } from "svelte";
  import ComingSoon from "./components/ComingSoon.svelte";
  import Home from "./components/Home.svelte";
  import Projects from "./components/Projects.svelte";
  import Settings from "./components/Settings.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import Walkthrough from "./components/Walkthrough.svelte";
  import { getEnv, startDesktopHeartbeat } from "./lib/desktop";
  import { parsePath, routeTitle, type Route } from "./lib/router";
  import { APP_TOUR_KEY, hasSeen, walkthroughFor } from "./lib/walkthrough";
  import OrfSorterPage from "./tools/orf-sorter/OrfSorterPage.svelte";

  let route = $state<Route>(parsePath());
  let menuOpen = $state(false);
  let tourOpen = $state(false);
  let desktop = $state(false);
  let tour = $state(walkthroughFor("home"));

  function syncRoute() {
    route = parsePath();
    document.title = routeTitle(route);
    menuOpen = false;
    const next = walkthroughFor(
      route.name,
      route.name === "tool" ? route.tool.id : undefined,
      desktop,
    );
    tour = next;
    if (route.name === "tool" && route.tool.status === "ready" && !hasSeen(next.key)) {
      tourOpen = true;
    }
  }

  function openWalkthrough() {
    tour = walkthroughFor(route.name, route.name === "tool" ? route.tool.id : undefined, desktop);
    tourOpen = true;
  }

  onMount(() => {
    let stopHeartbeat = () => {};
    (async () => {
      const env = await getEnv();
      desktop = env.desktop;
      if (env.desktop) stopHeartbeat = startDesktopHeartbeat();
      syncRoute();
      const appTour = walkthroughFor("home", undefined, desktop);
      tour = appTour;
      if (!hasSeen(APP_TOUR_KEY) || (env.desktop && !env.tour_done)) tourOpen = true;
    })();
    const onPop = () => syncRoute();
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      stopHeartbeat();
    };
  });
</script>

<div class="shell">
  <button type="button" class="menu" aria-label="Open menu" onclick={() => (menuOpen = true)}>
    <span></span><span></span><span></span>
  </button>

  <Sidebar route={route} open={menuOpen} onWalkthrough={openWalkthrough} onClose={() => (menuOpen = false)} />

  <main class:flush={route.name === "tool" && route.tool.status === "ready"}>
    {#if route.name === "home"}
      <Home />
    {:else if route.name === "settings"}
      <Settings />
    {:else if route.name === "projects"}
      <Projects />
    {:else if route.name === "tool" && route.tool.id === "orf-sorter"}
      <OrfSorterPage />
    {:else if route.name === "tool"}
      <ComingSoon tool={route.tool} />
    {:else}
      <div class="missing">
        <h1>Page not found</h1>
        <p>That link is not part of BioLoom yet.</p>
      </div>
    {/if}
  </main>
</div>

<Walkthrough
  open={tourOpen}
  steps={tour.steps}
  storageKey={tour.key}
  desktop={desktop}
  onClose={() => (tourOpen = false)}
/>

<style>
  .shell {
    display: grid;
    grid-template-columns: 260px 1fr;
    height: 100%;
    min-height: 0;
  }
  main {
    padding: 24px 28px;
    overflow: auto;
    min-width: 0;
    min-height: 0;
  }
  main.flush {
    padding: 14px 16px 16px;
    display: flex;
    flex-direction: column;
  }
  .menu {
    display: none;
  }
  .missing h1 {
    margin: 0 0 8px;
    font-family: var(--disp);
  }
  .missing p {
    color: var(--ink2);
  }

  @media (max-width: 860px) {
    .shell {
      grid-template-columns: 1fr;
    }
    .menu {
      display: grid;
      gap: 5px;
      position: fixed;
      top: 12px;
      left: 12px;
      z-index: 30;
      width: 44px;
      height: 44px;
      place-content: center;
      border: 1px solid var(--rule);
      border-radius: 10px;
      background: var(--panel);
      padding: 10px;
    }
    .menu span {
      display: block;
      height: 2px;
      background: var(--ink);
      border-radius: 1px;
    }
    main {
      padding: 64px 16px 20px;
    }
    main.flush {
      padding-top: 64px;
    }
  }
</style>
