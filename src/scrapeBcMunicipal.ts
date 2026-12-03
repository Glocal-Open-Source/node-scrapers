import { municipalTargets } from "./municipal";
import { DEFAULTS } from "./constants";
import { refreshMunicipalAggregateDiff } from "./municipal/diff";
import { runOne } from "./runner";
import { getStoredRun } from "./storage/runStore";

/** Refresh BC's provincial roster in the same locked batch as its councils. */
export async function refreshBcMla(): Promise<void> {
  const target = DEFAULTS.bc;
  if (!target || target.enabled === false) return;
  await runOne(target, { preservePreviousDataOnFailure: true });
  const run = await getStoredRun("provincial", "bc");
  if (run?.status !== "success") {
    throw new Error(run?.error ?? "Missing BC provincial run");
  }
}

/** Finish every worker even if an individual write fails, before releasing the job lock. */
export async function runBcRefreshQueue<T>(items: T[], run: (item: T) => Promise<void>): Promise<Map<T, unknown>> {
  const queue = items.values();
  const failures = new Map<T, unknown>();
  async function worker(): Promise<void> {
    for (const item of queue) {
      try {
        await run(item);
      } catch (error) {
        failures.set(item, error);
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
  return failures;
}

export async function scrapeBcMunicipal(): Promise<void> {
  const councils = Object.values(municipalTargets).filter(
    (target) => target.province === "British Columbia" && target.enabled !== false,
  );
  // Share the elections report between requests and limit load on the public sites.
  const failed = new Set<string>();
  const councilFailures = await runBcRefreshQueue(councils, async target => {
    await runOne(target, { preservePreviousDataOnFailure: true });
    const run = await getStoredRun("municipal", target.slug);
    if (run?.status !== "success") {
      throw new Error(run?.error ?? "Missing run");
    }
  });
  for (const [target, error] of councilFailures) {
    failed.add(target.slug);
    console.error(target.slug, error);
  }
  const aggregate = await refreshMunicipalAggregateDiff();
  const results = aggregate.councils.filter((council) =>
    municipalTargets[council.slug].province === "British Columbia",
  );
  const review = results.filter((council) => council.diff && council.diffError);
  for (const council of results) {
    if (!council.diff) {
      failed.add(council.slug);
    }
  }
  if (failed.size) throw new Error(`Incomplete BC municipal refresh: ${[...failed].join(", ")}`);
  const seats = results.reduce((sum, council) => sum + council.scrapeCount, 0);
  const deleted = results.reduce((sum, council) => sum + council.diff!.deleted.length, 0);
  console.log(`Compared ${councils.length} BC councils (${seats} seats). Confirmed removals: ${deleted}. Councils with records held for review: ${review.length}.`);
}

/** A scheduled batch refreshes both levels, even if either one fails. */
export async function scrapeBc(): Promise<void> {
  const errors: string[] = [];
  try {
    await refreshBcMla();
  } catch (error) {
    errors.push(`provincial/bc: ${error instanceof Error ? error.message : String(error)}`);
  }
  try {
    await scrapeBcMunicipal();
  } catch (error) {
    errors.push(`municipal: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (errors.length) throw new Error(`Incomplete BC refresh: ${errors.join("; ")}`);
}
