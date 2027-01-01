"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

interface FanStackProps {
  items: { id: string; node: ReactNode; href?: string; label: string }[];
  label: string;
}

/** A covered tile looks blank until it fans out, so no Name is ever cut off. */
function Face({
  covered,
  children,
}: {
  covered: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        covered &&
          "*:*:opacity-0 *:*:transition-opacity *:*:duration-base group-focus-within:*:*:opacity-100 group-hover:*:*:opacity-100 group-focus:*:*:opacity-100 group-data-open:*:*:opacity-100",
      )}
    >
      {children}
    </div>
  );
}

/**
 * Stacked tiles that spread on hover, focus or tap. Space for the spread is
 * reserved, so nothing around them moves. On touch the first tap spreads and
 * the next one opens a tile.
 */
export function FanStack({ items, label }: FanStackProps) {
  const ref = useRef<HTMLUListElement>(null);
  const touching = useRef(false);
  const [open, setOpen] = useState(false);
  const hasLinks = items.some((item) => item.href);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <ul
      ref={ref}
      aria-label={label}
      data-open={open || undefined}
      // Without links nothing inside takes focus, so the stack does.
      tabIndex={hasLinks ? undefined : 0}
      onPointerDownCapture={(event) => {
        touching.current = event.pointerType !== "mouse";
      }}
      onClickCapture={(event) => {
        if (!touching.current || event.detail === 0 || open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(true);
      }}
      className="group flex w-fit max-w-full gap-2 rounded-2xl"
    >
      {items.map(({ id, node, href, label: itemLabel }, index) => (
        <li
          key={id}
          className={cn(
            "relative min-w-0 transition-transform duration-slow ease-calm",
            "group-focus-within:transform-none! group-hover:transform-none! group-focus:transform-none! group-data-open:transform-none!",
          )}
          style={{
            zIndex: items.length - index,
            transform: `translateX(calc(${index} * (-68% - 0.5rem))) rotate(${index * 2}deg)`,
          }}
        >
          {href ? (
            <Link
              href={href}
              aria-label={itemLabel}
              className="block rounded-2xl transition-transform duration-base ease-calm hover:-translate-y-0.5 active:scale-[0.98]"
            >
              <Face covered={index > 0}>{node}</Face>
            </Link>
          ) : (
            <>
              <span className="sr-only">{itemLabel}</span>
              <div aria-hidden="true">
                <Face covered={index > 0}>{node}</Face>
              </div>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
