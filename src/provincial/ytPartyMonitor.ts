import { parse } from "node-html-parser";
import { http } from "../http";
import { stripHonorific } from "../util/repName";

/** A caucus page is only a lead for human review, not an official MLA roster. */
export type YtParty = "Yukon Party" | "New Democratic Party" | "Yukon Liberal Party";
export type YtPartyMember = { name: string; district: string };
export type YtPartyResult =
  | { party: YtParty; url: string; status: "success"; names: string[]; members?: YtPartyMember[] }
  | { party: YtParty; url: string; status: "error"; error: string };

export const YT_PARTY_SOURCES: ReadonlyArray<{ party: YtParty; url: string }> = [
  { party: "Yukon Party", url: "https://www.yukonpartycaucus.ca/members" },
  { party: "New Democratic Party", url: "https://yukonndp.ca/mlas" },
  { party: "Yukon Liberal Party", url: "https://www.ylp.ca/our_caucus" },
];

const tidy = (s: string) => stripHonorific(s).replace(/\s+/g, " ").trim();
const tidyDistrict = (s: string) => s.replace(/\s+/g, " ").trim();

/** Parse visible names and districts, never personal or contact links. */
export function parseYtPartyMembers(party: YtParty, html: string): YtPartyMember[] {
  const doc = parse(html);
  let members: YtPartyMember[];
  if (party === "Yukon Party") {
    const headings = doc.querySelectorAll("td p").filter(p => /\bMLA\s+for\b/i.test(p.text));
    members = headings.map(p => {
      const match = p.text.replace(/\s+/g, " ").trim().match(/^(.+?)\s*MLA\s+for\s+(.+)$/i);
      if (!match) throw new Error("Unrecognized Yukon Party MLA card");
      return { name: tidy(match[1]), district: tidyDistrict(match[2]) };
    });
  } else if (party === "New Democratic Party") {
    const cards = doc.querySelectorAll("a.person");
    members = cards.map(card => {
      const title = card.querySelector(".card-title");
      const where = card.querySelector(".where")?.text ?? "";
      const match = where.match(/\bMLA\s*,\s*(.+)$/i);
      if (!title || !match) throw new Error("Unrecognized Yukon NDP MLA card");
      return { name: tidy(title.text), district: tidyDistrict(match[1]) };
    });
  } else {
    const cards = doc.querySelectorAll("h4").filter(h => /\bYukon\s+Liberal\s+Party\s+MLA\b/i.test(h.text));
    members = cards.map(card => {
      const h = card.parentNode?.querySelector("h3");
      const match = card.text.replace(/\s+/g, " ").trim().match(/^Yukon\s+Liberal\s+Party\s+MLA\s+for\s+(.+)$/i);
      if (!h || !match) throw new Error("Unrecognized Yukon Liberal MLA card");
      return { name: tidy(h.text), district: tidyDistrict(match[1]) };
    });
  }
  if (!members.length || members.length > 21 || members.some(({ name, district }) =>
    !name || name.split(/\s+/).length < 2 || name.length > 100 || !district || district.length > 150)) {
    throw new Error(`No valid ${party} MLA roster found`);
  }
  const keys = members.map(({ name }) => name.normalize("NFC").toLocaleLowerCase("en-CA"));
  if (new Set(keys).size !== keys.length) throw new Error(`Duplicate ${party} MLA name`);
  return members;
}

export function parseYtPartyRoster(party: YtParty, html: string): string[] {
  return parseYtPartyMembers(party, html).map(({ name }) => name);
}

/** Each source is independent: unavailable pages never become empty rosters. */
export async function fetchYtPartyRosters(): Promise<YtPartyResult[]> {
  return Promise.all(YT_PARTY_SOURCES.map(async ({ party, url }): Promise<YtPartyResult> => {
    try {
      const { data } = await http.get<string>(url, { timeout: 20_000, responseType: "text" });
      if (typeof data !== "string") throw new Error("Response was not HTML text");
      const members = parseYtPartyMembers(party, data);
      return { party, url, status: "success", names: members.map(m => m.name), members };
    } catch (err) {
      return { party, url, status: "error", error: err instanceof Error ? err.message : String(err) };
    }
  }));
}
