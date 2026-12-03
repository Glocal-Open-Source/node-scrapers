import type { Rep } from "../interfaces";
import { compatibleBcCouncilNames, needsBcNameReview } from "./bcNames";

/** These are observations for review, never actionable YouCount additions/deletions. */
export type BcSourcePerson = { name: string; office: "Mayor" | "Councillor" };
export type BcSourceComparison = {
  status: "consistent" | "review";
  matchedCount: number;
  municipalOnly: BcSourcePerson[];
  electionOnly: BcSourcePerson[];
  roleChanges: Array<{ name: string; municipalOffice: BcSourcePerson["office"]; electionOffice: BcSourcePerson["office"] }>;
  ambiguous: Array<{ municipal: BcSourcePerson[]; election: BcSourcePerson[] }>;
};

type Person = { rep: Rep; display: BcSourcePerson };

function councilOffice(value: string | undefined): BcSourcePerson["office"] | undefined {
  const office = (value ?? "").replace(/\s+/g, " ").trim();
  if (/^mayor(?:$|\s*[-,]\s*)/i.test(office)) return "Mayor";
  if (/^(?:(?:city|regional) )?councillor(?:$| at large$|\s*[-,]\s*)/i.test(office) || /^deputy mayor$/i.test(office)) return "Councillor";
  // Park Board commissioners and water district representatives are not
  // general municipal council seats and must not be compared with this roster.
  return undefined;
}

function councilPeople(rows: Rep[], side: string): Person[] {
  if (!Array.isArray(rows)) throw new Error(`Invalid ${side} council roster`);
  const result = rows.flatMap(rep => {
    const office = councilOffice(rep?.elected_office);
    if (!office) return [];
    if (typeof rep?.name !== "string" || !rep.name.trim()) throw new Error(`Missing name in ${side} council roster`);
    return [{ rep, display: { name: rep.name.trim(), office } }];
  });
  if (!result.length) throw new Error(`No mayor or councillors in ${side} council roster`);
  return result;
}

function nameKey(name: string): string {
  return name.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("en-CA");
}

/**
 * Compare two independently verified rosters for the same municipality.
 * A difference is only a lead: an election result records who won at a past
 * date, and neither source alone confirms subsequent departures or identity.
 */
export function compareBcSourceRosters(
  councilSlug: string,
  municipalReps: Rep[],
  electionReps: Rep[],
): BcSourceComparison {
  const municipal = councilPeople(municipalReps, "municipal");
  const election = councilPeople(electionReps, "election");
  const remainingM = new Set(municipal);
  const remainingE = new Set(election);
  const roleChanges: BcSourceComparison["roleChanges"] = [];
  const ambiguous: BcSourceComparison["ambiguous"] = [];
  let matchedCount = 0;

  // Only an unambiguous one-to-one compatible name is a match. A role change
  // is an observation, not a claim that the person changed office or departed.
  const candidates = (m: Person) => election.filter(e => compatibleBcCouncilNames(m.rep, e.rep, councilSlug));
  for (const m of municipal) {
    const matches = candidates(m);
    if (matches.length !== 1) continue;
    const e = matches[0];
    if (municipal.filter(other => compatibleBcCouncilNames(other.rep, e.rep, councilSlug)).length !== 1) continue;
    remainingM.delete(m);
    remainingE.delete(e);
    matchedCount++;
    if (m.display.office !== e.display.office) roleChanges.push({
      name: m.display.name, municipalOffice: m.display.office, electionOffice: e.display.office,
    });
  }

  // Collect related unmatched names as connected components. Shared name parts
  // signal uncertainty; they do not establish that two records are one person.
  while (true) {
    const start = [...remainingM].find(m => [...remainingE].some(e =>
      compatibleBcCouncilNames(m.rep, e.rep, councilSlug) || needsBcNameReview(m.rep, e.rep)));
    if (!start) break;
    const ms = new Set<Person>([start]);
    const es = new Set<Person>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of remainingE) {
        if (!es.has(e) && [...ms].some(m => compatibleBcCouncilNames(m.rep, e.rep, councilSlug) || needsBcNameReview(m.rep, e.rep))) {
          es.add(e); changed = true;
        }
      }
      for (const m of remainingM) {
        if (!ms.has(m) && [...es].some(e => compatibleBcCouncilNames(m.rep, e.rep, councilSlug) || needsBcNameReview(m.rep, e.rep))) {
          ms.add(m); changed = true;
        }
      }
    }
    for (const m of ms) remainingM.delete(m);
    for (const e of es) remainingE.delete(e);
    ambiguous.push({ municipal: [...ms].map(p => p.display), election: [...es].map(p => p.display) });
  }

  // Duplicate identities on one side are ambiguous even if no matching name
  // is found on the other side; do not report them as separate departures.
  for (const [remaining, side] of [[remainingM, "municipal"], [remainingE, "election"]] as const) {
    const groups = new Map<string, Person[]>();
    for (const person of remaining) {
      const key = nameKey(person.display.name);
      groups.set(key, [...(groups.get(key) ?? []), person]);
    }
    for (const group of groups.values()) if (group.length > 1) {
      for (const person of group) remaining.delete(person);
      ambiguous.push({ municipal: side === "municipal" ? group.map(p => p.display) : [], election: side === "election" ? group.map(p => p.display) : [] });
    }
  }

  const municipalOnly = [...remainingM].map(p => p.display);
  const electionOnly = [...remainingE].map(p => p.display);
  return {
    status: municipalOnly.length || electionOnly.length || roleChanges.length || ambiguous.length ? "review" : "consistent",
    matchedCount, municipalOnly, electionOnly, roleChanges, ambiguous,
  };
}
