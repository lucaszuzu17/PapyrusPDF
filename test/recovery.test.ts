// Crash-recovery drafts: unique ids across sessions, 1.0.2 drafts still offered, damaged index tolerated.
// node --test test/recovery.test.ts

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  cleanExitDrafts,
  deleteDraft,
  deleteDrafts,
  listDrafts,
  loadDraft,
  saveDraft,
} from "../src/main/recovery-store.ts";
import { draftIdFor, newSessionKey } from "../src/shared/recovery-ids.ts";

const here = import.meta.dirname;

/** A fresh folder under test/tmp/, removed when the test ends. */
function tempDir(t: { after: (fn: () => void) => void }, label: string): string {
  const dir = join(here, "tmp", `recovery-${label}-${process.pid}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const bytesOf = (text: string) => new TextEncoder().encode(text);

test("a new session's draft never overwrites an unrestored draft from an earlier session (R1)", async (t) => {
  const dir = tempDir(t, "r1");
  // Session 1 edits its tab 1, auto-saves, then crashes.
  const session1 = newSessionKey();
  const draftA = draftIdFor(session1, 1);
  await saveDraft(dir, { id: draftA, name: "contract.pdf", origPath: "C:\\docs\\contract.pdf", bytes: bytesOf("A") });
  // Session 2 starts, does not restore, and auto-saves its own tab 1.
  const session2 = newSessionKey();
  const draftB = draftIdFor(session2, 1);
  await saveDraft(dir, { id: draftB, name: "invoice.pdf", origPath: null, bytes: bytesOf("B") });

  const ids = listDrafts(dir).map((d) => d.id);
  assert.ok(ids.includes(draftA), `session 1's draft ${draftA} must still be listed, got ${JSON.stringify(ids)}`);
  const a = await loadDraft(dir, draftA);
  assert.ok(a, "session 1's draft must still load");
  assert.equal(a.name, "contract.pdf");
  assert.equal(new TextDecoder().decode(a.bytes), "A");
});

test("draft ids from different sessions never match, even for the same tab number (R1)", () => {
  const keys = Array.from({ length: 50 }, () => newSessionKey());
  assert.equal(new Set(keys).size, keys.length, "every session key must be different");
  for (const tab of [1, 2, 7]) {
    const ids = keys.map((k) => draftIdFor(k, tab));
    assert.equal(new Set(ids).size, ids.length, `draft ids for tab ${tab} must differ across sessions`);
    // The store turns the id into a file name; ids must already be safe so two ids never share a file.
    for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]+$/);
  }
});

test("a draft saved by 1.0.2 (tab_<n>) is listed as legacy and still loads", async (t) => {
  const dir = tempDir(t, "legacy");
  // Exactly what 1.0.2 wrote: the index entry and the draft file named after `tab_3`.
  writeFileSync(join(dir, "tab_3.pdf"), bytesOf("old draft"));
  const legacyIndex = [
    {
      id: "tab_3",
      name: "report.pdf",
      origPath: "C:\\docs\\report.pdf",
      savedAt: 1_700_000_000_000,
      file: "tab_3.pdf",
    },
  ];
  writeFileSync(join(dir, "index.json"), JSON.stringify(legacyIndex, null, 1));
  // A draft from the new version sits next to it.
  const fresh = draftIdFor(newSessionKey(), 1);
  await saveDraft(dir, { id: fresh, name: "new.pdf", origPath: null, bytes: bytesOf("new draft") });

  const list = listDrafts(dir);
  assert.deepEqual(
    list.map((d) => [d.id, d.isLegacy]),
    [
      ["tab_3", true],
      [fresh, false],
    ],
  );
  const old = await loadDraft(dir, "tab_3");
  assert.ok(old);
  assert.equal(old.name, "report.pdf");
  assert.equal(old.origPath, "C:\\docs\\report.pdf");
  assert.equal(new TextDecoder().decode(old.bytes), "old draft");
});

test("a missing or corrupt index.json gives an empty list instead of a crash", async (t) => {
  const missing = tempDir(t, "missing");
  assert.deepEqual(listDrafts(missing), []);
  assert.deepEqual(listDrafts(join(missing, "never-created")), []);
  assert.equal(await loadDraft(missing, "tab_1"), null);

  const corrupt = tempDir(t, "corrupt");
  writeFileSync(join(corrupt, "index.json"), "{ this is not json");
  assert.deepEqual(listDrafts(corrupt), []);
  writeFileSync(join(corrupt, "index.json"), JSON.stringify({ id: "tab_1" }));
  assert.deepEqual(listDrafts(corrupt), [], "an index that is not a list is ignored");
  // Saving after a corrupt index still works and leaves a readable index.
  await saveDraft(corrupt, { id: "d_x_1", name: "a.pdf", origPath: null, bytes: bytesOf("A") });
  assert.deepEqual(
    listDrafts(corrupt).map((d) => d.id),
    ["d_x_1"],
  );
});

test("an index entry whose draft file is missing is skipped", async (t) => {
  const dir = tempDir(t, "nofile");
  await saveDraft(dir, { id: "d_s_1", name: "kept.pdf", origPath: null, bytes: bytesOf("K") });
  await saveDraft(dir, { id: "d_s_2", name: "lost.pdf", origPath: null, bytes: bytesOf("L") });
  rmSync(join(dir, "d_s_2.pdf"));
  // Entries that point outside the folder or have no id are never trusted either.
  const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8"));
  index.push({ id: "d_s_3", name: "x", origPath: null, savedAt: 0, file: "..\\outside.pdf" });
  index.push({ name: "no id", origPath: null, savedAt: 0, file: "d_s_1.pdf" });
  writeFileSync(join(dir, "index.json"), JSON.stringify(index));

  assert.deepEqual(
    listDrafts(dir).map((d) => d.name),
    ["kept.pdf"],
  );
  assert.equal(await loadDraft(dir, "d_s_2"), null);
});

test("deleting a draft removes only that draft", async (t) => {
  const dir = tempDir(t, "delete");
  const key = newSessionKey();
  for (const tab of [1, 2, 3]) {
    await saveDraft(dir, { id: draftIdFor(key, tab), name: `t${tab}.pdf`, origPath: null, bytes: bytesOf(`T${tab}`) });
  }
  deleteDraft(dir, draftIdFor(key, 2));
  assert.deepEqual(
    listDrafts(dir).map((d) => d.name),
    ["t1.pdf", "t3.pdf"],
  );
  assert.equal(existsSync(join(dir, `${draftIdFor(key, 2)}.pdf`)), false, "the deleted draft's file is gone");
  assert.equal(existsSync(join(dir, `${draftIdFor(key, 3)}.pdf`)), true);
  // Deleting an id that does not exist changes nothing.
  deleteDraft(dir, "d_unknown_9");
  assert.equal(listDrafts(dir).length, 2);
  await assert.rejects(
    saveDraft(dir, { id: "", name: "x", origPath: null, bytes: bytesOf("x") }),
    /invalid recovery draft/,
  );
});

test("a clean exit keeps an earlier session's unrestored drafts and removes only its own (R1)", async (t) => {
  const dir = tempDir(t, "exit");
  // Session 1 auto-saves a draft, then crashes.
  const draftA = draftIdFor(newSessionKey(), 1);
  await saveDraft(dir, { id: draftA, name: "contract.pdf", origPath: null, bytes: bytesOf("A") });
  // Session 2 ignores the recovery banner, auto-saves its own tab, then closes normally.
  const draftB = draftIdFor(newSessionKey(), 1);
  await saveDraft(dir, { id: draftB, name: "invoice.pdf", origPath: null, bytes: bytesOf("B") });
  cleanExitDrafts(dir, [draftB]);

  assert.deepEqual(
    listDrafts(dir).map((d) => d.id),
    [draftA],
    "session 1's draft must survive session 2's clean exit; session 2's own draft must be gone",
  );
  const a = await loadDraft(dir, draftA);
  assert.ok(a, "session 1's draft must still load after the clean exit");
  assert.equal(new TextDecoder().decode(a.bytes), "A");
  assert.equal(existsSync(join(dir, `${draftB}.pdf`)), false, "session 2's draft file is removed");
});

test("a clean exit with no drafts saved this session leaves the folder as it is", async (t) => {
  const dir = tempDir(t, "exit-none");
  await saveDraft(dir, { id: "tab_2", name: "old.pdf", origPath: null, bytes: bytesOf("old") });
  cleanExitDrafts(dir, []);
  assert.deepEqual(
    listDrafts(dir).map((d) => d.id),
    ["tab_2"],
  );
  // A folder that was never created is not an error either.
  cleanExitDrafts(join(dir, "never-created"), ["d_x_1"]);
});

test("a clean exit also removes a half-written temporary copy of its own draft", async (t) => {
  const dir = tempDir(t, "exit-tmp");
  const mine = draftIdFor(newSessionKey(), 4);
  await saveDraft(dir, { id: mine, name: "mine.pdf", origPath: null, bytes: bytesOf("M") });
  const other = draftIdFor(newSessionKey(), 4);
  await saveDraft(dir, { id: other, name: "other.pdf", origPath: null, bytes: bytesOf("O") });
  writeFileSync(join(dir, `${mine}.pdf.tmp`), bytesOf("half"));
  cleanExitDrafts(dir, [mine]);
  assert.equal(existsSync(join(dir, `${mine}.pdf.tmp`)), false, "this session's temporary file is removed");
  assert.equal(existsSync(join(dir, `${other}.pdf`)), true, "the other session's draft file stays");
});

test("Restore or Dismiss removes only the offered drafts and keeps this session's own", async (t) => {
  const dir = tempDir(t, "offered");
  // Offered at start-up: one 1.0.2 draft and one from a crashed session.
  await saveDraft(dir, { id: "tab_1", name: "old.pdf", origPath: null, bytes: bytesOf("old") });
  const crashed = draftIdFor(newSessionKey(), 2);
  await saveDraft(dir, { id: crashed, name: "crashed.pdf", origPath: null, bytes: bytesOf("C") });
  const offered = listDrafts(dir).map((d) => d.id);
  // Before the person clicks, this session already auto-saved its own tab.
  const mine = draftIdFor(newSessionKey(), 1);
  await saveDraft(dir, { id: mine, name: "mine.pdf", origPath: null, bytes: bytesOf("M") });

  deleteDrafts(dir, offered);
  assert.deepEqual(
    listDrafts(dir).map((d) => d.id),
    [mine],
    "this session's own draft must stay after Restore or Dismiss",
  );
  // Unknown ids and an empty list change nothing.
  deleteDrafts(dir, ["d_unknown_1"]);
  deleteDrafts(dir, []);
  assert.equal(listDrafts(dir).length, 1);
});
