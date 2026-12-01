// Generated owner passwords come from a cryptographically secure random source (R4, FR6.4).
// node --test test/random-password.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_ALPHABET,
  randomPassword,
} from "../src/shared/random-password.ts";
import { sample } from "./fixtures.ts";

const PERMISSIONS = { print: true, copy: false, edit: false, annotate: false };

/** Protects a copy with no owner password given, and returns the one the engine generated. */
function generatedOwnerPassword(): string {
  const prototype = mupdf.PDFDocument.prototype;
  const original = prototype.saveToBuffer;
  let options = "";
  prototype.saveToBuffer = function (this: mupdf.PDFDocument, ...args: Parameters<typeof original>) {
    const asked = String(args[0] ?? "");
    if (asked.includes("owner-password=")) options = asked;
    return original.apply(this, args);
  };
  const engine = new PdfEngine();
  try {
    engine.open(sample(1), "to-protect");
    engine.exportProtected({ userPassword: "open-me", permissions: PERMISSIONS });
  } finally {
    prototype.saveToBuffer = original;
    engine.close();
  }
  const match = /owner-password=([^,]+)/.exec(options);
  assert.ok(match, "the protected copy has an owner password");
  return match[1];
}

test("a fixed Math.random does not decide the generated owner password (R4)", () => {
  const original = Math.random;
  Math.random = () => 0.5;
  try {
    const first = generatedOwnerPassword();
    const second = generatedOwnerPassword();
    assert.notEqual(first, second, "two protected copies must not share the generated owner password");
    assert.ok(new Set(first).size > 1, "the password must not be one repeated character");
  } finally {
    Math.random = original;
  }
});

test("a generated password is 24 characters of the alphabet, and different each time", () => {
  const passwords = Array.from({ length: 200 }, () => randomPassword());
  for (const password of passwords) {
    assert.equal(password.length, 24);
    for (const character of password) assert.ok(PASSWORD_ALPHABET.includes(character), `unexpected "${character}"`);
  }
  assert.equal(new Set(passwords).size, passwords.length, "no password may repeat");
  assert.equal(new Set(PASSWORD_ALPHABET).size, 57, "no character is listed twice");
  assert.match(generatedOwnerPassword(), /^[A-HJ-NP-Za-km-z2-9]{24}$/, "the engine uses the same alphabet and length");
});

test("a byte in the biased range is drawn again instead of favouring some characters", (t) => {
  // 256 is not a multiple of 57: the bytes 228 to 255 would make the first 28 characters likelier.
  const draws = [255, 228, 227, 0];
  const getRandomValues = t.mock.method(crypto, "getRandomValues", (bytes: Uint8Array) => {
    bytes.fill(draws.shift() ?? 1);
    return bytes;
  });
  assert.equal(randomPassword(16), "9".repeat(16), "255 and 228 are refused, 227 is the last character");
  assert.equal(getRandomValues.mock.callCount(), 3);
  assert.equal(randomPassword(16), "A".repeat(16), "0 is the first character");
});

test("an out-of-range or invalid password length is refused", () => {
  for (const length of [0, -1, 15, 128, 24.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => randomPassword(length), RangeError, `length ${length}`);
  }
  assert.equal(randomPassword(MIN_PASSWORD_LENGTH).length, MIN_PASSWORD_LENGTH);
  assert.equal(randomPassword(MAX_PASSWORD_LENGTH).length, MAX_PASSWORD_LENGTH);
});
