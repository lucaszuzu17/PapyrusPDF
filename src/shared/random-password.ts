// Random passwords from the cryptographically secure generator (R4, FR6.4).
// Pure: no imports, and `crypto` is global in Node and in the browser.

/** Letters and digits that are hard to confuse: no I, O, l, 0 or 1. */
export const PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export const DEFAULT_PASSWORD_LENGTH = 24;
/** Shorter passwords would be guessable; longer ones do not fit a PDF (127 bytes at most). */
export const MIN_PASSWORD_LENGTH = 16;
export const MAX_PASSWORD_LENGTH = 127;

/** Bytes from here up would make the first letters of the alphabet likelier, so they are drawn again. */
const UNBIASED_LIMIT = 256 - (256 % PASSWORD_ALPHABET.length);

/** A random password of `length` characters, every character of the alphabet equally likely. */
export function randomPassword(length: number = DEFAULT_PASSWORD_LENGTH): string {
  if (!Number.isInteger(length) || length < MIN_PASSWORD_LENGTH || length > MAX_PASSWORD_LENGTH) {
    throw new RangeError(`Password length must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH}.`);
  }
  let password = "";
  const bytes = new Uint8Array(length);
  while (password.length < length) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte < UNBIASED_LIMIT && password.length < length) {
        password += PASSWORD_ALPHABET[byte % PASSWORD_ALPHABET.length];
      }
    }
  }
  return password;
}
