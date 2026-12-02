import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

export const lumbyCouncilUrl = "https://lumby.ca/contact-mayor-council/";

// November 24 confirmation of both vacancies and all three sitting councillors:
// https://lumby.civicweb.net/document/8220/
// https://vernonmorningstar.com/2026/11/24/lumby-sets-by-election-date/
const verifiedFrom = Date.parse("2026-11-24T00:00:00-08:00");
const byElection = Date.parse("2027-02-20T00:00:00-08:00");
const sittingCouncillors = ["Sherry Kineshanko", "Lori Mindnich", "Randal Ostafichuk"];

function duringVerifiedVacancies(now: Date) {
  return +now >= verifiedFrom && +now < byElection;
}

export function isDepartedLumbySeat(rep: Rep, now = new Date()): boolean {
  return duringVerifiedVacancies(now) && (
    (rep.elected_office === "Mayor" && rep.name === "Kevin Acton") ||
    (rep.elected_office === "Councillor" && rep.name === "Geoff Bevan")
  );
}

export function isCompleteLumbyCouncil(reps: Rep[], now = new Date()): boolean {
  if (reps.some(rep => !rep.name.trim()) || new Set(reps.map(rep => rep.name.trim().toLowerCase())).size !== reps.length) return false;
  if (duringVerifiedVacancies(now)) {
    return reps.length === sittingCouncillors.length && sittingCouncillors.every(name =>
      reps.some(rep => rep.elected_office === "Councillor" && rep.name === name));
  }
  return reps.length === 5 && reps.filter(rep => rep.elected_office === "Mayor").length === 1
    && reps.filter(rep => rep.elected_office === "Councillor").length === 4;
}

export function parseLumbyCouncil(data: string, now = new Date()): Rep[] {
  const directory = parse(data).querySelector("article .entry");
  const reps: Rep[] = [];
  let member: Rep | undefined;
  for (const block of directory?.querySelectorAll("hr, p, h2, h3, h4") ?? []) {
    if (block.tagName === "HR") {
      member = undefined;
      continue;
    }
    const heading = block.text.replace(/\s+/g, " ").trim();
    const match = /^(Mayor|Councillor) ([\p{L}][\p{L} .’'-]+)$/u.exec(heading);
    if (match && !heading.includes("can be reached")) {
      member = normalizeRepHonorifics({
        name: match[2],
        first_name: "",
        last_name: "",
        email: "",
        elected_office: match[1],
        district_name: "Lumby",
        province: "British Columbia",
        gov_level: "municipal",
        party_name: "",
        offices: [],
        quick_links: [{ title: "Official Website", url: lumbyCouncilUrl }],
      });
      reps.push(member);
    } else if (member) {
      const email = block.querySelector('a[href^="mailto:"]')?.getAttribute("href");
      if (email && !member.email) member.email = email.slice(7).trim();
    }
  }
  if (new Set(reps.map(rep => rep.name.toLowerCase())).size !== reps.length) {
    throw new Error("Duplicate member profiles in the Lumby council directory");
  }
  if (+now >= byElection && directory?.text.includes("Re-elected Mayor 2022")
    && reps.some(rep => rep.elected_office === "Mayor" && rep.name === "Kevin Acton")) {
    throw new Error("Lumby still lists its old mayor; verify the by-election results");
  }
  const current = reps.filter(rep => !isDepartedLumbySeat(rep, now));
  if (!isCompleteLumbyCouncil(current, now)) throw new Error("Incomplete or unverified Lumby council directory");
  return current;
}

export async function scrapeLumby(): Promise<Rep[]> {
  const { data } = await http.get<string>(lumbyCouncilUrl);
  return parseLumbyCouncil(data);
}
