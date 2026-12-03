import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { parseIndex } from "./bcElection";

const INDEX_URL = "https://localelections.ca/results/index_m.html";
const clean = (value: string) => value.replace(/\s+/g, " ").trim();
type ElectionIndex = ReturnType<typeof parseIndex>;

export type BcElectionReviewRoster = { year: string; url: string; reps: Rep[] };

/** Stage and public URL are retained for diagnostics without exposing request details. */
export class BcElectionReviewError extends Error {
  constructor(
    readonly stage: "index" | "contest",
    readonly url: string,
    detail: string,
  ) {
    super(`CivicInfo ${stage} request failed for ${url}: ${detail}`);
    this.name = "BcElectionReviewError";
  }
}

function safeFailureDetail(error: unknown): string {
  const value = error as { response?: { status?: unknown }; code?: unknown; message?: unknown } | null;
  const status = value?.response?.status;
  if (typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599) {
    return `HTTP ${status}`;
  }
  const message = typeof value?.message === "string" ? value.message : "";
  const statusMatch = /^Request failed with status code (\d{3})$/.exec(message);
  if (statusMatch) return `HTTP ${statusMatch[1]}`;
  if (/^(ECONNABORTED|ETIMEDOUT)$/.test(String(value?.code ?? "")) || /^timeout of \d+ms exceeded$/.test(message)) {
    return "request timed out";
  }
  return "request or response validation failed";
}

/**
 * Parse CivicInfo's published winners from the individual contest page, not
 * from the larger provincial report. This is an election-date observation;
 * CivicInfo labels these results unofficial, and they are not proof of who
 * remains in office after an election or by-election.
 */
export function parseBcElectionReviewDetail(
  html: string,
  electionName: string,
  url: string,
  year: string,
): BcElectionReviewRoster {
  if (!/^\d{4}$/.test(year) || !new RegExp(`^https://localelections\\.ca/election_results/\\d+_${year}_results\\.html$`).test(url)) {
    throw new Error(`Invalid CivicInfo contest URL or year for ${electionName}`);
  }
  // Parsing a truncated HTML response can otherwise leave a plausible roster.
  if (!/<\/table\s*>[\s\S]*<\/body\s*>[\s\S]*<\/html\s*>(?:\s|<!--[\s\S]*?-->)*$/i.test(html)) {
    throw new Error(`Incomplete CivicInfo contest HTML for ${electionName}`);
  }
  const root = parse(html);
  if (clean(root.querySelector("title")?.text ?? "") !== `${electionName} Election Results` ||
      !root.querySelectorAll("h1").some(h => clean(h.text) === `Results for ${electionName}`)) {
    throw new Error(`Wrong CivicInfo contest page for ${electionName}`);
  }
  const seatLabel = root.querySelectorAll(".enbolden").find(el => clean(el.text) === "Councillors to be Elected:");
  const seatsText = clean(seatLabel?.nextElementSibling?.text ?? "");
  const seats = Number(seatsText);
  if (!/^\d+$/.test(seatsText) || !Number.isSafeInteger(seats) || seats <= 0 || seats > 50) {
    throw new Error(`Missing or invalid CivicInfo council seat count for ${electionName}`);
  }
  const tables = root.querySelectorAll("table.table");
  if (tables.length !== 1 || !tables[0].querySelector("tbody")) {
    throw new Error(`Missing or ambiguous CivicInfo contest table for ${electionName}`);
  }
  const rows = tables[0].querySelectorAll("tbody > tr");
  let role: "Mayor" | "Councillor" | undefined;
  const roles = new Set<string>();
  const reps: Rep[] = [];
  for (const row of rows) {
    const firstHeading = row.querySelector("th");
    const heading = clean(firstHeading?.text ?? "").toUpperCase();
    if (heading === "MAYOR" || heading === "COUNCILLOR") {
      if (roles.has(heading)) throw new Error(`Duplicate CivicInfo ${heading} section for ${electionName}`);
      roles.add(heading);
      role = heading === "MAYOR" ? "Mayor" : "Councillor";
      continue;
    }
    const cells = row.querySelectorAll("td");
    // Candidate details can contain nested tables; only the winner's elected
    // cell in the top-level row authoritatively identifies a winner.
    if (!cells[3]?.querySelector(".fa-check-square")) continue;
    if (!role || cells.length < 6) throw new Error(`Unclassified CivicInfo winner for ${electionName}`);
    const name = clean(cells[1]?.text ?? "");
    const basic = clean(name.replace(/\([^)]*\)/g, " "));
    const parts = basic.split(" ").filter(Boolean);
    if (parts.length < 2 || name.length > 150 || /[<>]/.test(name)) {
      throw new Error(`Invalid CivicInfo winner name for ${electionName}`);
    }
    // Preserve the page's published name verbatim (including ballot-order
    // variants). A human must review ambiguous names and matches.
    const party = clean(cells[5]?.text ?? "");
    // Some council contests include additional water-district seats within
    // their councillor total. Keep those identified, so the source comparator
    // can exclude them from the ordinary municipal council comparison.
    const office = role === "Councillor" && /\(\s*water councillor\s*\)/i.test(name)
      ? "Water Councillor" : role;
    reps.push({
      name, first_name: parts[0], last_name: parts[parts.length - 1],
      district_name: electionName.replace(/\s+\([^)]+\)$/, ""),
      elected_office: office, province: "British Columbia", gov_level: "municipal",
      party_name: /^none$/i.test(party) ? "" : party, email: "",
      offices: [], quick_links: [{ title: "CivicInfo election results", url }],
    });
  }
  const key = (s: string) => clean(s).normalize("NFC").toLocaleLowerCase("en-CA");
  if (!roles.has("MAYOR") || !roles.has("COUNCILLOR") ||
      reps.filter(r => r.elected_office === "Mayor").length !== 1 ||
      reps.filter(r => r.elected_office === "Councillor" || r.elected_office === "Water Councillor").length !== seats ||
      new Set(reps.map(r => key(r.name))).size !== reps.length) {
    throw new Error(`Incomplete or duplicate CivicInfo winners for ${electionName}`);
  }
  return { year, url, reps };
}

// Share the relatively small index across all councils in a review batch.
// Cache failures briefly to avoid repeatedly burdening an unavailable site.
let cachedIndex: { expiresAt: number; request: Promise<ElectionIndex> } | undefined;
function getElectionIndex(): Promise<ElectionIndex> {
  if (!cachedIndex || Date.now() >= cachedIndex.expiresAt) {
    const request = http.get<string>(INDEX_URL, { timeout: 30_000, responseType: "text" })
      .then(({ data }) => {
        if (typeof data !== "string" || !/<\/html\s*>\s*$/i.test(data)) throw new Error("Incomplete CivicInfo election index");
        return parseIndex(data);
      });
    cachedIndex = { request, expiresAt: Date.now() + 30 * 60_000 };
    void request.catch(() => { if (cachedIndex?.request === request) cachedIndex.expiresAt = Date.now() + 60_000; });
  }
  return cachedIndex.request;
}

type ReviewDependencies = {
  index?: () => Promise<ElectionIndex>;
  detail?: (url: string) => Promise<string>;
};

export async function scrapeBcElectionReview(
  electionName: string,
  deps: ReviewDependencies = {},
): Promise<BcElectionReviewRoster> {
  let index: ElectionIndex;
  try {
    index = await (deps.index ?? getElectionIndex)();
  } catch (error) {
    throw new BcElectionReviewError("index", INDEX_URL, safeFailureDetail(error));
  }
  const { year, contests } = index;
  const contest = contests.get(electionName);
  if (!contest?.reported) throw new BcElectionReviewError("index", INDEX_URL, "contest missing or not reported");
  try {
    const data = deps.detail
      ? await deps.detail(contest.url)
      : (await http.get<string>(contest.url, { timeout: 30_000, responseType: "text" })).data;
    if (typeof data !== "string") throw new Error("Invalid CivicInfo response");
    return parseBcElectionReviewDetail(data, electionName, contest.url, year);
  } catch (error) {
    throw new BcElectionReviewError("contest", contest.url, safeFailureDetail(error));
  }
}
