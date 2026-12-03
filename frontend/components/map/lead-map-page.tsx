// frontend/components/map/lead-map-page.tsx
// Carte Lead : prospects, entreprises, suggestions par secteur et recherche IA
// sur un globe, avec un panneau latéral pour tout le détail.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAppStore } from "@/lib/state/store";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/core/utils";
import { guessDomainFromName } from "@/lib/companies/database";
import {
  buildOwnPoints,
  missingLocations,
  placeKey,
  placeToPoint,
  radiusForZoom,
  readGeoCache,
  writeGeoCache,
  type MapPoint,
  type PointKind,
} from "@/lib/map/map-points";
import {
  findNearbyCompanies,
  geocodePlaces,
  getMapContext,
  planMapSearch,
} from "@server/map/map.functions";
import {
  distanceKm,
  guessNafSection,
  isNafCode,
  type GeoPoint,
  type MapPlace,
  type NafSection,
} from "@shared/domain/map";
import { MapCanvas, type MapCanvasHandle, type MapView, type MapZoneView } from "./map-canvas";
import { MapFilters, MapTools } from "./map-controls";
import { MapPanel, type AiLogLine } from "./map-panel";

const PANEL_WIDTH = 384;

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Une erreur est survenue.";
}

function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(sas|sarl|sa|sasu|eurl|sci|inc|ltd|llc|gmbh)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function LeadMapPage() {
  const { leads, companies, addCompany, addActivity } = useAppStore();
  const isMobile = useIsMobile();
  const mapRef = useRef<MapCanvasHandle>(null);

  const [geoCache, setGeoCache] = useState(() => readGeoCache());
  const [geocoding, setGeocoding] = useState(false);
  const [view, setView] = useState<MapView>({ lat: 46.6, lon: 2.4, zoom: 1.6 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [visible, setVisible] = useState<Record<PointKind, boolean>>({
    prospect: true,
    company: true,
    suggestion: true,
    ai: true,
  });
  const [section, setSection] = useState<NafSection | null>(null);
  const [target, setTarget] = useState("");
  const [suggestions, setSuggestions] = useState<MapPlace[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [aiResults, setAiResults] = useState<MapPlace[]>([]);
  const [zones, setZones] = useState<MapZoneView[]>([]);
  const [aiLog, setAiLog] = useState<AiLogLine[]>([]);
  const [aiRunning, setAiRunning] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const [locating, setLocating] = useState(false);

  // Secteur ciblé : deviné depuis le questionnaire d'arrivée (clients idéaux, secteur).
  useEffect(() => {
    getMapContext()
      .then((ctx) => {
        setSection((current) => current ?? ctx.section);
        setTarget(ctx.target);
      })
      .catch(() => {});
  }, []);

  // Coordonnées des fiches : demandées une fois, puis gardées dans le navigateur.
  const missing = useMemo(
    () => missingLocations(leads, companies, geoCache),
    [leads, companies, geoCache],
  );
  const missingKey = missing.join("|");
  useEffect(() => {
    if (!missingKey) return;
    const places = missingKey.split("|");
    let cancelled = false;
    setGeocoding(true);
    (async () => {
      const found: Record<string, GeoPoint | null> = {};
      for (let i = 0; i < places.length && !cancelled; i += 25) {
        const batch = places.slice(i, i + 25);
        try {
          const result = await geocodePlaces({ data: { places: batch } });
          for (const place of batch) found[placeKey(place)] = result[place] ?? null;
        } catch {
          break;
        }
      }
      if (cancelled) return;
      setGeocoding(false);
      if (Object.keys(found).length === 0) return;
      setGeoCache((current) => {
        const next = { ...current, ...found };
        writeGeoCache(next);
        return next;
      });
    })();
    return () => {
      cancelled = true;
      setGeocoding(false);
    };
  }, [missingKey]);

  const ownPoints = useMemo(
    () => buildOwnPoints(leads, companies, geoCache),
    [leads, companies, geoCache],
  );

  const ownNames = useMemo(
    () => new Set(companies.map((c) => normalizeName(c.name)).filter(Boolean)),
    [companies],
  );

  const foundPoints = useMemo(() => {
    const seen = new Set<string>();
    const out: MapPoint[] = [];
    for (const [list, kind] of [
      [aiResults, "ai"],
      [suggestions, "suggestion"],
    ] as const) {
      for (const place of list) {
        if (seen.has(place.id) || ownNames.has(normalizeName(place.name))) continue;
        seen.add(place.id);
        out.push(placeToPoint(place, kind));
      }
    }
    return out;
  }, [aiResults, suggestions, ownNames]);

  const allPoints = useMemo(() => [...ownPoints, ...foundPoints], [ownPoints, foundPoints]);
  const shownPoints = useMemo(() => allPoints.filter((p) => visible[p.kind]), [allPoints, visible]);
  const counts = useMemo(() => {
    const c: Record<PointKind, number> = { prospect: 0, company: 0, suggestion: 0, ai: 0 };
    for (const p of allPoints) c[p.kind] += 1;
    return c;
  }, [allPoints]);

  const selected = useMemo(
    () => allPoints.find((p) => p.id === selectedId) ?? null,
    [allPoints, selectedId],
  );

  // Premier affichage : on part du globe et on va vers les fiches.
  const framed = useRef(false);
  useEffect(() => {
    if (framed.current || ownPoints.length === 0) return;
    framed.current = true;
    const timer = window.setTimeout(() => mapRef.current?.fitTo(ownPoints, 11), 600);
    return () => window.clearTimeout(timer);
  }, [ownPoints]);

  const padding = useMemo(
    () =>
      isMobile
        ? { left: 0, top: 56, bottom: panelOpen ? 280 : 148 }
        : { left: panelOpen ? PANEL_WIDTH + 24 : 0, top: 56, bottom: 0 },
    [isMobile, panelOpen],
  );

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id) setPanelOpen(true);
  }, []);

  // En effet, pour voler après que la carte a reçu la marge du panneau rouvert.
  const pointsRef = useRef(allPoints);
  pointsRef.current = allPoints;
  useEffect(() => {
    const point = pointsRef.current.find((p) => p.id === selectedId);
    if (point) mapRef.current?.flyTo(point.lat, point.lon, 12);
  }, [selectedId]);

  const ownList = useMemo(
    () =>
      shownPoints
        .filter((p) => p.company || p.lead)
        .sort(
          (a, b) => Number(!a.company) - Number(!b.company) || a.name.localeCompare(b.name, "fr"),
        ),
    [shownPoints],
  );

  const nearestOwn = useCallback(
    (point: { lat: number; lon: number }) => {
      let best: { point: MapPoint; km: number } | null = null;
      for (const own of ownPoints) {
        const km = distanceKm(point, own);
        if (!best || km < best.km) best = { point: own, km };
      }
      return best;
    },
    [ownPoints],
  );

  const suggestHere = useCallback(async () => {
    if (view.zoom < 6) {
      mapRef.current?.flyTo(view.lat, view.lon, 10);
      toast("Zoome sur une ville pour lancer les suggestions.");
      return;
    }
    setSuggesting(true);
    try {
      const radiusKm = radiusForZoom(view.zoom);
      const found = await findNearbyCompanies({
        data: { lat: view.lat, lon: view.lon, radiusKm, section, naf: null, page: 1 },
      });
      setSuggestions((current) => [...found, ...current].slice(0, 300));
      setVisible((v) => ({ ...v, suggestion: true }));
      toast(
        found.length
          ? `${found.length} suggestions dans cette zone`
          : "Rien trouvé ici pour ce secteur.",
      );
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSuggesting(false);
    }
  }, [view, section]);

  const similarAround = useCallback(
    async (point: MapPoint) => {
      const code = point.place?.industryCode;
      const naf = isNafCode(code) ? code : null;
      const guessed =
        (point.place?.section as NafSection | undefined) ||
        guessNafSection(point.company?.industry ?? point.lead?.industry) ||
        section;
      setSuggesting(true);
      try {
        const found = await findNearbyCompanies({
          data: {
            lat: point.lat,
            lon: point.lon,
            radiusKm: 5,
            section: naf ? null : guessed,
            naf,
            page: 1,
          },
        });
        const others = found.filter((p) => p.id !== point.id);
        setSuggestions((current) => [...others, ...current].slice(0, 300));
        setVisible((v) => ({ ...v, suggestion: true }));
        if (others.length) mapRef.current?.fitTo([point, ...others], 14);
        toast(
          others.length
            ? `${others.length} entreprises proches du même secteur`
            : "Aucune autre entreprise proche.",
        );
      } catch (error) {
        toast.error(errorText(error));
      } finally {
        setSuggesting(false);
      }
    },
    [section],
  );

  const addToCompanies = useCallback(
    (place: MapPlace) => {
      const location = place.city
        ? `${place.city}${place.postalCode ? ` (${place.postalCode})` : ""}`
        : place.address;
      addCompany({
        name: place.name,
        domain: guessDomainFromName(place.name) ?? "",
        industry: place.industry,
        location: location || "—",
        size: place.size,
        revenue: "—",
        employees: 0,
        intent: "warm",
        saved: true,
        description: place.address ? `Adresse : ${place.address}` : undefined,
      });
      // La position est déjà connue : pas besoin de la redemander.
      if (location) {
        setGeoCache((current) => {
          const next = {
            ...current,
            [placeKey(location)]: { lat: place.lat, lon: place.lon, label: location },
          };
          writeGeoCache(next);
          return next;
        });
      }
      addActivity?.("Entreprise ajoutée depuis la carte", `${place.name} (SIREN ${place.siren})`);
      toast.success(`${place.name} ajoutée à tes entreprises`);
      setSelectedId(null);
    },
    [addCompany, addActivity],
  );

  const runAi = useCallback(
    async (instruction: string) => {
      const log = (line: AiLogLine) => setAiLog((current) => [...current, line]);
      setAiRunning(true);
      setAiLog([{ id: "start", text: `« ${instruction} »`, tone: "muted" }]);
      setZones([]);
      setSelectedId(null);
      setPanelOpen(true);
      try {
        log({ id: "plan", text: "Je prépare les zones de recherche…", tone: "working" });
        const plan = await planMapSearch({
          data: { instruction, center: view.zoom >= 5 ? { lat: view.lat, lon: view.lon } : null },
        });
        if (plan.zones.length === 0) {
          log({
            id: "none",
            text: "Je n'ai trouvé aucun lieu dans ta demande. Cite une ville ou zoome sur la carte.",
            tone: "error",
          });
          return;
        }
        log({ id: "summary", text: plan.summary, tone: "default" });
        if (!plan.usedAi) {
          log({
            id: "no-ai",
            text: "Sans clé IA, la demande est lue par mots-clés. Ajoute une clé dans Paramètres pour une lecture plus fine.",
            tone: "muted",
          });
        }
        const views: MapZoneView[] = plan.zones.map((z, i) => ({
          id: `zone-${i}`,
          label: z.label,
          lat: z.lat,
          lon: z.lon,
          radiusKm: z.radiusKm,
          status: "pending",
          count: 0,
        }));
        setZones(views);
        mapRef.current?.fitTo(
          views.flatMap((z) => [
            { lat: z.lat + z.radiusKm / 111, lon: z.lon },
            { lat: z.lat - z.radiusKm / 111, lon: z.lon },
          ]),
          12,
        );

        let total = 0;
        for (const zone of views) {
          setZones((current) =>
            current.map((z) => (z.id === zone.id ? { ...z, status: "searching" } : z)),
          );
          log({
            id: `${zone.id}-go`,
            text: `Je cherche autour de ${zone.label} (${zone.radiusKm} km)…`,
            tone: "working",
          });
          try {
            const found = await findNearbyCompanies({
              data: {
                lat: zone.lat,
                lon: zone.lon,
                radiusKm: zone.radiusKm,
                section: plan.naf ? null : plan.section,
                naf: plan.naf,
                page: 1,
              },
            });
            total += found.length;
            setAiResults((current) => [...found, ...current].slice(0, 400));
            setZones((current) =>
              current.map((z) =>
                z.id === zone.id ? { ...z, status: "done", count: found.length } : z,
              ),
            );
            log({
              id: `${zone.id}-ok`,
              text: `${found.length} entreprises à ${zone.label}`,
              tone: "done",
            });
          } catch (error) {
            setZones((current) =>
              current.map((z) => (z.id === zone.id ? { ...z, status: "failed" } : z)),
            );
            log({ id: `${zone.id}-ko`, text: errorText(error), tone: "error" });
          }
        }
        setVisible((v) => ({ ...v, ai: true }));
        log({
          id: "end",
          text: total
            ? `Terminé : ${total} entreprises en vert sur la carte.`
            : "Terminé, sans résultat.",
          tone: "done",
        });
      } catch (error) {
        log({ id: "fail", text: errorText(error), tone: "error" });
      } finally {
        setAiRunning(false);
      }
    },
    [view],
  );

  const clearFound = useCallback(() => {
    setSuggestions([]);
    setAiResults([]);
    setZones([]);
    setAiLog([]);
    setSelectedId((id) => id && (id.startsWith("sirene:") ? null : id));
  }, []);

  // Le navigateur demande la permission au premier clic.
  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      toast.error("Ce navigateur ne donne pas la position.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const here = { lat: coords.latitude, lon: coords.longitude };
        setLocating(false);
        setMe(here);
        mapRef.current?.flyTo(here.lat, here.lon, 11);
      },
      (error) => {
        setLocating(false);
        toast.error(
          error.code === error.PERMISSION_DENIED
            ? "Position refusée. Autorise-la dans ton navigateur."
            : "Position introuvable pour le moment.",
        );
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  }, []);

  const resultList = useMemo(() => {
    return foundPoints
      .filter((p) => visible[p.kind])
      .map((p) => ({ point: p, km: distanceKm(view, p) }))
      .sort((a, b) => a.km - b.km)
      .slice(0, 60);
  }, [foundPoints, visible, view]);

  const linkedLeads = useMemo(() => {
    const company = selected?.company;
    if (!company) return [];
    const name = company.name.trim().toLowerCase();
    return leads.filter((l) => l.company.trim().toLowerCase() === name);
  }, [selected, leads]);

  const unplaced = leads.length + companies.length - ownPoints.length;

  const tools = (
    <MapTools
      onZoom={(delta) => mapRef.current?.zoomBy(delta)}
      onFitOwn={() => mapRef.current?.fitTo(ownPoints, 11)}
      canFitOwn={ownPoints.length > 0}
      onWorld={() => mapRef.current?.showWorld()}
      onLocate={locate}
      locating={locating}
      tilted={view.tilted ?? false}
      onResetNorth={() => mapRef.current?.resetNorth()}
    />
  );

  return (
    <div className="relative h-full min-h-0 w-full">
      <MapCanvas
        ref={mapRef}
        points={shownPoints}
        zones={zones}
        selectedId={selectedId}
        me={me}
        onSelect={select}
        onViewChange={setView}
        padding={padding}
      />
      <MapFilters
        counts={counts}
        visible={visible}
        onToggle={(kind) => setVisible((v) => ({ ...v, [kind]: !v[kind] }))}
        className={cn(
          "absolute left-1 right-1 top-1 z-10 md:right-2 md:top-2",
          panelOpen ? "md:left-[404px]" : "md:left-2",
        )}
      />
      {!isMobile && <div className="absolute bottom-10 right-3 z-10">{tools}</div>}
      <MapPanel
        tools={tools}
        isMobile={isMobile}
        open={panelOpen}
        onOpenChange={setPanelOpen}
        width={PANEL_WIDTH}
        section={section}
        target={target}
        onSectionChange={setSection}
        onSuggest={suggestHere}
        suggesting={suggesting}
        canSuggest={view.zoom >= 6}
        onRunAi={runAi}
        aiRunning={aiRunning}
        aiLog={aiLog}
        zones={zones}
        results={resultList}
        own={ownList}
        onSelect={select}
        onClear={clearFound}
        selected={selected}
        linkedLeads={linkedLeads}
        nearestOwn={selected && !selected.lead && !selected.company ? nearestOwn(selected) : null}
        onBack={() => setSelectedId(null)}
        onAdd={addToCompanies}
        onSimilar={similarAround}
        geocoding={geocoding}
        unplaced={Math.max(0, unplaced)}
        hasOwn={leads.length + companies.length > 0}
      />
    </div>
  );
}
