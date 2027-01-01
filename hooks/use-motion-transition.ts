"use client";

import { INSTANT, TRANSITIONS, type TransitionName } from "@/lib/motion";
import { useReducedMotion } from "./use-reduced-motion";

/** A shared transition for the motion package, instant with reduced motion. */
export function useMotionTransition(name: TransitionName = "spring") {
  return useReducedMotion() ? INSTANT : TRANSITIONS[name];
}
