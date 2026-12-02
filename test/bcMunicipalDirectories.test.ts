import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rep } from "../src/interfaces";
import { matchBcCouncilNames } from "../src/municipal/bcNames";
import { grandForksCouncilUrl, normalizeGrandForksWinners } from "../src/municipal/grandForks";
import { isCompleteLumbyCouncil, isDepartedLumbySeat, parseLumbyCouncil } from "../src/municipal/lumby";

const grandForksReport = [
  ["AQUILINE", "Thomas", "Shaun", "Councillor"],
  ["BAKER", "Charles", "Everett", "Mayor"],
  ["EBURNE-STOODLEY", "", "Zak", "Councillor"],
  ["ZIELINSKI", "", "Rod", "Councillor"],
  ["MARK", "B.", "David", "Councillor"],
  ["BEST", "L.", "Nicole", "Councillor"],
  ["KROG", "", "Neil", "Councillor"],
].map(([first_name, middle, last_name, elected_office]): Rep => ({
  first_name, last_name, name: [first_name, middle, last_name].filter(Boolean).join(" "), elected_office,
  district_name: "Grand Forks", email: "", province: "British Columbia", party_name: "", gov_level: "municipal",
  offices: [], quick_links: [{ title: "Election Results", url: grandForksCouncilUrl }],
}));

test("all seven Grand Forks winners match the city's sworn council despite reversed ballot fields", () => {
  const normalized = normalizeGrandForksWinners(grandForksReport);
  assert.deepEqual(normalized.map(rep => [rep.elected_office, rep.first_name, rep.last_name, rep.name]), [
    ["Mayor", "Everett", "Baker", "Everett Baker"],
    ["Councillor", "Shaun", "Aquiline", "Shaun Aquiline"],
    ["Councillor", "Niki", "Best", "Niki Best"],
    ["Councillor", "Zak", "Eburne-Stoodley", "Zak Eburne-Stoodley"],
    ["Councillor", "Neil", "Krog", "Neil Krog"],
    ["Councillor", "David", "Mark", "David Mark"],
    ["Councillor", "Rod", "Zielinski", "Rod Zielinski"],
  ]);
  assert.deepEqual(normalizeGrandForksWinners(normalized), normalized);
  const legacy: [number, string, string][] = [
    [71982, "Everett", "Baker"], [71983, "Zak", "Eburne-Stoodley"], [71984, "Neil", "Krog"],
    [71985, "Deborah", "Lafleur"], [71986, "David", "Mark"], [71987, "Christine", "Thompson"],
    [71988, "Rod", "Zielinski"],
  ];
  const existing = legacy.map(([id, first_name, last_name]) => ({
    ...grandForksReport[0], id, first_name, last_name, name: `${first_name} ${last_name}`,
    elected_office: id === 71982 ? "Mayor" : "Councillor",
  }));
  const matched = matchBcCouncilNames(normalized, existing, (a, b) => a.elected_office === b.elected_office, "grand-forks-city-council");
  assert.deepEqual([...matched.values()].map(rep => rep.id).sort(), [71982, 71983, 71984, 71986, 71988]);
});

test("Grand Forks requires confirmation of the office, winner, and election before correcting names", () => {
  assert.throws(() => normalizeGrandForksWinners(grandForksReport.slice(1)), /Incomplete/);
  for (const change of [
    { first_name: "OTHER" },
    { elected_office: "Mayor" },
  ]) {
    assert.throws(() => normalizeGrandForksWinners([{ ...grandForksReport[0], ...change }, ...grandForksReport.slice(1)]), /Unconfirmed/);
  }
});

test("Grand Forks accepts a later verified contest with ordinary name fields and rejects mixed or inverted sources", () => {
  const quick_links = [{ title: "Election Results", url: grandForksCouncilUrl.replace("2026", "2030") }];
  const future = normalizeGrandForksWinners(grandForksReport).map(rep => ({ ...rep, quick_links }));
  future[1] = { ...future[1], name: "Future Member", first_name: "Future", last_name: "Member" };
  assert.deepEqual(normalizeGrandForksWinners(future), future);
  assert.throws(() => normalizeGrandForksWinners([{ ...grandForksReport[0], quick_links }, ...future.slice(1)]), /inverted/);
  assert.throws(() => normalizeGrandForksWinners([{ ...future[0], first_name: "Baker", last_name: "Everett" }, ...future.slice(1)]), /inverted/);
  assert.throws(() => normalizeGrandForksWinners([grandForksReport[0], ...future.slice(1)]), /Inconsistent/);
});

const lumbyProfiles = [
  "Mayor Kevin Acton", "Councillor Geoff Bevan", "Councillor Sherry Kineshanko",
  "Councillor Lori Mindnich", "Councillor Randal Ostafichuk",
];
const duringVacancies = new Date("2026-12-02T12:00:00-08:00");
const afterByElection = new Date("2027-02-20T12:00:00-08:00");
function lumbyPage(profiles: string[], mayorBio = ""): string {
  return `<article><div class="entry">${profiles.map(profile =>
    `<hr><p>${profile}</p>${profile.startsWith("Mayor") ? `<p>${mayorBio}</p>` : ""}`).join("")}</div></article>`;
}

test("Lumby retains three named incumbents and removes only the two confirmed vacant offices", () => {
  for (const profiles of [lumbyProfiles, lumbyProfiles.slice(2)]) {
    const current = parseLumbyCouncil(lumbyPage(profiles), duringVacancies);
    assert.deepEqual(current.map(rep => rep.name), ["Sherry Kineshanko", "Lori Mindnich", "Randal Ostafichuk"]);
    assert.ok(isCompleteLumbyCouncil(current, duringVacancies));
    assert.ok(!isDepartedLumbySeat(current[2], duringVacancies));
  }
});

test("Lumby rejects incomplete, duplicated and unrecognized profiles before emitting a roster", () => {
  for (const profiles of [
    ["Councillor Sherry Kineshanko"], lumbyProfiles.slice(0, -1),
    [...lumbyProfiles, lumbyProfiles[2]], [...lumbyProfiles.slice(0, -1), "Councillor Unknown Person"],
  ]) {
    assert.throws(() => parseLumbyCouncil(lumbyPage(profiles), duringVacancies), /Incomplete|Duplicate/);
  }
});

test("the Lumby vacancy exception expires and the by-election requires a full updated roster", () => {
  assert.throws(() => parseLumbyCouncil(lumbyPage(lumbyProfiles, "Re-elected Mayor 2022"), afterByElection), /old mayor/);
  assert.throws(() => parseLumbyCouncil(lumbyPage(lumbyProfiles.slice(2)), afterByElection), /Incomplete/);
  const updated = ["Mayor New Member", ...lumbyProfiles.slice(2), "Councillor New Councillor"];
  assert.equal(parseLumbyCouncil(lumbyPage(updated), afterByElection).length, 5);
  const former = { ...grandForksReport[0], name: "Geoff Bevan", elected_office: "Councillor", district_name: "Lumby" };
  assert.equal(isDepartedLumbySeat(former, duringVacancies), true);
  assert.equal(isDepartedLumbySeat(former, afterByElection), false);
  assert.equal(isDepartedLumbySeat({ ...former, elected_office: "Mayor" }, duringVacancies), false);
});
