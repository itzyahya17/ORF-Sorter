<script lang="ts">
  import { markTourDone, setStructuresMode, setupFolder } from "../lib/desktop";
  import { getLevel, LEVELS, setLevel, type Level } from "../lib/experience";
  import { applyThemePref, themePref, type ThemePref } from "../lib/theme";
  import type { WalkStep } from "../lib/walkthrough";
  import { markSeen } from "../lib/walkthrough";
  import { tipIconSvg } from "../lib/tip-icons";
  import FolderPicker from "./FolderPicker.svelte";

  let {
    open = false,
    steps,
    storageKey,
    desktop = false,
    icon = "",
    name = "BioLoom",
    onClose,
  }: {
    open?: boolean;
    steps: WalkStep[];
    storageKey: string;
    desktop?: boolean;
    icon?: string;
    /** What the last button starts: the open tool's name, or BioLoom for the welcome tour. */
    name?: string;
    onClose: () => void;
  } = $props();

  let step = $state(0);
  let theme = $state<ThemePref>(themePref());
  let structures = $state<"online" | "offline">("online");
  let level = $state<Level>(getLevel());
  let folderPath = $state("");
  let folderError = $state("");
  let pickerOpen = $state(false);
  let busy = $state(false);

  $effect(() => {
    if (open) {
      step = 0;
      theme = themePref();
      level = getLevel();
      structures = "online";
      folderPath = "";
      folderError = "";
    }
  });

  // An expert gets only the choices of the welcome walkthrough, no tips.
  const list = $derived(level === "pro" && steps.some((s) => s.kind === "level") ? steps.filter((s) => s.kind !== "info" && s.kind !== "tips") : steps);
  const current = $derived(list[step]);
  const last = $derived(step === list.length - 1);

  async function finish() {
    markSeen(storageKey);
    if (desktop) {
      try {
        await markTourDone();
      } catch {
        /* ignore */
      }
    }
    onClose();
  }

  async function next() {
    if (current?.kind === "level") setLevel(level);
    if (current?.kind === "theme") applyThemePref(theme);
    if (current?.kind === "folder") {
      if (!folderPath) {
        folderError = "Choose a projects folder to continue.";
        return;
      }
      busy = true;
      folderError = "";
      try {
        await setupFolder("projects", folderPath, true);
      } catch (e) {
        folderError = e instanceof Error ? e.message : String(e);
        busy = false;
        return;
      }
      busy = false;
    }
    if (current?.kind === "structures") {
      busy = true;
      try {
        await setStructuresMode(structures);
      } catch {
        /* ignore */
      }
      busy = false;
    }
    if (last) await finish();
    else step += 1;
  }

  function back() {
    if (step > 0) step -= 1;
  }

  function pickTheme(v: ThemePref) {
    theme = v;
    applyThemePref(v);
  }

  function onFolderPick(path: string, _create: boolean) {
    folderPath = path;
    folderError = "";
    pickerOpen = false;
  }
</script>

{#if open && current}
  <div class="tour" role="dialog" aria-modal="true" aria-label="Walkthrough">
    <div class="tour-in">
      <div class="tour-dots">
        {#each list as _, i}
          <i class:on={i === step} class:done={i < step}></i>
        {/each}
        <span>Step {step + 1} of {list.length}</span>
      </div>

      <div class="tour-body">
        {#if current.kind === "info"}
          <div class="hero">
            {#if icon}
              <span class="tool-icon"><img src={icon} width="64" height="64" alt="" /></span>
            {:else}
              <img src="/brand/logos/bioloom-app.svg" width="64" height="64" alt="" />
            {/if}
            <h2>{current.title}</h2>
            <p>{current.body}</p>
          </div>
          {#if current.bullets?.length}
            <ul class="feat">
              {#each current.bullets as b}
                <li>
                  <span class="ti" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22">{@html tipIconSvg(b.title)}</svg></span>
                  <b>{b.title}</b>
                  <span class="tx">{b.text}</span>
                </li>
              {/each}
            </ul>
          {/if}
        {:else if current.kind === "level"}
          <div class="hero">
            <img src="/brand/logos/bioloom-app.svg" width="64" height="64" alt="" />
            <h2>{current.title}</h2>
            <p>{current.body}</p>
          </div>
          <div class="pcards" role="radiogroup" aria-label="Experience">
            {#each LEVELS as o}
              <button type="button" role="radio" aria-checked={level === o.v} onclick={() => (level = o.v)}>
                <b>{o.t}</b><span>{o.d}</span>
              </button>
            {/each}
          </div>
        {:else if current.kind === "theme"}
          <h2>{current.title}</h2>
          <p class="sub">{current.body}</p>
          <div class="pcards" role="radiogroup">
            <button type="button" role="radio" aria-checked={theme === "light"} onclick={() => pickTheme("light")}>
              <b>Light</b><span>Bright background, best in daylight.</span>
            </button>
            <button type="button" role="radio" aria-checked={theme === "dark"} onclick={() => pickTheme("dark")}>
              <b>Dark</b><span>Dark background, easier on the eyes at night.</span>
            </button>
            <button type="button" role="radio" aria-checked={theme === "system"} onclick={() => pickTheme("system")}>
              <b>Match my computer</b><span>Follows the light or dark setting of your system.</span>
            </button>
          </div>
        {:else if current.kind === "folder"}
          <h2>{current.title}</h2>
          <p class="sub">{current.body}</p>
          <div class="folder-box">
            <code>{folderPath || "No folder chosen yet"}</code>
            <button type="button" class="btn" onclick={() => (pickerOpen = true)}>Choose folder</button>
          </div>
          {#if folderError}
            <p class="err">{folderError}</p>
          {/if}
        {:else if current.kind === "structures"}
          <h2>{current.title}</h2>
          <p class="sub">{current.body}</p>
          <div class="pcards" role="radiogroup">
            <button
              type="button"
              role="radio"
              aria-checked={structures === "online"}
              onclick={() => (structures = "online")}
            >
              <b>Online</b>
              <span>Each structure is fetched when you open its gene. Needs internet, uses almost no disk space.</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={structures === "offline"}
              onclick={() => (structures = "offline")}
            >
              <b>Offline</b>
              <span>Download every structure in the background for use without internet later.</span>
            </button>
          </div>
          {#if structures === "offline"}
            <div class="warn">
              <b>Heads up: slow first download</b>
              The first download takes a long time, often 30 to 60 minutes for one genome, and needs a few hundred MB of
              disk space for each genome.
            </div>
          {/if}
        {:else}
          <h2>{current.title}</h2>
          <p class="sub">{current.body}</p>
          <ol class="tips">
            {#each current.steps as s, i}
              <li>
                <span class="ti" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22">{@html tipIconSvg(s.title)}</svg><em>{i + 1}</em></span>
                <b>{s.title}</b>
                <span class="tx">{s.text}</span>
              </li>
            {/each}
          </ol>
          {#if current.note}
            <p class="note">{current.note}</p>
          {/if}
        {/if}
      </div>

      <div class="tour-f">
        <button type="button" class="link" onclick={finish}>{last ? "Close" : "Skip"}</button>
        <span class="grow"></span>
        <button type="button" class="btn" hidden={step === 0} onclick={back}>Back</button>
        <button type="button" class="btn primary" disabled={busy} onclick={next}>
          {last ? `Start using ${name}` : step === 0 ? "Let's go" : "Continue"}
        </button>
      </div>
    </div>
  </div>
{/if}

{#if desktop}
  <FolderPicker
    open={pickerOpen}
    kind="projects"
    title="Choose a projects folder"
    onClose={() => (pickerOpen = false)}
    onPick={onFolderPick}
  />
{/if}

<style>
  .tour {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: grid;
    place-items: center;
    padding: 24px;
    background:
      radial-gradient(1100px 700px at 20% 10%, #13695f 0%, transparent 60%),
      radial-gradient(900px 600px at 90% 100%, #3a2f12 0%, transparent 60%),
      linear-gradient(160deg, #05161d 0%, #082a2d 45%, #0a3a35 100%);
  }
  .tour-in {
    width: min(760px, 96vw);
    min-height: min(520px, 88vh);
    max-height: 92vh;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    color: var(--ink);
    border-radius: 18px;
    box-shadow: 0 30px 90px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }
  .tour-dots {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 18px 26px 0;
  }
  .tour-dots i {
    width: 22px;
    height: 4px;
    border-radius: 2px;
    background: var(--rule);
  }
  .tour-dots i.on {
    background: var(--std);
  }
  .tour-dots i.done {
    background: color-mix(in srgb, var(--std) 45%, var(--rule));
  }
  .tour-dots span {
    margin-left: 8px;
    font-size: 12px;
    color: var(--ink3);
  }
  .tour-body {
    padding: 16px 26px 8px;
    overflow: auto;
    flex: 1;
  }
  h2 {
    font-size: 22px;
    margin: 4px 0 6px;
  }
  .sub,
  .note,
  .hero p {
    color: var(--ink2);
  }
  .hero {
    text-align: center;
    margin-bottom: 12px;
  }
  .tool-icon {
    display: inline-grid;
    place-items: center;
    width: 64px;
    height: 64px;
  }
  .feat,
  .tips {
    list-style: none;
    padding: 0;
    margin: 16px 0 0;
    display: grid;
    gap: 10px;
  }
  .feat li,
  .tips li {
    background: color-mix(in srgb, var(--std) 6%, var(--panel));
    border: 1px solid var(--rule);
    border-radius: 10px;
    padding: 10px 12px;
    display: grid;
    grid-template-columns: 40px 1fr;
    column-gap: 12px;
    row-gap: 2px;
    align-items: center;
  }
  /* A symbol for each point, in a soft tile; steps also carry their number. */
  .ti {
    grid-row: span 2;
    position: relative;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    color: var(--std);
    background: color-mix(in srgb, var(--std) 14%, var(--panel));
  }
  .ti svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .ti em {
    position: absolute;
    top: -6px;
    left: -6px;
    min-width: 18px;
    height: 18px;
    border-radius: 9px;
    background: var(--std);
    color: var(--on-std);
    font: 700 11px/18px var(--font, inherit);
    font-style: normal;
    text-align: center;
  }
  .feat li b,
  .tips li b {
    align-self: end;
  }
  .tx {
    align-self: start;
    color: var(--ink2);
    font-size: 14px;
  }
  .pcards {
    display: grid;
    gap: 8px;
    margin-top: 12px;
  }
  .pcards button {
    text-align: left;
    background: var(--bg);
    border: 1px solid var(--rule);
    border-radius: 10px;
    padding: 12px 14px;
    display: grid;
    gap: 4px;
    color: inherit;
  }
  .pcards button span {
    color: var(--ink2);
    font-size: 13px;
  }
  .pcards button[aria-checked="true"] {
    border-color: var(--std);
    box-shadow: inset 0 0 0 1px var(--std);
  }
  .folder-box {
    margin-top: 14px;
    display: flex;
    gap: 10px;
    align-items: center;
    background: var(--bg);
    border: 1px solid var(--rule);
    border-radius: 10px;
    padding: 12px;
  }
  .folder-box code {
    flex: 1;
    font-family: inherit;
    font-size: 13px;
    color: var(--ink2);
    word-break: break-all;
  }
  .warn {
    margin-top: 12px;
    padding: 12px 14px;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, #c0392b 45%, var(--rule));
    background: color-mix(in srgb, #c0392b 12%, var(--panel));
    color: #9b1c1c;
    font-size: 13px;
    display: grid;
    gap: 4px;
  }
  :global(html[data-theme="dark"]) .warn {
    color: #ffb4a8;
  }
  .err {
    color: var(--danger);
    margin-top: 8px;
  }
  .tour-f {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 16px 26px;
    border-top: 1px solid var(--rule);
  }
  .grow {
    flex: 1;
  }
  .link {
    background: transparent;
    border: 0;
    color: var(--ink2);
  }
  .btn {
    background: var(--bg);
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 8px 14px;
    color: inherit;
  }
  .btn.primary {
    background: var(--std);
    border-color: var(--std);
    color: var(--on-std);
    font-weight: 650;
  }
  .btn:disabled {
    opacity: 0.55;
  }

  @media (max-width: 640px) {
    .tour {
      padding: 0;
    }
    .tour-in {
      width: 100%;
      height: 100%;
      min-height: 0;
      max-height: none;
      border-radius: 0;
    }
    .tour-dots,
    .tour-body,
    .tour-f {
      padding-left: 16px;
      padding-right: 16px;
    }
  }
</style>
