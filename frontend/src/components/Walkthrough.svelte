<script lang="ts">
  import { applyThemePref, themePref, type ThemePref } from "../lib/theme";
  import type { WalkStep } from "../lib/walkthrough";
  import { markSeen } from "../lib/walkthrough";

  let {
    open = false,
    steps,
    storageKey,
    onClose,
  }: {
    open?: boolean;
    steps: WalkStep[];
    storageKey: string;
    onClose: () => void;
  } = $props();

  let step = $state(0);
  let theme = $state<ThemePref>(themePref());

  $effect(() => {
    if (open) {
      step = 0;
      theme = themePref();
    }
  });

  const current = $derived(steps[step]);
  const last = $derived(step === steps.length - 1);

  function finish() {
    markSeen(storageKey);
    onClose();
  }

  function next() {
    if (current?.kind === "theme") applyThemePref(theme);
    if (last) finish();
    else step += 1;
  }

  function back() {
    if (step > 0) step -= 1;
  }

  function pickTheme(v: ThemePref) {
    theme = v;
    applyThemePref(v);
  }
</script>

{#if open && current}
  <div class="tour" role="dialog" aria-modal="true" aria-label="Walkthrough">
    <div class="tour-in">
      <div class="tour-dots">
        {#each steps as _, i}
          <i class:on={i === step} class:done={i < step}></i>
        {/each}
        <span>Step {step + 1} of {steps.length}</span>
      </div>

      <div class="tour-body">
        {#if current.kind === "info"}
          <div class="hero">
            <img src="/brand/logos/bioloom-app.svg" width="64" height="64" alt="" />
            <h2>{current.title}</h2>
            <p>{current.body}</p>
          </div>
          {#if current.bullets?.length}
            <ul class="feat">
              {#each current.bullets as b}
                <li>
                  <b>{b.title}</b>
                  <span>{b.text}</span>
                </li>
              {/each}
            </ul>
          {/if}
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
        {:else}
          <h2>{current.title}</h2>
          <p class="sub">{current.body}</p>
          <ol class="tips">
            {#each current.steps as s}
              <li>
                <b>{s.title}</b>
                <span>{s.text}</span>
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
        <button type="button" class="btn primary" onclick={next}>
          {last ? "Start using BioLoom" : step === 0 ? "Let's go" : "Continue"}
        </button>
      </div>
    </div>
  </div>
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
    gap: 2px;
  }
  .feat span,
  .tips span {
    color: var(--ink2);
    font-size: 14px;
  }
  .tips {
    counter-reset: tip;
  }
  .tips li {
    counter-increment: tip;
  }
  .tips li b::before {
    content: counter(tip) ". ";
    color: var(--std);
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
    color: #fff;
    font-weight: 650;
  }
</style>
