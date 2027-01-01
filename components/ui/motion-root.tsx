"use client";

import { domMax, LazyMotion } from "motion/react";
import type { ReactNode } from "react";

/**
 * Supplies drag and layout features to the `m` components inside it. The
 * features are bundled rather than fetched on first use, as the package's own
 * `motion` components do: the service worker only saves scripts named in a
 * page's HTML, so a fetched chunk would be missing offline.
 */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domMax} strict>
      {children}
    </LazyMotion>
  );
}
