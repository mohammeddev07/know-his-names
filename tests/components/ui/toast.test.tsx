import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ToastProvider,
  useToast,
  type ToastOptions,
} from "@/components/ui/toast";
import { reduceMotion } from "./media";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

let toast: ReturnType<typeof useToast>;
function Capture() {
  const api = useToast();
  return (
    <button
      onClick={() => {
        toast = api;
      }}
    >
      Page button
    </button>
  );
}

function setup() {
  render(
    <ToastProvider>
      <Capture />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByText("Page button"));
}
const show = (options: ToastOptions) => {
  let id = "";
  act(() => {
    id = toast.show(options);
  });
  return id;
};
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const undo = () => ({ label: "Undo", onAction: vi.fn() });

describe("toasts", () => {
  it("keeps Undo for 8 seconds", () => {
    setup();
    show({ title: "Removed", action: undo() });
    advance(7900);
    expect(screen.getByText("Removed").closest("li")).not.toHaveAttribute(
      "inert",
    );
    advance(100);
    expect(screen.getByText("Removed").closest("li")).toHaveAttribute("inert");
    advance(200);
    expect(screen.queryByText("Removed")).toBeNull();
  });

  it("pauses while hovered and continues with the time left", () => {
    setup();
    show({ title: "Removed", action: undo() });
    advance(6000);
    fireEvent.pointerEnter(screen.getByRole("list"), { pointerType: "mouse" });
    advance(60_000);
    expect(screen.getByText("Removed")).toBeInTheDocument();
    fireEvent.pointerLeave(screen.getByRole("list"));
    advance(1900);
    expect(screen.getByText("Removed")).toBeInTheDocument();
    advance(400);
    expect(screen.queryByText("Removed")).toBeNull();
  });

  it("pauses while focused, reached with F8, and returns focus", () => {
    setup();
    const action = undo();
    show({ title: "Removed", action });
    const page = screen.getByText("Page button");
    page.focus();
    fireEvent.keyDown(page, { key: "F8" });
    const button = screen.getByRole("button", { name: "Undo" });
    expect(button).toHaveFocus();
    advance(60_000);
    fireEvent.click(button);
    expect(action.onAction).toHaveBeenCalledTimes(1);
    advance(250);
    expect(screen.queryByText("Removed")).toBeNull();
    expect(page).toHaveFocus();

    // Nothing is left pausing the next one.
    show({ title: "Saved" });
    advance(5300);
    expect(screen.queryByText("Saved")).toBeNull();
  });

  it("shows at most three and brings back a waiting one", () => {
    setup();
    show({ title: "One", duration: Infinity });
    show({ title: "Two", duration: Infinity });
    show({ title: "Three", duration: Infinity });
    const last = show({ title: "Four", duration: Infinity });
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByText("One")).toBeNull();
    act(() => toast.dismiss(last));
    advance(250);
    expect(screen.getByText("One")).toBeInTheDocument();
  });

  it("announces politely and removes at once with reduced motion", () => {
    reduceMotion();
    setup();
    expect(screen.getByRole("list")).toHaveAttribute("aria-live", "polite");
    show({ title: "Saved" });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("Saved")).toBeNull();
  });

  it("does nothing outside a provider", () => {
    render(<Capture />);
    fireEvent.click(screen.getByText("Page button"));
    expect(() => toast.show({ title: "Saved" })).not.toThrow();
    expect(screen.queryByText("Saved")).toBeNull();
  });
});
