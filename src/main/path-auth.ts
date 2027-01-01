// User-chosen file path authorization store (H4).
// Tracks files and folders explicitly chosen by the user (native dialogs, recent files loaded from disk,
// Explorer/CLI launch arguments, and preload-verified drag-and-drop files) so IPC handlers can reject
// arbitrary paths from a compromised renderer without breaking any legitimate offline workflow.
// Pure: no Electron import and no disk access, so Node unit tests verify every rule directly.
import { win32 } from "node:path";
import { checkPath } from "./ipc-args.ts";
import { isPathInsideDir } from "./window-policy.ts";

export type PathAccess = "read" | "write";

const canonical = (p: string): string => win32.resolve(p).toLowerCase();

export class PathAuthorizer {
  private readonly readFiles = new Set<string>();
  private readonly writeFiles = new Set<string>();
  private readonly writeDirs = new Set<string>();

  /** Authorizes a single user-chosen file path for read, write, or both. */
  allowFile(path: string, access: PathAccess | "readwrite" = "read"): boolean {
    const checked = checkPath(path);
    if (!checked.ok) return false;
    const norm = canonical(checked.value);
    if (access === "read" || access === "readwrite") this.readFiles.add(norm);
    if (access === "write" || access === "readwrite") {
      this.writeFiles.add(norm);
      // Saving to a path also authorizes reading it back (e.g. signature verification, reopen).
      this.readFiles.add(norm);
    }
    return true;
  }

  /** Authorizes a user-chosen output folder (e.g. from folder-dialog) for files strictly inside it. */
  allowDir(dirPath: string): boolean {
    const checked = checkPath(dirPath);
    if (!checked.ok) return false;
    this.writeDirs.add(canonical(checked.value));
    return true;
  }

  /** Seeds authorization from recent files loaded by the main process from disk. */
  seedRecents(paths: Iterable<string>): void {
    for (const p of paths) this.allowFile(p, "readwrite");
  }

  /**
   * True when `path` is a valid absolute path authorized for `access`.
   * Rejects invalid shapes, device names, and any path not authorized by a file entry or folder subtree.
   */
  isAllowed(path: unknown, access: PathAccess): boolean {
    const checked = checkPath(path);
    if (!checked.ok) return false;
    const norm = canonical(checked.value);
    if (access === "read" && this.readFiles.has(norm)) return true;
    if (access === "write" && this.writeFiles.has(norm)) return true;
    for (const dir of this.writeDirs) {
      if (isPathInsideDir(norm, dir)) return true;
    }
    return false;
  }

  /** True when `show-in-folder` may reveal `path` (must be authorized for read or write). */
  canShowInFolder(path: unknown): boolean {
    return this.isAllowed(path, "read") || this.isAllowed(path, "write");
  }

  /** Clears all authorizations (intended for unit tests). */
  reset(): void {
    this.readFiles.clear();
    this.writeFiles.clear();
    this.writeDirs.clear();
  }
}

/** Main-process singleton authorization store, wired across IPC handlers in Wave 2. */
export const pathAuth = new PathAuthorizer();
