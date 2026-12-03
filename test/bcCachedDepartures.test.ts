import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs/promises";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { http } from "../src/http";
import type { Rep } from "../src/interfaces";
import { readMunicipalAggregateDiff, refreshMunicipalAggregateDiff } from "../src/municipal/diff";
import { lumbyCouncilUrl } from "../src/municipal/lumby";
import { writeRunError, writeRunSuccess } from "../src/storage/runStore";

const slug = "lumby-village-council";
const verifiedDate = new Date("2026-12-02T12:00:00-08:00");
let server: Server;
let url: string;

before(async () => {
  const previousPort = process.env.PORT;
  process.env.PORT = "0";
  try {
    const { startServer } = await import("../src/server");
    server = startServer();
    if (!server.listening) await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    url = `http://127.0.0.1:${address.port}`;
  } finally {
    if (previousPort === undefined) delete process.env.PORT;
    else process.env.PORT = previousPort;
  }
});
after(async () => {
  if (server) await new Promise<void>((resolve, reject) => {
    server.close(err => err ? reject(err) : resolve());
  });
});

async function getJson(route: string) {
  const secret = process.env.API_TUNNEL_SECRET;
  const response = await fetch(url + route, { headers: secret ? { authorization: `Bearer ${secret}` } : {} });
  assert.equal(response.status, 200);
  return response.json();
}

async function cacheConfirmedDepartures(t: TestContext) {
  t.mock.timers.enable({ apis: ["Date"], now: verifiedDate });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lumby-cached-departures-"));
  const previousDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDir;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const seat = (id: number, first_name: string, last_name: string, elected_office = "Councillor"): Rep => ({
    id, first_name, last_name, name: `${first_name} ${last_name}`, elected_office,
    district_name: "Lumby", province: "British Columbia", gov_level: "municipal",
    organization: "British Columbia Municipalities", boundary: "census-subdivisions/5937005",
    related: { boundary_url: "/boundaries/census-subdivisions/5937005/" }, email: "", party_name: "",
  });
  const sitting = [seat(71141, "Sherry", "Kineshanko"), seat(71142, "Lori", "Mindnich"), seat(71143, "Randal", "Ostafichuk")];
  const snapshot = [...sitting, seat(71139, "Kevin", "Acton", "Mayor"), seat(71140, "Geoff", "Bevan")];
  t.mock.method(http, "get", async () => ({ data: { objects: snapshot, meta: { offset: 0, next: null, total_count: snapshot.length } } }));
  await writeRunSuccess("municipal", slug, verifiedDate, verifiedDate, sitting.map(({ id, organization, ...rep }) => rep),
    { currentSource: lumbyCouncilUrl, diff: null, diffError: null });
  await refreshMunicipalAggregateDiff();
  assert.ok(await readMunicipalAggregateDiff());
  const local = await getJson(`/municipal/${slug}/diff`);
  assert.deepEqual(local.diff.deleted.map((r: Rep) => r.id), [71139, 71140]);
}

async function assertNoDepartures(expectedStatus: string) {
  const local = await getJson(`/municipal/${slug}/diff`);
  assert.equal(local.status, expectedStatus);
  assert.deepEqual(local.diff.deleted, []);
  const { municipal } = await getJson("/diff");
  for (const diff of [municipal.combined, municipal.mayors.diff, municipal.councillors.diff]) {
    assert.deepEqual(diff.deleted, []);
  }
}

test("a signed Lumby cache cannot serve departures after a failed replacement run", async t => {
  await cacheConfirmedDepartures(t);
  // Write the failure directly so the existing cache and signature are untouched.
  await writeRunError("municipal", slug, verifiedDate, verifiedDate, new Error("Incomplete Lumby council directory"));
  await assertNoDepartures("error");
});

test("a signed Lumby cache no longer serves temporary departures after the by-election", async t => {
  await cacheConfirmedDepartures(t);
  t.mock.timers.setTime(Date.parse("2027-02-21T12:00:00-08:00"));
  await assertNoDepartures("success");
});

test("a cached election result cannot keep serving yesterday's audited departures", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: verifiedDate });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bc-stale-election-cache-"));
  const previousDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDir;
    await fs.rm(dir, { recursive: true, force: true });
  });

  const slug = "100-mile-house-district-council";
  const boundary = "census-subdivisions/5941005";
  const member = (name: string, elected_office = "Councillor", id?: number): Rep => {
    const parts = name.split(" ");
    return {
      name, first_name: parts[0], last_name: parts.slice(1).join(" "), elected_office, id,
      district_name: "100 Mile House", province: "British Columbia", gov_level: "municipal",
      organization: "British Columbia Municipalities", boundary,
      related: { boundary_url: `/boundaries/${boundary}/` }, email: "", party_name: "",
    };
  };
  const old = member("Maureen Pinkney", "Mayor", 71557);
  const roster = [
    member("David Jurek", "Mayor"), member("Dave Mingo"), member("Donna Barnett"),
    member("Erin Filtness"), member("Ralf Holzapfel"),
  ];
  t.mock.method(http, "get", async () => ({ data: {
    objects: [old], meta: { offset: 0, next: null, total_count: 1 },
  } }));
  const { municipalTargets } = await import("../src/municipal");
  await writeRunSuccess("municipal", slug, verifiedDate, verifiedDate, roster, {
    currentSource: municipalTargets[slug].opennorthUrl, diff: null, diffError: null,
  });
  await refreshMunicipalAggregateDiff();
  assert.deepEqual((await getJson(`/municipal/${slug}/diff`)).diff.deleted.map((r: Rep) => r.id), [71557]);

  // Neither the scrape file nor the signed cache is rewritten at midnight.
  t.mock.timers.setTime(Date.parse("2026-12-03T20:00:00Z"));
  assert.equal(await readMunicipalAggregateDiff(), null);
  const local = await getJson(`/municipal/${slug}/diff`);
  assert.deepEqual(local.diff.deleted, []);
  assert.deepEqual(JSON.parse(local.diffError.slice("BC manual review: ".length)).retainedIds, [71557]);
  const { municipal } = await getJson("/diff");
  assert.deepEqual(municipal.combined.deleted, []);
});
