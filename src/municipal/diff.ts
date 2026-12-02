import fs from "node:fs/promises";
import path from "node:path";

import { isMayorOffice } from "../boundaries/municipal";
import { normalizeElectedOffice } from "../boundaries";
import { emptyRepDiff, getDiff, type RepDiff } from "../diff";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { getDataDir, getStoredRun } from "../storage/runStore";
import { normalizeSlug } from "../slug";
import { normalizeRepBoundary } from "../util/boundary";
import { municipalTargets } from "./index";
import { compatibleBcCouncilNames, matchBcCouncilNames } from "./bcNames";

const YOUCOUNT_BASE = "https://www.youcount.ca/representatives";
const AGGREGATE_FILE = "_aggregate-diff.json";

export type MunicipalRoleDiff = {
  status: "success" | "error" | "missing";
  scrapeCount: number;
  youcountCount: number;
  councilsQueried: number;
  currentSource: string;
  diff: RepDiff;
  diffError: string | null;
};

export type MunicipalCouncilStatus = {
  slug: string;
  status: "success" | "error" | "missing";
  finishedAt: string | null;
  scrapeCount: number;
  diffError: string | null;
  counts: { added: number; deleted: number; changed: number } | null;
  /** Per-council diff vs YouCount (mayor + councillor roles merged). */
  diff: RepDiff | null;
};

export type MunicipalAggregateDiff = {
  generatedAt: string;
  scope: {
    councils: number;
    councilsWithData: number;
    councilsQueried: number;
  };
  currentSource: string;
  /** Registered councils: scraped reps vs YouCount (mayors + councillors). */
  combined: RepDiff;
  mayors: MunicipalRoleDiff;
  councillors: MunicipalRoleDiff;
  councils: MunicipalCouncilStatus[];
};

export const MUNICIPAL_YOUCOUNT_SOURCE =
  `${YOUCOUNT_BASE}?gov_level=municipal&province=<province>&organization=<slug>`;

type TaggedRep = Rep & { organization: string };

const MUNICIPAL_PRIMARY = ["name", "organization"] as const;
const MUNICIPAL_SECONDARY = [
  "email",
  "party_name",
  "district_name",
  "boundary",
  "elected_office",
  "organization",
] as const;

export function emptyMunicipalRepDiff(): RepDiff {
  return emptyRepDiff({
    primaryFields: [...MUNICIPAL_PRIMARY],
    secondaryFields: [...MUNICIPAL_SECONDARY],
  });
}

function normalizeMunicipalAggregate(
  record: MunicipalAggregateDiff,
): MunicipalAggregateDiff {
  const empty = emptyMunicipalRepDiff();
  return {
    ...record,
    combined: record.combined ?? empty,
    mayors: { ...record.mayors, diff: record.mayors.diff ?? empty },
    councillors: { ...record.councillors, diff: record.councillors.diff ?? empty },
    councils: (record.councils ?? []).map((council) => ({
      ...council,
      diff: council.diff ?? null,
      counts: council.counts ?? council.diff?.counts ?? null,
    })),
  };
}

function slugToDistrictGuess(slug: string): string {
  const raw = slug
    .replace(/^conseil-municipal-de-/, "")
    .replace(
      /-(city|town|municipal|district|township|regional|county|village|no-\d+)-council$/,
      "",
    )
    .replace(/-council$/, "")
    .replace(/-/g, " ");
  return raw.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function inferDistrictName(
  slug: string,
  reps: Pick<Rep, "elected_office" | "district_name">[],
): string {
  const mayor = reps.find((r) => isMayorOffice(r.elected_office));
  if (mayor?.district_name?.trim()) return mayor.district_name.trim();

  const counts = new Map<string, number>();
  for (const r of reps) {
    const d = r.district_name?.trim();
    if (!d || /^ward\s+\d+/i.test(d)) continue;
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  if (counts.size > 0) {
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  }
  return slugToDistrictGuess(slug);
}

function normalizeOffice(office: string | undefined): string {
  return normalizeElectedOffice(office)?.trim() ?? office?.trim() ?? "";
}

/** Offices present in the scrape define which YouCount rows are in scope (excludes city staff). */
function allowedOfficesFromScrape(reps: Rep[]): Set<string> {
  const allowed = new Set<string>();
  for (const rep of reps) {
    const office = normalizeOffice(rep.elected_office);
    if (office) allowed.add(office);
  }
  return allowed;
}

function filterByAllowedOffices(reps: Rep[], allowed: Set<string>): Rep[] {
  return reps.filter((rep) => {
    const office = normalizeOffice(rep.elected_office);
    return office !== "" && allowed.has(office);
  });
}

function youCountMunicipalUrl(province: string, organization: string): string {
  const params = new URLSearchParams({
    gov_level: "municipal",
    province,
    organization,
    limit: "1000",
  });
  return `${YOUCOUNT_BASE}?${params}`;
}

async function fetchYouCountPage(url: string): Promise<Rep[]> {
  const { data } = await http.get<{ objects?: Rep[] }>(url);
  return (data.objects ?? []).map(normalizeRepBoundary);
}

async function fetchYouCountMunicipal(
  province: string,
  organization: string,
): Promise<{ total: number; reps: Rep[] }> {
  const reps = await fetchYouCountPage(youCountMunicipalUrl(province, organization));
  const filtered = reps.filter(
    (rep) => rep.organization?.trim() === organization,
  );
  return { total: filtered.length, reps: filtered };
}

const BC_PROVINCE = "British Columbia";
const BC_MUNICIPALITIES = "British Columbia Municipalities";
const BC_YOUCOUNT_URL = `${YOUCOUNT_BASE}?gov_level=municipal&province=British+Columbia&limit=1000`;

async function fetchBcSnapshot(): Promise<Rep[]> {
  const rows: Rep[] = [];
  const ids = new Set<number>();
  let total: number | undefined;
  for (;;) {
    const { data } = await http.get<{
      objects: Rep[];
      meta: { total_count: number; offset: number; next: string | null };
    }>(BC_YOUCOUNT_URL, { params: { offset: rows.length } });
    const meta = data?.meta;
    if (
      !Array.isArray(data?.objects) || !Number.isSafeInteger(meta?.total_count) ||
      meta.total_count < 0 || meta.offset !== rows.length ||
      (total !== undefined && meta.total_count !== total)
    ) {
      throw new Error("Incomplete BC municipal YouCount snapshot: invalid page metadata");
    }
    total = meta.total_count;
    for (const rep of data.objects) {
      if (rep.id == null || ids.has(rep.id)) {
        throw new Error("Incomplete BC municipal YouCount snapshot: missing or repeated ID");
      }
      ids.add(rep.id);
      rows.push(normalizeRepBoundary(rep));
    }
    if (rows.length === total && meta.next === null) break;
    if (!data.objects.length || !meta.next || rows.length >= total) {
      throw new Error(`Incomplete BC municipal YouCount snapshot: received ${rows.length} of ${total}`);
    }
  }
  // The API also returns provincial and federal seats for this query.
  return rows.filter((row) => row.gov_level === "municipal" && row.province === BC_PROVINCE);
}

// CivicInfo's older rows use titles such as "Mayor - Sidney" and
// "Councillor, District Of Mission". Do not include municipal employees.
function bcCouncilRole(office: string | undefined): string {
  const role = normalizeOffice(office);
  if (/^Mayor(?:$|\s*[-,]\s*)/i.test(role)) return "Mayor";
  if (/^(?:(?:Regional|City) )?Councillor(?:$| At Large$|\s*[-,]\s*)/i.test(role) ||
      /^Deputy Mayor$/i.test(role)) {
    return "Councillor";
  }
  return role;
}

function bcCouncilSnapshot(snapshot: Rep[], slug: string, scraped: Rep[]): Rep[] {
  // The CSD distinguishes the identically named cities and districts of Langley
  // and North Vancouver. A name-only match would mix their two councils.
  const boundary = scraped.find((r) => r.boundary?.startsWith("census-subdivisions/"))?.boundary;
  const district = inferDistrictName(slug, scraped);
  if (!boundary) {
    const matches = snapshot.filter((r) =>
      r.organization === BC_MUNICIPALITIES && r.district_name === district && r.boundary
    );
    if (new Set(matches.map((r) => r.boundary)).size > 1) {
      throw new Error(`Ambiguous BC municipal boundary for ${slug}`);
    }
  }
  const roles = new Set(["Mayor", "Councillor"]);
  // Some returning sources also cover elected park or water commissioners.
  if (slug === "vancouver-city-council") roles.add("Commissioner");
  if (scraped.some((r) => r.elected_office === "Water Councillor")) roles.add("Water Councillor");
  return snapshot.filter((row) => {
    const legacy = row.organization === BC_MUNICIPALITIES &&
      (boundary ? row.boundary === boundary : row.district_name === district);
    return (row.organization === slug || legacy) && roles.has(bcCouncilRole(row.elected_office));
  });
}

function tagOrganization(reps: Rep[], organization: string): TaggedRep[] {
  return reps.map((r) => ({ ...r, organization }));
}

async function loadScrapedByCouncil(): Promise<
  Map<string, { province: string; reps: Rep[] }>
> {
  const byCouncil = new Map<string, { province: string; reps: Rep[] }>();
  for (const target of Object.values(municipalTargets)) {
    const run = await getStoredRun("municipal", target.slug);
    if (run?.status === "success" && run.data?.length) {
      byCouncil.set(target.slug, { province: target.province, reps: run.data });
    }
  }
  return byCouncil;
}

function splitByRole(reps: TaggedRep[], isBc = false): {
  mayors: TaggedRep[];
  councillors: TaggedRep[];
} {
  const mayors: TaggedRep[] = [];
  const councillors: TaggedRep[] = [];
  for (const r of reps) {
    if (isMayorOffice(isBc ? bcCouncilRole(r.elected_office) : r.elected_office)) mayors.push(r);
    else councillors.push(r);
  }
  return { mayors, councillors };
}

function readField(rep: Rep, field: string): string {
  const v = (rep as unknown as Record<string, unknown>)[field];
  if (v === undefined || v === null) return "";
  return String(v);
}

/** Keep each YouCount seat ID. A former seat is a separate deletion even when the person returned. */
function matchBcSeats(latest: Rep[], current: Rep[], council: string): Map<Rep, Rep> {
  const pairs = new Map<Rep, Rep>();
  const used = new Set<Rep>();
  function resolve(eligible: (winner: Rep, old: Rep) => boolean) {
    const unmatched = latest.filter((rep) => !pairs.has(rep));
    const unclaimed = current.filter((rep) => !used.has(rep));
    for (const [winner, old] of matchBcCouncilNames(unmatched, unclaimed, eligible)) {
      pairs.set(winner, old);
      used.add(old);
    }
  }
  const sameOffice = (winner: Rep, old: Rep) => bcCouncilRole(winner.elected_office) === bcCouncilRole(old.elected_office);
  const email = (rep: Rep) => rep.email?.trim().toLowerCase();
  const sameEmail = (a: Rep, b: Rep) => !!email(a) && email(a) === email(b);
  resolve((winner, old) => winner.id != null && winner.id === old.id);
  // Prefer a confirmed seat in the current office over a separate former seat.
  resolve((winner, old) => sameOffice(winner, old) && sameEmail(winner, old));
  resolve(sameOffice);
  // A legacy feed and the council feed can both carry the same published email.
  // If the office, person and email match, retain the council-specific ID.
  resolve((winner, old) => sameOffice(winner, old) && sameEmail(winner, old) && old.organization === council);
  resolve(sameEmail);
  resolve(() => true);
  for (const winner of latest) {
    if (pairs.has(winner)) continue;
    const ambiguous = current.filter((old) => !used.has(old) && compatibleBcCouncilNames(winner, old));
    if (ambiguous.length) {
      throw new Error(`Ambiguous seat for ${winner.name} in ${council}; review YouCount IDs ${ambiguous.map((r) => r.id).join(", ")}`);
    }
  }
  return pairs;
}

function bcPersonDiff(latest: Rep[], current: Rep[], council: string, matches: Map<Rep, Rep>): RepDiff {
  const used = new Set<Rep>();
  const inScope = new Set(current);
  const compare = (old: Rep[], fresh: Rep[]) => getDiff({
    currentReps: old, latestReps: fresh,
    primaryFields: [...MUNICIPAL_PRIMARY],
    secondaryFields: [...MUNICIPAL_SECONDARY, "name"],
    matchField: (_, field) => field === "organization" ? council : "matched",
  });
  const diffs: RepDiff[] = [];
  for (const rep of latest) {
    const prior = matches.get(rep);
    if (!prior || !inScope.has(prior)) {
      diffs.push(compare([], [rep]));
      continue;
    }
    used.add(prior);
    // Election returns can confirm a seat without publishing an email or party.
    diffs.push(compare([prior], [{ ...rep, email: rep.email || prior.email, party_name: rep.party_name || prior.party_name }]));
  }
  for (const rep of current) if (!used.has(rep)) diffs.push(compare([rep], []));
  return mergeDiffs(diffs);
}

function computeRoleDiff(
  scrapeReps: TaggedRep[],
  youcountReps: Rep[],
  councilOf: (rep: Rep) => string,
): RepDiff {
  return getDiff({
    latestReps: scrapeReps,
    currentReps: youcountReps,
    primaryFields: [...MUNICIPAL_PRIMARY],
    secondaryFields: [...MUNICIPAL_SECONDARY],
    matchField: (rep, field) => field === "organization" ? councilOf(rep) : readField(rep, field),
  });
}

function mergeDiffs(diffs: RepDiff[]): RepDiff {
  if (diffs.length === 0) return emptyMunicipalRepDiff();
  const added = diffs.flatMap((d) => d.added);
  const deleted = diffs.flatMap((d) => d.deleted);
  const changed = diffs.flatMap((d) => d.changed);
  return {
    added,
    deleted,
    changed,
    counts: {
      added: added.length,
      deleted: deleted.length,
      changed: changed.length,
    },
    primaryFields: [...diffs[0]!.primaryFields],
    secondaryFields: [...new Set(diffs.flatMap((d) => d.secondaryFields))],
    date: new Date().toISOString(),
  };
}

async function loadCouncilStatuses(): Promise<MunicipalCouncilStatus[]> {
  return Promise.all(
    Object.values(municipalTargets).map(async (target) => {
      const run = await getStoredRun("municipal", target.slug);
      if (!run) {
        return {
          slug: target.slug,
          status: "missing" as const,
          finishedAt: null,
          scrapeCount: 0,
          diffError: null,
          counts: null,
          diff: null,
        };
      }
      if (run.status === "error") {
        return {
          slug: target.slug,
          status: "error" as const,
          finishedAt: run.finishedAt,
          scrapeCount: 0,
          diffError: run.error,
          counts: null,
          diff: null,
        };
      }
      return {
        slug: target.slug,
        status: "success" as const,
        finishedAt: run.finishedAt,
        scrapeCount: run.count ?? run.data?.length ?? 0,
        diffError: run.diffError ?? null,
        counts: null,
        diff: null,
      };
    }),
  );
}

function attachCouncilDiffs(
  councils: MunicipalCouncilStatus[],
  councilDiffs: Map<string, RepDiff>,
): MunicipalCouncilStatus[] {
  return councils.map((council) => {
    const diff = councilDiffs.get(council.slug);
    if (!diff) return council;
    return { ...council, diff, counts: diff.counts };
  });
}

export async function computeMunicipalAggregateDiff(): Promise<MunicipalAggregateDiff> {
  const [scrapedByCouncil, councils] = await Promise.all([
    loadScrapedByCouncil(),
    loadCouncilStatuses(),
  ]);
  const scrapeMayors: TaggedRep[] = [];
  const scrapeCouncillors: TaggedRep[] = [];
  const youcountMayors: TaggedRep[] = [];
  const youcountCouncillors: TaggedRep[] = [];
  const councilDiffs = new Map<string, RepDiff>();
  let councilsQueried = 0;
  let fetchError: string | null = null;

  const bcMayorDiffs: RepDiff[] = [];
  const bcCouncillorDiffs: RepDiff[] = [];
  const bcCouncilDiffs: RepDiff[] = [];
  const otherRoleDiffs: RepDiff[] = [];
  const currentCouncils = new WeakMap<Rep, string>();
  let bcSnapshot: Promise<Rep[]> | undefined;
  for (const [slug, { province, reps }] of scrapedByCouncil) {
    const isBc = province === BC_PROVINCE;
    const taggedScrape = tagOrganization(reps, slug);
    try {
      let youcountFiltered: Rep[];
      if (isBc) {
        bcSnapshot ??= fetchBcSnapshot();
        youcountFiltered = bcCouncilSnapshot(await bcSnapshot, slug, reps);
      } else {
        const { reps: current } = await fetchYouCountMunicipal(province, slug);
        youcountFiltered = filterByAllowedOffices(current, allowedOfficesFromScrape(reps));
      }
      const youcountTagged = youcountFiltered.map((r) => ({
        ...r,
        organization: isBc ? r.organization ?? slug : slug,
      }));
      for (const row of youcountTagged) currentCouncils.set(row, slug);
      const { mayors: yMayors, councillors: yCouncillors } =
        splitByRole(youcountTagged, isBc);

      if (isBc) {
        const matches = matchBcSeats(taggedScrape, youcountTagged, slug);
        const full = bcPersonDiff(taggedScrape, youcountTagged, slug, matches);
        const split = splitByRole(taggedScrape, true);
        bcMayorDiffs.push(bcPersonDiff(split.mayors, yMayors, slug, matches));
        bcCouncillorDiffs.push(bcPersonDiff(split.councillors, yCouncillors, slug, matches));
        bcCouncilDiffs.push(full);
        councilDiffs.set(slug, full);
      } else {
        councilDiffs.set(slug, computeRoleDiff(taggedScrape, youcountFiltered, () => slug));
      }
      youcountMayors.push(...yMayors);
      youcountCouncillors.push(...yCouncillors);
      councilsQueried++;
    } catch (e) {
      fetchError = e instanceof Error ? e.message : String(e);
      if (isBc) {
        const council = councils.find((c) => c.slug === slug);
        if (council) {
          council.status = "error";
          council.diffError = fetchError;
        }
      }
      console.warn(`[municipal/diff] YouCount comparison failed for ${slug}:`, fetchError);
      if (isBc) continue;
    }
    const { mayors, councillors } = splitByRole(taggedScrape);
    scrapeMayors.push(...mayors);
    scrapeCouncillors.push(...councillors);
  }

  const buildRole = (
    scrapeReps: TaggedRep[],
    youcountReps: TaggedRep[],
    bcDiffs: RepDiff[],
  ): MunicipalRoleDiff => {
    if (scrapedByCouncil.size === 0) {
      return {
        status: "missing",
        scrapeCount: 0,
        youcountCount: 0,
        councilsQueried: 0,
        currentSource: MUNICIPAL_YOUCOUNT_SOURCE,
        diff: emptyMunicipalRepDiff(),
        diffError: "No municipal scrape data on disk yet",
      };
    }
    if (fetchError && youcountReps.length === 0) {
      return {
        status: "error",
        scrapeCount: scrapeReps.length,
        youcountCount: 0,
        councilsQueried,
        currentSource: MUNICIPAL_YOUCOUNT_SOURCE,
        diff: emptyMunicipalRepDiff(),
        diffError: fetchError,
      };
    }
    const otherDiff = computeRoleDiff(
      scrapeReps.filter((r) => r.province !== BC_PROVINCE),
      youcountReps.filter((r) => r.province !== BC_PROVINCE),
      (r) => currentCouncils.get(r) ?? r.organization ?? "",
    );
    otherRoleDiffs.push(otherDiff);
    return {
      status: "success",
      scrapeCount: scrapeReps.length,
      youcountCount: youcountReps.length,
      councilsQueried,
      currentSource: MUNICIPAL_YOUCOUNT_SOURCE,
      diff: mergeDiffs([...bcDiffs, otherDiff]),
      diffError: fetchError,
    };
  };

  const mayors = buildRole(scrapeMayors, youcountMayors, bcMayorDiffs);
  const councillors = buildRole(scrapeCouncillors, youcountCouncillors, bcCouncillorDiffs);

  return normalizeMunicipalAggregate({
    generatedAt: new Date().toISOString(),
    scope: {
      councils: Object.keys(municipalTargets).length,
      councilsWithData: scrapedByCouncil.size,
      councilsQueried,
    },
    currentSource: MUNICIPAL_YOUCOUNT_SOURCE,
    combined: mergeDiffs([...bcCouncilDiffs, ...otherRoleDiffs]),
    mayors,
    councillors,
    councils: attachCouncilDiffs(councils, councilDiffs),
  });
}

export type MunicipalCouncilDiffResponse = {
  generatedAt: string;
  gov_level: "municipal";
  slug: string;
  status: MunicipalCouncilStatus["status"];
  finishedAt: string | null;
  scrapeCount: number;
  diffError: string | null;
  currentSource: string;
  diff: RepDiff;
};

/** Per-council diff (not the national combined aggregate). */
export async function getMunicipalCouncilDiff(
  rawSlug: string,
): Promise<MunicipalCouncilDiffResponse | null> {
  const slug = normalizeSlug(rawSlug);
  if (!Object.values(municipalTargets).some((t) => t.slug === slug)) {
    return null;
  }

  let aggregate = await readMunicipalAggregateDiff();
  if (!aggregate) {
    aggregate = await refreshMunicipalAggregateDiff();
  }

  const council = aggregate.councils.find((c) => c.slug === slug);
  if (!council) return null;

  return {
    generatedAt: aggregate.generatedAt,
    gov_level: "municipal",
    slug,
    status: council.status,
    finishedAt: council.finishedAt,
    scrapeCount: council.scrapeCount,
    diffError: council.diffError,
    currentSource: municipalTargets[slug]?.province === BC_PROVINCE ? BC_YOUCOUNT_URL : aggregate.currentSource,
    diff: council.diff ?? emptyMunicipalRepDiff(),
  };
}

export function aggregateDiffPath(): string {
  return path.join(getDataDir(), "municipal", AGGREGATE_FILE);
}

export async function writeMunicipalAggregateDiff(
  record: MunicipalAggregateDiff,
): Promise<void> {
  const file = aggregateDiffPath();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(record, null, 2), "utf8");
}

export async function readMunicipalAggregateDiff(): Promise<MunicipalAggregateDiff | null> {
  try {
    const raw = await fs.readFile(aggregateDiffPath(), "utf8");
    return normalizeMunicipalAggregate(
      JSON.parse(raw) as MunicipalAggregateDiff,
    );
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw e;
  }
}

export async function refreshMunicipalAggregateDiff(): Promise<MunicipalAggregateDiff> {
  const record = await computeMunicipalAggregateDiff();
  await writeMunicipalAggregateDiff(record);
  return record;
}
