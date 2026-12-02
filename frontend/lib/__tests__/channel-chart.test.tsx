// frontend/lib/__tests__/channel-chart.test.tsx

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChannelChart } from "@/components/dashboard/channel-chart";

const html = renderToStaticMarkup(
  <ChannelChart
    channels={[
      { channel: "Email", value: 6 },
      { channel: "LinkedIn", value: 3 },
      { channel: "RDV", value: 1 },
    ]}
  />,
);

describe("carte Canaux d'activité", () => {
  it("montre chaque canal avec sa valeur et sa part, sans attendre un graphique", () => {
    for (const text of ["Email", "LinkedIn", "RDV", "60&nbsp;%", "30&nbsp;%", "10&nbsp;%"])
      expect(html.replaceAll(" ", "&nbsp;")).toContain(text);
  });

  it("donne la plus grande barre au canal principal et totalise les interactions", () => {
    expect(html).toContain("width:100%");
    expect(html).toContain("width:50%");
    expect(html).toContain(">10</span> interactions au total");
  });
});
