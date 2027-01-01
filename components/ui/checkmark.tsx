import { cn } from "@/lib/cn";

interface CheckmarkProps {
  /** Width and height in pixels. */
  size?: number;
  /** Set when the mark is the only sign of success; otherwise decorative. */
  label?: string;
  className?: string;
}

/** A circle that closes, then a tick that draws, once when it appears. */
export function Checkmark({ size = 24, label, className }: CheckmarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("shrink-0", className ?? "text-success")}
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        pathLength={1}
        transform="rotate(-90 12 12)"
        className="checkmark-circle"
      />
      <path d="m7.5 12.5 3 3 6-6.5" pathLength={1} className="checkmark-tick" />
    </svg>
  );
}
