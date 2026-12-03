import type { Rep } from "../interfaces";
import roster from "./ytSnapshot.json";

/** Date the list was manually checked; this is not the date of a live scrape. */
export const YT_STATIC_SOURCE = {
  type: "static" as const,
  reviewedAt: "2026-12-03",
  urls: [
    "https://yukonassembly.ca/mlas",
    "https://yukonassembly.ca/members/export-mla-list",
  ],
};

/** Temporary, manually maintained Assembly roster; contacts may be incomplete. */
export async function loadYtStaticRoster(): Promise<Rep[]> {
  return structuredClone(roster) as Rep[];
}
