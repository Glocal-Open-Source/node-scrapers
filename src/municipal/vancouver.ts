import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { matchesWinner, parseIndex, parseReport, scrapeBcElectionCouncil } from "./bcElection";
import { addCouncilContactDetails } from "./bcRoster";

export const vancouverCouncilUrl = "https://vancouver.ca/your-government/vancouver-city-council.aspx";
const parkBoardUrl = "https://vancouver.ca/your-government/park-board-commissioners.aspx";
const boardIndex = "https://localelections.ca/results/index_pb.html";
const boardReport = "https://localelections.ca/report/index.php?rtype=results&parkboards=on";
const contactApi = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/elected-officials-contact-information/records";

async function scrapeParkBoard(): Promise<Rep[]> {
  const [index, report] = await Promise.all([http.get<string>(boardIndex), http.get<string>(boardReport)]);
  const { year, contests } = parseIndex(index.data, "Vancouver");
  const contest = contests.get("Vancouver");
  const board = "Vancouver (Park Board)";
  if (!contest?.reported) throw new Error("No reported Vancouver Park Board election");
  const reps = parseReport(report.data, year, new Map([[board, contest]])).get(board) ?? [];
  const { data } = await http.get<string>(contest.url);
  const root = parse(data);
  const text = (s: string) => s.replace(/\s+/g, " ").trim();
  const seatLabel = root.querySelectorAll(".enbolden").find((e) => text(e.text) === "Commissioners to be Elected:");
  const seats = Number(seatLabel?.nextElementSibling?.text);
  if (!root.querySelectorAll("h1").some((e) => text(e.text) === `Results for ${board}`) ||
      !Number.isInteger(seats) || seats <= 0 || reps.length !== seats) {
    throw new Error("Incomplete Vancouver Park Board election results");
  }
  const confirmed = new Set<Rep>();
  for (const row of root.querySelectorAll("table.table > tbody > tr")) {
    const cells = row.querySelectorAll("td");
    if (!cells[3]?.querySelector(".fa-check-square")) continue;
    const matches = reps.filter((rep) => matchesWinner(rep, cells[1].text));
    if (matches.length !== 1 || confirmed.has(matches[0])) throw new Error("Conflicting Vancouver Park Board winner");
    confirmed.add(matches[0]);
  }
  if (confirmed.size !== seats) throw new Error("Unconfirmed Vancouver Park Board winners");
  return reps;
}

type CityContact = {
  first_name: string; last_name: string; primary_role: string;
  email: string | null; url: string | null; photo_url: { url: string } | null;
  phone: string | null; address_line_1: string | null; locality: string | null;
  province: string | null; postal_code: string | null;
};

// This official directory can lag an election. Only use it to enrich confirmed winners.
async function fetchCityContacts(): Promise<Rep[]> {
  const { data } = await http.get<{ total_count: number; results: CityContact[] }>(contactApi, { params: { limit: 100 } });
  if (data.results.length !== data.total_count) throw new Error("Incomplete Vancouver contact directory");
  return data.results.map((contact) => ({
    first_name: contact.first_name, last_name: contact.last_name,
    name: `${contact.first_name} ${contact.last_name}`,
    elected_office: contact.primary_role, email: contact.email ?? "",
    district_name: "Vancouver", province: "British Columbia", gov_level: "municipal",
    party_name: "", photo_url: contact.photo_url?.url,
    offices: contact.address_line_1 || contact.phone ? [{
      type: "legislature", tel: contact.phone || undefined,
      postal: [contact.address_line_1, [contact.locality, contact.province, contact.postal_code]
        .filter(Boolean).join(" ")].filter(Boolean).join("\n"),
    }] : [],
    quick_links: contact.url ? [{ title: "Official Website", url: contact.url }] : [],
  }));
}

export async function scrapeVancouver(): Promise<Rep[]> {
  const [council, board] = await Promise.all([scrapeBcElectionCouncil("Vancouver (City)"), scrapeParkBoard()]);
  const reps = [...council, ...board].map((rep) => ({
    ...rep,
    quick_links: [{
      title: "Official Directory",
      url: rep.elected_office === "Commissioner" ? parkBoardUrl : vancouverCouncilUrl,
    }, ...(rep.quick_links ?? [])],
  }));
  return addCouncilContactDetails(reps, fetchCityContacts);
}
