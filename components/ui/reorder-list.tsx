"use client";

import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { MotionConfig, useDragControls } from "motion/react";
import { Reorder } from "motion/react-m";
import { useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/cn";
import { INSTANT, SPRING } from "@/lib/motion";
import { IconButton } from "./button";
import { MotionRoot } from "./motion-root";

interface ReorderListProps<T> {
  items: T[];
  getKey: (item: T) => string;
  onReorder: (items: T[]) => void;
  renderItem: (item: T, index: number) => ReactNode;
  /** Names the item in button labels and announcements. */
  getLabel: (item: T) => string;
  disabled?: boolean;
}

/** A list to arrange by dragging a handle or with Move up / Move down. */
export function ReorderList<T>({
  items,
  getKey,
  onReorder,
  renderItem,
  getLabel,
  disabled,
}: ReorderListProps<T>) {
  const reduced = useReducedMotion();
  const [announcement, setAnnouncement] = useState("");
  const dragFrom = useRef(-1);
  const byKey = new Map(items.map((item) => [getKey(item), item]));
  const keys = [...byKey.keys()];

  const announce = (label: string, index: number) =>
    setAnnouncement(`${label}, moved to ${index + 1} of ${items.length}`);

  function move(index: number, step: -1 | 1) {
    const target = index + step;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onReorder(next);
    announce(getLabel(items[index]), target);
  }

  return (
    <MotionRoot>
      <MotionConfig
        reducedMotion={reduced ? "always" : "never"}
        transition={reduced ? INSTANT : SPRING}
      >
        <Reorder.Group
          axis="y"
          values={keys}
          onReorder={(next) =>
            onReorder(next.map((key) => byKey.get(key) as T))
          }
          className="flex flex-col gap-2"
        >
          {items.map((item, index) => (
            <Item
              key={getKey(item)}
              value={getKey(item)}
              label={getLabel(item)}
              isFirst={index === 0}
              isLast={index === items.length - 1}
              disabled={disabled}
              reduced={reduced}
              onMove={(step) => move(index, step)}
              onDragStart={() => {
                dragFrom.current = index;
              }}
              onDragEnd={() => {
                if (dragFrom.current !== index) announce(getLabel(item), index);
              }}
            >
              {renderItem(item, index)}
            </Item>
          ))}
        </Reorder.Group>
      </MotionConfig>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </MotionRoot>
  );
}

function Item({
  value,
  label,
  isFirst,
  isLast,
  disabled,
  reduced,
  onMove,
  onDragStart,
  onDragEnd,
  children,
}: {
  value: string;
  label: string;
  isFirst: boolean;
  isLast: boolean;
  disabled?: boolean;
  reduced: boolean;
  onMove: (step: -1 | 1) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  children: ReactNode;
}) {
  const controls = useDragControls();
  const [lifted, setLifted] = useState(false);

  return (
    <Reorder.Item
      value={value}
      // The buttons are the keyboard path, so the row isn't a tab stop.
      tabIndex={undefined}
      dragListener={false}
      dragControls={controls}
      dragTransition={
        reduced
          ? { bounceStiffness: 1e6, bounceDamping: 1e7 }
          : { bounceStiffness: 520, bounceDamping: 42 }
      }
      onDragStart={() => {
        setLifted(true);
        onDragStart();
      }}
      onDragEnd={() => {
        setLifted(false);
        onDragEnd();
      }}
      className="relative"
    >
      <div
        className={cn(
          "flex min-h-14 items-center rounded-2xl border bg-surface transition-[box-shadow,scale,border-color] duration-base ease-calm",
          lifted
            ? "scale-[1.02] border-line-strong shadow-lift"
            : "border-line shadow-card",
        )}
      >
        <span
          aria-hidden="true"
          data-testid="drag-handle"
          onPointerDown={(event) => {
            if (!disabled && event.button === 0) controls.start(event);
          }}
          className={cn(
            "flex w-11 shrink-0 touch-none items-center justify-center self-stretch rounded-l-2xl text-ink-3 select-none",
            disabled
              ? "opacity-40"
              : "cursor-grab hover:text-ink active:cursor-grabbing",
          )}
        >
          <GripVertical className="size-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1 py-2">{children}</div>
        {/* aria-disabled at the ends, so a focused button keeps its focus. */}
        <IconButton
          aria-label={`Move ${label} up`}
          aria-disabled={isFirst || undefined}
          disabled={disabled}
          onClick={() => onMove(-1)}
          className="shrink-0"
        >
          <ArrowUp aria-hidden="true" className="size-4.5" />
        </IconButton>
        <IconButton
          aria-label={`Move ${label} down`}
          aria-disabled={isLast || undefined}
          disabled={disabled}
          onClick={() => onMove(1)}
          className="shrink-0"
        >
          <ArrowDown aria-hidden="true" className="size-4.5" />
        </IconButton>
      </div>
    </Reorder.Item>
  );
}
