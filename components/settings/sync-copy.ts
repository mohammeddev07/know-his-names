import type { SyncProblem } from "@/lib/sync/engine";

/** What each problem means for the learner. Progress is always safe here. */
const PROBLEMS: Record<SyncProblem["kind"], string> = {
  offline:
    "The sync service can't be reached. Sync will catch up when you're back online.",
  paused: "Sync is resting for now and will try again later.",
  "creation-limit":
    "Too many new codes were made from this network today. Sync will try again tomorrow.",
  busy: "Another device is syncing. This one will try again soon.",
  unreadable:
    "The synced data couldn't be read, so nothing was changed on this device or in the synced copy.",
  "newer-version":
    "The synced data needs a newer version of the app or browser. Update, then sync again.",
  "too-large": "There is too much progress to sync.",
  unsupported:
    "Sync needs encryption, which this browser only allows on a secure (https) page.",
  storage:
    "This browser couldn't read or save your progress for sync. Sync will try again later.",
  service: "Sync isn't working right now. It will try again later.",
};

export const problemText = (problem: SyncProblem) => PROBLEMS[problem.kind];
