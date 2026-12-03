import type { RepDiff, RepDiffFieldChange } from "../diff";
import type { Rep } from "../interfaces";
import { normalizeRepBoundary } from "../util/boundary";
import { stripHonorific } from "../util/repName";

type YouCountSnapshot = {
  objects?: Rep[];
  meta?: { total_count?: number; offset?: number; next?: string | null };
};

/** Refuse to compare an incomplete API response as if it were the full roster. */
export function readYtMlaSnapshot(data: YouCountSnapshot): Rep[] {
  const rows = data?.objects;
  if (!Array.isArray(rows) || rows.length === 0 ||
      data.meta?.total_count !== rows.length || data.meta.offset !== 0 || data.meta.next !== null ||
      rows.some(row => !row || !Number.isSafeInteger(row.id) || (row.id ?? 0) <= 0 ||
        typeof row.name !== "string" || !row.name.trim() ||
        typeof row.district_name !== "string" || !row.district_name.trim() ||
        row.province !== "Yukon" || row.elected_office !== "MLA") ||
      new Set(rows.map(row => row.id)).size !== rows.length) {
    throw new Error("Incomplete Yukon MLA YouCount snapshot: verify page metadata, identity and seat IDs");
  }
  return rows.map(normalizeRepBoundary);
}

function identity(name: string): string {
  return stripHonorific(name).normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

function uniqueNames(reps: Rep[], side: string): Map<string, Rep> {
  const result = new Map<string, Rep>();
  for (const rep of reps) {
    if (typeof rep?.name !== "string" || typeof rep.district_name !== "string" ||
        !rep.name.trim() || !rep.district_name.trim()) {
      throw new Error(`Incomplete Yukon MLA ${side} roster: missing name or district`);
    }
    const key = identity(rep.name);
    if (!key || result.has(key)) {
      throw new Error(`Ambiguous Yukon MLA ${side} roster: duplicate name ${rep.name}`);
    }
    result.set(key, rep);
  }
  return result;
}

/** Match a unique person across district changes, retaining their existing YouCount ID. */
export function getYtMlaDiff(currentReps: Rep[], latestReps: Rep[]): RepDiff {
  if (!currentReps.length || !latestReps.length) {
    throw new Error("Incomplete Yukon MLA roster: comparison requires both rosters");
  }
  const current = uniqueNames(currentReps, "YouCount");
  const latest = uniqueNames(latestReps, "Assembly");
  const added = [...latest].filter(([key]) => !current.has(key)).map(([, rep]) => rep);
  const deleted = [...current].filter(([key]) => !latest.has(key)).map(([, rep]) => rep);
  const changed: RepDiff["changed"] = [];

  for (const [key, old] of current) {
    const fresh = latest.get(key);
    if (!fresh) continue;
    const updated: RepDiffFieldChange[] = [];
    for (const field of ["district_name", "party_name", "email", "boundary"] as const) {
      const before = (old[field] ?? "").trim();
      const after = (fresh[field] ?? "").trim();
      // Missing Assembly contact or unresolved boundary is unknown, not a deletion.
      if ((field === "email" || field === "boundary") && !after) continue;
      if (before.toLowerCase() !== after.toLowerCase()) {
        updated.push({ field, old: before, new: after });
      }
    }
    if (updated.length) changed.push({
      ...(old.id == null ? {} : { id: old.id }),
      name: stripHonorific(old.name),
      first_name: stripHonorific(old.first_name ?? ""),
      last_name: old.last_name ?? "",
      district_name: fresh.district_name,
      updated,
    });
  }
  return {
    added, deleted, changed,
    counts: { added: added.length, deleted: deleted.length, changed: changed.length },
    primaryFields: ["name"],
    secondaryFields: ["district_name", "party_name", "email", "boundary"],
    date: new Date().toISOString(),
  };
}
