// frontend/lib/__tests__/agent-results.test.ts

import { describe, expect, it } from "vitest";
import { activity, mergeResults, placeToLead } from "@/lib/agent/results";
import { mapNearPoint } from "@server/map/map-sources.server";
import type { MapPlace } from "@shared/domain/map";

const place = (siren: string, extra: Partial<MapPlace> = {}) =>
  ({ siren, name: `Entreprise ${siren}`, city: "Lyon", industry: "Conseil", ...extra }) as MapPlace;

describe("agent", () => {
  it("garde une ligne par SIREN et ne ramène pas une entreprise écartée", () => {
    const merged = mergeResults(
      [place("1")],
      [place("1"), place("2"), place("2"), place("3")],
      new Set(["3"]),
    );
    expect(merged.map((p) => p.siren)).toEqual(["1", "2"]);
  });

  it("remplace un code d'activité par le nom du secteur", () => {
    expect(activity(place("1", { industry: "62.01Z", section: "J" }))).not.toBe("62.01Z");
    expect(activity(place("1"))).toBe("Conseil");
  });

  it("ne crée un prospect que s'il y a un dirigeant", () => {
    expect(placeToLead(place("1"))).toBeNull();
    const lead = placeToLead(place("1", { director: { name: "Jeanne Martin", role: "Gérant" } }));
    expect(lead).toMatchObject({ name: "Jeanne Martin", title: "Gérant", location: "Lyon" });
    expect(lead).not.toHaveProperty("email");
  });

  it("lit le premier dirigeant personne physique, sans commissaire aux comptes", () => {
    const mapped = mapNearPoint({
      siren: "123456789",
      nom_complet: "ACME",
      siege: { latitude: "45.7", longitude: "4.8" },
      dirigeants: [
        { type_dirigeant: "personne morale" },
        {
          type_dirigeant: "personne physique",
          nom: "AUDIT",
          prenoms: "PAUL",
          qualite: "Commissaire aux comptes",
        },
        {
          type_dirigeant: "personne physique",
          nom: "LE GALL (DURAND)",
          prenoms: "MARIE ANNE",
          qualite: "Président",
        },
      ],
    });
    expect(mapped?.director).toEqual({ name: "Marie Le Gall", role: "Président" });
  });
});
