"use client";

import { useProgress } from "@/hooks/use-progress";
import { getNameById } from "@/lib/content/names";
import { NameMenu } from "./name-menu";
import { useSaveName } from "./use-save-name";

/** The Name page's "More" menu. Its space is held while progress loads. */
export function NameActions({ nameId }: { nameId: string }) {
  const { status, cards, saved } = useProgress();
  const saveName = useSaveName();
  const name = getNameById(nameId);
  if (!name || status !== "ready") {
    return <span aria-hidden="true" className="size-11" />;
  }
  return (
    <NameMenu
      name={name}
      introduced={cards.has(name.id)}
      saved={saved.has(name.id)}
      onSavedChange={saveName}
    />
  );
}
