import { type I18nKey, translate, type UiLang } from "../shared/i18n.ts";
import type { Quad, Rect, RedactPatternId, SmartRedactRequest, TextBlock } from "./types.ts";

// ---------- smart redaction (LGPD and patterns) ----------

interface PatternDef {
  id: RedactPatternId;
  label: I18nKey;
  re: RegExp;
  validate?: (match: string) => boolean;
}

function validCpf(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(d[i]) * (10 - i);
  let r = (s * 10) % 11;
  if (r === 10) r = 0;
  if (r !== Number(d[9])) return false;
  s = 0;
  for (let i = 0; i < 10; i++) s += Number(d[i]) * (11 - i);
  r = (s * 10) % 11;
  if (r === 10) r = 0;
  return r === Number(d[10]);
}

function validCnpj(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let s = 0;
    for (let i = 0; i < len; i++) s += Number(d[i]) * weights[i];
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

function validLuhn(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = Number(d[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export const REDACT_PATTERNS: Record<RedactPatternId, PatternDef> = {
  cpf: {
    id: "cpf",
    label: "engine.redactCpf",
    re: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,
    validate: validCpf,
  },
  cnpj: {
    id: "cnpj",
    label: "engine.redactCnpj",
    re: /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g,
    validate: validCnpj,
  },
  email: {
    id: "email",
    label: "engine.redactEmail",
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  phone: {
    id: "phone",
    label: "engine.redactPhone",
    re: /(?:\+55\s?)?(?:\(\d{2}\)|\b\d{2}\b)[\s.-]?(?:9\d{4}|\d{4})[\s.-]?\d{4}\b/g,
  },
  cep: {
    id: "cep",
    label: "engine.redactCep",
    re: /\b\d{2}\.?\d{3}-\d{3}\b/g,
  },
  rg: {
    id: "rg",
    label: "engine.redactRg",
    re: /\b\d{1,2}\.\d{3}\.\d{3}-[\dXx]\b/g,
  },
  card: {
    id: "card",
    label: "engine.redactCard",
    re: /\b(?:\d{4}[\s-]?){3}\d{4}\b/g,
    validate: validLuhn,
  },
};

export interface PatternMatch {
  rect: Rect;
  label: string;
  text: string;
}

function quadsRect(quads: Quad[]): Rect {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const q of quads) {
    for (let i = 0; i < 8; i += 2) {
      if (q[i] < x0) x0 = q[i];
      if (q[i] > x1) x1 = q[i];
      if (q[i + 1] < y0) y0 = q[i + 1];
      if (q[i + 1] > y1) y1 = q[i + 1];
    }
  }
  return [x0, y0, x1, y1];
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  const ix = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const iy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (ix <= 0 || iy <= 0) return false;
  const areaA = Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
  const areaB = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
  return (ix * iy) / Math.min(areaA, areaB) > 0.65;
}

/** Maximum length of a user-supplied custom regex (ReDoS guard). */
export const MAX_CUSTOM_REGEX_LENGTH = 256;

/** Rejects obvious catastrophic nested-quantifier groups like `(a+)+` or `(.*)*`. */
function isUnsafeRegex(pattern: string): boolean {
  return (
    pattern.length > MAX_CUSTOM_REGEX_LENGTH || /\([^)]*(?:[+*]|\{\d+,\d*\})[^)]*\)\s*(?:[+*]|\{\d+,)/.test(pattern)
  );
}

/** Finds matches of LGPD patterns or of a custom term/regex in the text blocks of a page. */
export function findPatternMatches(
  blocks: TextBlock[],
  req: Pick<SmartRedactRequest, "patterns" | "customQuery" | "isRegex">,
  lang: UiLang = "pt",
): PatternMatch[] {
  const matchers: { label: string; re: RegExp; validate?: (m: string) => boolean }[] = [];
  for (const id of req.patterns) {
    const def = REDACT_PATTERNS[id];
    if (!def) continue;
    const re = new RegExp(def.re.source, def.re.flags);
    matchers.push({ label: translate(lang, def.label), re, validate: def.validate });
  }
  const q = req.customQuery?.trim();
  if (q) {
    if (req.isRegex && isUnsafeRegex(q)) {
      throw new Error(translate(lang, "engine.badRegex", { q }));
    }
    try {
      const re = req.isRegex ? new RegExp(q, "gi") : new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      matchers.push({ label: translate(lang, "engine.redactCustom"), re });
    } catch {
      throw new Error(translate(lang, "engine.badRegex", { q }));
    }
  }
  if (!matchers.length) return [];

  const out: PatternMatch[] = [];
  for (const b of blocks) {
    for (const l of b.lines) {
      if (!l.chars.length || !l.text.trim()) continue;
      for (const m of matchers) {
        m.re.lastIndex = 0;
        for (let hit = m.re.exec(l.text); hit !== null; hit = m.re.exec(l.text)) {
          const val = hit[0];
          if (!val) {
            m.re.lastIndex++;
            continue;
          }
          if (m.validate && !m.validate(val)) continue;
          const start = hit.index;
          const end = Math.min(l.chars.length, start + val.length);
          const slice = l.chars.slice(start, end);
          if (!slice.length) continue;
          const r = quadsRect(slice.map((ch) => ch.quad));
          const padded: Rect = [r[0] - 1, r[1] - 1, r[2] + 1, r[3] + 1];
          if (!out.some((prev) => rectsOverlap(prev.rect, padded))) {
            out.push({ rect: padded, label: m.label, text: val });
          }
        }
      }
    }
  }
  return out;
}
