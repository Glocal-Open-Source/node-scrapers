import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";

/** These pages are observations for review, not proof of the current council. */
type ReviewCouncil = { url: string; scrape: () => Promise<Rep[]> };
type ReviewOffice = "Mayor" | "Councillor";

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function rep(name: string, office: ReviewOffice, municipality: string): Rep {
  const parts = name.split(/\s+/);
  return {
    name,
    first_name: parts[0] ?? "",
    last_name: parts.at(-1) ?? "",
    district_name: municipality,
    province: "British Columbia",
    party_name: "",
    email: "",
    elected_office: office,
    gov_level: "municipal",
  };
}

function validate(reps: Rep[], seats: number, source: string): Rep[] {
  const identities = new Set(reps.map(r => r.name.normalize("NFC").toLowerCase()));
  if (reps.length !== seats || identities.size !== seats ||
      reps.filter(r => r.elected_office === "Mayor").length !== 1 ||
      reps.filter(r => r.elected_office === "Councillor").length !== seats - 1 ||
      reps.some(r => r.name.split(/\s+/).length < 2)) {
    throw new Error(`${source} page has an incomplete or ambiguous council listing`);
  }
  return reps;
}

export function parsePortEdwardReviewPage(html: string): Rep[] {
  if (!/<\/html\s*>/i.test(html)) throw new Error("Port Edward page is incomplete");
  const rows: Rep[] = [];
  for (const block of parse(html).querySelectorAll("div.mb-auto")) {
    const name = block.querySelector("h5.card-title");
    const title = block.querySelector("h6.card-text");
    if (!name && !title) continue;
    const office = clean(title?.text ?? "");
    if (!name || (office !== "Mayor" && office !== "Councillor")) {
      throw new Error("Unrecognized Port Edward council card");
    }
    rows.push(rep(clean(name.text), office, "Port Edward"));
  }
  return validate(rows, 5, "Port Edward");
}

export function parseLoganLakeReviewPage(html: string): Rep[] {
  if (!/<\/html\s*>/i.test(html)) throw new Error("Logan Lake page is incomplete");
  const rows: Rep[] = [];
  for (const heading of parse(html).querySelectorAll(".sub-page-content-wrapper h3.wp-block-heading")) {
    const text = clean(heading.text);
    const match = /^(Mayor|Councillor)\s+(.+)$/i.exec(text);
    if (!match) continue;
    const office: ReviewOffice = match[1].toLowerCase() === "mayor" ? "Mayor" : "Councillor";
    rows.push(rep(clean(match[2]), office, "Logan Lake"));
  }
  return validate(rows, 7, "Logan Lake");
}

async function fetchPage(url: string): Promise<string> {
  const response = await http.get<string>(url, { responseType: "text", timeout: 20_000 });
  if (response.status < 200 || response.status >= 300 || typeof response.data !== "string") {
    throw new Error(`Council review request failed for ${url}: HTTP ${response.status}`);
  }
  return response.data;
}

const portEdwardUrl = "https://www.portedward.ca/municipal-hall/mayor-and-council";
const loganLakeUrl = "https://loganlake.ca/your-municipality/mayor-council/";

/** Use only to compare the website's listed names, never to update YouCount. */
export const bcSourceReviewExamples: Record<string, ReviewCouncil> = {
  "port-edward-district-council": {
    url: portEdwardUrl,
    scrape: async () => parsePortEdwardReviewPage(await fetchPage(portEdwardUrl)),
  },
  "logan-lake-district-council": {
    url: loganLakeUrl,
    scrape: async () => parseLoganLakeReviewPage(await fetchPage(loganLakeUrl)),
  },
};
