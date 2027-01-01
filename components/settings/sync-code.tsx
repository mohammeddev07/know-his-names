"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Shows the private code, with a way to copy it. */
export function SyncCode({ code }: { code: string }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="rounded-2xl bg-surface-2 p-4">
      <code
        aria-label="Sync code"
        className="block font-mono text-lg leading-relaxed wrap-break-word text-ink select-all"
      >
        {code}
      </code>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button variant="secondary" size="sm" onClick={copy}>
          {copied === "yes" ? (
            <Check aria-hidden="true" className="size-4" />
          ) : (
            <Copy aria-hidden="true" className="size-4" />
          )}
          Copy code
        </Button>
        <p role="status" className="text-sm text-ink-2">
          {copied === "yes" && "Copied."}
          {copied === "failed" &&
            "Couldn't copy it. Select the code and copy it yourself."}
        </p>
      </div>
    </div>
  );
}
