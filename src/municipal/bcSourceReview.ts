import type { Rep } from "../interfaces";
import { normalizeSlug } from "../slug";
import { BcElectionReviewError, scrapeBcElectionReview } from "./bcElectionReview";
import { compareBcSourceRosters, type BcSourceComparison } from "./bcSourceCompare";
import { bcSourceReviewSources } from "./index";

const CIVICINFO_INDEX = "https://localelections.ca/results/index_m.html";
const REQUEST_TIMEOUT_MS = 30_000;
// Some existing municipal scrapers cannot be cancelled. Retain their slots
// until they actually settle, even if the caller has already timed out.
const MAX_SOURCE_REQUESTS = 6;
const inFlightSources = new Map<string, Promise<Rep[]>>();

function fetchSourceOnce(key: string, load: () => Promise<Rep[]>): Promise<Rep[]> {
  const existing = inFlightSources.get(key);
  if (existing) return existing;
  if (inFlightSources.size >= MAX_SOURCE_REQUESTS) {
    return Promise.reject(new Error("Source review is busy; retry after existing requests finish"));
  }
  const request = Promise.resolve().then(load);
  inFlightSources.set(key, request);
  const release = () => { if (inFlightSources.get(key) === request) inFlightSources.delete(key); };
  void request.then(release, release);
  return request;
}

type SourceResult = {
  status: "success" | "error" | "unavailable";
  url: string | null;
  attemptedAt: string | null;
  completedAt: string | null;
  count: number | null;
  error: string | null;
  /** Election year is historical evidence, not the roster's current date. */
  electionYear?: string | null;
  requestUrls?: string[];
};

export interface BcSourceReview {
  slug: string;
  electionName: string;
  reviewRequired: boolean;
  notice: string;
  sources: { municipal: SourceResult; civicInfoElection: SourceResult };
  comparison: BcSourceComparison | null;
  comparisonError: string | null;
}

type ReviewSource = { electionName: string; municipal?: { url: string; scrape: () => Promise<Rep[]> } };
type ReviewDependencies = {
  lookup?: (slug: string) => ReviewSource | undefined;
  election?: (electionName: string) => Promise<Rep[]>;
  timeoutMs?: number;
};

function validateRoster(reps: Rep[], label: string): Rep[] {
  if (!Array.isArray(reps) || !reps.length || reps.some(r => !r || typeof r.name !== "string" || !r.name.trim() ||
    typeof r.elected_office !== "string" || !r.elected_office.trim())) {
    throw new Error(`Incomplete ${label} roster`);
  }
  const names = reps.map(r => r.name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase());
  if (new Set(names).size !== names.length) throw new Error(`Duplicate names in ${label} roster`);
  return reps;
}

async function withinTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Request timed out after ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function electionLink(reps: Rep[]): { url: string; year: string } {
  const links = new Set(reps.flatMap(r => r.quick_links ?? [])
    .map(link => link.url)
    .filter(url => /^https:\/\/localelections\.ca\/election_results\/\d+_\d{4}_results\.html$/.test(url)));
  if (links.size !== 1) throw new Error("Missing or inconsistent CivicInfo election result URL");
  const url = [...links][0];
  return { url, year: url.match(/_(\d{4})_results\.html$/)![1] };
}

/** Read both independent sources for a single BC municipality, without changing stored runs. */
export async function reviewBcCouncilSources(rawSlug: string, deps: ReviewDependencies = {}): Promise<BcSourceReview | null> {
  const slug = normalizeSlug(rawSlug);
  const entry = (deps.lookup ?? (key => bcSourceReviewSources[key]))(slug);
  if (!entry) return null;
  const timeout = deps.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const attemptedAt = new Date().toISOString();
  const municipal: SourceResult = {
    status: entry.municipal ? "error" : "unavailable", url: entry.municipal?.url ?? null,
    attemptedAt: entry.municipal ? attemptedAt : null, completedAt: null,
    count: null, error: entry.municipal ? null : "No independent municipal roster parser is configured",
  };
  const civicInfoElection: SourceResult = {
    status: "error", url: CIVICINFO_INDEX, attemptedAt, completedAt: null,
    count: null, error: null, electionYear: null, requestUrls: [CIVICINFO_INDEX],
  };

  const fetchMunicipal = async (): Promise<Rep[] | null> => {
    if (!entry.municipal) return null;
    try {
      const reps = validateRoster(await withinTimeout(fetchSourceOnce(`municipal:${slug}`, () => entry.municipal!.scrape()), timeout), "municipal");
      municipal.status = "success";
      municipal.count = reps.length;
      return reps;
    } catch (error) {
      municipal.error = error instanceof Error ? error.message : String(error);
      return null;
    } finally {
      municipal.completedAt = new Date().toISOString();
    }
  };
  const fetchElection = async (): Promise<Rep[] | null> => {
    try {
      const reps = validateRoster(await withinTimeout(fetchSourceOnce(`civicinfo:${slug}`, () =>
        (deps.election ?? (async name => (await scrapeBcElectionReview(name)).reps))(entry.electionName)), timeout), "CivicInfo election");
      const result = electionLink(reps);
      civicInfoElection.url = result.url;
      civicInfoElection.electionYear = result.year;
      civicInfoElection.requestUrls?.push(result.url);
      civicInfoElection.status = "success";
      civicInfoElection.count = reps.length;
      return reps;
    } catch (error) {
      if (error instanceof BcElectionReviewError) {
        civicInfoElection.url = error.url;
        if (!civicInfoElection.requestUrls?.includes(error.url)) civicInfoElection.requestUrls?.push(error.url);
      }
      civicInfoElection.error = error instanceof Error ? error.message : String(error);
      return null;
    } finally {
      civicInfoElection.completedAt = new Date().toISOString();
    }
  };

  const [municipalReps, electionReps] = await Promise.all([fetchMunicipal(), fetchElection()]);
  let comparison: BcSourceComparison | null = null;
  let comparisonError: string | null = null;
  if (municipalReps && electionReps) {
    try {
      comparison = compareBcSourceRosters(slug, municipalReps, electionReps);
    } catch (error) {
      comparisonError = error instanceof Error ? error.message : String(error);
    }
  }
  return {
    slug, electionName: entry.electionName,
    reviewRequired: !comparison || comparison.status !== "consistent",
    notice: `Review only: this uses CivicInfo's unofficial general-election results, not its separate current-officials directory. Even matching sources do not prove current membership, and discrepancies may reflect name variants, vacancies, by-elections or later changes. The election index may be cached for up to 30 minutes: ${CIVICINFO_INDEX}. No YouCount changes are made.`,
    sources: { municipal, civicInfoElection }, comparison, comparisonError,
  };
}
