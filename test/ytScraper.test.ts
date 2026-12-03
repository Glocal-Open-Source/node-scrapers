import test from "node:test";
import assert from "node:assert/strict";
import { parseYukonRoster } from "../src/provincial/yt";

// Synthetic data exercise the parsing contract without depending on the live site.
function sources(): { html: string; csv: string } {
  const rows = Array.from({ length: 21 }, (_, i) => ({
    name: `Member ${i + 1}`,
    district: `District ${i + 1}`,
    email: `member${i + 1}@example.ca`,
  }));
  return {
    html: rows.map(({ name, district }, i) => `<div class="views-row"><a href="/member/${i}"><h3>Hon. ${name}</h3><img src="/images/${i}.jpg"></a><p><strong>${district}</strong></p><p>Example Party</p></div>`).join(""),
    csv: ["Title,District,Party,Phone,Fax,Email", ...rows.map(({ name, district, email }) => `"Hon. ${name}","${district}","Example Party","867-555-0100",,"${email}"`)].join("\r\n"),
  };
}

test("joins complete Yukon roster and contacts, and makes links absolute", () => {
  const { html, csv } = sources();
  const reps = parseYukonRoster(html, csv);
  assert.equal(reps.length, 21);
  assert.deepEqual({ name: reps[0].name, district: reps[0].district_name, email: reps[0].email },
    { name: "Member 1", district: "District 1", email: "member1@example.ca" });
  assert.equal(reps[0].photo_url, "https://yukonassembly.ca/images/0.jpg");
  assert.equal(reps[0].quick_links?.[0].url, "https://yukonassembly.ca/member/0");
  assert.equal(reps[0].offices?.[0].tel, "867-555-0100");
});

test("rejects blocked, truncated, duplicate, unmatched, or conflicting source data", () => {
  const { html, csv } = sources();
  assert.throws(() => parseYukonRoster(html, "<html>Just a moment...</html>"), /unexpected header/);
  assert.throws(() => parseYukonRoster(html, csv.slice(0, csv.lastIndexOf("\r\n"))), /20 members/);
  assert.throws(() => parseYukonRoster(html.replace("Member 2", "Member 1"), csv), /duplicate/);
  assert.throws(() => parseYukonRoster(html, csv.replace("District 1\"", "Other District\"")), /disagree/);
  assert.throws(() => parseYukonRoster(html, csv.replace("member1@example.ca", "")), /missing or invalid/);
  assert.throws(() => parseYukonRoster(html, `${csv}\n"unterminated`), /unterminated/);
  assert.throws(() => parseYukonRoster(html.replace('class="views-row"', 'class="missing"'), csv), /20 rows/);
});

test("supports quoted commas, quotes, and embedded newlines", () => {
  const { html, csv } = sources();
  const csvWithQuotedPhone = csv.replace('"867-555-0100"', '"867-555-0100, ext. ""one""\nmore"');
  assert.equal(parseYukonRoster(html, csvWithQuotedPhone)[0].offices?.[0].tel,
    '867-555-0100, ext. "one" more');
});
