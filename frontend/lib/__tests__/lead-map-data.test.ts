import { describe, expect, it } from "vitest";
import {
  distanceKm,
  searchRadiusKm,
  sectorKeyFromProfile,
  toMapPoint,
  type RawCompany,
} from "@/lib/map/lead-map-data";

const base: RawCompany = {
  siren: "123456789",
  nom_complet: "ACME CONSEIL",
  section_activite_principale: "M",
  tranche_effectif_salarie: "12",
  categorie_entreprise: "PME",
  etat_administratif: "A",
  statut_diffusion: "O",
  opposition_diffusion_commerciale: false,
  dirigeants: [{ nom: "DUPONT", prenoms: "JEAN PAUL", qualite: "Président" }],
  matching_etablissements: [
    {
      siret: "12345678900011",
      adresse: "1 RUE DE RIVOLI 75001 PARIS",
      libelle_commune: "PARIS",
      latitude: "48.86",
      longitude: "2.34",
      etat_administratif: "A",
    },
  ],
};

describe("toMapPoint", () => {
  it("garde une entreprise active, diffusible et non opposée", () => {
    const p = toMapPoint(base, "suggestion");
    expect(p).toMatchObject({
      id: "12345678900011",
      name: "Acme Conseil",
      lat: 48.86,
      lng: 2.34,
      activity: "Conseil, sciences et technique",
      employees: "20-49 salariés",
      category: "PME",
      leaders: ["Jean Dupont · Président"],
    });
  });

  it("écarte les entreprises opposées à la prospection, fermées, restreintes ou sans coordonnées", () => {
    expect(
      toMapPoint({ ...base, opposition_diffusion_commerciale: true }, "suggestion"),
    ).toBeNull();
    expect(toMapPoint({ ...base, etat_administratif: "C" }, "suggestion")).toBeNull();
    expect(toMapPoint({ ...base, statut_diffusion: "P" }, "suggestion")).toBeNull();
    expect(
      toMapPoint({ ...base, matching_etablissements: [], siege: { latitude: null } }, "suggestion"),
    ).toBeNull();
  });
});

describe("outils de carte", () => {
  it("borne le rayon de recherche entre 0,5 et 50 km", () => {
    expect(searchRadiusKm(3)).toBe(50);
    expect(searchRadiusKm(18)).toBe(0.5);
    expect(searchRadiusKm(12)).toBeCloseTo(4.9, 1);
  });

  it("calcule une distance plausible Paris → Lyon", () => {
    expect(distanceKm({ lat: 48.8566, lng: 2.3522 }, { lat: 45.764, lng: 4.8357 })).toBeCloseTo(
      392,
      -1,
    );
  });

  it("relie le secteur du profil au secteur de la carte", () => {
    expect(sectorKeyFromProfile("Santé")).toBe("sante");
    expect(sectorKeyFromProfile("Autre")).toBe("all");
    expect(sectorKeyFromProfile(null)).toBe("all");
  });
});
