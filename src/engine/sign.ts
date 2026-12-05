// Offline cryptographic digital signature (ICP-Brasil A1 .pfx/.p12 — adbe.pkcs7.detached).
// The verification, of integrity only, is in sign-verify.ts.
import * as mupdf from "mupdf";
import forge from "node-forge";
import { formatDateTime, translate, type UiLang } from "../shared/i18n.ts";
import { binaryStringToBytes, bytesToBinaryString, certCN } from "./sign-shared.ts";
import type { DigitalSignOptions, PfxCertInfo } from "./types.ts";

const SIG_PLACEHOLDER_BYTES = 16384; // 16 KB in DER (32768 hex chars) — fits complete ICP-Brasil chains

function parsePfxInternal(
  pfxBytes: Uint8Array,
  password: string,
  lang: UiLang,
): {
  cert: forge.pki.Certificate;
  chain: forge.pki.Certificate[];
  key: forge.pki.PrivateKey;
  info: PfxCertInfo;
} {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const der = forge.util.createBuffer(bytesToBinaryString(pfxBytes), "raw");
    const asn1 = forge.asn1.fromDer(der);
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/MAC|password|Invalid/i.test(msg)) throw new Error(translate(lang, "engine.pfxBadPassword"));
    throw new Error(translate(lang, "engine.pfxUnreadable", { msg }));
  }

  const keyBags = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ];
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];

  const keyBag = keyBags.find((b) => b.key);
  if (!keyBag?.key) throw new Error(translate(lang, "engine.pfxNoKey"));
  const certs = certBags.map((b) => b.cert).filter((c): c is forge.pki.Certificate => !!c);
  if (!certs.length) throw new Error(translate(lang, "engine.pfxNoCertificate"));

  // Selects the certificate that matches the private key (by localKeyId or RSA modulus)
  const keyLocalId = keyBag.attributes?.localKeyId?.[0];
  let signerCert = certs[0];
  if (keyLocalId) {
    const matched = certBags.find((b) => b.cert && b.attributes?.localKeyId?.[0] === keyLocalId)?.cert;
    if (matched) signerCert = matched;
  } else if ("n" in keyBag.key) {
    const kn = (keyBag.key as forge.pki.rsa.PrivateKey).n.toString(16);
    const matched = certs.find(
      (c) => "n" in c.publicKey && (c.publicKey as forge.pki.rsa.PublicKey).n.toString(16) === kn,
    );
    if (matched) signerCert = matched;
  }

  const now = new Date();
  const validFrom = signerCert.validity.notBefore.toISOString();
  const validTo = signerCert.validity.notAfter.toISOString();
  const info: PfxCertInfo = {
    commonName: certCN(signerCert.subject.attributes, lang),
    issuer: certCN(signerCert.issuer.attributes, lang),
    serial: signerCert.serialNumber,
    validFrom,
    validTo,
    expired: now > signerCert.validity.notAfter || now < signerCert.validity.notBefore,
  };
  return { cert: signerCert, chain: certs, key: keyBag.key, info };
}

/** Reads the metadata of an A1 certificate (.pfx / .p12) without changing any PDF. */
export function inspectPfx(pfxBytes: Uint8Array, password: string, lang: UiLang = "pt"): PfxCertInfo {
  return parsePfxInternal(pfxBytes, password, lang).info;
}

function pdfDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const tzMin = -d.getTimezoneOffset();
  const sign = tzMin >= 0 ? "+" : "-";
  const abs = Math.abs(tzMin);
  return `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}${sign}${pad(Math.floor(abs / 60))}'${pad(abs % 60)}'`;
}

function winAnsiHexSimple(s: string): string {
  let hex = "";
  for (const ch of s) {
    const u = ch.codePointAt(0)!;
    const b = (u >= 0x20 && u <= 0x7e) || (u >= 0xa0 && u <= 0xff) ? u : 0x3f;
    hex += b.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Signs a PDF with an A1 certificate (.pfx/.p12), making a standard ISO 32000-1 signature
 * (`adbe.pkcs7.detached`, SHA-256) with the full chain embedded and an optional visual stamp.
 */
export function signPdfBytes(
  pdfBytes: Uint8Array,
  opts: DigitalSignOptions,
  password = "",
  /** Append the signature to `pdfBytes` (incremental save) so earlier signatures stay valid (FR6.2). */
  append = false,
  /** Of the messages and of the visible seal. */
  lang: UiLang = "pt",
): { bytes: Uint8Array; cert: PfxCertInfo } {
  const { cert, chain, key, info } = parsePfxInternal(opts.pfxBytes, opts.password, lang);
  const doc = mupdf.Document.openDocument(pdfBytes, "application/pdf").asPDF();
  if (!doc) throw new Error(translate(lang, "engine.signInvalidPdf"));
  if (doc.needsPassword() && password) doc.authenticatePassword(password);

  try {
    const now = new Date();
    const sigName = `PapyrusSig_${now.getTime()}`;

    // /Sig dictionary with a fixed placeholder for /ByteRange and /Contents
    const sigDict = doc.newDictionary();
    sigDict.put("Type", doc.newName("Sig"));
    sigDict.put("Filter", doc.newName("Adobe.PPKLite"));
    sigDict.put("SubFilter", doc.newName("adbe.pkcs7.detached"));
    sigDict.put("Name", doc.newString(info.commonName));
    sigDict.put("M", doc.newString(pdfDate(now)));
    if (opts.reason?.trim()) sigDict.put("Reason", doc.newString(opts.reason.trim()));
    if (opts.location?.trim()) sigDict.put("Location", doc.newString(opts.location.trim()));
    if (opts.contactInfo?.trim()) sigDict.put("ContactInfo", doc.newString(opts.contactInfo.trim()));

    const brArr = doc.newArray();
    brArr.push(0);
    brArr.push(111111111);
    brArr.push(222222222);
    brArr.push(333333333);
    sigDict.put("ByteRange", brArr);

    // Fills with 0xAA to find and replace safely
    const placeholder = new Uint8Array(SIG_PLACEHOLDER_BYTES);
    placeholder.fill(0xaa);
    sigDict.put("Contents", doc.newByteString(placeholder));
    const sigRef = doc.addObject(sigDict);

    // Signature widget field (visible or invisible)
    const pageIdx = opts.visible ? Math.max(0, Math.min(doc.countPages() - 1, opts.visible.page)) : 0;
    const pageObj = doc.findPage(pageIdx);
    const page = doc.loadPage(pageIdx) as mupdf.PDFPage;
    const inv = mupdf.Matrix.invert(page.getTransform());
    page.destroy();

    const widget = doc.newDictionary();
    widget.put("Type", doc.newName("Annot"));
    widget.put("Subtype", doc.newName("Widget"));
    widget.put("FT", doc.newName("Sig"));
    widget.put("T", doc.newString(sigName));
    widget.put("V", sigRef);
    widget.put("P", pageObj);
    widget.put("F", 132); // Print | Locked

    const rectArr = doc.newArray();
    if (opts.visible) {
      const [tx0, ty0, tx1, ty1] = mupdf.Rect.transform(opts.visible.rect, inv);
      const x0 = Math.min(tx0, tx1),
        y0 = Math.min(ty0, ty1);
      const x1 = Math.max(tx0, tx1),
        y1 = Math.max(ty0, ty1);
      const w = Math.max(120, x1 - x0),
        h = Math.max(40, y1 - y0);
      rectArr.push(x0);
      rectArr.push(y0);
      rectArr.push(x0 + w);
      rectArr.push(y0 + h);

      // Visual appearance of the digital signature (sharp vector seal)
      const fReg = doc.newDictionary();
      fReg.put("Type", doc.newName("Font"));
      fReg.put("Subtype", doc.newName("Type1"));
      fReg.put("BaseFont", doc.newName("Helvetica"));
      fReg.put("Encoding", doc.newName("WinAnsiEncoding"));
      const fBold = doc.newDictionary();
      fBold.put("Type", doc.newName("Font"));
      fBold.put("Subtype", doc.newName("Type1"));
      fBold.put("BaseFont", doc.newName("Helvetica-Bold"));
      fBold.put("Encoding", doc.newName("WinAnsiEncoding"));
      const fd = doc.newDictionary();
      fd.put("F1", doc.addObject(fReg));
      fd.put("F2", doc.addObject(fBold));
      const res = doc.newDictionary();
      res.put("Font", fd);

      const date = translate(lang, "engine.sealDate", { date: formatDateTime(now, lang) });
      const reason = opts.reason?.trim().slice(0, 44);
      const location = opts.location?.trim().slice(0, 44);
      const small = { bold: false, sz: 7, col: "0.3 0.3 0.3" };
      const lines = [
        { txt: translate(lang, "engine.sealTitle"), bold: true, sz: 7.5, col: "0.08 0.32 0.16" },
        { txt: info.commonName.slice(0, 46), bold: true, sz: 9, col: "0.1 0.1 0.1" },
        { txt: date, bold: false, sz: 7.5, col: "0.25 0.25 0.25" },
        ...(reason ? [{ txt: translate(lang, "engine.sealReason", { v: reason }), ...small }] : []),
        ...(location ? [{ txt: translate(lang, "engine.sealLocation", { v: location }), ...small }] : []),
      ];
      let ops = `q 0.96 0.98 0.96 rg 0.12 0.45 0.22 RG 1 w 0.5 0.5 ${(w - 1).toFixed(2)} ${(h - 1).toFixed(2)} re B `;
      let ty = h - 11;
      for (const ln of lines) {
        if (ty < 4) break;
        ops += `BT ${ln.col} rg /${ln.bold ? "F2" : "F1"} ${ln.sz} Tf 1 0 0 1 6 ${ty.toFixed(2)} Tm <${winAnsiHexSimple(ln.txt)}> Tj ET `;
        ty -= ln.sz + 2.5;
      }
      ops += "Q";

      const apDict = doc.newDictionary();
      apDict.put("Type", doc.newName("XObject"));
      apDict.put("Subtype", doc.newName("Form"));
      const bbox = doc.newArray();
      bbox.push(0);
      bbox.push(0);
      bbox.push(w);
      bbox.push(h);
      apDict.put("BBox", bbox);
      apDict.put("Resources", res);
      const apRef = doc.addStream(ops, apDict);
      const ap = doc.newDictionary();
      ap.put("N", apRef);
      widget.put("AP", ap);
    } else {
      rectArr.push(0);
      rectArr.push(0);
      rectArr.push(0);
      rectArr.push(0);
    }
    widget.put("Rect", rectArr);
    const widgetRef = doc.addObject(widget);

    // Attaches the widget to the page and to the /AcroForm
    let annots = pageObj.get("Annots");
    if (!annots.isArray()) {
      annots = doc.newArray();
      pageObj.put("Annots", annots);
    }
    annots.push(widgetRef);

    const root = doc.getTrailer().get("Root").resolve();
    let acro = root.get("AcroForm");
    if (!acro.isDictionary()) {
      acro = doc.newDictionary();
      root.put("AcroForm", acro);
    }
    let fields = acro.get("Fields");
    if (!fields.isArray()) {
      fields = doc.newArray();
      acro.put("Fields", fields);
    }
    fields.push(widgetRef);
    acro.put("SigFlags", 3); // SignaturesExist | AppendOnly

    // Saves without objstms so that /ByteRange and /Contents are in clear text in the file.
    // Appending keeps the bytes earlier signatures cover exactly as they were.
    const buf = doc.saveToBuffer(append ? "incremental" : "compress");
    const raw = new Uint8Array(buf.asUint8Array());
    buf.destroy();

    // Finds /Contents <AAAA...> (without .toUpperCase(), because 0xDF -> "SS" shifts the byte indexes!)
    const rawLatin = bytesToBinaryString(raw);
    const upperNeedle = `<${"AA".repeat(SIG_PLACEHOLDER_BYTES)}>`;
    const lowerNeedle = `<${"aa".repeat(SIG_PLACEHOLDER_BYTES)}>`;
    let contentsStart = rawLatin.indexOf(upperNeedle);
    if (contentsStart < 0) contentsStart = rawLatin.indexOf(lowerNeedle);
    if (contentsStart < 0) throw new Error(translate(lang, "engine.signNoPlaceholder"));
    const contentsEnd = contentsStart + upperNeedle.length;

    const brPattern = /\[0\s+111111111\s+222222222\s+333333333\]/;
    const brMatch = brPattern.exec(rawLatin);
    if (!brMatch) throw new Error(translate(lang, "engine.signNoByteRange"));

    const b0 = 0;
    const b1 = contentsStart;
    const b2 = contentsEnd;
    const b3 = raw.length - contentsEnd;
    const newBr = `[${b0} ${b1} ${b2} ${b3}]`;
    if (newBr.length > brMatch[0].length) throw new Error(translate(lang, "engine.signFileTooLarge"));
    const paddedBr = newBr.padEnd(brMatch[0].length, " ");

    // Writes the exact ByteRange to the buffer
    for (let i = 0; i < paddedBr.length; i++) raw[brMatch.index + i] = paddedBr.charCodeAt(i);

    // Builds the signed bytes (everything outside <Contents>)
    const part1 = raw.subarray(0, b1);
    const part2 = raw.subarray(b2, b2 + b3);
    const signedContent = new Uint8Array(part1.length + part2.length);
    signedContent.set(part1, 0);
    signedContent.set(part2, part1.length);

    // Creates the PKCS#7 / CMS Detached Signature (SHA-256)
    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(bytesToBinaryString(signedContent), "raw");
    for (const c of chain) p7.addCertificate(c);
    p7.addSigner({
      key: key as forge.pki.rsa.PrivateKey,
      certificate: cert,
      digestAlgorithm: forge.pki.oids.sha256,
      authenticatedAttributes: [
        { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
        { type: forge.pki.oids.messageDigest },
        { type: forge.pki.oids.signingTime, value: now as unknown as string },
      ],
    });
    p7.sign({ detached: true });

    const derBytes = forge.asn1.toDer(p7.toAsn1()).getBytes();
    const sigHex = forge.util.bytesToHex(derBytes);
    if (sigHex.length > SIG_PLACEHOLDER_BYTES * 2) {
      throw new Error(translate(lang, "engine.signTooLong", { n: sigHex.length / 2 }));
    }
    const paddedHex = sigHex.padEnd(SIG_PLACEHOLDER_BYTES * 2, "0");
    for (let i = 0; i < paddedHex.length; i++) raw[contentsStart + 1 + i] = paddedHex.charCodeAt(i);

    return { bytes: raw, cert: info };
  } finally {
    doc.destroy();
  }
}

/** Makes a self-signed test A1 certificate in PKCS#12 format (.pfx) — useful for automated tests. */
export function generateTestPfx(commonName: string, password: string): Uint8Array {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000);
  const attrs = [
    { name: "commonName", value: commonName },
    { name: "organizationName", value: "PapyrusPDF Test" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: "3des" });
  return binaryStringToBytes(forge.asn1.toDer(p12Asn1).getBytes());
}
