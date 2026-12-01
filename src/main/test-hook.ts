// The click-through test hook (ADR-004, FR6.6): runs the test script named by PAPYRUS_E2E inside the main process.
// It is compiled only into the test build (`npm run build:e2e`): src/main/main-state.ts makes it, and the rest of
// src/main/ uses it, behind the build-time constant `__E2E_BUILD__`, so the published build leaves this whole file
// out, and build/check-no-test-hook.ts proves it before the installer is made. No Electron import at run time, so
// the tests can load it in Node.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { BrowserWindow } from "electron";

/** Names the hook in the built code: the checker looks for it. */
export const TEST_HOOK_MARKER = "papyrus-test-hook-build";

/** Ready-made answers for the native dialogs and the printer. */
export interface TestAnswers {
  open: string[][];
  save: (string | null)[];
  folder: (string | null)[];
  printTo: string | null;
}

/** What the test script may use besides the window. */
export interface TestTools {
  callEngine: (method: string, args: unknown[], doc?: number) => Promise<unknown>;
  hooks: TestAnswers;
  userData: string;
}

export interface TestHook {
  /** A profile of its own: the tests touch no recent file or signature of the user, nor the instance lock. */
  readonly userData: string;
  readonly answers: TestAnswers;
  /** Runs the test script on the window, then ends the app through `exit` with the script's result. */
  run(win: BrowserWindow, callEngine: TestTools["callEngine"], exit: (code: number) => void): Promise<void>;
}

/**
 * The hook, when PAPYRUS_E2E names a test script; null otherwise. The packaged test build also needs
 * PAPYRUS_E2E_PACKAGED=1.
 */
export function createTestHook(env: NodeJS.ProcessEnv, isPackaged: boolean): TestHook | null {
  const script = env.PAPYRUS_E2E;
  if (!script || (isPackaged && env.PAPYRUS_E2E_PACKAGED !== "1")) return null;
  const userData = join(tmpdir(), "papyrus-e2e-profile");
  const answers: TestAnswers = { open: [], save: [], folder: [], printTo: null };
  return {
    userData,
    answers,
    async run(win, callEngine, exit) {
      console.log(`[e2e] ${TEST_HOOK_MARKER}`);
      try {
        const mod = await import(pathToFileURL(script).href);
        const tools: TestTools = { callEngine, hooks: answers, userData };
        await mod.default(win, tools);
      } catch (err) {
        console.error("[e2e] FAILED:", err);
        process.exitCode = 1;
      }
      exit(Number(process.exitCode ?? 0));
    },
  };
}
