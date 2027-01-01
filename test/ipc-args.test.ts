// Checks on the arguments of the file calls the user interface makes to the main process (R5, FR6.5).
// node --test test/ipc-args.test.ts
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import {
  type Checked,
  checkBytes,
  checkExternalUrl,
  checkJoin,
  checkPath,
  type FileCallProblem,
} from "../src/main/ipc-args.ts";
import { sourceFiles } from "./source-files.ts";

const problemOf = (result: Checked<unknown>): FileCallProblem | null => (result.ok ? null : result.problem);
const acceptedValue = <T>(result: Checked<T>): T | null => (result.ok ? result.value : null);

test("empty, relative, NUL and device paths are refused (R5)", () => {
  const bad = [
    "",
    "package.json",
    "..\\secret.pdf",
    "C:file.pdf",
    "\\file.pdf",
    "C:\\a\0.pdf",
    "\\\\.\\PhysicalDrive0",
    "\\\\.\\C:\\file.pdf",
    "//./pipe/x",
    "\\\\?\\GLOBALROOT\\Device\\x",
    "\\\\?\\UNC\\.\\pipe",
    "\\\\server",
    "C:\\docs\\CON",
    "C:\\docs\\con.pdf",
    "C:\\docs\\NUL.txt",
    "C:\\docs\\PRN\\a.pdf",
    "C:\\docs\\AUX.pdf",
    "C:\\docs\\COM1",
    "C:\\docs\\LPT9.pdf",
    "\\\\server\\share\\nul.pdf",
  ];
  for (const path of bad) assert.equal(problemOf(checkPath(path)), "badPath", JSON.stringify(path));
  assert.equal(problemOf(checkJoin(["C:\\out", "..\\..\\Windows\\a.pdf"])), "outsideFolder");
});

test("H4: checkExternalUrl allows only well-formed http, https and mailto URLs", () => {
  for (const ok of ["https://example.com/path?a=1", "http://example.org", "mailto:user@example.com"]) {
    assert.equal(checkExternalUrl(ok), ok, ok);
  }
  const bad = [
    "",
    "   ",
    "javascript:alert(1)",
    "file:///C:/Windows/win.ini",
    "ms-settings:defaultapps",
    "https://example.com/\nnewline",
    "http://",
    "mailto:",
    null,
    undefined,
    123,
    {},
  ];
  for (const value of bad) assert.equal(checkExternalUrl(value), null, String(value));
});

test("full paths on a drive and on a network share pass unchanged", () => {
  const good = [
    "C:\\Users\\Ana\\Documentos\\relatório final.pdf",
    "d:/pasta/a.pdf",
    "C:\\",
    "\\\\server\\share\\a.pdf",
    "//server/share/a.pdf",
    "\\\\wsl.localhost\\Ubuntu\\home\\a.pdf",
    "\\\\?\\C:\\long\\a.pdf",
    "\\\\?\\UNC\\server\\share\\a.pdf",
  ];
  for (const path of good) assert.equal(acceptedValue(checkPath(path)), path);
  assert.equal(acceptedValue(checkPath(join(process.cwd(), "a.pdf"))), join(process.cwd(), "a.pdf"));
});

test("a path that is not a string is refused", () => {
  for (const value of [undefined, null, 0, {}, ["C:\\a.pdf"], new String("C:\\a.pdf"), true]) {
    assert.equal(problemOf(checkPath(value)), "badPath", String(value));
  }
});

test("bytes must be a byte array", () => {
  const bytes = new Uint8Array([1, 2, 3]);
  assert.equal(acceptedValue(checkBytes(bytes)), bytes);
  assert.equal(acceptedValue(checkBytes(Buffer.from("pdf")))?.length, 3, "a Buffer is a byte array");
  assert.equal(problemOf(checkBytes(new Uint8Array())), null, "an empty file can be written");
  for (const value of ["text", [1, 2, 3], undefined, null, new ArrayBuffer(4), new Uint16Array(2), { length: 2 }]) {
    assert.equal(problemOf(checkBytes(value)), "badBytes", String(value));
  }
});

test("joined parts stay inside the first folder", () => {
  assert.equal(acceptedValue(checkJoin(["C:\\out", "contract_part1.pdf"])), "C:\\out\\contract_part1.pdf");
  assert.equal(acceptedValue(checkJoin(["\\\\server\\share", "sub", "a.pdf"])), "\\\\server\\share\\sub\\a.pdf");
  assert.equal(acceptedValue(checkJoin(["C:\\out", "sub", "..", "a.pdf"])), "C:\\out\\a.pdf", "back inside the folder");
  assert.equal(
    acceptedValue(checkJoin(["C:\\out", "..notes.pdf"])),
    "C:\\out\\..notes.pdf",
    "a name may start with dots",
  );
  assert.equal(acceptedValue(checkJoin(["C:\\", "a.pdf"])), "C:\\a.pdf");

  for (const part of ["..", "../a.pdf", "..\\out2\\a.pdf", "sub\\..\\..\\a.pdf", "D:\\a.pdf", "D:a.pdf", "\\a.pdf"]) {
    assert.equal(problemOf(checkJoin(["C:\\out", part])), "outsideFolder", part);
  }
  for (const parts of [[], ["out", "a.pdf"], ["C:\\out", 3], ["C:\\out", "a\0.pdf"], [null, "a.pdf"]]) {
    assert.equal(problemOf(checkJoin(parts)), "badPath", JSON.stringify(parts));
  }
});

test("every file call in the main process goes through the checks", () => {
  const sources = sourceFiles("src/main").map(({ text }) => text);
  const handlerOf = (channel: string) => {
    const named = sources.filter((text) => text.includes(`"${channel}"`));
    assert.equal(named.length, 1, `one file must have the handler for ${channel}`);
    const [source] = named;
    const start = source.indexOf(`"${channel}"`);
    assert.notEqual(start, -1, `no handler for ${channel}`);
    assert.equal(source.indexOf(`"${channel}"`, start + 1), -1, `one handler for ${channel}`);
    const end = source.indexOf("ipcMain.", start);
    return source.slice(start, end === -1 ? undefined : end);
  };
  const checks: Record<string, string[]> = {
    "read-file": ["isFromMainWindow(", "checkPath(", "pathAuth.isAllowed("],
    "write-file": ["isFromMainWindow(", "checkPath(", "checkBytes(", "pathAuth.isAllowed(", "fh.sync()"],
    "check-writable": ["isFromMainWindow(", "checkPath(", "pathAuth.isAllowed("],
    "join-path": ["isFromMainWindow(", "checkJoin("],
    "show-in-folder": ["isFromMainWindow(", "checkPath("],
    "convert-to-pdf": ["isFromMainWindow(", "checkPath("],
    "recent-add": ["isFromMainWindow(", "checkPath(", "pathAuth.isAllowed("],
    "recent-page": ["isFromMainWindow(", "checkPath("],
    "recent-remove": ["isFromMainWindow(", "checkPath("],
    "allow-dropped-path": ["isFromMainWindow(", "checkPath(", "pathAuth.allowFile("],
  };
  for (const [channel, needed] of Object.entries(checks)) {
    for (const check of needed) assert.ok(handlerOf(channel).includes(check), `${channel} must call ${check})`);
  }
});
