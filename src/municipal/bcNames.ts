import type { Rep } from "../interfaces";

function normalize(value: string | undefined): string {
  return (value ?? "").normalize("NFC").trim().toLowerCase()
    .replace(/[’‘]/g, "'").replace(/(^|\s)(\p{L})\.(?=\s|$)/gu, "$1$2").replace(/\s+/g, " ");
}

function middleNames(rep: Rep): string[] | undefined {
  const first = normalize(rep.first_name);
  const last = normalize(rep.last_name);
  const full = normalize(rep.name);
  if (!first || !last) return;
  if (full === first + " " + last) return [];
  if (!full.startsWith(first + " ") || !full.endsWith(" " + last)) return;
  return full.slice(first.length + 1, -last.length - 1).split(" ").map((token) => token.replace(/\.$/, ""));
}

// Exact, council-specific variants corroborated by the current council pages
// and the 2026 election records. These are not general nickname rules.
const VERIFIED_COUNCIL_NAMES: Record<string, string[][]> = {
  // The election result includes a middle initial and a multi-word surname;
  // the municipal directory uses his short name for the same council seat.
  // https://localelections.ca/election_results/140_2026_results.html
  // https://vanderhoof.ca/municipal-hall/mayor-council/
  // The 2022 election and existing YouCount review also link these exact
  // variants to the same two Vanderhoof council seats.
  // https://globalnews.ca/news/9127248/bc-municipal-election-2022-vanderhoof-results/
  "vanderhoof-district-council": [
    ["David Vandolah", "David Van Dolah", "David L Van Dolah", "David Leroy Van Dolah"],
    ["Kenneth Young", "Kenneth David Young", "Ken D Young", "Ken Young"],
  ],
  // The mayor's own city-hosted candidate profile uses Matt and Powder Matt.
  // https://www.kimberley.ca/Election2026/2026-candidate-profiles
  // https://localelections.ca/election_results/55_2026_results.html
  "kimberley-city-council": [["Matt Mosteller", "Powder Matt Mosteller", "Powder Matt W Mosteller", "Powder Matt Weldon Mosteller"]],
  // The same inaugural minutes list Councillor Ian Gould and identify the
  // council's new signing officer as Norman Ian Gould.
  // https://portclements.ca/wp-content/uploads/2026/11/24-November-16-2026-Regular-Council-Meeting-Agenda-Package.pdf
  "port-clements-village-council": [["Ian Gould", "Norman Gould", "Norman Ian Gould"]],
  // The 2026 candidate and the city's recreation guide use the same contact
  // number for David and Dave respectively:
  // https://localelections.ca/election_candidates/29_2026_candidates.html
  // https://www.cityofenderby.com/wp-content/uploads/2015/08/Fall-Winter-2015-2016-Rec-Guide-Final-High-Res.pdf
  "enderby-city-council": [["David Lancaster", "Dave Lancaster"]],
  // Fernie's published biography identifies the same person as Harshan "Harsh".
  // https://www.fernie.ca/EN/main/city/mayor-council/meet-your-council.html
  "fernie-city-council": [["Harshan Ramadass", "Harsh Ramadass"]],
  // The town's election declaration and inaugural announcement use both spellings:
  // https://gibsons.ca/official-2026-election-results/
  // https://gibsons.ca/town-of-gibsons-welcomes-new-council-at-inauguration-ceremony/
  "gibsons-town-council": [["Sara El Rayess", "Sarah El Rayess"]],
  // https://www.kitimat.ca/en/resources/2021-to-2024-Collective-Agreement--DOK-and-Unifor-2300.pdf
  "kitimat-district-council": [["Philip Germuth", "Phil Germuth"]],
  // https://northvanvotes.ca/promises-and-votes/dnv-council-anderson-daniel/
  "north-vancouver-district-council": [["Daniel Anderson", "Dan Anderson"]],
  // The official profile heading and image/contact use the two spellings.
  // https://poucecoupe.ca/government/administration/mayor-council-2/
  "pouce-coupe-village-council": [["Tracey Winland", "Tracey Windland"]],
  // The village's own minutes use both names for the same councillor.
  // https://www.silverton.ca/Documents/Documents/Agendas/Regular%20Open%20Council%20Meeting%20Agenda%202024-10-09.pdf
  "silverton-village-council": [["Don Broughton", "Donald Broughton"]],
  // https://localelections.ca/election_candidates/125_2026_candidates.html
  // https://sparwood.civicweb.net/document/183119/
  "sparwood-district-council": [
    ["Hadden Jay Kelloway", "Hadden J Kelloway", "Hadden J. Kelloway"],
    ["Joshua Frere", "Joshua Frère"],
    ["Steven Kallies", "Steve Kallies"],
  ],
  // https://ucluelet.ca/public-notice/2026-ucluelet-local-election-official-election-results/
  // https://ucluelet.ca/government/mayor-and-council/
  "ucluelet-district-council": [["Alisha Fox", "Alishia Fox", "Alishia Elizabeth Nichole Fox"]],
  // https://houston.ca/contact/ and the CivicInfo 2026 elected-candidate report
  "houston-district-council": [["Tom Stringfellow", "Thomas Edward Stringfellow"]],
  // https://globalnews.ca/news/9086114/bc-municipal-election-2022-stewart-results/
  "stewart-district-council": [["Keenan Kennedy", "John Keenan Kennedy"]],
  // https://www.bclaws.gov.bc.ca/civix/document/id/bcgaz1/bcgaz1/868082237
  // https://www.montrose.ca/people/
  "montrose-village-council": [
    ["Russ Cooper", "Russell Cooper"],
    ["William Thatcher", "William R Thatcher", "William Robert Thatcher", "Bill Thatcher"],
  ],
  // https://www.chilliwack.com/main/page.cfm?id=13
  // https://www.chilliwack.com/MAIN/page.cfm?id=3209
  "chilliwack-city-council": [
    ["Nicole Read", "Nicole Huitema-Read"],
    ["Sue Knott", "Sue Attrill-Knott"],
  ],
};

export function compatibleBcCouncilNames(a: Rep, b: Rep, council?: string): boolean {
  const full = normalize(a.name);
  if (full && full === normalize(b.name)) return true;
  const variants = council ? VERIFIED_COUNCIL_NAMES[council] : undefined;
  if (variants?.some((group) => group.map(normalize).includes(full) &&
    group.map(normalize).includes(normalize(b.name)))) return true;
  // The District labels the same mayor Pat in the photo and Patricia in the biography:
  // https://porthardy.ca/municipal-hall/our-council/current-council-members-bios/
  if (council === "port-hardy-district-council" &&
      /^pat(?:ricia)? corbett-labatt$/.test(full) &&
      /^pat(?:ricia)? corbett-labatt$/.test(normalize(b.name))) return true;
  // The ballot lists FAST HOLLETT, Carmen. The councillor uses Carmen Hollett.
  // https://www.abbotsford.ca/elections
  // https://www.abbotsford.ca/council/city-council/carmen-hollett
  if (council === "abbotsford-city-council" &&
      /^carmen (?:fast )?hollett$/.test(full) &&
      /^carmen (?:fast )?hollett$/.test(normalize(b.name))) return true;
  if (normalize(a.first_name) !== normalize(b.first_name) || normalize(a.last_name) !== normalize(b.last_name)) return false;
  const left = middleNames(a), right = middleNames(b);
  if (!left || !right) return false;
  if (!left.length || !right.length) return true;
  return left.length === right.length && left.every((token, i) => {
    const other = right[i];
    return token === other || (token[0] === other[0] && (token.length === 1 || other.length === 1));
  });
}

/** Shared name components can justify manual review, never an automatic identity match. */
export function needsBcNameReview(a: Rep, b: Rep): boolean {
  const tokens = (rep: Rep) => normalize(rep.name).normalize("NFKD")
    .replace(/\p{M}/gu, "").replace(/['’]/g, "").split(/[^\p{L}]+/u).filter((s) => s.length > 1);
  const left = tokens(a), right = tokens(b);
  if (!left.length || !right.length) return true;
  return left.some((part) => right.includes(part));
}

/** One council at a time. Never infer identity from an ambiguous spelling or middle initial. */
export function matchBcCouncilNames(
  latest: Rep[], current: Rep[],
  eligible: (winner: Rep, existing: Rep) => boolean = () => true,
  council?: string,
): Map<Rep, Rep> {
  const pairs = new Map<Rep, Rep>();
  const used = new Set<Rep>();
  function matchUnique(predicate: (rep: Rep, row: Rep) => boolean) {
    const possible = new Map<Rep, Rep[]>();
    const uses = new Map<Rep, number>();
    for (const rep of latest) {
      if (pairs.has(rep)) continue;
      const candidates = current.filter((row) => !used.has(row)
        && eligible(rep, row)
        && predicate(rep, row));
      possible.set(rep, candidates);
      for (const row of candidates) uses.set(row, (uses.get(row) ?? 0) + 1);
    }
    for (const [rep, candidates] of possible) {
      if (candidates.length !== 1 || uses.get(candidates[0]) !== 1) continue;
      pairs.set(rep, candidates[0]);
      used.add(candidates[0]);
    }
  }
  matchUnique((a, b) => !!normalize(a.name) && normalize(a.name) === normalize(b.name));
  matchUnique((a, b) => compatibleBcCouncilNames(a, b, council));
  return pairs;
}
