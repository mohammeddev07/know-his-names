/**
 * Motion tokens for JavaScript-driven animation, in seconds as the motion
 * package expects. They mirror --duration-* and --ease-calm in globals.css.
 */
export const DURATION = {
  fast: 0.12,
  base: 0.2,
  slow: 0.32,
  ink: 0.48,
} as const;

export const EASE: [number, number, number, number] = [0.22, 0.7, 0.2, 1];

export const SPRING = {
  type: "spring",
  stiffness: 520,
  damping: 42,
} as const;

export const INSTANT = { duration: 0 } as const;

export const TRANSITIONS = {
  fast: { duration: DURATION.fast, ease: EASE },
  base: { duration: DURATION.base, ease: EASE },
  slow: { duration: DURATION.slow, ease: EASE },
  spring: SPRING,
} as const;

export type TransitionName = keyof typeof TRANSITIONS;

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** For event handlers and effects. Components render from useReducedMotion. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches)
  );
}
