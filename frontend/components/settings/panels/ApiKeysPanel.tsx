// frontend/components/settings/panels/ApiKeysPanel.tsx

import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ExternalLink,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { cn } from "@/lib/core/utils";
import {
  AI_BRANDS,
  PROVIDER_CONSOLES,
  brandsForProvider,
  getProviderLabel,
  type ApiProvider,
} from "@/components/ai-assistant/model-selector-types";
import { BrandLogo, ProviderLogo } from "@/components/ai-assistant/provider-logos";
import { useApiKeys, type SavedApiKey } from "@/hooks/use-api-keys";
import { ApiKeyDialog, PROVIDER_ORDER, type ApiKeyDialogSubmit } from "./ApiKeyDialog";
import { PanelIntro } from "./primitives";

const API_ILLUSTRATION = "/images/app/api-keys.svg";

function openConsole(provider: ApiProvider) {
  window.open(PROVIDER_CONSOLES[provider].url, "_blank", "noopener,noreferrer");
}

const glassCard = "rounded-xl border border-border bg-background/75 backdrop-blur-[3px]";

function ApiBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none sticky top-0 -z-10 h-0 select-none">
      <img
        src={API_ILLUSTRATION}
        alt=""
        draggable={false}
        className="absolute left-1/2 top-[8vh] w-[min(560px,92%)] -translate-x-1/2 opacity-[0.32] dark:opacity-[0.22] dark:invert"
      />
    </div>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center px-2 py-4 text-center md:py-8">
      <img
        src={API_ILLUSTRATION}
        alt="Illustration : un serveur, le cloud API et un ordinateur connectés entre eux"
        draggable={false}
        className="w-[min(520px,92%)] select-none"
      />
      <h3 className="mt-5 text-base font-semibold">Aucune clé API pour le moment</h3>
      <Button className="mt-5" onClick={onAdd}>
        <Plus /> Ajouter ma première clé
      </Button>

      <ul className="mt-7 flex max-w-md flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
        {PROVIDER_ORDER.map((p) => (
          <li key={p} className="inline-flex items-center gap-1.5">
            <ProviderLogo provider={p} size={14} />
            {getProviderLabel(p)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function masked(k: SavedApiKey) {
  return `•••• ${k.last4}`;
}

function KeyCard({
  apiKey,
  onReplace,
  onRevoke,
}: {
  apiKey: SavedApiKey;
  onReplace: () => void;
  onRevoke: () => void;
}) {
  const unlocked = brandsForProvider(apiKey.provider);

  return (
    <li className={cn(glassCard, "flex flex-col gap-3 p-3 sm:flex-row sm:items-center")}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <ProviderLogo provider={apiKey.provider} size={20} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{getProviderLabel(apiKey.provider)}</p>
          <p className="mt-1 font-mono text-xs text-muted-foreground">{masked(apiKey)}</p>
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            Débloque {unlocked.map((b) => b.name).join(", ")}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1 sm:justify-end">
        <Button variant="ghost" size="sm" onClick={onReplace}>
          <RefreshCw /> Remplacer
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={onRevoke}
        >
          <Trash2 /> Révoquer
        </Button>
      </div>
    </li>
  );
}

export function ApiKeysPanel({ onBack }: { onBack: () => void }) {
  const { keys, isReady, isError, reload, saveKey, revokeKeys } = useApiKeys();

  const [addOpen, setAddOpen] = useState(false);
  const [toReplace, setToReplace] = useState<SavedApiKey | null>(null);
  const [toRevoke, setToRevoke] = useState<SavedApiKey | null>(null);
  const [revokeAllOpen, setRevokeAllOpen] = useState(false);

  const isEmpty = keys.length === 0;

  const handleAdd = async (v: ApiKeyDialogSubmit) => {
    await saveKey(v.provider, v.apiKey);
    toast.success(`Clé ${getProviderLabel(v.provider)} enregistrée`);
  };

  const handleReplace = async (v: ApiKeyDialogSubmit) => {
    await saveKey(v.provider, v.apiKey);
    toast.success("Clé remplacée", {
      description: "Pensez à supprimer l'ancienne clé dans la console du fournisseur.",
    });
  };

  const confirmRevoke = async () => {
    if (!toRevoke) return;
    const provider = toRevoke.provider;
    setToRevoke(null);
    if (!(await revokeKeys([provider]))) return;
    toast.success(`Clé ${getProviderLabel(provider)} révoquée`, {
      description: "Supprimez-la aussi côté fournisseur pour l'invalider complètement.",
      action: { label: "Ouvrir la console", onClick: () => openConsole(provider) },
    });
  };

  const confirmRevokeAll = async () => {
    setRevokeAllOpen(false);
    if (await revokeKeys(keys.map((k) => k.provider))) {
      toast.success("Toutes les clés ont été révoquées");
    }
  };

  const revokeDescription = toRevoke
    ? `La clé ${getProviderLabel(toRevoke.provider)} ${masked(toRevoke)} sera effacée de votre compte. ${brandsForProvider(
        toRevoke.provider,
      )
        .map((b) => b.name)
        .join(
          ", ",
        )} ne fonctionnera plus avec votre propre compte. Pour l'invalider chez le fournisseur, supprimez-la aussi dans sa console.`
    : "";

  return (
    <div className="relative isolate min-h-[min(68vh,560px)]">
      {!isEmpty && <ApiBackdrop />}

      <div className="relative space-y-7">
        <div className="space-y-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg py-1 pr-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-3.5" /> Capacités
          </button>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <PanelIntro
                title="Mes clés API"
                description="Une clé par fournisseur, chiffrée sur nos serveurs."
              />
            </div>
            {!isEmpty && (
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <Plus /> Ajouter une clé
              </Button>
            )}
          </div>
        </div>

        {!isReady ? (
          <div role="status" className="flex flex-col items-center gap-3 py-8 text-sm">
            <p className="text-muted-foreground">
              {isError ? "Impossible de charger vos clés." : "Chargement de vos clés…"}
            </p>
            {isError && (
              <Button variant="outline" size="sm" onClick={reload}>
                Réessayer
              </Button>
            )}
          </div>
        ) : isEmpty ? (
          <EmptyState onAdd={() => setAddOpen(true)} />
        ) : (
          <>
            <section className="space-y-3">
              <div className="border-b border-border/50 pb-2">
                <h3 className="text-[11px] font-semibold">Clés enregistrées</h3>
              </div>
              <ul className="space-y-2.5">
                {keys.map((k) => (
                  <KeyCard
                    key={k.provider}
                    apiKey={k}
                    onReplace={() => setToReplace(k)}
                    onRevoke={() => setToRevoke(k)}
                  />
                ))}
              </ul>
            </section>

            <section className="space-y-3">
              <div className="border-b border-border/50 pb-2">
                <h3 className="text-[11px] font-semibold">Révocation & sécurité</h3>
              </div>
              <div className={cn(glassCard, "space-y-4 p-4")}>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    <b className="font-medium text-foreground">Révoquer</b> efface immédiatement la
                    clé de votre compte. Pour qu'elle soit aussi invalidée chez le fournisseur,
                    supprimez-la dans sa console :
                  </p>
                </div>

                <ul className="flex flex-wrap gap-2">
                  {keys.map(({ provider: p }) => (
                    <li key={p}>
                      <a
                        href={PROVIDER_CONSOLES[p].url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/80 px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:text-primary"
                      >
                        <ProviderLogo provider={p} size={14} />
                        {PROVIDER_CONSOLES[p].label}
                        <ExternalLink className="size-3 text-muted-foreground" />
                      </a>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <ShieldAlert className="size-3.5 text-destructive" />
                    Une clé compromise ? Coupez tout d'un coup.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setRevokeAllOpen(true)}
                  >
                    <Trash2 /> Tout révoquer
                  </Button>
                </div>
              </div>
            </section>
          </>
        )}

        {!isEmpty && (
          <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-2 text-[11px] text-muted-foreground">
            {AI_BRANDS.map((b) => (
              <li key={b.id} className="inline-flex items-center gap-1.5">
                <BrandLogo brand={b.id} size={14} />
                {b.name}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ApiKeyDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        mode="add"
        saved={keys}
        onSubmit={handleAdd}
      />

      <ApiKeyDialog
        open={!!toReplace}
        onOpenChange={(v) => !v && setToReplace(null)}
        mode="replace"
        target={toReplace}
        saved={keys}
        onSubmit={handleReplace}
      />

      <ConfirmDialog
        open={!!toRevoke}
        onOpenChange={(v) => !v && setToRevoke(null)}
        onConfirm={() => void confirmRevoke()}
        title={`Révoquer la clé ${toRevoke ? getProviderLabel(toRevoke.provider) : ""} ?`}
        description={revokeDescription}
        confirmLabel="Révoquer"
        cancelLabel="Annuler"
        variant="destructive"
      />

      <ConfirmDialog
        open={revokeAllOpen}
        onOpenChange={setRevokeAllOpen}
        onConfirm={() => void confirmRevokeAll()}
        title="Révoquer toutes les clés ?"
        description="Toutes vos clés API seront effacées de votre compte et l'assistant repassera sur les modèles inclus. Pensez à les supprimer aussi dans les consoles des fournisseurs."
        confirmLabel="Tout révoquer"
        cancelLabel="Annuler"
        variant="destructive"
      />
    </div>
  );
}
