"use client";

import { useState, type MouseEvent } from "react";

/**
 * Stops the click that follows a drag from opening a link inside the dragged
 * element. Keyboard clicks (detail 0) always pass.
 */
export function useDragClickGuard() {
  const [guard] = useState(() => {
    let dragged = false;
    return {
      markDragged: () => {
        dragged = true;
      },
      guardProps: {
        onPointerDownCapture: () => {
          dragged = false;
        },
        onClickCapture: (event: MouseEvent) => {
          if (!dragged || event.detail === 0) return;
          dragged = false;
          event.preventDefault();
          event.stopPropagation();
        },
      },
    };
  });
  return guard;
}
