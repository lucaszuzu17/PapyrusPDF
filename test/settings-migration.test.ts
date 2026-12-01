// Upgrading from 1.0.2 (FR5.5, NFR4, ADR-003): the saved settings, the signature and the recent files come along,
// and what the person deletes stays deleted.
// node --test test/settings-migration.test.ts
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  clearRecents,
  type Recent,
  readRecents,
  recentFiles,
  removeRecent,
  saveRecents,
} from "../src/main/recents-store.ts";
import * as keys from "../src/renderer/src/state/storage.ts";
import {
  createSettings,
  MIGRATION_MARK,
  SETTING_MAPPINGS,
  type SettingMapping,
  type SettingsStorage,
} from "../src/shared/settings-migration.ts";

/** What 1.0.2 saves in localStorage: its nine names, each with a value it writes. */
const PROFILE_102: Record<string, string> = {
  "papiro.signature": "data:image/png;base64,iVBORw0KGgo=",
  "papiro.layout": "double",
  "papiro.readMode": "sepia",
  "papiro.ocrLang": "por+eng",
  "papiro.uiLang": "en",
  "papiro.theme": "dark",
  "papiro.ocrQuality": "best",
  "papiro.ocrCleanup": "0",
  "papiro.stampName": "João Silva",
};
const newNameOf = (legacyName: string) => legacyName.replace("papiro.", "papyrus.");

/** The part of localStorage the settings use; `locked` makes every write fail, as a full disk does. */
class MemoryStorage implements SettingsStorage {
  locked = false;
  readonly items: Map<string, string>;
  constructor(items: Record<string, string> = {}) {
    this.items = new Map(Object.entries(items));
  }
  getItem(name: string): string | null {
    return this.items.get(name) ?? null;
  }
  setItem(name: string, value: string): void {
    if (this.locked) throw new Error("QuotaExceededError");
    this.items.set(name, value);
  }
  removeItem(name: string): void {
    if (this.locked) throw new Error("QuotaExceededError");
    this.items.delete(name);
  }
}

/** One start of the app on that storage. */
function start(storage: SettingsStorage, mappings?: readonly SettingMapping[]) {
  const settings = createSettings(() => storage, mappings);
  settings.migrate();
  return settings;
}

const RECENTS_102: Recent[] = [
  { path: "C:\\docs\\contract.pdf", name: "contract.pdf", page: 3, when: 1_700_000_000_000 },
  { path: "C:\\docs\\relatório.pdf", name: "relatório.pdf", page: 0, when: 1_600_000_000_000 },
];

/** A fresh profile folder under test/tmp/, removed when the test ends. */
function profile(t: { after: (fn: () => void) => void }, files: Record<string, string> = {}): string {
  const dir = join(import.meta.dirname, "tmp", `settings-${process.pid}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const jsonOf = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, name), "utf8"));
const legacyFile = { "recentes.json": JSON.stringify(RECENTS_102, null, 1) };

test("a 1.0.2 profile keeps every setting and the signature, and the old values stay", () => {
  const storage = new MemoryStorage(PROFILE_102);
  const settings = start(storage);
  for (const [legacyName, value] of Object.entries(PROFILE_102)) {
    assert.equal(settings.read(newNameOf(legacyName)), value, legacyName);
    assert.equal(storage.getItem(newNameOf(legacyName)), value, `${legacyName} is copied, not only read`);
    assert.equal(storage.getItem(legacyName), value, `going back to 1.0.2 finds ${legacyName}`);
  }
});

test("a new value is never replaced by an old one", () => {
  const storage = new MemoryStorage({ ...PROFILE_102, "papyrus.theme": "light" });
  assert.equal(start(storage).read("papyrus.theme"), "light");
  const settings = start(storage);
  settings.write("papyrus.layout", "single");
  assert.equal(start(storage).read("papyrus.layout"), "single");
  assert.equal(storage.getItem("papiro.layout"), "double", "writing a new value leaves the old one as it was");
});

test("each setting is copied once, and a setting that was not there yet can still come later", () => {
  const { "papiro.stampName": name, ...rest } = PROFILE_102;
  const storage = new MemoryStorage(rest);
  start(storage);
  // both as if changed by another program: the new name is gone, the old one has another value
  storage.removeItem("papyrus.theme");
  storage.setItem("papiro.theme", "light");
  storage.setItem("papiro.stampName", name);
  const settings = start(storage);
  assert.equal(settings.read("papyrus.theme"), null, "the theme was copied before: not again");
  assert.equal(settings.read("papyrus.stampName"), name, "the stamp name had never been copied");
  assert.ok(storage.getItem(MIGRATION_MARK)?.includes("papyrus.theme"), "the mark names what was copied");
});

test("a deleted signature does not come back, and its old copy is gone", () => {
  const storage = new MemoryStorage(PROFILE_102);
  start(storage).write("papyrus.signature", null);
  assert.equal(storage.getItem("papiro.signature"), null, "no copy stays on the disk");
  assert.equal(start(storage).read("papyrus.signature"), null);
  assert.equal(start(storage).read("papyrus.theme"), "dark", "the other settings stay");

  // a signature drawn after the upgrade is deleted the same way
  const settings = start(storage);
  settings.write("papyrus.signature", "data:image/png;base64,AAAA");
  settings.write("papyrus.signature", null);
  assert.equal(start(storage).read("papyrus.signature"), null);
});

test("while the copy cannot be made, reads fall back to the old name", () => {
  const storage = new MemoryStorage(PROFILE_102);
  storage.locked = true;
  const settings = start(storage);
  assert.equal(settings.read("papyrus.signature"), PROFILE_102["papiro.signature"]);
  assert.equal(settings.read("papyrus.theme"), "dark");
  assert.doesNotThrow(() => settings.write("papyrus.theme", "light"), "a write that fails is not a crash");

  storage.locked = false;
  assert.equal(start(storage).read("papyrus.theme"), "dark");
  assert.equal(storage.getItem("papyrus.theme"), "dark", "copied as soon as the storage can be written");
  assert.equal(storage.getItem("papyrus.signature"), PROFILE_102["papiro.signature"]);
});

test("a storage that cannot even be reached gives no setting and no error", () => {
  const settings = createSettings(() => {
    throw new Error("SecurityError");
  });
  assert.doesNotThrow(() => settings.migrate());
  assert.equal(settings.read("papyrus.theme"), null);
  assert.doesNotThrow(() => settings.write("papyrus.theme", null));
});

test("a renamed value is copied under its new name, and any other value as it is", () => {
  const mappings: SettingMapping[] = [
    { legacyName: "old.size", newName: "new.size", store: "setting", valueRenames: { grande: "large" } },
    { legacyName: "old.paper", newName: "new.paper", store: "setting", valueRenames: { Carta: "Letter" } },
  ];
  const storage = new MemoryStorage({ "old.size": "grande", "old.paper": "A4" });
  const settings = start(storage, mappings);
  assert.equal(settings.read("new.size"), "large");
  assert.equal(settings.read("new.paper"), "A4");
  const locked = new MemoryStorage({ "old.size": "grande" });
  locked.locked = true;
  assert.equal(start(locked, mappings).read("new.size"), "large", "the fallback renames it too");
});

test("the table names everything 1.0.2 saves, and the app uses every new name", () => {
  const settings = SETTING_MAPPINGS.filter((m) => m.store === "setting");
  assert.deepEqual(settings.map((m) => m.legacyName).sort(), Object.keys(PROFILE_102).sort());
  for (const m of settings) assert.equal(m.newName, newNameOf(m.legacyName));
  const used = Object.entries(keys)
    .filter(([name]) => name.endsWith("_KEY"))
    .map(([, value]) => value as string);
  assert.deepEqual(used.sort(), settings.map((m) => m.newName).sort());
  const files = SETTING_MAPPINGS.filter((m) => m.store === "main-file").map((m) => [m.legacyName, m.newName]);
  assert.deepEqual(files, [["recentes.json", "recent-files.json"]]);
});

test("recent files are read from the old file only when the new one does not exist", (t) => {
  const dir = profile(t, legacyFile);
  assert.deepEqual(readRecents(dir), RECENTS_102);
  assert.equal(existsSync(join(dir, "recent-files.json")), false, "reading writes nothing");

  const list = [{ path: "C:\\docs\\new.pdf", name: "new.pdf", page: 1, when: 1_800_000_000_000 }];
  saveRecents(dir, list);
  assert.deepEqual(readRecents(dir), list);
  assert.deepEqual(jsonOf(dir, "recentes.json"), RECENTS_102, "the old file stays for 1.0.2");
  saveRecents(dir, []);
  assert.deepEqual(readRecents(dir), [], "an empty new list counts: the old one does not come back");
  assert.deepEqual(recentFiles(dir), [join(dir, "recent-files.json"), join(dir, "recentes.json")]);
});

test("removing one recent file, or clearing them, holds in the old file too", (t) => {
  const dir = profile(t, legacyFile);
  assert.deepEqual(removeRecent(dir, readRecents(dir), "c:\\DOCS\\contract.pdf"), [RECENTS_102[1]]);
  assert.deepEqual(jsonOf(dir, "recent-files.json"), [RECENTS_102[1]]);
  assert.deepEqual(jsonOf(dir, "recentes.json"), [RECENTS_102[1]]);

  assert.deepEqual(clearRecents(dir), []);
  assert.deepEqual(jsonOf(dir, "recent-files.json"), []);
  assert.deepEqual(jsonOf(dir, "recentes.json"), []);
  assert.deepEqual(readRecents(dir), []);

  const fresh = profile(t);
  removeRecent(fresh, clearRecents(fresh), "C:\\docs\\contract.pdf");
  assert.equal(existsSync(join(fresh, "recentes.json")), false, "no old file is made where there was none");
});

test("a damaged old file gives an empty list and is not overwritten", (t) => {
  for (const damaged of ["{ this is not json", '{"path":"C:\\\\a.pdf"}', ""]) {
    const dir = profile(t, { "recentes.json": damaged });
    assert.deepEqual(readRecents(dir), [], damaged);
    removeRecent(dir, readRecents(dir), "C:\\a.pdf");
    clearRecents(dir);
    assert.equal(readFileSync(join(dir, "recentes.json"), "utf8"), damaged, "kept as it was");
  }
  const dir = profile(t, { "recent-files.json": "broken", ...legacyFile });
  assert.deepEqual(readRecents(dir), [], "a damaged new file gives an empty list, as a damaged file always has");
});
