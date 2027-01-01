"use client";

import { animate, useMotionValue, useTransform } from "motion/react";
import * as m from "motion/react-m";
import { useState, type ReactNode } from "react";
import { useDragClickGuard } from "@/hooks/use-drag-click-guard";
import { useMotionTransition } from "@/hooks/use-motion-transition";
import { cn } from "@/lib/cn";
import { MotionRoot } from "./motion-root";

interface SwipeRowProps {
  action: {
    label: string;
    icon: ReactNode;
    tone?: "danger" | "primary";
    onAction: () => void;
  };
  children: ReactNode;
  disabled?: boolean;
}

const TRIGGER_PX = 88;
const FLICK_PX_PER_S = 500;
const FLICK_MIN_PX = 32;

/**
 * Swipe left to run an action that stretches out behind the row. The gesture
 * is a shortcut and is hidden from assistive technology: always offer the same
 * action in the row's Menu.
 */
export function SwipeRow({ action, children, disabled }: SwipeRowProps) {
  const x = useMotionValue(0);
  const width = useTransform(x, (value) => Math.max(0, -value));
  const transition = useMotionTransition();
  const [swiping, setSwiping] = useState(false);
  const [armed, setArmed] = useState(false);
  const { markDragged, guardProps } = useDragClickGuard();
  const danger = action.tone === "danger";

  return (
    <MotionRoot>
      <div
        {...guardProps}
        // Links and images inside would otherwise start a native drag.
        onDragStart={(event) => event.preventDefault()}
        className={cn("relative rounded-2xl", swiping && "overflow-hidden")}
      >
        {swiping && (
          <m.div
            aria-hidden="true"
            style={{ width }}
            className={cn(
              "absolute inset-y-0 right-0 flex items-center justify-center gap-2 overflow-hidden rounded-2xl text-sm font-medium whitespace-nowrap transition-colors duration-fast",
              danger
                ? armed
                  ? "bg-danger text-surface"
                  : "bg-danger-soft text-danger"
                : armed
                  ? "bg-primary text-primary-ink"
                  : "bg-primary-soft text-primary-soft-ink",
            )}
          >
            {action.icon}
            {action.label}
          </m.div>
        )}
        <m.div
          drag={disabled ? false : "x"}
          dragDirectionLock
          dragMomentum={false}
          dragConstraints={{ right: 0 }}
          dragElastic={0}
          style={{ x }}
          onDragStart={() => {
            markDragged();
            setSwiping(true);
          }}
          onDrag={() => setArmed(-x.get() >= TRIGGER_PX)}
          onDragEnd={(_, { velocity }) => {
            const distance = -x.get();
            const flicked =
              velocity.x < -FLICK_PX_PER_S && distance > FLICK_MIN_PX;
            setArmed(false);
            animate(x, 0, transition).then(() => {
              // Not when the row was caught again before it settled.
              if (x.get() === 0) setSwiping(false);
            });
            if (distance >= TRIGGER_PX || flicked) action.onAction();
          }}
        >
          {children}
        </m.div>
      </div>
    </MotionRoot>
  );
}
