// Checks for the build tooling: the GitHub workflows, Dependabot and the formatter settings.
// The YAML files are read as text (no YAML dependency), so the helpers below understand only the
// simple block layout these files use.
// node --test test/tooling.test.ts
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const CI_WORKFLOW = ".github/workflows/ci.yml";
const E2E_WORKFLOW = ".github/workflows/e2e.yml";
const DEPENDABOT = ".github/dependabot.yml";
const FORMATTER_CONFIG = "biome.jsonc";

/** The pull request check must run these commands, in this order. */
const REQUIRED_STEP_ORDER = ["npm ci", "npm run typecheck", "npm run lint", "npm run test:coverage", "npm run build"];
const MAX_CI_MINUTES = 20;

type WorkflowStep = { name: string; run: string | null; uses: string | null; continueOnError: boolean };

function readRepoFile(relativePath: string): string {
  const fullPath = join(ROOT, relativePath);
  if (!existsSync(fullPath)) throw new Error(`Missing file: ${relativePath}`);
  return readFileSync(fullPath, "utf8");
}

/** Removes `//` and `/* *\/` comments from JSON-with-comments text, leaving string contents untouched. */
function stripJsonComments(text: string): string {
  let result = "";
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === '"') {
      const start = index;
      index += 1;
      while (index < text.length && text[index] !== '"') index += text[index] === "\\" ? 2 : 1;
      index += 1;
      result += text.slice(start, index);
    } else if (text.startsWith("//", index)) {
      while (index < text.length && text[index] !== "\n") index += 1;
    } else if (text.startsWith("/*", index)) {
      const end = text.indexOf("*/", index + 2);
      if (end === -1) throw new Error("Unclosed block comment");
      index = end + 2;
    } else {
      result += char;
      index += 1;
    }
  }
  return result;
}

function readJsonWithComments(relativePath: string): unknown {
  return JSON.parse(stripJsonComments(readRepoFile(relativePath)));
}

function readPackageScripts(): Record<string, string> {
  const pkg = JSON.parse(readRepoFile("package.json")) as { scripts?: Record<string, string> };
  if (!pkg.scripts) throw new Error("package.json has no scripts section");
  return pkg.scripts;
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

function unquote(value: string): string {
  return value.trim().replace(/^(["'])(.*)\1$/, "$2");
}

/** Non-blank, non-comment lines nested under the first line matching `header`. */
function blockUnder(yaml: string, header: RegExp): string[] {
  const lines = yaml.split(/\r?\n/);
  const start = lines.findIndex((line) => header.test(line));
  if (start === -1) return [];
  const baseIndent = indentOf(lines[start]);
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (indentOf(line) <= baseIndent) break;
    body.push(line);
  }
  return body;
}

/** The events under `on:`, each with the branches it names (empty when it names none). */
function workflowTriggers(yaml: string): Map<string, string[]> {
  const body = blockUnder(yaml, /^["']?on["']?:\s*$/);
  const triggers = new Map<string, string[]>();
  if (body.length === 0) return triggers;
  const eventIndent = Math.min(...body.map(indentOf));
  let branches: string[] | null = null;
  for (const line of body) {
    const trimmed = line.trim();
    if (indentOf(line) === eventIndent) {
      branches = [];
      triggers.set(trimmed.replace(/:.*$/, ""), branches);
      continue;
    }
    if (!branches) continue;
    const inlineList = trimmed.match(/^branches:\s*\[(.*)\]\s*$/);
    if (inlineList) branches.push(...inlineList[1].split(",").map(unquote).filter(Boolean));
    const listItem = trimmed.match(/^-\s*(.+)$/);
    if (listItem) branches.push(unquote(listItem[1]));
  }
  return triggers;
}

/** The steps of the first `steps:` list, with the fields written at the step's own level. */
function workflowSteps(yaml: string): WorkflowStep[] {
  const body = blockUnder(yaml, /^\s*steps:\s*$/);
  if (body.length === 0) return [];
  const stepIndent = Math.min(...body.map(indentOf));
  const steps: WorkflowStep[] = [];
  for (const line of body) {
    const trimmed = line.trim();
    const startsStep = indentOf(line) === stepIndent && trimmed.startsWith("- ");
    if (startsStep) steps.push({ name: "", run: null, uses: null, continueOnError: false });
    const step = steps.at(-1);
    if (!step || (!startsStep && indentOf(line) !== stepIndent + 2)) continue;
    const field = trimmed.replace(/^-\s+/, "").match(/^([\w-]+):\s*(.*)$/);
    if (!field) continue;
    const [, key, value] = field;
    if (key === "name") step.name = unquote(value);
    else if (key === "run") step.run = unquote(value);
    else if (key === "uses") step.uses = unquote(value);
    else if (key === "continue-on-error") step.continueOnError = unquote(value) === "true";
  }
  return steps;
}

/** Every value written for `key` anywhere in the file. */
function scalarValues(yaml: string, key: string): string[] {
  const pattern = new RegExp(`^\\s*${key}:\\s*(\\S.*)$`, "gm");
  return [...yaml.matchAll(pattern)].map((match) => unquote(match[1]));
}

function findTriggerProblems(yaml: string): string[] {
  const triggers = workflowTriggers(yaml);
  const problems: string[] = [];
  for (const event of ["pull_request", "push"]) {
    const branches = triggers.get(event);
    if (!branches) problems.push(`does not run on ${event}`);
    else if (!branches.includes("main")) problems.push(`${event} does not target main`);
  }
  return problems;
}

function findRunnerProblems(yaml: string): string[] {
  const problems: string[] = [];
  const runners = scalarValues(yaml, "runs-on");
  if (runners.length === 0) problems.push("no runs-on");
  for (const runner of runners) if (runner !== "windows-latest") problems.push(`runs on ${runner}, not windows-latest`);
  const nodeVersions = scalarValues(yaml, "node-version");
  if (nodeVersions.length === 0) problems.push("no node-version");
  for (const version of nodeVersions) if (version !== "24") problems.push(`uses Node ${version}, not 24`);
  const timeouts = scalarValues(yaml, "timeout-minutes");
  if (timeouts.length === 0) problems.push("no timeout-minutes");
  for (const timeout of timeouts) {
    const minutes = Number(timeout);
    if (!Number.isFinite(minutes) || minutes > MAX_CI_MINUTES) {
      problems.push(`timeout ${timeout} exceeds ${MAX_CI_MINUTES}`);
    }
  }
  return problems;
}

function findStepOrderProblems(yaml: string): string[] {
  const runs = workflowSteps(yaml).map((step) => step.run);
  const problems: string[] = [];
  let previous: { command: string; index: number } | null = null;
  for (const command of REQUIRED_STEP_ORDER) {
    const index = runs.indexOf(command);
    if (index === -1) {
      problems.push(`missing step: ${command}`);
      continue;
    }
    if (previous && index < previous.index) problems.push(`${command} runs before ${previous.command}`);
    previous = { command, index };
  }
  return problems;
}

function findAuditProblems(yaml: string): string[] {
  const auditSteps = workflowSteps(yaml).filter((step) => step.run?.startsWith("npm audit"));
  if (auditSteps.length === 0) return ["no npm audit step"];
  return auditSteps
    .filter((step) => !step.continueOnError)
    .map((step) => `"${step.name || step.run}" can fail the job (needs continue-on-error: true)`);
}

/** The style steps that must be able to fail the job; the format check runs right after the lint step. */
const BLOCKING_STYLE_STEPS = ["npm run lint", "npm run format:check"];

function findBlockingStyleProblems(yaml: string): string[] {
  const steps = workflowSteps(yaml);
  const problems: string[] = [];
  for (const command of BLOCKING_STYLE_STEPS) {
    const step = steps.find((s) => s.run === command);
    if (!step) problems.push(`missing step: ${command}`);
    else if (step.continueOnError) {
      problems.push(`"${step.name || command}" cannot fail the job (remove continue-on-error)`);
    }
  }
  const [lint, format] = BLOCKING_STYLE_STEPS.map((command) => steps.findIndex((s) => s.run === command));
  if (lint !== -1 && format !== -1 && format !== lint + 1) {
    problems.push(`${BLOCKING_STYLE_STEPS[1]} does not run right after ${BLOCKING_STYLE_STEPS[0]}`);
  }
  return problems;
}

function findManualOnlyProblems(yaml: string): string[] {
  const events = [...workflowTriggers(yaml).keys()];
  const isManualOnly = events.length === 1 && events[0] === "workflow_dispatch";
  return isManualOnly ? [] : [`triggers on ${events.join(", ") || "nothing"}, expected only workflow_dispatch`];
}

function findDependabotProblems(yaml: string): string[] {
  const problems: string[] = [];
  if (!/^version:\s*2\s*$/m.test(yaml)) problems.push("version: 2 is missing");
  const ecosystems = new Set([...yaml.matchAll(/package-ecosystem:\s*["']?([\w-]+)/g)].map((match) => match[1]));
  for (const required of ["npm", "github-actions"]) {
    if (!ecosystems.has(required)) problems.push(`no updates for ${required}`);
  }
  return problems;
}

/** Scripts a workflow calls (`npm run <name>`, `npm test`) that package.json does not define. */
function findUnknownScripts(yaml: string, scripts: Record<string, string>): string[] {
  const called = [...yaml.matchAll(/\bnpm\s+run\s+([\w:.-]+)/g)].map((match) => match[1]);
  if (/\bnpm\s+test\b/.test(yaml)) called.push("test");
  return called.filter((name) => !Object.hasOwn(scripts, name));
}

/** The test files a `node --test ...` script runs. */
function testFilesOf(script: string): string[] {
  return script.split(/\s+/).filter((part) => part.endsWith(".test.ts"));
}

/** Team style (team.md, Code Style): 2-space indent, double quotes, semicolons, trailing commas, LF, width 120. */
const EXPECTED_FORMATTER_SETTINGS: [string, string | number][] = [
  ["formatter.indentStyle", "space"],
  ["formatter.indentWidth", 2],
  ["formatter.lineEnding", "lf"],
  ["formatter.lineWidth", 120],
  ["javascript.formatter.quoteStyle", "double"],
  ["javascript.formatter.semicolons", "always"],
  ["javascript.formatter.trailingCommas", "all"],
];

function valueAt(config: unknown, path: string): unknown {
  let node: unknown = config;
  for (const key of path.split(".")) {
    node = node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined;
  }
  return node;
}

function findFormatterProblems(config: unknown): string[] {
  const problems: string[] = [];
  if (valueAt(config, "formatter.enabled") === false) problems.push("formatter is disabled");
  for (const [path, expected] of EXPECTED_FORMATTER_SETTINGS) {
    const actual = valueAt(config, path);
    if (actual !== expected) {
      problems.push(`${path} is ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
    }
  }
  return problems;
}

/** Rule groups that find defects; they stay on. Only style-only rules may be switched off. */
const PROTECTED_RULE_GROUPS = ["correctness", "suspicious", "security", "a11y"];

function levelOf(setting: unknown): unknown {
  return setting && typeof setting === "object" ? (setting as { level?: unknown }).level : setting;
}

function findLintScopeProblems(config: unknown): string[] {
  const problems: string[] = [];
  if (valueAt(config, "markdown.formatter.enabled") !== false) {
    problems.push("Markdown is formatted (markdown.formatter.enabled must be false)");
  }
  if (valueAt(config, "linter.enabled") === false) problems.push("linter is disabled");
  const preset = valueAt(config, "linter.rules.preset");
  if (preset !== "recommended")
    problems.push(`linter.rules.preset is ${JSON.stringify(preset)}, expected "recommended"`);
  for (const group of PROTECTED_RULE_GROUPS) {
    const setting = valueAt(config, `linter.rules.${group}`);
    if (levelOf(setting) === "off") {
      problems.push(`rule group ${group} is off`);
      continue;
    }
    if (!setting || typeof setting !== "object") continue;
    for (const [rule, ruleSetting] of Object.entries(setting)) {
      if (rule === "recommended" && ruleSetting === false)
        problems.push(`rule group ${group} drops its recommended rules`);
      else if (levelOf(ruleSetting) === "off") problems.push(`${group}/${rule} is off`);
    }
  }
  return problems;
}

function findEditorConfigProblems(editorConfig: string): string[] {
  const expected = ["root = true", "indent_style = space", "indent_size = 2", "end_of_line = lf", "charset = utf-8"];
  const lines = new Set(editorConfig.split(/\r?\n/).map((line) => line.trim()));
  return expected.filter((line) => !lines.has(line)).map((line) => `missing "${line}"`);
}

test("the pull request check runs on pull requests and pushes to main", () => {
  assert.deepEqual(findTriggerProblems(readRepoFile(CI_WORKFLOW)), []);

  const pushOnly = "on:\n  push:\n    branches: [main]\njobs:\n";
  assert.deepEqual(findTriggerProblems(pushOnly), ["does not run on pull_request"]);

  const otherBranch = "on:\n  pull_request:\n    branches:\n      - develop\n  push:\n    branches: [main]\n";
  assert.deepEqual(findTriggerProblems(otherBranch), ["pull_request does not target main"]);
});

test("the pull request check runs on windows-latest with Node 24 within 20 minutes", () => {
  assert.deepEqual(findRunnerProblems(readRepoFile(CI_WORKFLOW)), []);

  const ubuntu =
    "jobs:\n  check:\n    runs-on: ubuntu-latest\n    timeout-minutes: 20\n    steps:\n" +
    "      - uses: actions/setup-node@v5\n        with:\n          node-version: 24\n";
  assert.deepEqual(findRunnerProblems(ubuntu), ["runs on ubuntu-latest, not windows-latest"]);

  const slowOldNode =
    "jobs:\n  check:\n    runs-on: windows-latest\n    timeout-minutes: 45\n    steps:\n" +
    "      - with:\n          node-version: 22\n";
  assert.deepEqual(findRunnerProblems(slowOldNode), ["uses Node 22, not 24", "timeout 45 exceeds 20"]);
  assert.deepEqual(findRunnerProblems("jobs: {}\n"), ["no runs-on", "no node-version", "no timeout-minutes"]);
});

test("the pull request check installs, type checks, lints, tests with coverage and builds, in that order", () => {
  assert.deepEqual(findStepOrderProblems(readRepoFile(CI_WORKFLOW)), []);

  const steps = (...runs: string[]) =>
    `jobs:\n  check:\n    steps:\n${runs.map((run) => `      - run: ${run}\n`).join("")}`;
  const noBuild = steps("npm ci", "npm run typecheck", "npm run lint", "npm run test:coverage");
  assert.deepEqual(findStepOrderProblems(noBuild), ["missing step: npm run build"]);

  const buildFirst = steps("npm ci", "npm run build", "npm run typecheck", "npm run lint", "npm run test:coverage");
  assert.deepEqual(findStepOrderProblems(buildFirst), ["npm run build runs before npm run test:coverage"]);
  const testsBeforeLint = steps(
    "npm ci",
    "npm run typecheck",
    "npm run test:coverage",
    "npm run lint",
    "npm run build",
  );
  assert.deepEqual(findStepOrderProblems(testsBeforeLint), ["npm run test:coverage runs before npm run lint"]);
});

test("the dependency audit step warns but cannot fail the job", () => {
  assert.deepEqual(findAuditProblems(readRepoFile(CI_WORKFLOW)), []);

  const blockingAudit = "    steps:\n      - name: Audit\n        run: npm audit --audit-level=high\n";
  assert.deepEqual(findAuditProblems(blockingAudit), ['"Audit" can fail the job (needs continue-on-error: true)']);

  // A continue-on-error nested under `with:` belongs to the action's inputs, not to the step.
  const nestedFlag = "    steps:\n      - run: npm audit\n        with:\n          continue-on-error: true\n";
  assert.equal(findAuditProblems(nestedFlag).length, 1);
  assert.deepEqual(findAuditProblems("    steps:\n      - run: npm ci\n"), ["no npm audit step"]);
});

test("the style check and the format check can fail the job, format check right after lint", () => {
  assert.deepEqual(findBlockingStyleProblems(readRepoFile(CI_WORKFLOW)), []);

  const reportOnlyLint =
    "    steps:\n      - name: Style check\n        continue-on-error: true\n        run: npm run lint\n" +
    "      - name: Format check\n        run: npm run format:check\n";
  assert.deepEqual(findBlockingStyleProblems(reportOnlyLint), [
    '"Style check" cannot fail the job (remove continue-on-error)',
  ]);

  const noFormatCheck = "    steps:\n      - name: Style check\n        run: npm run lint\n";
  assert.deepEqual(findBlockingStyleProblems(noFormatCheck), ["missing step: npm run format:check"]);

  const formatLater =
    "    steps:\n      - run: npm run lint\n      - run: npm run test:coverage\n      - run: npm run format:check\n";
  assert.deepEqual(findBlockingStyleProblems(formatLater), [
    "npm run format:check does not run right after npm run lint",
  ]);
});

test("the style tool keeps Markdown unformatted and keeps the defect rule groups on", () => {
  const config = readJsonWithComments(FORMATTER_CONFIG);
  assert.deepEqual(findLintScopeProblems(config), []);

  type Rules = Record<string, unknown>;
  const withRules = (change: (rules: Rules) => void) => {
    const copy = structuredClone(config) as { linter: { rules: Rules } };
    change(copy.linter.rules);
    return copy;
  };
  assert.deepEqual(
    findLintScopeProblems(
      withRules((rules) => {
        rules.a11y = "off";
      }),
    ),
    ["rule group a11y is off"],
  );
  assert.deepEqual(
    findLintScopeProblems(
      withRules((rules) => {
        rules.correctness = { useExhaustiveDependencies: { level: "off" } };
      }),
    ),
    ["correctness/useExhaustiveDependencies is off"],
  );

  const markdownFormatted = structuredClone(config) as { markdown: { formatter: { enabled: boolean } } };
  markdownFormatted.markdown.formatter.enabled = true;
  assert.deepEqual(findLintScopeProblems(markdownFormatted), [
    "Markdown is formatted (markdown.formatter.enabled must be false)",
  ]);
  assert.equal(findLintScopeProblems({}).length, 2, "no Markdown setting and no recommended preset");
});

test("the click-through workflow runs only when started by hand", () => {
  assert.deepEqual(findManualOnlyProblems(readRepoFile(E2E_WORKFLOW)), []);

  const alsoOnPullRequests = "on:\n  workflow_dispatch:\n  pull_request:\n    branches: [main]\n";
  assert.deepEqual(findManualOnlyProblems(alsoOnPullRequests), [
    "triggers on workflow_dispatch, pull_request, expected only workflow_dispatch",
  ]);
  assert.deepEqual(findManualOnlyProblems("name: E2E\njobs: {}\n"), [
    "triggers on nothing, expected only workflow_dispatch",
  ]);
});

test("the click-through tests choose the language of the app, and a hung test step ends before the job does", () => {
  const runner = readRepoFile("test/run-e2e.mjs");
  assert.match(runner, /"--lang=pt-BR"/, "GitHub's machines are in English, and the scripts click Portuguese labels");
  assert.equal(runner.match(/\blanguage, pdf\]/g)?.length, 2, "both the plain and the packaged app get it");

  const [job, step] = scalarValues(readRepoFile(CI_WORKFLOW), "timeout-minutes").map(Number);
  assert.ok(step > 0 && step < job, `the test step ends first (${step} of ${job} minutes)`);
});

test("Dependabot updates both npm packages and GitHub Actions", () => {
  assert.deepEqual(findDependabotProblems(readRepoFile(DEPENDABOT)), []);

  const npmOnly = 'version: 2\nupdates:\n  - package-ecosystem: "npm"\n    directory: /\n';
  assert.deepEqual(findDependabotProblems(npmOnly), ["no updates for github-actions"]);
  assert.deepEqual(findDependabotProblems("updates: []\n"), [
    "version: 2 is missing",
    "no updates for npm",
    "no updates for github-actions",
  ]);
});

test("every script the workflows call exists in package.json, and coverage runs the same test files", () => {
  const scripts = readPackageScripts();
  for (const workflow of [CI_WORKFLOW, E2E_WORKFLOW]) {
    assert.deepEqual(findUnknownScripts(readRepoFile(workflow), scripts), [], `${workflow} calls a missing script`);
  }
  const testFiles = testFilesOf(scripts.test ?? "");
  assert.ok(testFiles.length > 0, "the test script names no test files");
  assert.deepEqual(
    testFilesOf(scripts["test:coverage"] ?? ""),
    testFiles,
    "test:coverage must run the same files as test",
  );
  assert.ok(testFiles.includes("test/tooling.test.ts"), "the test script must run this file");

  const known = { test: "node --test", build: "electron-vite build" };
  assert.deepEqual(findUnknownScripts("run: npm run build\nrun: npm test\nrun: npm ci\n", known), []);
  assert.deepEqual(findUnknownScripts("run: npm run tpyecheck\nrun: npm run test:coverage\n", known), [
    "tpyecheck",
    "test:coverage",
  ]);
});

test("the formatter and editor settings match the team style", () => {
  const config = readJsonWithComments(FORMATTER_CONFIG);
  assert.deepEqual(findFormatterProblems(config), []);
  assert.deepEqual(findEditorConfigProblems(readRepoFile(".editorconfig")), []);

  const singleQuotes = structuredClone(config) as { javascript: { formatter: Record<string, unknown> } };
  singleQuotes.javascript.formatter.quoteStyle = "single";
  assert.deepEqual(findFormatterProblems(singleQuotes), [
    'javascript.formatter.quoteStyle is "single", expected "double"',
  ]);

  const defaults = { formatter: { enabled: false } };
  assert.equal(findFormatterProblems(defaults).length, EXPECTED_FORMATTER_SETTINGS.length + 1);
  assert.deepEqual(findEditorConfigProblems("root = true\n[*]\nindent_size = 4\n"), [
    'missing "indent_style = space"',
    'missing "indent_size = 2"',
    'missing "end_of_line = lf"',
    'missing "charset = utf-8"',
  ]);
});

test("every test file runs in both test commands", () => {
  const { scripts } = JSON.parse(readRepoFile("package.json")) as { scripts: Record<string, string> };
  const files = readdirSync(join(ROOT, "test")).filter((f) => f.endsWith(".test.ts"));
  assert.ok(files.length > 30);
  for (const name of ["test", "test:coverage"]) {
    const listed = scripts[name].split(" ").filter((x) => x.startsWith("test/"));
    assert.deepEqual(listed.sort(), files.map((f) => `test/${f}`).sort(), name);
  }
});
