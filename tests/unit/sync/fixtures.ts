import { createCard } from "@/lib/learning/cards";
import {
  DEFAULT_PREFERENCES,
  type CardState,
  type CardType,
  type ReviewEvent,
} from "@/lib/learning/types";
import { NAMES } from "@/lib/content/names";
import { createSchedule } from "@/lib/srs/fsrs-adapter";
import type { ProgressSnapshot } from "@/lib/storage/progress-repository";
import type { VaultClient, VaultResult } from "@/lib/sync/client";

export const START = Date.UTC(2026, 0, 1);

export function makeCard(
  nameId: string,
  cardType: CardType = "name",
): CardState {
  const now = new Date(START);
  return createCard(nameId, createSchedule(now), now, cardType);
}

/** A review, and the card as it is afterwards. `minute` orders reviews. */
export function makeReview(
  card: CardState,
  minute: number,
  id: string = crypto.randomUUID(),
): { card: CardState; event: ReviewEvent } {
  const reviewedAt = new Date(START + minute * 60_000).toISOString();
  const resultingState = {
    ...card.schedule,
    stability: Math.random() * 300,
    difficulty: 1 + Math.random() * 9,
    due: new Date(START + minute * 120_000 + 17).toISOString(),
    reps: card.schedule.reps + 1,
    phase: "review" as const,
    lastReview: reviewedAt,
  };
  return {
    card: { ...card, schedule: resultingState },
    event: {
      id,
      cardId: card.id,
      reviewedAt,
      rating: "good",
      previousState: card.schedule,
      resultingState,
      answerStyle: "reveal",
    },
  };
}

export const emptySnapshot = (
  part: Partial<ProgressSnapshot> = {},
): ProgressSnapshot => ({
  cards: [],
  reviews: [],
  recitations: [],
  saved: [],
  preferences: DEFAULT_PREFERENCES,
  preferencesUpdatedAt: null,
  ...part,
});

/** All 198 cards, with realistic reviews spread over them. */
export function longHistory(reviewCount: number): ProgressSnapshot {
  const cards = NAMES.flatMap(({ id }) => [
    makeCard(id, "name"),
    makeCard(id, "meaning"),
  ]);
  const reviews: ReviewEvent[] = [];
  for (let i = 0; i < reviewCount; i++) {
    const index = i % cards.length;
    const next = makeReview(cards[index], i);
    cards[index] = next.card;
    reviews.push(next.event);
  }
  return emptySnapshot({ cards, reviews });
}

interface Vault {
  token: string;
  /** Null once deleted. */
  data: Uint8Array<ArrayBuffer> | null;
  revision: number;
}

/** The Vault API in memory, following the same contract as functions/api. */
export class FakeVaults implements VaultClient {
  readonly vaults = new Map<string, Vault>();
  readonly calls: string[] = [];
  offline = false;
  /** Runs just before a request is handled, to interleave another device. */
  before: ((method: string) => unknown) | null = null;
  /** Saves the upload but loses the response. */
  loseNextResponse = false;

  private async handle<T>(
    method: string,
    work: () => VaultResult<T>,
  ): Promise<VaultResult<T>> {
    this.calls.push(method);
    const before = this.before;
    this.before = null;
    await before?.(method);
    if (this.offline) return { ok: false, error: { kind: "network" } };
    const result = work();
    if (method === "PUT" && this.loseNextResponse) {
      this.loseNextResponse = false;
      return { ok: false, error: { kind: "timeout" } };
    }
    return result;
  }

  get: VaultClient["get"] = ({ vaultId, token }) =>
    this.handle<{ data: Uint8Array<ArrayBuffer>; revision: number }>(
      "GET",
      () => {
        const vault = this.vaults.get(vaultId);
        if (!vault || vault.token !== token) {
          return { ok: false, error: { kind: "not-found" } };
        }
        if (!vault.data) return { ok: false, error: { kind: "deleted" } };
        return { ok: true, data: vault.data, revision: vault.revision };
      },
    );

  put: VaultClient["put"] = ({ vaultId, token }, data, expected) =>
    this.handle("PUT", () => {
      const vault = this.vaults.get(vaultId);
      if (!vault && expected === 0) {
        this.vaults.set(vaultId, { token, data, revision: 1 });
        return { ok: true, revision: 1 };
      }
      if (!vault || vault.token !== token) {
        return { ok: false, error: { kind: "not-found" } };
      }
      if (!vault.data) return { ok: false, error: { kind: "deleted" } };
      if (vault.revision !== expected) {
        return { ok: false, error: { kind: "conflict" } };
      }
      vault.data = data;
      vault.revision += 1;
      return { ok: true, revision: vault.revision };
    });

  remove: VaultClient["remove"] = ({ vaultId, token }) =>
    this.handle<object>("DELETE", () => {
      const vault = this.vaults.get(vaultId);
      if (!vault || vault.token !== token) {
        return { ok: false, error: { kind: "not-found" } };
      }
      vault.data = null;
      return { ok: true };
    });

  uploads() {
    return this.calls.filter((method) => method === "PUT").length;
  }
}
