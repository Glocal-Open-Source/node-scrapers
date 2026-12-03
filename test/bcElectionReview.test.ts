import assert from "node:assert/strict";
import test from "node:test";
import { BcElectionReviewError, parseBcElectionReviewDetail, scrapeBcElectionReview } from "../src/municipal/bcElectionReview";

const name = "Port Edward (District)";
const url = "https://localelections.ca/election_results/99_2026_results.html";
const candidate = (who: string, elected = true) => `<tr><td></td><td>${who}</td><td>100</td><td>${elected ? '<i class="far fa-check-square"></i>' : ""}</td><td>50%</td><td>None</td></tr>`;
function html(): string {
  return `<html><head><title>${name} Election Results</title></head><body><h1>Results for ${name}</h1>
  <div><span class="enbolden">Councillors to be Elected:</span><span>2</span></div>
  <table class="table"><tbody><tr><th>MAYOR</th></tr><tr><th>Name</th></tr>
  ${candidate("Dan Franzen")}${candidate("Knut Bjorndal", false)}
  <tr><th>COUNCILLOR</th></tr><tr><th>Name</th></tr>
  ${candidate("Destiny Komadina")}${candidate("James W Brown")}${candidate("Other Candidate", false)}
  </tbody></table></body></html><!-- trailing site comment -->`;
}

test("reads a single published contest using elected markers and exact seat counts", () => {
  const result = parseBcElectionReviewDetail(html(), name, url, "2026");
  assert.equal(result.year, "2026");
  assert.equal(result.url, url);
  assert.deepEqual(result.reps.map(r => [r.name, r.elected_office]), [
    ["Dan Franzen", "Mayor"], ["Destiny Komadina", "Councillor"], ["James W Brown", "Councillor"],
  ]);
  assert.equal(result.reps[0].quick_links?.[0].url, url);
  assert.ok(result.reps.every(r => r.email === ""));
});

test("rejects a truncated page, wrong contest, untrusted URL or mismatched election year", () => {
  assert.throws(() => parseBcElectionReviewDetail(html().replace("</html>", ""), name, url, "2026"), /Incomplete/);
  assert.throws(() => parseBcElectionReviewDetail(html().replace("Results for Port Edward (District)", "Results for Other"), name, url, "2026"), /Wrong/);
  assert.throws(() => parseBcElectionReviewDetail(html(), name, url, "2022"), /URL or year/);
  assert.throws(() => parseBcElectionReviewDetail(html(), name, "https://example.com/election_results/99_2026_results.html", "2026"), /URL or year/);
});

test("rejects incomplete, duplicate and inconsistent winners", () => {
  assert.throws(() => parseBcElectionReviewDetail(html().replace(candidate("Destiny Komadina"), ""), name, url, "2026"), /Incomplete/);
  assert.throws(() => parseBcElectionReviewDetail(html().replace("James W Brown", "Destiny Komadina"), name, url, "2026"), /duplicate/i);
  assert.throws(() => parseBcElectionReviewDetail(html().replace(candidate("Dan Franzen"), candidate("Dan Franzen", false)), name, url, "2026"), /Incomplete/);
  assert.throws(() => parseBcElectionReviewDetail(html().replace("<span>2</span>", "<span>3</span>"), name, url, "2026"), /Incomplete/);
  assert.throws(() => parseBcElectionReviewDetail(html().replace("<span>2</span>", "<span>unknown</span>"), name, url, "2026"), /seat count/);
});

test("keeps the published ballot text rather than guessing a preferred identity", () => {
  const input = html().replace("James W Brown", "BROWN W James (James William Brown)");
  const result = parseBcElectionReviewDetail(input, name, url, "2026");
  assert.equal(result.reps[2].name, "BROWN W James (James William Brown)");
});

test("distinguishes water councillor seats while validating the published total", () => {
  const input = html().replace("James W Brown", "James W Brown (Water Councillor)");
  const result = parseBcElectionReviewDetail(input, name, url, "2026");
  assert.equal(result.reps[2].elected_office, "Water Councillor");
  assert.equal(result.reps.length, 3);
});

test("index and contest failures report the actual public URL and stage without leaking error details", async () => {
  const secret = "sensitive-token-that-must-not-appear";
  const forbidden = Object.assign(new Error(`request included ${secret}`), { response: { status: 403 } });
  await assert.rejects(
    () => scrapeBcElectionReview(name, { index: async () => { throw forbidden; } }),
    (error: unknown) => {
      assert.ok(error instanceof BcElectionReviewError);
      assert.equal(error.stage, "index");
      assert.equal(error.url, "https://localelections.ca/results/index_m.html");
      assert.match(error.message, /index.*HTTP 403/);
      assert.doesNotMatch(error.message, new RegExp(secret));
      return true;
    },
  );

  const index = async () => ({ year: "2026", contests: new Map([[name, { url, reported: true }]]) });
  await assert.rejects(
    () => scrapeBcElectionReview(name, { index, detail: async () => { throw forbidden; } }),
    (error: unknown) => {
      assert.ok(error instanceof BcElectionReviewError);
      assert.equal(error.stage, "contest");
      assert.equal(error.url, url);
      assert.match(error.message, /contest.*HTTP 403/);
      assert.doesNotMatch(error.message, new RegExp(secret));
      return true;
    },
  );
  await assert.rejects(
    () => scrapeBcElectionReview(name, { index, detail: async () => { throw Object.assign(new Error(secret), { code: "ETIMEDOUT" }); } }),
    (error: unknown) => {
      assert.ok(error instanceof BcElectionReviewError);
      assert.equal(error.url, url);
      assert.match(error.message, /timed out/);
      assert.doesNotMatch(error.message, new RegExp(secret));
      return true;
    },
  );
});
