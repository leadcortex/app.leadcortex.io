// frontend/components/map/map-canvas.tsx
// Globe MapLibre (fonds OpenFreeMap, gratuits et sans clé). MapLibre n'est
// chargé qu'à l'ouverture de la carte, pour ne pas alourdir le reste du site.

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import type { GeoJSONSource, Map as MlMap, MapGeoJSONFeature } from "maplibre-gl";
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

export type MapView = { lat: number; lon: number; zoom: number };

export type MapCanvasHandle = {
  flyTo: (lat: number, lon: number, zoom?: number) => void;
  fitTo: (points: { lat: number; lon: number }[], maxZoom?: number) => void;
};

type Props = {
  points: MapPoint[];
  zones: MapZoneView[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onViewChange: (view: MapView) => void;
  /** Marge à laisser pour le panneau (px), pour centrer ce qui est sélectionné. */
  padding: { left: number; bottom: number };
  className?: string;
};

const STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
const STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const START = { center: [2.4, 46.6] as [number, number], zoom: 1.6 };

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
) {
  try {
    map.setProjection({ type: "globe" });
  } catch {
    // Ancienne version sans globe : carte à plat.
  }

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
        "circle-color": ["case", [">", ["get", "own"], 0], "#24304d", KIND_COLORS.suggestion],
        "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 50, 23],
        "circle-stroke-width": 2,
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
        "circle-radius": 16,
      },
    });
    map.addLayer({
      id: "lc-points",
      type: "circle",
      source: "lc-points",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": kindColor,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 4.5, 10, 6.5, 15, 8],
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
        "text-color": isDark() ? "#e7eaf2" : "#1d2333",
        "text-halo-color": isDark() ? "#11151f" : "#ffffff",
        "text-halo-width": 1.5,
      },
    });
  }
}

export const MapCanvas = forwardRef<MapCanvasHandle, Props>(function MapCanvas(
  { points, zones, selectedId, onSelect, onViewChange, padding, className },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pendingFit = useRef<{ list: { lat: number; lon: number }[]; maxZoom: number } | null>(null);
  const handleRef = useRef<MapCanvasHandle | null>(null);
  const layersReady = useRef(false);
  const latest = useRef({ points, zones, selectedId, onSelect, onViewChange, padding });
  latest.current = { points, zones, selectedId, onSelect, onViewChange, padding };

  useImperativeHandle(ref, () => handleRef.current!);
  handleRef.current ??= {
    flyTo(lat, lon, zoom) {
      const map = mapRef.current;
      if (!map) return;
      const { left, bottom } = latest.current.padding;
      const target = {
        center: [lon, lat] as [number, number],
        zoom: Math.max(map.getZoom(), zoom ?? 12),
        padding: { left, bottom, top: 0, right: 0 },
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
      const { left, bottom } = latest.current.padding;
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        {
          padding: { left: left + 48, bottom: bottom + 48, top: 64, right: 64 },
          maxZoom,
          duration: reducedMotion() ? 0 : 1800,
        },
      );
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
          zoom: START.zoom,
          attributionControl: { compact: true },
          maxPitch: 60,
        });
        mapRef.current = map;
        map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
        map.addControl(
          new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: false } }),
          "top-right",
        );

        map.on("style.load", () => {
          const { points: p, zones: z, selectedId: s } = latest.current;
          installLayers(map, p, z, s);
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
          latest.current.onViewChange({ lat: c.lat, lon: c.lng, zoom: map.getZoom() });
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
          map.setStyle(dark ? STYLE_DARK : STYLE_LIGHT);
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
      className={cn("relative size-full overflow-hidden bg-[#dfe7ef] dark:bg-[#0d1220]", className)}
    >
      <div ref={containerRef} className="absolute inset-0 size-full" />
      {!ready && !failed && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="size-48 animate-pulse rounded-full bg-gradient-to-br from-white/70 to-sky-200/60 shadow-inner dark:from-slate-700/60 dark:to-slate-900/60 motion-reduce:animate-none" />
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
