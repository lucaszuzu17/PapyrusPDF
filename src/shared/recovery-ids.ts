// Crash-recovery draft ids. Tab numbers restart at 1 in every session, so the 1.0.2 id made only from the
// tab (`tab_<n>`) let a new session overwrite a draft the user had not restored yet (R1). Each session now
// gets its own key, made from its start time plus a random part, and every draft id carries that key.

/** Ids written by version 1.0.2. Such drafts are still listed (as legacy) so they can be restored. */
const LEGACY_DRAFT_ID = /^tab_\d+$/;

/** A key that is different for every session, even two sessions started in the same millisecond. */
export function newSessionKey(now: number = Date.now()): string {
  const random = new Uint32Array(2);
  crypto.getRandomValues(random);
  const hex = Array.from(random, (n) => n.toString(16).padStart(8, "0")).join("");
  return `${now.toString(36)}-${hex}`;
}

/** The draft id for one tab of one session. Only `[A-Za-z0-9_-]`, so it is also a safe file name. */
export function draftIdFor(sessionKey: string, tabId: number): string {
  return `d_${sessionKey}_${tabId}`;
}

/** True for a draft saved by version 1.0.2 (`tab_<n>`). */
export function isLegacyDraftId(id: string): boolean {
  return LEGACY_DRAFT_ID.test(id);
}
