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

export function compatibleBcCouncilNames(a: Rep, b: Rep, council?: string): boolean {
  const full = normalize(a.name);
  if (full && full === normalize(b.name)) return true;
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
