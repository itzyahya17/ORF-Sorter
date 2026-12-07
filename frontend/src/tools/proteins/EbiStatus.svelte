<script lang="ts">
  import { clock, type RemoteJob } from "../alignment/remote.svelte";

  let { remote, what }: { remote: RemoteJob; what: string } = $props();
</script>

{#if remote.busy}
  <div class="panel status" role="status">
    <h2>
      {remote.phase === "submitting" ? "Sending to EBI…" : remote.phase === "fetching" ? "Getting the results…" : `${what} at EBI: ${remote.status === "QUEUED" ? "waiting in the queue" : "running"}`}
    </h2>
    <p class="note">
      {#if remote.jobId}Job {remote.jobId}.{" "}{/if}Time so far {clock(remote.elapsed)}.
      {#if remote.phase === "waiting" && remote.nextIn}Next check in {remote.nextIn} s.{/if}
    </p>
    <button type="button" class="btn small start" onclick={() => remote.cancel()}>Cancel</button>
  </div>
{/if}

<style>
  .status {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .status h2 {
    margin: 0;
    font-size: 15px;
  }
</style>
