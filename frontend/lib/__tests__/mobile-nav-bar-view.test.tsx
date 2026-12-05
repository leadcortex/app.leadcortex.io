// frontend/lib/__tests__/mobile-nav-bar-view.test.tsx

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MobileNavBarView } from "@/components/layout/mobile-nav-bar-view";

describe("MobileNavBarView", () => {
  const items = [<b key="a">A</b>, <b key="b">B</b>, <b key="c">C</b>];

  it("affiche la bulle seulement si fournie et autant de colonnes que de cellules", () => {
    const withBubble = renderToStaticMarkup(<MobileNavBarView bubble={<i>Z</i>} items={items} />);
    const without = renderToStaticMarkup(<MobileNavBarView bubble={null} items={items} />);

    expect(withBubble).toContain("<i>Z</i>");
    expect(withBubble).toContain("repeat(3, minmax(0, 1fr))");
    expect(without).not.toContain("<i>Z</i>");
    expect(without.match(/data-cell=/g)).toHaveLength(3);
  });

  it("place la pastille sous la section active, et ne la dessine pas sans section active", () => {
    const active = renderToStaticMarkup(
      <MobileNavBarView bubble={null} items={items} activeIndex={2} />,
    );
    const none = renderToStaticMarkup(<MobileNavBarView bubble={null} items={items} />);

    expect(active).toContain("translateX(200%)");
    expect(none).not.toContain("translateX");
  });
});
