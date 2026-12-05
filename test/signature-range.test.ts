// A signature counts only when the part of the file it leaves out is exactly its own /Contents: a larger
// gap would let anyone change what is inside it.
// node --test test/signature-range.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import forge from "node-forge";
import { PdfEngine } from "../src/engine/core.ts";
import { generateTestPfx } from "../src/engine/sign.ts";
import { verifyPdfSignatures } from "../src/engine/sign-verify.ts";
import { translate } from "../src/shared/i18n.ts";
import { sample } from "./fixtures.ts";

const PASSWORD = "signature-range-test";
const pfx = generateTestPfx("Range Tester", PASSWORD);
const latin = (bytes: Uint8Array): string => Buffer.from(bytes).toString("latin1");

const signed = (() => {
  const e = new PdfEngine();
  e.open(sample(2), "to-sign");
  const { bytes } = e.signDigital({ pfxBytes: pfx, password: PASSWORD });
  e.close();
  return bytes;
})();

const LEN = signed.length;
const range = /\/ByteRange\s*(\[0\s+(\d+)\s+(\d+)\s+\d+\s*\] *)/.exec(latin(signed));
assert.ok(range);
const [START, END] = [Number(range[2]), Number(range[3])]; // of /Contents, from its "<" to after its ">"

const bags = forge.pkcs12.pkcs12FromAsn1(
  forge.asn1.fromDer(forge.util.createBuffer(latin(pfx), "raw")),
  false,
  PASSWORD,
);
const { pkcs8ShroudedKeyBag, certBag } = forge.pki.oids;
const key = bags.getBags({ bagType: pkcs8ShroudedKeyBag })[pkcs8ShroudedKeyBag]?.[0].key as forge.pki.rsa.PrivateKey;
const certificate = bags.getBags({ bagType: certBag })[certBag]?.[0].cert as forge.pki.Certificate;

/** The same file, with another /ByteRange, signed again with the signer's own key over that range. */
function signedOver(text: string): Uint8Array {
  const out = new Uint8Array(signed);
  assert.ok(range && text.length <= range[1].length);
  const at = range.index + range[0].length - range[1].length;
  out.set(Buffer.from(text.padEnd(range[1].length, " "), "latin1"), at);
  const [b0, b1, b2, b3] = text.slice(1, -1).split(" ").map(Number);
  const content = latin(out.subarray(b0, b0 + b1)) + latin(out.subarray(b2, b2 + b3));
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(content, "raw");
  p7.addCertificate(certificate);
  const { contentType, messageDigest, data, sha256 } = forge.pki.oids;
  p7.addSigner({
    key,
    certificate,
    digestAlgorithm: sha256,
    authenticatedAttributes: [{ type: contentType, value: data }, { type: messageDigest }],
  });
  p7.sign({ detached: true });
  const hex = forge.util.bytesToHex(forge.asn1.toDer(p7.toAsn1()).getBytes()).padEnd(END - START - 2, "0");
  out.set(Buffer.from(hex, "latin1"), START + 1);
  return out;
}

const check = (bytes: Uint8Array) => {
  const [s, ...others] = verifyPdfSignatures(bytes, "", "en");
  assert.equal(others.length, 0);
  return { status: s.status, whole: s.coversWholeDocument, intact: s.integrityValid, note: s.note };
};

test("a range that leaves out exactly the signature is valid", () => {
  const s = check(signedOver(`[0 ${START} ${END} ${LEN - END}]`));
  assert.deepEqual([s.status, s.whole, s.intact], ["valid", true, true]);
});

const hostile: Record<string, string> = {
  "leaves out page content before the signature": `[0 30 ${END} ${LEN - END}]`,
  "leaves out bytes after the signature": `[0 ${START} ${END + 2} ${LEN - END - 2}]`,
  "covers nothing": `[0 0 ${LEN} 0]`,
  "does not start at the beginning of the file": `[5 ${START - 5} ${END} ${LEN - END}]`,
  "covers part of the signature itself": `[0 ${START} ${END - 10} ${LEN - END + 10}]`,
  "has a number that is not whole": `[0 ${START}.5 ${END} ${LEN - END}]`,
  "has more than four numbers": `[0 ${START} ${END} ${LEN - END} 0]`,
};
for (const [name, text] of Object.entries(hostile)) {
  test(`regression: a signature whose range ${name} is not valid`, () => {
    const s = check(signedOver(text));
    assert.deepEqual([s.status, s.whole, s.intact], ["invalid", false, false]);
    assert.equal(s.note, translate("en", "engine.verifyBadRange"));
  });
}

test("a change in a byte the range covers is still reported as tampered", () => {
  const out = new Uint8Array(signed);
  out[START - 400] ^= 1;
  const [s] = verifyPdfSignatures(out, "", "en");
  assert.notEqual(s?.status, "valid");
});
