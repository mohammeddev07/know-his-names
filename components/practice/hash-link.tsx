"use client";

import type { ComponentProps } from "react";

/**
 * A link to part of the same page. The browser's own hash links leave history
 * entries that Next.js doesn't recognise, and Back then stops working after
 * visiting another page. Entries added with pushState are recognised.
 */
export function HashLink({
  href,
  ...props
}: ComponentProps<"a"> & { href: `#${string}` }) {
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        // Leave opening in a new tab or window to the browser.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        window.history.pushState(null, "", href);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }}
    />
  );
}
