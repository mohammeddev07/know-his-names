"use client";

import {
  animate,
  useMotionValue,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, type ReactNode } from "react";
import { useDragClickGuard } from "@/hooks/use-drag-click-guard";
import { useMotionTransition } from "@/hooks/use-motion-transition";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/cn";
import { MotionRoot } from "./motion-root";

interface TiltCardProps {
  /** Turn on once the answer is revealed. */
  enabled: boolean;
  onSwipe: (direction: "left" | "right") => void;
  children: ReactNode;
  leftLabel: string;
  rightLabel: string;
  className?: string;
}

const TRIGGER_PX = 110;
const FLICK_PX_PER_S = 600;
const FLICK_MIN_PX = 40;
/** How long a swiped card may wait for the next one before coming back. */
const RETURN_MS = 700;

const labelStyles =
  "pointer-events-none absolute top-4 z-10 rounded-full px-3 py-1.5 text-sm font-semibold";

/**
 * A card to fling right or left, leaning with the speed of the drag. Visible
 * buttons must offer both answers; the labels here are for the gesture only.
 */
export function TiltCard({
  enabled,
  onSwipe,
  children,
  leftLabel,
  rightLabel,
  className,
}: TiltCardProps) {
  const reduced = useReducedMotion();
  const transition = useMotionTransition();
  const { markDragged, guardProps } = useDragClickGuard();
  const x = useMotionValue(0);
  const lean = useSpring(useTransform(useVelocity(x), [-1400, 1400], [-9, 9]), {
    stiffness: 260,
    damping: 26,
  });
  const rightOpacity = useTransform(x, [24, TRIGGER_PX], [0, 1]);
  const leftOpacity = useTransform(x, [-TRIGGER_PX, -24], [1, 0]);
  const returning = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The next card starts unrevealed: put it back in the centre.
  useEffect(() => {
    if (enabled) return;
    clearTimeout(returning.current);
    x.stop();
    x.set(0);
  }, [enabled, x]);
  useEffect(() => () => clearTimeout(returning.current), []);

  return (
    <MotionRoot>
      <m.div
        {...guardProps}
        drag={enabled ? "x" : false}
        dragDirectionLock
        dragMomentum={false}
        style={{ x, rotate: reduced ? 0 : lean }}
        onDragStart={() => {
          clearTimeout(returning.current);
          markDragged();
        }}
        onDragEnd={(_, { velocity }) => {
          const distance = x.get();
          const flicked =
            Math.abs(velocity.x) > FLICK_PX_PER_S &&
            Math.abs(distance) > FLICK_MIN_PX &&
            Math.sign(velocity.x) === Math.sign(distance);
          const settle = () => animate(x, 0, transition);
          if (Math.abs(distance) < TRIGGER_PX && !flicked) {
            settle();
            return;
          }
          // Still here later means the answer wasn't accepted, e.g. a failed
          // save, so the card returns to be answered again.
          returning.current = setTimeout(settle, RETURN_MS);
          if (!reduced) {
            animate(x, Math.sign(distance) * window.innerWidth, {
              ...transition,
              velocity: velocity.x,
            });
          }
          onSwipe(distance > 0 ? "right" : "left");
        }}
        className={cn(
          "relative",
          enabled && "cursor-grab active:cursor-grabbing",
          className,
        )}
      >
        {enabled && (
          <>
            <m.span
              aria-hidden="true"
              style={{ opacity: rightOpacity }}
              className={cn(labelStyles, "left-4 bg-success text-success-ink")}
            >
              {rightLabel}
            </m.span>
            <m.span
              aria-hidden="true"
              style={{ opacity: leftOpacity }}
              className={cn(labelStyles, "right-4 bg-danger text-surface")}
            >
              {leftLabel}
            </m.span>
          </>
        )}
        {children}
      </m.div>
    </MotionRoot>
  );
}
