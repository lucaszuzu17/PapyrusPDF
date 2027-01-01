import * as mupdf from "mupdf";
import forge from "node-forge";
import { translate, type UiLang } from "../shared/i18n.ts";
import { bytesToBinaryString, certCN } from "./sign-shared.ts";
import type { SignatureVerifyInfo } from "./types.ts";

/**
 * Extended offline verification result separating cryptographic integrity from certificate trust.
 * Assignable to `SignatureVerifyInfo` so callers remain compatible while Wave 2 surfaces the new fields.
 */
export interface VerifiedSignatureInfo extends SignatureVerifyInfo {
  /** True when the embedded signer certificate is outside its validity period at verification time. */
  certExpired: boolean;
  /** Offline verification never consults a CA trust store or OCSP/CRL revocation service. */
  trustVerified: false;
  /** True when the embedded signer certificate's subject matches its issuer. */
  selfSigned: boolean;
}

/**
 * Verifies offline every PKCS#7/CMS digital signature in the PDF:
 * checks /ByteRange integrity, the SHA-256/SHA-1/SHA-384/SHA-512 digest and the embedded certificate's RSA signature.
 */
export function verifyPdfSignatures(
  pdfBytes: Uint8Array,
  password = "",
  /** Of the notes and of the names a signature does not give. */
  lang: UiLang = "pt",
): VerifiedSignatureInfo[] {
  const doc = mupdf.Document.openDocument(pdfBytes, "application/pdf").asPDF();
  if (!doc) return [];
  if (doc.needsPassword() && password) doc.authenticatePassword(password);

  const out: VerifiedSignatureInfo[] = [];
  const seenSigObj = new Set<number>();

  try {
    const inspectSig = (fieldName: string, sigObj: mupdf.PDFObject) => {
      const resolved = sigObj.isIndirect() ? sigObj.resolve() : sigObj;
      if (!resolved.isDictionary()) return;
      const num = sigObj.isIndirect() ? sigObj.asIndirect() : -1;
      if (num > 0 && seenSigObj.has(num)) return;
      if (num > 0) seenSigObj.add(num);

      const brObj = resolved.get("ByteRange");
      const ctObj = resolved.get("Contents");
      if (!brObj.isArray() || brObj.length < 4 || ctObj.isNull()) return;

      // through the text: asNumber gives a 32-bit float, which is not exact for positions after about 16 MB
      const range: number[] = [];
      brObj.forEach((v) => {
        range.push(Number(v.resolve().toString()));
      });
      const [b0, b1, b2, b3] = range;
      const subFilter = resolved.get("SubFilter").isName() ? resolved.get("SubFilter").asName() : "";
      const reason = resolved.get("Reason").isString() ? resolved.get("Reason").asString() : "";
      const location = resolved.get("Location").isString() ? resolved.get("Location").asString() : "";
      const mDate = resolved.get("M").isString() ? resolved.get("M").asString() : "";

      const rangeValid = leavesOutOnly(range, pdfBytes, ctObj);
      const coversWholeDocument = rangeValid && b2 + b3 === pdfBytes.length;

      let signerName = resolved.get("Name").isString()
        ? resolved.get("Name").asString()
        : translate(lang, "engine.unknownSigner");
      let issuer = "";
      let serial = "";
      let validFrom = "";
      let validTo = "";
      let signingTime = mDate;
      let integrityValid = false;
      let certExpired = false;
      let selfSigned = false;
      let status: SignatureVerifyInfo["status"] = "invalid";
      let note = "";

      try {
        const rawDer = trimDerPadding(ctObj.asByteString());
        const bin = bytesToBinaryString(rawDer);
        const asn1 = forge.asn1.fromDer(forge.util.createBuffer(bin, "raw"), false);
        const p7 = forge.pkcs7.messageFromAsn1(asn1) as forge.pkcs7.PkcsSignedData & {
          rawCapture?: {
            digestAlgorithm?: string;
            authenticatedAttributes?: forge.asn1.Asn1[];
            signature?: string;
          };
          certificates?: forge.pki.Certificate[];
        };

        const certs = p7.certificates ?? [];
        const rawCap = p7.rawCapture;
        if (certs.length) {
          // Identifies the signer's certificate (leaf: not the issuer of another in the chain, or the first one)
          const issuerSet = new Set(certs.map((c) => certCN(c.issuer.attributes, lang)));
          const leaf = certs.find((c) => !issuerSet.has(certCN(c.subject.attributes, lang))) ?? certs[0];
          signerName = certCN(leaf.subject.attributes, lang);
          issuer = certCN(leaf.issuer.attributes, lang);
          serial = leaf.serialNumber;
          validFrom = leaf.validity.notBefore.toISOString();
          validTo = leaf.validity.notAfter.toISOString();
          const now = new Date();
          certExpired = now > leaf.validity.notAfter || now < leaf.validity.notBefore;
          selfSigned = leaf.subject.hash === leaf.issuer.hash;

          if (!rangeValid) note = translate(lang, "engine.verifyBadRange");
          else if (!rawCap) note = translate(lang, "engine.verifyBadSignature");
          else {
            const part1 = pdfBytes.subarray(b0, b0 + b1);
            const part2 = pdfBytes.subarray(b2, b2 + b3);
            const signedBytes = new Uint8Array(part1.length + part2.length);
            signedBytes.set(part1, 0);
            signedBytes.set(part2, part1.length);

            // Detects the hash algorithm
            const oid = rawCap.digestAlgorithm ? forge.asn1.derToOid(rawCap.digestAlgorithm) : forge.pki.oids.sha256;
            const mdName =
              oid === forge.pki.oids.sha1
                ? "sha1"
                : oid === forge.pki.oids.sha384
                  ? "sha384"
                  : oid === forge.pki.oids.sha512
                    ? "sha512"
                    : "sha256";
            const digests = forge.md as Record<typeof mdName, { create(): forge.md.MessageDigest }>;
            const md = digests[mdName].create();
            md.update(bytesToBinaryString(signedBytes), "raw");
            const computedDigest = md.digest().getBytes();

            // Compares it with messageDigest in the authenticatedAttributes (or directly if there are no attributes)
            const authAttrs = rawCap.authenticatedAttributes;
            let digestOk = false;
            let sigOk = false;

            if (authAttrs?.length) {
              for (const attr of authAttrs) {
                const attrOid = forge.asn1.derToOid((attr.value as forge.asn1.Asn1[])[0].value as string);
                const vals = (attr.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[];
                if (attrOid === forge.pki.oids.messageDigest && vals?.[0]) {
                  digestOk = (vals[0].value as string) === computedDigest;
                } else if (attrOid === forge.pki.oids.signingTime && vals?.[0]) {
                  signingTime = String(vals[0].value);
                }
              }
              // Verifies the RSA signature over the SET OF authenticatedAttributes
              if (digestOk && rawCap.signature && "verify" in leaf.publicKey) {
                const setAsn1 = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, authAttrs);
                const attrDer = forge.asn1.toDer(setAsn1).getBytes();
                const md2 = digests[mdName].create();
                md2.update(attrDer, "raw");
                try {
                  sigOk = (leaf.publicKey as forge.pki.rsa.PublicKey).verify(md2.digest().getBytes(), rawCap.signature);
                } catch {
                  sigOk = false;
                }
              }
            } else if (rawCap.signature && "verify" in leaf.publicKey) {
              digestOk = true;
              try {
                sigOk = (leaf.publicKey as forge.pki.rsa.PublicKey).verify(computedDigest, rawCap.signature);
              } catch {
                sigOk = false;
              }
            }

            integrityValid = digestOk && sigOk;
            if (!digestOk) {
              status = "tampered";
              note = translate(lang, "engine.verifyTampered");
            } else if (!sigOk) {
              status = "invalid";
              note = translate(lang, "engine.verifyBadSignature");
            } else {
              status = "valid";
              note = translate(lang, coversWholeDocument ? "engine.verifyValid" : "engine.verifyLaterChanges");
            }
          }
        }
      } catch (e) {
        status = "invalid";
        note = translate(lang, "engine.verifyUnreadable", { msg: e instanceof Error ? e.message : String(e) });
      }

      out.push({
        fieldName,
        signerName,
        issuer,
        serial,
        validFrom,
        validTo,
        signingTime,
        reason,
        location,
        subFilter,
        integrityValid,
        coversWholeDocument,
        status,
        note,
        certExpired,
        trustVerified: false,
        selfSigned,
      });
    };

    forEachSignatureValue(doc, inspectSig, lang);
  } finally {
    doc.destroy();
  }
  return out;
}

/**
 * Calls `visit` with each signature field that has a value (`/FT /Sig` with a `/V`): first the
 * fields listed in `/AcroForm`, then, as a fallback, the signature widgets on the pages. A signature
 * listed in both places is visited twice; callers that care skip repeats by object number. A field with no
 * name gets one in `lang`.
 */
function forEachSignatureValue(
  doc: mupdf.PDFDocument,
  visit: (fieldName: string, sigObj: mupdf.PDFObject) => void,
  lang: UiLang = "pt",
): void {
  const root = doc.getTrailer().get("Root").resolve();
  const acro = root.get("AcroForm");
  if (acro.isDictionary()) {
    const fields = acro.get("Fields");
    if (fields.isArray()) {
      fields.forEach((f) => {
        const fd = f.isIndirect() ? f.resolve() : f;
        if (!fd.isDictionary()) return;
        const ft = fd.get("FT").isName() ? fd.get("FT").asName() : "";
        const v = fd.get("V");
        if (ft === "Sig" && !v.isNull()) {
          const name = fd.get("T").isString() ? fd.get("T").asString() : translate(lang, "engine.signatureField");
          visit(name, v);
        }
      });
    }
  }
  // Fallback: signature widgets on the pages
  const n = doc.countPages();
  for (let i = 0; i < n; i++) {
    const annots = doc.findPage(i).get("Annots");
    if (!annots.isArray()) continue;
    annots.forEach((a) => {
      const ad = a.isIndirect() ? a.resolve() : a;
      if (!ad.isDictionary()) return;
      if (ad.get("FT").isName() && ad.get("FT").asName() === "Sig" && !ad.get("V").isNull()) {
        const name = ad.get("T").isString()
          ? ad.get("T").asString()
          : translate(lang, "engine.signatureFieldPage", { n: i + 1 });
        visit(name, ad.get("V"));
      }
    });
  }
}

/**
 * Does the document have at least one digital signature? True when a signature field has a value:
 * the same fields `verifyPdfSignatures` checks, so the two never disagree about a document.
 * Exits early on the first matching signature to avoid scanning all pages on large documents.
 */
export function documentHasSignatures(doc: mupdf.PDFDocument): boolean {
  const root = doc.getTrailer().get("Root").resolve();
  const acro = root.get("AcroForm");
  if (acro.isDictionary()) {
    const fields = acro.get("Fields");
    if (fields.isArray()) {
      const count = fields.length;
      for (let i = 0; i < count; i++) {
        const f = fields.get(i);
        const fd = f.isIndirect() ? f.resolve() : f;
        if (!fd.isDictionary()) continue;
        if (fd.get("FT").isName() && fd.get("FT").asName() === "Sig" && !fd.get("V").isNull()) return true;
      }
    }
  }
  const n = doc.countPages();
  for (let i = 0; i < n; i++) {
    const annots = doc.findPage(i).get("Annots");
    if (!annots.isArray()) continue;
    const count = annots.length;
    for (let j = 0; j < count; j++) {
      const a = annots.get(j);
      const ad = a.isIndirect() ? a.resolve() : a;
      if (!ad.isDictionary()) continue;
      if (ad.get("FT").isName() && ad.get("FT").asName() === "Sig" && !ad.get("V").isNull()) return true;
    }
  }
  return false;
}

/**
 * Does the /ByteRange cover the file from its first byte, leaving out nothing but the signature's own /Contents
 * (a hexadecimal string, with its "<" and ">")? Whatever else it left out could be changed and still look signed.
 */
function leavesOutOnly(range: number[], file: Uint8Array, contents: mupdf.PDFObject): boolean {
  const [b0, b1, b2, b3] = range;
  if (range.length !== 4 || !range.every((n) => Number.isSafeInteger(n) && n >= 0)) return false;
  if (b0 !== 0 || b2 < b1 + 2 || b2 + b3 > file.length || !contents.isString()) return false;
  if (file[b1] !== 0x3c || file[b2 - 1] !== 0x3e) return false;
  const hex = Buffer.from(file.buffer, file.byteOffset + b1 + 1, b2 - b1 - 2)
    .toString("latin1")
    .replace(/\s/g, "");
  if (!/^[0-9a-f]*$/i.test(hex)) return false;
  const left = Buffer.from(hex.length % 2 ? `${hex}0` : hex, "hex");
  return left.equals(contents.asByteString());
}

/** Cuts off the zero padding after the root DER object (standard in /Contents of PDF signatures). */
function trimDerPadding(raw: Uint8Array): Uint8Array {
  if (raw.length < 2 || raw[0] !== 0x30) return raw;
  const b1 = raw[1];
  if (b1 < 0x80) return raw.subarray(0, Math.min(raw.length, 2 + b1));
  const numLenBytes = b1 & 0x7f;
  if (numLenBytes === 0 || numLenBytes > 4 || 2 + numLenBytes > raw.length) return raw;
  let len = 0;
  for (let i = 0; i < numLenBytes; i++) len = (len << 8) | raw[2 + i];
  const total = 2 + numLenBytes + len;
  return total > 0 && total <= raw.length ? raw.subarray(0, total) : raw;
}
