// frontend/components/settings/panels/ApiKeyDialog.tsx

import { useEffect, useState } from "react";
import { ExternalLink, Eye, EyeOff, LockKeyhole } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PROVIDER_CONSOLES,
  brandsForProvider,
  getProviderLabel,
  type ApiProvider,
} from "@/components/ai-assistant/model-selector-types";
import { ProviderLogo } from "@/components/ai-assistant/provider-logos";
import type { SavedApiKey } from "@/hooks/use-api-keys";
import { API_KEY_FORMAT } from "@/lib/ai/api-key-providers";
import { LoadingButton } from "../loading-button";
import { Field, SELECT_Z, inputCls } from "./primitives";

export const PROVIDER_ORDER: ApiProvider[] = [
  "anthropic",
  "openai",
  "google",
  "perplexity",
  "deepseek",
  "mistral",
  "groq",
];

const MIN_KEY_LENGTH = 12;

export type ApiKeyDialogSubmit = {
  provider: ApiProvider;
  apiKey: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "add" | "replace";
  target?: SavedApiKey | null;
  /** Clés déjà enregistrées : une seule par fournisseur. */
  saved: SavedApiKey[];
  onSubmit: (value: ApiKeyDialogSubmit) => Promise<void>;
};

export function ApiKeyDialog({ open, onOpenChange, mode, target, saved, onSubmit }: Props) {
  const [provider, setProvider] = useState<ApiProvider>("anthropic");
  const [secret, setSecret] = useState("");
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProvider(mode === "replace" && target ? target.provider : "anthropic");
    setSecret("");
    setReveal(false);
    setError(undefined);
    setSubmitting(false);
  }, [open, mode, target]);

  const console_ = PROVIDER_CONSOLES[provider];
  const unlocked = brandsForProvider(provider);
  const overwrites = mode === "add" && saved.some((k) => k.provider === provider);

  const submit = async () => {
    const value = secret.trim();
    if (value.length < MIN_KEY_LENGTH) {
      setError("Cette clé semble trop courte. Collez-la en entier.");
      return;
    }
    if (!API_KEY_FORMAT.test(value)) {
      setError("Clé non valide : 512 caractères au plus, sans espace ni accent.");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({ provider, apiKey: value });
      onOpenChange(false);
    } catch {
      setError("La clé n'a pas pu être enregistrée. Réessayez dans un instant.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="z-[70]">
        <DialogHeader>
          <DialogTitle>
            {mode === "replace" ? "Remplacer la clé" : "Ajouter une clé API"}
          </DialogTitle>
          <DialogDescription>
            {mode === "replace"
              ? "L'ancienne clé est effacée dès l'enregistrement."
              : "Collez la clé d'un fournisseur pour utiliser ses modèles avec votre propre compte."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Field label="Fournisseur">
            {mode === "replace" ? (
              <div className="flex h-10 items-center gap-2 rounded-lg border border-border bg-surface/40 px-3 text-sm">
                <ProviderLogo provider={provider} size={16} />
                {getProviderLabel(provider)}
              </div>
            ) : (
              <Select value={provider} onValueChange={(v) => setProvider(v as ApiProvider)}>
                <SelectTrigger className="border-border bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" sideOffset={4} className={SELECT_Z}>
                  {PROVIDER_ORDER.map((p) => (
                    <SelectItem key={p} value={p}>
                      <span className="flex items-center gap-2">
                        <ProviderLogo provider={p} size={16} />
                        {getProviderLabel(p)}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>

          {unlocked.length > 0 && (
            <p className="-mt-1 text-[11px] text-muted-foreground">
              Débloque :{" "}
              <b className="font-medium text-foreground">
                {unlocked.map((b) => b.name).join(", ")}
              </b>
            </p>
          )}

          {overwrites && (
            <p className="text-xs text-muted-foreground">
              Remplace la clé {getProviderLabel(provider)} déjà enregistrée.
            </p>
          )}

          <Field label="Clé API" error={error}>
            <span className="relative block">
              <input
                type={reveal ? "text" : "password"}
                value={secret}
                onChange={(e) => {
                  setSecret(e.target.value);
                  if (error) setError(undefined);
                }}
                placeholder={console_.placeholder}
                autoComplete="off"
                spellCheck={false}
                className={`${inputCls} pr-10 font-mono`}
              />
              <button
                type="button"
                onClick={() => setReveal((v) => !v)}
                aria-label={reveal ? "Masquer la clé" : "Afficher la clé"}
                className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
              >
                {reveal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
          </Field>

          <div className="flex items-start gap-2 rounded-lg bg-surface/50 p-3 text-[11px] leading-snug text-muted-foreground">
            <LockKeyhole className="mt-px size-3.5 shrink-0 text-primary" />
            <span>
              La clé est chiffrée sur nos serveurs et n'est jamais réaffichée.{" "}
              <a
                href={console_.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                Où la trouver ? {console_.label}
                <ExternalLink className="size-3" />
              </a>
            </span>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <LoadingButton
            loading={submitting}
            loadingText="Enregistrement…"
            onClick={() => void submit()}
            disabled={!secret.trim()}
          >
            {mode === "replace" ? "Remplacer la clé" : "Ajouter la clé"}
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
