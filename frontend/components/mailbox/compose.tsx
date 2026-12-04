// frontend/components/mailbox/compose.tsx
// Fenêtre d'écriture : nouveau message, réponse, transfert, brouillon.

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Paperclip } from "@/components/icons";
import { AttachmentStrip, AttachmentViewer } from "./attachment-strip";
import { cn } from "@/lib/core/utils";
import { useFileDrop } from "@/hooks/use-file-drop";
import type { MailDraftFields, MailSendInput } from "@shared/types/mail-types";
import { deleteDraft, saveDraft, sendMessage } from "./mail-api";

export type ComposeState = {
  fields: MailDraftFields;
  mode: "new" | "reply" | "forward";
  sourceMessageId?: string;
  draftId?: string;
  /** Fichiers déposés sur la page avant l’ouverture. */
  files?: File[];
};

export const EMPTY_FIELDS: MailDraftFields = { to: "", cc: "", bcc: "", subject: "", body: "" };

const MAX_FILES_BYTES = 10 * 1024 * 1024;

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error(`Impossible de lire ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export function Compose({
  accountId,
  state,
  onClose,
  onDone,
}: {
  accountId: string;
  state: ComposeState;
  onClose: () => void;
  onDone: () => void;
}) {
  const [fields, setFields] = useState(state.fields);
  const [files, setFiles] = useState<File[]>(state.files ?? []);
  const [showCc, setShowCc] = useState(Boolean(state.fields.cc || state.fields.bcc));
  const [busy, setBusy] = useState(false);
  const draftId = useRef(state.draftId);
  const [viewing, setViewing] = useState<number | null>(null);
  const dirty = JSON.stringify(fields) !== JSON.stringify(state.fields) || files.length > 0;

  const set = (key: keyof MailDraftFields) => (event: { target: { value: string } }) =>
    setFields((current) => ({ ...current, [key]: event.target.value }));

  const payload = async (): Promise<MailSendInput> => ({
    accountId,
    ...fields,
    mode: state.mode,
    sourceMessageId: state.sourceMessageId,
    draftId: draftId.current,
    attachments: await Promise.all(
      files.map(async (file) => ({ name: file.name, mime: file.type, data: await toBase64(file) })),
    ),
  });

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Échec de l’envoi.");
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      await sendMessage(await payload());
      toast.success("Message envoyé.");
      onDone();
      onClose();
    });

  // Comme Gmail : fermer garde le brouillon.
  const close = () => {
    if (!dirty) return onClose();
    void run(async () => {
      draftId.current = (await saveDraft(await payload())).draftId;
      toast.success("Brouillon enregistré dans Gmail.");
      onDone();
      onClose();
    });
  };

  const discard = () =>
    run(async () => {
      if (draftId.current) {
        await deleteDraft(accountId, draftId.current);
        onDone();
      }
      onClose();
    });

  const addFiles = (list: Iterable<File>) => {
    const next = [...files, ...list];
    if (next.reduce((total, file) => total + file.size, 0) > MAX_FILES_BYTES) {
      toast.error("10 Mo de pièces jointes au maximum.");
      return;
    }
    setFiles(next);
  };

  const drop = useFileDrop({
    onDrop: addFiles,
    layer: "dialog",
    label: "dans le message",
    track: true,
  });

  const row = (key: "to" | "cc" | "bcc" | "subject", label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <span className="w-12 shrink-0 text-muted-foreground">{label}</span>
      <Input value={fields[key]} onChange={set(key)} autoFocus={key === "to" && !fields.to} />
    </label>
  );

  const stripFiles = files.map((file, index) => ({
    id: String(index),
    name: file.name,
    size: file.size,
  }));
  const resolveFile = async (id: string) => files[Number(id)] ?? null;

  // La fenêtre se retire le temps de l’aperçu : modale, elle bloquerait la visionneuse.
  if (viewing !== null && files[viewing]) {
    return (
      <AttachmentViewer
        files={stripFiles}
        index={viewing}
        onIndexChange={setViewing}
        onClose={() => setViewing(null)}
        resolve={resolveFile}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent
        {...drop.bind}
        className={cn(
          "max-h-[90dvh] max-w-2xl overflow-y-auto",
          drop.isDragging && "ring-2 ring-primary",
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {state.mode === "reply"
              ? "Répondre"
              : state.mode === "forward"
                ? "Transférer"
                : "Nouveau message"}
          </DialogTitle>
        </DialogHeader>
        <form
          className="min-w-0 space-y-3 pt-4 md:space-y-2 md:pt-0"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void send();
          }}
        >
          {row("to", "À")}
          {showCc && row("cc", "Cc")}
          {showCc && row("bcc", "Cci")}
          {row("subject", "Objet")}
          <Textarea
            aria-label="Message"
            value={fields.body}
            onChange={set("body")}
            rows={12}
            autoFocus={Boolean(fields.to)}
            onFocus={(event) => {
              if (fields.body.startsWith("\n")) event.target.setSelectionRange(0, 0);
            }}
          />
          {state.mode === "forward" && (
            <p className="text-xs text-muted-foreground">
              Les pièces jointes d’origine sont reprises.
            </p>
          )}
          <AttachmentStrip
            files={stripFiles}
            resolve={resolveFile}
            onOpen={setViewing}
            onRemove={(id) => setFiles(files.filter((_, index) => index !== Number(id)))}
          />
          <p className="hidden rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground md:block">
            {drop.isDragging ? "Déposez pour joindre" : "Glissez vos fichiers ici"}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button type="submit" disabled={busy || !(fields.to || fields.cc || fields.bcc)}>
              {busy ? "Patientez…" : "Envoyer"}
            </Button>
            <label className="cursor-pointer rounded-md p-2 hover:bg-muted" title="Joindre">
              <Paperclip className="size-4" />
              <input
                type="file"
                multiple
                className="sr-only"
                aria-label="Joindre des fichiers"
                onChange={(event) => {
                  addFiles(event.target.files ?? []);
                  event.target.value = "";
                }}
              />
            </label>
            {!showCc && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowCc(true)}>
                Cc / Cci
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              disabled={busy}
              onClick={() => void discard()}
            >
              Supprimer le brouillon
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
