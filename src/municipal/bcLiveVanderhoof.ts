import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

export const vanderhoofLiveUrl = "https://vanderhoof.ca/municipal-hall/mayor-council/";

/** Read the individual current council profiles, not the stale contact list above them. */
export function parseVanderhoofCouncil(html: string): Rep[] {
  const main = parse(html).querySelector("#main-content");
  const councilHeadings = main?.querySelectorAll("h2").filter(h => h.structuredText.trim() === "Mayor & Council") ?? [];
  const contactHeadings = main?.querySelectorAll("h2").filter(h => h.structuredText.trim() === "Council Contacts") ?? [];
  if (!main || councilHeadings.length !== 1 || contactHeadings.length !== 1 || contactHeadings[0].parentNode !== main) {
    throw new Error("Vanderhoof council section missing or ambiguous");
  }
  const result: Rep[] = [];
  // A new heading terminates this section: historical profiles must never fill
  // a missing current seat, even if their cards use the same markup.
  for (let node = contactHeadings[0].nextElementSibling; node; node = node.nextElementSibling) {
    if (!node.classList.contains("staff-header")) {
      if (/^H[1-6]$/.test(node.tagName) || node.querySelector("h1, h2, h3, h4, h5, h6")) break;
      continue;
    }
    const heading = node.querySelector("h3");
    const roles = heading?.querySelectorAll("span.sub-head") ?? [];
    const role = roles[0]?.structuredText.trim() ?? "";
    const label = heading?.structuredText.trim() ?? "";
    if (roles.length !== 1 || (role !== "Mayor" && role !== "Councillor") || !label.endsWith(role)) {
      throw new Error("Unverified Vanderhoof council profile");
    }
    const name = label.slice(0, -role.length).trim();
    if (!/\S+\s+\S+/.test(name) || /\bvacan(?:t|cy)\b/i.test(name)) throw new Error("Unverified Vanderhoof council member");
    result.push(normalizeRepHonorifics({ name, first_name: "", last_name: "", elected_office: role,
      district_name: "Vanderhoof", province: "British Columbia", gov_level: "municipal", party_name: "",
      email: "", offices: [], quick_links: [{ title: "Official Website", url: vanderhoofLiveUrl }] }));
  }
  if (result.length !== 7 || new Set(result.map(rep => rep.name.normalize("NFC").toLowerCase())).size !== 7 ||
      result.filter(rep => rep.elected_office === "Mayor").length !== 1 ||
      result.filter(rep => rep.elected_office === "Councillor").length !== 6) {
    throw new Error("Incomplete or ambiguous Vanderhoof council directory");
  }
  return result;
}

export async function scrapeVanderhoofCouncil(): Promise<Rep[]> {
  const { data } = await http.get<string>(vanderhoofLiveUrl);
  return parseVanderhoofCouncil(data);
}
