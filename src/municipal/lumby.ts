import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

export const lumbyCouncilUrl = "https://lumby.ca/contact-mayor-council/";

export async function scrapeLumby(): Promise<Rep[]> {
  const { data } = await http.get<string>(lumbyCouncilUrl);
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
  const names = new Set(reps.map((rep) => rep.name));
  if (!reps.some((r) => r.elected_office === "Councillor") || names.size !== reps.length) {
    throw new Error("Lumby council directory has missing or duplicate member profiles");
  }

  // The directory still shows the outgoing term. Acton's mayoral seat became vacant:
  // https://lumby.civicweb.net/document/8220/. Councillor Ostafichuk confirmed Bevan left:
  // https://vernonmorningstar.com/2026/11/24/lumby-sets-by-election-date/
  const isDepartedSeat = (rep: Rep) =>
    (rep.name === "Kevin Acton" && rep.elected_office === "Mayor") ||
    (rep.name === "Geoff Bevan" && rep.elected_office === "Councillor");
  if (Date.now() < Date.parse("2027-02-20T00:00:00-08:00")) {
    const current = reps.filter((rep) => !isDepartedSeat(rep));
    if (!current.length) throw new Error("No current members in the Lumby council directory");
    return current;
  }
  // A replacement may win office again. Only reject a directory that still
  // presents the old mayoral term as current after the scheduled by-election.
  if (directory?.text.includes("Re-elected Mayor 2022") && reps.some(isDepartedSeat)) {
    throw new Error("Lumby's directory still lists a former member; verify the by-election and council vacancies");
  }
  return reps;
}
