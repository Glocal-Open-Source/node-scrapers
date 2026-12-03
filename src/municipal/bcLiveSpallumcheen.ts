import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

/** The Township's public Committee of the Whole member directory. */
export const spallumcheenCouncilUrl = "https://spallumcheen.civicweb.net/portal/members.aspx?id=12";

export function parseSpallumcheenCouncil(html: string): Rep[] {
  const page = parse(html);
  if (page.querySelectorAll("h1").filter(h => h.structuredText.trim() === "Committee of the Whole").length !== 1) {
    throw new Error("Spallumcheen council directory heading missing or ambiguous");
  }
  const reps: Rep[] = [];
  for (const card of page.querySelectorAll(".list-content .item-template")) {
    const role = card.querySelector('span[id$="_Title"]')?.structuredText.trim();
    // The directory also lists administrative staff in separate cards.
    if (role !== "Mayor" && role !== "Councillor") continue;
    const name = card.querySelector("h2.member-name")?.structuredText.trim() ?? "";
    const repeated = card.querySelector('span[id$="_UserName"]')?.structuredText.trim();
    if (!name || repeated !== name || /\bvacan(?:t|cy)\b/i.test(name)) {
      throw new Error("Unverified Spallumcheen council member");
    }
    reps.push(normalizeRepHonorifics({
      name, first_name: "", last_name: "", elected_office: role,
      district_name: "Spallumcheen", province: "British Columbia", gov_level: "municipal",
      party_name: "", email: "", offices: [], quick_links: [{ title: "Official Website", url: spallumcheenCouncilUrl }],
    }));
  }
  const unique = new Set(reps.map(rep => rep.name.normalize("NFC").toLowerCase()));
  if (reps.length !== 7 || unique.size !== 7 || reps.filter(rep => rep.elected_office === "Mayor").length !== 1 ||
      reps.filter(rep => rep.elected_office === "Councillor").length !== 6) {
    throw new Error("Incomplete or ambiguous Spallumcheen council directory");
  }
  return reps;
}

export async function scrapeSpallumcheenCouncil(): Promise<Rep[]> {
  const { data } = await http.get<string>(spallumcheenCouncilUrl);
  return parseSpallumcheenCouncil(data);
}
