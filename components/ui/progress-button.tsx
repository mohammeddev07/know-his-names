"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { Button, type ButtonProps } from "./button";
import { Checkmark } from "./checkmark";

interface ProgressButtonProps extends Omit<ButtonProps, "onClick" | "onError"> {
  /**
   * The work to do. Call report with 0–1 when progress is known; without it
   * the bar shows activity only.
   */
  onRun: (report: (fraction: number) => void) => Promise<void>;
  doneLabel: string;
  onError?: (error: unknown) => void;
}

const DONE_MS = 1800;

type Phase = "idle" | "running" | "done";

/**
 * A button that becomes its own progress bar, then confirms it finished. It
 * stays focusable while running, so keyboard focus isn't lost.
 */
export function ProgressButton({
  onRun,
  doneLabel,
  onError,
  children,
  className,
  disabled,
  ...props
}: ProgressButtonProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [fraction, setFraction] = useState<number | null>(null);
  const running = useRef(false);

  useEffect(() => {
    if (phase !== "done") return;
    const timer = setTimeout(() => setPhase("idle"), DONE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  async function run() {
    if (running.current) return;
    running.current = true;
    setFraction(null);
    setPhase("running");
    try {
      // Called synchronously: downloads and the clipboard need the click.
      await onRun((next) => {
        if (running.current) setFraction(Math.min(1, Math.max(0, next)));
      });
      setPhase("done");
    } catch (error) {
      setPhase("idle");
      if (onError) onError(error);
      else console.error(error);
    } finally {
      running.current = false;
    }
  }

  const active = phase !== "idle";
  const percent = fraction === null ? null : Math.round(fraction * 100);

  return (
    <>
      <Button
        {...props}
        disabled={disabled}
        aria-disabled={phase === "running" || props["aria-disabled"]}
        data-phase={phase}
        onClick={run}
        className={cn(
          "relative overflow-hidden",
          className,
          active &&
            "border-transparent! text-progress-ink! aria-disabled:opacity-100!",
          phase === "running" && "bg-progress-track!",
          phase === "done" && "bg-progress!",
        )}
      >
        {phase === "running" && (
          <span
            aria-hidden="true"
            data-testid="progress-fill"
            className={cn(
              "absolute inset-0 origin-left bg-progress",
              percent === null
                ? "motion-safe:w-2/5 motion-safe:animate-indeterminate"
                : "transition-transform duration-base ease-calm",
            )}
            style={
              percent === null
                ? undefined
                : { transform: `scaleX(${percent / 100})` }
            }
          />
        )}
        <span className="relative grid place-items-center">
          <span
            aria-hidden={phase === "done" || undefined}
            className={cn(
              "col-start-1 row-start-1 inline-flex items-center gap-2",
              phase === "done" && "invisible",
            )}
          >
            {children}
          </span>
          {phase === "done" ? (
            <span className="col-start-1 row-start-1 inline-flex animate-fade items-center gap-2">
              <Checkmark size={18} className="text-current" />
              {doneLabel}
            </span>
          ) : (
            <span
              aria-hidden="true"
              data-ghost={doneLabel}
              className="col-start-1 row-start-1 h-0 pl-[1.625rem]"
            />
          )}
        </span>
      </Button>
      {phase === "running" && (
        <span
          role="progressbar"
          aria-label="Progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? undefined}
          className="sr-only"
        />
      )}
      {/* Present, and empty, before it speaks: an announcement needs that. */}
      {active && (
        <span role="status" className="sr-only">
          {phase === "done" ? doneLabel : ""}
        </span>
      )}
    </>
  );
}
