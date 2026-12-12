import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  SourceFailed,
  annonceToSignal,
  buildSignals,
  cachedCandidate,
  fetchCompanySignals,
  searchCandidates,
} from "./why-now-sources.server";

const now = new Date("2026-12-03T10:00:00Z");
const unite = {
  siren: "123456789",
  nom_complet: "ACME STUDIO",
  etat_administratif: "A",
  date_creation: "2010-01-01",
  date_fermeture: null,
  opposition_diffusion_commerciale: false,
  siege: { libelle_commune: "LYON", code_postal: "69002" },
};
const annonce = (familleavis: string, extra: Record<string, string> = {}) => ({
  id: "B202601671193",
  dateparution: "2026-09-02",
  familleavis,
  typeavis: "annonce",
  ...extra,
});

function jsonFetcher(...bodies: unknown[]) {
  return vi.fn(async () => new Response(JSON.stringify(bodies.shift()))) as unknown as typeof fetch;
}

describe("annonceToSignal", () => {
  it("résume une augmentation de capital avec un lien BODACC en dur", () => {
    const signal = annonceToSignal(
      annonce("modification", {
        modificationsgenerales: JSON.stringify({
          descriptif: "modification survenue sur le capital (augmentation)",
        }),
      }),
    );
    expect(signal).toEqual({
      kind: "capital",
      label: "Capital",
      date: "2026-09-02",
      summary: "Augmentation de capital.",
      url: "https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B202601671193",
    });
  });

  it("ne reprend pas de texte libre hors intitulé de jugement", () => {
    const signal = annonceToSignal(
      annonce("collective", {
        jugement: JSON.stringify({ nature: "Mandataire : Jean Dupont", famille: "x" }),
      }),
    );
    expect(signal?.summary).toBe("Jugement publié au BODACC.");
    const ok = annonceToSignal(
      annonce("collective", {
        jugement: JSON.stringify({ nature: "Jugement d'ouverture d'une procédure de sauvegarde" }),
      }),
    );
    expect(ok?.summary).toBe("Jugement d'ouverture d'une procédure de sauvegarde.");
  });

  it("ignore les rectificatifs et les familles inconnues", () => {
    expect(annonceToSignal({ ...annonce("vente"), typeavis: "rectificatif" })).toBeNull();
    expect(annonceToSignal(annonce("divers"))).toBeNull();
  });
});

describe("buildSignals", () => {
  it("alerte sur une procédure collective", () => {
    const result = buildSignals(unite, [annonce("collective")], now);
    expect(result.alert).toMatch(/^Procédure collective publiée le 2 septembre 2026/);
  });

  it("alerte sur une entreprise cessée", () => {
    const result = buildSignals(
      { ...unite, etat_administratif: "C", date_fermeture: "2026-01-15" },
      [],
      now,
    );
    expect(result.active).toBe(false);
    expect(result.alert).toBe("Entreprise cessée le 15 janvier 2026.");
    expect(result.signals[0]?.kind).toBe("fermeture");
  });

  it("pas d'alerte pour un dépôt de comptes, opposition à la prospection remontée", () => {
    const result = buildSignals(
      { ...unite, opposition_diffusion_commerciale: true },
      [annonce("dpc", { depot: JSON.stringify({ dateCloture: "2025-12-31" }) })],
      now,
    );
    expect(result.alert).toBeNull();
    expect(result.optOutProspecting).toBe(true);
    expect(result.signals[0]?.summary).toBe("Comptes de l'exercice 2025 déposés.");
  });
});

describe("appels aux sources", () => {
  it("n'appelle que les hôtes en dur et valide les réponses", async () => {
    const fetcher = jsonFetcher(
      { results: [unite, { siren: "pas-un-siren" }] },
      { results: [annonce("radiation"), { id: "x" }] },
    );
    const quota = vi.fn(async () => {});
    const result = await fetchCompanySignals("123456789", quota, fetcher, now);
    expect(quota).toHaveBeenCalledTimes(1);
    const hosts = vi.mocked(fetcher).mock.calls.map(([url]) => new URL(String(url)).host);
    expect(hosts).toEqual([
      "recherche-entreprises.api.gouv.fr",
      "bodacc-datadila.opendatasoft.com",
    ]);
    expect(result?.signals.map((s) => s.kind)).toEqual(["radiation"]);
    expect(result?.alert).toMatch(/^Radiation/);

    // Deuxième lecture : cache, ni appel ni quota.
    await fetchCompanySignals("123456789", quota, fetcher, now);
    expect(quota).toHaveBeenCalledTimes(1);
  });

  it("refuse une réponse trop grande", async () => {
    const big = "x".repeat(600 * 1024);
    const fetcher = vi.fn(async () => new Response(big)) as unknown as typeof fetch;
    await expect(searchCandidates("Trop gros SA", async () => {}, fetcher)).rejects.toBeInstanceOf(
      SourceFailed,
    );
  });

  it("garde seulement commune et code postal des candidats", async () => {
    const fetcher = jsonFetcher({
      results: [
        {
          ...unite,
          siege: { ...unite.siege, adresse: "1 RUE X" },
          dirigeants: [{}],
          tranche_effectif_salarie: "11",
          section_activite_principale: "J",
          activite_principale: "62.01Z",
        },
      ],
    });
    const [candidate] = await searchCandidates("Acme candidats", async () => {}, fetcher);
    expect(candidate).toEqual({
      siren: "123456789",
      name: "ACME STUDIO",
      city: "LYON",
      postalCode: "69002",
      active: true,
      createdOn: "2010-01-01",
      size: "10-19 salariés",
      sector: "Information et communication (NAF 62.01Z)",
    });
    // Confirmation : relu depuis le cache, sans appel.
    expect(cachedCandidate(" ACME candidats ", "123456789")).toEqual(candidate);
    expect(cachedCandidate("Acme candidats", "999999999")).toBeUndefined();
  });

  it("ne reprend ni taille ni secteur en cas d'opposition à la prospection", async () => {
    const fetcher = jsonFetcher({
      results: [
        {
          ...unite,
          opposition_diffusion_commerciale: true,
          tranche_effectif_salarie: "11",
          section_activite_principale: "J",
        },
      ],
    });
    const [candidate] = await searchCandidates("Acme opposition", async () => {}, fetcher);
    expect(candidate).toMatchObject({ size: null, sector: null });
  });
});

describe("frontière client / serveur", () => {
  it("le navigateur n'importe pas les modules serveur des signaux", () => {
    const root = join(import.meta.dirname, "..", "..", "..", "frontend");
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
      );
    const offenders = files(root).filter(
      (f) => /\.tsx?$/.test(f) && /why-now(-sources)?\.server/.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
