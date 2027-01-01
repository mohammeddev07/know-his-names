import { describe, expect, it } from "vitest";
import {
  createSyncCode,
  encodeSyncCode,
  parseSyncCode,
  SyncCodeError,
} from "@/lib/sync/code";
import { deriveKeys, seal, unseal } from "@/lib/sync/crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function reasonFor(input: string) {
  try {
    parseSyncCode(input);
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(SyncCodeError);
    return (error as SyncCodeError).reason;
  }
}

describe("sync code", () => {
  it("round-trips any secret, including the extremes", () => {
    for (const secret of [
      new Uint8Array(16),
      new Uint8Array(16).fill(255),
      Uint8Array.from({ length: 16 }, (_, i) => i * 7),
    ]) {
      expect([...parseSyncCode(encodeSyncCode(secret)).secret]).toEqual([
        ...secret,
      ]);
    }
  });

  it("is grouped for reading and different every time", () => {
    const code = createSyncCode();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(createSyncCode()).not.toBe(code);
  });

  it("accepts other spacing, case and look-alike characters", () => {
    const code = encodeSyncCode(new Uint8Array(16).fill(1));
    expect(code).toContain("0");
    expect(code).toContain("1");
    const typed = code
      .toLowerCase()
      .replaceAll("0", "o")
      .replace("1", "l")
      .replaceAll("1", "I")
      .replaceAll("-", " \u2013 ");
    expect(parseSyncCode(` ${typed}\n`).code).toBe(code);
  });

  it("catches every wrong character and every swapped pair", () => {
    const code = encodeSyncCode(
      Uint8Array.from({ length: 16 }, (_, i) => (i * 91 + 13) % 256),
    ).replaceAll("-", "");
    for (let i = 0; i < code.length; i++) {
      for (const other of ALPHABET) {
        if (other === code[i]) continue;
        const typo = code.slice(0, i) + other + code.slice(i + 1);
        expect(reasonFor(typo)).toBe("checksum");
      }
      if (i > 0 && code[i] !== code[i - 1]) {
        const swapped =
          code.slice(0, i - 1) + code[i] + code[i - 1] + code.slice(i + 1);
        expect(reasonFor(swapped)).toBe("checksum");
      }
    }
  });

  it("says what is wrong, without repeating the code", () => {
    const code = createSyncCode();
    expect(reasonFor("  ")).toBe("empty");
    expect(reasonFor(code.slice(0, -1))).toBe("length");
    expect(reasonFor(`${code}0`)).toBe("length");
    expect(reasonFor(`${code.slice(0, -1)}U`)).toBe("character");
    try {
      parseSyncCode(code.slice(0, -1));
    } catch (error) {
      expect(String(error)).not.toContain(code.slice(0, 4));
    }
  });
});

describe("keys and encryption", () => {
  const code = encodeSyncCode(new Uint8Array(16).fill(9));
  const message = new TextEncoder().encode("progress");

  it("derives the same separate values from the same code", async () => {
    const keys = await deriveKeys(code);
    const again = await deriveKeys(code.toLowerCase());
    expect(keys.vaultId).toMatch(/^[0-9a-f]{64}$/);
    expect(keys.token).toMatch(/^[0-9a-f]{64}$/);
    expect(keys.token).not.toBe(keys.vaultId);
    expect([again.vaultId, again.token]).toEqual([keys.vaultId, keys.token]);
    expect(keys.encryptionKey.extractable).toBe(false);
    // Devices must agree forever, so the derivation can't change by accident.
    expect(keys.vaultId).toMatchSnapshot();
    expect(keys.token).toMatchSnapshot();
  });

  it("gives another code other keys", async () => {
    const keys = await deriveKeys(code);
    const other = await deriveKeys(createSyncCode());
    expect(other.vaultId).not.toBe(keys.vaultId);
    expect(other.token).not.toBe(keys.token);
    await expect(
      unseal(other, await seal(keys, message)),
    ).rejects.toMatchObject({ reason: "unreadable" });
  });

  it("opens what it sealed, with a fresh nonce every time", async () => {
    const keys = await deriveKeys(code);
    const first = await seal(keys, message);
    const second = await seal(keys, message);
    expect(new TextDecoder().decode(await unseal(keys, first))).toBe(
      "progress",
    );
    expect([...first.slice(1, 13)]).not.toEqual([...second.slice(1, 13)]);
  });

  it("rejects a change to any byte", async () => {
    const keys = await deriveKeys(code);
    const sealed = await seal(keys, message);
    for (let i = 0; i < sealed.length; i++) {
      const changed = sealed.slice();
      changed[i] ^= 1;
      await expect(unseal(keys, changed)).rejects.toThrow();
    }
    await expect(unseal(keys, sealed.slice(0, 20))).rejects.toThrow();
  });

  it("rejects data moved from another vault, even with the right key", async () => {
    const keys = await deriveKeys(code);
    const moved = { ...keys, vaultId: "0".repeat(64) };
    await expect(unseal(moved, await seal(keys, message))).rejects.toThrow();
  });

  it("says when the data is from a newer version", async () => {
    const keys = await deriveKeys(code);
    const sealed = await seal(keys, message);
    sealed[0] = 2;
    await expect(unseal(keys, sealed)).rejects.toMatchObject({
      reason: "newer-version",
    });
  });
});
