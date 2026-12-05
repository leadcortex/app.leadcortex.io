// frontend/components/agent/agent-composer.tsx
// Champ de l'agent : texte, fichiers et images par la même entrée, choix du modèle.

import { useRef, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";

import { ArrowUp, Plus } from "@/components/icons";
import type { AssistantAttachment } from "@/components/ai-assistant/assistant-engine";
import { AttachmentPillRow } from "@/components/ai-assistant/attachment-pill";
import { ModelMenu } from "@/components/ai-assistant/model-menu";
import type { ModelConfig } from "@/components/ai-assistant/model-selector-types";
import { fileFamily, sniffIsText } from "@/lib/ai/file-support";
import { MAX_AGENT_FILES } from "@shared/domain/agent";
import { fileMediaType, sizeRefusal } from "@shared/domain/attachments";

export type AgentFile = AssistantAttachment & { file: File; readable: boolean };

let fileId = 0;

async function toAgentFile(file: File): Promise<AgentFile> {
  const isText = await sniffIsText(file).catch(() => false);
  const image = file.type.startsWith("image/");
  const type = await fileMediaType(file).catch(() => null);
  return {
    id: `agent-file-${++fileId}`,
    name: file.name,
    size: file.size,
    kind: image ? "image" : "document",
    ...(image ? { url: URL.createObjectURL(file) } : {}),
    file,
    readable:
      fileFamily(file.name, file.type, isText) === "text" ||
      (!!type && !sizeRefusal(type, file.size, 0)),
  };
}

export function addAgentFiles(
  incoming: File[],
  current: AgentFile[],
  setFiles: Dispatch<SetStateAction<AgentFile[]>>,
) {
  const room = Math.max(0, MAX_AGENT_FILES - current.length);
  if (incoming.length > room) toast.info(`${MAX_AGENT_FILES} fichiers au maximum.`);
  void Promise.all(incoming.slice(0, room).map(toAgentFile)).then((added) =>
    setFiles((all) => [...all, ...added].slice(0, MAX_AGENT_FILES)),
  );
}

export function AgentComposer({
  text,
  onText,
  files,
  setFiles,
  onSend,
  onStop,
  running,
  onOpenFile,
  config,
  onConfig,
  inputRef,
}: {
  text: string;
  onText: (value: string) => void;
  files: AgentFile[];
  setFiles: Dispatch<SetStateAction<AgentFile[]>>;
  onSend: () => void;
  onStop: () => void;
  running: boolean;
  onOpenFile: (files: AgentFile[], index: number) => void;
  config: ModelConfig;
  onConfig: (next: ModelConfig) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const ready = !running && (text.trim().length >= 3 || files.length > 0);
  const add = (list: File[]) => addAgentFiles(list, files, setFiles);

  return (
    <div className="shrink-0 p-3">
      <div className="rounded-xl border border-border bg-background focus-within:border-primary">
        {files.length > 0 && (
          <div className="border-b border-border p-2">
            <AttachmentPillRow
              attachments={files}
              variant="input"
              align="start"
              errors={Object.fromEntries(
                files
                  .filter((f) => !f.readable)
                  .map((f) => [
                    f.id,
                    {
                      label: "Pas encore lu",
                      reason:
                        "L'agent lit le texte, les images (3,5 Mo max) et les PDF (5 Mo max).",
                    },
                  ]),
              )}
              onOpen={(i) => onOpenFile(files, i)}
              onRemove={(id) => {
                const gone = files.find((f) => f.id === id);
                if (gone?.url) URL.revokeObjectURL(gone.url);
                setFiles((all) => all.filter((f) => f.id !== id));
              }}
            />
          </div>
        )}
        <textarea
          ref={inputRef}
          value={text}
          rows={2}
          maxLength={4000}
          aria-label="Votre demande"
          placeholder="Qui cherchez-vous, et où ?"
          onChange={(e) => onText(e.target.value)}
          onPaste={(e) => {
            const pasted = Array.from(e.clipboardData.files);
            if (!pasted.length) return;
            e.preventDefault();
            add(pasted);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (ready) onSend();
            }
          }}
          className="block max-h-40 w-full resize-none bg-transparent px-3 pt-3 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
        <div className="flex items-center gap-1 p-2">
          <button
            type="button"
            aria-label="Joindre des fichiers ou des images"
            onClick={() => picker.current?.click()}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <Plus className="size-4" />
          </button>
          <ModelMenu config={config} onChange={onConfig} modelsOnly className="mr-auto" />
          {running ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Arrêter"
              className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"
            >
              <span className="size-2 rounded-sm bg-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!ready}
              aria-label="Envoyer"
              className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40"
            >
              <ArrowUp className="size-4" />
            </button>
          )}
        </div>
      </div>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </div>
  );
}
