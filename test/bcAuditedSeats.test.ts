import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Rep } from "../src/interfaces";
import { http } from "../src/http";
import { municipalTargets } from "../src/municipal";
import { addReviewedMatches, reviewedDepartures } from "../src/municipal/bcReviewedSeats";
import audit from "../src/municipal/reviews/2026-12-02.json";
import { computeMunicipalAggregateDiff } from "../src/municipal/diff";
import { writeRunSuccess } from "../src/storage/runStore";

const fruitvale = "fruitvale-village-council";
const hundredMile = "100-mile-house-district-council";
const reviewedAt = "2026-12-02T20:00:00Z";

test("every reviewed ID has one municipal decision and a corresponding published finding", async () => {
  const report = await fs.readFile(path.join(__dirname, "../docs/bc-municipal-review-2026-12-02.md"), "utf8");
  const rows = report.split("\n").filter(line => /^\| \d+ \| /.test(line));
  const byId = new Map(rows.map(line => [Number(line.split("|")[1]), line]));
  const seen = new Set<number>();
  const labels: Record<string, string> = { retain: "Keep original ID", departed: "Confirmed departure", pending: "Keep pending" };
  assert.equal(Object.keys(audit.councils).length, 153);
  for (const [slug, council] of Object.entries(audit.councils)) {
    assert.ok(municipalTargets[slug]);
    assert.ok(council.sources.length > 0);
    for (const url of council.sources) assert.ok(report.includes(url));
    for (const seat of council.seats) {
      assert.ok(!seen.has(seat.id));
      seen.add(seat.id);
      const outcome = labels[seat.decision];
      assert.ok(outcome);
      assert.ok(byId.get(seat.id)?.includes(`| ${seat.name} | ${seat.office} | ${outcome}`));
    }
  }
  assert.equal(seen.size, 526);
  assert.equal(rows.length, seen.size);
});

function seat(town: string, csd: string, name: string, office = "Councillor", id?: number): Rep {
  const boundary = `census-subdivisions/${csd}`;
  const words = name.split(" ");
  return {
    name, first_name: words.slice(0, -1).join(" "), last_name: words.at(-1)!,
    elected_office: office, id, province: "British Columbia", gov_level: "municipal",
    district_name: town, email: "", party_name: "",
    organization: "British Columbia Municipalities", boundary,
    related: { boundary_url: `/boundaries/${boundary}/` },
  };
}

const hundredMileSeat = seat.bind(null, "100 Mile House", "5941005");
const fruitvaleSeat = seat.bind(null, "Fruitvale", "5905005");
const hundredMileRoster = [
  hundredMileSeat("David Jurek", "Mayor"), hundredMileSeat("Dave Mingo"), hundredMileSeat("Donna Barnett"),
  hundredMileSeat("Erin Filtness"), hundredMileSeat("Ralf Holzapfel"),
];
const fruitvaleRoster = [
  fruitvaleSeat("CATHERINE GUESFORD", "Mayor"), fruitvaleSeat("SUNEE D VEKTOOR"), fruitvaleSeat("KAREN E HALIFAX"),
  fruitvaleSeat("JIMMY A SWANSON"), fruitvaleSeat("JULIA MASON"),
];

test("100 Mile House keeps Dave Mingo's original ID and never reassigns a claimed seat", () => {
  const dave = hundredMileRoster[1];
  const david = hundredMileSeat("David Mingo", "Councillor", 71561);
  const matches = new Map<Rep, Rep>();
  addReviewedMatches(hundredMile, hundredMileRoster, [david], matches);
  assert.equal(matches.get(dave), david);

  const other = hundredMileSeat("Dave Mingo", "Councillor", 99901);
  const ambiguous = new Map<Rep, Rep>();
  addReviewedMatches(hundredMile, hundredMileRoster, [david, { ...david, id: 99902 }], ambiguous);
  assert.equal(ambiguous.size, 0);
  const claimedWinner = new Map([[dave, other]]);
  addReviewedMatches(hundredMile, hundredMileRoster, [david, other], claimedWinner);
  assert.equal(claimedWinner.get(dave), other);
  const claimedId = new Map([[hundredMileRoster[0], david]]);
  addReviewedMatches(hundredMile, hundredMileRoster, [david], claimedId);
  assert.equal(claimedId.has(dave), false);

  for (const [slug, latest, prior] of [
    [fruitvale, [dave], [david]],
    [hundredMile, [dave, { ...dave }], [david]],
    [hundredMile, [dave], [{ ...david, id: 99902 }]],
    [hundredMile, [dave], [{ ...david, elected_office: "Mayor" }]],
  ] as const) {
    const unclaimed = new Map<Rep, Rep>();
    addReviewedMatches(slug, [...latest], [...prior], unclaimed);
    assert.equal(unclaimed.size, 0);
  }
});

test("Maureen Pinkney's reviewed departure is scoped to her original seat and the audited roster", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(reviewedAt) });
  const pinkney = hundredMileSeat("Maureen Pinkney", "Mayor", 71557);
  const confirmed = reviewedDepartures(hundredMile, [...hundredMileRoster].reverse(), reviewedAt);
  assert.equal(confirmed(pinkney), true);
  assert.equal(confirmed({ ...pinkney, id: 99903 }), false);
  assert.equal(confirmed({ ...pinkney, name: "Another Official" }), false);
  assert.equal(confirmed({ ...pinkney, elected_office: "Councillor" }), false);
  assert.equal(confirmed(hundredMileSeat("David Mingo", "Councillor", 71561)), false);
  assert.equal(reviewedDepartures(fruitvale, hundredMileRoster, reviewedAt)(pinkney), false);
  for (const roster of [
    hundredMileRoster.slice(1),
    [hundredMileSeat("New Mayor", "Mayor"), ...hundredMileRoster.slice(1)],
    [{ ...hundredMileRoster[0], elected_office: "Councillor" }, ...hundredMileRoster.slice(1)],
  ]) assert.equal(reviewedDepartures(hundredMile, roster, reviewedAt)(pinkney), false);
  assert.ok(reviewedDepartures(hundredMile, hundredMileRoster, "2026-12-03T04:00:00Z")(pinkney));
  for (const date of [null, "invalid", "2026-12-02T06:59:59Z", "2026-12-03T08:00:00Z"]) {
    assert.equal(reviewedDepartures(hundredMile, hundredMileRoster, date)(pinkney), false);
  }
});

test("a subsequent direct Sun Peaks directory confirms a reviewed departure only with the same complete roster", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-03T20:00:00Z") });
  const slug = "sun-peaks-mountain-resort-municipality-council";
  const local = seat.bind(null, "Sun Peaks", "5933045");
  const roster = [
    local("Jason White", "Mayor"), local("Rob O'Toole"), local("Liz Wilkinson"), local("Dave Burnham"), local("Brian Gillespie"),
  ];
  const old = local("Kelly Dye", "Councillor", 71966);
  const later = "2026-12-03T20:00:00Z";
  const url = municipalTargets[slug].opennorthUrl;
  assert.ok(reviewedDepartures(slug, roster, later, url)(old));
  assert.equal(reviewedDepartures(slug, roster.slice(0, 4), later, url)(old), false);
  assert.equal(reviewedDepartures(slug, roster, later, municipalTargets[hundredMile].opennorthUrl)(old), false);
});

test("Squamish's six named outgoing members are eligible while returning councillor Eric Andersen keeps his seat", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(reviewedAt) });
  const squamishSeat = seat.bind(null, "Squamish", "5931006");
  const roster = [
    squamishSeat("Sean Easton", "Mayor"), squamishSeat("Sarah Ellis"), squamishSeat("Laura Prosko"),
    squamishSeat("Janice DesJardins"), squamishSeat("Shaun Veltkamp"), squamishSeat("Eric Andersen"),
    squamishSeat("Luc Perreault"),
  ];
  const confirmed = reviewedDepartures("squamish-district-council", roster, reviewedAt);
  const previous = [
    squamishSeat("Armand Hurford", "Mayor", 71032), squamishSeat("Eric Andersen", "Councillor", 71033),
    squamishSeat("John French", "Councillor", 71034), squamishSeat("Lauren Greenlaw", "Councillor", 71035),
    squamishSeat("Andrew Hamilton", "Councillor", 71036), squamishSeat("Chris Pettingill", "Councillor", 71037),
    squamishSeat("Jenna Stoner", "Councillor", 71038),
  ];
  assert.deepEqual(previous.filter(confirmed).map(row => row.id), [71032, 71034, 71035, 71036, 71037, 71038]);
});

test("Port Edward's mayoral handover leaves the disputed councillor ID pending", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(reviewedAt) });
  const local = seat.bind(null, "Port Edward", "5947007");
  const roster = [
    local("Dan Franzen", "Mayor"), local("Colleen McDonald"), local("James Lines"),
    local("James W. Brown"), local("Destiny Komadina"),
  ];
  const confirmed = reviewedDepartures("port-edward-district-council", roster, reviewedAt);
  assert.ok(confirmed(local("Knut Bjorndal", "Mayor", 71472)));
  assert.equal(confirmed(local("Christine Mackenzie", "Councillor", 71475)), false);
  assert.equal(confirmed(local("Dan Franzen", "Councillor", 71474)), false);
});

test("Tofino distinguishes former officeholders from duplicate IDs belonging to four sitting councillors", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(reviewedAt) });
  const tofinoSeat = seat.bind(null, "Tofino", "5923025");
  const roster = [
    tofinoSeat("Tom Stere", "Mayor"), tofinoSeat("Rhys Walker-Shaw"), tofinoSeat("Sarah Sloman"),
    tofinoSeat("Kat Thomas"), tofinoSeat("Al Anderson"), tofinoSeat("Ali Sawyer"), tofinoSeat("Susie Doré"),
  ];
  const previous = [
    tofinoSeat("Dan Law", "Councillor", 71062), tofinoSeat("Allen Anderson", "Councillor", 71063),
    tofinoSeat("Duncan Mcmaster", "Councillor", 71064), tofinoSeat("Ali Elizabeth Sawyer", "Councillor", 71065),
    tofinoSeat("Sarah Rae Sloman", "Councillor", 71066), tofinoSeat("Kat Rae Thomas", "Councillor", 71068),
    tofinoSeat("Dan Law", "Mayor", 97808), tofinoSeat("Duncan McMaster", "Councillor", 97810),
  ];
  const confirmed = reviewedDepartures("tofino-district-council", roster, reviewedAt);
  assert.deepEqual(previous.filter(confirmed).map(row => row.id), [71062, 71064, 97808, 97810]);
});

test("Fruitvale's councillor-to-mayor change keeps Catherine Ellison's ID across council and role diffs", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(reviewedAt) });
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "bc-audited-seats-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = directory;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    await fs.rm(directory, { recursive: true, force: true });
  });
  const snapshot = [fruitvaleSeat("Catherine Ellison", "Councillor", 71057), fruitvaleSeat("Wes Startup", "Councillor", 71059)];
  t.mock.method(http, "get", async () => ({ data: {
    objects: snapshot, meta: { total_count: snapshot.length, offset: 0, next: null },
  } }));
  const timestamp = new Date(reviewedAt);
  const compare = async (source: string) => {
    await writeRunSuccess("municipal", fruitvale, timestamp, timestamp, fruitvaleRoster, {
      currentSource: source, diff: null, diffError: null,
    });
    return computeMunicipalAggregateDiff();
  };

  const unknownSource = await compare("https://example.org/another-roster");
  assert.deepEqual(unknownSource.combined.deleted, []);
  const aggregate = await compare(municipalTargets[fruitvale].opennorthUrl);
  const council = aggregate.councils.find(c => c.slug === fruitvale)!;
  for (const diff of [council.diff!, aggregate.combined, aggregate.mayors.diff]) {
    const catherine = diff.changed.find(r => r.id === 71057)!;
    assert.ok(catherine);
    assert.ok(catherine.updated.some(f => f.field === "elected_office" && f.old === "Councillor" && f.new === "Mayor"));
    assert.ok(!diff.added.some(r => r.name === "CATHERINE GUESFORD"));
    assert.ok(!diff.deleted.some(r => r.id === 71057));
  }
  assert.deepEqual(aggregate.councillors.diff.deleted.map(r => r.id), [71059]);
  assert.deepEqual(aggregate.councillors.diff.changed, []);
  assert.deepEqual(aggregate.mayors.diff.deleted, []);
});
