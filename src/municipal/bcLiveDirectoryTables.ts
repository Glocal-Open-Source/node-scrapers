import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

export const bcLiveTableDirectories: Record<string, { district: string; url: string; councillorSeats: number }> = {
  "lions-bay-village-council": { district: "Lions Bay", url: "https://www.lionsbay.ca/governance/council", councillorSeats: 4 },
};

export function parseBcLiveTableDirectory(slug: string, html: string): Rep[] {
  const directory = bcLiveTableDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const root = parse(html);
  const entries: { name: string; office: string }[] = [];
  {
    const tables = root.querySelectorAll(".field--name-body table").filter(table => /\bcouncil\b/i.test(table.querySelector("caption")?.structuredText ?? ""));
    if (tables.length !== 1) throw new Error(`Incomplete or ambiguous council directory for ${directory.district}`);
    const table = tables[0];
    const roles = table.querySelectorAll("thead th").map(th => th.structuredText.trim());
    const rows = table.querySelectorAll("tbody tr").filter(row => row.querySelectorAll("td a").length > 0);
    if (rows.length !== 1) throw new Error(`Incomplete or ambiguous council directory for ${directory.district}`);
    const cells = rows[0].querySelectorAll("td");
    if (roles.length !== cells.length) throw new Error(`Incomplete or ambiguous council directory for ${directory.district}`);
    roles.forEach((office, i) => entries.push({ office, name: cells[i].querySelector("a")?.structuredText.trim() ?? "" }));
  }
  const reps = entries.filter(({name,office}) => name && !/^(?:vacant|vacancy)$/i.test(name) && /^(mayor|councillor)$/i.test(office)).map(({name, office}) => normalizeRepHonorifics({
    name, first_name: "", last_name: "", elected_office: /^mayor$/i.test(office) ? "Mayor" : "Councillor",
    district_name: directory.district, province: "British Columbia", gov_level: "municipal", party_name: "", email: "", offices: [],
    quick_links: [{ title: "Official Website", url: directory.url }],
  }));
  if (reps.length !== directory.councillorSeats + 1 || new Set(reps.map(x => x.name.normalize("NFC").toLowerCase())).size !== reps.length ||
      reps.filter(x => x.elected_office === "Mayor").length !== 1 || reps.filter(x => x.elected_office === "Councillor").length !== directory.councillorSeats) {
    throw new Error(`Incomplete or ambiguous council directory for ${directory.district}`);
  }
  return reps;
}

export async function scrapeBcLiveTableDirectory(slug: string): Promise<Rep[]> {
  const directory = bcLiveTableDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const { data } = await http.get<string>(directory.url);
  return parseBcLiveTableDirectory(slug, data);
}
