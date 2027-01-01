import { vi } from "vitest";

/** jsdom has no matchMedia. Answers the queries whose text is listed. */
export function stubMedia(...matching: string[]) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: matching.some((text) => query.includes(text)),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

export const reduceMotion = () => stubMedia("prefers-reduced-motion");
