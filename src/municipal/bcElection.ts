import { parse, type HTMLElement } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";

const indexUrl = "https://localelections.ca/results/index_m.html";
export const BC_ELECTION_RESULTS_URL =
  "https://localelections.ca/report/index.php?rtype=results&mayors=on&councillors=on";

interface Contest {
  url: string;
  reported: boolean;
}

function clean(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function parseIndex(html: string, onlyName?: string): { year: string; contests: Map<string, Contest> } {
  const root = parse(html);
  const year = root.querySelector("title")?.text.match(/BC Local Election Results (\d{4})/i)?.[1];
  if (!year) throw new Error("Missing CivicInfo municipal election year");
  const contests = new Map<string, Contest>();
  for (const label of root.querySelectorAll("a .govName")) {
    const link = label.parentNode;
    const name = clean(label.text);
    if (name.endsWith("(Advisory Body)") || (onlyName && name !== onlyName)) continue;
    const href = link.getAttribute("href") ?? "";
    if (!new RegExp(`^/election_results/\\d+_${year}_results\\.html$`).test(href) || contests.has(name)) {
      throw new Error(`Unexpected CivicInfo contest link for ${name}`);
    }
    contests.set(name, { url: new URL(href, indexUrl).href, reported: !!link.querySelector(".repIcon.reported") });
  }
  if (!contests.size) throw new Error("Empty CivicInfo municipal election directory");
  return { year, contests };
}

function middleAlreadyInFirst(first: string, middle: string): boolean {
  const normalize = (value: string) => value.toLowerCase().replace(/\./g, "");
  return !!middle && normalize(first).endsWith(` ${normalize(middle)}`);
}

export function parseReport(html: string, year: string, contests: Map<string, Contest>) {
  const root = parse(html);
  if (!/<\/tbody>\s*<\/table>/i.test(html) || !root.querySelector("title")?.text.includes(`${year} BC Local Election Results`)) {
    throw new Error("Incomplete CivicInfo report or mismatched election year");
  }
  const table = root.querySelector("#reportTable");
  if (!table) throw new Error("Missing CivicInfo results table");
  const headers = table.querySelectorAll("thead th").map((cell) => clean(cell.text));
  function column(name: string): number {
    const index = headers.indexOf(name);
    if (index < 0) throw new Error(`Missing CivicInfo column ${name}`);
    return index;
  }
  const municipality = column("Local Government"), type = column("Jurisdiction Type");
  const first = column("First Name"), last = column("Last Name"), middle = column("Middle Name");
  const office = column("Elected Type"), ward = column("Electoral/SD Area");
  const elected = column("Elected"), party = column("Elector Organization");
  const roster = new Map<string, Rep[]>();
  for (const row of table.querySelectorAll("tbody tr")) {
    const cells = row.querySelectorAll("td").map((cell) => clean(cell.text));
    if (cells.length !== headers.length) throw new Error("Incomplete CivicInfo result row");
    if (cells[elected].toUpperCase() !== "YES") continue;
    const name = `${cells[municipality]} (${cells[type]})`;
    const contest = contests.get(name);
    if (!contest) continue;
    const role = cells[office].toUpperCase();
    const commissioner = name === "Vancouver (Park Board)" && role === "COMMISSIONER";
    if (role !== "MAYOR" && role !== "COUNCILLOR" && !commissioner) continue;
    if (!cells[first] || !cells[last]) throw new Error(`Missing CivicInfo winner name in ${name}`);
    const water = cells[ward].toLowerCase() === "water councillor";
    const district = cells[ward] && !water && !/^at[ -]large$/i.test(cells[ward]) ? cells[ward] : cells[municipality];
    const reps = roster.get(name) ?? [];
    reps.push({
      first_name: cells[first],
      last_name: cells[last],
      // Some records already include the published middle initial in First Name.
      name: [cells[first], middleAlreadyInFirst(cells[first], cells[middle]) ? "" : cells[middle], cells[last]]
        .filter(Boolean).join(" "),
      district_name: district,
      elected_office: commissioner ? "Commissioner" : role === "MAYOR" ? "Mayor" : water ? "Water Councillor" : "Councillor",
      province: "British Columbia", gov_level: "municipal",
      party_name: /^none$/i.test(cells[party]) ? "" : cells[party],
      email: "", offices: [], quick_links: [{ title: "Election Results", url: contest.url }],
    });
    roster.set(name, reps);
  }
  return roster;
}

async function loadElection() {
  const [index, report] = await Promise.all([
    http.get<string>(indexUrl), http.get<string>(BC_ELECTION_RESULTS_URL, { timeout: 180_000 }),
  ]);
  const { year, contests } = parseIndex(index.data);
  return { contests, roster: parseReport(report.data, year, contests) };
}

// Share the province-wide report across the individual councils in a batch.
// Briefly cache a failed request too so one upstream outage does not trigger a download per council.
let cached: { expiresAt: number; request: ReturnType<typeof loadElection> } | undefined;
function currentElection() {
  if (!cached || Date.now() >= cached.expiresAt) {
    const request = loadElection();
    cached = { request, expiresAt: Date.now() + 30 * 60_000 };
    void request.catch(() => {
      if (cached?.request === request) cached.expiresAt = Date.now() + 60_000;
    });
  }
  return cached.request;
}

export async function listBcElectionCouncils(): Promise<string[]> {
  return [...(await currentElection()).contests.keys()];
}

// The detail page often abbreviates middle names and puts an alternate name in parentheses.
function nameKey(text: string): string {
  return clean(text.normalize("NFC").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}\s]/gu, ""));
}

export function matchesWinner(rep: Rep, displayed: string): boolean {
  const first = nameKey(rep.first_name) + " ";
  const last = " " + nameKey(rep.last_name);
  const variants = [displayed, ...Array.from(displayed.matchAll(/\(([^()]*)\)/g), (match) => match[1])];
  return variants.some((name) => nameKey(name).startsWith(first) && nameKey(name).endsWith(last));
}

function validateSeats(root: HTMLElement, name: string, reps: Rep[]): void {
  const title = root.querySelectorAll("h1").map((el) => clean(el.text));
  if (!title.includes(`Results for ${name}`)) throw new Error(`Wrong CivicInfo results page for ${name}`);
  const seatLabel = root.querySelectorAll(".enbolden").find((el) => clean(el.text) === "Councillors to be Elected:");
  const seats = Number(seatLabel?.nextElementSibling?.text.trim());
  const mayors = reps.filter((rep) => rep.elected_office === "Mayor");
  const identities = new Set(reps.map((rep) => rep.name.toLowerCase()));
  if (!Number.isInteger(seats) || seats <= 0 || mayors.length !== 1 || reps.length !== seats + 1 || identities.size !== reps.length) {
    throw new Error(`Incomplete or duplicate CivicInfo election results for ${name} (${reps.length} winners, ${seats} council seats plus mayor)`);
  }
  let role = "";
  const confirmed = new Set<Rep>();
  for (const row of root.querySelectorAll("table.table > tbody > tr")) {
    const heading = row.querySelector("th");
    if (heading && /^(MAYOR|COUNCILLOR)$/.test(clean(heading.text))) role = clean(heading.text);
    const cells = row.querySelectorAll("td");
    if (!cells[3]?.querySelector(".fa-check-square")) continue;
    const matches = reps.filter((rep) => (rep.elected_office === "Mayor" ? "MAYOR" : "COUNCILLOR") === role
      && matchesWinner(rep, cells[1].text));
    if (matches.length !== 1 || confirmed.has(matches[0])) {
      throw new Error(`CivicInfo winner disagrees with report in ${name}: ${clean(cells[1].text)}`);
    }
    confirmed.add(matches[0]);
  }
  if (confirmed.size !== reps.length) throw new Error(`Unconfirmed CivicInfo winners in ${name}`);
}

export async function scrapeBcElectionCouncil(electionName: string): Promise<Rep[]> {
  const { contests, roster } = await currentElection();
  const contest = contests.get(electionName);
  if (!contest?.reported) throw new Error(`CivicInfo has no reported result for ${electionName}`);
  const reps = roster.get(electionName) ?? [];
  const { data } = await http.get<string>(contest.url);
  validateSeats(parse(data), electionName, reps);
  return reps;
}
