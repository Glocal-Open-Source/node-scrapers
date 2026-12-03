import { createHash } from "node:crypto";
import type { Rep } from "../interfaces";
import { hasFullDirectoryRoster, lakeCountry, sunPeaks } from "./bcCouncilDirectories";
import { compatibleBcCouncilNames } from "./bcNames";
import review from "./reviews/2026-12-02.json";

type ReviewedSeat = { id: number; name: string; office: string; decision: string; matchedName?: string };
type CouncilReview = { rosterDigest: string; seats: ReviewedSeat[] };
const councils: Record<string, CouncilReview> = review.councils;
export const reviewDigest = createHash("sha256").update(JSON.stringify(councils)).digest("hex");
const pacificDate = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Vancouver", year: "numeric", month: "2-digit", day: "2-digit",
});
const refreshedDirectories = new Map([
  ["sun-peaks-mountain-resort-municipality-council", sunPeaks],
  ["lake-country-district-council", lakeCountry],
]);

export function rosterDigest(roster: Rep[]): string {
  const seats = roster.map(rep => JSON.stringify([rep.elected_office, rep.name])).sort();
  return createHash("sha256").update(JSON.stringify(seats)).digest("hex");
}

function sameOldSeat(row: Rep, seat: ReviewedSeat): boolean {
  return row.id === seat.id && row.name === seat.name && row.elected_office === seat.office;
}

/** A verified alias may fill an unclaimed seat. Never take an ID or a winner from an existing match. */
export function addReviewedMatches(slug: string, latest: Rep[], current: Rep[], matches: Map<Rep, Rep>): void {
  const council = councils[slug];
  if (!council) return;
  const claimed = new Set(matches.values());
  for (const seat of council.seats) {
    if (seat.decision !== "retain") continue;
    const winners = latest.filter(rep => rep.name === seat.matchedName);
    const old = current.find(row => sameOldSeat(row, seat));
    if (winners.length !== 1 || !old || matches.has(winners[0]) || claimed.has(old)) continue;
    const winner = winners[0];
    const competing = current.some(other => other !== old && !claimed.has(other) &&
      (compatibleBcCouncilNames(other, old, slug) || compatibleBcCouncilNames(other, winner, slug)));
    if (competing) continue;
    matches.set(winner, old);
    claimed.add(old);
  }
}

/** Election-only scrapes cannot renew a review. A fresh complete municipal directory can. */
export function reviewedDepartures(
  slug: string, roster: Rep[], finishedAt: string | null | undefined, source?: string | null,
): (row: Rep) => boolean {
  const council = councils[slug];
  const time = Date.parse(finishedAt ?? "");
  if (!council || !Number.isFinite(time)) return () => false;
  const runDate = pacificDate.format(time);
  // A stored run can outlive the evidence used to produce it. Rechecking the
  // run timestamp alone would let an old signed cache serve stale departures.
  if (runDate < review.reviewedOn || runDate !== pacificDate.format(new Date()) ||
      rosterDigest(roster) !== council.rosterDigest) return () => false;
  if (runDate > review.reviewedOn) {
    const directory = refreshedDirectories.get(slug);
    if (!directory || directory.url !== source || !hasFullDirectoryRoster(directory, roster)) return () => false;
  }
  const departures = council.seats.filter(seat => seat.decision === "departed");
  return row => departures.some(seat => sameOldSeat(row, seat));
}
