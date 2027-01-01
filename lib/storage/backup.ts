import * as z from "zod/mini";
import { CONTENT_VERSION, getNameById } from "@/lib/content/names";
import { localDayKey } from "@/lib/learning/dates";
import { cardIdFor } from "@/lib/learning/types";
import { APP_VERSION } from "@/lib/site";
import type { ProgressSnapshot } from "./progress-repository";
import {
  cardStateSchema,
  preferencesSchema,
  recitationSchema,
  reviewEventSchema,
  savedNameSchema,
} from "./records";

/**
 * Portable backup files. Imported files are untrusted: they are parsed as
 * JSON only, validated field by field, checked for internal consistency, and
 * never executed or rendered as HTML.
 */

export const BACKUP_FORMAT = "know-his-names-backup";
export const BACKUP_SCHEMA_VERSION = 2;
const SUPPORTED_SCHEMA_VERSIONS: readonly number[] = [1, 2];
/** Room for years of daily reviews: the app must accept its own exports. */
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

/** v2 added recitations and saved Names, which v1 files simply lack. */
const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  exportedAt: z.iso.datetime(),
  app: z.object({
    version: z.string().check(z.maxLength(50)),
    contentVersion: z.string().check(z.maxLength(50)),
  }),
  data: z.object({
    cards: z.array(cardStateSchema).check(z.maxLength(10_000)),
    reviews: z.array(reviewEventSchema).check(z.maxLength(1_000_000)),
    preferences: preferencesSchema,
    preferencesUpdatedAt: z._default(z.nullable(z.iso.datetime()), null),
    recitations: z._default(
      z.array(recitationSchema).check(z.maxLength(100_000)),
      [],
    ),
    saved: z._default(z.array(savedNameSchema).check(z.maxLength(10_000)), []),
  }),
});

export type BackupFile = z.infer<typeof backupSchema>;

export type BackupErrorCode =
  | "too-large"
  | "not-json"
  | "not-a-backup"
  | "unsupported-version"
  | "invalid-data";

/** A backup that cannot be imported. `message` is safe to show to the learner. */
export class BackupError extends Error {
  constructor(
    readonly code: BackupErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "BackupError";
  }
}

export interface BackupSummary {
  exportedAt: string;
  appVersion: string;
  namesIntroduced: number;
  reviews: number;
  /** Names in the backup that this version of the content doesn't include. */
  unknownNames: number;
}

export interface ParsedBackup {
  snapshot: ProgressSnapshot;
  summary: BackupSummary;
}

export function createBackup(
  snapshot: ProgressSnapshot,
  exportedAt: Date = new Date(),
): BackupFile {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: exportedAt.toISOString(),
    app: { version: APP_VERSION, contentVersion: CONTENT_VERSION },
    data: {
      cards: snapshot.cards,
      reviews: snapshot.reviews,
      preferences: snapshot.preferences,
      preferencesUpdatedAt: snapshot.preferencesUpdatedAt,
      recitations: snapshot.recitations,
      saved: snapshot.saved,
    },
  };
}

export function serializeBackup(backup: BackupFile): string {
  return `${JSON.stringify(backup)}\n`;
}

/**
 * The text of a backup file, always small enough to import again. If the
 * history is too long, its oldest reviews are left out: cards, and so the
 * learner's progress and schedule, are always complete.
 */
export function exportBackup(
  snapshot: ProgressSnapshot,
  exportedAt: Date = new Date(),
  maxBytes: number = MAX_BACKUP_BYTES,
): { text: string; omittedReviews: number } {
  const size = (text: string) => new TextEncoder().encode(text).byteLength;
  // Oldest first, as every snapshot is.
  const { reviews } = snapshot;
  let text = serializeBackup(createBackup(snapshot, exportedAt));
  let kept = reviews.length;
  for (let bytes = size(text); bytes > maxBytes && kept > 0;) {
    // A little under the exact share, as reviews differ in size.
    kept = Math.floor(kept * (maxBytes / bytes) * 0.99);
    const newest = reviews.slice(reviews.length - kept);
    text = serializeBackup(
      createBackup({ ...snapshot, reviews: newest }, exportedAt),
    );
    bytes = size(text);
  }
  return { text, omittedReviews: reviews.length - kept };
}

/** know-his-names-backup-YYYY-MM-DD.json, using the learner's local date. */
export function backupFileName(date: Date): string {
  return `know-his-names-backup-${localDayKey(date)}.json`;
}

const invalid = () =>
  new BackupError(
    "invalid-data",
    "This backup is damaged or incomplete, so it can't be imported. Your progress hasn't changed.",
  );

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasDuplicates(values: string[]) {
  return new Set(values).size !== values.length;
}

export function parseBackup(text: string): ParsedBackup {
  if (text.length > MAX_BACKUP_BYTES) {
    throw new BackupError(
      "too-large",
      "This file is too large to be a Know His Names backup.",
    );
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError(
      "not-json",
      "This file couldn't be read as a backup. Choose a file exported from Know His Names.",
    );
  }

  if (!isRecord(raw) || raw.format !== BACKUP_FORMAT) {
    throw new BackupError(
      "not-a-backup",
      "This file isn't a Know His Names backup. Choose a file exported from the app's Settings.",
    );
  }

  const version = raw.schemaVersion;
  if (
    typeof version !== "number" ||
    !SUPPORTED_SCHEMA_VERSIONS.includes(version)
  ) {
    throw new BackupError(
      "unsupported-version",
      typeof version === "number" && version > BACKUP_SCHEMA_VERSION
        ? "This backup was made by a newer version of the app. Update the app, then try again."
        : "This backup's format isn't supported by this version of the app.",
    );
  }

  const result = backupSchema.safeParse(raw);
  if (!result.success) throw invalid();

  const snapshot = result.data.data;
  const { cards, reviews, recitations, saved } = snapshot;
  const cardIds = new Set(cards.map((card) => card.id));
  if (
    hasDuplicates(cards.map((card) => card.id)) ||
    hasDuplicates(reviews.map((review) => review.id)) ||
    hasDuplicates(recitations.map((result) => result.id)) ||
    hasDuplicates(saved.map((entry) => entry.nameId)) ||
    cards.some((card) => card.id !== cardIdFor(card.nameId, card.cardType)) ||
    reviews.some((review) => !cardIds.has(review.cardId))
  ) {
    throw invalid();
  }

  // A Name can have two cards, so Names are counted rather than cards.
  const introduced = [...new Set(cards.map((card) => card.nameId))];
  const unknownNames = introduced.filter((id) => !getNameById(id)).length;
  return {
    snapshot,
    summary: {
      exportedAt: result.data.exportedAt,
      appVersion: result.data.app.version,
      namesIntroduced: introduced.length - unknownNames,
      reviews: reviews.length,
      unknownNames,
    },
  };
}
