import { useState, type ReactNode } from "react";
import {
  ProgressContext,
  type ProgressContextValue,
} from "@/hooks/use-progress";
import type { RecitationDraft, SavedName } from "@/lib/learning/types";
import { mockProgress } from "../test-utils";

/** Progress that remembers My list and the draft, as the real provider does. */
export function StatefulProgress({
  initial,
  children,
}: {
  initial: ProgressContextValue;
  children: ReactNode;
}) {
  const [saved, setSaved] = useState(initial.saved);
  const [draft, setDraft] = useState(initial.recitationDraft);
  const value = mockProgress({
    ...initial,
    saved,
    recitationDraft: draft,
    setSaved: async (ids, keep) => {
      await initial.setSaved(ids, keep);
      setSaved((previous) => {
        const next = new Map(previous);
        for (const id of ids) {
          if (keep) next.set(id, savedName(id));
          else next.delete(id);
        }
        return next;
      });
    },
    saveRecitationDraft: async (next: RecitationDraft | null) => {
      await initial.saveRecitationDraft(next);
      setDraft(next);
    },
    recordRecitation: async (result) => {
      await initial.recordRecitation(result);
      setDraft(null);
    },
  });
  return <ProgressContext value={value}>{children}</ProgressContext>;
}

export const savedName = (nameId: string): SavedName => ({
  nameId,
  saved: true,
  updatedAt: "2026-12-31T10:00:00.000Z",
});

export const savedMap = (...ids: string[]) =>
  new Map(ids.map((id) => [id, savedName(id)]));
