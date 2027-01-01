// The warning before an action or a save that would break the digital signatures of a signed PDF (FR6.2).
// node --test test/rewrite-guard.test.ts

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  guardEngineCall,
  isRewriteCancelled,
  RewriteCancelledError,
  shouldWarnBeforeSave,
} from "../src/renderer/src/rewrite-guard.ts";

/** A `confirm` that answers `answer` and records which methods it was asked about. */
function confirmAnswering(answer: boolean) {
  const asked: string[] = [];
  const confirm = async (method: string) => {
    asked.push(method);
    return answer;
  };
  return { confirm, asked };
}

test("a rewriting action on a signed document asks, and Cancel stops it", async () => {
  const { confirm, asked } = confirmAnswering(false);
  assert.equal(await guardEngineCall("deletePages", true, confirm), false);
  assert.deepEqual(asked, ["deletePages"]);

  const cancelled = new RewriteCancelledError("deletePages");
  assert.equal(isRewriteCancelled(cancelled), true);
  assert.equal(isRewriteCancelled(new Error("other failure")), false);
});

test("Continue lets a rewriting action on a signed document run", async () => {
  const { confirm, asked } = confirmAnswering(true);
  assert.equal(await guardEngineCall("flatten", true, confirm), true);
  assert.equal(await guardEngineCall("exportCompressed", async () => true, confirm), true);
  assert.deepEqual(asked, ["flatten", "exportCompressed"]);
});

test("a rewriting action on an unsigned document is never asked", async () => {
  const { confirm, asked } = confirmAnswering(false);
  assert.equal(await guardEngineCall("deletePages", false, confirm), true);
  assert.equal(await guardEngineCall("editText", async () => false, confirm), true);
  assert.deepEqual(asked, []);
});

test("an appendable action on a signed document is not asked, and the document is not even looked up", async () => {
  const { confirm, asked } = confirmAnswering(false);
  let lookups = 0;
  const signed = async () => {
    lookups++;
    return true;
  };
  for (const method of ["addAnnotation", "setField", "save", "info"]) {
    assert.equal(await guardEngineCall(method, signed, confirm), true, `${method} goes ahead`);
  }
  assert.deepEqual(asked, []);
  assert.equal(lookups, 0);
});

test("a confirm that throws, or no confirm at all, counts as Cancel; a failed lookup counts as signed", async () => {
  const throwing = async (): Promise<boolean> => {
    throw new Error("dialog failed");
  };
  assert.equal(await guardEngineCall("sanitizeMetadata", true, throwing), false);
  assert.equal(await guardEngineCall("sanitizeMetadata", true, null), false);

  const { confirm, asked } = confirmAnswering(false);
  const failedLookup = async (): Promise<boolean> => {
    throw new Error("no document");
  };
  assert.equal(await guardEngineCall("cropPages", failedLookup, confirm), false);
  assert.deepEqual(asked, ["cropPages"], "the person is still asked");
});

test("the save warning is shown only when a signed document will be rewritten", () => {
  assert.equal(shouldWarnBeforeSave(true, "rewrite"), true);
  assert.equal(shouldWarnBeforeSave(true, "incremental"), false);
  assert.equal(shouldWarnBeforeSave(false, "normal"), false);
  assert.equal(shouldWarnBeforeSave(false, "rewrite"), false);
});

test("M1: OCR actions warn before running on a signed document and cancel cleanly", async () => {
  const { confirm: cancel, asked: askedCancel } = confirmAnswering(false);
  assert.equal(await guardEngineCall("ocrPages", true, cancel), false);
  assert.equal(await guardEngineCall("ocrPage", true, cancel), false);
  assert.deepEqual(askedCancel, ["ocrPages", "ocrPage"]);

  const { confirm: allow, asked: askedAllow } = confirmAnswering(true);
  assert.equal(await guardEngineCall("ocrPages", true, allow), true);
  assert.equal(await guardEngineCall("ocrPages", false, cancel), true);
  assert.deepEqual(askedAllow, ["ocrPages"]);
});
