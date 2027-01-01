"use client";

import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/cn";

interface SearchFieldProps {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  /** Starts as an icon that unrolls into the field. Collapses when empty. */
  expandable?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}

export function SearchField({
  label,
  placeholder,
  value,
  onChange,
  expandable,
  onExpandedChange,
}: SearchFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const pressing = useRef(false);
  const [opened, setOpened] = useState(false);
  const expanded = !expandable || opened || value !== "";

  useEffect(() => {
    if (!expandable) return;
    const onDown = () => {
      pressing.current = true;
    };
    const onUp = () => {
      pressing.current = false;
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onUp, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onUp, true);
    };
  }, [expandable]);

  function expand() {
    // Rendered now, so focus lands within the tap and phones open a keyboard.
    flushSync(() => setOpened(true));
    input.current?.focus();
    onExpandedChange?.(true);
  }

  function collapse() {
    setOpened(false);
    onExpandedChange?.(false);
  }

  function collapseIfIdle() {
    const field = input.current;
    if (field && field.value === "" && document.activeElement !== field)
      collapse();
  }

  function onBlur() {
    if (!expandable || value !== "") return;
    if (!pressing.current) {
      collapse();
      return;
    }
    // Collapsing mid-press would slide the pressed control from under the
    // pointer, so wait for its click.
    const afterPress = () => {
      document.removeEventListener("pointerup", afterPress);
      document.removeEventListener("pointercancel", afterPress);
      setTimeout(collapseIfIdle);
    };
    document.addEventListener("pointerup", afterPress);
    document.addEventListener("pointercancel", afterPress);
  }

  return (
    <div
      data-expanded={expandable ? expanded : undefined}
      className={cn(
        "relative h-12 rounded-2xl border border-line bg-surface shadow-card transition-[width,border-color] duration-base ease-calm focus-within:border-primary/50",
        expandable && "shrink-0 overflow-clip",
        // Sized by width so the filters beside it slide along.
        expandable && !expanded ? "w-12 hover:border-line-strong" : "w-full",
        expandable && expanded && "shrink",
      )}
    >
      {expanded && (
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
      )}
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-[0.875rem] size-[1.125rem] -translate-y-1/2 text-ink-3"
      />
      <input
        ref={input}
        id={id}
        type="search"
        inputMode="search"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        onKeyDown={(event) => {
          if (!expandable || event.key !== "Escape") return;
          event.preventDefault();
          if (value !== "") {
            onChange("");
            return;
          }
          flushSync(collapse);
          opener.current?.focus();
        }}
        aria-hidden={!expanded || undefined}
        tabIndex={expanded ? undefined : -1}
        style={expanded ? undefined : { visibility: "hidden" }}
        className="size-full appearance-none rounded-[inherit] bg-transparent pr-12 pl-10 text-base text-ink placeholder:text-ink-3 focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--focus) [&::-webkit-search-cancel-button]:hidden"
      />
      {!expanded && (
        <button
          ref={opener}
          type="button"
          aria-label={label}
          aria-expanded={false}
          onClick={expand}
          className="absolute inset-0 rounded-[inherit] transition-colors duration-base hover:bg-ink/4 focus-visible:-outline-offset-2 active:bg-ink/8"
        />
      )}
      {value && (
        <button
          type="button"
          onClick={() => {
            // Keep typing where you were, and keep an expandable field open.
            setOpened(true);
            onChange("");
            input.current?.focus();
          }}
          aria-label="Clear search"
          className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-[inherit] text-ink-3 transition-colors duration-base hover:text-ink focus-visible:-outline-offset-2 active:text-primary"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      )}
    </div>
  );
}
