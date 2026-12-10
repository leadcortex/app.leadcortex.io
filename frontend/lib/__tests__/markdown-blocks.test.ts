import { describe, expect, it } from "vitest";
import { parseTextBlocks, plain } from "@/components/ai-assistant/markdown-blocks";

describe("parseTextBlocks", () => {
  it("retire un ** non fermé", () => {
    expect(plain("un **gras ouvert")).toBe("un gras ouvert");
  });
  it("rend les titres sans « # »", () => {
    expect(parseTextBlocks("# Un\n## Deux\n### Trois")).toEqual([
      { type: "heading", level: 1, text: "Un" },
      { type: "heading", level: 2, text: "Deux" },
      { type: "heading", level: 3, text: "Trois" },
    ]);
  });
  it("ignore un # seul", () => {
    expect(parseTextBlocks("#\nBonjour")).toEqual([{ type: "para", text: "Bonjour" }]);
  });
  it("imbrique les listes et accepte •", () => {
    const [b] = parseTextBlocks("- a\n  - a1\n  • a2\n- b");
    if (b?.type !== "list") throw new Error("liste attendue");
    expect(b.list.items.map((i) => i.text)).toEqual(["a", "b"]);
    expect(b.list.items[0]!.children[0]!.items.map((i) => i.text)).toEqual(["a1", "a2"]);
  });
  it("garde une liste numérotée malgré les lignes vides", () => {
    const blocks = parseTextBlocks("1. a\n\n2. b");
    expect(blocks).toHaveLength(1);
  });
  it("rend le séparateur", () => {
    expect(parseTextBlocks("a\n---\nb").map((b) => b.type)).toEqual(["para", "hr", "para"]);
  });
  it("reconnaît les encadrés", () => {
    expect(parseTextBlocks("> [!WARNING]\n> Attention ici")[0]).toMatchObject({
      callout: "warning",
      text: "Attention ici",
    });
    expect(parseTextBlocks("> **Note :** voir plus bas")[0]).toMatchObject({
      callout: "note",
      text: "voir plus bas",
    });
    expect(parseTextBlocks("> simple citation")[0]).not.toHaveProperty("callout");
  });
  it("réduit les espaces multiples", () => {
    expect(parseTextBlocks("a    b")).toEqual([{ type: "para", text: "a b" }]);
  });
});
