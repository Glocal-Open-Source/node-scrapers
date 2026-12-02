import { createHash, randomUUID } from "node:crypto";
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
import { normalizeBcMunicipalRep, type BcMunicipalRepInput } from "./bcRep";
import { compatibleBcCouncilNames, matchBcCouncilNames, needsBcNameReview } from "./bcNames";
import { addReviewedMatches, reviewDigest, reviewedDepartures } from "./bcReviewedSeats";
import { hasFullDirectoryRoster, sunPeaks } from "./bcCouncilDirectories";
import { isCompleteLumbyCouncil, isDepartedLumbySeat, lumbyCouncilUrl } from "./lumby";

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
      objects: BcMunicipalRepInput[];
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
      rows.push(normalizeBcMunicipalRep(rep));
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

/** Preserve stable seat IDs for people who return or change office. */
function matchBcSeats(latest: Rep[], current: Rep[], council: string): Map<Rep, Rep> {
  const pairs = new Map<Rep, Rep>();
  const used = new Set<Rep>();
  function resolve(eligible: (winner: Rep, old: Rep) => boolean) {
    const unmatched = latest.filter((rep) => !pairs.has(rep));
    const unclaimed = current.filter((rep) => !used.has(rep));
    for (const [winner, old] of matchBcCouncilNames(unmatched, unclaimed, eligible, council)) {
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
  addReviewedMatches(council, latest, current, pairs);
  return pairs;
}

/** A complete directory corroborates a documented departure. Election results alone never do. */
function confirmedBcDepartures(council: string, source: string | null | undefined, roster: Rep[]): (old: Rep) => boolean {
  if (council === "sun-peaks-mountain-resort-municipality-council" &&
      source === sunPeaks.url && hasFullDirectoryRoster(sunPeaks, roster)) {
    // https://sunpeaksmunicipality.ca/news-notices/mayor-al-raine-passing
    return (old) => old.id === 71965 && old.name === "Al Raine" && bcCouncilRole(old.elected_office) === "Mayor";
  }
  if (council === "lumby-village-council" && source === lumbyCouncilUrl && isCompleteLumbyCouncil(roster)) {
    return (old) => ((old.id === 71139 && old.name === "Kevin Acton") || (old.id === 71140 && old.name === "Geoff Bevan")) &&
      isDepartedLumbySeat({ ...old, elected_office: bcCouncilRole(old.elected_office) });
  }
  return () => false;
}

function removalCheck(council: string, source: string | null | undefined, roster: Rep[], finishedAt?: string | null) {
  const local = confirmedBcDepartures(council, source, roster);
  const audited = source && source === municipalTargets[council]?.opennorthUrl
    ? reviewedDepartures(council, roster, finishedAt, source)
    : () => false;
  return (old: Rep) =>
    (audited(old) && !roster.some(rep => compatibleBcCouncilNames(rep, old, council))) ||
    (local(old) && !roster.some(rep => needsBcNameReview(rep, old)));
}

function bcPersonDiff(latest: Rep[], current: Rep[], council: string, source?: string | null, finishedAt?: string | null) {
  const matches = matchBcSeats(latest, current, council);
  const used = new Set(matches.values());
  const unmatched = current.filter((rep) => !used.has(rep));
  const mayors: RepDiff[] = [];
  const councillors: RepDiff[] = [];
  const retainedIds: number[] = [];
  const withheldAdditions: string[] = [];
  const record = (rep: Rep, diff: RepDiff) => {
    const role = isMayorOffice(bcCouncilRole(rep.elected_office)) ? mayors : councillors;
    role.push(diff);
  };
  const canRemove = removalCheck(council, source, latest, finishedAt);
  const departures = new Set(unmatched.filter(canRemove));
  const pending = unmatched.filter(old => !departures.has(old));
  const compare = (old: Rep[], fresh: Rep[]) => getDiff({
    currentReps: old, latestReps: fresh,
    primaryFields: [...MUNICIPAL_PRIMARY],
    secondaryFields: [...MUNICIPAL_SECONDARY, "name"],
    matchField: (_, field) => field === "organization" ? council : "matched",
  });
  for (const rep of latest) {
    const prior = matches.get(rep);
    if (prior) {
      // A promotion belongs in the new role's changes, preserving the old seat ID.
      record(rep, compare([prior], [{
        ...rep,
        email: rep.email || prior.email,
        party_name: rep.party_name || prior.party_name,
      }]));
    } else if (pending.some((old) => needsBcNameReview(rep, old))) {
      withheldAdditions.push(rep.name);
    } else {
      record(rep, compare([], [rep]));
    }
  }
  for (const old of unmatched) {
    if (departures.has(old)) {
      record(old, compare([old], []));
    } else if (old.id != null) {
      retainedIds.push(old.id);
    }
  }
  retainedIds.sort((a, b) => a - b);
  withheldAdditions.sort();
  return {
    full: mergeDiffs([...mayors, ...councillors]),
    mayors: mergeDiffs(mayors),
    councillors: mergeDiffs(councillors),
    review: retainedIds.length || withheldAdditions.length
      ? `BC manual review: ${JSON.stringify({ retainedIds, withheldAdditions })}`
      : null,
  };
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

async function loadCouncilRuns() {
  const scrapedByCouncil = new Map<string, { province: string; reps: Rep[]; source?: string | null; finishedAt: string | null }>();
  const councils: MunicipalCouncilStatus[] = [];
  for (const { slug, province } of Object.values(municipalTargets)) {
    const run = await getStoredRun("municipal", slug);
    const council: MunicipalCouncilStatus = {
      slug, status: run?.status ?? "missing", finishedAt: run?.finishedAt ?? null,
      scrapeCount: run?.count ?? run?.data?.length ?? 0,
      diffError: run?.error ?? run?.diffError ?? null, counts: null, diff: null,
    };
    councils.push(council);
    if (run?.status !== "success") continue;
    if (province === BC_PROVINCE && (!run.data?.length || council.scrapeCount !== run.data.length)) {
      council.status = "error";
      council.diffError = "Incomplete stored BC municipal roster";
      continue;
    }
    if (run.data?.length) {
      const reps = province === BC_PROVINCE ? run.data.map(normalizeBcMunicipalRep) : run.data;
      scrapedByCouncil.set(slug, { province, reps, source: run.currentSource, finishedAt: run.finishedAt });
    }
  }
  return { scrapedByCouncil, councils };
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
  const { scrapedByCouncil, councils } = await loadCouncilRuns();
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
  for (const [slug, { province, reps, source, finishedAt }] of scrapedByCouncil) {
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
        const result = bcPersonDiff(taggedScrape, youcountTagged, slug, source, finishedAt);
        bcMayorDiffs.push(result.mayors);
        bcCouncillorDiffs.push(result.councillors);
        bcCouncilDiffs.push(result.full);
        councilDiffs.set(slug, result.full);
        const status = councils.find((c) => c.slug === slug);
        if (status && result.review) status.diffError = result.review;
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

// An older deployment may have written unconfirmed departures to the same
// public JSON path. Verify the cached bytes before serving them.
const CACHE_SIGNATURE = ".bc-reviewed-20261202.sha256";
export async function invalidateMunicipalAggregateDiff(): Promise<void> {
  await fs.rm(aggregateDiffPath() + CACHE_SIGNATURE, { force: true });
}

function aggregateDigest(json: string): string {
  return createHash("sha256").update(reviewDigest).update(json).digest("hex");
}

async function replaceFile(file: string, body: string): Promise<void> {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    await fs.writeFile(temp, body, "utf8");
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

export async function writeMunicipalAggregateDiff(
  record: MunicipalAggregateDiff,
): Promise<void> {
  const file = aggregateDiffPath();
  const body = JSON.stringify(record, null, 2);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await replaceFile(file, body);
  await replaceFile(file + CACHE_SIGNATURE, aggregateDigest(body));
}

export async function readMunicipalAggregateDiff(): Promise<MunicipalAggregateDiff | null> {
  try {
    const file = aggregateDiffPath();
    const [raw, signature] = await Promise.all([
      fs.readFile(file, "utf8"), fs.readFile(file + CACHE_SIGNATURE, "utf8"),
    ]);
    if (aggregateDigest(raw) !== signature) return null;
    const record = normalizeMunicipalAggregate(JSON.parse(raw) as MunicipalAggregateDiff);
    for (const council of record.councils) {
      const deleted = council.diff?.deleted;
      if (municipalTargets[council.slug]?.province !== BC_PROVINCE || !deleted?.length) continue;
      const run = await getStoredRun("municipal", council.slug);
      const roster = run?.data;
      if (run?.status !== "success" || !roster?.length || run.finishedAt !== council.finishedAt ||
        (run.count != null && run.count !== roster.length)) return null;
      // A vacancy confirmation can expire even when the stored JSON has not changed.
      if (!deleted.every(removalCheck(council.slug, run.currentSource, roster, run.finishedAt))) return null;
    }
    return record;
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
