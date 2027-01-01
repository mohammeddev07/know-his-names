import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Checkmark } from "@/components/ui/checkmark";
import { DecodeText } from "@/components/ui/decode-text";
import { Odometer } from "@/components/ui/odometer";
import { SkeletonHandoff } from "@/components/ui/skeleton";
import { reduceMotion } from "./media";

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
      "Date",
    ],
  });
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("Odometer", () => {
  it("exposes only the final value, and is not a live region", () => {
    const { container, rerender } = render(<Odometer value={9} />);
    rerender(<Odometer value={12} />);
    expect(container).toHaveTextContent(/^12$/);
    expect(container.querySelector("[aria-live], [role]")).toBeNull();
  });

  it("keeps the ones digit in place so it rolls when a digit is added", () => {
    const { container, rerender } = render(<Odometer value={9} />);
    const ones = container.querySelector(".odometer-digit");
    rerender(<Odometer value={10} />);
    const digits = container.querySelectorAll<HTMLElement>(".odometer-digit");
    expect(digits).toHaveLength(2);
    expect(digits[1]).toBe(ones);
    expect(digits[1].style.getPropertyValue("--digit")).toBe("0");
  });
});

describe("DecodeText", () => {
  const overlay = (root: HTMLElement) =>
    root.querySelector("[data-scramble]")?.getAttribute("data-scramble");

  it("always contains the real text while letters settle", () => {
    const { container } = render(<DecodeText text="Session complete" />);
    advance(60);
    expect(overlay(container)).toHaveLength("Session complete".length);
    expect(container).toHaveTextContent(/^Session complete$/);
    advance(500);
    expect(overlay(container)).toBeUndefined();
  });

  it("plays once per visit for a key", () => {
    const first = render(<DecodeText text="Welcome" once="home" />);
    advance(60);
    first.unmount();
    const second = render(<DecodeText text="Welcome" once="home" />);
    advance(60);
    expect(overlay(second.container)).toBeUndefined();
  });

  it("stays still with reduced motion and never scrambles Arabic", () => {
    const arabic = render(<DecodeText text="Name الرَّحْمَن" />);
    advance(60);
    expect(overlay(arabic.container)).toBeUndefined();
    reduceMotion();
    const reduced = render(<DecodeText text="Welcome" />);
    advance(60);
    expect(overlay(reduced.container)).toBeUndefined();
  });

  it("renders the real text in static HTML", () => {
    expect(renderToString(<DecodeText text="Welcome" />)).toContain("Welcome");
  });
});

describe("SkeletonHandoff", () => {
  const view = (ready: boolean) => (
    <SkeletonHandoff
      ready={ready}
      label="Loading progress"
      skeleton={<i data-testid="skeleton" />}
    >
      <p>Content</p>
    </SkeletonHandoff>
  );

  it("never shows a skeleton when content is ready at once", () => {
    render(view(true));
    expect(screen.getByText("Content")).toBeInTheDocument();
    expect(screen.queryByTestId("skeleton")).toBeNull();
  });

  it("announces loading, then hands over and removes the skeleton", () => {
    const { rerender } = render(view(false));
    expect(screen.getByRole("status")).toHaveTextContent("Loading progress");
    expect(screen.queryByText("Content")).toBeNull();
    rerender(view(true));
    expect(screen.getByText("Content")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    advance(330);
    expect(screen.queryByTestId("skeleton")).toBeNull();
    rerender(view(false));
    expect(screen.getByTestId("skeleton")).toBeInTheDocument();
  });

  it("swaps without a wipe with reduced motion", () => {
    reduceMotion();
    const { rerender } = render(view(false));
    rerender(view(true));
    advance(1);
    expect(screen.queryByTestId("skeleton")).toBeNull();
  });
});

describe("Checkmark", () => {
  it("is decorative unless labelled", () => {
    const { container, rerender } = render(<Checkmark />);
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    rerender(<Checkmark label="Correct" />);
    expect(screen.getByRole("img", { name: "Correct" })).toBeInTheDocument();
  });
});
