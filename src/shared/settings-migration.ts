// The saved names of version 1.0.2 and earlier, and how what they hold comes along to the new names (ADR-003).
// Every rename of a saved setting or file has a line in this table; the code elsewhere uses the new names only.
// No Electron, no DOM at load time: the renderer uses it on localStorage, the tests on a storage in memory.

export interface SettingMapping {
  legacyName: string;
  newName: string;
  /** `setting`: a name in the renderer's localStorage; `main-file`: a file in the profile folder. */
  store: "setting" | "main-file";
  /** Old value to new value, for a setting whose saved values were renamed too; other values are copied as they are. */
  valueRenames?: Readonly<Record<string, string>>;
}

const setting = (name: string): SettingMapping => ({
  legacyName: `papiro.${name}`,
  newName: `papyrus.${name}`,
  store: "setting",
});

/** The recent files list. */
export const RECENT_FILES: SettingMapping = {
  legacyName: "recentes.json",
  newName: "recent-files.json",
  store: "main-file",
};

/** Everything 1.0.2 saves under an old name. None of it has a value in Portuguese, so no value is renamed. */
export const SETTING_MAPPINGS: readonly SettingMapping[] = [
  setting("signature"),
  setting("layout"),
  setting("readMode"),
  setting("ocrLang"),
  setting("uiLang"),
  setting("theme"),
  setting("ocrQuality"),
  setting("ocrCleanup"),
  setting("stampName"),
  RECENT_FILES,
];

/** The setting that lists, by their new names, the settings already copied: each one is copied once. */
export const MIGRATION_MARK = "papyrus.migrated";

/** The part of localStorage the settings use. */
export type SettingsStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface Settings {
  /** Copies the settings still under an old name. To be called before anything reads a setting. */
  migrate: () => void;
  read: (name: string) => string | null;
  /** Saves a setting; null deletes it, with its old copy, so that it does not come back and nothing of it stays. */
  write: (name: string, value: string | null) => void;
}

/**
 * The saved settings. A storage that cannot be reached or written is not an error: a read gives null or the value
 * under the old name, and a write is lost, as it would be in any case.
 */
export function createSettings(
  storage: () => SettingsStorage,
  mappings: readonly SettingMapping[] = SETTING_MAPPINGS,
): Settings {
  const settings = mappings.filter((m) => m.store === "setting");
  const attempt = <T>(fn: (s: SettingsStorage) => T, fallback: T): T => {
    try {
      return fn(storage());
    } catch {
      return fallback; // no storage
    }
  };
  const copied = (s: SettingsStorage) => new Set((s.getItem(MIGRATION_MARK) ?? "").split(",").filter(Boolean));
  const legacyValue = (s: SettingsStorage, m: SettingMapping): string | null => {
    const value = s.getItem(m.legacyName);
    return value === null ? null : (m.valueRenames?.[value] ?? value);
  };

  return {
    migrate() {
      const done = attempt(copied, new Set<string>());
      const before = done.size;
      for (const m of settings) {
        if (done.has(m.newName)) continue;
        const isCopied = attempt((s) => {
          const value = legacyValue(s, m);
          if (value === null) return false;
          if (s.getItem(m.newName) === null) s.setItem(m.newName, value);
          return true;
        }, false);
        if (isCopied) done.add(m.newName);
      }
      if (done.size > before) attempt((s) => s.setItem(MIGRATION_MARK, [...done].join(",")), undefined);
    },
    read(name) {
      return attempt((s) => {
        const value = s.getItem(name);
        if (value !== null) return value;
        const m = settings.find((x) => x.newName === name);
        // not copied yet (the storage could not be written): the old name still holds it
        return m && !copied(s).has(name) ? legacyValue(s, m) : null;
      }, null);
    },
    write(name, value) {
      attempt((s) => {
        if (value !== null) s.setItem(name, value);
        else {
          const m = settings.find((x) => x.newName === name);
          // the old copy first: if only one of the two can be removed, the setting must not come back from the old one
          if (m) s.removeItem(m.legacyName);
          s.removeItem(name);
        }
      }, undefined);
    },
  };
}
