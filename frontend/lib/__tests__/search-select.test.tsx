// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SearchSelect } from "@/components/common/search-select";

afterEach(cleanup);

function Harness() {
  const [value, setValue] = useState("");
  return (
    <SearchSelect
      value={value}
      onChange={setValue}
      options={[{ value: "Levée de fonds", label: "Levée de fonds" }]}
      placeholder="Sélectionner ou créer…"
      searchPlaceholder="Rechercher un signal…"
      allowCustom
    />
  );
}

const open = () => fireEvent.click(screen.getByRole("button", { expanded: false }));
const type = (text: string) =>
  fireEvent.change(screen.getByPlaceholderText("Rechercher un signal…"), {
    target: { value: text },
  });

describe("SearchSelect : valeur personnalisée", () => {
  it("affiche la valeur créée dans le champ", () => {
    render(<Harness />);
    open();
    type("Salon du Bourget");
    fireEvent.click(screen.getByText("Créer « Salon du Bourget »"));
    expect(screen.getByRole("button", { expanded: false }).textContent).toContain(
      "Salon du Bourget",
    );
  });

  it("crée la valeur avec la touche Entrée et la garde dans la liste", () => {
    render(<Harness />);
    open();
    type("Recrutement massif");
    fireEvent.keyDown(screen.getByPlaceholderText("Rechercher un signal…"), { key: "Enter" });
    expect(screen.queryByRole("listbox")).toBeNull();
    open();
    expect(screen.getByRole("option", { name: "Recrutement massif" })).toBeTruthy();
  });
});
