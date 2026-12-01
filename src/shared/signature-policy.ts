// Which engine actions break the digital signatures of a signed PDF (ADR-006, FR6.2).
// Saving a signed document appends its changes to the end of the file, so the bytes the signatures
// cover stay as they were. The actions below cannot be appended: they change, move or drop content the
// signatures cover, or they write a new file from scratch. This is the one list of them; the engine reads
// it to switch the next save to a full rewrite, and the renderer reads it to warn before the action runs.
// Pure data with no imports, so the engine (Node) and the renderer (browser) can both load it.

/** Names of the `PdfEngine` methods that rewrite the whole PDF file. */
export const REWRITING_ACTIONS = [
  "deletePages",
  "reorderPages",
  "rotatePages",
  "cropPages",
  "normalizePageSizes",
  "exportCompressed",
  "exportOptimized",
  "applyRedactions",
  "applyAllRedactions",
  "redactByPatterns",
  "flatten",
  "exportProtected",
  "exportUnprotected",
  "removeWatermarks",
  "sanitizeMetadata",
  "editText",
  "replaceText",
] as const;

export type RewritingAction = (typeof REWRITING_ACTIONS)[number];

/**
 * Rewriting actions that only rewrite the copy they return: the open document keeps its signatures,
 * so the next save of the open document can still append its changes.
 */
export const COPY_ONLY_ACTIONS: readonly RewritingAction[] = ["exportCompressed", "exportOptimized"];

const rewriting: ReadonlySet<string> = new Set(REWRITING_ACTIONS);
const copyOnly: ReadonlySet<string> = new Set(COPY_ONLY_ACTIONS);

/** Does this engine method rewrite the whole file (and so break the signatures of a signed document)? */
export function isRewritingAction(name: string): name is RewritingAction {
  return rewriting.has(name);
}

/** Does this engine method rewrite the open document itself, not only a copy it returns? */
export function rewritesOpenDocument(name: string): boolean {
  return rewriting.has(name) && !copyOnly.has(name);
}
