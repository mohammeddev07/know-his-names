"use client";

import { ArrowUpRight, Bookmark, BookmarkX, BookOpen } from "lucide-react";
import { Menu } from "@/components/ui/menu";
import type { DivineName } from "@/lib/content/names";

interface NameMenuProps {
  name: DivineName;
  introduced: boolean;
  saved: boolean;
  onSavedChange: (name: DivineName, saved: boolean) => void;
  /** Adds a link to the Name's page; leave out on that page itself. */
  withOpen?: boolean;
}

/** "More" for one Name. Everything a swipe does is also here. */
export function NameMenu({
  name,
  introduced,
  saved,
  onSavedChange,
  withOpen = false,
}: NameMenuProps) {
  return (
    <Menu
      label={`More for ${name.transliteration}`}
      align="end"
      items={[
        {
          id: "save",
          label: saved ? "Remove from My list" : "Save to My list",
          icon: saved ? <BookmarkX /> : <Bookmark />,
          onSelect: () => onSavedChange(name, !saved),
        },
        {
          id: "practise",
          label: introduced ? "Practise this Name" : "Learn this Name",
          icon: <BookOpen />,
          href: practiseHref(name.id, introduced),
        },
        ...(withOpen
          ? [
              {
                id: "open",
                label: "Open",
                icon: <ArrowUpRight />,
                href: `/names/${name.id}`,
              },
            ]
          : []),
      ]}
    />
  );
}

/** A Name must be met in Learn before it can be reviewed. */
export function practiseHref(nameId: string, introduced: boolean) {
  return `/${introduced ? "review" : "learn"}?name=${nameId}`;
}
