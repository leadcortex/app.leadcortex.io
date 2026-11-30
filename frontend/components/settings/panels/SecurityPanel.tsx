// frontend/components/settings/panels/SecurityPanel.tsx

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, ShieldCheck } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { cn } from "@/lib/core/utils";
import { useUserSetting } from "@/lib/settings/user-setting";
import {
  listMySessions,
  revokeMySession,
  revokeOtherSessions,
  type SessionDto,
} from "@server/account/sessions.functions";
import { PanelIntro, PanelGroup, SettingsCard, Row } from "./primitives";

// Partage des données : désactivé par défaut (consentement explicite, RGPD).
const DATA_DEFAULTS = { locationMetadata: false, improveModels: false };

const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "Appareil inconnu";
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Navigateur";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

export function SecurityPanel() {
  const [dataPrefs, setDataPrefs] = useUserSetting("data-sharing", DATA_DEFAULTS);
  const [sessions, setSessions] = useState<SessionDto[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [toRevoke, setToRevoke] = useState<SessionDto | null>(null);
  const [revokeOthersOpen, setRevokeOthersOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setSessions(await listMySessions());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmRevoke = async () => {
    if (!toRevoke) return;
    const target = toRevoke;
    setToRevoke(null);
    try {
      await revokeMySession({ data: { id: target.id } });
      toast.success("Session révoquée");
    } catch {
      toast.error("Impossible de révoquer cette session.");
    }
    void load();
  };

  const confirmRevokeOthers = async () => {
    setRevokeOthersOpen(false);
    try {
      await revokeOtherSessions();
      toast.success("Les autres appareils ont été déconnectés");
    } catch {
      toast.error("Impossible de déconnecter les autres appareils.");
    }
    void load();
  };

  const others = sessions?.filter((s) => !s.current) ?? [];

  return (
    <div className="space-y-8">
      <PanelIntro
        icon={ShieldCheck}
        title="Sécurité"
        description="Contrôlez les accès à votre espace et l'usage de vos données."
      />

      <PanelGroup label="Authentification">
        <SettingsCard
          title="Protection du compte"
          description="Vous vous connectez avec votre compte Google."
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              La validation en deux étapes se règle dans votre compte Google : elle protège alors
              aussi votre accès à LeadCortex.
            </p>
            <a
              href="https://myaccount.google.com/signinoptions/two-step-verification"
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Ouvrir les réglages Google <ExternalLink className="size-3" />
            </a>
          </div>
        </SettingsCard>
      </PanelGroup>

      <PanelGroup label="Données">
        <SettingsCard
          title="Préférences de données"
          description="Contrôlez l'usage qui est fait de vos données."
        >
          <div className="divide-y divide-border">
            <Row
              title="Métadonnées de localisation"
              description="Utiliser la localisation approximative pour améliorer les résultats."
            >
              <Switch
                checked={dataPrefs.locationMetadata}
                onCheckedChange={(v) => setDataPrefs((cur) => ({ ...cur, locationMetadata: v }))}
                aria-label="Utiliser les métadonnées de localisation"
              />
            </Row>
            <Row
              title="Contribuer à l'amélioration des modèles"
              description="Autoriser l'usage anonymisé pour entraîner les modèles."
            >
              <Switch
                checked={dataPrefs.improveModels}
                onCheckedChange={(v) => setDataPrefs((cur) => ({ ...cur, improveModels: v }))}
                aria-label="Contribuer à l'amélioration des modèles"
              />
            </Row>
          </div>
        </SettingsCard>
      </PanelGroup>

      <PanelGroup label="Sessions actives">
        <SettingsCard
          title="Appareils connectés"
          description="Révoquez un accès si vous ne reconnaissez pas une session."
        >
          {loadError ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              Impossible de charger vos sessions.{" "}
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => void load()}
              >
                Réessayer
              </button>
            </p>
          ) : !sessions ? (
            <p className="py-4 text-center text-xs text-muted-foreground">Chargement…</p>
          ) : sessions.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              Aucune autre session ouverte.
            </p>
          ) : (
            <ul className="space-y-2">
              {sessions.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-lg",
                        s.current
                          ? "bg-success/10 text-success"
                          : "bg-surface text-muted-foreground",
                      )}
                    >
                      <ShieldCheck className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{describeDevice(s.userAgent)}</p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {s.current ? "Session actuelle · " : ""}Connexion le{" "}
                        {dateTimeFmt.format(s.createdAt)}
                      </p>
                    </div>
                  </div>
                  {s.current ? (
                    <span className="shrink-0 text-[10px] font-medium text-success">Active</span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setToRevoke(s)}
                    >
                      Révoquer
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <div className="mt-3 flex justify-end">
              <Button
                variant="outline"
                size="sm"
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setRevokeOthersOpen(true)}
              >
                Déconnecter les autres appareils
              </Button>
            </div>
          )}
        </SettingsCard>
      </PanelGroup>

      <ConfirmDialog
        open={!!toRevoke}
        onOpenChange={(v) => !v && setToRevoke(null)}
        onConfirm={() => void confirmRevoke()}
        title="Révoquer cette session ?"
        description={`L'appareil « ${toRevoke ? describeDevice(toRevoke.userAgent) : ""} » devra se reconnecter à sa prochaine utilisation.`}
        confirmLabel="Révoquer"
        cancelLabel="Annuler"
        variant="destructive"
      />

      <ConfirmDialog
        open={revokeOthersOpen}
        onOpenChange={setRevokeOthersOpen}
        onConfirm={() => void confirmRevokeOthers()}
        title="Déconnecter les autres appareils ?"
        description="Toutes vos sessions seront fermées, sauf celle de cet appareil."
        confirmLabel="Déconnecter"
        cancelLabel="Annuler"
        variant="destructive"
      />
    </div>
  );
}
