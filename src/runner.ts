import { DEFAULTS } from "./constants";
import { getDiff, type RepDiff } from "./diff";
import { http } from "./http";
import type { Rep, SyncTarget } from "./interfaces";
import { invalidateMunicipalAggregateDiff, refreshMunicipalAggregateDiff } from "./municipal/diff";
import { getBcMlaDiff, readBcMlaSnapshot } from "./provincial/bcDiff";
import { getYtMlaDiff, readYtMlaSnapshot } from "./provincial/ytDiff";
import { YT_STATIC_SOURCE } from "./provincial/ytStatic";
import { registry } from "./registry";
import { writeRunError, writeRunSuccess } from "./storage/runStore";
import { normalizeRepBoundary } from "./util/boundary";
import { normalizeRepHonorifics } from "./util/repName";

export async function runOne(
  target: SyncTarget,
  options: { preservePreviousDataOnFailure?: boolean } = {},
): Promise<void> {
  const { gov_level: govLevel, slug } = target;
  const startedAt = new Date();
  try {
    const scrape = registry[slug];
    if (!scrape) {
      throw new Error(`No scraper registered for slug: ${slug}`);
    }
    const reps = (await scrape()).map(normalizeRepHonorifics);
    const finishedAt = new Date();

    let diff: RepDiff | null = null;
    let diffError: string | null = null;
    const currentUrl = target.currentUrl.trim();
    if (currentUrl) {
      try {
        const { data } = await http.get<{ objects?: Rep[] }>(currentUrl);
        diff = govLevel === "provincial" && slug === "bc"
          ? getBcMlaDiff(readBcMlaSnapshot(data), reps)
          : govLevel === "provincial" && slug === "yt"
          ? getYtMlaDiff(readYtMlaSnapshot(data), reps)
          : getDiff({
            currentReps: (data?.objects ?? []).map(normalizeRepBoundary),
            latestReps: reps,
            primaryFields: target.diffFields?.primary,
            secondaryFields: target.diffFields?.secondary,
          });
        if (govLevel === "provincial" && slug === "yt") {
          diffError = `Yukon review required: roster is a static snapshot manually reviewed ${YT_STATIC_SOURCE.reviewedAt}, not a fresh scrape. Contacts may be incomplete and current boundaries are not available in YouCount. Verify all additions, deletions and changes against current official records before applying them.`;
        }
      } catch (e) {
        diffError = e instanceof Error ? e.message : String(e);
        console.warn(`[${govLevel}/${slug}] YouCount diff failed:`, diffError);
      }
    }

    await writeRunSuccess(govLevel, slug, startedAt, finishedAt, reps, {
      currentSource: currentUrl || target.opennorthUrl,
      diff,
      diffError,
      ...(govLevel === "provincial" && slug === "yt" ? { dataSource: YT_STATIC_SOURCE } : {}),
    });
  } catch (err) {
    const finishedAt = new Date();
    try {
      const preservePrevious = options.preservePreviousDataOnFailure ??
        ((govLevel === "municipal" && target.province === "British Columbia") ||
          (govLevel === "provincial" && (slug === "bc" || slug === "yt")));
      await writeRunError(govLevel, slug, startedAt, finishedAt, err, preservePrevious);
    } catch (persistErr) {
      console.error(
        `[${govLevel}/${slug}] scrape failed and error record could not be written`,
        persistErr,
      );
      throw persistErr;
    }
  } finally {
    if (govLevel === "municipal" && target.province === "British Columbia") {
      await invalidateMunicipalAggregateDiff();
    }
  }
}

/**
 * Runs every enabled scraper **one after another**. Each replaces its JSON only when that
 * scrape finishes, so reads keep serving the previous file until then.
 */
export async function runAll(): Promise<void> {
  const targets = Object.values(DEFAULTS).filter((t) => t.enabled !== false);
  for (const target of targets) {
    try {
      await runOne(target);
    } catch (err) {
      console.error(
        `[${target.gov_level}/${target.slug}] runOne rejected unexpectedly`,
        err,
      );
    }
  }

  try {
    await refreshMunicipalAggregateDiff();
  } catch (err) {
    console.error("[municipal] aggregate diff refresh failed", err);
  }
}
