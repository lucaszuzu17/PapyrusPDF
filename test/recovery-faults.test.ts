// Crash-recovery durability, fault injection, concurrency, and size-cap regressions.
// node --test test/recovery-faults.test.ts

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import type { EngineContext } from "../src/engine/context.ts";
import { PdfEngine } from "../src/engine/core.ts";
import { generateTestPfx } from "../src/engine/sign.ts";
import { writeRecoveryDraftToFile } from "../src/engine/topics/save.ts";
import { writeBatchOutputExclusive } from "../src/main/batch-output.ts";
import {
  adoptDraft,
  cleanExitDrafts,
  commitDraftFromTemp,
  createDraftTempPath,
  deleteDraft,
  deleteDraftAsync,
  deleteDraftsAsync,
  listDrafts,
  loadDraft,
  type RecoveryFsOps,
  saveDraft,
} from "../src/main/recovery-store.ts";
import { createAutosaveController } from "../src/renderer/src/autosave.ts";
import { restoreDrafts } from "../src/renderer/src/restore-drafts.ts";
import { draftIdFor, newSessionKey } from "../src/shared/recovery-ids.ts";
import { sample } from "./fixtures.ts";

const here = import.meta.dirname;
const noDelay = async () => {};
const bytesOf = (text: string) => new TextEncoder().encode(text);
const textOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const engineCtx = (e: PdfEngine) => (e as unknown as { ctx: EngineContext }).ctx;

function tempDir(t: { after: (fn: () => void) => void }, label: string): string {
  const dir = join(here, "tmp", `recovery-fault-${label}-${process.pid}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function fsError(code: string, message: string): NodeJS.ErrnoException {
  const err = new Error(message) as NodeJS.ErrnoException;
  err.code = code;
  return err;
}

function tmpFilesIn(dir: string): string[] {
  return readdirSync(dir).filter((name) => name.endsWith(".tmp"));
}

test("ENOSPC during draft or index write preserves the previous valid draft and leaks no temp files", async (t) => {
  const dir = tempDir(t, "enospc");
  const id = draftIdFor(newSessionKey(), 1);
  await saveDraft(dir, { id, name: "report.pdf", origPath: "C:\\docs\\report.pdf", bytes: bytesOf("v1") });

  // Inject ENOSPC while writing the replacement draft temp file.
  const failDraftWrite: RecoveryFsOps = {
    writeAndSync: async (path) => {
      writeFileSync(path, bytesOf("half"));
      throw fsError("ENOSPC", "no space left on device");
    },
    delay: noDelay,
  };
  await assert.rejects(
    saveDraft(
      dir,
      { id, name: "report.pdf", origPath: "C:\\docs\\report.pdf", bytes: bytesOf("v2") },
      2,
      failDraftWrite,
    ),
    { code: "ENOSPC" },
  );
  assert.deepEqual(tmpFilesIn(dir), [], "failed temp file is cleaned up");
  assert.equal(textOf((await loadDraft(dir, id))!.bytes), "v1", "previous valid draft survives ENOSPC");

  // Inject ENOSPC while writing index.json.tmp (for a second draft): existing draft in index stays intact.
  const id2 = draftIdFor(newSessionKey(), 2);
  let writes = 0;
  const failIndexWrite: RecoveryFsOps = {
    writeAndSync: async (path, data) => {
      writes++;
      if (path.includes("index.json")) {
        writeFileSync(path, "{partial");
        throw fsError("ENOSPC", "no space left on device");
      }
      writeFileSync(path, data);
    },
    delay: noDelay,
  };
  await assert.rejects(
    saveDraft(dir, { id: id2, name: "second.pdf", origPath: null, bytes: bytesOf("two") }, 3, failIndexWrite),
    { code: "ENOSPC" },
  );
  assert.equal(writes, 2);
  assert.deepEqual(tmpFilesIn(dir), [], "index temp file is cleaned up");
  assert.deepEqual(
    listDrafts(dir).map((d) => d.id),
    [id],
    "original index remains intact and readable",
  );
});

test("transient EBUSY/EPERM recovers automatically; persistent lock keeps prior draft and never wipes index", async (t) => {
  const dir = tempDir(t, "locks");
  const priorSession = draftIdFor(newSessionKey(), 1);
  const mine = draftIdFor(newSessionKey(), 1);
  await saveDraft(dir, { id: priorSession, name: "prior.pdf", origPath: null, bytes: bytesOf("PRIOR") });
  await saveDraft(dir, { id: mine, name: "mine.pdf", origPath: null, bytes: bytesOf("MINE-1") });

  // Transient EBUSY on rename (fails twice, succeeds on 3rd attempt).
  let renameAttempts = 0;
  await saveDraft(dir, { id: mine, name: "mine.pdf", origPath: null, bytes: bytesOf("MINE-2") }, 10, {
    rename: async (from, to) => {
      if (to.endsWith(".pdf") && ++renameAttempts <= 2) throw fsError("EBUSY", "locked by scanner");
      await rename(from, to);
    },
    delay: noDelay,
  });
  assert.equal(renameAttempts, 3, "retried transient EBUSY before succeeding");
  assert.equal(textOf((await loadDraft(dir, mine))!.bytes), "MINE-2");

  // Persistent EPERM on rename leaves MINE-2 intact and cleans up temp file.
  await assert.rejects(
    saveDraft(dir, { id: mine, name: "mine.pdf", origPath: null, bytes: bytesOf("MINE-3") }, 11, {
      rename: async () => {
        throw fsError("EPERM", "file locked");
      },
      delay: noDelay,
      maxRetries: 2,
    }),
    { code: "EPERM" },
  );
  assert.deepEqual(tmpFilesIn(dir), []);
  assert.equal(textOf((await loadDraft(dir, mine))!.bytes), "MINE-2", "last usable draft stays intact");

  // Persistent EACCES reading index.json must THROW and NEVER overwrite index.json with a partial list!
  const other = draftIdFor(newSessionKey(), 3);
  await assert.rejects(
    saveDraft(dir, { id: other, name: "other.pdf", origPath: null, bytes: bytesOf("OTHER") }, 12, {
      readText: async () => {
        throw fsError("EACCES", "index temporarily locked");
      },
      delay: noDelay,
      maxRetries: 1,
    }),
    { code: "EACCES" },
  );
  assert.deepEqual(
    listDrafts(dir)
      .map((d) => d.id)
      .sort(),
    [mine, priorSession].sort(),
    "prior session draft was NOT wiped when index.json could not be read",
  );
});

test("concurrent saveDraft calls serialize index updates without temp collisions or lost entries", async (t) => {
  const dir = tempDir(t, "concurrent");
  const session = newSessionKey();
  const ids = Array.from({ length: 8 }, (_, i) => draftIdFor(session, i + 1));
  await Promise.all(
    ids.map((id, i) =>
      saveDraft(dir, { id, name: `doc-${i + 1}.pdf`, origPath: null, bytes: bytesOf(`payload-${i + 1}`) }),
    ),
  );
  assert.deepEqual(tmpFilesIn(dir), []);
  assert.deepEqual(
    listDrafts(dir)
      .map((d) => d.id)
      .sort(),
    [...ids].sort(),
    "every concurrent draft is present in index.json",
  );
});

test("crash between write steps and during adoptDraft leaves zero duplicates and zero missing drafts", async (t) => {
  const dir = tempDir(t, "crash-steps");
  const oldId = draftIdFor(newSessionKey(), 1);
  const newId = draftIdFor(newSessionKey(), 1);
  await saveDraft(dir, { id: oldId, name: "contract.pdf", origPath: "C:\\a.pdf", bytes: bytesOf("OLD-PDF") });

  // Crash after draft temp sync, before rename: old draft stays untouched; cleanExit removes unique temp files.
  const crashAt = (targetStep: string): RecoveryFsOps => ({
    onStep: (step) => {
      if (step === targetStep) throw new Error(`simulated crash at ${step}`);
    },
    delay: noDelay,
  });

  await assert.rejects(
    saveDraft(
      dir,
      { id: oldId, name: "contract.pdf", origPath: "C:\\a.pdf", bytes: bytesOf("NEW-PDF") },
      2,
      crashAt("after-draft-sync"),
    ),
    /simulated crash/,
  );
  assert.equal(textOf((await loadDraft(dir, oldId))!.bytes), "OLD-PDF");
  assert.deepEqual(tmpFilesIn(dir), []);

  // Crash during adoptDraft BEFORE index.json swap: ONLY oldId is listed, zero duplicates.
  await assert.rejects(adoptDraft(dir, oldId, newId, undefined, 3, crashAt("after-adopt-rename")), /simulated crash/);
  assert.deepEqual(
    listDrafts(dir).map((d) => d.id),
    [oldId],
    "before index swap, only oldId is offered",
  );

  // Crash during adoptDraft AFTER index.json swap (simulated by failing old-file unlink): ONLY newId is listed!
  await adoptDraft(dir, oldId, newId, undefined, 4, {
    rm: async () => {
      throw fsError("EBUSY", "unlink skipped on crash");
    },
    delay: noDelay,
  });
  assert.deepEqual(
    listDrafts(dir).map((d) => d.id),
    [newId],
    "after index swap, only newId is offered (zero duplicate window)",
  );
  assert.equal(textOf((await loadDraft(dir, newId))!.bytes), "OLD-PDF");

  // Unique temp files left behind by a hard kill are scrubbed on clean exit for this session only.
  const orphanTmp = createDraftTempPath(dir, newId);
  writeFileSync(orphanTmp, bytesOf("partial"));
  cleanExitDrafts(dir, [newId]);
  assert.equal(existsSync(orphanTmp), false, "unique temp copy of session draft is removed on clean exit");
});

test("repeated restore with atomic adopt preserves drafts across crashes without duplicating entries", async (t) => {
  const dir = tempDir(t, "repeated-restore");
  const session1 = newSessionKey();
  const d1 = draftIdFor(session1, 1);
  const d2 = draftIdFor(session1, 2);
  await saveDraft(dir, { id: d1, name: "one.pdf", origPath: null, bytes: bytesOf("ONE") });
  await saveDraft(dir, { id: d2, name: "two.pdf", origPath: null, bytes: bytesOf("TWO") });

  // Session 2 restores both (with duplicate entry passed defensively), then crashes before saving.
  const session2 = newSessionKey();
  let tabSeq = 0;
  const offered1 = listDrafts(dir);
  const r1 = await restoreDrafts([offered1[0], offered1[0], offered1[1]], {
    load: (id) => loadDraft(dir, id),
    open: async () => ++tabSeq,
    adopt: (oldId, tab) => adoptDraft(dir, oldId, draftIdFor(session2, tab)),
  });
  assert.deepEqual(r1, { restored: 2, kept: [] });
  assert.equal(listDrafts(dir).length, 2, "no duplicate drafts after first restore");

  // Session 3 relaunches after crash and restores again cleanly.
  const session3 = newSessionKey();
  const offered2 = listDrafts(dir);
  const r2 = await restoreDrafts(offered2, {
    load: (id) => loadDraft(dir, id),
    open: async (d) => (textOf(d.bytes) === "TWO" ? null : ++tabSeq), // user cancels password on TWO
    adopt: (oldId, tab) => adoptDraft(dir, oldId, draftIdFor(session3, tab)),
  });
  assert.equal(r2.restored, 1);
  assert.equal(r2.kept.length, 1);
  assert.equal(listDrafts(dir).length, 2, "one adopted into session 3, one kept from session 2");
});

test("signed >25 MB PDF skips early in <50 ms without mutating saveMode; shrunk unsigned >25 MB PDF still recovers", async (t) => {
  const dir = tempDir(t, "size-cap");
  const pfx = generateTestPfx("Recovery Cap Test", "cap-pass");

  // 1. Signed document over a 200 KB cap (mirrors 25 MB cap without allocating 25 MB in every test run).
  const cap = 200_000;
  const big = new PdfEngine();
  big.open(sample(1), "big-signed");
  big.addAttachment("blob.bin", new Uint8Array(randomBytes(cap + 50_000)));
  const signedBytes = big.signDigital({ pfxBytes: pfx, password: "cap-pass" }).bytes;
  big.close();
  assert.ok(signedBytes.length > cap);

  const signedEng = new PdfEngine();
  t.after(() => signedEng.close());
  signedEng.open(signedBytes, "big-signed");
  signedEng.addAnnotation(0, { kind: "Text", at: [50, 50], contents: "edit" });

  const tmpSigned = createDraftTempPath(dir, "d_s_1");
  const t0 = performance.now();
  const resSigned = writeRecoveryDraftToFile(engineCtx(signedEng), tmpSigned, cap);
  const elapsed = performance.now() - t0;
  assert.equal(resSigned.status, "too-large");
  assert.ok(resSigned.bytes >= signedBytes.length);
  assert.equal(existsSync(tmpSigned), false, "no temp file created when provably over cap");
  assert.equal(signedEng.saveMode(), "incremental", "early skip does not flip incrementalFailed");
  assert.ok(elapsed < 50, `early incremental skip should be instant, took ${elapsed.toFixed(1)} ms`);

  // 2. Unsigned document originally OVER cap, shrunk BELOW cap by removing a heavy attachment: MUST still recover!
  const heavy = new PdfEngine();
  t.after(() => heavy.close());
  heavy.open(sample(2), "shrinkable");
  heavy.addAttachment("heavy.bin", new Uint8Array(randomBytes(cap + 50_000)));
  const overCapBytes = heavy.save();
  assert.ok(overCapBytes.length > cap, `original file (${overCapBytes.length}) exceeds cap (${cap})`);

  // Remove the attachment so the serialized draft drops far below cap.
  const [att] = heavy.attachments();
  heavy.deleteAttachment(att.key);
  const tmpShrunk = createDraftTempPath(dir, "d_s_2");
  const resShrunk = writeRecoveryDraftToFile(engineCtx(heavy), tmpShrunk, cap);
  assert.equal(resShrunk.status, "saved", "shrunk PDF below cap MUST be recovered, never discarded by original size");
  assert.ok(resShrunk.bytes <= cap);
  await commitDraftFromTemp(dir, tmpShrunk, { id: "d_s_2", name: "shrinkable.pdf", origPath: null });
  const loaded = await loadDraft(dir, "d_s_2");
  assert.ok(loaded && loaded.bytes.length === resShrunk.bytes);
  const verify = new PdfEngine();
  t.after(() => verify.close());
  assert.equal(verify.open(loaded.bytes, "check").pageCount, 2);
});

test("undo after save and Save As keep recovery drafts accurate and clean", async (t) => {
  const dir = tempDir(t, "undo-save-as");
  const id = draftIdFor(newSessionKey(), 1);
  const e = new PdfEngine();
  t.after(() => e.close());
  e.open(sample(1), "doc");

  // Edit 1 -> autosave draft.
  e.addAnnotation(0, { kind: "Text", at: [50, 50], contents: "before-save" });
  const tmp1 = createDraftTempPath(dir, id);
  assert.equal(writeRecoveryDraftToFile(engineCtx(e), tmp1).status, "saved");
  await commitDraftFromTemp(dir, tmp1, { id, name: "doc.pdf", origPath: "C:\\a\\doc.pdf" });

  // Manual Save -> draft deleted, document clean.
  e.save();
  deleteDraft(dir, id);
  assert.deepEqual(listDrafts(dir), []);

  // Undo across save -> dirty again -> autosave writes the undone state (0 notes).
  const undone = e.undo();
  assert.equal(undone.dirty, true);
  const tmp2 = createDraftTempPath(dir, id);
  assert.equal(writeRecoveryDraftToFile(engineCtx(e), tmp2).status, "saved");
  await commitDraftFromTemp(dir, tmp2, { id, name: "doc.pdf", origPath: "C:\\a\\doc.pdf" });
  const recovered = await loadDraft(dir, id);
  assert.ok(recovered);
  const check = new PdfEngine();
  t.after(() => check.close());
  check.open(recovered.bytes, "check");
  assert.equal(check.annotations(0).length, 0, "recovered draft reflects undone state after save");

  // Save As to new path -> old draft deleted -> new edit creates draft with new name/origPath.
  e.save();
  deleteDraft(dir, id);
  e.setTitle("renamed");
  e.addAnnotation(0, { kind: "Text", at: [60, 60], contents: "after-save-as" });
  const tmp3 = createDraftTempPath(dir, id);
  assert.equal(writeRecoveryDraftToFile(engineCtx(e), tmp3).status, "saved");
  await commitDraftFromTemp(dir, tmp3, { id, name: "renamed.pdf", origPath: "C:\\b\\renamed.pdf" });
  const [meta] = listDrafts(dir);
  assert.equal(meta.name, "renamed.pdf");
  assert.equal(meta.origPath, "C:\\b\\renamed.pdf");
});

test("autosave controller deduplicates idle revisions, blocks overlaps, retries failures, and throttles notices", async () => {
  const ctrl = createAutosaveController();
  let calls = 0;

  // Idle tab with unchanged (gen, rev) saves once and skips on subsequent ticks.
  const tab = { id: 1, dirty: true, gen: 1, rev: 10 };
  const r1 = await ctrl.runCycle([tab], 1, async () => {
    calls++;
    return { status: "saved" };
  });
  const r2 = await ctrl.runCycle([tab], 1, async () => {
    calls++;
    return { status: "saved" };
  });
  assert.deepEqual(r1.saved, [1]);
  assert.deepEqual(r2.unchanged, [1]);
  assert.equal(calls, 1, "idle revision is not serialized twice");

  // Next edit (rev 11) is too large: skipped once, notified once, and NOT re-run while rev stays 11.
  const r3 = await ctrl.runCycle([{ ...tab, rev: 11 }], 1, async () => {
    calls++;
    return { status: "too-large", bytes: 30_000_000, limit: 25_000_000 };
  });
  const r4 = await ctrl.runCycle([{ ...tab, rev: 11 }], 1, async () => {
    calls++;
    return { status: "too-large", bytes: 30_000_000, limit: 25_000_000 };
  });
  assert.equal(r3.skippedTooLarge.length, 1);
  assert.deepEqual(r4.unchanged, [1]);
  assert.equal(calls, 2);
  assert.equal(ctrl.shouldNotify(1, "too-large"), true);
  assert.equal(ctrl.shouldNotify(1, "too-large"), false, "notice throttled while same issue persists");

  // Next edit (rev 12) fails with disk error -> NOT cached, so next tick retries and succeeds!
  let failOnce = true;
  const r5 = await ctrl.runCycle([{ ...tab, rev: 12 }], 1, async () => {
    calls++;
    if (failOnce) {
      failOnce = false;
      throw new Error("ENOSPC");
    }
    return { status: "saved" };
  });
  assert.equal(r5.failed.length, 1);
  assert.equal(ctrl.shouldNotify(1, "failed"), true, "switching from too-large to failed notifies once");
  const r6 = await ctrl.runCycle([{ ...tab, rev: 12 }], 1, async () => {
    calls++;
    return { status: "saved" };
  });
  assert.deepEqual(r6.saved, [1]);
  assert.equal(ctrl.shouldNotify(1, "failed"), true, "notice resets after a successful save");

  // Overlap guard: second tick while first is still running returns overlapped=true immediately.
  let release!: () => void;
  const first = ctrl.runCycle([{ id: 2, dirty: true, gen: 1, rev: 1 }], 2, async () => {
    await new Promise<void>((r) => {
      release = r;
    });
    return { status: "saved" };
  });
  assert.equal(ctrl.isRunning(), true);
  const second = await ctrl.runCycle([{ id: 2, dirty: true, gen: 1, rev: 1 }], 2, async () => {
    throw new Error("must not run while overlapped");
  });
  assert.equal(second.overlapped, true);
  release();
  assert.deepEqual((await first).saved, [2]);
  assert.equal(ctrl.isRunning(), false);
});

test("batch exclusive writer advances suffix on EEXIST race and leaves no partial file on ENOSPC", async (t) => {
  const dir = tempDir(t, "batch-eexist");
  // Simulate another process racing to create both `doc.pdf` and `doc (processed).pdf` after exists() check.
  const createdExternally = new Set<string>();
  const out = writeBatchOutputExclusive(dir, "doc.pdf", bytesOf("RESULT"), {
    exists: (p) => existsSync(p) || createdExternally.has(p.toLowerCase()),
    writeExclusive: (candidate, data) => {
      const low = candidate.toLowerCase();
      if (low.endsWith("doc.pdf") || low.endsWith("doc (processed).pdf")) {
        writeFileSync(candidate, bytesOf("EXTERNAL"));
        createdExternally.add(low);
        throw fsError("EEXIST", "created concurrently");
      }
      writeFileSync(candidate, data, { flag: "wx" });
    },
  });
  assert.ok(out.endsWith("doc (processed 2).pdf"), `advanced past racing files: ${out}`);
  assert.equal(readFileSync(join(dir, "doc.pdf"), "utf8"), "EXTERNAL", "racing file untouched");
  assert.equal(readFileSync(join(dir, "doc (processed).pdf"), "utf8"), "EXTERNAL", "second racing file untouched");
  assert.equal(readFileSync(out, "utf8"), "RESULT");

  // Real default exclusive writer on disk: never overwrites existing file and cleans up temp files.
  const realOut = writeBatchOutputExclusive(dir, "doc.pdf", bytesOf("FOURTH"));
  assert.ok(realOut.endsWith("doc (processed 3).pdf"));
  assert.equal(await readFile(realOut, "utf8"), "FOURTH");
  assert.deepEqual(tmpFilesIn(dir), []);
  await rm(realOut, { force: true });
});

test("deleteDraftAsync and deleteDraftsAsync serialize with concurrent saves and retry transient EBUSY", async (t) => {
  const dir = tempDir(t, "async-delete");
  const session = newSessionKey();
  const keep1 = draftIdFor(session, 1);
  const keep2 = draftIdFor(session, 2);
  const drop1 = draftIdFor(session, 3);
  const drop2 = draftIdFor(session, 4);
  await saveDraft(dir, { id: drop1, name: "d1.pdf", origPath: null, bytes: bytesOf("D1") });
  await saveDraft(dir, { id: drop2, name: "d2.pdf", origPath: null, bytes: bytesOf("D2") });

  // Interleave concurrent saves with async deletes in the same recovery dir: zero lost entries.
  let renameAttempts = 0;
  await Promise.all([
    saveDraft(dir, { id: keep1, name: "k1.pdf", origPath: null, bytes: bytesOf("K1") }),
    deleteDraftAsync(dir, drop1, {
      rename: async (from, to) => {
        if (++renameAttempts <= 2) throw fsError("EBUSY", "index temporarily locked");
        await rename(from, to);
      },
      delay: noDelay,
    }),
    saveDraft(dir, { id: keep2, name: "k2.pdf", origPath: null, bytes: bytesOf("K2") }),
    deleteDraftsAsync(dir, [drop2]),
  ]);

  assert.equal(renameAttempts, 3, "retried transient EBUSY on index rename during delete");
  assert.deepEqual(tmpFilesIn(dir), []);
  assert.deepEqual(
    listDrafts(dir)
      .map((d) => d.id)
      .sort(),
    [keep1, keep2].sort(),
    "concurrent saves survived async deletes without index clobbering",
  );
});
