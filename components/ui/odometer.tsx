import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";

interface OdometerProps {
  value: number;
  className?: string;
}

/**
 * A count whose changed digits roll to their new value. Assistive technology
 * gets the final value as plain text, never the digits in between.
 */
export function Odometer({ value, className }: OdometerProps) {
  const text = String(Math.round(value));
  return (
    <span className={cn("whitespace-nowrap", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {Array.from(text, (char, index) =>
          // Keyed by place value, so 9 → 10 keeps rolling the ones digit.
          char === "-" ? (
            <span key="sign" data-char="-" className="after:content-['−']" />
          ) : (
            <span
              key={text.length - index}
              className="odometer-digit"
              style={{ "--digit": char } as CSSProperties}
            />
          ),
        )}
      </span>
    </span>
  );
}
