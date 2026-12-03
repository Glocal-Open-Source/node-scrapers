import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

/** Current municipality-maintained officeholder directories. */
export const bcLiveRemainingADirectories: Record<string, { district: string; url: string; councillors: number }> = {
  "gold-river-village-council": { district: "Gold River", url: "https://goldriver.ca/village-hall/council/", councillors: 4 },
  "keremeos-village-council": { district: "Keremeos", url: "https://keremeos.civicweb.net/portal/members.aspx?id=8", councillors: 4 },
};

export function parseBcLiveRemainingADirectory(slug: string, html: string): Rep[] {
  const directory = bcLiveRemainingADirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const root = parse(html);
  if (slug === "keremeos-village-council") {
    const headings = root.querySelectorAll("h1").filter(node => node.structuredText.trim() === "Regular Meeting");
    if (headings.length !== 1) throw new Error("Keremeos current council section missing or ambiguous");
    const entries: Rep[] = [];
    for (const card of root.querySelectorAll(".list-content .item-template")) {
      const role = card.querySelector('span[id$="_Title"]')?.structuredText.trim();
      // The regular meeting directory also lists administrative staff.
      if (role !== "Mayor" && role !== "Councillor") continue;
      const name = card.querySelector("h2.member-name")?.structuredText.trim() ?? "";
      const repeated = card.querySelector('span[id$="_UserName"]')?.structuredText.trim();
      if (!name || name !== repeated || /\bvacan(?:t|cy)\b/i.test(name)) throw new Error("Unverified Keremeos council member");
      entries.push(normalizeRepHonorifics({ name, first_name: "", last_name: "", elected_office: role,
        district_name: directory.district, province: "British Columbia", gov_level: "municipal", party_name: "",
        email: "", offices: [], quick_links: [{ title: "Official Website", url: directory.url }] }));
    }
    if (entries.length !== directory.councillors + 1 || new Set(entries.map(member => member.name.normalize("NFC").toLowerCase())).size !== entries.length ||
        entries.filter(member => member.elected_office === "Mayor").length !== 1 ||
        entries.filter(member => member.elected_office === "Councillor").length !== directory.councillors) {
      throw new Error("Incomplete or ambiguous Keremeos council directory");
    }
    return entries;
  }
  const headings = root.querySelectorAll(".accordions-head").filter(node =>
    node.getAttribute("main-text") === "Council Contact Information");
  if (headings.length !== 1 || !headings[0].nextElementSibling?.classList.contains("accordion-content")) {
    throw new Error("Gold River current contact directory missing or ambiguous");
  }
  const members: Rep[] = [];
  for (const p of headings[0].nextElementSibling!.querySelectorAll(":scope > p")) {
    // The page embeds scripts for protected emails. Only read the role and
    // name before the separator; never attribute an obfuscated mail link.
    const label = p.structuredText.replace(/\s+/g, " ").trim();
    const match = /^(Mayor|Councillor)\s+(.+?)\s+[-–—]\s*/i.exec(label);
    if (!match) continue;
    const name = match[2].trim();
    if (!name || /\bvacan(?:t|cy)\b/i.test(name)) throw new Error("Gold River council member is invalid");
    members.push(normalizeRepHonorifics({
      name, first_name: "", last_name: "", elected_office: /^mayor$/i.test(match[1]) ? "Mayor" : "Councillor",
      district_name: directory.district, province: "British Columbia", gov_level: "municipal",
      party_name: "", email: "", offices: [], quick_links: [{ title: "Official Website", url: directory.url }],
    }));
  }
  const names = new Set(members.map(member => member.name.normalize("NFC").toLowerCase()));
  if (members.length !== directory.councillors + 1 || names.size !== members.length ||
      members.filter(member => member.elected_office === "Mayor").length !== 1 ||
      members.filter(member => member.elected_office === "Councillor").length !== directory.councillors) {
    throw new Error("Incomplete or ambiguous Gold River council directory");
  }
  return members;
}

export async function scrapeBcLiveRemainingADirectory(slug: string): Promise<Rep[]> {
  const directory = bcLiveRemainingADirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const { data } = await http.get<string>(directory.url);
  return parseBcLiveRemainingADirectory(slug, data);
}
