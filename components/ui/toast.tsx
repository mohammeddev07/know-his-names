"use client";

import { CircleAlert, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";
import { createId } from "@/lib/id";
import { DURATION, prefersReducedMotion } from "@/lib/motion";
import { IconButton } from "./button";
import { Checkmark } from "./checkmark";

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: "neutral" | "success" | "danger";
  action?: { label: string; onAction: () => void };
  /** Milliseconds on screen. Infinity keeps it until dismissed. */
  duration?: number;
}

interface ToastApi {
  show: (toast: ToastOptions) => string;
  dismiss: (id: string) => void;
}

interface Toast extends ToastOptions {
  id: string;
  leaving?: boolean;
}

const DEFAULT_MS = 5000;
/** Undo, and failures, get longer to be read and acted on. */
const LONG_MS = 8000;
const MAX_VISIBLE = 3;
const GAP_PX = 8;
const PEEK_PX = 10;

const noop: ToastApi = { show: () => "", dismiss: () => {} };
const ToastContext = createContext<ToastApi>(noop);

/** Outside a provider, as in component tests, show() does nothing. */
export const useToast = () => useContext(ToastContext);

interface State {
  toasts: Toast[];
  /** Each is a reason to expand the pile and pause its timers. */
  hovered: boolean;
  focused: boolean;
  /** Touched: stays open until a tap elsewhere. */
  held: boolean;
}

type Action =
  | { type: "add"; toast: Toast }
  | { type: "leave" | "remove"; id: string }
  | { type: "engage"; patch: Partial<Omit<State, "toasts">> };

const IDLE = { hovered: false, focused: false, held: false };

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "add":
      return { ...state, toasts: [...state.toasts, action.toast] };
    case "leave": {
      const toasts = state.toasts.map((toast) =>
        toast.id === action.id ? { ...toast, leaving: true } : toast,
      );
      // The pile vanishes from under the pointer, so no leave event comes.
      return toasts.every((toast) => toast.leaving)
        ? { ...IDLE, toasts }
        : { ...state, toasts };
    }
    case "remove":
      return {
        ...state,
        toasts: state.toasts.filter((toast) => toast.id !== action.id),
      };
    case "engage":
      return { ...state, ...action.patch };
  }
}

/** Holds app-wide messages, piled above the mobile navigation. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reduce, { ...IDLE, toasts: [] });
  const { toasts } = state;
  const expanded = state.hovered || state.focused || state.held;
  const region = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const remaining = useRef(new Map<string, number>());
  const returnFocus = useRef<HTMLElement | null>(null);

  const dismiss = useCallback((id: string) => {
    if (!remaining.current.delete(id)) return;
    // Hand focus on before the toast holding it disappears.
    const active = document.activeElement;
    const item = active?.closest<HTMLElement>("[data-toast]");
    if (item && item.dataset.toast === id) {
      const others = region.current?.querySelectorAll<HTMLElement>(
        "[data-toast]:not([inert]) button",
      );
      const next = Array.from(others ?? []).findLast(
        (candidate) => !item.contains(candidate),
      );
      if (next) next.focus();
      else if (returnFocus.current?.isConnected)
        returnFocus.current.focus({ preventScroll: true });
      else (active as HTMLElement).blur();
    }
    if (prefersReducedMotion()) {
      dispatch({ type: "leave", id });
      dispatch({ type: "remove", id });
      return;
    }
    dispatch({ type: "leave", id });
    setTimeout(() => dispatch({ type: "remove", id }), DURATION.base * 1000);
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show: (options) => {
        const id = createId();
        const long = options.action || options.tone === "danger";
        remaining.current.set(
          id,
          options.duration ?? (long ? LONG_MS : DEFAULT_MS),
        );
        dispatch({ type: "add", toast: { ...options, id } });
        return id;
      },
      dismiss,
    }),
    [dismiss],
  );

  // Timers run only while nobody is reading; stopping banks the time used.
  useEffect(() => {
    if (expanded) return;
    const left = remaining.current;
    const startedAt = Date.now();
    const timers = [...left].flatMap(([id, ms]) =>
      Number.isFinite(ms) ? [setTimeout(() => dismiss(id), ms)] : [],
    );
    return () => {
      timers.forEach(clearTimeout);
      const elapsed = Date.now() - startedAt;
      left.forEach((ms, id) => left.set(id, Math.max(0, ms - elapsed)));
    };
  }, [toasts, expanded, dismiss]);

  const shown = new Set(
    toasts.filter((toast) => !toast.leaving).slice(-MAX_VISIBLE),
  );
  const rendered = toasts.filter((toast) => toast.leaving || shown.has(toast));

  // Positions depend on measured heights, so they are written straight to the
  // elements before paint instead of through another render.
  useLayoutEffect(() => {
    const arrange = () => {
      const root = list.current;
      if (!root) return;
      const items = Array.from(
        root.querySelectorAll<HTMLElement>("[data-toast]:not([inert])"),
      ).reverse();
      const heights = items.map(
        (item) => (item.firstElementChild as HTMLElement).offsetHeight,
      );
      let offset = 0;
      items.forEach((item, depth) => {
        item.style.height = `${expanded ? heights[depth] : heights[0]}px`;
        item.style.transform = expanded
          ? `translateY(${-offset}px)`
          : `translateY(${-depth * PEEK_PX}px) scale(${1 - depth * 0.05})`;
        offset += heights[depth] + GAP_PX;
      });
      root.style.height = items.length
        ? `${expanded ? offset - GAP_PX : heights[0] + (items.length - 1) * PEEK_PX}px`
        : "0px";
    };
    arrange();
    window.addEventListener("resize", arrange);
    return () => window.removeEventListener("resize", arrange);
  }, [toasts, expanded]);

  const hasToasts = shown.size > 0;
  useEffect(() => {
    if (!hasToasts) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "F8") return;
      const newest = Array.from(
        region.current?.querySelectorAll("[data-toast]:not([inert])") ?? [],
      ).at(-1);
      event.preventDefault();
      newest?.querySelector("button")?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!region.current?.contains(event.target as Node))
        dispatch({ type: "engage", patch: { held: false } });
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [hasToasts]);

  return (
    <ToastContext value={api}>
      {children}
      <section
        ref={region}
        aria-label="Notifications"
        aria-keyshortcuts="F8"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-50 flex justify-center px-4 lg:bottom-6"
      >
        <ol
          ref={list}
          aria-live="polite"
          aria-relevant="additions"
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse")
              dispatch({ type: "engage", patch: { hovered: true } });
          }}
          onPointerLeave={() =>
            dispatch({ type: "engage", patch: { hovered: false } })
          }
          onPointerDown={(event) => {
            if (event.pointerType !== "mouse")
              dispatch({ type: "engage", patch: { held: true } });
          }}
          onFocus={(event) => {
            const from = event.relatedTarget as HTMLElement | null;
            if (event.currentTarget.contains(from)) return;
            returnFocus.current = from;
            dispatch({ type: "engage", patch: { focused: true } });
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              dispatch({ type: "engage", patch: { focused: false } });
          }}
          className={cn(
            "relative w-full max-w-sm",
            hasToasts && "pointer-events-auto",
          )}
        >
          {rendered.map((toast) => (
            <li
              key={toast.id}
              data-toast={toast.id}
              inert={toast.leaving}
              className={cn(
                "absolute inset-x-0 bottom-0 origin-top animate-toast overflow-hidden rounded-2xl border border-line-strong bg-surface text-ink shadow-lift transition-[transform,height,opacity] duration-slow ease-calm",
                toast.leaving && "opacity-0! duration-base",
              )}
            >
              <div className="flex min-h-14 items-center gap-3 py-1.5 pr-1.5 pl-4">
                {toast.tone === "success" && <Checkmark size={20} />}
                {toast.tone === "danger" && (
                  <CircleAlert
                    aria-hidden="true"
                    className="size-5 shrink-0 text-danger"
                  />
                )}
                <div className="min-w-0 flex-1 py-1.5">
                  <p className="text-[0.9375rem] leading-snug font-medium">
                    {toast.title}
                  </p>
                  {toast.description && (
                    <p className="mt-0.5 text-sm leading-snug text-ink-2">
                      {toast.description}
                    </p>
                  )}
                </div>
                {toast.action && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.action?.onAction();
                      dismiss(toast.id);
                    }}
                    className="h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-primary-soft-ink transition-colors duration-base hover:bg-primary-soft focus-visible:-outline-offset-2 active:bg-primary-soft/70"
                  >
                    {toast.action.label}
                  </button>
                )}
                <IconButton
                  aria-label="Dismiss"
                  onClick={() => dismiss(toast.id)}
                  className="shrink-0 focus-visible:-outline-offset-2"
                >
                  <X aria-hidden="true" className="size-4" />
                </IconButton>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </ToastContext>
  );
}
