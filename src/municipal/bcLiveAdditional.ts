import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";
import { isCurrentBcCouncilTerm } from "./bcTerm";

interface Directory {
  slug: string;
  district: string;
  url: string;
  selector: string;
  councillors: number;
  order?: "role-last";
  stripEmailLabel?: boolean;
  termHeading?: string;
}

// These selectors are scoped to the current council section on each municipal site.
// The seat counts guard against partial or historical pages. Vacancies need review.
export const additionalBcDirectories: Directory[] = [
  {
    slug: "100-mile-house-district-council", district: "100 Mile House",
    url: "https://100milehouse.com/city-hall/mayor-council",
    selector: ".field--name-field-content p > strong", councillors: 4,
  },
  {
    slug: "belcarra-village-council", district: "Belcarra",
    url: "https://belcarra.ca/municipal-hall/mayor-council/",
    selector: ".staff-item > h3", councillors: 4, order: "role-last",
  },
  {
    slug: "canal-flats-village-council", district: "Canal Flats",
    url: "https://www.canalflats.ca/village-services/council/",
    selector: ".wpb_wrapper p > strong, .wpb_wrapper p > b", councillors: 4,
    stripEmailLabel: true, termHeading: "Mayor and Council 2026-2030",
  },
  {
    slug: "tahsis-village-council", district: "Tahsis",
    url: "https://villageoftahsis.com/government/our-organization/council/",
    selector: ".member .detail > h4", councillors: 4, order: "role-last",
  },
  {
    slug: "taylor-district-council", district: "Taylor",
    url: "https://districtoftaylor.com/mayor-council/",
    selector: ".et_pb_accordion_0 .et_pb_toggle_title", councillors: 4,
  },
  {
    slug: "tofino-district-council", district: "Tofino",
    url: "https://tofino.ca/your-government/council/mayor-council/",
    selector: ".fl-rich-text > h3", councillors: 6,
  },
  {
    slug: "tumbler-ridge-district-council", district: "Tumbler Ridge",
    url: "https://districtoftumblerridge.ca/p/district-council",
    selector: "p > strong, td > strong", councillors: 6,
  },
  {
    slug: "ucluelet-district-council", district: "Ucluelet",
    url: "https://ucluelet.ca/government/mayor-and-council/",
    selector: ".accordion-item > .accordion-header", councillors: 4,
    termHeading: "Mayor and Council (2026-2030)",
  },
];

export async function scrapeAdditionalBcDirectory(directory: Directory): Promise<Rep[]> {
  const { data } = await http.get<string>(directory.url);
  const root = parse(data);
  const text = (value: string) => value.replace(/\s+/g, " ").trim();
  const termPattern = /(\d{4})\s*[-–]\s*(\d{4})/;
  if (directory.termHeading && !root.querySelectorAll("h1,h2,h3,h4,h5,h6").some(node => {
    const heading = text(node.text);
    const term = termPattern.exec(heading);
    return term && heading.replace(termPattern, "TERM") === directory.termHeading!.replace(termPattern, "TERM") &&
      isCurrentBcCouncilTerm(Number(term[1]), Number(term[2]));
  })) {
    throw new Error(`Current council term is missing for ${directory.district}`);
  }

  const members: Rep[] = [];
  for (const heading of root.querySelectorAll(directory.selector)) {
    const label = text(heading.text).replace(directory.stripEmailLabel ? /\s+email$/i : /$^/, "");
    const match = directory.order === "role-last"
      ? /^(.*?)\s+(Mayor|Councillor)$/i.exec(label)
      : /^(Mayor|Councillor)\s+(.+)$/i.exec(label);
    if (!match) continue;
    const name = directory.order === "role-last" ? match[1] : match[2];
    const role = directory.order === "role-last" ? match[2] : match[1];
    if (!name || !/\s/.test(name)) throw new Error(`Invalid council member in ${directory.district}`);
    members.push(normalizeRepHonorifics({
      name, first_name: "", last_name: "", elected_office: /^mayor$/i.test(role) ? "Mayor" : "Councillor",
      district_name: directory.district, province: "British Columbia", gov_level: "municipal",
      email: "", party_name: "", offices: [], quick_links: [{ title: "Official Website", url: directory.url }],
    }));
  }
  const names = new Set(members.map(rep => rep.name.toLowerCase()));
  if (members.length !== directory.councillors + 1 || names.size !== members.length ||
      members.filter(rep => rep.elected_office === "Mayor").length !== 1 ||
      members.filter(rep => rep.elected_office === "Councillor").length !== directory.councillors) {
    throw new Error(`Incomplete or ambiguous current council directory for ${directory.district}`);
  }
  return members;
}
