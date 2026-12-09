// frontend/lib/__tests__/agent-terminal.test.tsx
// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AgentTerminal, commandText } from "@/components/agent/agent-terminal";
import type { Line } from "@/components/agent/use-agent";

const step: Line = {
  id: 1,
  from: "step",
  text: "Rangement dans une liste",
  state: "done",
  command: { type: "to_list", name: "Lyon" },
  output: "3 prospects dans « Lyon », 0 déjà là",
  startedAt: 0,
  ms: 12,
};

afterEach(cleanup);

describe("terminal de l'agent", () => {
  it("écrit la commande telle que l'agent l'a tapée", () => {
    expect(commandText(step)).toBe('to_list {"name":"Lyon"}');
    expect(commandText({ ...step, command: { type: "open_map" } })).toBe("open_map");
  });

  it("est fermé par défaut et s'ouvre au clavier", () => {
    render(<AgentTerminal lines={[step]} />);
    const handle = screen.getByRole("button", { name: "Ouvrir le terminal de l'agent" });
    expect(handle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/to_list/)).toBeNull();

    fireEvent.click(handle, { detail: 0 });
    expect(handle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/to_list \{"name":"Lyon"\}/)).toBeTruthy();
    expect(screen.getByText(/3 prospects dans « Lyon »/)).toBeTruthy();
  });

  it("s'ouvre quand on le tire vers le haut", () => {
    render(<AgentTerminal lines={[step]} />);
    const handle = screen.getByRole("button", { name: "Ouvrir le terminal de l'agent" });
    fireEvent.pointerDown(handle, { clientY: 700, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 500, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 500, pointerId: 1 });
    expect(handle.getAttribute("aria-expanded")).toBe("true");
  });
});
