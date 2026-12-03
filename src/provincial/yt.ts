import { parse } from "node-html-parser";
import { execFile } from "child_process";
import { promisify } from "util";

import type { Rep } from "../interfaces";
import { stripHonorific } from "../util/repName";

const execFileAsync = promisify(execFile);
const ORIGIN = "https://yukonassembly.ca";
const LIST_URL = `${ORIGIN}/mlas`;
const CSV_URL = `${ORIGIN}/export-mla-list`;
// The current legislature has 21 districts. Fail closed on a partial roster or a
// vacancy; a partial scrape must never be used to infer departures.
const EXPECTED_MEMBERS = 21;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/** Curl is retained because the site may treat Node's TLS client differently. */
async function ytGet(url: string): Promise<string> {
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync("curl", [
      "--silent", "--show-error", "--location", "--max-time", "30",
      "--user-agent", UA, "--write-out", "\n%{http_code}", url,
    ], { maxBuffer: 4 * 1024 * 1024 }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Yukon request failed for ${url}: ${message}`);
  }
  const separator = stdout.lastIndexOf("\n");
  const status = separator < 0 ? "" : stdout.slice(separator + 1).trim();
  if (!/^2\d\d$/.test(status)) {
    throw new Error(`Yukon request failed for ${url}: HTTP ${status || "unknown"}`);
  }
  return stdout.slice(0, separator);
}

/** Parse CSV including escaped quotes and embedded newlines; reject bad quoting. */
function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  let closedQuote = false;
  const data = input.replace(/^\uFEFF/, "");
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    if (quoted) {
      if (c === '"' && data[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') { quoted = false; closedQuote = true; }
      else value += c;
    } else if (c === '"') {
      if (value || closedQuote) throw new Error("Yukon CSV has invalid quoting");
      quoted = true;
    } else if (c === ",") {
      row.push(value); value = ""; closedQuote = false;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && data[i + 1] === "\n") i++;
      row.push(value); rows.push(row); row = []; value = ""; closedQuote = false;
    } else {
      if (closedQuote) throw new Error("Yukon CSV has invalid quoting");
      value += c;
    }
  }
  if (quoted) throw new Error("Yukon CSV has an unterminated quoted field");
  if (row.length || value || closedQuote) { row.push(value); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
}

const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const key = (value: string) => clean(stripHonorific(value)).toLocaleLowerCase("en-CA");
const fieldKey = (value: string) => clean(value).toLocaleLowerCase("en-CA");

/** Parse and cross-check both independently published current-member sources. */
export function parseYukonRoster(listHtml: string, csvText: string): Rep[] {
  const csvRows = parseCsv(csvText);
  const headers = csvRows.shift()?.map((h) => fieldKey(h));
  if (!headers || headers.join(",") !== "title,district,party,phone,fax,email") {
    throw new Error("Yukon CSV has an unexpected header");
  }
  if (csvRows.length !== EXPECTED_MEMBERS) {
    throw new Error(`Yukon CSV has ${csvRows.length} members; expected ${EXPECTED_MEMBERS}. Check for a vacancy or incomplete response`);
  }
  const contacts = new Map<string, { district: string; party: string; phone: string; email: string }>();
  for (const row of csvRows) {
    if (row.length !== 6) throw new Error("Yukon CSV has an invalid row");
    const [name, district, party, phone, , email] = row.map(clean);
    if (!name || !district || !party || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error(`Yukon CSV has missing or invalid member details: ${name || "unknown member"}`);
    }
    const nameKey = key(name);
    if (contacts.has(nameKey)) throw new Error(`Yukon CSV has duplicate member: ${name}`);
    contacts.set(nameKey, { district, party, phone, email });
  }

  const rows = parse(listHtml).querySelectorAll(".views-row");
  if (rows.length !== EXPECTED_MEMBERS) {
    throw new Error(`Yukon member page has ${rows.length} rows; expected ${EXPECTED_MEMBERS}. Check for a vacancy or incomplete response`);
  }
  const reps: Rep[] = [];
  const names = new Set<string>();
  const districts = new Set<string>();
  for (const row of rows) {
    const link = row.querySelector("a");
    const name = clean(stripHonorific(link?.querySelector("h3")?.textContent ?? ""));
    const href = link?.getAttribute("href")?.trim();
    const paras = row.querySelectorAll("p");
    const district = clean(paras[0]?.querySelector("strong")?.textContent ?? "");
    const party = clean(paras[1]?.textContent ?? "");
    const nameKey = key(name);
    const contact = contacts.get(nameKey);
    if (!name || !href || !district || !party || !contact) {
      throw new Error(`Yukon member page has missing or unmatched member details: ${name || "unknown member"}`);
    }
    if (names.has(nameKey) || districts.has(fieldKey(district))) {
      throw new Error(`Yukon member page has duplicate name or district: ${name}, ${district}`);
    }
    if (fieldKey(district) !== fieldKey(contact.district) || fieldKey(party) !== fieldKey(contact.party)) {
      throw new Error(`Yukon member page and CSV disagree for ${name}`);
    }
    names.add(nameKey);
    districts.add(fieldKey(district));
    const nameParts = name.split(/\s+/);
    const image = row.querySelector("img")?.getAttribute("src");
    reps.push({
      name,
      first_name: nameParts[0],
      last_name: nameParts[nameParts.length - 1],
      province: "Yukon",
      district_name: district,
      party_name: party,
      email: contact.email,
      photo_url: image ? new URL(image, ORIGIN).href : undefined,
      elected_office: "MLA",
      gov_level: "provincial",
      offices: contact.phone ? [{ type: "legislature", tel: contact.phone }] : undefined,
      quick_links: [{ title: "Official Website", url: new URL(href, ORIGIN).href }],
    });
  }
  return reps;
}

/** Yukon MLAs */
export async function scrapeYtMla(): Promise<Rep[]> {
  const [listHtml, csvText] = await Promise.all([ytGet(LIST_URL), ytGet(CSV_URL)]);
  return parseYukonRoster(listHtml, csvText);
}
