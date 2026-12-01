import { newSessionKey } from "../../../shared/recovery-ids.ts";

/** This session's key for crash-recovery draft ids, so a new session never overwrites an older draft (R1). */
export const SESSION_KEY = newSessionKey();
export const baseName = (name: string) => name.replace(/\.pdf$/i, "");
export const samePath = (a: string | null, b: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
/** Error message without the prefix Electron adds on calls to the main process. */
export const errText = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
