import type { ReviewEvent } from "@/lib/learning/types";
import { cardIdFor } from "@/lib/learning/types";
import {
  BackupError,
  createBackup,
  MAX_BACKUP_BYTES,
  parseBackup,
} from "@/lib/storage/backup";
import { canonical } from "@/lib/storage/merge";
import type { ProgressSnapshot } from "@/lib/storage/progress-repository";
import { seal, SealError, unseal, type SyncKeys } from "./crypto";

/**
 * What is uploaded: a backup file, compressed and then encrypted. When the
 * history is too long to fit, the oldest reviews are left out of the upload.
 * They stay on the device, and every card is always included.
 */

export const MAX_SEALED_BYTES = 1_500_000;

/** The first byte of the plaintext; the rest is the backup. */
const COMPRESSED = 1;
const TRIMMED = 2;

export interface SyncPayload {
  snapshot: ProgressSnapshot;
  /**
   * Whether older reviews were left out to fit, now or in an earlier upload:
   * a device that joined since doesn't have them, so it can't put them back.
   */
  trimmed: boolean;
}

/** Even without any reviews, the progress doesn't fit in a vault. */
export class PayloadTooLargeError extends Error {
  constructor() {
    super("There is too much progress to sync.");
    this.name = "PayloadTooLargeError";
  }
}

interface Limits {
  sealedBytes: number;
  textBytes: number;
}

const byReview = (a: ReviewEvent, b: ReviewEvent) =>
  a.reviewedAt < b.reviewedAt
    ? -1
    : a.reviewedAt > b.reviewedAt
      ? 1
      : a.id < b.id
        ? -1
        : 1;

/**
 * The part of a snapshot that syncs, reviews oldest first. Records another
 * device would reject (such as a review whose card couldn't be read) are left
 * out, because one of them would make the whole upload unreadable. The theme
 * belongs to the device, so it is fixed.
 */
function shareable(snapshot: ProgressSnapshot): ProgressSnapshot {
  const cards = snapshot.cards.filter(
    (card) => card.id === cardIdFor(card.nameId, card.cardType),
  );
  const cardIds = new Set(cards.map((card) => card.id));
  return {
    ...snapshot,
    cards,
    reviews: snapshot.reviews
      .filter((review) => cardIds.has(review.cardId))
      .sort(byReview),
    preferences: { ...snapshot.preferences, theme: "system" },
  };
}

/** Everything but the reviews, in an order that doesn't depend on storage. */
function withoutReviews(snapshot: ProgressSnapshot): string {
  const sorted = <T>(items: readonly T[], keyOf: (item: T) => string) =>
    [...items].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1));
  return canonical({
    cards: sorted(snapshot.cards, (card) => card.id),
    recitations: sorted(snapshot.recitations, (result) => result.id),
    saved: sorted(snapshot.saved, (entry) => entry.nameId),
    preferences: snapshot.preferences,
    preferencesUpdatedAt: snapshot.preferencesUpdatedAt,
  });
}

/**
 * Whether this device (after merging `remote`) has something the vault lacks.
 * Reviews older than a trimmed vault's oldest were left out on purpose;
 * counting them would make a device with a long history upload forever.
 */
export function hasUnsyncedChanges(
  local: ProgressSnapshot,
  remote: SyncPayload,
): boolean {
  const mine = shareable(local);
  const theirs = shareable(remote.snapshot);
  if (withoutReviews(mine) !== withoutReviews(theirs)) return true;
  const known = new Map(theirs.reviews.map((r) => [r.id, canonical(r)]));
  const oldest = theirs.reviews.at(0);
  const leftOut = (review: ReviewEvent) =>
    remote.trimmed && (!oldest || byReview(review, oldest) < 0);
  return mine.reviews.some(
    (review) => known.get(review.id) !== canonical(review) && !leftOut(review),
  );
}

export async function sealProgress(
  keys: SyncKeys,
  snapshot: ProgressSnapshot,
  now: Date,
  /** Whether the vault being replaced was trimmed. */
  alreadyTrimmed = false,
  limits: Limits = {
    sealedBytes: MAX_SEALED_BYTES,
    textBytes: MAX_BACKUP_BYTES,
  },
): Promise<Uint8Array<ArrayBuffer>> {
  const all = shareable(snapshot);
  let keep = all.reviews.length;
  for (;;) {
    const reviews = all.reviews.slice(all.reviews.length - keep);
    const text = new TextEncoder().encode(
      JSON.stringify(createBackup({ ...all, reviews }, now)),
    );
    let fit = limits.textBytes / text.byteLength;
    if (fit >= 1) {
      const sealed = await seal(
        keys,
        await pack(text, alreadyTrimmed || keep < all.reviews.length),
      );
      if (sealed.byteLength <= limits.sealedBytes) return sealed;
      fit = limits.sealedBytes / sealed.byteLength;
    }
    if (keep === 0) throw new PayloadTooLargeError();
    keep = Math.floor(keep * Math.min(fit, 1) * 0.95);
  }
}

/** Throws SealError, whatever is wrong with the synced data. */
export async function unsealProgress(
  keys: SyncKeys,
  sealed: Uint8Array<ArrayBuffer>,
): Promise<SyncPayload> {
  const packed = await unseal(keys, sealed);
  const flags = packed[0];
  if (flags === undefined) throw new SealError("unreadable");
  if (flags & ~(COMPRESSED | TRIMMED)) throw new SealError("newer-version");
  if (flags & COMPRESSED && typeof DecompressionStream === "undefined") {
    throw new SealError("newer-version");
  }
  try {
    const body = packed.slice(1);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      flags & COMPRESSED ? await decompress(body, MAX_BACKUP_BYTES) : body,
    );
    return {
      snapshot: parseBackup(text).snapshot,
      trimmed: (flags & TRIMMED) !== 0,
    };
  } catch (error) {
    throw new SealError(
      error instanceof BackupError && error.code === "unsupported-version"
        ? "newer-version"
        : "unreadable",
    );
  }
}

async function pack(
  text: Uint8Array<ArrayBuffer>,
  trimmed: boolean,
): Promise<Uint8Array<ArrayBuffer>> {
  const compress = typeof CompressionStream !== "undefined";
  const body = compress
    ? await pipe(text, new CompressionStream("gzip"))
    : text;
  const packed = new Uint8Array(1 + body.byteLength);
  packed[0] = (compress ? COMPRESSED : 0) | (trimmed ? TRIMMED : 0);
  packed.set(body, 1);
  return packed;
}

function decompress(bytes: Uint8Array<ArrayBuffer>, maxBytes: number) {
  return pipe(bytes, new DecompressionStream("gzip"), maxBytes);
}

/** Runs bytes through a transform, stopping as soon as the output is too big. */
async function pipe(
  input: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream,
  maxBytes = Infinity,
): Promise<Uint8Array<ArrayBuffer>> {
  const writer = transform.writable.getWriter();
  // A failure here also fails the read below, which reports it.
  writer.write(input).catch(() => {});
  writer.close().catch(() => {});

  const reader = transform.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      reader.cancel().catch(() => {});
      throw new Error("Too large");
    }
    chunks.push(value);
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}
