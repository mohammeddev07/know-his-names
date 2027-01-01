"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { animate, useMotionValue } from "motion/react";
import * as m from "motion/react-m";
import type { KeyboardEvent, ReactNode } from "react";
import { useDragClickGuard } from "@/hooks/use-drag-click-guard";
import { useMotionTransition } from "@/hooks/use-motion-transition";
import { cn } from "@/lib/cn";
import { IconButton } from "./button";
import { MotionRoot } from "./motion-root";

interface DepthCarouselProps<T> {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T, state: { active: boolean }) => ReactNode;
  index: number;
  onIndexChange: (index: number) => void;
  label: string;
  getLabel: (item: T) => string;
}

const TRIGGER_PX = 48;
const FLICK_PX_PER_S = 350;

/**
 * One sharp card with its neighbours smaller and blurred behind. Swipe, press
 * the arrow keys, or use the buttons. Every card shares one grid cell, so the
 * height never changes while moving.
 */
export function DepthCarousel<T>({
  items,
  getKey,
  renderItem,
  index,
  onIndexChange,
  label,
  getLabel,
}: DepthCarouselProps<T>) {
  const x = useMotionValue(0);
  const transition = useMotionTransition();
  const { markDragged, guardProps } = useDragClickGuard();
  const last = items.length - 1;
  const current = items[index];

  const goTo = (target: number) => {
    const next = Math.min(last, Math.max(0, target));
    if (next !== index) onIndexChange(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if ((event.target as HTMLElement).closest("input, textarea, select"))
      return;
    const target = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    goTo(target);
  };

  return (
    <MotionRoot>
      <div
        role="group"
        aria-roledescription="carousel"
        aria-label={label}
        onKeyDown={onKeyDown}
      >
        <div
          // Arrow keys work from here as well as from the buttons.
          tabIndex={0}
          role="group"
          aria-label={`${label}, use the arrow keys to move`}
          className="overflow-x-clip rounded-3xl [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)] py-4"
          {...guardProps}
          onDragStart={(event) => event.preventDefault()}
        >
          <m.div
            drag="x"
            dragDirectionLock
            dragMomentum={false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.35}
            style={{ x }}
            onDragStart={markDragged}
            onDragEnd={(_, { offset, velocity }) => {
              const pulled = x.get() !== 0;
              animate(x, 0, transition);
              if (!pulled) return;
              if (offset.x < -TRIGGER_PX || velocity.x < -FLICK_PX_PER_S)
                goTo(index + 1);
              else if (offset.x > TRIGGER_PX || velocity.x > FLICK_PX_PER_S)
                goTo(index - 1);
            }}
            className="grid grid-cols-1"
          >
            {items.map((item, itemIndex) => {
              const offset = itemIndex - index;
              const distance = Math.abs(offset);
              const active = offset === 0;
              return (
                <div
                  key={getKey(item)}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${getLabel(item)}, ${itemIndex + 1} of ${items.length}`}
                  aria-hidden={!active || undefined}
                  // A tap on a neighbour is a shortcut for the buttons.
                  onClick={active ? undefined : () => goTo(itemIndex)}
                  className="col-start-1 row-start-1 mx-auto flex w-[72%] max-w-sm flex-col transition-[transform,opacity,filter,visibility] duration-slow ease-calm"
                  style={{
                    transform: `translateX(${offset * 62}%) scale(${Math.max(0.6, 1 - distance * 0.16)})`,
                    filter: active ? "none" : `blur(${distance * 2}px)`,
                    opacity: distance > 2 ? 0 : 1 - distance * 0.35,
                    visibility: distance > 2 ? "hidden" : "visible",
                    zIndex: items.length - distance,
                  }}
                >
                  <div inert={!active} className="flex flex-1 flex-col">
                    {renderItem(item, { active })}
                  </div>
                </div>
              );
            })}
          </m.div>
        </div>

        <div className="mt-2 flex items-center justify-center gap-3">
          <IconButton
            aria-label="Previous"
            aria-disabled={index <= 0 || undefined}
            onClick={() => goTo(index - 1)}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </IconButton>
          <div aria-hidden="true" className="flex items-center gap-1.5">
            {items.map((item, itemIndex) => (
              <span
                key={getKey(item)}
                className={cn(
                  "h-1.5 rounded-full transition-[width,background-color] duration-base ease-calm",
                  itemIndex === index
                    ? "w-4 bg-primary"
                    : "w-1.5 bg-line-strong",
                )}
              />
            ))}
          </div>
          <IconButton
            aria-label="Next"
            aria-disabled={index >= last || undefined}
            onClick={() => goTo(index + 1)}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </IconButton>
        </div>
        <p role="status" className="sr-only">
          {current
            ? `${getLabel(current)}, ${index + 1} of ${items.length}`
            : ""}
        </p>
      </div>
    </MotionRoot>
  );
}
