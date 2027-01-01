import { parseSyncCode } from "./code";

/**
 * Turns a sync code into keys, and seals progress so that only devices with
 * the code can read it. The server only ever sees `vaultId` and `token`.
 */

export interface SyncKeys {
  vaultId: string;
  token: string;
  encryptionKey: CryptoKey;
}

/** Sealed bytes: version, nonce, then AES-GCM ciphertext with its tag. */
const FORMAT_VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = 1 + NONCE_BYTES;
export const SEAL_OVERHEAD_BYTES = HEADER_BYTES + TAG_BYTES;

const SALT = "know-his-names/sync";

export type SealErrorReason = "unreadable" | "newer-version";

/** Synced data this device can't open: damaged, or too new for it. */
export class SealError extends Error {
  constructor(readonly reason: SealErrorReason) {
    super(
      reason === "newer-version"
        ? "The synced data needs a newer version of the app or browser."
        : "The synced data couldn't be read.",
    );
    this.name = "SealError";
  }
}

/** Browsers offer encryption only on secure (https or localhost) pages. */
export function isCryptoAvailable(): boolean {
  return typeof crypto !== "undefined" && crypto.subtle !== undefined;
}

const utf8 = (text: string) => new TextEncoder().encode(text);

const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

export async function deriveKeys(code: string): Promise<SyncKeys> {
  const { secret } = parseSyncCode(code);
  const root = await crypto.subtle.importKey("raw", secret, "HKDF", false, [
    "deriveBits",
    "deriveKey",
  ]);
  const params = (label: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: utf8(SALT),
    info: utf8(`v1/${label}`),
  });
  const [vaultId, token, encryptionKey] = await Promise.all([
    crypto.subtle.deriveBits(params("vault-id"), root, 256),
    crypto.subtle.deriveBits(params("access-token"), root, 256),
    crypto.subtle.deriveKey(
      params("encryption-key"),
      root,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ),
  ]);
  return { vaultId: toHex(vaultId), token: toHex(token), encryptionKey };
}

/** Ties the ciphertext to its format and vault, so neither can be swapped. */
function cipherParams(keys: SyncKeys, nonce: Uint8Array<ArrayBuffer>) {
  return {
    name: "AES-GCM",
    iv: nonce,
    additionalData: utf8(`${FORMAT_VERSION}:${keys.vaultId}`),
    tagLength: TAG_BYTES * 8,
  };
}

export async function seal(
  keys: SyncKeys,
  plaintext: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    cipherParams(keys, nonce),
    keys.encryptionKey,
    plaintext,
  );
  const sealed = new Uint8Array(HEADER_BYTES + ciphertext.byteLength);
  sealed[0] = FORMAT_VERSION;
  sealed.set(nonce, 1);
  sealed.set(new Uint8Array(ciphertext), HEADER_BYTES);
  return sealed;
}

export async function unseal(
  keys: SyncKeys,
  sealed: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  if (sealed.byteLength < SEAL_OVERHEAD_BYTES) {
    throw new SealError("unreadable");
  }
  if (sealed[0] !== FORMAT_VERSION) {
    throw new SealError(
      sealed[0] > FORMAT_VERSION ? "newer-version" : "unreadable",
    );
  }
  try {
    const plaintext = await crypto.subtle.decrypt(
      cipherParams(keys, sealed.slice(1, HEADER_BYTES)),
      keys.encryptionKey,
      sealed.slice(HEADER_BYTES),
    );
    return new Uint8Array(plaintext);
  } catch {
    throw new SealError("unreadable");
  }
}
