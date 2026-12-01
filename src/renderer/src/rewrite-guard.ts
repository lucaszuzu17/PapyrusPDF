// The warning before an action that would break the digital signatures of a signed PDF (ADR-006, FR6.2).
// Pure decisions with no React or Electron import: the engine proxy in api.ts runs every call through
// `guardEngineCall`, and state.tsx asks `shouldWarnBeforeSave` before Save and Save As.
import type { SaveMode } from "../../engine/types.ts";
import { isRewritingAction } from "../../shared/signature-policy.ts";

/** Asks the person whether to go ahead anyway; resolves true for Continue, false for Cancel. */
export type RewriteConfirm = (method: string) => Promise<boolean>;

/** Thrown by the engine proxy when the person cancels a rewriting action: nothing was changed. */
export class RewriteCancelledError extends Error {
  constructor(method: string) {
    super(`Cancelled ${method}: it would invalidate the digital signatures.`);
    this.name = "RewriteCancelledError";
  }
}

export function isRewriteCancelled(e: unknown): e is RewriteCancelledError {
  return e instanceof RewriteCancelledError;
}

/**
 * Whether an engine call may go ahead. Only a rewriting action on a signed document asks `confirm`;
 * `signed` may be a function, so the document is looked up only for those actions. A failed lookup
 * counts as signed, and a missing or failing `confirm` counts as Cancel: when in doubt, the
 * signatures are kept.
 */
export async function guardEngineCall(
  method: string,
  signed: boolean | (() => Promise<boolean>),
  confirm: RewriteConfirm | null,
): Promise<boolean> {
  if (!isRewritingAction(method)) return true;
  let isSigned = true;
  try {
    isSigned = typeof signed === "function" ? await signed() : signed;
  } catch {
    isSigned = true;
  }
  if (!isSigned) return true;
  if (!confirm) return false;
  try {
    return (await confirm(method)) === true;
  } catch {
    return false;
  }
}

/** Warn before saving? Only when a signed document is about to be rewritten, which breaks its signatures. */
export function shouldWarnBeforeSave(signed: boolean, mode: SaveMode): boolean {
  return signed && mode === "rewrite";
}
