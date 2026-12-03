import { triggerScrapeBcMunicipal, type TriggerResult } from "./scrapeJobs";

/** Run now and on a cadence. A busy service retries shortly without overlapping jobs. */
export function startBcMunicipalScheduler(
  intervalMs: number,
  trigger: () => TriggerResult = triggerScrapeBcMunicipal,
): () => void {
  if (intervalMs === 0) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  function run(): void {
    if (stopped) return;
    let delay = Math.min(intervalMs, 60_000);
    try {
      if (trigger().accepted) delay = intervalMs;
    } catch (error) {
      console.error("[scrapers] BC refresh scheduling failed", error);
    }
    timer = setTimeout(run, delay);
    timer.unref();
  }

  run();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
