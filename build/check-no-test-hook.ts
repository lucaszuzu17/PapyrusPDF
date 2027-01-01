// Fails when a build contains the click-through test hook, which must never be published (ADR-004, FR6.6).
// `npm run dist` runs it on out/ before packaging: node build/check-no-test-hook.ts [folder]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TEST_HOOK_MARKER } from "../src/main/test-hook.ts";

/** Text that only the hook's code contains; PAPIRO_E2E is the variable of the hook 1.0.2 was published with. */
export const HOOK_SIGNS: readonly string[] = [
  "PAPYRUS_E2E",
  "PAPYRUS_E2E_PACKAGED",
  "PAPIRO_E2E",
  TEST_HOOK_MARKER,
  "createTestHook",
];

const CODE_FILE = /\.(?:[cm]?js|html)$/i;

/**
 * The files of a built folder that contain the hook, each with the sign found (empty when it is clean).
 * A folder that is missing or has no built code is an error: an empty check proves nothing.
 */
export function findTestHook(folder: string): string[] {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new Error(`Missing build folder: ${folder}`);
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .map((name) => join(folder, name))
    .filter((path) => CODE_FILE.test(path) && statSync(path).isFile());
  if (!files.length) throw new Error(`No built code in ${folder}`);
  return files.flatMap((path) => {
    const code = readFileSync(path, "utf8");
    return HOOK_SIGNS.filter((sign) => code.includes(sign)).map((sign) => `${relative(folder, path)}: ${sign}`);
  });
}

function main(folder: string): number {
  try {
    const found = findTestHook(folder);
    if (!found.length) {
      console.log(`No test hook in ${folder}.`);
      return 0;
    }
    console.error(`The test hook must not be published. Found in ${folder}:\n  ${found.join("\n  ")}`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
  }
  return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(resolve(process.argv[2] ?? "out"));
}
