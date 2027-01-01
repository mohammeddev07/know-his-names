import * as z from "zod/mini";
import {
  ANSWER_STYLES,
  CARD_TYPES,
  NAME_ANSWER_STYLES,
  NEW_NAMES_PER_DAY_OPTIONS,
  REVIEW_MODES,
  SET_NUMBERS,
} from "@/lib/learning/types";

/**
 * Runtime shapes of persisted and imported records. Everything read from
 * IndexedDB or a backup file passes through these before the app trusts it.
 */

const id = z.string().check(z.minLength(1), z.maxLength(200));
const isoDate = z.iso.datetime();
const nonNegative = z.number().check(z.gte(0));
const count = z.int().check(z.gte(0));

export const scheduleStateSchema = z.object({
  due: isoDate,
  stability: nonNegative,
  difficulty: nonNegative,
  elapsedDays: nonNegative,
  scheduledDays: nonNegative,
  learningSteps: count,
  reps: count,
  lapses: count,
  phase: z.enum(["new", "learning", "review", "relearning"]),
  lastReview: z.nullable(isoDate),
});

export const cardStateSchema = z.object({
  id,
  nameId: id,
  cardType: z.enum(CARD_TYPES),
  introducedAt: isoDate,
  schedule: scheduleStateSchema,
});

export const reviewEventSchema = z.object({
  id,
  cardId: id,
  reviewedAt: isoDate,
  rating: z.enum(["again", "hard", "good", "easy"]),
  previousState: scheduleStateSchema,
  resultingState: scheduleStateSchema,
  answerStyle: z.optional(z.enum(ANSWER_STYLES)),
});

const scope = z.union([
  z.literal("all"),
  ...SET_NUMBERS.map((n) => z.literal(n)),
]);
const nameIds = z.array(id).check(z.maxLength(99));

export const recitationSchema = z.object({
  id,
  completedAt: isoDate,
  scope,
  total: z.int().check(z.gte(1), z.lte(99)),
  missed: nameIds,
});

export const recitationDraftSchema = z.object({
  scope,
  position: count,
  missed: nameIds,
  startedAt: isoDate,
});

export const savedNameSchema = z.object({
  nameId: id,
  saved: z.boolean(),
  updatedAt: isoDate,
});

export const syncSettingsSchema = z.object({
  code: z.string().check(z.minLength(1), z.maxLength(100)),
  enabled: z.boolean(),
  /** Vault revision last merged into this device; 0 before the first sync. */
  revision: count,
  lastSyncedAt: z.nullable(isoDate),
  /** An import replaced this device's progress, so the code is now stale. */
  offReason: z.optional(z.enum(["manual", "import", "deleted"])),
});

export const preferencesSchema = z.object({
  newNamesPerDay: z.union(NEW_NAMES_PER_DAY_OPTIONS.map((n) => z.literal(n))),
  theme: z.enum(["system", "light", "dark"]),
  showTransliteration: z.boolean(),
  // Added after v1: older stored and imported preferences lack these.
  reviewMode: z._default(z.enum(REVIEW_MODES), "mixed"),
  nameAnswerStyle: z._default(z.enum(NAME_ANSWER_STYLES), "auto"),
});
