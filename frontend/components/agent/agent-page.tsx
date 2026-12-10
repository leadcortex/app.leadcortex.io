// frontend/components/agent/agent-page.tsx
// Agent IA plein écran : la demande à gauche, l'espace de travail à droite, où les
// commandes réellement exécutées s'affichent en direct.

import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";

import { openAssistant } from "@/components/ai-assistant/assistant-bus";
import { Questionnaire } from "@/components/ai-assistant/questionnaire";
import { MessageContent } from "@/components/ai-assistant/message-content";
import { PromptActions } from "@/components/ai-assistant/prompt-actions";
import { CopyButton } from "@/components/ui/copy-button";
import { AttachmentPillRow } from "@/components/ai-assistant/attachment-pill";
import { FileViewer } from "@/components/file-viewer/file-viewer";
import type { EditedFile } from "@/components/file-viewer/file-viewer";
import type { Shape } from "@/components/file-viewer/annotations";
import { ArrowLeft, Check, ChevronRight, Loader2, X } from "@/components/icons";
import { AttachmentDownloadCard } from "@/components/ai-assistant/attachment-download";
import { LeadSheetDialog } from "@/components/people/lead-sheet-dialog";
import { Button } from "@/components/ui/button";
import { useFileDrop } from "@/hooks/use-file-drop";
import { cn } from "@/lib/core/utils";
import { addAgentFiles, AgentComposer, type AgentFile } from "./agent-composer";
import { AgentSuggestions } from "./agent-suggestions";
import { AgentTerminal, commandText } from "./agent-terminal";
import { AgentWorkspace } from "./agent-workspace";
import type { SectionId } from "./agent-previews";
import { useAgent, type Line } from "./use-agent";

function Message({
  line,
  onOpenFile,
  onAnswer,
  onEdit,
  onRelaunch,
  onSee,
  busy,
}: {
  line: Line;
  onOpenFile: (files: AgentFile[], index: number) => void;
  onAnswer?: (text: string) => void;
  /** Remet le message dans le champ de saisie pour le modifier. */
  onEdit?: (text: string) => void;
  onRelaunch?: (text: string) => void;
  /** Ouvre en grand l'aperçu créé par une étape. */
  onSee?: (section: SectionId) => void;
  busy?: boolean;
}) {
  if (line.from === "step") {
    const see = line.sections?.[0];
    return (
      <div className="flex items-center gap-2">
        <details className="group min-w-0 flex-1 text-xs text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg py-1 hover:text-foreground [&::-webkit-details-marker]:hidden">
            {line.state === "running" ? (
              <Loader2 className="size-4 shrink-0 animate-spin" />
            ) : line.state === "failed" ? (
              <X className="size-4 shrink-0 text-destructive" />
            ) : (
              <Check className="size-4 shrink-0 text-primary" />
            )}
            <span className="min-w-0 truncate">
              {line.state === "running" ? "Exécute" : "A exécuté"}
              <ChevronRight
                aria-hidden
                className="mx-1 inline size-3 transition-transform duration-150 group-open:rotate-90"
              />
              {line.text}
            </span>
          </summary>
          <div className="ml-6 mt-1 flex flex-col gap-1 rounded-lg bg-secondary/40 px-3 py-2">
            <code className="break-words font-mono text-foreground">{commandText(line)}</code>
            {line.output && (
              <p className={cn("break-words", line.state === "failed" && "text-destructive")}>
                {line.output}
              </p>
            )}
          </div>
        </details>
        {see && onSee && (
          <button
            type="button"
            onClick={() => onSee(see)}
            className="shrink-0 text-xs text-primary underline-offset-4 hover:underline"
          >
            Voir
          </button>
        )}
      </div>
    );
  }
  if (line.download) {
    return (
      <AttachmentDownloadCard
        className="max-w-[90%] self-start"
        attachment={{ id: line.download.url, kind: "document", ...line.download }}
      />
    );
  }
  const mine = line.from === "me";
  return (
    <div
      className={cn(
        "group/msg flex max-w-[90%] flex-col gap-1",
        mine ? "items-end self-end" : "self-start",
      )}
    >
      {!!line.files?.length && (
        <AttachmentPillRow
          attachments={line.files}
          align="end"
          onOpen={(i) => onOpenFile(line.files!, i)}
        />
      )}
      {mine ? (
        <p
          data-selectable
          className="whitespace-pre-wrap break-words rounded-2xl bg-primary px-3 py-2 text-sm leading-relaxed text-primary-foreground"
        >
          {line.text}
        </p>
      ) : (
        // Même rendu que l'assistant : tableaux, blocs de code avec copie, listes, titres.
        <div data-selectable className="min-w-0 text-sm leading-relaxed">
          <MessageContent text={line.text} />
        </div>
      )}
      {!!line.questions?.length && (
        <Questionnaire questions={line.questions} {...(onAnswer ? { onAnswer } : {})} />
      )}
      {line.text.trim() &&
        (mine && onEdit && onRelaunch ? (
          <PromptActions
            message={line}
            onEdit={() => onEdit(line.text)}
            onRelaunch={() => onRelaunch(line.text)}
            disabled={busy}
            className="opacity-0 transition-opacity group-hover/msg:opacity-100 [@media(pointer:coarse)]:opacity-100"
          />
        ) : (
          <div className="opacity-0 transition-opacity group-hover/msg:opacity-100 [@media(pointer:coarse)]:opacity-100">
            <CopyButton
              text={line.text}
              label={mine ? "Copier le message" : "Copier la réponse"}
              copiedLabel="Copié"
              size="sm"
            />
          </div>
        ))}
    </div>
  );
}

export function AgentPage() {
  const agent = useAgent();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<AgentFile[]>([]);
  const [view, setView] = useState<"chat" | "work">("chat");
  const [viewer, setViewer] = useState<{ files: AgentFile[]; index: number } | null>(null);
  const annotations = useRef(new Map<string, Shape[]>());
  const edits = useRef(new Map<string, EditedFile>());
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const { bind } = useFileDrop({
    label: "dans l'agent",
    onDrop: (dropped) => addAgentFiles(dropped, files, setFiles),
  });

  useEffect(() => {
    if (agent.lines.length) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [agent.lines]);

  const openFile = (all: AgentFile[], index: number) => setViewer({ files: all, index });

  const send = () => {
    agent.ask(text, files);
    setText("");
    setFiles([]);
  };

  return (
    <div {...bind} className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/app" aria-label="Retour">
            <ArrowLeft />
            <span className="hidden sm:inline">Retour</span>
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">Agent IA</h1>
        <div className="flex gap-1 md:hidden" role="tablist" aria-label="Affichage">
          {(["chat", "work"] as const).map((v) => (
            <Button
              key={v}
              role="tab"
              aria-selected={view === v}
              size="sm"
              variant={view === v ? "secondary" : "ghost"}
              onClick={() => setView(v)}
            >
              {v === "chat" ? "Discussion" : "Espace"}
              {v === "work" && agent.active && <Loader2 className="animate-spin" />}
            </Button>
          ))}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="hidden md:inline-flex"
          onClick={() => openAssistant()}
        >
          Assistant rapide
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        <section
          aria-label="Discussion avec l'agent"
          className={cn(
            "flex min-h-0 w-full flex-col md:w-[360px] md:shrink-0 md:border-r md:border-border xl:w-[440px]",
            view !== "chat" && "hidden md:flex",
          )}
        >
          <div
            ref={list}
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
            aria-live="polite"
          >
            {agent.lines.length === 0 ? (
              <AgentSuggestions
                onPick={(value) => {
                  setText(value);
                  input.current?.focus();
                }}
              />
            ) : (
              agent.lines.map((line, i) => (
                <Message
                  key={line.id}
                  line={line}
                  onOpenFile={openFile}
                  onEdit={(value) => {
                    setText(value);
                    input.current?.focus();
                  }}
                  onRelaunch={(value) => agent.ask(value, [])}
                  onSee={(section) => {
                    agent.openPreview(section);
                    setView("work");
                  }}
                  busy={agent.running}
                  {...(i === agent.lines.length - 1 && !agent.running
                    ? { onAnswer: (t: string) => agent.ask(t, []) }
                    : {})}
                />
              ))
            )}
            {agent.running && !agent.active && (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
            )}
          </div>
          <AgentComposer
            text={text}
            onText={setText}
            files={files}
            setFiles={setFiles}
            onSend={send}
            onStop={agent.stop}
            running={agent.running}
            onOpenFile={openFile}
            config={agent.selectedConfig}
            onConfig={agent.updateSelection}
            inputRef={input}
          />
        </section>

        <section
          aria-label="Espace de travail"
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col",
            view !== "work" && "hidden md:flex",
          )}
        >
          <AgentWorkspace agent={agent} />
          {/* En L : le chat garde toute la hauteur, le terminal ne remonte que sous l'aperçu. */}
          <AgentTerminal lines={agent.lines} />
        </section>
      </div>

      {agent.sheet && <LeadSheetDialog initialTab={agent.sheet} onClose={agent.closeSheet} />}

      {viewer && (
        <FileViewer
          files={viewer.files}
          index={viewer.index}
          onIndexChange={(index) => setViewer((v) => v && { ...v, index })}
          onClose={() => setViewer(null)}
          resolve={async (file) => viewer.files.find((f) => f.id === file.id)?.file ?? null}
          store={annotations.current}
          edits={edits.current}
        />
      )}
    </div>
  );
}
