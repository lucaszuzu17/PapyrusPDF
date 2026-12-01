// Restoring crash-recovery drafts: nothing that was not opened and kept safe is removed.
// node --test test/restore-drafts.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import { restoreDrafts } from "../src/renderer/src/restore-drafts.ts";

/** Drafts on a disk in memory, and what happened to them, in order. */
function disk(ids: string[], fails: { load?: string[]; open?: string[]; giveUp?: string[]; save?: string[] } = {}) {
  const log: string[] = [];
  const onDisk = new Set(ids);
  let tab = 0;
  const refuse = (list: string[] | undefined, id: string) => {
    if (list?.includes(id)) throw new Error(`cannot: ${id}`);
  };
  const steps = {
    load: async (id: string) => {
      refuse(fails.load, id);
      return onDisk.has(id) ? { id } : null;
    },
    open: async (draft: { id: string }) => {
      refuse(fails.open, draft.id);
      if (fails.giveUp?.includes(draft.id)) return null;
      log.push(`open ${draft.id}`);
      return ++tab;
    },
    saveAgain: async (opened: number, draft: { id: string }) => {
      refuse(fails.save, draft.id);
      onDisk.add(`new-${opened}`);
      log.push(`save ${draft.id}`);
    },
    remove: async (id: string) => {
      onDisk.delete(id);
      log.push(`remove ${id}`);
    },
  };
  return { steps, log, onDisk };
}

const items = (...ids: string[]) => ids.map((id) => ({ id }));

test("a restored draft is saved again under this session before the old one is removed", async () => {
  const { steps, log, onDisk } = disk(["a", "b"]);
  const report = await restoreDrafts(items("a", "b"), steps);
  assert.deepEqual(log, ["open a", "save a", "remove a", "open b", "save b", "remove b"]);
  assert.deepEqual([...onDisk], ["new-1", "new-2"], "there is a draft of each document all the time");
  assert.deepEqual(report, { restored: 2, kept: [] });
});

test("a draft that cannot be read or opened, or whose password is not given, stays and is still offered", async () => {
  const { steps, onDisk } = disk(["a", "b", "c", "d"], { load: ["a"], open: ["b"], giveUp: ["c"] });
  const report = await restoreDrafts(items("a", "b", "c", "d"), steps);
  assert.deepEqual([...onDisk].sort(), ["a", "b", "c", "new-1"]);
  assert.deepEqual(report, { restored: 1, kept: items("a", "b", "c") });
});

test("a draft whose file is missing is not counted as restored", async () => {
  const { steps } = disk([]);
  assert.deepEqual(await restoreDrafts(items("gone"), steps), { restored: 0, kept: items("gone") });
});

test("when the new draft cannot be saved, the old one stays on disk", async () => {
  const { steps, onDisk } = disk(["a", "b"], { save: ["a"] });
  const report = await restoreDrafts(items("a", "b"), steps);
  assert.ok(onDisk.has("a"), "the only copy is not removed");
  assert.deepEqual(report, { restored: 2, kept: [] }, "it is open, so it is not offered again now");
});

test("no drafts: nothing happens", async () => {
  const { steps, log } = disk([]);
  assert.deepEqual(await restoreDrafts([], steps), { restored: 0, kept: [] });
  assert.deepEqual(log, []);
});

test("a restored document counts as having unsaved changes, so closing it asks and auto-save keeps it", () => {
  const doc = new mupdf.PDFDocument();
  doc.insertPage(-1, doc.addPage([0, 0, 200, 200], 0, doc.newDictionary(), ""));
  const engine = new PdfEngine();
  assert.equal(engine.open(doc.saveToBuffer("").asUint8Array(), "draft").dirty, false, "as any opened file");
  assert.equal(engine.markModified().dirty, true);
  engine.close();

  const read = (path: string) => readFileSync(join(import.meta.dirname, "..", path), "utf8");
  assert.match(read("src/renderer/src/state/use-recovery.ts"), /openInNewTab\([^)]*\bunsaved: true/);
  assert.match(read("src/renderer/src/state/use-file-actions.ts"), /if \(unsaved\) info = await e\.markModified\(\)/);
});
