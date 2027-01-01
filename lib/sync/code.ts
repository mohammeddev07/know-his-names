/**
 * The private sync code: 128 random bits and a 12-bit checksum, written as 28
 * Crockford base32 characters in groups of four. Anyone with the code can read
 * and change the synced progress, so never put one in a log, error or URL.
 */

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const SECRET_BYTES = 16;
const SECRET_BITS = SECRET_BYTES * 8;
const CHECK_BITS = 12;
const CODE_LENGTH = (SECRET_BITS + CHECK_BITS) / 5;

export type SyncCodeErrorReason = "empty" | "character" | "length" | "checksum";

const MESSAGES: Record<SyncCodeErrorReason, string> = {
  empty: "Enter your sync code.",
  character:
    "A sync code has only letters and numbers, and never the letter U.",
  length: `A sync code has ${CODE_LENGTH} letters and numbers. Check that you have all of it.`,
  checksum:
    "That code has a mistake in it. Check each character, then try again.",
};

/** A code that can't be right. `message` is safe to show to the learner. */
export class SyncCodeError extends Error {
  constructor(readonly reason: SyncCodeErrorReason) {
    super(MESSAGES[reason]);
    this.name = "SyncCodeError";
  }
}

/** CRC-12: catches every single wrong character and every adjacent swap. */
function checksum(secret: Uint8Array): number {
  let crc = 0;
  for (const byte of secret) {
    for (let bit = 7; bit >= 0; bit--) {
      const carry = ((crc >> 11) & 1) ^ ((byte >> bit) & 1);
      crc = (crc << 1) & 0xfff;
      if (carry) crc ^= 0x80f;
    }
  }
  return crc;
}

export function createSyncCode(): string {
  return encodeSyncCode(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)));
}

export function encodeSyncCode(secret: Uint8Array): string {
  let value = BigInt(0);
  for (const byte of secret) value = (value << BigInt(8)) | BigInt(byte);
  value = (value << BigInt(CHECK_BITS)) | BigInt(checksum(secret));
  let text = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    text = ALPHABET[Number(value & BigInt(31))] + text;
    value >>= BigInt(5);
  }
  return text.match(/.{4}/g)!.join("-");
}

/** Reads a typed or pasted code. Throws SyncCodeError if it can't be right. */
export function parseSyncCode(input: string): {
  /** The code as it should be stored and shown. */
  code: string;
  secret: Uint8Array<ArrayBuffer>;
} {
  const text = input
    .replace(/[\s\u200b-\u200f\u2060\ufeff\-\u2010-\u2015\u2212]/g, "")
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (!text) throw new SyncCodeError("empty");
  let value = BigInt(0);
  for (const character of text) {
    const digit = ALPHABET.indexOf(character);
    if (digit < 0) throw new SyncCodeError("character");
    value = (value << BigInt(5)) | BigInt(digit);
  }
  if (text.length !== CODE_LENGTH) throw new SyncCodeError("length");

  const check = Number(value & BigInt(0xfff));
  value >>= BigInt(CHECK_BITS);
  const secret = new Uint8Array(SECRET_BYTES);
  for (let i = SECRET_BYTES - 1; i >= 0; i--) {
    secret[i] = Number(value & BigInt(255));
    value >>= BigInt(8);
  }
  if (checksum(secret) !== check) throw new SyncCodeError("checksum");
  return { code: encodeSyncCode(secret), secret };
}
