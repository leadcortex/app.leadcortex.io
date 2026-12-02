// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeTitleTooltip } from "@/components/ui/native-title-tooltip";

const bubble = () => document.querySelector<HTMLElement>('[role="tooltip"]');
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

function pointer(type: string, target: Element, x: number, y: number, related?: Element) {
  const event = new MouseEvent(type, {
    bubbles: true,
    clientX: x,
    clientY: y,
    relatedTarget: related ?? null,
  });
  act(() => void target.dispatchEvent(event));
}

describe("NativeTitleTooltip", () => {
  let button: HTMLButtonElement;

  beforeEach(() => {
    vi.useFakeTimers();
    button = document.createElement("button");
    button.title = "Prospects";
    document.body.appendChild(button);
    render(<NativeTitleTooltip />);
    pointer("pointerover", button, 100, 100);
    wait(500);
  });

  afterEach(() => {
    cleanup();
    button.remove();
    vi.useRealTimers();
  });

  it("reste figée pendant que le curseur bouge", () => {
    expect(bubble()?.style.left).toBe("110px");
    for (let x = 110; x <= 200; x += 10) {
      pointer("pointermove", button, x, 100);
      wait(50);
      expect(bubble()?.style.left).toBe("110px");
    }
  });

  it("revient près du curseur une fois qu'il s'est arrêté", () => {
    pointer("pointermove", button, 200, 140);
    wait(700);
    expect(bubble()?.style.left).toBe("210px");
    expect(bubble()?.style.top).toBe("150px");
  });

  it("disparaît dès que le curseur sort, même si l'élément a le focus", () => {
    act(() => button.focus());
    pointer("pointermove", button, 200, 140);
    pointer("pointerout", button, 400, 400, document.body);
    wait(1000);
    expect(bubble()).toBeNull();
  });

  it("disparaît au clic", () => {
    pointer("pointerdown", button, 100, 100);
    wait(1000);
    expect(bubble()).toBeNull();
  });
});
