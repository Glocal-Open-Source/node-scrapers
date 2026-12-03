import assert from "node:assert/strict";
import { test } from "node:test";
import { bcLiveMeetingSources, parseBcLiveMeetingSource } from "../src/municipal/bcLiveMeetingSources";

for (const [slug, source] of Object.entries(bcLiveMeetingSources)) {
  test(`${slug}: regular council membership requires complete, consistent individual cards`, () => {
    const card = (name: string, role: string, repeated = name) => `<div class="item-template"><h2 class="member-name">${name}</h2><span id="entry_UserName">${repeated}</span><span id="entry_Title">${role}</span></div>`;
    const entries = [card("Example Mayor", "Mayor"), ...Array.from({ length: source.councillors }, (_, i) => card(`Member ${i}`, "Councillor"))];
    const page = (list: string[]) => `<h1>${source.heading}</h1><div class="list-content">${list.join("")}</div>`;
    assert.equal(parseBcLiveMeetingSource(slug, page(entries)).length, source.councillors + 1);
    assert.throws(() => parseBcLiveMeetingSource(slug, page(entries.slice(0, -1))), /Incomplete/);
    assert.throws(() => parseBcLiveMeetingSource(slug, page([...entries.slice(0, -1), card("Member 2", "Councillor")])), /ambiguous/);
    assert.throws(() => parseBcLiveMeetingSource(slug, page([...entries.slice(0, -1), card("Contact Information", "Councillor", "Member 5")])), /Unverified/);
    assert.throws(() => parseBcLiveMeetingSource(slug, page(entries).replace(source.heading, "Inaugural Council")), /section missing/);
  });
}
