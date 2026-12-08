<script lang="ts">
  import { onMount } from "svelte";
  import ComingSoon from "./components/ComingSoon.svelte";
  import Home from "./components/Home.svelte";
  import Consent from "./components/Consent.svelte";
  import InstallPrompt from "./components/InstallPrompt.svelte";
  import Privacy from "./components/Privacy.svelte";
  import Projects from "./components/Projects.svelte";
  import Settings from "./components/Settings.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import Walkthrough from "./components/Walkthrough.svelte";
  import { getEnv, startDesktopHeartbeat } from "./lib/desktop";
  import { handoffTarget } from "./lib/handoff";
  import { closeTool, keepOpen, openTools } from "./lib/open-tools.svelte";
  import { parsePath, routeTitle, type Route } from "./lib/router";
  import { toolPages } from "./lib/tool-pages";
  import { getTool } from "./lib/tools";
  import { autoTour } from "./lib/experience";
  import { APP_TOUR_KEY, hasSeen, walkthroughFor } from "./lib/walkthrough";
  let route = $state<Route>(parsePath());
  let menuOpen = $state(false);
  // On a computer screen the sidebar can shrink to a strip of icons. Remembered on this device.
  const SLIM_KEY = "bioloom-side-slim";
  let slim = $state(typeof localStorage !== "undefined" && localStorage.getItem(SLIM_KEY) === "1");
  function toggleSlim() {
    slim = !slim;
    try {
      localStorage.setItem(SLIM_KEY, slim ? "1" : "0");
    } catch {
      /* private mode: just not remembered */
    }
  }
  let installOn = $state(false);
  let tourOpen = $state(false);
  // First visit order: welcome walkthrough, then the privacy notice and cookie note, then the install offer.
  let envReady = $state(false);
  let welcomeDone = $state(false);
  let consentDone = $state(false);
  let desktop = $state(false);
  let tour = $state(walkthroughFor("home"));

  const routeKey = (r: Route) => (r.name === "tool" ? `tool:${r.tool.id}` : r.name);

  function syncRoute() {
    // Keep the same route object for the same page, so an open tool is not rebuilt (and typed input kept).
    const parsed = parsePath();
    if (routeKey(parsed) !== routeKey(route)) route = parsed;
    if (route.name === "tool" && route.tool.status === "ready" && toolPages[route.tool.id]) {
      // A tool that is sent data opens fresh, so it reads the data; otherwise it keeps its state.
      keepOpen(route.tool.id, handoffTarget() === route.tool.id);
    }
    document.title = routeTitle(route);
    menuOpen = false;
    const next = walkthroughFor(
      route.name,
      route.name === "tool" ? route.tool.id : undefined,
      desktop,
    );
    tour = next;
    if (route.name === "tool" && route.tool.status === "ready" && !hasSeen(next.key) && hasSeen(APP_TOUR_KEY) && autoTour(route.tool.id)) {
      tourOpen = true;
    }
  }

  function openWalkthrough() {
    tour = walkthroughFor(route.name, route.name === "tool" ? route.tool.id : undefined, desktop);
    tourOpen = true;
  }

  onMount(() => {
    let stopHeartbeat = () => {};
    // The Windows app always runs on this computer's own address. Anywhere else it is the website,
    // so the privacy notice can show at once instead of waiting for the desktop check.
    if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) {
      welcomeDone = hasSeen(APP_TOUR_KEY);
      envReady = true;
    }
    (async () => {
      const env = await getEnv();
      desktop = env.desktop;
      if (env.desktop) stopHeartbeat = startDesktopHeartbeat();
      syncRoute();
      // The welcome tour comes first. The tool tour plays the next time the tool opens.
      if (!hasSeen(APP_TOUR_KEY) || (env.desktop && !env.tour_done)) {
        tour = walkthroughFor("home", undefined, desktop);
        tourOpen = true;
      }
      welcomeDone = hasSeen(APP_TOUR_KEY);
      envReady = true;
    })();
    const onPop = () => syncRoute();
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      stopHeartbeat();
    };
  });
</script>

<div class="shell" class:nav-open={menuOpen} class:install={installOn} class:slim>

  <Sidebar route={route} open={menuOpen} {slim} onToggleSlim={toggleSlim} onOpen={() => (menuOpen = true)} onCloseTool={(id) => closeTool(id)} onWalkthrough={openWalkthrough} onClose={() => (menuOpen = false)} />

  <main class:flush={route.name === "tool" && route.tool.status === "ready"}>
    {#if route.name === "home"}
      <Home />
    {:else if route.name === "settings"}
      <Settings />
    {:else if route.name === "projects"}
      <Projects />
    {:else if route.name === "privacy"}
      <Privacy />
    {:else if route.name === "tool" && route.tool.status === "ready" && toolPages[route.tool.id]}
      <!-- The open tool is drawn below with the other open tools. -->
    {:else if route.name === "tool"}
      <ComingSoon tool={route.tool} />
    {:else}
      <div class="missing">
        <h1>Page not found</h1>
        <p>That link is not part of BioLoom yet.</p>
      </div>
    {/if}
    {#each openTools.list as t (t.key)}
      {@const def = getTool(t.id)}
      <div class="pane" hidden={!(route.name === "tool" && route.tool.id === t.id)}>
        {#await toolPages[t.id]()}
          <p class="boot">Opening {def?.name}…</p>
        {:then mod}
          <mod.default />
        {:catch}
          <p class="boot">{def?.name} could not open. Check your connection and reload.</p>
        {/await}
      </div>
    {/each}
  </main>
</div>

<Walkthrough
  open={tourOpen}
  steps={tour.steps}
  storageKey={tour.key}
  desktop={desktop}
  icon={tour.key !== APP_TOUR_KEY && route.name === "tool" ? route.tool.icon : ""}
  name={tour.key !== APP_TOUR_KEY && route.name === "tool" ? route.tool.name : "BioLoom"}
  onClose={() => {
    tourOpen = false;
    welcomeDone = hasSeen(APP_TOUR_KEY);
  }}
/>

<Consent active={envReady && welcomeDone && !tourOpen} web={!desktop} onDone={() => (consentDone = true)} />
<InstallPrompt ready={consentDone && !tourOpen} onVisible={(open) => (installOn = open)} />

<style>
  .shell {
    display: grid;
    grid-template-columns: 260px 1fr;
    height: 100%;
    min-height: 0;
    transition: grid-template-columns 0.18s ease;
  }
  @media (min-width: 861px) {
    .shell.slim {
      grid-template-columns: 68px 1fr;
    }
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
  .pane {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .pane[hidden] {
    display: none;
  }
  .missing h1 {
    margin: 0 0 8px;
    font-family: var(--disp);
  }
  .missing p,
  .boot {
    color: var(--ink2);
  }
  .shell.nav-open main {
    overflow: hidden;
  }
  .shell.install main {
    padding-bottom: 108px;
  }

  @media (max-width: 860px) {
    .shell {
      grid-template-columns: 1fr;
    }
    /* Room on the left for the sidebar's icon strip. */
    main {
      padding: calc(16px + env(safe-area-inset-top)) 14px calc(20px + env(safe-area-inset-bottom)) 74px;
    }
    main.flush {
      padding: calc(14px + env(safe-area-inset-top)) 12px 16px 72px;
    }
  }
</style>
