import "dotenv/config";
import { DEFAULTS } from "./constants";
import { normalizeSlug } from "./slug";
import { runOne } from "./runner";
import { getStoredRun } from "./storage/runStore";

const raw = process.argv[2];
if (!raw?.trim()) {
  console.error("Usage: pnpm scrape <slug>  (e.g. pnpm scrape senator, pnpm scrape bc)");
  process.exit(1);
}

const slug = normalizeSlug(raw);

async function main(): Promise<void> {
  const target = DEFAULTS[slug];
  if (!target) {
    console.error(`Unknown slug: ${slug}`);
    process.exit(1);
  }
  await runOne(target);
  // runOne persists scrape errors so scheduled all-scraper runs can continue.
  // A one-off Yukon command must also signal an unsuccessful comparison to its caller.
  if (target.gov_level === "provincial" && slug === "yt") {
    const run = await getStoredRun(target.gov_level, slug);
    if (!run || run.status !== "success" || !run.diff) {
      console.error(`[provincial/yt] scrape or YouCount comparison failed: ${run?.error ?? run?.diffError ?? "no diff available"}`);
      process.exitCode = 1;
    } else if (run.diffError) {
      console.warn(`[provincial/yt] ${run.diffError}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
