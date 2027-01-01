"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

export interface MenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
  href?: string;
  tone?: "danger";
}

interface MenuProps {
  /** Accessible name of the button, e.g. "More for Ar-Rahman". */
  label: string;
  /** Button content. Defaults to a "more" icon. */
  trigger?: ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
}

const EDGE = 8;
const GAP = 6;
const TYPEAHEAD_MS = 500;

/** Places the menu by its button, flipping when it would leave the screen. */
function place(menu: HTMLElement, button: HTMLElement, align: "start" | "end") {
  const anchor = button.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = menu;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight;

  const fitsStart = anchor.left + width <= viewportWidth - EDGE;
  const fitsEnd = anchor.right - width >= EDGE;
  const start =
    align === "start" ? fitsStart || !fitsEnd : !fitsEnd && fitsStart;
  const left = start ? anchor.left : anchor.right - width;

  const below = viewportHeight - anchor.bottom - GAP - EDGE;
  const above = anchor.top - GAP - EDGE;
  const up = height > below && above > below;

  menu.style.left = `${Math.max(EDGE, Math.min(left, viewportWidth - width - EDGE))}px`;
  menu.style.top = up ? "auto" : `${anchor.bottom + GAP}px`;
  menu.style.bottom = up ? `${viewportHeight - anchor.top + GAP}px` : "auto";
  menu.style.maxHeight = `${Math.max(120, up ? above : below)}px`;
  menu.style.transformOrigin = `${up ? "bottom" : "top"} ${start ? "left" : "right"}`;
}

/** A menu button that grows its menu from where it was pressed. */
export function Menu({ label, trigger, items, align = "end" }: MenuProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  /** Where focus starts while open; null when closed. */
  const [open, setOpen] = useState<"first" | "last" | "menu" | null>(null);
  const [host, setHost] = useState<Element | null>(null);

  function openMenu(start: "first" | "last" | "menu") {
    // A modal dialog makes everything outside it inert.
    setHost(button.current?.closest("dialog") ?? document.body);
    setOpen(start);
  }

  const getItems = () =>
    Array.from(
      menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
  const focus = (element?: HTMLElement | null) =>
    element?.focus({ preventScroll: true });

  useLayoutEffect(() => {
    if (!open || !menu.current || !button.current) return;
    place(menu.current, button.current, align);
    const entries = getItems();
    focus(
      open === "first"
        ? entries[0]
        : open === "last"
          ? entries.at(-1)
          : menu.current,
    );
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const isInside = (target: EventTarget | null) =>
      target instanceof Node &&
      (menu.current?.contains(target) || button.current?.contains(target));
    const closeOutside = (event: Event) => {
      if (!isInside(event.target)) setOpen(null);
    };
    const close = () => setOpen(null);
    document.addEventListener("pointerdown", closeOutside, true);
    // The menu is fixed in place, so it closes rather than drift away.
    window.addEventListener("scroll", closeOutside, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("scroll", closeOutside, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function closeAndReturnFocus() {
    setOpen(null);
    focus(button.current);
  }

  function onMenuKeyDown(event: KeyboardEvent) {
    // Page shortcuts listen on window and must not fire from in here.
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const entries = getItems();
    const index = entries.indexOf(document.activeElement as HTMLElement);
    const { key } = event;

    if (key === "Tab") {
      // From the button, the browser's own Tab then moves on as expected.
      closeAndReturnFocus();
      return;
    }
    if (key === "Escape") closeAndReturnFocus();
    else if (key === "ArrowDown") focus(entries[(index + 1) % entries.length]);
    else if (key === "ArrowUp") focus(entries.at(index <= 0 ? -1 : index - 1));
    else if (key === "Home") focus(entries[0]);
    else if (key === "End") focus(entries.at(-1));
    else if (key === " ") entries[index]?.click();
    else if (key.length === 1) {
      const last = typed.current;
      const fresh = event.timeStamp - last.at > TYPEAHEAD_MS;
      const text = (fresh ? "" : last.text) + key.toLowerCase();
      typed.current = { text, at: event.timeStamp };
      // Repeating one letter steps through the items that start with it.
      const repeated = new Set(text).size === 1;
      const query = repeated ? text[0] : text;
      const from = index + (repeated ? 1 : 0);
      const match = entries
        .map((_, step) => entries[(Math.max(0, from) + step) % entries.length])
        .find((entry) =>
          entry.textContent?.trim().toLowerCase().startsWith(query),
        );
      focus(match);
    } else return;
    event.preventDefault();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(open)}
        aria-controls={open ? id : undefined}
        onClick={(event) => {
          if (open) setOpen(null);
          else openMenu(event.detail === 0 ? "first" : "menu");
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          openMenu(event.key === "ArrowDown" ? "first" : "last");
        }}
        className={cn(
          "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-medium text-ink-2 transition-[background-color,color,transform] duration-base ease-calm hover:bg-surface-2 hover:text-ink active:scale-95 aria-expanded:bg-surface-2 aria-expanded:text-ink",
          Boolean(trigger) && "px-4",
        )}
      >
        {trigger ?? <Ellipsis aria-hidden="true" className="size-5" />}
      </button>
      {open &&
        host &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={onMenuKeyDown}
            // React events bubble to the row that holds the button.
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            className="fixed top-0 left-0 z-50 max-w-[calc(100vw-1rem)] min-w-48 animate-menu overflow-y-auto overscroll-contain rounded-2xl border border-line-strong bg-surface p-1.5 text-ink shadow-lift outline-none"
          >
            {items.map((item) => {
              const shared = {
                role: "menuitem",
                tabIndex: -1,
                onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
                  if (event.pointerType === "mouse") focus(event.currentTarget);
                },
                className: cn(
                  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[0.9375rem] outline-none transition-colors duration-fast focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus) [&_svg]:size-4.5 [&_svg]:shrink-0",
                  item.tone === "danger"
                    ? "text-danger focus:bg-danger-soft active:bg-danger-soft"
                    : "focus:bg-surface-2 active:bg-surface-3",
                ),
                onClick: () => {
                  closeAndReturnFocus();
                  item.onSelect?.();
                },
              };
              const content = (
                <>
                  {item.icon && <span aria-hidden="true">{item.icon}</span>}
                  {item.label}
                </>
              );
              return item.href ? (
                <Link key={item.id} href={item.href} {...shared}>
                  {content}
                </Link>
              ) : (
                <button key={item.id} type="button" {...shared}>
                  {content}
                </button>
              );
            })}
          </div>,
          host,
        )}
    </>
  );
}
