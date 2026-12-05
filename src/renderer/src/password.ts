// Password strength and generator of strong passwords (no dependencies: testable in Node).
import { translate, type UiLang } from "../../shared/i18n.ts";

export interface Strength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  hint: string;
  bits: number;
}

const COMMON = new Set([
  "123456",
  "1234567",
  "12345678",
  "123456789",
  "1234567890",
  "password",
  "senha",
  "senha123",
  "senha1234",
  "qwerty",
  "abc123",
  "111111",
  "000000",
  "123123",
  "admin",
  "brasil",
  "teste",
  "iloveyou",
  "mudar123",
  "flamengo",
  "corinthians",
  "palmeiras",
  "123mudar",
  "abcdef",
  "654321",
  "102030",
  "112233",
]);
const SEQUENCES = ["abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm", "01234567890"];

/** Simple estimate of the strength: length × variety of characters, with discounts for easy patterns. */
export function passwordStrength(pw: string, lang: UiLang = "pt"): Strength {
  if (!pw) return { score: 0, label: "", hint: "", bits: 0 };
  const lower = pw.toLowerCase();
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
  let bits = [...pw].length * Math.log2(Math.max(pool, 2));
  // few different characters ("aaaaaa1111")
  const unique = new Set(lower).size;
  if (unique < pw.length * 0.5) bits *= Math.max(0.35, unique / (pw.length * 0.5));
  // runs in sequence ("abcd", "1234", "qwer")
  let seq = 0;
  for (let i = 0; i + 3 <= lower.length; i++) {
    const tri = lower.slice(i, i + 3);
    if (SEQUENCES.some((s) => s.includes(tri) || [...s].reverse().join("").includes(tri))) seq++;
  }
  bits -= seq * 4;
  // dates (birth, wedding…) and very common passwords
  if (/^\d{1,2}[/.-]?\d{1,2}[/.-]?(\d{2}|\d{4})$/.test(pw)) bits = Math.min(bits, 18);
  if (COMMON.has(lower) || COMMON.has(lower.replace(/\d+$/, ""))) bits = Math.min(bits, 8);
  bits = Math.max(0, Math.round(bits));
  const score: 0 | 1 | 2 | 3 | 4 = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  const label = translate(lang, `pw.s${score}.label` as `pw.s0.label`);
  const hint = translate(lang, `pw.s${score}.hint` as `pw.s0.hint`);
  return { score, label, hint, bits };
}

// no letters and numbers that look alike (l/1, O/0) and no comma or "=" (which the PDF does not accept here)
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Random password in 4 groups of 4 characters ("Xk7p-…"): about 90 bits. */
export function generatePassword(groups = 4, size = 4): string {
  const n = groups * size;
  const out: string[] = [];
  const buf = new Uint32Array(n * 2);
  crypto.getRandomValues(buf);
  // discards values that would bias the division
  const limit = Math.floor(0x100000000 / ALPHABET.length) * ALPHABET.length;
  for (let i = 0; out.length < n; i++) {
    if (i >= buf.length) {
      crypto.getRandomValues(buf);
      i = 0;
    }
    if (buf[i] < limit) out.push(ALPHABET[buf[i] % ALPHABET.length]);
  }
  const parts: string[] = [];
  for (let g = 0; g < groups; g++) parts.push(out.slice(g * size, (g + 1) * size).join(""));
  return parts.join("-");
}
