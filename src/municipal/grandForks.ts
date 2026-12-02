import type { Rep } from "../interfaces";
import { scrapeBcElectionCouncil } from "./bcElection";

export const grandForksCouncilUrl = "https://localelections.ca/election_results/40_2026_results.html";

// The city's declaration gives the ballot names, with the surname first:
// https://www.grandforks.ca/wp-content/uploads/DeclarationOfCandidates.png
// Its inaugural council photo confirms every office and each member's preferred name:
// https://www.grandforks.ca/wp-content/uploads/261109-Council-Highlights.png
const inauguralCouncil = [
  { office: "Mayor", first: "Everett", last: "Baker" },
  { office: "Councillor", first: "Shaun", last: "Aquiline" },
  { office: "Councillor", first: "Niki", ballotFirst: "Nicole", last: "Best" },
  { office: "Councillor", first: "Zak", last: "Eburne-Stoodley" },
  { office: "Councillor", first: "Neil", last: "Krog" },
  { office: "Councillor", first: "David", last: "Mark" },
  { office: "Councillor", first: "Rod", last: "Zielinski" },
];

export function normalizeGrandForksWinners(winners: Rep[]): Rep[] {
  const urls = new Set(winners.map(rep => rep.quick_links?.find(link => link.title === "Election Results")?.url));
  if (urls.size !== 1) throw new Error("Inconsistent Grand Forks election sources");
  const [url] = urls;
  const year = url?.match(/^https:\/\/localelections\.ca\/election_results\/40_(\d{4})_results\.html$/)?.[1];
  if (!year || +year < 2026) throw new Error("Unrecognized Grand Forks election source");
  if (url !== grandForksCouncilUrl) {
    // The caller already verified every seat against this contest's certified winners.
    // A new term can use the regular report once the source supplies names in normal order.
    const suspect = winners.some(rep => {
      const first = rep.first_name, last = rep.last_name;
      const reversedCase = first === first.toUpperCase() && first !== first.toLowerCase() && /\p{Ll}/u.test(last);
      return reversedCase || inauguralCouncil.some(member =>
        member.last.toLowerCase() === first.toLowerCase() &&
        [member.first, member.ballotFirst].some(given => given?.toLowerCase() === last.toLowerCase()));
    });
    if (suspect) throw new Error("Grand Forks may still report inverted names; verify the new term");
    return winners;
  }
  if (winners.length !== inauguralCouncil.length) throw new Error("Incomplete Grand Forks election results");
  return inauguralCouncil.map(({ office, first, ballotFirst, last }) => {
    const givenNames = [first.toLowerCase(), (ballotFirst ?? first).toLowerCase()];
    const surname = last.toLowerCase();
    const matches = winners.filter(rep => {
      const a = rep.first_name.toLowerCase(), b = rep.last_name.toLowerCase();
      return rep.elected_office === office && ((a === surname && givenNames.includes(b)) || (b === surname && givenNames.includes(a)));
    });
    if (matches.length !== 1) throw new Error(`Unconfirmed Grand Forks winner: ${office} ${first} ${last}`);
    return { ...matches[0], name: `${first} ${last}`, first_name: first, last_name: last };
  });
}

export async function scrapeGrandForks(): Promise<Rep[]> {
  return normalizeGrandForksWinners(await scrapeBcElectionCouncil("Grand Forks (City)"));
}
