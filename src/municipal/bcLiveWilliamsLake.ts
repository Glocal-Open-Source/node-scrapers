import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

export const williamsLakeLiveUrl = "https://www.williamslake.ca/m/directory/department?did=7";

/** The city's maintained Mayor & Council contact directory, separate from its old 2022 council page. */
export function parseWilliamsLakeCouncil(html: string): Rep[] {
  const root = parse(html);
  const directories = root.querySelectorAll(".directory-category-container").filter(section =>
    section.querySelector("h2.directory-page-title")?.structuredText.trim() === "Mayor & Council");
  if (directories.length !== 1) throw new Error("Williams Lake council directory missing or ambiguous");
  const lists = directories[0].querySelectorAll("ul.category-staff");
  if (lists.length !== 1) throw new Error("Williams Lake council list missing or ambiguous");
  const result: Rep[] = [];
  for (const item of lists[0].querySelectorAll("li.list-group-item")) {
    const nameLinks = item.querySelectorAll('a[href^="/m/directory/employee?eid="]');
    const name = nameLinks[0]?.structuredText.trim() ?? "";
    // CivicPlus repeats the title for desktop and mobile; both must agree.
    const roles = item.querySelectorAll("div.d-sm-none.d-block").map(node => node.structuredText.trim());
    const desktopRoles = item.querySelectorAll("div.d-sm-block.d-none").map(node => node.structuredText.trim()).filter(Boolean);
    if (nameLinks.length !== 1 || !/\S+\s+\S+/.test(name) || /\bvacan(?:t|cy)\b/i.test(name) ||
        roles.length !== 1 || desktopRoles.length !== 1 || roles[0] !== desktopRoles[0] ||
        (roles[0] !== "Mayor" && roles[0] !== "Councillor")) throw new Error("Unverified Williams Lake council member");
    const emails = item.querySelectorAll('a[href^="mailto:"]');
    // A CMS editor can accidentally retain a former member's contact link on
    // a new person's card. Require the visible office and surname as well as
    // a corresponding mailbox; uncertain contact data must not lose the roster.
    const surname = name.split(/\s+/).at(-1)!.toLowerCase();
    const first = name.split(/\s+/)[0].toLowerCase();
    const candidate = emails.length === 1 ? emails[0] : undefined;
    const address = candidate?.getAttribute("href")?.slice("mailto:".length).trim() ?? "";
    const text = candidate?.structuredText.trim().replace(/\s+/g, " ").toLowerCase();
    const local = address.split("@")[0]?.toLowerCase() ?? "";
    const email = text === `email ${roles[0].toLowerCase()} ${surname}` &&
      /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(address) &&
      ([`${first[0]}${surname}`, `${first}${surname}`, `${first[0]}.${surname}`, `${first}.${surname}`].includes(local) ||
        (roles[0] === "Mayor" && local === "mayor")) ? address : "";
    result.push(normalizeRepHonorifics({ name, first_name: "", last_name: "", elected_office: roles[0],
      district_name: "Williams Lake", province: "British Columbia", gov_level: "municipal", party_name: "", email,
      offices: [], quick_links: [{ title: "Official Website", url: williamsLakeLiveUrl }] }));
  }
  if (result.length !== 7 || new Set(result.map(rep => rep.name.normalize("NFC").toLowerCase())).size !== 7 ||
      result.filter(rep => rep.elected_office === "Mayor").length !== 1 ||
      result.filter(rep => rep.elected_office === "Councillor").length !== 6) {
    throw new Error("Incomplete or ambiguous Williams Lake council directory");
  }
  return result;
}

export async function scrapeWilliamsLakeCouncil(): Promise<Rep[]> {
  const { data } = await http.get<string>(williamsLakeLiveUrl);
  return parseWilliamsLakeCouncil(data);
}
