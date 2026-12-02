import "dotenv/config";
import { municipalTargets } from "./municipal";
import { refreshMunicipalAggregateDiff } from "./municipal/diff";
import { runOne } from "./runner";
import { getStoredRun } from "./storage/runStore";

async function main(): Promise<void> {
  const councils = Object.values(municipalTargets).filter(
    (target) => target.province === "British Columbia" && target.enabled !== false,
  );
  // Share the elections report between requests and limit load on the public sites.
  const queue = councils.values();
  const failed = new Set<string>();
  async function worker(): Promise<void> {
    for (const target of queue) {
      await runOne(target);
      const run = await getStoredRun("municipal", target.slug);
      if (run?.status !== "success") {
        failed.add(target.slug);
        console.error(target.slug, run?.error ?? "Missing run");
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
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

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
