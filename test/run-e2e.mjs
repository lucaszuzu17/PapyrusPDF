// Runs the end-to-end scenarios (npm run e2e).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import electron from "electron";

// Only the test build has the hook that runs these scenarios (ADR-004): out-test/ (npm run build:e2e) and,
// with --packaged, dist-test/win-unpacked (npm run dist:e2e). The published build cannot run them.
const packaged = process.argv.includes("--packaged");
const exe = packaged ? resolve("dist-test/win-unpacked/PapyrusPDF.exe") : electron;
const app = packaged ? exe : resolve("out-test/main/index.js");
if (!existsSync(app)) {
  console.error(`Missing test build: ${app}. Run "npm run ${packaged ? "dist:e2e" : "build:e2e"}" first.`);
  process.exit(1);
}
if (!existsSync("test/fixtures/sample.pdf") || !existsSync("test/fixtures/form.pdf"))
  spawnSync(process.execPath, ["test/fixtures.ts"], { stdio: "inherit" });
let failed = 0;
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
for (const [f, scenario] of [
  ["sample", ""],
  ["form", ""],
  ["scanned", ""],
  ["sample", "features"],
  ["sample", "tabs"],
]) {
  if (only && only !== (scenario || f)) continue;
  const pdf = resolve(`test/fixtures/${f}.pdf`);
  // The scripts click Portuguese labels; the app follows the system's language, so it is told which one it is.
  const language = "--lang=pt-BR";
  const r = spawnSync(exe, packaged ? [language, pdf] : ["out-test/main/index.js", language, pdf], {
    env: {
      ...process.env,
      PAPYRUS_E2E: resolve("test/e2e.mjs"),
      PAPYRUS_E2E_PACKAGED: "1",
      PAPYRUS_E2E_CASE: scenario,
    },
    encoding: "utf8",
    timeout: 300_000,
  });
  const lines = `${r.stdout}${r.stderr}`.split("\n").filter((l) => l.includes("[e2e]"));
  console.log(lines.join("\n"));
  if (r.status !== 0 || !lines.some((l) => l.includes("PASSED"))) failed++;
}
console.log(failed ? `\n${failed} scenario(s) failed.` : "\nEvery scenario passed. Screenshots in test/e2e-out/");
process.exit(failed ? 1 : 0);
