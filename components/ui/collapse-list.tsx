"use client";

import { animate, AnimatePresence, usePresence } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "@/lib/cn";
import { prefersReducedMotion, TRANSITIONS } from "@/lib/motion";

interface CollapseListProps<T> {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  className?: string;
  itemClassName?: string;
}

/**
 * A list whose removed rows fold away while the gap closes, and unfold in
 * place when they return. If focus was inside a removed row it moves to the
 * next one.
 */
export function CollapseList<T>({
  items,
  getKey,
  renderItem,
  className,
  itemClassName,
}: CollapseListProps<T>) {
  const list = useRef<HTMLUListElement>(null);
  /** False during the first render, when rows simply appear. */
  const settled = useRef(false);
  useEffect(() => {
    settled.current = true;
  }, []);

  return (
    <ul ref={list} tabIndex={-1} className={cn("outline-none", className)}>
      <AnimatePresence>
        {items.map((item) => (
          <Row key={getKey(item)} settled={settled} className={itemClassName}>
            {renderItem(item)}
          </Row>
        ))}
      </AnimatePresence>
    </ul>
  );
}

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), [tabindex="0"]';

/** Moves focus out of a row that is leaving, if it was there. */
function releaseFocus(row: HTMLElement) {
  if (!row.contains(document.activeElement)) return;
  const walk = (step: "nextElementSibling" | "previousElementSibling") => {
    let sibling = row[step];
    while (sibling) {
      const target = sibling.hasAttribute("inert")
        ? null
        : sibling.querySelector<HTMLElement>(FOCUSABLE);
      if (target) return target;
      sibling = sibling[step];
    }
    return null;
  };
  (
    walk("nextElementSibling") ??
    walk("previousElementSibling") ??
    row.parentElement
  )?.focus({ preventScroll: true });
}

function Row({
  settled,
  className,
  children,
}: {
  settled: RefObject<boolean>;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const folded = useRef<boolean | null>(null);
  const [isPresent, safeToRemove] = usePresence();

  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const entering = folded.current === null && settled.current;
    const returning = folded.current === true;
    folded.current = !isPresent;

    if (!isPresent) {
      releaseFocus(row);
      row.inert = true;
    } else {
      row.inert = false;
      if (!entering && !returning) return;
    }
    if (prefersReducedMotion()) return;

    // A row caught mid-fold carries on from the height it has now.
    const current = entering ? 0 : row.offsetHeight;
    row.style.cssText = "";
    const styles = getComputedStyle(row);
    const gap = parseFloat(getComputedStyle(row.parentElement!).rowGap) || 0;
    const open = {
      height: row.offsetHeight,
      marginBottom: parseFloat(styles.marginBottom) || 0,
      opacity: 1,
    };
    // The negative margin also closes the list's own gap, which would
    // otherwise jump when the row is finally removed.
    const shut = { height: 0, marginBottom: -gap, opacity: 0 };
    const progress = open.height ? Math.min(1, current / open.height) : 1;
    const from = {
      height: current,
      marginBottom:
        shut.marginBottom + (open.marginBottom - shut.marginBottom) * progress,
      opacity: progress,
    };
    const to = isPresent ? open : shut;
    row.style.overflow = "hidden";
    const controls = animate(
      row,
      {
        height: [from.height, to.height],
        marginBottom: [from.marginBottom, to.marginBottom],
        opacity: [from.opacity, to.opacity],
      },
      TRANSITIONS.base,
    );
    let interrupted = false;
    controls.then(() => {
      if (interrupted) return;
      if (isPresent) row.style.cssText = "";
      else safeToRemove();
    });
    return () => {
      interrupted = true;
      controls.stop();
    };
    // safeToRemove is a new function each render; only presence matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPresent]);

  // Separate, because AnimatePresence only starts listening for removal in its
  // own layout effect, which runs after the one above.
  useEffect(() => {
    if (!isPresent && prefersReducedMotion()) safeToRemove();
  }, [isPresent, safeToRemove]);

  return (
    <li ref={ref} className={className}>
      {children}
    </li>
  );
}
