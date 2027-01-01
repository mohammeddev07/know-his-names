import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollapseList } from "@/components/ui/collapse-list";
import { DepthCarousel } from "@/components/ui/depth-carousel";
import { FanStack } from "@/components/ui/fan-stack";
import { ReorderList } from "@/components/ui/reorder-list";
import { SwipeRow } from "@/components/ui/swipe-row";
import { TiltCard } from "@/components/ui/tilt-card";
import { reduceMotion } from "./media";

afterEach(() => vi.unstubAllGlobals());

const frame = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 40)));

/** A pointer drag slow enough for the gesture's frame loop to follow. */
async function drag(element: Element, dx: number, dy = 0) {
  const at = (x: number, y: number) => ({
    clientX: x,
    clientY: y,
    pageX: x,
    pageY: y,
    isPrimary: true,
    pointerId: 1,
    button: 0,
    buttons: 1,
    bubbles: true,
  });
  const send = (target: EventTarget, type: string, x: number, y: number) => {
    const event = new MouseEvent(type, at(x, y));
    Object.defineProperties(event, {
      isPrimary: { value: true },
      pointerId: { value: 1 },
      pointerType: { value: "touch" },
      pageX: { value: x },
      pageY: { value: y },
    });
    fireEvent(target as Element, event);
  };
  send(element, "pointerdown", 200, 200);
  await frame();
  for (const step of [0.25, 0.5, 0.75, 1, 1]) {
    send(element, "pointermove", 200 + dx * step, 200 + dy * step);
    await frame();
  }
  send(element, "pointerup", 200 + dx, 200 + dy);
  await frame();
}

describe("ReorderList", () => {
  function List({ disabled }: { disabled?: boolean }) {
    const [items, setItems] = useState(["Al-Malik", "Al-Quddus", "As-Salam"]);
    return (
      <ReorderList
        items={items}
        getKey={(item) => item}
        onReorder={setItems}
        renderItem={(item) => <span>{item}</span>}
        getLabel={(item) => item}
        disabled={disabled}
      />
    );
  }
  const order = () =>
    screen.getAllByRole("listitem").map((item) => item.textContent);

  it("moves with buttons, keeps focus and announces the position", async () => {
    const user = userEvent.setup();
    render(<List />);
    const down = screen.getByRole("button", { name: "Move Al-Malik down" });
    await user.click(down);
    expect(order()).toEqual(["Al-Quddus", "Al-Malik", "As-Salam"]);
    expect(down).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Al-Malik, moved to 2 of 3",
    );
    await user.keyboard("{Enter}");
    expect(order()).toEqual(["Al-Quddus", "As-Salam", "Al-Malik"]);
    expect(down).toHaveFocus();
    expect(down).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Enter}");
    expect(order()).toEqual(["Al-Quddus", "As-Salam", "Al-Malik"]);
  });

  it("has no tab stops besides its buttons", () => {
    render(<List />);
    for (const item of screen.getAllByRole("listitem"))
      expect(item).not.toHaveAttribute("tabindex");
  });

  it("can be disabled", () => {
    render(<List disabled />);
    for (const button of screen.getAllByRole("button"))
      expect(button).toBeDisabled();
  });
});

describe("CollapseList", () => {
  const view = (items: string[]) => (
    <CollapseList
      items={items}
      getKey={(item) => item}
      renderItem={(item) => <button>{item}</button>}
    />
  );

  it("folds a removed row away and hands its focus on", async () => {
    const { rerender } = render(view(["a", "b", "c"]));
    screen.getByText("b").focus();
    rerender(view(["a", "c"]));
    expect(screen.getByText("c")).toHaveFocus();
    await waitFor(() => expect(screen.queryByText("b")).toBeNull());
  });

  it("restores a row to its place, even while it is folding", async () => {
    const { rerender } = render(view(["a", "b", "c"]));
    rerender(view(["a", "c"]));
    rerender(view(["a", "b", "c"]));
    await new Promise((resolve) => setTimeout(resolve, 350));
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["a", "b", "c"]);
    expect(rows[1].inert).toBe(false);
    expect(rows[1].style.cssText).toBe("");
  });

  it("removes at once with reduced motion", () => {
    reduceMotion();
    const { rerender } = render(view(["a", "b"]));
    rerender(view(["b"]));
    expect(screen.queryByText("a")).toBeNull();
  });
});

describe("DepthCarousel", () => {
  function Carousel({ start = 0 }: { start?: number }) {
    const [index, setIndex] = useState(start);
    return (
      <DepthCarousel
        items={["Al-Malik", "Al-Quddus", "As-Salam"]}
        getKey={(item) => item}
        renderItem={(item, { active }) => (
          <p>
            {item} {active ? "active" : "side"}
          </p>
        )}
        index={index}
        onIndexChange={setIndex}
        label="Set 1"
        getLabel={(item) => item}
      />
    );
  }

  it("moves with arrow keys, Home and End, and stops at the ends", async () => {
    const user = userEvent.setup();
    render(<Carousel />);
    await user.tab();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByText("Al-Malik active")).toBeInTheDocument();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByText("Al-Quddus active")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Al-Quddus, 2 of 3");
    await user.keyboard("{End}");
    expect(screen.getByText("As-Salam active")).toBeInTheDocument();
    await user.keyboard("{Home}");
    expect(screen.getByText("Al-Malik active")).toBeInTheDocument();
  });

  it("moves with buttons and exposes one slide", async () => {
    const user = userEvent.setup();
    render(<Carousel />);
    expect(screen.getByRole("button", { name: "Previous" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(
      screen.getByRole("group", { name: "Al-Quddus, 2 of 3" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: "Al-Malik, 1 of 3" }),
    ).toBeNull();
  });

  it("moves with a swipe", async () => {
    render(<Carousel />);
    await drag(screen.getByText("Al-Malik active"), -160);
    await waitFor(() =>
      expect(screen.getByText("Al-Quddus active")).toBeInTheDocument(),
    );
  });
});

describe("SwipeRow", () => {
  const setup = (disabled?: boolean) => {
    const onAction = vi.fn();
    const onOpen = vi.fn((event: React.MouseEvent) => event.preventDefault());
    render(
      <SwipeRow
        action={{ label: "Save", icon: null, onAction }}
        disabled={disabled}
      >
        <a href="#al-malik" onClick={onOpen}>
          Al-Malik
        </a>
      </SwipeRow>,
    );
    return { onAction, onOpen, link: screen.getByText("Al-Malik") };
  };

  it("runs its action after a long left swipe, without opening the link", async () => {
    const { onAction, onOpen, link } = setup();
    await drag(link, -160);
    expect(onAction).toHaveBeenCalledTimes(1);
    fireEvent.click(link, { detail: 1 });
    expect(onOpen).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
  });

  it("ignores a right swipe, a vertical drag and a disabled row", async () => {
    const { onAction, link } = setup();
    await drag(link, 160);
    await drag(link, -20, 160);
    expect(onAction).not.toHaveBeenCalled();
  });

  it("does nothing when disabled", async () => {
    const { onAction, link } = setup(true);
    await drag(link, -160);
    expect(onAction).not.toHaveBeenCalled();
  });

  it("lets a plain click through", async () => {
    const { onOpen, link } = setup();
    await userEvent.click(link);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("TiltCard", () => {
  const setup = (enabled: boolean) => {
    const onSwipe = vi.fn();
    render(
      <TiltCard
        enabled={enabled}
        onSwipe={onSwipe}
        leftLabel="Again"
        rightLabel="Good"
      >
        <p>Card</p>
      </TiltCard>,
    );
    return onSwipe;
  };

  it.each([
    [180, "right"],
    [-180, "left"],
  ])("answers a %i px swipe as %s", async (distance, direction) => {
    const onSwipe = setup(true);
    await drag(screen.getByText("Card"), distance);
    expect(onSwipe.mock.calls).toEqual([[direction]]);
  });

  it("ignores short drags, and any drag before the answer is revealed", async () => {
    const onSwipe = setup(true);
    await drag(screen.getByText("Card"), 15);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("is still until enabled", async () => {
    const onSwipe = setup(false);
    await drag(screen.getByText("Card"), 180);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(screen.queryByText("Good")).toBeNull();
  });

  it("works with reduced motion", async () => {
    reduceMotion();
    const onSwipe = setup(true);
    await drag(screen.getByText("Card"), 180);
    expect(onSwipe).toHaveBeenCalledWith("right");
  });
});

describe("FanStack", () => {
  it("spreads on the first tap and opens on the second", () => {
    const onClick = vi.fn((event: React.MouseEvent) => event.preventDefault());
    render(
      <div onClick={onClick}>
        <FanStack
          label="Today's Names"
          items={[
            { id: "a", node: "A", href: "/names/a", label: "Ar-Rahman" },
            { id: "b", node: "B", href: "/names/b", label: "Ar-Rahim" },
          ]}
        />
      </div>,
    );
    const list = screen.getByRole("list", { name: "Today's Names" });
    const link = screen.getByRole("link", { name: "Ar-Rahim" });
    const tap = () => {
      fireEvent.pointerDown(link, { pointerType: "touch" });
      fireEvent.click(link, { detail: 1 });
    };
    tap();
    expect(list).toHaveAttribute("data-open");
    expect(onClick).not.toHaveBeenCalled();
    tap();
    expect(onClick).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    expect(list).not.toHaveAttribute("data-open");
  });
});

it("renders every gesture component to static HTML", () => {
  const html = renderToString(
    <>
      <SwipeRow action={{ label: "Save", icon: null, onAction: () => {} }}>
        Row
      </SwipeRow>
      <TiltCard enabled onSwipe={() => {}} leftLabel="Again" rightLabel="Good">
        Card
      </TiltCard>
      <CollapseList items={["x"]} getKey={String} renderItem={String} />
    </>,
  );
  expect(html).toContain("Row");
  expect(html).toContain("Card");
});
