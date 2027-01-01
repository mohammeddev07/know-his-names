"use client";

import { useEffect } from "react";
import { NAMES } from "@/lib/content/names";
import { SET_NUMBERS } from "@/lib/learning/types";
import { BASE_PATH } from "@/lib/site";

/** Runs a task when the browser is idle (Safari lacks requestIdleCallback). */
function whenIdle(task: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(task, { timeout: 10_000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, 3_000);
  return () => window.clearTimeout(id);
}

/**
 * Registers the service worker in production builds. Offline support is an
 * enhancement: if registration fails, the app still works online.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const version = encodeURIComponent(
      process.env.NEXT_PUBLIC_BUILD_ID ?? "dev",
    );
    let cancelIdle: (() => void) | undefined;
    let unmounted = false;

    navigator.serviceWorker
      .register(`${BASE_PATH}/sw.js?v=${version}`, {
        scope: `${BASE_PATH}/`,
        updateViaCache: "none",
      })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        if (unmounted) return;
        // Once the app is idle, save every practice set and Name page.
        cancelIdle = whenIdle(() =>
          registration.active?.postMessage({
            type: "save-pages",
            paths: [
              ...SET_NUMBERS.map((set) => `${BASE_PATH}/practice/${set}`),
              ...NAMES.map((name) => `${BASE_PATH}/names/${name.id}`),
            ],
          }),
        );
      })
      .catch(() => {
        // Without a service worker the app simply isn't available offline.
      });

    return () => {
      unmounted = true;
      cancelIdle?.();
    };
  }, []);

  return null;
}
