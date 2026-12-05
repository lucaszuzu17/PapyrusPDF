// Consistency checks for the contributor documents (English + Brazilian Portuguese pairs,
// commands, files and folders named in the docs, NOTICE coverage of the bundled models).
// node --test test/docs.test.ts
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, posix } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

type DocPair = { en: string; pt: string };

/** Every document that must exist in English with a Brazilian Portuguese translation beside it. */
const DOC_PAIRS: DocPair[] = [
  { en: "CONTRIBUTING.md", pt: "CONTRIBUTING.pt-BR.md" },
  { en: "docs/ARCHITECTURE.md", pt: "docs/ARCHITECTURE.pt-BR.md" },
  { en: "docs/RELEASING.md", pt: "docs/RELEASING.pt-BR.md" },
  { en: "SECURITY.md", pt: "SECURITY.pt-BR.md" },
  { en: "CODE_OF_CONDUCT.md", pt: "CODE_OF_CONDUCT.pt-BR.md" },
];

/** Required files that have a single (bilingual or language-neutral) version. */
const SINGLE_FILES = [
  "NOTICE",
  ".github/ISSUE_TEMPLATE/bug_report.md",
  ".github/ISSUE_TEMPLATE/feature_idea.md",
  ".github/ISSUE_TEMPLATE/config.yml",
  ".github/pull_request_template.md",
];

/** Markdown files whose commands, files and folders must exist. CHANGELOG.md is history and is left out. */
const CHECKED_DOCS = [
  ...DOC_PAIRS.flatMap((pair) => [pair.en, pair.pt]),
  ".github/ISSUE_TEMPLATE/bug_report.md",
  ".github/ISSUE_TEMPLATE/feature_idea.md",
  ".github/pull_request_template.md",
  "README.md",
];

/** Where the Portuguese half of README.md, which has both languages in one file, starts. */
const README_PORTUGUESE = '<a id="portugues"></a>';
/** Subsections of README.md that only its English half has: the screenshots are shown once. */
const README_ENGLISH_ONLY = ["Screenshots"];

/** Scripts nobody runs by hand, so the command table of CONTRIBUTING.md does not list them. */
const NOT_IN_TABLE: Record<string, string> = { postinstall: "npm runs it at the end of `npm ci`" };

/** Names that look like files or folders of the repository and are something else. */
const NOT_IN_REPOSITORY: Record<string, string> = {
  "docs/contributing": "an example of a branch name",
  "PascalCase.tsx": "an example of how files are named",
  "kebab-case.ts": "an example of how files are named",
  "index.json": "a file of the user's profile (the index of the recovery drafts)",
  "recent-files.json": "a file of the user's profile",
  "recentes.json": "a file of the user's profile, up to version 1.0.2",
};

function readRepoFile(relativePath: string): string {
  const fullPath = join(ROOT, relativePath);
  if (!existsSync(fullPath)) throw new Error(`Missing file: ${relativePath}`);
  return readFileSync(fullPath, "utf8");
}

function readPackageScripts(): Set<string> {
  const pkg = JSON.parse(readRepoFile("package.json")) as { scripts?: Record<string, string> };
  if (!pkg.scripts) throw new Error("package.json has no scripts section");
  return new Set(Object.keys(pkg.scripts));
}

/** Removes fenced code blocks, so a `## ` line inside a code sample is not counted as a heading. */
function stripFencedCode(markdown: string): string {
  const kept: string[] = [];
  let inFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence) kept.push(line);
  }
  return kept.join("\n");
}

function countLevelTwoSections(markdown: string): number {
  return stripFencedCode(markdown)
    .split("\n")
    .filter((line) => /^## \S/.test(line)).length;
}

/** Returns a description of the mismatch, or null when both versions have the same number of `##` sections. */
function findSectionCountMismatch(english: string, portuguese: string): string | null {
  const en = countLevelTwoSections(english);
  const pt = countLevelTwoSections(portuguese);
  return en === pt ? null : `English has ${en} "##" sections, Portuguese has ${pt}`;
}

/** The titles of the `###` subsections, in a list for each `##` section (the first list is before any section). */
function subsections(markdown: string): string[][] {
  const sections: string[][] = [[]];
  for (const line of stripFencedCode(markdown).split("\n")) {
    if (/^## \S/.test(line)) sections.push([]);
    else if (/^### \S/.test(line)) sections.at(-1)!.push(line.slice(4).trim());
  }
  return sections;
}

/** The sections whose number of subsections differs between the languages (0 is the part before any section). */
function findSubsectionMismatches(english: string, portuguese: string, englishOnly: string[] = []): string[] {
  const en = subsections(english).map((titles) => titles.filter((title) => !englishOnly.includes(title)));
  const pt = subsections(portuguese);
  return Array.from({ length: Math.max(en.length, pt.length) }, (_, i) => {
    const [inEnglish, inPortuguese] = [en[i]?.length ?? 0, pt[i]?.length ?? 0];
    return inEnglish === inPortuguese ? "" : `section ${i}: English has ${inEnglish}, Portuguese has ${inPortuguese}`;
  }).filter(Boolean);
}

function readmeHalves(): { en: string; pt: string } {
  const halves = readRepoFile("README.md").split(README_PORTUGUESE);
  assert.equal(halves.length, 2, `README.md must have ${README_PORTUGUESE} once`);
  return { en: halves[0], pt: halves[1] };
}

// ---------- commands ----------

/** The scripts of a command table: the rows that start with `npm run <name>`, `npm test` or `npm start`. */
function commandTable(markdown: string): string[] {
  return [...markdown.matchAll(/^\|\s*`npm (?:run )?([\w:-]+)`\s*\|/gm)].map((match) => match[1]);
}

/** What is wrong with a command table: scripts that do not exist and scripts it must list and does not. */
function findTableProblems(table: string[], scripts: Set<string>): string[] {
  return [
    ...table.filter((name) => !scripts.has(name)).map((name) => `${name} is not in package.json`),
    ...[...scripts]
      .filter((name) => !Object.hasOwn(NOT_IN_TABLE, name) && !table.includes(name))
      .map((name) => `${name} is not in the table`),
  ];
}

// ---------- files and folders ----------

type Repository = { files: Set<string>; folders: Set<string>; ignored: string[] };

/** The folders .gitignore names (build and test outputs): a document may name them, and they may not exist yet. */
function ignoredFolders(gitignore: string): string[] {
  return gitignore.split(/\r?\n/).filter((line) => /^[\w./-]+\/$/.test(line));
}

function readRepository(): Repository {
  const ignored = ignoredFolders(readRepoFile(".gitignore"));
  const files = new Set<string>();
  const folders = new Set<string>();
  const walk = (folder: string) => {
    for (const entry of readdirSync(join(ROOT, folder), { withFileTypes: true })) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (!entry.isDirectory()) files.add(path);
      else if (![".git/", "aidlc/", ...ignored].includes(`${path}/`)) {
        folders.add(path);
        walk(path);
      }
    }
  };
  walk("");
  return { files, folders, ignored };
}

const FILE_NAME = /[\w)]\.(?:tsx?|mjs|cjs|css|html|jsonc?|md|ya?ml|onnx|txt|png|ico)$/;
/** Web addresses, `<placeholders>`, globs, variables, and the version numbers and names of examples. */
const NOT_A_PATH = /:\/\/|[<>*%${}=@]|X\.Y\.Z/;

/** The words of a document that name a file or folder: in prose, in code and in drawings. */
function namedPaths(markdown: string, repository: Repository): string[] {
  const words = markdown
    .replaceAll("**", " ")
    .split(/[\s`"'“”()[\],;|]+/)
    .map((word) =>
      word
        .replaceAll("\\", "/")
        .replace(/#.*$/, "")
        .replace(/[.:!?]+$/, ""),
    );
  const inRootFolder = (word: string) => word.includes("/") && repository.folders.has(word.split("/")[0]);
  return [
    ...new Set(
      words.filter(
        (word) =>
          word &&
          !NOT_A_PATH.test(word) &&
          (FILE_NAME.test(word) || /^[\w.-]+(?:\/[\w.-]+)*\/$/.test(word) || inRootFolder(word)),
      ),
    ),
  ];
}

/**
 * Does the repository have what `name` says? A path may be from the root, from the document's own folder, or
 * the end of a path (`core.ts`, `features/`), as the guides write them; a path that starts with a folder of the
 * root must be whole.
 */
function isInRepository(name: string, docFolder: string, { files, folders, ignored }: Repository): boolean {
  const path = name.replace(/\/$/, "");
  if (ignored.some((folder) => `${path}/`.startsWith(folder))) return true;
  const known = path === name ? [...files, ...folders] : [...folders];
  if (known.includes(posix.normalize(path)) || known.includes(posix.join(docFolder, path))) return true;
  const startsAtRoot = path.includes("/") && folders.has(path.split("/")[0]);
  return !startsAtRoot && known.some((candidate) => candidate.endsWith(`/${path}`));
}

function findMissingPaths(markdown: string, docPath: string, repository: Repository): string[] {
  return namedPaths(markdown, repository).filter(
    (name) => !Object.hasOwn(NOT_IN_REPOSITORY, name) && !isInRepository(name, dirname(docPath), repository),
  );
}

/** Links and images that lead to nothing, seen from the document itself. */
function findBrokenLinks(markdown: string, docPath: string, { files, folders }: Repository): string[] {
  return [...markdown.matchAll(/\]\(([^)\s]+)\)|\b(?:src|href)="([^"]+)"/g)]
    .map((match) => (match[1] ?? match[2]).replace(/#.*$/, ""))
    .filter((target) => target && !target.includes(":"))
    .filter((target) => {
      const path = posix.join(dirname(docPath), target).replace(/\/$/, "");
      return !files.has(path) && !folders.has(path);
    });
}

function linksTo(markdown: string, targetFileName: string): boolean {
  const escaped = targetFileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\]\\((\\./)?${escaped}(#[^)]*)?\\)`).test(markdown);
}

/** Script names a line refers to: `npm run <name>`, plus `npm test` and `npm start`. */
function scriptsNamedOnLine(line: string): string[] {
  const names: string[] = [];
  for (const match of line.matchAll(/\bnpm\s+run\s+([A-Za-z0-9:_-]+)/g)) names.push(match[1]);
  for (const match of line.matchAll(/\bnpm\s+(test|start)\b/g)) names.push(match[1]);
  return names;
}

/** Scripts named in the text that package.json does not define. */
function findUnknownScripts(markdown: string, knownScripts: Set<string>): string[] {
  return markdown
    .split(/\r?\n/)
    .flatMap(scriptsNamedOnLine)
    .filter((name) => !knownScripts.has(name));
}

test("every required contributor document exists and is not empty", () => {
  const required = [...DOC_PAIRS.flatMap((pair) => [pair.en, pair.pt]), ...SINGLE_FILES];
  const missing = required.filter((path) => !existsSync(join(ROOT, path)));
  assert.deepEqual(missing, [], `missing documents: ${missing.join(", ")}`);
  for (const path of required) {
    assert.ok(readRepoFile(path).trim().length > 0, `${path} is empty`);
  }
});

test("each English document has a Brazilian Portuguese version and the two link to each other", () => {
  for (const pair of DOC_PAIRS) {
    assert.ok(existsSync(join(ROOT, pair.pt)), `${pair.en} has no translation at ${pair.pt}`);
    assert.equal(dirname(pair.en), dirname(pair.pt), `${pair.en} and ${pair.pt} must sit in the same folder`);
    assert.ok(linksTo(readRepoFile(pair.en), basename(pair.pt)), `${pair.en} does not link to ${basename(pair.pt)}`);
    assert.ok(linksTo(readRepoFile(pair.pt), basename(pair.en)), `${pair.pt} does not link to ${basename(pair.en)}`);
  }
});

test("each English and Portuguese pair has the same subsections and the same command table", () => {
  const pairs = DOC_PAIRS.map(({ en, pt }) => ({ name: en, en: readRepoFile(en), pt: readRepoFile(pt) }));
  for (const pair of pairs) assert.deepEqual(findSubsectionMismatches(pair.en, pair.pt), [], pair.name);
  const readme = readmeHalves();
  assert.deepEqual(findSubsectionMismatches(readme.en, readme.pt, README_ENGLISH_ONLY), [], "README.md");
  for (const title of README_ENGLISH_ONLY) assert.ok(subsections(readme.en).flat().includes(title), title);
  for (const pair of [...pairs, { name: "README.md", ...readme }]) {
    assert.deepEqual(commandTable(pair.pt), commandTable(pair.en), `${pair.name}: the command tables differ`);
  }

  // The checks notice a subsection that is missing, or in another section, and a row that is missing.
  const english = "## A\n\n### One\n\n### Two\n\n## B\n";
  assert.deepEqual(findSubsectionMismatches(english, "## A\n\n### Um\n\n### Dois\n\n## B\n"), []);
  assert.deepEqual(findSubsectionMismatches(english, "## A\n\n### Um\n\n## B\n"), [
    "section 1: English has 2, Portuguese has 1",
  ]);
  assert.equal(findSubsectionMismatches(english, "## A\n\n### Um\n\n## B\n\n### Dois\n").length, 2);
  assert.equal(findSubsectionMismatches(english, "## A\n\n```md\n### Um\n### Dois\n```\n\n## B\n").length, 1);
  assert.deepEqual(findSubsectionMismatches(english, "## A\n\n### Um\n\n## B\n", ["Two"]), []);
  assert.deepEqual(commandTable("| `npm run build` | x |\n| `npm test` | y |\n| text | `npm run dev` |\n"), [
    "build",
    "test",
  ]);
});

test("each English and Portuguese pair has the same number of ## sections", () => {
  for (const pair of DOC_PAIRS) {
    const english = readRepoFile(pair.en);
    const portuguese = readRepoFile(pair.pt);
    assert.ok(countLevelTwoSections(english) > 0, `${pair.en} has no "##" sections`);
    assert.equal(findSectionCountMismatch(english, portuguese), null, `${pair.en} / ${pair.pt}`);
  }
});

test("every npm script named in the documents exists in package.json", () => {
  const knownScripts = readPackageScripts();
  const problems: string[] = [];
  for (const path of CHECKED_DOCS) {
    for (const name of findUnknownScripts(readRepoFile(path), knownScripts)) problems.push(`${path}: npm run ${name}`);
  }
  assert.deepEqual(problems, [], `unknown scripts:\n${problems.join("\n")}`);
});

test("the command tables of CONTRIBUTING and README list the scripts of package.json", () => {
  const scripts = readPackageScripts();
  const readme = readmeHalves();
  const tables = {
    "CONTRIBUTING.md": readRepoFile("CONTRIBUTING.md"),
    "CONTRIBUTING.pt-BR.md": readRepoFile("CONTRIBUTING.pt-BR.md"),
    "README.md (English)": readme.en,
    "README.md (Portuguese)": readme.pt,
  };
  for (const [name, markdown] of Object.entries(tables)) {
    assert.deepEqual(findTableProblems(commandTable(markdown), scripts), [], name);
  }
  for (const [name, reason] of Object.entries(NOT_IN_TABLE)) {
    assert.ok(scripts.has(name) && reason, `no longer needed: ${name}`);
  }

  // The check notices a script that does not exist, one that is not listed, and a table that is not there.
  const known = new Set(["postinstall", "test", "build"]);
  const row = (name: string) => `| \`npm run ${name}\` | text |\n`;
  assert.deepEqual(findTableProblems(commandTable(row("build") + row("test")), known), []);
  assert.deepEqual(findTableProblems(commandTable(row("build") + row("tset")), known), [
    "tset is not in package.json",
    "test is not in the table",
  ]);
  assert.equal(findTableProblems(commandTable("Run `npm test` and `npm run build`."), known).length, 2);
});

test("every file and folder named in the documents exists, and every link leads somewhere", () => {
  const repository = readRepository();
  const used = new Set<string>();
  for (const path of CHECKED_DOCS) {
    const markdown = readRepoFile(path);
    assert.deepEqual(findMissingPaths(markdown, path, repository), [], `${path} names what does not exist`);
    assert.deepEqual(findBrokenLinks(markdown, path, repository), [], `${path} has broken links`);
    for (const name of namedPaths(markdown, repository)) used.add(name);
  }
  // It looks at what it must look at, and excuses nothing that is not needed any more.
  for (const name of ["src/main/", "core.ts", "test/docs.test.ts", "src/shared/engine-actions.ts", "ribbon/"]) {
    assert.ok(used.has(name), `${name} was not looked at`);
  }
  for (const [name, reason] of Object.entries(NOT_IN_REPOSITORY)) {
    assert.ok(used.has(name) && reason, `no longer needed: ${name}`);
  }
});

test("the path check notices a missing file, folder and link, and leaves placeholders and outputs alone", () => {
  const repository: Repository = {
    files: new Set(["package.json", "src/engine/core.ts", "docs/GUIDE.md", "test/a.test.ts"]),
    folders: new Set(["src", "src/engine", "docs", "test"]),
    ignored: ["dist/", "test/out/"],
  };
  const missing = (markdown: string) => findMissingPaths(markdown, "docs/GUIDE.md", repository);

  for (const fine of [
    "See `core.ts`, `engine/core.ts`, (src/engine/core.ts) and [GUIDE.md](GUIDE.md#part).",
    "The folders `src/engine/` and engine/, and `node --test test/a.test.ts`.",
    "`topics/*.ts`, `PapyrusPDF-<version>.md`, `%APPDATA%/x/a.json`, https://example.com/a.md and `*.md`.",
    "`dist\\win-unpacked`, `dist/`, `test/out/a.png` and the `.ts` files, in English/Portuguese.",
  ]) {
    assert.deepEqual(missing(fine), [], fine);
  }
  const planted: [string, string][] = [
    ["the file `src/engine/tier1.ts`", "src/engine/tier1.ts"],
    ["**tier1.ts**: text", "tier1.ts"],
    ["a file in prose, styles.css.", "styles.css"],
    ["the folder `src/widgets/`", "src/widgets/"],
    ["the folder widgets/", "widgets/"],
    ["no ending: `src/engine/topics`", "src/engine/topics"],
    ["the end of a path is not a whole one: `src/core.ts`", "src/core.ts"],
    ["| `node --test test/b.test.ts` | text |", "test/b.test.ts"],
    ["```text\nsrc/old/   text\n```", "src/old/"],
    ["`src\\engine\\old.ts`", "src/engine/old.ts"],
    ["a file is not a folder: `core.ts/`", "core.ts/"],
  ];
  for (const [markdown, name] of planted) assert.deepEqual(missing(markdown), [name], markdown);

  const broken = (markdown: string) => findBrokenLinks(markdown, "docs/GUIDE.md", repository);
  assert.deepEqual(broken("[a](GUIDE.md) [b](../package.json) [c](#part) [d](https://example.com) [e](../src/)"), []);
  assert.deepEqual(broken('[a](package.json) <img src="../docs/no.png">'), ["package.json", "../docs/no.png"]);
});

test("the script check reports unknown scripts, the style tools like any other", () => {
  const knownScripts = new Set(["test", "typecheck"]);

  // Happy path: known scripts, including the npm test shorthand, pass.
  assert.deepEqual(findUnknownScripts("Run `npm test` and `npm run typecheck`.", knownScripts), []);

  // A misspelt script is reported.
  assert.deepEqual(findUnknownScripts("Then run `npm run tpyecheck`.", knownScripts), ["tpyecheck"]);

  // Nothing excuses a script that does not exist, and npm start needs a start script.
  assert.deepEqual(findUnknownScripts("`npm run lint` (added by the style-tools change)", knownScripts), ["lint"]);
  const sample = "`npm run deploy` (style-tools)\n`npm start` opens the app";
  assert.deepEqual(findUnknownScripts(sample, knownScripts), ["deploy", "start"]);
});

test("the section check reports a pair with a missing section", () => {
  const english = "# Title\n\n## Setup\n\ntext\n\n## Tests\n\n### Detail\n\n```md\n## not a heading\n```\n";
  const portugueseComplete = "# Título\n\n## Instalação\n\n## Testes\n";
  const portugueseMissing = "# Título\n\n## Instalação\n\n### Detalhe\n";

  assert.equal(countLevelTwoSections(english), 2, "### headings and fenced code must not count");
  assert.equal(findSectionCountMismatch(english, portugueseComplete), null);
  assert.equal(findSectionCountMismatch(english, portugueseMissing), 'English has 2 "##" sections, Portuguese has 1');
  assert.notEqual(findSectionCountMismatch("", "## Only in Portuguese\n"), null);
});

test("NOTICE names every directory under models/", () => {
  const notice = readRepoFile("NOTICE");
  const modelDirs = readdirSync(join(ROOT, "models"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  assert.ok(modelDirs.length > 0, "models/ has no directories to check");
  for (const dir of modelDirs) {
    assert.ok(notice.includes(`models/${dir}`), `NOTICE does not mention models/${dir}`);
  }
});
