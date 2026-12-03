import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

/** Municipality-managed regular council membership, distinct from a single meeting roll. */
export const bcLiveMeetingSources: Record<string, { district: string; url: string; heading: string; councillors: number }> = {
  "squamish-district-council": { district: "Squamish", url: "https://squamish.civicweb.net/portal/members.aspx?id=3", heading: "Regular Council", councillors: 6 },
  "sparwood-district-council": { district: "Sparwood", url: "https://sparwood.civicweb.net/portal/members.aspx?id=3", heading: "Regular Council Meeting", councillors: 6 },
  "sicamous-district-council": { district: "Sicamous", url: "https://sicamous.civicweb.net/portal/members.aspx?id=8", heading: "Regular Council Meeting", councillors: 6 },
  "silverton-village-council": { district: "Silverton", url: "https://silverton.civicweb.net/portal/members.aspx?id=25", heading: "Open Council Meeting", councillors: 4 },
};

export function parseBcLiveMeetingSource(slug: string, html: string): Rep[] {
  const source = bcLiveMeetingSources[slug];
  if (!source) throw new Error(`Unknown BC meeting directory: ${slug}`);
  const root = parse(html);
  const headings = root.querySelectorAll("h1").filter(h => h.structuredText.trim() === source.heading);
  if (headings.length !== 1) throw new Error(`Current council membership section missing for ${source.district}`);
  const reps = root.querySelectorAll(".list-content .item-template").map(card => {
    const name = card.querySelector("h2.member-name")?.structuredText.trim() ?? "";
    const repeated = card.querySelector('span[id$="_UserName"]')?.structuredText.trim();
    const role = card.querySelector('span[id$="_Title"]')?.structuredText.trim();
    if (!name || name !== repeated || (role !== "Mayor" && role !== "Councillor")) {
      throw new Error(`Unverified member in ${source.district} council directory`);
    }
    return normalizeRepHonorifics({ name, first_name: "", last_name: "", elected_office: role,
      district_name: source.district, province: "British Columbia", gov_level: "municipal", party_name: "", email: "", offices: [],
      quick_links: [{ title: "Official Website", url: source.url }] });
  });
  if (reps.length !== source.councillors + 1 || new Set(reps.map(rep => rep.name.normalize("NFC").toLowerCase())).size !== reps.length ||
      reps.filter(rep => rep.elected_office === "Mayor").length !== 1 ||
      reps.filter(rep => rep.elected_office === "Councillor").length !== source.councillors ||
      reps.some(rep => /\bvacan(?:t|cy)\b/i.test(rep.name))) {
    throw new Error(`Incomplete or ambiguous ${source.district} council directory`);
  }
  return reps;
}

export async function scrapeBcLiveMeetingSource(slug: string): Promise<Rep[]> {
  const source = bcLiveMeetingSources[slug];
  if (!source) throw new Error(`Unknown BC meeting directory: ${slug}`);
  const { data } = await http.get<string>(source.url);
  return parseBcLiveMeetingSource(slug, data);
}
