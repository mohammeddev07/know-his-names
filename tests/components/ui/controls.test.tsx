import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { ProgressButton } from "@/components/ui/progress-button";
import { SearchField } from "@/components/ui/search-field";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ProgressButton", () => {
  it("reports progress, confirms, then returns to idle", async () => {
    vi.useFakeTimers();
    let report!: (fraction: number) => void;
    let finish!: () => void;
    const onRun = vi.fn(
      (r: (fraction: number) => void) =>
        new Promise<void>((resolve) => {
          report = r;
          finish = resolve;
        }),
    );
    render(
      <ProgressButton onRun={onRun} doneLabel="Exported">
        Export
      </ProgressButton>,
    );
    const button = screen.getByRole("button", { name: "Export" });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onRun).toHaveBeenCalledTimes(1);

    const bar = screen.getByRole("progressbar");
    expect(bar).not.toHaveAttribute("aria-valuenow");
    act(() => report(0.4));
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    act(() => report(7));
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(button).toHaveFocus();

    await act(async () => finish());
    expect(screen.getByRole("status")).toHaveTextContent("Exported");
    expect(screen.getByRole("button", { name: "Exported" })).toBe(button);
    expect(screen.queryByRole("progressbar")).toBeNull();

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("button", { name: "Export" })).toBe(button);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("returns to idle and passes on a failure", async () => {
    const error = new Error("No space");
    const onError = vi.fn();
    render(
      <ProgressButton
        onRun={() => Promise.reject(error)}
        onError={onError}
        doneLabel="Exported"
      >
        Export
      </ProgressButton>,
    );
    await userEvent.click(screen.getByRole("button"));
    expect(onError).toHaveBeenCalledWith(error);
    expect(screen.getByRole("button", { name: "Export" })).toBeEnabled();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("Menu", () => {
  const setup = () => {
    const onSave = vi.fn();
    const onRemove = vi.fn();
    const items: MenuItem[] = [
      { id: "open", label: "Open page", href: "/names/ar-rahman" },
      { id: "save", label: "Save to My list", onSelect: onSave },
      { id: "remove", label: "Remove", onSelect: onRemove, tone: "danger" },
    ];
    render(
      <>
        <Menu label="More for Ar-Rahman" items={items} />
        <button>After</button>
      </>,
    );
    const button = screen.getByRole("button", { name: "More for Ar-Rahman" });
    return { user: userEvent.setup(), button, onSave, onRemove };
  };
  const item = (name: string) => screen.getByRole("menuitem", { name });

  it("opens from the keyboard on the first or last item", async () => {
    const { user, button } = setup();
    button.focus();
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(item("Open page")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(item("Remove")).toHaveFocus();
  });

  it("moves with arrows, Home, End and typing, and selects", async () => {
    const { user, button, onSave } = setup();
    button.focus();
    await user.keyboard("{ArrowDown}{ArrowUp}");
    expect(item("Remove")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(item("Open page")).toHaveFocus();
    await user.keyboard("{End}");
    expect(item("Remove")).toHaveFocus();
    await user.keyboard("{Home}s");
    expect(item("Save to My list")).toHaveFocus();
    await user.keyboard(" ");
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("closes on Tab and moves on from the button", async () => {
    const { user, button } = setup();
    button.focus();
    await user.keyboard("{ArrowDown}{Tab}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("closes on an outside press and keeps keys from page shortcuts", async () => {
    const { user, button } = setup();
    const onWindowKey = vi.fn();
    window.addEventListener("keydown", onWindowKey);
    await user.click(button);
    await user.keyboard("1");
    window.removeEventListener("keydown", onWindowKey);
    expect(onWindowKey).not.toHaveBeenCalled();
    await user.click(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("SearchField", () => {
  function Field({ onExpandedChange }: { onExpandedChange?: () => void }) {
    const [value, setValue] = useState("");
    return (
      <>
        <SearchField
          label="Search the Names"
          value={value}
          onChange={setValue}
          expandable
          onExpandedChange={onExpandedChange}
        />
        <button>Filter</button>
      </>
    );
  }

  it("expands into a focused field and collapses only when empty", async () => {
    const user = userEvent.setup();
    const onExpandedChange = vi.fn();
    render(<Field onExpandedChange={onExpandedChange} />);
    expect(screen.queryByRole("searchbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Search the Names" }));
    const input = screen.getByRole("searchbox", { name: "Search the Names" });
    expect(input).toHaveFocus();
    expect(onExpandedChange).toHaveBeenLastCalledWith(true);

    await user.type(input, "mercy");
    await user.click(screen.getByRole("button", { name: "Filter" }));
    expect(screen.getByRole("searchbox")).toHaveValue("mercy");

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Filter" }));
    await waitFor(() => expect(screen.queryByRole("searchbox")).toBeNull());
    expect(onExpandedChange).toHaveBeenLastCalledWith(false);
  });

  it("clears, then collapses, with Escape", async () => {
    const user = userEvent.setup();
    render(<Field />);
    await user.tab();
    await user.keyboard("{Enter}king{Escape}");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("button", { name: "Search the Names" }),
    ).toHaveFocus();
  });
});
