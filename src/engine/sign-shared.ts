import type forge from "node-forge";
import { translate, type UiLang } from "../shared/i18n.ts";

export function bytesToBinaryString(bytes: Uint8Array): string {
  let out = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

export function binaryStringToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

export function certCN(attrs: forge.pki.CertificateField[], lang: UiLang): string {
  const cn = attrs.find((a) => a.shortName === "CN" || a.name === "commonName");
  const o = attrs.find((a) => a.shortName === "O" || a.name === "organizationName");
  return String(cn?.value ?? o?.value ?? translate(lang, "engine.noName"));
}
