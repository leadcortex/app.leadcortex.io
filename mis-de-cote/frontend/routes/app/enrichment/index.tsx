// frontend/routes/app/enrichment/index.tsx

import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Wand2 } from "@/components/icons";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import { EnrichmentSkeleton } from "@/components/skeletons";
import { EmptyState } from "@/components/common/empty-state";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { cn } from "@/lib/core/utils";
import { useAppStore } from "@/lib/state/store";

import {
  DEFAULT_CREDITS_TOTAL,
  DEFAULT_CREDITS_USED,
  DEFAULT_PROVIDERS,
  type EnrichmentJob,
  type EnrichmentProvider,
} from "@/lib/enrichment/mock";
import { aggregateCoverage, aggregateKpis } from "@/lib/enrichment/metrics";
import {
  fetchJobs,
  fetchProviders,
  fetchWallet,
  rechargeCreditsApi,
  reorderProvidersApi,
  updateProviderApi,
} from "@/lib/enrichment/api";

import { FieldCoverage } from "@/components/enrichment/field-coverage";
import { EnrichmentLog } from "@/components/enrichment/enrichment-log";
import { CreditsWallet } from "@/components/enrichment/credits-wallet";
import { EnrichLauncher, type LaunchField } from "@/components/enrichment/enrich-launcher";
import { AvailableSources, SourceList } from "@/components/enrichment/source-list";
import { ProviderActivateDialog } from "@/components/enrichment/provider-activate-dialog";

export const Route = createFileRoute("/app/enrichment/")({
  head: () => ({
    meta: [
      { title: "Enrichissement · LeadCortex" },
      {
        name: "description",
        content:
          "Enrichissement en cascade avec Apollo, Hunter, Dropcontact et Kaspr. Un crédit n'est débité que si une source trouve.",
      },
      { property: "og:title", content: "Enrichissement · LeadCortex" },
      {
        property: "og:description",
        content: "Vous ne payez que les données trouvées.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  pendingComponent: () => <EnrichmentSkeleton />,
  component: EnrichmentPage,
});

type Range = "7j" | "30j" | "90j";

function EnrichmentPage() {
  const [providers, setProviders] = useState<EnrichmentProvider[]>(DEFAULT_PROVIDERS);
  const [jobs, setJobs] = useState<EnrichmentJob[]>([]);
  const [range, setRange] = useState<Range>("30j");
  const [statusFilter, setStatusFilter] = useState<"all" | "success" | "failed">("all");
  const [wallet, setWallet] = useState({
    total: DEFAULT_CREDITS_TOTAL,
    used: DEFAULT_CREDITS_USED,
  });

  const [activateOpen, setActivateOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<EnrichmentProvider | null>(null);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const { leads, updateLead, addActivity } = useAppStore();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, w] = await Promise.all([fetchProviders(), fetchWallet()]);
        if (cancelled) return;
        setProviders(p);
        setWallet(w);
      } catch (err) {
        toast.error("Impossible de charger les sources");
        console.error(err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingJobs(true);
    (async () => {
      try {
        const list = await fetchJobs({ range, status: statusFilter });
        if (!cancelled) setJobs(list);
      } catch (err) {
        toast.error("Impossible de charger l'historique");
        console.error(err);
      } finally {
        if (!cancelled) setLoadingJobs(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [range, statusFilter]);

  const connected = useMemo(
    () => providers.filter((p) => p.status === "connected").sort((a, b) => a.priority - b.priority),
    [providers],
  );
  const plugged = useMemo(
    () =>
      providers
        .filter((p) => p.status === "connected" || p.status === "paused" || p.status === "error")
        .sort((a, b) => a.priority - b.priority),
    [providers],
  );
  const available = useMemo(
    () => providers.filter((p) => p.status === "available").sort((a, b) => a.priority - b.priority),
    [providers],
  );
  const coverage = useMemo(() => aggregateCoverage(providers), [providers]);
  const kpis = useMemo(() => aggregateKpis(providers, jobs), [providers, jobs]);

  const hasAnyActive = connected.length > 0;

  const toggleProvider = useCallback(
    async (id: string) => {
      const current = providers.find((p) => p.id === id);
      if (!current) return;
      const nextStatus =
        current.status === "connected"
          ? "paused"
          : current.status === "paused"
            ? "connected"
            : "connected";

      setProviders((prev) => prev.map((p) => (p.id === id ? { ...p, status: nextStatus } : p)));

      try {
        await updateProviderApi(id, { status: nextStatus });
        toast.success(
          nextStatus === "connected" ? `${current.name} activée` : `${current.name} en pause`,
        );
      } catch {
        setProviders((prev) =>
          prev.map((p) => (p.id === id ? { ...p, status: current.status } : p)),
        );
        toast.error("Échec de la mise à jour");
      }
    },
    [providers],
  );

  const activateMany = useCallback(
    async (ids: string[]) => {
      setProviders((prev) =>
        prev.map((p) => (ids.includes(p.id) ? { ...p, status: "connected" } : p)),
      );

      try {
        await Promise.all(ids.map((id) => updateProviderApi(id, { status: "connected" })));
        await reorderProvidersApi(providers.map((p) => p.id));
        toast.success(
          `${ids.length} source${ids.length > 1 ? "s" : ""} activée${ids.length > 1 ? "s" : ""}`,
        );
      } catch {
        toast.error("Échec de l'activation");
      }
    },
    [providers],
  );

  const removeProvider = useCallback(async (provider: EnrichmentProvider) => {
    setProviders((prev) => prev.filter((p) => p.id !== provider.id));
    try {
      await updateProviderApi(provider.id, { status: "available" });
      toast.success(`${provider.name} retirée`);
    } catch {
      setProviders((prev) => [...prev, provider]);
      toast.error("Échec de la suppression");
    }
  }, []);

  const moveProvider = useCallback(
    async (id: string, direction: -1 | 1) => {
      const order = plugged.map((p) => p.id);
      const from = order.indexOf(id);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= order.length) return;
      [order[from], order[to]] = [order[to]!, order[from]!];
      const previous = providers;
      setProviders((prev) =>
        prev.map((p) => (order.includes(p.id) ? { ...p, priority: order.indexOf(p.id) + 1 } : p)),
      );
      try {
        await reorderProvidersApi(order);
      } catch {
        setProviders(previous);
        toast.error("Échec du changement d'ordre");
      }
    },
    [plugged, providers],
  );

  const launch = useCallback(
    (leadIds: string[], fields: LaunchField[]) => {
      leadIds.forEach((id) => updateLead(id, { status: "enriching" }));
      const n = leadIds.length;
      addActivity(
        "Enrichissement lancé",
        `${n} prospect${n > 1 ? "s" : ""} · ${fields.join(", ")}`,
      );
      toast.success(`Enrichissement lancé pour ${n} prospect${n > 1 ? "s" : ""}`);
    },
    [updateLead, addActivity],
  );

  const recharge = useCallback(async () => {
    try {
      const res = await rechargeCreditsApi(200);
      setWallet((w) => ({ ...w, total: res.total }));
      toast.success("+200 crédits ajoutés");
    } catch {
      toast.error("Échec du rechargement");
    }
  }, []);

  const statsLine = `${kpis.matchRate.toFixed(0)} % des recherches aboutissent · ${kpis.totalCredits.toLocaleString("fr-FR")} crédits utilisés sur ${range}`;
  const creditsLeft = Math.max(0, wallet.total - wallet.used);

  if (!hasAnyActive) {
    return (
      <div className="mx-auto w-full max-w-5xl pb-10">
        <Header onActivate={() => setActivateOpen(true)} hasProviders={providers.length > 0} />

        <EmptyState
          icon={Wand2}
          title="Aucune source activée"
          description="Activez une source pour trouver les e-mails, téléphones et profils LinkedIn de vos prospects."
          action={{
            label: "Activer une source",
            onClick: () => setActivateOpen(true),
            icon: Plus,
          }}
        />

        {available.length > 0 && (
          <section className="mt-8 md:mt-12">
            <h2 className="mb-2 text-base font-semibold">Sources disponibles</h2>
            <div>
              <AvailableSources sources={available} onActivate={(id) => void activateMany([id])} />
            </div>
          </section>
        )}

        <ProviderActivateDialog
          open={activateOpen}
          onOpenChange={setActivateOpen}
          providers={available.length > 0 ? available : providers}
          onActivate={activateMany}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] pb-10">
      <Header onActivate={() => setActivateOpen(true)} hasProviders description={statsLine} />

      <div className="mt-6 flex flex-wrap items-start gap-x-12 gap-y-8">
        <div className="min-w-0 flex-[999_1_34rem] space-y-10">
          <EnrichLauncher
            leads={leads}
            providers={providers}
            creditsLeft={creditsLeft}
            onLaunch={launch}
          />

          <section>
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Ordre des sources</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Interrogées de haut en bas. Si une source ne trouve rien, la suivante prend le
                  relais.
                </p>
              </div>
            </div>
            <SourceList
              sources={plugged}
              onToggle={(id) => void toggleProvider(id)}
              onMove={(id, d) => void moveProvider(id, d)}
              onRemove={setConfirmRemove}
            />
            {available.length > 0 && (
              <div className="mt-6">
                <h3 className="text-sm font-semibold">À ajouter</h3>
                <AvailableSources
                  sources={available}
                  onActivate={(id) => void activateMany([id])}
                />
              </div>
            )}
          </section>

          <section>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Historique</h2>
              <div className="flex flex-wrap items-center gap-2">
                <RangeToggle value={range} onChange={setRange} />
                <StatusFilter value={statusFilter} onChange={setStatusFilter} />
              </div>
            </div>
            {loadingJobs ? (
              <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <RefreshCw className="size-4 animate-spin" /> Chargement…
              </p>
            ) : (
              <EnrichmentLog jobs={jobs} />
            )}
          </section>
        </div>

        <aside className="space-y-6 min-w-0 flex-[1_1_18rem] self-start @container lg:sticky lg:top-4">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold">Crédits</h2>
            <CreditsWallet total={wallet.total} used={wallet.used} onRecharge={recharge} />
          </section>
          <section className="space-y-3 border-t border-border pt-6">
            <h2 className="text-sm font-semibold">Ce que vos sources trouvent</h2>
            <FieldCoverage providers={providers} coverage={coverage} />
          </section>
        </aside>
      </div>

      <ProviderActivateDialog
        open={activateOpen}
        onOpenChange={setActivateOpen}
        providers={providers.filter((p) => p.status !== "connected")}
        onActivate={activateMany}
      />

      <ConfirmDialog
        open={!!confirmRemove}
        onOpenChange={(v) => !v && setConfirmRemove(null)}
        onConfirm={() => {
          if (confirmRemove) void removeProvider(confirmRemove);
          setConfirmRemove(null);
        }}
        title={`Retirer ${confirmRemove?.name ?? ""} ?`}
        description="Vous pourrez la réactiver plus tard depuis les sources disponibles."
        confirmLabel="Retirer"
        cancelLabel="Annuler"
        variant="destructive"
      />
    </div>
  );
}

function Header({
  onActivate,
  hasProviders,
  description = "Les sources sont interrogées dans l'ordre. Un crédit n'est débité que si l'une d'elles trouve.",
}: {
  onActivate: () => void;
  hasProviders: boolean;
  description?: string;
}) {
  return (
    <PageHeader
      eyebrow="Enrichissement"
      title="Complétez vos fiches."
      description={description}
      actions={
        <Button variant={hasProviders ? "outline" : "default"} onClick={onActivate}>
          <Plus />
          {hasProviders ? "Ajouter une source" : "Activer une source"}
        </Button>
      }
    />
  );
}

function RangeToggle({ value, onChange }: { value: Range; onChange: (v: Range) => void }) {
  const opts: Range[] = ["7j", "30j", "90j"];
  return (
    <div className="inline-flex items-center rounded-lg border border-border bg-surface/40 p-0.5">
      {opts.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-colors",
            value === o
              ? "bg-background text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

function StatusFilter({
  value,
  onChange,
}: {
  value: "all" | "success" | "failed";
  onChange: (v: "all" | "success" | "failed") => void;
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-border bg-surface/40 p-0.5">
      {(["all", "success", "failed"] as const).map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onChange(s)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
            value === s
              ? "bg-background text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {s === "all" ? "Tous" : s === "success" ? "Succès" : "Échecs"}
        </button>
      ))}
    </div>
  );
}
