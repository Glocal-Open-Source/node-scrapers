import { refreshYtPartyMonitor } from "./provincial/ytPartyState";

/** Poll immediately, then wait between completed runs so polls cannot overlap. */
export function startYtPartyScheduler(
  intervalMs: number,
  refresh: () => Promise<unknown> = refreshYtPartyMonitor,
): () => void {
  if (intervalMs === 0) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  async function run(): Promise<void> {
    try {
      await refresh();
    } catch (error) {
      console.error("[scrapers] Yukon party monitor failed", error);
    } finally {
      if (!stopped) {
        timer = setTimeout(() => void run(), intervalMs);
        timer.unref();
      }
    }
  }

  void run();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
