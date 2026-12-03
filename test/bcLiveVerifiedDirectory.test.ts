import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBcLiveVerifiedDirectory } from "../src/municipal/bcLiveVerifiedDirectory";

const samples = [
  {
    slug: "mackenzie-district-council",
    names: ["Pete Kyllo", "Viktor Brumovsky", "Martin Delasablonniere", "Ken Gawryluk", "Jayson Minion", "Karl Peet", "Kyle Tapper"],
    item: (text: string) => `<a class="fl-accordion-button-label">${text}</a>`,
  },
  {
    slug: "midway-village-council",
    names: ["Doug McMynn", "Aaron Pownall", "Darrin Metcalf", "Judy Willsey", "Michaela Parrott"],
    item: (text: string) => `<div class="elementor-widget-container"><p>${text}</p></div>`,
  },
  {
    slug: "slocan-village-council",
    names: ["JAMIE INGRAM", "DAVE FREDRICKSON", "DELAINE HIRD", "BRENDAN MURRAY-NELLIS", "KATIE STRONG"],
    item: (text: string) => `<table><tr><td>${text}</td></tr></table>`,
  },
];

for (const { slug, names, item } of samples) {
  test(`${slug}: current council, partial roster and duplicates`, () => {
    const rows = names.map((name, i) => item(`${i ? "Councillor" : "Mayor"} ${name}`));
    const reps = parseBcLiveVerifiedDirectory(slug, rows.join(""));
    assert.deepEqual(reps.map(rep => rep.name), names);
    assert.equal(reps.filter(rep => rep.elected_office === "Mayor").length, 1);
    assert.throws(() => parseBcLiveVerifiedDirectory(slug, rows.slice(0, -1).join("")), /Incomplete or ambiguous/);
    assert.throws(() => parseBcLiveVerifiedDirectory(slug, [...rows.slice(0, -1), rows[1]!].join("")), /Incomplete or ambiguous/);
  });
}
