import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { http } from "../src/http";
import { scrapeBcMla } from "../src/provincial/bc";

const parliament = { id: 76, number: 44, annotation: "th", startDate: "2026-01-01", endDate: null };
const pageInfo = { hasNextPage: false };
const member = (id: number, name: string) => ({
  constituencyId: id,
  memberByMemberId: { firstName: name, lastName: "Example", legislativeEmail: null },
  constituency: { name: `District ${id}`, offices: { totalCount: 0, pageInfo, nodes: [] } },
});

function mockGraphql(t: TestContext, nodes = [member(1, "First"), member(2, "Second")]) {
  const responses = [
    { data: { allParliaments: { totalCount: 1, pageInfo, nodes: [parliament] } } },
    { data: {
      allConstituencies: { totalCount: 2, pageInfo, nodes: [{ id: 1, name: "District 1" }, { id: 2, name: "District 2" }] },
      allMemberParliaments: { totalCount: nodes.length, pageInfo, nodes },
    } },
  ];
  t.mock.method(http, "post", async () => ({ data: responses.shift() }));
  return responses;
}

test("BC scraper uses the open parliament and leaves an unknown email empty", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T20:00:00Z") });
  const responses = mockGraphql(t);
  const reps = await scrapeBcMla();
  assert.equal(responses.length, 0);
  assert.equal(reps.length, 2);
  assert.equal(reps[0].email, "");
  assert.match(reps[0].quick_links![0].url, /44th-Parliament/);
});

test("BC scraper keeps serving members when one constituency has no member", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T20:00:00Z") });
  mockGraphql(t, [member(1, "First")]);
  const reps = await scrapeBcMla();
  assert.deepEqual(reps.map(rep => rep.district_name), ["District 1"]);
});

test("BC scraper fails closed for a duplicate or invalid roster", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T20:00:00Z") });
  const cases = [
    [member(1, "First"), member(1, "Duplicate")],
    [member(1, "First"), member(3, "Wrong district")],
  ];
  for (const nodes of cases) {
    await t.test("rejects the invalid list", async (nested) => {
      mockGraphql(nested, nodes);
      await assert.rejects(scrapeBcMla, /incomplete|duplicate|constituencies/);
    });
  }
});

test("BC scraper rejects GraphQL errors and paginated member results", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T20:00:00Z") });
  for (const response of [
    { errors: [{ message: "upstream failure" }], data: { allMemberParliaments: { totalCount: 2, pageInfo, nodes: [member(1, "First"), member(2, "Second")] } } },
    { data: { allMemberParliaments: { totalCount: 2, pageInfo: { hasNextPage: true }, nodes: [member(1, "First"), member(2, "Second")] } } },
  ]) {
    await t.test("rejects a partial response", async (nested) => {
      const responses = [
        { data: { allParliaments: { totalCount: 1, pageInfo, nodes: [parliament] } } },
        response,
      ];
      nested.mock.method(http, "post", async () => ({ data: responses.shift() }));
      await assert.rejects(scrapeBcMla, /incomplete/);
    });
  }
});

test("BC scraper refuses an ended or ambiguous parliament", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T20:00:00Z") });
  for (const nodes of [
    [{ ...parliament, endDate: "2026-10-01" }],
    [parliament, { ...parliament, id: 77, number: 45 }],
  ]) {
    await t.test("does not choose an uncertain parliament", async (nested) => {
      nested.mock.method(http, "post", async () => ({ data: {
        data: { allParliaments: { totalCount: nodes.length, pageInfo, nodes } },
      } }));
      await assert.rejects(scrapeBcMla, /unique parliament/);
    });
  }
});

test("BC scraper rejects an incomplete constituency office response", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T20:00:00Z") });
  const missingOffice = member(1, "First");
  missingOffice.constituency.offices.totalCount = 1;
  mockGraphql(t, [missingOffice, member(2, "Second")]);
  await assert.rejects(scrapeBcMla, /incomplete constituency office list/);
});
