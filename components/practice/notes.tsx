import { Info } from "lucide-react";
import { NOT_SAVED_NOTE } from "./practice-utils";

/** Shown in place of anything that needs storage when there is none. */
export function NotSavedNote({ className }: { className?: string }) {
  return (
    <div className={className}>
      <p className="flex gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm leading-relaxed text-ink-2">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {NOT_SAVED_NOTE}
      </p>
    </div>
  );
}
