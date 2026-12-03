import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import type { Rep } from "../src/interfaces";
import { http } from "../src/http";
import { bcSourceReviewSources } from "../src/municipal";
import { reviewBcCouncilSources } from "../src/municipal/bcSourceReview";
import { BcElectionReviewError } from "../src/municipal/bcElectionReview";

const electionUrl = "https://localelections.ca/election_results/99_2026_results.html";
function rep(name: string, office: string, election = false): Rep {
  const parts = name.split(" ");
  return { name, first_name: parts[0], last_name: parts.at(-1)!, elected_office: office,
    district_name: "Example", province: "British Columbia", party_name: "", email: "",
    quick_links: election ? [{ title: "Election Results", url: electionUrl }] : [] };
}
const election = [rep("Alice Mayor", "Mayor", true), rep("Bob Councillor", "Councillor", true)];
const municipal = [rep("Alice Mayor", "Mayor"), rep("Bob Councillor", "Councillor")];

test("source review compares two independent rosters with timestamps, urls and the election year", async () => {
  let municipalityStarted = false;
  let electionStarted = false;
  const result = await reviewBcCouncilSources("example-city-council", {
    lookup: () => ({ electionName: "Example (City)", municipal: {
      url: "https://example.ca/council", scrape: async () => { municipalityStarted = true; await new Promise(resolve => setTimeout(resolve, 2)); assert.ok(electionStarted); return municipal; },
    } }),
    election: async () => { electionStarted = true; assert.ok(municipalityStarted); return election; },
  });
  assert.ok(result);
  assert.equal(result.sources.municipal.status, "success");
  assert.equal(result.sources.civicInfoElection.status, "success");
  assert.equal(result.sources.municipal.url, "https://example.ca/council");
  assert.equal(result.sources.civicInfoElection.url, electionUrl);
  assert.equal(result.sources.civicInfoElection.electionYear, "2026");
  assert.ok(result.sources.municipal.attemptedAt && result.sources.municipal.completedAt);
  assert.ok(result.sources.civicInfoElection.attemptedAt && result.sources.civicInfoElection.completedAt);
  assert.equal(result.reviewRequired, false);
  assert.equal(result.comparison?.status, "consistent");
  assert.equal(result.comparison?.matchedCount, 2);
  assert.match(result.notice, /not its separate current-officials directory/);
  assert.ok(!("deleted" in (result.comparison ?? {})));
});

test("a mismatch is a review lead rather than a YouCount action", async () => {
  const result = await reviewBcCouncilSources("example-city-council", {
    lookup: () => ({ electionName: "Example (City)", municipal: {
      url: "https://example.ca/council", scrape: async () => [rep("Alice Mayor", "Councillor"), rep("Cindy New", "Mayor")],
    } }), election: async () => election,
  });
  assert.ok(result?.reviewRequired);
  assert.equal(result?.comparison?.status, "review");
  assert.equal(result?.comparison?.roleChanges[0].name, "Alice Mayor");
  assert.ok(!("deleted" in (result?.comparison ?? {})));
});

test("unavailable, empty, partial, timed-out and failed sources never appear consistent", async () => {
  const noMunicipal = await reviewBcCouncilSources("example-city-council", {
    lookup: () => ({ electionName: "Example (City)" }), election: async () => election,
  });
  assert.equal(noMunicipal?.sources.municipal.status, "unavailable");
  assert.equal(noMunicipal?.sources.civicInfoElection.status, "success");
  assert.equal(noMunicipal?.comparison, null);
  assert.equal(noMunicipal?.reviewRequired, true);

  for (const broken of [[], [rep("Alice Mayor", "Mayor"), rep("Alice Mayor", "Mayor")]]) {
    const result = await reviewBcCouncilSources("example-city-council", {
      lookup: () => ({ electionName: "Example (City)", municipal: { url: "https://example.ca/council", scrape: async () => broken } }),
      election: async () => election,
    });
    assert.equal(result?.sources.municipal.status, "error");
    assert.equal(result?.sources.civicInfoElection.status, "success");
    assert.equal(result?.comparison, null);
    assert.equal(result?.reviewRequired, true);
  }

  const failed = await reviewBcCouncilSources("example-city-council", {
    lookup: () => ({ electionName: "Example (City)", municipal: { url: "https://example.ca/council", scrape: async () => municipal } }),
    election: async () => { throw new Error("Request failed with status code 403"); },
  });
  assert.equal(failed?.sources.municipal.status, "success");
  assert.equal(failed?.sources.civicInfoElection.status, "error");
  assert.match(failed?.sources.civicInfoElection.error ?? "", /403/);
  assert.equal(failed?.comparison, null);
  assert.equal(failed?.reviewRequired, true);

  const detailBlocked = await reviewBcCouncilSources("example-city-council", {
    lookup: () => ({ electionName: "Example (City)", municipal: { url: "https://example.ca/council", scrape: async () => municipal } }),
    election: async () => { throw new BcElectionReviewError("contest", electionUrl, "HTTP 403"); },
  });
  assert.equal(detailBlocked?.sources.civicInfoElection.url, electionUrl);
  assert.ok(detailBlocked?.sources.civicInfoElection.requestUrls?.includes(electionUrl));
  assert.match(detailBlocked?.sources.civicInfoElection.error ?? "", /contest.*HTTP 403/);
  assert.equal(detailBlocked?.comparison, null);

  const timed = await reviewBcCouncilSources("example-city-council", {
    lookup: () => ({ electionName: "Example (City)", municipal: { url: "https://example.ca/council", scrape: async () => new Promise(resolve => setTimeout(() => resolve(municipal), 30)) } }),
    election: async () => election, timeoutMs: 5,
  });
  assert.equal(timed?.sources.municipal.status, "error");
  assert.match(timed?.sources.municipal.error ?? "", /timed out/);
  assert.equal(timed?.comparison, null);
  await new Promise(resolve => setTimeout(resolve, 35));
  assert.equal(await reviewBcCouncilSources("not-a-council", { lookup: () => undefined }), null);
});

test("concurrent source reviews coalesce repeated requests and bound background fetches", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let loads = 0;
  const deps = {
    lookup: () => ({ electionName: "Example (City)", municipal: {
      url: "https://example.ca/council", scrape: async () => { loads++; await gate; return municipal; },
    } }),
    election: async () => { loads++; await gate; return election; },
    timeoutMs: 1_000,
  };
  const jobs = ["a-city-council", "b-city-council", "c-city-council", "d-city-council"].map(slug => reviewBcCouncilSources(slug, deps));
  const duplicate = reviewBcCouncilSources("a-city-council", deps);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(loads, 6, "at most six source fetches should start");
  const busy = await jobs[3];
  assert.match(busy?.sources.municipal.error ?? "", /busy/);
  assert.match(busy?.sources.civicInfoElection.error ?? "", /busy/);
  assert.equal(busy?.comparison, null);
  release();
  const [first, second] = await Promise.all([jobs[0], duplicate]);
  assert.equal(first?.comparison?.status, "consistent");
  assert.equal(second?.comparison?.status, "consistent");
  await Promise.all(jobs);
});

test("election-only BC councils never compare CivicInfo against itself", () => {
  for (const slug of ["alert-bay-village-council", "grand-forks-city-council", "vancouver-city-council"]) {
    assert.ok(bcSourceReviewSources[slug]);
    assert.equal(bcSourceReviewSources[slug].municipal, undefined);
  }
  assert.ok(bcSourceReviewSources["vanderhoof-district-council"].municipal);
  assert.ok(bcSourceReviewSources["port-edward-district-council"].municipal);
  assert.ok(bcSourceReviewSources["logan-lake-district-council"].municipal);
});

test("source-review API respects authentication and reports unavailable sources without affecting YouCount", async t => {
  const oldSecret = process.env.API_TUNNEL_SECRET, oldPort = process.env.PORT;
  process.env.API_TUNNEL_SECRET = "source-review-test";
  process.env.PORT = "0";
  t.after(() => {
    if (oldSecret === undefined) delete process.env.API_TUNNEL_SECRET; else process.env.API_TUNNEL_SECRET = oldSecret;
    if (oldPort === undefined) delete process.env.PORT; else process.env.PORT = oldPort;
  });
  t.mock.method(http, "get", async () => { throw new Error("Request failed with status code 403"); });
  const { startServer } = await import("../src/server");
  const server = startServer();
  t.after(async () => new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())));
  if (!server.listening) await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/municipal/alert-bay-village-council/source-review`;
  assert.equal((await fetch(url)).status, 401);
  const response = await fetch(url, { headers: { authorization: "Bearer source-review-test" } });
  assert.equal(response.status, 200);
  const data = await response.json() as BcReviewResponse;
  assert.equal(data.sources.municipal.status, "unavailable");
  assert.equal(data.sources.civicInfoElection.status, "error");
  assert.equal(data.comparison, null);
  assert.equal(data.reviewRequired, true);
  assert.ok(!("diff" in data));
  assert.equal((await fetch(`http://127.0.0.1:${address.port}/municipal/not-real/source-review`, {
    headers: { authorization: "Bearer source-review-test" },
  })).status, 404);
});

type BcReviewResponse = NonNullable<Awaited<ReturnType<typeof reviewBcCouncilSources>>>;
