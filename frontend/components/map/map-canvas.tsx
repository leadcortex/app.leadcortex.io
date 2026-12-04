// frontend/components/map/map-canvas.tsx
// Globe MapLibre (fonds OpenFreeMap, gratuits et sans clé). MapLibre n'est
// chargé qu'à l'ouverture de la carte, pour ne pas alourdir le reste du site.

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import type {
  FilterSpecification,
  GeoJSONSource,
  Map as MlMap,
  MapGeoJSONFeature,
} from "maplibre-gl";
import {
  CONTINENT_MAX_ZOOM,
  CONTINENTS,
  FRENCH_NAME,
  LABEL_RULES,
  labelFilter,
} from "@/lib/map/map-labels";
import { circlePolygon, KIND_COLORS, type MapPoint } from "@/lib/map/map-points";
import { cn } from "@/lib/core/utils";

export type ZoneStatus = "pending" | "searching" | "done" | "failed";

export type MapZoneView = {
  id: string;
  label: string;
  lat: number;
  lon: number;
  radiusKm: number;
  status: ZoneStatus;
  count: number;
};

export type MapView = { lat: number; lon: number; zoom: number; tilted?: boolean };

export type MapCanvasHandle = {
  flyTo: (lat: number, lon: number, zoom?: number) => void;
  fitTo: (points: { lat: number; lon: number }[], maxZoom?: number) => void;
  zoomBy: (delta: number) => void;
  showWorld: () => void;
  resetNorth: () => void;
};

type Props = {
  points: MapPoint[];
  zones: MapZoneView[];
  selectedId: string | null;
  /** Position de l'utilisateur, après « Ma position ». */
  me: { lat: number; lon: number } | null;
  onSelect: (id: string | null) => void;
  onViewChange: (view: MapView) => void;
  /** Marge à laisser pour le panneau (px), pour centrer ce qui est sélectionné. */
  /** Zone couverte par les éléments posés sur la carte : le centre est calculé dans le reste. */
  padding: { left: number; bottom: number; top: number };
  className?: string;
};

const STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
const STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const START = { center: [2.4, 46.6] as [number, number], zoom: 1.6 };
/** Sur téléphone, le globe entier doit tenir en largeur. */
const worldZoom = () => (window.matchMedia("(max-width: 767px)").matches ? 0.6 : START.zoom);

const OWN_KINDS = ["prospect", "company"];

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function isDark(): boolean {
  return document.documentElement.classList.contains("dark");
}

function pointsGeoJson(points: MapPoint[]): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: points.map((p) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: { id: p.id, kind: p.kind, name: p.name },
    })),
  };
}

function meGeoJson(me: { lat: number; lon: number } | null): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: me
      ? [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [me.lon, me.lat] },
            properties: {},
          },
        ]
      : [],
  };
}

/** Fond de carte aux tons de l'app (MapLibre ne lit pas oklch). */
const PALETTE = {
  light: { land: "#f7f9f7", water: "#cbdadd", text: "#1b201d", muted: "#66706a", halo: "#fcfdfc" },
  dark: { land: "#262626", water: "#131a1d", text: "#ededed", muted: "#a6a6a6", halo: "#121212" },
};

/** Recolore le fond, garde un seul nom par lieu et remplace les noms de pays et de villes. */
function installBaseMap(map: MlMap) {
  if (map.getSource("lc-continents")) return;
  const colors = PALETTE[isDark() ? "dark" : "light"];
  let places: string | null = null;
  for (const layer of map.getStyle().layers) {
    const sourceLayer = "source-layer" in layer ? layer["source-layer"] : undefined;
    if (layer.type === "background") {
      map.setPaintProperty(layer.id, "background-color", colors.land);
    } else if (layer.type === "raster") {
      map.setLayoutProperty(layer.id, "visibility", "none");
    } else if (layer.type === "fill" && sourceLayer === "water") {
      map.setPaintProperty(layer.id, "fill-color", colors.water);
    } else if (layer.type === "symbol") {
      // Vue monde : les continents seuls, sans noms de mers.
      if (sourceLayer === "water_name") {
        const min = Math.max(layer.minzoom ?? 0, CONTINENT_MAX_ZOOM);
        map.setLayerZoomRange(layer.id, min, layer.maxzoom ?? 24);
      }
      if (sourceLayer === "place") {
        places = layer.source;
        map.setLayoutProperty(layer.id, "visibility", "none");
      } else if (JSON.stringify(layer.layout?.["text-field"] ?? "").includes("name")) {
        map.setLayoutProperty(layer.id, "text-field", FRENCH_NAME);
      }
    }
  }

  // Ajoutés du moins au plus important : MapLibre place les derniers en priorité.
  if (places) {
    for (const rule of [...LABEL_RULES].reverse()) {
      const country = rule.classes.includes("country");
      map.addLayer({
        id: `lc-place-${rule.id}`,
        type: "symbol",
        source: places,
        "source-layer": "place",
        minzoom: rule.minzoom,
        maxzoom: rule.maxzoom,
        filter: labelFilter(rule) as FilterSpecification,
        layout: {
          "text-field": FRENCH_NAME as unknown as string,
          "text-font": [country ? "Noto Sans Bold" : "Noto Sans Regular"],
          "text-size": rule.size,
          "text-max-width": 8,
          "text-padding": 12,
          "symbol-sort-key": ["coalesce", ["get", "rank"], 99],
        },
        paint: {
          "text-color": country ? colors.muted : colors.text,
          "text-halo-color": colors.halo,
          "text-halo-width": 1.5,
        },
      });
    }
  }
  map.addSource("lc-continents", {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: CONTINENTS.map((c) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [c.lon, c.lat] },
        properties: { name: c.name },
      })),
    },
  });
  map.addLayer({
    id: "lc-continents",
    type: "symbol",
    source: "lc-continents",
    maxzoom: CONTINENT_MAX_ZOOM,
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Noto Sans Bold"],
      "text-size": 13,
      "text-transform": "uppercase",
      "text-letter-spacing": 0.08,
      "text-max-width": 8,
    },
    paint: { "text-color": colors.muted, "text-halo-color": colors.halo, "text-halo-width": 1.5 },
  });
}

function zonesGeoJson(zones: MapZoneView[]): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: zones.map((z) => ({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [circlePolygon(z, z.radiusKm)] },
      properties: { id: z.id, status: z.status },
    })),
  };
}

const kindColor = [
  "match",
  ["get", "kind"],
  "prospect",
  KIND_COLORS.prospect,
  "company",
  KIND_COLORS.company,
  "suggestion",
  KIND_COLORS.suggestion,
  KIND_COLORS.ai,
] as unknown as string;

/** Ajoute (ou rajoute après un changement de fond) nos sources et calques. */
function installLayers(
  map: MlMap,
  points: MapPoint[],
  zones: MapZoneView[],
  selectedId: string | null,
  me: { lat: number; lon: number } | null,
) {
  try {
    map.setProjection({ type: "globe" });
  } catch {
    // Ancienne version sans globe : carte à plat.
  }
  installBaseMap(map);

  if (!map.getSource("lc-zones")) {
    map.addSource("lc-zones", { type: "geojson", data: zonesGeoJson(zones) });
    map.addLayer({
      id: "lc-zones-fill",
      type: "fill",
      source: "lc-zones",
      paint: {
        "fill-color": KIND_COLORS.ai,
        "fill-opacity": ["match", ["get", "status"], "searching", 0.2, "done", 0.08, 0.04],
        "fill-opacity-transition": { duration: 700 },
      },
    });
    map.addLayer({
      id: "lc-zones-line",
      type: "line",
      source: "lc-zones",
      paint: {
        "line-color": KIND_COLORS.ai,
        "line-width": 1.5,
        "line-dasharray": [2, 2],
        "line-opacity": ["match", ["get", "status"], "pending", 0.5, 0.9],
      },
    });
  }

  if (!map.getSource("lc-points")) {
    map.addSource("lc-points", {
      type: "geojson",
      data: pointsGeoJson(points),
      cluster: true,
      clusterRadius: 40,
      clusterMaxZoom: 12,
      clusterProperties: {
        own: ["+", ["case", ["in", ["get", "kind"], ["literal", OWN_KINDS]], 1, 0]],
      },
    });
    map.addLayer({
      id: "lc-clusters",
      type: "circle",
      source: "lc-points",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": ["case", [">", ["get", "own"], 0], "#10613d", "#1a8a5a"],
        "circle-radius": ["step", ["get", "point_count"], 16, 10, 20, 50, 25],
        "circle-stroke-width": 3,
        "circle-stroke-color": "#ffffff",
      },
    });
    map.addLayer({
      id: "lc-cluster-count",
      type: "symbol",
      source: "lc-points",
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Bold"],
        "text-size": 12,
        "text-allow-overlap": true,
      },
      paint: { "text-color": "#ffffff" },
    });
    map.addLayer({
      id: "lc-halo",
      type: "circle",
      source: "lc-points",
      filter: ["==", ["get", "id"], selectedId ?? ""],
      paint: {
        "circle-color": kindColor,
        "circle-opacity": 0.22,
        "circle-radius": 18,
      },
    });
    map.addLayer({
      id: "lc-points",
      type: "circle",
      source: "lc-points",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": kindColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 6, 10, 8, 15, 10],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
      },
    });
    map.addLayer({
      id: "lc-labels",
      type: "symbol",
      source: "lc-points",
      minzoom: 11,
      filter: ["!", ["has", "point_count"]],
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 12,
        "text-offset": [0, 1.2],
        "text-anchor": "top",
        "text-max-width": 10,
        "text-optional": true,
      },
      paint: {
        "text-color": PALETTE[isDark() ? "dark" : "light"].text,
        "text-halo-color": PALETTE[isDark() ? "dark" : "light"].halo,
        "text-halo-width": 1.5,
      },
    });
  }

  if (!map.getSource("lc-me")) {
    map.addSource("lc-me", { type: "geojson", data: meGeoJson(me) });
    map.addLayer({
      id: "lc-me",
      type: "circle",
      source: "lc-me",
      paint: {
        "circle-color": "#1c8cff",
        "circle-radius": 7,
        "circle-stroke-width": 3,
        "circle-stroke-color": "#ffffff",
      },
    });
  }
}

export const MapCanvas = forwardRef<MapCanvasHandle, Props>(function MapCanvas(
  { points, zones, selectedId, me, onSelect, onViewChange, padding, className },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pendingFit = useRef<{ list: { lat: number; lon: number }[]; maxZoom: number } | null>(null);
  const handleRef = useRef<MapCanvasHandle | null>(null);
  const layersReady = useRef(false);
  const latest = useRef({ points, zones, selectedId, me, onSelect, onViewChange, padding });
  latest.current = { points, zones, selectedId, me, onSelect, onViewChange, padding };

  useImperativeHandle(ref, () => handleRef.current!);
  handleRef.current ??= {
    flyTo(lat, lon, zoom) {
      const map = mapRef.current;
      if (!map) return;
      const target = {
        center: [lon, lat] as [number, number],
        zoom: Math.max(map.getZoom(), zoom ?? 12),
      };
      if (reducedMotion()) map.jumpTo(target);
      else map.flyTo({ ...target, speed: 1.4, curve: 1.5 });
    },
    fitTo(list, maxZoom = 12) {
      const map = mapRef.current;
      if (list.length === 0) return;
      // Carte pas encore prête : on cadrera dès qu'elle l'est.
      if (!map || !layersReady.current) {
        pendingFit.current = { list, maxZoom };
        return;
      }
      let [w, s, e, n] = [180, 90, -180, -90];
      for (const p of list) {
        w = Math.min(w, p.lon);
        e = Math.max(e, p.lon);
        s = Math.min(s, p.lat);
        n = Math.max(n, p.lat);
      }
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        {
          // S'ajoute à la marge des panneaux, déjà posée sur la carte.
          padding: 48,
          maxZoom,
          duration: reducedMotion() ? 0 : 1800,
        },
      );
    },
    zoomBy(delta) {
      const map = mapRef.current;
      map?.easeTo({ zoom: map.getZoom() + delta, duration: reducedMotion() ? 0 : 300 });
    },
    showWorld() {
      mapRef.current?.easeTo({
        center: START.center,
        zoom: worldZoom(),
        bearing: 0,
        pitch: 0,
        duration: reducedMotion() ? 0 : 1200,
      });
    },
    resetNorth() {
      mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: reducedMotion() ? 0 : 400 });
    },
  };

  // Création de la carte (une fois).
  useEffect(() => {
    let cancelled = false;
    let observer: MutationObserver | null = null;
    (async () => {
      try {
        const [{ default: maplibregl }] = await Promise.all([
          import("maplibre-gl"),
          import("maplibre-gl/dist/maplibre-gl.css"),
        ]);
        if (cancelled || !containerRef.current) return;
        const map = new maplibregl.Map({
          container: containerRef.current,
          style: isDark() ? STYLE_DARK : STYLE_LIGHT,
          center: START.center,
          zoom: worldZoom(),
          attributionControl: false,
          maxPitch: 60,
        });
        mapRef.current = map;
        // Sur téléphone le bas est pris par la feuille : la source passe en haut.
        map.addControl(
          new maplibregl.AttributionControl({ compact: true }),
          window.matchMedia("(max-width: 767px)").matches ? "top-right" : "bottom-right",
        );

        map.on("style.load", () => {
          const { points: p, zones: z, selectedId: s, me: m } = latest.current;
          installLayers(map, p, z, s, m);
          setReady(true);
          layersReady.current = true;
          const fit = pendingFit.current;
          if (fit) {
            pendingFit.current = null;
            window.setTimeout(() => handleRef.current?.fitTo(fit.list, fit.maxZoom), 300);
          }
        });

        const report = () => {
          const c = map.getCenter();
          latest.current.onViewChange({
            lat: c.lat,
            lon: c.lng,
            zoom: map.getZoom(),
            tilted: Math.abs(map.getBearing()) > 0.5 || map.getPitch() > 0.5,
          });
        };
        map.on("moveend", report);
        map.once("load", report);

        map.on("click", "lc-points", (e) => {
          const feature = e.features?.[0] as MapGeoJSONFeature | undefined;
          const id = feature?.properties?.id;
          if (typeof id === "string") latest.current.onSelect(id);
        });
        map.on("click", "lc-clusters", async (e) => {
          const feature = e.features?.[0] as MapGeoJSONFeature | undefined;
          const clusterId = feature?.properties?.cluster_id;
          const source = map.getSource("lc-points") as GeoJSONSource | undefined;
          if (!feature || typeof clusterId !== "number" || !source) return;
          const zoom = await source.getClusterExpansionZoom(clusterId);
          const [lon, lat] = (feature.geometry as Point).coordinates as [number, number];
          map.easeTo({ center: [lon, lat], zoom, duration: reducedMotion() ? 0 : 500 });
        });
        map.on("click", (e) => {
          const hits = map.queryRenderedFeatures(e.point, { layers: ["lc-points", "lc-clusters"] });
          if (hits.length === 0) latest.current.onSelect(null);
        });
        for (const layer of ["lc-points", "lc-clusters"]) {
          map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
        }

        // Thème clair / sombre : on change de fond, nos calques sont remis par style.load.
        let dark = isDark();
        observer = new MutationObserver(() => {
          if (isDark() === dark) return;
          dark = isDark();
          // Sans diff : style.load repart toujours et remet nos calques.
          map.setStyle(dark ? STYLE_DARK : STYLE_LIGHT, { diff: false });
        });
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["class"],
        });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      observer?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Sans animation : le centre saute d'un coup dans la zone libre.
  const { left, bottom, top } = padding;
  useEffect(() => {
    if (ready) mapRef.current?.jumpTo({ padding: { left, bottom, top, right: 0 } });
  }, [left, bottom, top, ready]);

  // Données.
  useEffect(() => {
    const source = mapRef.current?.getSource("lc-points") as GeoJSONSource | undefined;
    source?.setData(pointsGeoJson(points));
  }, [points, ready]);

  useEffect(() => {
    const source = mapRef.current?.getSource("lc-zones") as GeoJSONSource | undefined;
    source?.setData(zonesGeoJson(zones));
  }, [zones, ready]);

  useEffect(() => {
    const source = mapRef.current?.getSource("lc-me") as GeoJSONSource | undefined;
    source?.setData(meGeoJson(me));
  }, [me, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !map.getLayer("lc-halo")) return;
    map.setFilter("lc-halo", ["==", ["get", "id"], selectedId ?? ""]);
  }, [selectedId, ready]);

  // Zone en cours de recherche : elle « respire » pour montrer où l'IA cherche.
  const searching = zones.some((z) => z.status === "searching");
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !searching || reducedMotion()) return;
    let high = false;
    const timer = window.setInterval(() => {
      if (!map.getLayer("lc-zones-fill")) return;
      high = !high;
      map.setPaintProperty("lc-zones-fill", "fill-opacity", [
        "match",
        ["get", "status"],
        "searching",
        high ? 0.3 : 0.1,
        "done",
        0.08,
        0.04,
      ]);
    }, 700);
    return () => window.clearInterval(timer);
  }, [searching, ready]);

  return (
    <div
      className={cn(
        "relative size-full overflow-hidden bg-[#e8ebe9] max-md:[&_.maplibregl-ctrl-top-right]:mt-14 dark:bg-[#131a1d]",
        className,
      )}
    >
      <div ref={containerRef} className="absolute inset-0 size-full" />
      {!ready && !failed && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="size-48 animate-pulse rounded-full bg-gradient-to-br from-white/70 to-emerald-100/60 shadow-inner dark:from-neutral-700/60 dark:to-neutral-900/60 motion-reduce:animate-none" />
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 grid place-items-center p-8 text-center text-sm text-muted-foreground">
          La carte n'a pas pu se charger. Vérifie ta connexion puis recharge la page.
        </div>
      )}
    </div>
  );
});
