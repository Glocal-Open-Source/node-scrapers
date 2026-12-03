/** Conservative municipal term check using the BC local calendar. */
export function isCurrentBcCouncilTerm(startYear: number, endYear: number, now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver", year: "numeric", month: "numeric",
  }).formatToParts(now);
  const year = Number(parts.find(part => part.type === "year")?.value);
  const month = Number(parts.find(part => part.type === "month")?.value);
  return endYear === startYear + 4 &&
    (year > startYear || (year === startYear && month >= 11)) &&
    (year < endYear || (year === endYear && month < 11));
}
