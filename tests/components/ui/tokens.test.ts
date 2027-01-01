import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DURATION } from "@/lib/motion";

const css = readFileSync("app/globals.css", "utf8");
const block = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("\n}", start));
};
const themes = {
  light: block(":root"),
  dark: block(':root[data-theme="dark"]'),
};

function luminance(theme: string, token: string) {
  const hex = theme.match(new RegExp(`--${token}: #([0-9a-f]{6});`))?.[1];
  if (!hex) throw new Error(`No hex value for --${token}`);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("design tokens", () => {
  const pairs = [
    ["progress", "progress-ink"],
    ["progress-track", "progress-ink"],
    ["progress-soft", "progress"],
    ["success", "success-ink"],
    ["success-soft", "success"],
    ["surface", "success"],
    ["danger", "surface"],
    ["danger-soft", "danger"],
  ];
  for (const [name, theme] of Object.entries(themes)) {
    it.each(pairs)(`${name}: %s and %s pass WCAG AA`, (a, b) => {
      const [low, high] = [luminance(theme, a), luminance(theme, b)].sort(
        (x, y) => x - y,
      );
      expect((high + 0.05) / (low + 0.05)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("keeps JavaScript durations equal to the CSS ones", () => {
    for (const [name, seconds] of Object.entries(DURATION)) {
      expect(css).toContain(`--duration-${name}: ${seconds * 1000}ms;`);
    }
  });
});
