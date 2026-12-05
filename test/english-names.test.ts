// English names in the code (FR5.1, FR5.2, FR5.4, FR5.8): comments, test titles and file names are in English, and the
// old name of the program, "papiro", is only where an earlier version must still be understood.
// node --test test/english-names.test.ts
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const FOLDERS = ["src", "test", "build"];
const TEXT_FILE = /\.(?:tsx?|mjs|css|html)$/;
/** Made by the tests, not written by anyone (see .gitignore). */
const GENERATED = ["test/out", "test/e2e-out", "test/tmp", "test/fixtures"];
const THIS_FILE = "test/english-names.test.ts";

type SourceText = { path: string; text: string };

function filesOf(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return GENERATED.includes(path) ? [] : filesOf(path);
    return [path];
  });
}

const ALL_PATHS = FOLDERS.flatMap(filesOf);
const SOURCES: SourceText[] = ALL_PATHS.filter((path) => TEXT_FILE.test(path)).map((path) => ({
  path,
  text: readFileSync(join(ROOT, path), "utf8"),
}));

// ---------- the old name of the program ----------

type Allowed = { path: string; text: string; reason: string };

/** The only places the old name may be: `text` in `path`, and why. */
const ALLOWED: Allowed[] = [
  { path: "build/check-no-test-hook.ts", text: "PAPIRO_E2E", reason: "the sign of the hook 1.0.2 was published with" },
  { path: "src/engine/ocr-paddle.ts", text: "PAPIRO_OCR_MODELS", reason: "the old variable is still read" },
  { path: "src/engine/watermarks.ts", text: "PapiroGS", reason: "explains the old watermark name" },
  { path: "src/engine/watermarks.ts", text: "(?:Papyrus|Papiro)GS", reason: "old watermarks are recognised (FR5.7)" },
  { path: "src/main/index.ts", text: '"Papiro PDF"', reason: "the old profile folder is copied at the first start" },
  { path: "src/main/print-layout.ts", text: '"papiro-print-"', reason: "old print leftovers are cleaned" },
  { path: "src/shared/settings-migration.ts", text: "`papiro.$", reason: "the table of old setting names (FR5.5)" },
  { path: "test/settings-migration.test.ts", text: '"papiro.', reason: "a profile of 1.0.2" },
  { path: "test/e2e/features-case.mjs", text: '"papiro.', reason: "settings saved by 1.0.2" },
  { path: "test/ocr-neural.test.ts", text: "PAPIRO_OCR_MODELS", reason: "the old variable is still read" },
  { path: "test/print-layout.test.ts", text: '"papiro-print-', reason: "old print leftovers are cleaned" },
  { path: "test/test-hook.test.ts", text: "PAPIRO_E2E", reason: "the old hook is found in a build and never starts" },
  { path: "test/watermark-and-protection.test.ts", text: "PapiroGS18", reason: "documents watermarked by 1.0.2" },
  { path: "test/watermark-and-protection.test.ts", text: "PapiroGR18", reason: "recipient marks of 1.0.2" },
  { path: THIS_FILE, text: "apiro", reason: "this rule names what it looks for" },
  { path: THIS_FILE, text: "PAPIRO", reason: "this rule names what it looks for" },
];

/** The lines that have the old name outside the allowed places. */
function oldNames({ path, text }: SourceText, allowed: Allowed[] = ALLOWED): string[] {
  const own = allowed.filter((a) => a.path === path);
  return text.split("\n").flatMap((line, i) => {
    const rest = own.reduce((l, a) => l.replaceAll(a.text, ""), line);
    return /papiro/i.test(rest) ? [`${path}:${i + 1}: ${line.trim()}`] : [];
  });
}

// ---------- comments, titles and file names ----------

/** Very common in Portuguese and no English words, without their accents. */
const PORTUGUESE = new Set(
  (
    "aba abas abrir acao acoes ainda alem alteracao amostra anexo anexos antes apaga apenas aqui arquivo arquivos " +
    "assim assinatura atual aviso bloco botao cabecalho cada caixa campo campos carimbo chave coluna comprimir " +
    "conteudo copia dados depois desfazer desenha deve devolve dialogo documento documentos dobra editar enquanto " +
    "entao entre escaneado esconde espaco este esse essa faixa fechar ferramenta fica ficam folha folhas fonte " +
    "fontes formulario formularios funcao geracao grava guarda imagem imagens impressao inserir isso isto janela " +
    "lado largura letra letras ligado linha linhas maior mais marca marcador marcadores menos menor mesma mesmo " +
    "muito nao nenhum nenhuma nome nomes nova novo numero onde opcao opcoes outra outro outras outros pacote padrao " +
    "pagina paginas painel para pela pelo perfil pode pois porque posicao preenche procura protecao qualquer quando " +
    "que quebra realce recentes recorta recursos remove rodape salvar sao sem sempre senha senhas seta sobre sombra " +
    "somente tambem tamanho tarja tela testa teste testes texto textos tira titulo toda todas todos trecho tudo uma " +
    "usuario valor vazio vazia volta"
  ).split(" "),
);
/** English words among the ones above, as they are written in this project's comments. */
const ENGLISH = new Set(["remove"]);
/** Words with an accent that English writes so too. */
const ACCENTED_ENGLISH = new Set(["Bézier"]);

const plain = (word: string) => word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The Portuguese words of a text. What is quoted, in backticks or in braces is an example, not prose. */
function portugueseWords(text: string): string[] {
  const prose = text.replace(/`[^`]*`|"[^"\n]*"|“[^”]*”|\{[^}]*\}/g, " ");
  return (prose.match(/\p{L}+/gu) ?? []).filter(
    (word) =>
      !ACCENTED_ENGLISH.has(word) &&
      !ENGLISH.has(word.toLowerCase()) &&
      (/[áàâãéêíóôõúç]/i.test(word) || PORTUGUESE.has(plain(word))),
  );
}

/** A slash after one of these starts a regular expression, not a division. */
const BEFORE_REGEX = /(?:[(,=:[!&|?{;+\-*%~^>]|\b(?:return|typeof|case|in|of|await)|^)\s*$/;

/** The comments of a source file, each with its line. */
function commentsOf({ path, text }: SourceText): { line: number; text: string }[] {
  const found: { line: number; text: string }[] = [];
  const add = (from: number, to: number) =>
    found.push({ line: text.slice(0, from).split("\n").length, text: text.slice(from, to) });
  const style = path.endsWith(".css") ? /\/\*[\s\S]*?\*\//g : path.endsWith(".html") ? /<!--[\s\S]*?-->/g : null;
  if (style) {
    for (const m of text.matchAll(style)) add(m.index, m.index + m[0].length);
    return found;
  }
  // Code: walks over strings, templates (with the code inside them) and regular expressions.
  const braces: ("code" | "template")[] = [];
  let i = 0;
  const skipTemplate = () => {
    while (i < text.length && text[i] !== "`") {
      if (text[i] === "\\") i++;
      else if (text[i] === "$" && text[i + 1] === "{") {
        braces.push("template");
        i += 2;
        return;
      }
      i++;
    }
    i++;
  };
  while (i < text.length) {
    const c = text[i];
    const two = text.slice(i, i + 2);
    if (two === "//" || two === "/*") {
      const end = two === "//" ? text.indexOf("\n", i) : text.indexOf("*/", i + 2) + 2;
      const to = end < i ? text.length : end;
      add(i, to);
      i = to;
    } else if (c === '"' || c === "'") {
      i++;
      while (i < text.length && text[i] !== c && text[i] !== "\n") i += text[i] === "\\" ? 2 : 1;
      i++;
    } else if (c === "`") {
      i++;
      skipTemplate();
    } else if (c === "{") {
      braces.push("code");
      i++;
    } else if (c === "}") {
      i++;
      if (braces.pop() === "template") skipTemplate();
    } else if (
      c === "/" &&
      text[i - 1] !== "<" &&
      BEFORE_REGEX.test(text.slice(text.lastIndexOf("\n", i - 1) + 1, i))
    ) {
      i++;
      for (let inSet = false; i < text.length && text[i] !== "\n" && (inSet || text[i] !== "/"); i++) {
        if (text[i] === "\\") i++;
        else if (text[i] === "[") inSet = true;
        else if (text[i] === "]") inSet = false;
      }
      i++;
    } else i++;
  }
  return found;
}

const titlesOf = ({ text }: SourceText) =>
  [...text.matchAll(/\btest\(\s*(?:"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/g)].map((m) => m[1] ?? m[2]);

const report = (path: string, where: number | string, text: string) =>
  portugueseWords(text).length ? [`${path}:${where}: ${portugueseWords(text).join(", ")}`] : [];

const wrongComments = (source: SourceText) =>
  commentsOf(source).flatMap((c) => report(source.path, c.line, c.text.replace(/^\s*\*/gm, "")));
const wrongTitles = (source: SourceText) => titlesOf(source).flatMap((title) => report(source.path, "title", title));
const wrongName = (path: string) => report(path, "name", path.replace(/([a-z])([A-Z])/g, "$1 $2"));

test("the old name of the program is only where an earlier version must be understood", () => {
  assert.deepEqual(
    SOURCES.flatMap((s) => oldNames(s)),
    [],
  );
  assert.deepEqual(
    ALL_PATHS.filter((path) => /papiro/i.test(path)),
    [],
    "file names",
  );
  for (const a of ALLOWED) {
    assert.ok(a.reason.length > 10, `${a.path} states no reason`);
    const source = SOURCES.find((s) => s.path === a.path);
    assert.ok(source?.text.includes(a.text), `no longer needed: ${a.text} in ${a.path}`);
  }
});

test("comments are in English", () => {
  assert.deepEqual(SOURCES.flatMap(wrongComments), []);
  const total = SOURCES.reduce((n, s) => n + commentsOf(s).length, 0);
  assert.ok(total > 1000, `the comments are found (${total})`);
});

test("test titles and file names are in English", () => {
  const tests = SOURCES.filter((s) => s.path.endsWith(".test.ts"));
  assert.deepEqual(tests.flatMap(wrongTitles), []);
  for (const s of tests) assert.ok(titlesOf(s).length > 0, `${s.path}: no title found`);
  assert.deepEqual(ALL_PATHS.flatMap(wrongName), []);
});

test("the Windows identity and the package name stay as they were (FR5.8)", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.build.appId, "local.papiro.pdf");
  assert.equal(pkg.name, "papiro-pdf");
  const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
  assert.equal(lock.name, "papiro-pdf");
});

test("a planted old name is noticed, and an allowed one only in its own place", () => {
  const at = (path: string, text: string) => oldNames({ path, text }).length;
  for (const text of [
    "window.papiro.engine()",
    "const PAPIRO_NEW = 1;",
    'join(dir, "Papiro PDF")',
    "/PapiroF1 12 Tf",
  ]) {
    assert.equal(at("src/renderer/src/App.tsx", `a();\n${text}\nb();`), 1, text);
  }
  assert.equal(at("src/main/index.ts", 'join(app.getPath("appData"), "Papiro PDF")'), 0);
  assert.equal(at("src/main/index.ts", 'join("Papiro PDF", "papiro.json")'), 1, "the rest of an allowed line counts");
  assert.equal(at("src/renderer/src/state/storage.ts", 'localStorage.getItem("papiro.theme")'), 1);
  assert.deepEqual(oldNames({ path: "x.ts", text: "papyrus" }), []);
});

test("planted Portuguese is noticed in a comment, a title and a file name, and quoted data is not", () => {
  const comments = (text: string, path = "src/x.ts") => wrongComments({ path, text });
  const hole = "$" + "{"; // a template's hole, which the linter takes for a mistake in a plain string
  assert.deepEqual(comments("a();\n// grava o arquivo\n"), ["src/x.ts:2: grava, arquivo"]);
  assert.deepEqual(comments("/**\n * Página inteira\n */"), ["src/x.ts:1: Página"]);
  assert.deepEqual(comments(`f(\`a ${hole}/* quando */ b}\`);`), ["src/x.ts:1: quando"]);
  assert.deepEqual(comments("const r = /[/]'/; // senha"), ["src/x.ts:1: senha"]);
  assert.deepEqual(comments(".a {} /* barra de rodapé */", "src/x.css"), ["src/x.css:1: rodapé"]);
  assert.deepEqual(comments("<!-- janela -->", "src/x.html"), ["src/x.html:1: janela"]);
  for (const fine of [
    'const s = "// grava o arquivo";',
    `const u = \`http://x/${hole}a}/arquivo\`;`,
    "const r = /\\/\\/ senha/;",
    '// finds "Marca d\'água" and `{arquivo}` on the page',
    "// the Bézier curve of the label",
  ]) {
    assert.deepEqual(comments(fine), [], fine);
  }
  const titled = (title: string) => wrongTitles({ path: "x.test.ts", text: `te${""}st("${title}", () => {});` });
  assert.deepEqual(titled("abre o documento"), ["x.test.ts:title: documento"]);
  assert.deepEqual(titled("opens “Página 2” and reads {arquivo}"), []);
  assert.deepEqual(wrongName("test/protecao.test.ts"), ["test/protecao.test.ts:name: protecao"]);
  assert.deepEqual(wrongName("test/pacote-a.test.ts"), ["test/pacote-a.test.ts:name: pacote"]);
  assert.deepEqual(wrongName("src/renderer/src/PainelLateral.tsx"), [
    "src/renderer/src/PainelLateral.tsx:name: Painel",
  ]);
  assert.deepEqual(wrongName("src/renderer/src/page/edit-text.ts"), []);
});
