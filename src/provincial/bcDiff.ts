import { getDiff, type RepDiff } from "../diff";
import type { Rep } from "../interfaces";
import { normalizeRepBoundary } from "../util/boundary";

export function readBcMlaSnapshot(data: {
  objects?: Rep[];
  meta?: { total_count?: number; offset?: number; next?: string | null };
}): Rep[] {
  const rows = data?.objects;
  if (!Array.isArray(rows) || rows.length === 0 || data?.meta?.total_count !== rows.length ||
      data.meta.offset !== 0 || data.meta.next !== null ||
      rows.some(row => !row || !Number.isSafeInteger(row.id)) ||
      new Set(rows.map(row => row.id)).size !== rows.length) {
    throw new Error("Incomplete BC MLA YouCount snapshot: verify page metadata and seat IDs");
  }
  return rows.map(normalizeRepBoundary);
}

/** Constituency offices can retain their email address when a seat changes hands. */
function personalMlaEmail(rep: Rep): string | undefined {
  const email = rep.email?.trim().toLowerCase();
  const parts = email?.match(/^([^.@\s]+)\.([^.@\s]+)\.mla@leg\.bc\.ca$/);
  if (!parts) return;
  const givenNames = rep.first_name?.toLowerCase().split(/[^\p{L}\p{M}]+/u) ?? [];
  if (givenNames.includes(parts[1]) && rep.last_name?.trim().toLowerCase() === parts[2]) return email;
}

export function getBcMlaDiff(currentReps: Rep[], latestReps: Rep[]): RepDiff {
  const previousNames = new Map<Rep, string>();
  const comparable = latestReps.map(member => {
    if (!member.district_name?.trim()) return member;
    const inDistrict = (rep: Rep) => rep.district_name === member.district_name;
    const incumbents = currentReps.filter(inDistrict);
    if (!member.email?.trim()) {
      const sameName = incumbents.filter(old => old.name === member.name);
      // The Assembly can omit contact details for a sitting MLA.
      return sameName.length === 1 ? { ...member, email: sameName[0].email } : member;
    }
    const email = personalMlaEmail(member);
    if (!email) return member;
    const renamed = incumbents.find(old => old.name !== member.name && personalMlaEmail(old) === email);
    if (!renamed) return member;
    if (incumbents.length !== 1 || latestReps.filter(inDistrict).length !== 1) {
      throw new Error(`Ambiguous MLA name change in ${member.district_name}: verify the incumbent before comparing this roster`);
    }
    previousNames.set(member, renamed.name);
    return member;
  });
  return getDiff({
    currentReps, latestReps: comparable,
    // Keep YouCount's identity in the diff while reporting the Assembly's spelling.
    matchField: (rep, field) => field === "name" ? (previousNames.get(rep) ?? rep.name) : rep.district_name,
    secondaryFields: ["email", "party_name", "name", "first_name", "last_name"],
  });
}
