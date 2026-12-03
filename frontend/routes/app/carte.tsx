// frontend/routes/app/carte.tsx
// Carte Lead : un globe interactif où l'on voit ses entreprises et des suggestions
// du même secteur autour de la zone regardée. Cliquer un point ouvre sa fiche.

import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { toast } from "sonner";
import {
  Building2,
  Crosshair,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  Sparkles,
  X,
} from "@/components/icons";
import { openAssistant } from "@/components/ai-assistant/assistant-bus";
import { useTheme } from "@/lib/core/theme";
import { cn } from "@/lib/core/utils";
import { useAppStore } from "@/lib/state/store";
import {
  MAP_SECTORS,
  circlePolygon,
  distanceKm,
  fetchCompaniesNear,
  locateCompany,
  searchRadiusKm,
  sectorKeyFromProfile,
  type LeadMapPoint,
} from "@/lib/map/lead-map-data";
import { getOnboarding } from "@server/onboarding/onboarding.functions";

export const Route = createFileRoute("/app/carte")({
  head: () => ({ meta: [{ title: "Carte Lead · LeadCortex" }] }),
  component: LeadMapPage,
});

// Fonds de carte gratuits, sans clé (OpenFreeMap, données OpenStreetMap).
const STYLE_URL = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
// En dessous de ce zoom, la zone est trop grande pour chercher des entreprises.
const MIN_SEARCH_ZOOM = 9;
const COLOR_MINE = "#e07a2f";
const COLOR_SUGGESTION = "#3b82f6";

function toFeatures(points: LeadMapPoint[]) {
  return {
    type: "FeatureCollection" as const,
    features: points.map((p) => ({
      type: "Feature" as const,
      properties: { id: p.id, kind: p.kind },
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
    })),
  };
}

function LeadMapPage() {
  const { resolved } = useTheme();
  const { companies, addCompany } = useAppStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(1.6);
  const [sectorKey, setSectorKey] = useState("all");
  const [mine, setMine] = useState<LeadMapPoint[]>([]);
  const [suggestions, setSuggestions] = useState<LeadMapPoint[]>([]);
  const [zone, setZone] = useState<{ lat: number; lng: number; radiusKm: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [moved, setMoved] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const points = useMemo(() => {
    const mineIds = new Set(mine.map((p) => p.siren));
    return [...mine, ...suggestions.filter((p) => !mineIds.has(p.siren))];
  }, [mine, suggestions]);
  const selected = points.find((p) => p.id === selectedId) ?? null;
  const section = MAP_SECTORS.find((s) => s.key === sectorKey)?.section ?? null;

  // Secteur choisi à l'inscription : sert de filtre par défaut.
  useEffect(() => {
    getOnboarding()
      .then((data) => setSectorKey(sectorKeyFromProfile(data?.profile?.sector)))
      .catch(() => {});
  }, []);

  // Création de la carte (côté navigateur uniquement, chargée à la demande).
  useEffect(() => {
    let cancelled = false;
    let map: MlMap | null = null;
    import("maplibre-gl").then(({ default: maplibregl }) => {
      if (cancelled || !containerRef.current) return;
      map = new maplibregl.Map({
        container: containerRef.current,
        style: STYLE_URL[resolved === "dark" ? "dark" : "light"],
        center: [2.4, 46.6],
        // Sur téléphone le globe entier doit tenir dans la largeur de l'écran.
        zoom: window.innerWidth < 768 ? 0.8 : 1.6,
        attributionControl: { compact: true },
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      map.on("style.load", () => {
        map!.setProjection({ type: "globe" });
        // Halo d'atmosphère autour du globe, qui s'efface quand on zoome sur une ville.
        map!.setSky({
          "sky-color": resolved === "dark" ? "#0b1220" : "#dbe7f5",
          "horizon-color": resolved === "dark" ? "#1e3a5f" : "#ffffff",
          "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0],
        });
        map!.addSource("zone", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        map!.addLayer({
          id: "zone-fill",
          type: "fill",
          source: "zone",
          paint: { "fill-color": COLOR_SUGGESTION, "fill-opacity": 0.06 },
        });
        map!.addLayer({
          id: "zone-line",
          type: "line",
          source: "zone",
          paint: { "line-color": COLOR_SUGGESTION, "line-width": 1.5, "line-dasharray": [2, 2] },
        });
        map!.addSource("points", { type: "geojson", data: toFeatures([]) });
        map!.addLayer({
          id: "points",
          type: "circle",
          source: "points",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 4, 14, 8],
            "circle-color": ["match", ["get", "kind"], "mine", COLOR_MINE, COLOR_SUGGESTION],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#ffffff",
          },
        });
        map!.addLayer({
          id: "points-selected",
          type: "circle",
          source: "points",
          filter: ["==", ["get", "id"], ""],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 8, 14, 13],
            "circle-color": "transparent",
            "circle-stroke-width": 3,
            "circle-stroke-color": ["match", ["get", "kind"], "mine", COLOR_MINE, COLOR_SUGGESTION],
          },
        });
        map!.on("click", "points", (e) => {
          const id = e.features?.[0]?.properties?.id;
          if (typeof id === "string") setSelectedId(id);
        });
        map!.on("mouseenter", "points", () => (map!.getCanvas().style.cursor = "pointer"));
        map!.on("mouseleave", "points", () => (map!.getCanvas().style.cursor = ""));
        // Crédits repliés derrière le bouton (i) : ils prenaient beaucoup de place sur téléphone.
        map!.once("idle", () =>
          containerRef.current
            ?.querySelector(".maplibregl-ctrl-attrib")
            ?.classList.remove("maplibregl-compact-show"),
        );
        setReady(true);
      });
      map.on("moveend", () => {
        setZoom(map!.getZoom());
        setMoved(true);
      });
      mapRef.current = map;
      // En développement seulement : permet de piloter la carte depuis la console pour tester.
      if (import.meta.env.DEV) (window as unknown as { __leadMap?: MlMap }).__leadMap = map;
    });
    return () => {
      cancelled = true;
      abortRef.current?.abort();
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, [resolved]);

  // Mes entreprises : retrouvées une par une dans le registre (30 au plus).
  useEffect(() => {
    let cancelled = false;
    const names = companies
      .map((c) => c.name)
      .filter(Boolean)
      .slice(0, 30);
    (async () => {
      const found: LeadMapPoint[] = [];
      for (const name of names) {
        const p = await locateCompany(name);
        if (cancelled) return;
        if (p) found.push(p);
      }
      setMine(found);
    })();
    return () => {
      cancelled = true;
    };
  }, [companies]);

  // Points et zone de recherche → carte.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource("points") as GeoJSONSource | undefined)?.setData(toFeatures(points));
    (map.getSource("zone") as GeoJSONSource | undefined)?.setData(
      zone ? circlePolygon(zone, zone.radiusKm) : { type: "FeatureCollection", features: [] },
    );
    map.setFilter("points-selected", ["==", ["get", "id"], selectedId ?? ""]);
  }, [points, zone, selectedId, ready]);

  const searchHere = useCallback(async () => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getZoom() < MIN_SEARCH_ZOOM) {
      toast("Zoomez sur une ville pour chercher des entreprises.");
      return;
    }
    const c = map.getCenter();
    const center = { lat: c.lat, lng: c.lng, radiusKm: searchRadiusKm(map.getZoom()) };
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setZone(center);
    setMoved(false);
    setLoading(true);
    try {
      const found = await fetchCompaniesNear(center, center.radiusKm, section, controller.signal);
      setSuggestions(found);
      if (found.length === 0) toast("Aucune entreprise trouvée dans cette zone.");
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        toast.error("La recherche n'a pas abouti. Réessayez dans un instant.");
      }
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  }, [section]);

  // Nouveau secteur : on relance la recherche sur la zone déjà affichée.
  useEffect(() => {
    if (zone) void searchHere();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectorKey]);

  const flyTo = (p: { lat: number; lng: number }, z = 13) =>
    mapRef.current?.flyTo({ center: [p.lng, p.lat], zoom: Math.max(z, mapRef.current.getZoom()) });

  const locateMe = () => {
    if (!navigator.geolocation) return toast("La localisation n'est pas disponible ici.");
    navigator.geolocation.getCurrentPosition(
      (pos) => flyTo({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 12),
      () => toast("Localisation refusée."),
    );
  };

  const nearby = useMemo(() => {
    if (!selected) return [];
    return points
      .filter((p) => p.id !== selected.id)
      .map((p) => ({ p, d: distanceKm(selected, p) }))
      .sort(
        (a, b) =>
          Number(b.p.section === selected.section) - Number(a.p.section === selected.section) ||
          a.d - b.d,
      )
      .slice(0, 5);
  }, [points, selected]);

  const alreadyMine = selected
    ? selected.kind === "mine" ||
      companies.some((c) => c.name.toLowerCase() === selected.name.toLowerCase())
    : false;

  const addToMine = (p: LeadMapPoint) => {
    addCompany({
      name: p.name,
      domain: "",
      industry: p.activity,
      location: p.city,
      size: p.employees,
      revenue: "",
      employees: 0,
      intent: "warm",
    });
    toast.success(`${p.name} ajoutée à vos entreprises.`);
  };

  const askAssistant = (p: LeadMapPoint) =>
    openAssistant({
      prompt: `Analyse l'entreprise ${p.name} (SIREN ${p.siren}, ${p.activity}, ${p.city}). Est-ce un bon prospect pour moi, qui contacter et avec quel message ?`,
    });

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface">
      {/* Conteneur séparé : MapLibre impose position: relative sur son propre élément. */}
      <div className="absolute inset-0">
        <div ref={containerRef} className="h-full w-full" aria-label="Carte des entreprises" />
      </div>

      {/* Barre du haut : titre, secteurs, légende. */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col gap-2 md:right-auto md:max-w-[520px]">
        <div className="pointer-events-auto rounded-2xl border border-border bg-background/95 p-3 shadow-float backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[15px] font-semibold">Carte Lead</h1>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-full" style={{ background: COLOR_MINE }} />
                Mes entreprises
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-full" style={{ background: COLOR_SUGGESTION }} />
                Suggestions
              </span>
            </div>
          </div>
          <div className="-mx-1 mt-2 flex gap-1 overflow-x-auto px-1 pb-0.5 scrollbar-none">
            {MAP_SECTORS.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSectorKey(s.key)}
                className={cn(
                  "h-8 shrink-0 rounded-full border px-3 text-xs transition-colors",
                  s.key === sectorKey
                    ? "border-primary bg-primary/10 font-medium text-primary"
                    : "border-border text-muted-foreground hover:bg-surface",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {zoom >= MIN_SEARCH_ZOOM ? (
            <button
              type="button"
              onClick={() => void searchHere()}
              disabled={loading}
              className={cn(
                "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium shadow-float transition-colors",
                moved || !zone
                  ? "bg-foreground text-background hover:bg-primary"
                  : "border border-border bg-background text-foreground",
              )}
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Search className="size-4" />
              )}
              {loading ? "Recherche dans la zone…" : "Chercher dans cette zone"}
            </button>
          ) : (
            <p className="rounded-full border border-border bg-background/95 px-4 py-2 text-sm text-muted-foreground shadow-float">
              Zoomez sur une ville pour voir ses entreprises.
            </p>
          )}
          <button
            type="button"
            onClick={locateMe}
            aria-label="Me localiser"
            className="grid size-10 place-items-center rounded-full border border-border bg-background shadow-float transition-colors hover:bg-surface"
          >
            <Crosshair className="size-4" />
          </button>
          {zone && !loading && (
            <span className="rounded-full border border-border bg-background/95 px-3 py-2 text-xs text-muted-foreground shadow-float">
              {suggestions.length} suggestion{suggestions.length > 1 ? "s" : ""} · rayon{" "}
              {zone.radiusKm} km
            </span>
          )}
        </div>
      </div>

      {/* Fiche : à droite sur ordinateur, en bas sur téléphone. */}
      {selected && (
        <aside
          className="absolute inset-x-0 bottom-0 z-10 flex max-h-[62%] flex-col rounded-t-3xl border-t border-border bg-background shadow-float md:inset-y-3 md:left-auto md:right-3 md:max-h-none md:w-[380px] md:rounded-2xl md:border"
          aria-label={`Fiche de ${selected.name}`}
        >
          <div className="flex items-start gap-3 border-b border-border p-4">
            <span
              className="mt-1 size-3 shrink-0 rounded-full"
              style={{ background: selected.kind === "mine" ? COLOR_MINE : COLOR_SUGGESTION }}
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold leading-snug">{selected.name}</h2>
              <p className="mt-1 text-[13px] text-muted-foreground">{selected.activity}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label="Fermer la fiche"
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-surface"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
            <dl className="space-y-3 text-[13px]">
              <div>
                <dt className="text-xs text-muted-foreground">Adresse</dt>
                <dd>{selected.address || selected.city || "Non renseignée"}</dd>
              </div>
              <div className="flex gap-6">
                <div>
                  <dt className="text-xs text-muted-foreground">Effectif</dt>
                  <dd>{selected.employees}</dd>
                </div>
                {selected.category && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Catégorie</dt>
                    <dd>{selected.category}</dd>
                  </div>
                )}
                {selected.createdAt && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Créée en</dt>
                    <dd className="tabular-nums">{selected.createdAt.slice(0, 4)}</dd>
                  </div>
                )}
              </div>
              {selected.leaders.length > 0 && (
                <div>
                  <dt className="text-xs text-muted-foreground">Dirigeants</dt>
                  {selected.leaders.map((l) => (
                    <dd key={l}>{l}</dd>
                  ))}
                </div>
              )}
              <div>
                <dt className="text-xs text-muted-foreground">SIREN</dt>
                <dd className="tabular-nums">{selected.siren}</dd>
              </div>
            </dl>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => askAssistant(selected)}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-medium text-background transition-colors hover:bg-primary"
              >
                <Sparkles className="size-4" />
                Analyser avec l'assistant
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={alreadyMine}
                  onClick={() => addToMine(selected)}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border text-sm transition-colors hover:bg-surface disabled:opacity-50"
                >
                  {alreadyMine ? <Building2 className="size-4" /> : <Plus className="size-4" />}
                  {alreadyMine ? "Dans vos entreprises" : "Ajouter"}
                </button>
                <a
                  href={selected.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border text-sm transition-colors hover:bg-surface"
                >
                  <ExternalLink className="size-4" />
                  Fiche officielle
                </a>
              </div>
            </div>

            {nearby.length > 0 && (
              <section className="mt-6">
                <h3 className="text-xs font-medium text-muted-foreground">
                  À voir aussi à proximité
                </h3>
                <ul className="mt-2 divide-y divide-border">
                  {nearby.map(({ p, d }) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(p.id);
                          flyTo(p);
                        }}
                        className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:text-primary"
                      >
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: p.kind === "mine" ? COLOR_MINE : COLOR_SUGGESTION }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">{p.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {p.activity}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <p className="mt-6 text-[11px] leading-relaxed text-muted-foreground">
              Source : registre SIRENE (INSEE) et RNE. Les entreprises qui refusent la prospection
              commerciale n'apparaissent pas.
            </p>
          </div>
        </aside>
      )}
    </div>
  );
}
