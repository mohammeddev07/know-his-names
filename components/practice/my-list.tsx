"use client";

import { ArrowLeft, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { CollapseList } from "@/components/ui/collapse-list";
import { Menu } from "@/components/ui/menu";
import { Page } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { SwipeRow } from "@/components/ui/swipe-row";
import { useToast } from "@/components/ui/toast";
import { useProgress } from "@/hooks/use-progress";
import { NAMES, type DivineName } from "@/lib/content/names";
import type { SavedName } from "@/lib/learning/types";

const UNDO_MS = 8_000;

export function MyList() {
  const { status, saved, setSaved } = useProgress();
  const toast = useToast();
  // A row stays on screen while it folds away; don't remove it twice.
  const removing = useRef(new WeakSet<SavedName>());
  const names = NAMES.filter((name) => saved.has(name.id));

  const restore = (name: DivineName) => {
    setSaved([name.id], true).catch(() =>
      toast.show({
        title: `${name.transliteration} wasn't put back`,
        description: "Please try again.",
        tone: "danger",
        action: { label: "Try again", onAction: () => restore(name) },
      }),
    );
  };

  const remove = (name: DivineName) => {
    const entry = saved.get(name.id);
    if (!entry || removing.current.has(entry)) return;
    removing.current.add(entry);
    setSaved([name.id], false).then(
      () =>
        toast.show({
          title: `Removed ${name.transliteration}`,
          duration: UNDO_MS,
          action: { label: "Undo", onAction: () => restore(name) },
        }),
      () => {
        removing.current.delete(entry);
        toast.show({
          title: `${name.transliteration} wasn't removed`,
          description: "Your list is unchanged. Please try again.",
          tone: "danger",
        });
      },
    );
  };

  return (
    <Page>
      <header className="mb-6">
        <Link
          href="/practice"
          className="-ml-3 inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-2 transition-colors duration-base hover:bg-surface-2 hover:text-ink"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Practice
        </Link>
        <h1 className="mt-3 font-serif text-[2rem] leading-[1.1] tracking-[-0.01em] text-ink sm:text-[2.5rem]">
          My list
        </h1>
        <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-2">
          Names you want to return to, in the order of the full list.
        </p>
      </header>

      {status === "loading" && (
        <div aria-busy="true" className="space-y-2">
          <span className="sr-only" role="status">
            Loading your list
          </span>
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-20 rounded-2xl" />
          ))}
        </div>
      )}

      {status === "unavailable" && (
        <EmptyList title="Your list can't be saved here">
          This browser isn&apos;t allowing the app to store data, which your
          list needs. You can still explore and practise every Name.
        </EmptyList>
      )}

      {status === "ready" && (
        <div>
          <CollapseList
            items={names}
            getKey={(name) => name.id}
            itemClassName="pb-2"
            renderItem={(name) => (
              <ListRow name={name} onRemove={() => remove(name)} />
            )}
          />
          {names.length === 0 && (
            <EmptyList title="Your list is empty">
              When a Name is hard to hold on to, or you simply want it close,
              save it while you explore and it will wait for you here.
            </EmptyList>
          )}
        </div>
      )}
    </Page>
  );
}

function ListRow({
  name,
  onRemove,
}: {
  name: DivineName;
  onRemove: () => void;
}) {
  return (
    <SwipeRow
      action={{
        label: "Remove",
        icon: <Trash2 aria-hidden="true" className="size-5" />,
        tone: "danger",
        onAction: onRemove,
      }}
    >
      <div className="flex items-center rounded-2xl border border-line bg-surface pr-1">
        <Link
          href={`/names/${name.id}`}
          className="flex min-h-20 min-w-0 flex-1 items-center gap-3 rounded-2xl py-3 pl-3 sm:gap-4 sm:pl-4"
        >
          <span className="w-7 shrink-0 text-center text-sm text-ink-3 tabular-nums">
            {name.order}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-ink">
              {name.transliteration}
            </span>
            <span className="mt-0.5 block text-sm leading-snug text-ink-2">
              {name.shortMeaning}
            </span>
          </span>
          <span
            lang="ar"
            dir="rtl"
            className="max-w-[42%] shrink-0 text-arabic-sm text-ink"
          >
            {name.arabic}
          </span>
        </Link>
        <Menu
          label={`More for ${name.transliteration}`}
          align="end"
          items={[
            {
              id: "open",
              label: "Open this Name",
              href: `/names/${name.id}`,
            },
            {
              id: "remove",
              label: "Remove from My list",
              icon: <Trash2 aria-hidden="true" className="size-4" />,
              tone: "danger",
              onSelect: onRemove,
            },
          ]}
        />
      </div>
    </SwipeRow>
  );
}

function EmptyList({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-dashed border-line-strong px-6 py-10 text-center">
      <h2 className="font-serif text-xl text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-2">
        {children}
      </p>
      <ButtonLink href="/explore" className="mt-6">
        Explore the Names
      </ButtonLink>
    </div>
  );
}
