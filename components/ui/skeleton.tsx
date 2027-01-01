"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { DURATION, prefersReducedMotion } from "@/lib/motion";

/** A placeholder block. Size and round it like the content it stands for. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("skeleton rounded-xl", className)} />
  );
}

interface SkeletonHandoffProps {
  ready: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  /** Announced while loading, e.g. "Loading your progress". */
  label: string;
}

/**
 * Shows a skeleton until the content is ready, then wipes one into the other.
 * Content that is ready from the start appears at once, with no skeleton.
 */
export function SkeletonHandoff({
  ready,
  skeleton,
  children,
  label,
}: SkeletonHandoffProps) {
  const [handedOff, setHandedOff] = useState(ready);
  if (!ready && handedOff) setHandedOff(false);
  const wiping = ready && !handedOff;

  useEffect(() => {
    if (!wiping) return;
    const timer = setTimeout(
      () => setHandedOff(true),
      prefersReducedMotion() ? 0 : DURATION.slow * 1000,
    );
    return () => clearTimeout(timer);
  }, [wiping]);

  return (
    <div className="relative" aria-busy={!ready}>
      {ready && (
        <div className={wiping ? "handoff-in" : undefined}>{children}</div>
      )}
      {!(ready && handedOff) && (
        <div
          aria-hidden="true"
          className={cn(
            wiping &&
              "handoff-out pointer-events-none absolute inset-0 overflow-hidden",
          )}
        >
          {skeleton}
        </div>
      )}
      {!ready && (
        <p role="status" className="sr-only">
          {label}
        </p>
      )}
    </div>
  );
}
