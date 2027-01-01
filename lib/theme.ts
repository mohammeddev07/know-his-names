export type ThemePreference = "system" | "light" | "dark";

/**
 * The theme preference is mirrored into localStorage so the inline script can
 * apply it before first paint; IndexedDB (async) remains the source of truth.
 */
export const THEME_STORAGE_KEY = "khn-theme";

const THEME_COLORS = { light: "#f6f3eb", dark: "#0e1512" } as const;

/** Runs in <head> before paint. Keep it tiny and dependency-free. */
export const themeInitScript = `(function(){try{var p=localStorage.getItem("${THEME_STORAGE_KEY}");var d=p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light")}catch(e){}})()`;

export type Theme = "light" | "dark";

export function resolveTheme(preference: ThemePreference): Theme {
  if (preference !== "system") return preference;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** The theme on screen now, whatever the preference says. */
export function getAppliedTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark"
    ? "dark"
    : "light";
}

/** Theme an ink transition is about to show, until the browser swaps it in. */
let pendingInk: Theme | null = null;
let inkRun = 0;

function storePreference(preference: ThemePreference) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage can be unavailable (private mode); the theme still applies.
  }
}

function showTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute("content", THEME_COLORS[theme]));
}

export function applyTheme(preference: ThemePreference) {
  const theme = resolveTheme(preference);
  storePreference(preference);
  // The browser snapshots the old theme a frame after the transition starts.
  // Showing the new one before then would flash it and leave nothing to grow.
  if (pendingInk === theme) return;
  pendingInk = null;
  showTheme(theme);
}

/** Matches --duration-ink. Not imported, as server code loads this module. */
const INK_MS = 480;

/**
 * Applies a theme by growing it in a circle from a control. Instant where
 * view transitions are unsupported, with reduced motion, or when the theme on
 * screen doesn't change.
 */
export function applyThemeWithInk(
  preference: ThemePreference,
  origin: { x: number; y: number } | Element,
) {
  const root = document.documentElement;
  const theme = resolveTheme(preference);
  if (
    theme === (pendingInk ?? getAppliedTheme()) ||
    typeof document.startViewTransition !== "function" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    applyTheme(preference);
    return;
  }

  let { x, y } = origin as { x: number; y: number };
  if (origin instanceof Element) {
    const box = origin.getBoundingClientRect();
    x = box.left + box.width / 2;
    y = box.top + box.height / 2;
  }
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );

  storePreference(preference);
  pendingInk = theme;
  const run = ++inkRun;
  root.setAttribute("data-ink", "");
  const transition = document.startViewTransition(() => {
    // Superseded by a different theme before the snapshot was taken.
    if (run !== inkRun || pendingInk !== theme) return;
    pendingInk = null;
    showTheme(theme);
  });
  transition.ready.then(
    () => {
      root.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${radius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: INK_MS,
          easing: "cubic-bezier(0.22, 0.7, 0.2, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    },
    () => {
      // Skipped (a newer change, or a hidden tab); the theme still applies.
    },
  );
  const finish = () => {
    if (run === inkRun) root.removeAttribute("data-ink");
  };
  transition.finished.then(finish, finish);
}

export function readStoredTheme(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    if (value === "light" || value === "dark") return value;
  } catch {
    // Fall through to the default.
  }
  return "system";
}

export { THEME_COLORS };
