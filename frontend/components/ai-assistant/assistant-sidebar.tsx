// frontend/components/ai-assistant/assistant-sidebar.tsx

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  History,
  Image as ImageIcon,
  Link2,
  Loader2,
  Paperclip,
  Plus,
  ArrowUp,
  Check,
  X,
  Pencil,
} from "@/components/icons";
import { toast } from "sonner";

import { cn } from "@/lib/core/utils";
import { BrandLogoMark } from "@/components/brand/brand-logo-mark";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSidebarSide, oppositeSide } from "@/lib/core/layout-prefs";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useFileDrop } from "@/hooks/use-file-drop";
import { useAssistantStream } from "@/hooks/use-assistant-stream";
import { useDraft } from "@/hooks/use-draft";
import { isPreviewFrame } from "@/lib/core/persist";

import {
  getGreeting,
  getFeedbackValue,
  hashMessage,
  pageLabel,
  persistFeedback,
  type AssistantAttachment,
  type AssistantMessage,
  type FeedbackValue,
} from "./assistant-engine";
import { ModelSelector, useModelSelector } from "./model-selector";
import { ModelMenu } from "./model-menu";
import { resolveModel } from "./ai-models";
import { getModelCapabilities } from "./assistant-engine-extensions";
import { ASSISTANT_OPEN_EVENT, type AssistantOpenDetail } from "./assistant-bus";
import { useAssistantDocked, useAssistantDockedMobile } from "./assistant-dock";

import { MessageContent } from "./message-content";
import { MessageActions } from "./message-actions";
import { PromptActions } from "./prompt-actions";
import { PromptRail } from "./prompt-rail";
import { MessageSearch } from "./message-search";
import {
  ReasoningBlock,
  SourcesList,
  StepsList,
  SuggestionChips,
  VersionSwitcher,
} from "./chat-parts";
import { HistoryPanel } from "./history-panel";
import { AttachmentPillRow } from "./attachment-pill";
import { MAX_ASSISTANT_FILES } from "./file-type-icons";
import { persistDensity, readDensity, type ChatDensity } from "./density-toggle";
import { demoConversation, demoQueuedAttachments } from "./message-demo";
import { PromptLibraryPanel } from "./prompt-library-panel";
import { ShareMenu } from "./share-menu";
import { ChatSettingsMenu } from "./chat-settings-menu";
import { VoiceInputButton } from "./voice-input-button";
import { PinnedMessagesBar } from "./pinned-messages-bar";
import { ShortcutsHelp, useAssistantShortcuts } from "./shortcuts-help";
import { OnboardingHintBubble } from "./onboarding-tour";
import { AssistantErrorBoundary } from "./assistant-error-boundary";

import {
  createConversationId,
  deriveTitle,
  loadConversations,
  saveConversation,
  type Conversation,
} from "./conversation-store";
import { pushRecent } from "@/lib/ai/prompt-library-store";
import { clearPins, loadPins, togglePin } from "@/lib/ai/pinned-messages-store";
import { loadOnboarding, saveOnboarding } from "@/lib/ai/assistant-onboarding";
import { loadAssistantKnowledgeContext } from "@/lib/ai/knowledge-library";
import { canModelRead, fileFamily, sniffIsText } from "@/lib/ai/file-support";
import { needsReasoning } from "@/lib/ai/needs-reasoning";
import { base64Bytes, fileMediaType, sizeRefusal, toBase64 } from "@shared/domain/attachments";
import { demoFileBlob } from "@/lib/files/demo-files";
import { FileViewer, type EditedFile, type ViewerFile } from "@/components/file-viewer/file-viewer";
import type { Shape } from "@/components/file-viewer/annotations";

const SNAP_WIDTH = 300;
const DEFAULT_WIDTH = 380;
const MAX_WIDTH = 620;
const STORAGE_KEY = "lc.assistant.width";

const LABEL_STORAGE_KEY = "lc.assistant.labelY";
const OPEN_STORAGE_KEY = "lc.assistant.open";
const ACTIVE_CONV_KEY = "lc.assistant.activeConversation.v1";
const MOBILE_LABEL_GAP = 8;
const FILE_LIMIT_NOTICE_MS = 3500;

const TEXTAREA_MIN_PX = 52;
const TEXTAREA_MAX_PX = 168;

let uid = 0;
const nextId = () => `m${Date.now()}_${uid++}`;

/** Le geste part-il d'une zone qui défile (fichiers joints, tableau, champ) ?
 *  Dans ce cas, glisser fait défiler cette zone et ne ferme pas l'assistant. */
function startsInScrollable(target: EventTarget | null, stop: Element | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== stop) {
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return true;
    if (el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 1) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function AssistantSidebar() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const ctx = pageLabel(pathname);
  const sidebarSide = useSidebarSide();
  const assistantSide = oppositeSide(sidebarSide);
  const isLeft = assistantSide === "left";
  const docked = useAssistantDocked();
  const dockedMobile = useAssistantDockedMobile();

  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [dragging, setDragging] = useState(false);
  const [open, setOpenState] = useState(false);
  const setOpen = useCallback((value: boolean) => {
    setOpenState(value);
    try {
      window.localStorage.setItem(OPEN_STORAGE_KEY, value ? "1" : "0");
    } catch {}
  }, []);

  useEffect(() => {
    if (isPreviewFrame() || window.innerWidth < 768) return;
    try {
      if (window.localStorage.getItem(OPEN_STORAGE_KEY) === "1") setOpenState(true);
    } catch {}
  }, []);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileDrag, setMobileDrag] = useState<number | null>(null);

  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<AssistantAttachment[] | null>(null);

  const [labelY, setLabelY] = useState<number | null>(null);
  const [labelDragging, setLabelDragging] = useState(false);
  const labelMovedRef = useRef(false);
  const desktopLabelRef = useRef<HTMLButtonElement>(null);
  const mobileLabelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<AssistantOpenDetail>).detail ?? {};
      const isMobile = window.innerWidth < 768;
      if (isMobile) setMobileOpen(true);
      else setOpen(true);
      if (detail.prompt) setPendingPrompt(detail.prompt);
      if (detail.attachments && detail.attachments.length) {
        setPendingAttachments(detail.attachments);
      }
    };
    window.addEventListener(ASSISTANT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(ASSISTANT_OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const v = Number(raw);
      if (!Number.isNaN(v)) setWidth(Math.min(MAX_WIDTH, Math.max(SNAP_WIDTH, v)));
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, String(width));
  }, [width]);

  const getContentTop = useCallback(() => {
    const main = document.querySelector("main");
    if (main) {
      const rect = main.getBoundingClientRect();
      if (rect.top > 0) return rect.top;
    }
    const css = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue("--header-h") || "",
      10,
    );
    if (!Number.isNaN(css)) return css + 8;
    const header = document.querySelector("header");
    if (header) {
      const rect = header.getBoundingClientRect();
      if (rect.bottom > 0) return rect.bottom;
    }
    return 56;
  }, []);

  const getPenNavHeight = useCallback(() => {
    const css = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue("--pen-nav-h") || "",
      10,
    );
    return Number.isNaN(css) ? 64 : css;
  }, []);

  const clampLabelY = useCallback(
    (nextY: number, isMobile: boolean) => {
      const activeRef = isMobile ? mobileLabelRef : desktopLabelRef;
      const labelHeight = activeRef.current ? activeRef.current.getBoundingClientRect().height : 64;
      const contentTop = getContentTop();
      const top = contentTop + labelHeight / 2;
      const bottom =
        window.innerHeight -
        labelHeight / 2 -
        (isMobile ? getPenNavHeight() + MOBILE_LABEL_GAP : 0);
      return clamp(nextY, top, bottom);
    },
    [getContentTop, getPenNavHeight],
  );

  useEffect(() => {
    const isMobile = window.innerWidth < 768;
    const raw = window.localStorage.getItem(LABEL_STORAGE_KEY);
    const initial =
      raw !== null && !Number.isNaN(Number(raw)) ? Number(raw) : window.innerHeight / 2;
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => {
        setLabelY(clampLabelY(initial, isMobile));
      });
      return () => cancelAnimationFrame(raf2);
    });
    return () => cancelAnimationFrame(raf1);
  }, [clampLabelY]);

  useEffect(() => {
    const onResize = () => {
      setLabelY((y) => (y === null ? y : clampLabelY(y, window.innerWidth < 768)));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clampLabelY]);

  const startDrag = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      setDragging(true);
      const onMove = (ev: PointerEvent) => {
        const raw = isLeft ? ev.clientX : window.innerWidth - ev.clientX;
        if (raw < SNAP_WIDTH) {
          setOpen(false);
          return;
        }
        setWidth(Math.min(MAX_WIDTH, raw));
      };
      const onUp = () => {
        setDragging(false);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
      };
      document.body.style.userSelect = "none";
      document.body.style.cursor = "ew-resize";
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [isLeft],
  );

  const startLabelDrag = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      labelMovedRef.current = false;
      setLabelDragging(true);
      const startY = e.clientY;
      const isMobile = window.innerWidth < 768;
      const onMove = (ev: PointerEvent) => {
        if (Math.abs(ev.clientY - startY) > 3) labelMovedRef.current = true;
        setLabelY(clampLabelY(ev.clientY, isMobile));
      };
      const onUp = () => {
        setLabelDragging(false);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
      };
      document.body.style.userSelect = "none";
      document.body.style.cursor = "ns-resize";
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [clampLabelY],
  );

  useEffect(() => {
    if (labelY !== null && !labelDragging) {
      window.localStorage.setItem(LABEL_STORAGE_KEY, String(labelY));
    }
  }, [labelY, labelDragging]);

  useEffect(() => {
    let startX: number | null = null;
    let startY = 0;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (mobileOpen) return;
      if (isLeft) {
        if (t.clientX < 32) {
          startX = t.clientX;
          startY = t.clientY;
        }
      } else {
        if (t.clientX > window.innerWidth - 32) {
          startX = t.clientX;
          startY = t.clientY;
        }
      }
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (startX === null || !t) return;
      const dx = isLeft ? t.clientX - startX : startX - t.clientX;
      const dy = Math.abs(startY - t.clientY);
      if (dx > 10 && dy < 60) setMobileDrag(Math.min(dx, window.innerWidth * 0.75));
      if (dx > 60 && dy < 60) {
        setMobileOpen(true);
        setMobileDrag(null);
        startX = null;
      }
    };
    const onEnd = () => {
      startX = null;
      setMobileDrag(null);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, [mobileOpen, isLeft]);

  const panelTouch = useRef<{ x: number; y: number } | null>(null);
  const onPanelTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    // Les fenêtres ouvertes depuis l'assistant (visionneuse, éditeur) sont dans un
    // portail : leurs gestes remontent ici mais ne doivent pas fermer l'assistant.
    const inside = e.target instanceof Node && e.currentTarget.contains(e.target);
    panelTouch.current =
      t && inside && !startsInScrollable(e.target, e.currentTarget)
        ? { x: t.clientX, y: t.clientY }
        : null;
  };
  const onPanelTouchEnd = (e: React.TouchEvent) => {
    const start = panelTouch.current;
    const end = e.changedTouches[0];
    if (start && end) {
      const delta = isLeft ? start.x - end.clientX : end.clientX - start.x;
      const dy = Math.abs(end.clientY - start.y);
      // Glissement franchement horizontal uniquement (pas un défilement).
      if (delta > 80 && delta > dy * 2) setMobileOpen(false);
    }
    panelTouch.current = null;
  };

  const labelStyle = useMemo(() => {
    if (labelY === null) return { top: "50%" } as React.CSSProperties;
    return { top: labelY } as React.CSSProperties;
  }, [labelY]);

  const consumePending = useCallback(() => {
    setPendingPrompt(null);
    setPendingAttachments(null);
  }, []);

  const sideClasses = {
    desktopLabelPos: isLeft
      ? "left-0 rounded-r-xl border-r-0 border-l"
      : "right-0 rounded-l-xl border-l-0 border-r",
    panelPos: isLeft ? "left-0 border-r" : "right-0 border-l",
    asideRounded: isLeft ? "rounded-r-2xl" : "rounded-l-2xl",
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="hidden md:block">
        {!open && docked ? null : !open ? (
          <button
            ref={desktopLabelRef}
            onPointerDown={startLabelDrag}
            onClick={() => {
              if (!labelMovedRef.current) setOpen(true);
            }}
            aria-label="Ouvrir l'assistant IA"
            className={cn(
              "fixed z-[48] flex -translate-y-1/2 cursor-ns-resize touch-none select-none flex-col items-center gap-3 border border-border bg-surface px-2 py-3 shadow-float transition-colors hover:bg-secondary/40",
              sideClasses.desktopLabelPos,
              labelDragging && "bg-secondary/60",
            )}
            style={labelStyle}
          >
            <BrandLogoMark size={20} />
            <span className="text-xs font-medium text-foreground/80 [writing-mode:vertical-rl]">
              Assistant
            </span>
            {isLeft ? (
              <ChevronRight className="size-4 text-muted-foreground" />
            ) : (
              <ChevronLeft className="size-4 text-muted-foreground" />
            )}
          </button>
        ) : (
          <div className={cn("fixed inset-y-0 z-[48] flex", isLeft ? "left-0" : "right-0")}>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Redimensionner l'assistant IA"
              onPointerDown={startDrag}
              onDoubleClick={() => setOpen(false)}
              className={cn(
                "group relative my-5 w-0.5 shrink-0 cursor-ew-resize self-stretch rounded-full transition-colors",
                dragging ? "bg-primary/60" : "bg-border/60 hover:bg-primary/40",
                isLeft && "order-2",
              )}
            >
              <span className="absolute top-1/2 -left-0.5 h-5 w-2 -translate-y-1/2 rounded-full bg-border/80 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>

            <aside
              style={{ width }}
              className={cn(
                "relative h-full border-border bg-surface shadow-float",
                sideClasses.asideRounded,
                sideClasses.panelPos,
                !dragging && "transition-[width] duration-200 ease-out",
              )}
            >
              <AssistantErrorBoundary>
                <AssistantPanel
                  ctx={ctx}
                  onClose={() => setOpen(false)}
                  pendingPrompt={pendingPrompt}
                  pendingAttachments={pendingAttachments}
                  onPendingConsumed={consumePending}
                />
              </AssistantErrorBoundary>
            </aside>
          </div>
        )}
      </div>

      {/* Glisser depuis le bord : une pastille avec le logo suit le doigt. */}
      {mobileDrag !== null && !mobileOpen && (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none fixed top-1/2 z-40 grid size-11 place-items-center rounded-full border border-border bg-surface shadow-float md:hidden",
            isLeft ? "-left-11" : "-right-11",
          )}
          style={{
            transform: `translate(${(isLeft ? 1 : -1) * Math.min(mobileDrag, 64)}px, -50%) scale(${0.7 + Math.min(mobileDrag, 60) / 200})`,
            opacity: Math.min(1, mobileDrag / 40),
          }}
        >
          <BrandLogoMark size={20} />
        </div>
      )}

      <div
        className={cn(
          "kb-overlay fixed inset-0 z-[60] transition-opacity duration-200 md:hidden",
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <div className="absolute inset-0 bg-foreground/40" onClick={() => setMobileOpen(false)} />
        {/* Masque sous le panneau : entre le champ et le clavier (pendant son
            animation ou sur certains téléphones), on voit la suite du panneau
            et non la page derrière. */}
        <div
          aria-hidden
          className={cn(
            "absolute inset-x-0 top-full h-[100lvh] bg-surface",
            !mobileOpen && "hidden",
          )}
        />
        <div
          onTouchStart={onPanelTouchStart}
          onTouchEnd={onPanelTouchEnd}
          className={cn(
            // Plein écran sur téléphone : le panneau suit la zone visible (au-dessus
            // du clavier quand il est ouvert, voir .kb-overlay) pour garder de la place.
            "absolute inset-0 overflow-hidden bg-surface pt-[env(safe-area-inset-top)] transition-transform duration-300 ease-out",
            mobileOpen ? "translate-y-0" : "translate-y-full",
          )}
        >
          <AssistantErrorBoundary>
            <AssistantPanel
              ctx={ctx}
              mobile
              onClose={() => setMobileOpen(false)}
              pendingPrompt={pendingPrompt}
              pendingAttachments={pendingAttachments}
              onPendingConsumed={consumePending}
            />
          </AssistantErrorBoundary>
        </div>
      </div>

      {/* Étiquette sur le bord (option « Étiquette de l'assistant » du profil) :
          par défaut l'assistant est dans la barre du haut. */}
      {!mobileOpen && !dockedMobile && (
        <button
          ref={mobileLabelRef}
          onPointerDown={startLabelDrag}
          onClick={() => {
            if (!labelMovedRef.current) setMobileOpen(true);
          }}
          aria-label="Ouvrir l'assistant IA"
          className={cn(
            "fixed z-[60] flex min-h-11 -translate-y-1/2 cursor-ns-resize touch-none select-none flex-col items-center justify-center border border-border bg-surface px-2 py-3 shadow-float transition-colors md:hidden",
            isLeft ? "left-0 rounded-r-xl border-l-0" : "right-0 rounded-l-xl border-r-0",
            labelDragging && "bg-secondary/60",
          )}
          style={labelStyle}
        >
          <BrandLogoMark size={20} />
        </button>
      )}
    </TooltipProvider>
  );
}

function AssistantPanel({
  ctx,
  onClose,
  mobile = false,
  pendingPrompt,
  pendingAttachments,
  onPendingConsumed,
}: {
  ctx: string;
  onClose: () => void;
  mobile?: boolean;
  pendingPrompt?: string | null;
  pendingAttachments?: AssistantAttachment[] | null;
  onPendingConsumed?: () => void;
}) {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useDraft("assistant.input");
  const [attachments, setAttachments] = useState<AssistantAttachment[]>([]);
  const [unreadableAttachments, setUnreadableAttachments] = useState<Record<string, string>>({});
  const [looksLikeText, setLooksLikeText] = useState<Record<string, boolean>>({});
  const [fileLimitNotice, setFileLimitNotice] = useState("");
  const [preparingSend, setPreparingSend] = useState(false);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, FeedbackValue>>({});
  // Prompt en cours de réécriture : son texte et ses fichiers sont remis dans le champ.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [density, setDensity] = useState<ChatDensity>(readDensity);
  const [conversationId, setConversationId] = useState<string>(() => createConversationId());
  const [conversationCreatedAt, setConversationCreatedAt] = useState<number>(() => Date.now());
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [onboarding, setOnboarding] = useState(() => loadOnboarding());

  const listRef = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const attachedFiles = useRef(new Map<string, File>());
  // Visionneuse plein écran : fichiers de la rangée ouverte et annotations gardées.
  const [viewer, setViewer] = useState<{ files: ViewerFile[]; index: number } | null>(null);
  const annotationStore = useRef(new Map<string, Shape[]>());
  const editedFiles = useRef(new Map<string, EditedFile>());
  const openViewer = useCallback((list: AssistantAttachment[], index: number) => {
    const files = list.filter((a) => a.kind !== "context");
    const target = list[index];
    const at = target ? files.indexOf(target) : -1;
    if (at >= 0) setViewer({ files, index: at });
  }, []);
  const resolveViewerFile = useCallback(async (file: ViewerFile): Promise<Blob | null> => {
    const attached = attachedFiles.current.get(file.id);
    if (attached) return attached;
    if (file.url) {
      try {
        return await (await fetch(file.url)).blob();
      } catch {
        /* on tente le contenu de démo */
      }
    }
    return demoFileBlob(file.name);
  }, []);
  const sentFileContents = useRef(
    new Map<string, { content: string; encoding?: "base64"; mimeType?: string }>(),
  );
  const fileLimitTimer = useRef<number | null>(null);
  const lastKnowledgeContext = useRef("");

  const { selectedConfig, updateSelection } = useModelSelector();
  const capabilities = useMemo(() => getModelCapabilities(selectedConfig), [selectedConfig]);
  const { firstName } = useCurrentUser();
  const greeting = useMemo(() => getGreeting(firstName), [firstName]);

  const stream = useAssistantStream();
  const isStreaming = stream.phase === "thinking" || stream.phase === "streaming";
  const streamError = stream.phase === "error" ? stream.error : null;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isStreaming, stream.text]);

  // Quand la liste rétrécit (clavier qui s'ouvre, champ qui grandit, fichier
  // joint), on garde le bas de la conversation en vue si on y était déjà.
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let atBottom = true;
    const onScroll = () => {
      atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    };
    const ro = new ResizeObserver(() => {
      if (atBottom) el.scrollTop = el.scrollHeight;
    });
    el.addEventListener("scroll", onScroll, { passive: true });
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    persistDensity(density);
  }, [density]);

  const fitTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    // Sur téléphone, clavier ouvert, le CSS réduit la hauteur max (.kb-textarea).
    const cssMax = parseFloat(getComputedStyle(el).maxHeight);
    const max = Number.isFinite(cssMax) ? Math.min(TEXTAREA_MAX_PX, cssMax) : TEXTAREA_MAX_PX;
    el.style.height = "auto";
    const next = clamp(el.scrollHeight, TEXTAREA_MIN_PX, Math.max(TEXTAREA_MIN_PX, max));
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > next ? "auto" : "hidden";
  }, []);

  useLayoutEffect(() => {
    fitTextarea();
  }, [input, fitTextarea]);

  useEffect(() => {
    if (!mobile) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => requestAnimationFrame(fitTextarea);
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, [mobile, fitTextarea]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!conversationId) return;
    const timer = window.setTimeout(() => {
      const clean = messages.filter(
        (m) => m.text.trim().length > 0 || (m.attachments?.length ?? 0) > 0,
      );
      if (!clean.length) return;
      const conv: Conversation = {
        id: conversationId,
        title: deriveTitle(clean),
        messages: clean,
        createdAt: conversationCreatedAt,
        updatedAt: Date.now(),
      };
      saveConversation(conv);
      try {
        window.localStorage.setItem(ACTIVE_CONV_KEY, conversationId);
      } catch {}
    }, 400);
    return () => window.clearTimeout(timer);
  }, [messages, conversationId, conversationCreatedAt]);

  useEffect(() => {
    if (isPreviewFrame()) return;
    try {
      const id = window.localStorage.getItem(ACTIVE_CONV_KEY);
      if (!id) return;
      const conv = loadConversations().find((c) => c.id === id);
      if (!conv) return;
      setMessages(conv.messages);
      setConversationId(conv.id);
      setConversationCreatedAt(conv.createdAt);
    } catch {}
  }, []);

  useEffect(() => {
    setPinnedIds(loadPins(conversationId));
  }, [conversationId]);

  useEffect(() => {
    if (!pendingPrompt) return;
    setInput(pendingPrompt);
    if (pendingAttachments?.length) {
      setAttachments((prev) => {
        const existing = new Set(prev.map((a) => a.id));
        const incoming = pendingAttachments.filter((a) => !existing.has(a.id));
        return incoming.length ? [...prev, ...incoming] : prev;
      });
    }
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      try {
        el.setSelectionRange(len, len);
      } catch {}
      el.scrollTop = el.scrollHeight;
    });
    onPendingConsumed?.();
  }, [pendingPrompt, pendingAttachments, onPendingConsumed]);

  useEffect(() => {
    setFeedbackMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const m of messages) {
        if (m.role !== "agent") continue;
        if (next[m.id] !== undefined) continue;
        const stored = getFeedbackValue(hashMessage(m.text, m.role));
        if (stored) {
          next[m.id] = stored;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [messages]);

  const filesToAttachments = useCallback(
    (files: File[]): AssistantAttachment[] =>
      files.map((f) => {
        const isImage =
          f.type.startsWith("image/") || /.(svg|png|jpe?g|gif|webp|avif|bmp)$/i.test(f.name);
        const id = nextId();
        attachedFiles.current.set(id, f);
        // Lit le début du fichier : un fichier texte à l'extension inconnue reste lisible.
        void sniffIsText(f)
          .then((isText) => setLooksLikeText((current) => ({ ...current, [id]: isText })))
          .catch(() => {});
        return {
          id,
          name: f.name,
          size: f.size,
          kind: isImage ? "image" : "document",
          ...(isImage ? { url: URL.createObjectURL(f) } : {}),
        };
      }),
    [],
  );

  const verdictFor = useCallback(
    (attachment: AssistantAttachment) => {
      const file = attachedFiles.current.get(attachment.id);
      return canModelRead(capabilities.work, {
        name: attachment.name,
        size: attachment.size,
        mime: file?.type,
        looksLikeText: looksLikeText[attachment.id],
      });
    },
    [capabilities.work, looksLikeText],
  );

  const addFiles = (files: FileList | File[] | null) => {
    if (!files) return;
    const incoming = Array.from(files);
    const available = Math.max(0, MAX_ASSISTANT_FILES - attachments.length);
    const accepted = incoming.slice(0, available);
    if (incoming.length > accepted.length) {
      setFileLimitNotice(`Seuls les ${MAX_ASSISTANT_FILES} fichiers sont pris en charge.`);
      if (fileLimitTimer.current !== null) window.clearTimeout(fileLimitTimer.current);
      fileLimitTimer.current = window.setTimeout(
        () => setFileLimitNotice(""),
        FILE_LIMIT_NOTICE_MS,
      );
    }
    if (accepted.length) {
      setAttachments((current) => [...current, ...filesToAttachments(accepted)]);
    }
  };

  const { bind: dropBind } = useFileDrop({
    label: "dans l'assistant IA",
    layer: "panel",
    onDrop: addFiles,
  });

  const attachmentErrors = useMemo(
    () =>
      Object.fromEntries(
        attachments.flatMap((attachment) => {
          if (attachment.kind === "context") return [];
          const sendError = unreadableAttachments[attachment.id];
          if (sendError) return [[attachment.id, { label: "Fichier invalide", reason: sendError }]];
          const verdict = verdictFor(attachment);
          return verdict.readable
            ? []
            : [[attachment.id, { label: verdict.label, reason: verdict.reason }]];
        }),
      ),
    [attachments, unreadableAttachments, verdictFor],
  );

  const addContext = () => {
    setAttachments((a) => {
      if (a.some((x) => x.kind === "context" && x.name === ctx)) return a;
      return [...a, { id: nextId(), name: ctx, size: 0, kind: "context" }];
    });
  };

  const launchStream = useCallback(
    (
      prompt: string,
      atts: AssistantAttachment[],
      fileContents?: {
        id: string;
        name: string;
        content: string;
        encoding?: "base64";
        mimeType?: string;
      }[],
      knowledgeContext?: string,
    ) => {
      stream.start({
        prompt,
        context: ctx,
        attachments: atts,
        fileContents:
          fileContents ??
          atts.flatMap((attachment) => {
            const content = sentFileContents.current.get(attachment.id);
            return content === undefined
              ? []
              : [{ id: attachment.id, name: attachment.name, ...content }];
          }),
        knowledgeContext: knowledgeContext ?? lastKnowledgeContext.current,
        history: messages.slice(-6),
        brand: selectedConfig.team.work,
        model: resolveModel(selectedConfig.team.work, selectedConfig.models?.work?.model).id,
        // Réflexion déclenchée seule quand la demande le demande (analyse, plan, code…).
        reasoning: needsReasoning(prompt, atts.filter((a) => a.kind !== "context").length),
        onDone: (fullText, _usage, reasoning) => {
          setMessages((m) => [
            ...m,
            {
              id: nextId(),
              role: "agent",
              text: fullText,
              createdAt: Date.now(),
              ...(reasoning ? { reasoning } : {}),
            },
          ]);
        },
        onError: (msg) => {
          toast.error(msg);
        },
      });
    },
    [ctx, messages, selectedConfig, stream],
  );

  const send = async (text?: string) => {
    const value = (text ?? input).trim();
    if (preparingSend || isStreaming) return;
    if (!value && attachments.length === 0) return;
    // Phrase de démonstration : affiche le questionnaire sans appeler l'IA.
    if (/^test questionnaire$/i.test(value) && attachments.length === 0) {
      const now = Date.now();
      const demo = {
        questions: [
          { q: "Quel est ton objectif ?", options: ["Trouver des prospects", "Écrire un e-mail", "Préparer un appel"] },
          { q: "Quel ton préfères-tu ?", options: ["Direct", "Chaleureux", "Formel"] },
          { q: "Quels canaux ?", options: ["E-mail", "LinkedIn", "Téléphone"], multiple: true },
        ],
      };
      setMessages((current) => [
        ...current,
        { id: nextId(), role: "user", text: value, createdAt: now },
        {
          id: nextId(),
          role: "agent",
          text: "Voici un exemple de questionnaire :\n```questionnaire\n" + JSON.stringify(demo) + "\n```",
          createdAt: now + 1,
        },
      ]);
      setInput("");
      return;
    }
    setPreparingSend(true);

    try {
      const sent: AssistantAttachment[] = [];
      const remaining: AssistantAttachment[] = [];
      const fileContents: {
        id: string;
        name: string;
        content: string;
        encoding?: "base64";
        mimeType?: string;
      }[] = [];
      const unreadable: Record<string, string> = {};

      for (const attachment of attachments) {
        if (attachment.kind === "context") {
          sent.push(attachment);
          continue;
        }

        const file = attachedFiles.current.get(attachment.id);
        const cached = sentFileContents.current.get(attachment.id);
        if (!file && cached) {
          // Fichier d'un prompt réécrit : son contenu a déjà été lu au premier envoi.
          sent.push(attachment);
          fileContents.push({ id: attachment.id, name: attachment.name, ...cached });
          continue;
        }
        if (!file) {
          remaining.push(attachment);
          unreadable[attachment.id] = "fichier introuvable, ajoutez-le à nouveau";
          continue;
        }
        if (!verdictFor(attachment).readable) {
          remaining.push(attachment);
          continue;
        }

        let content: string;
        let encoding: "base64" | undefined;
        const isText =
          fileFamily(attachment.name, file.type, looksLikeText[attachment.id]) === "text";
        if (isText) {
          content = await file.text();
          if (content.includes("\u0000")) {
            remaining.push(attachment);
            unreadable[attachment.id] = "contenu illisible : ce n'est pas du texte";
            continue;
          }
        } else {
          // Image ou PDF : envoyé s'il tient dans les limites. Autre format : le nom suffit.
          const type = await fileMediaType(file);
          const used = fileContents.reduce(
            (total, f) => total + (f.encoding ? base64Bytes(f.content) : 0),
            0,
          );
          const refusal = type && sizeRefusal(type, file.size, used);
          if (refusal) {
            remaining.push(attachment);
            unreadable[attachment.id] = refusal;
            continue;
          }
          content = type ? toBase64(await file.arrayBuffer()) : "";
          encoding = "base64";
        }

        sent.push(attachment);
        fileContents.push({
          id: attachment.id,
          name: attachment.name,
          content,
          ...(encoding ? { encoding } : {}),
          ...(file.type ? { mimeType: file.type } : {}),
        });
      }

      if (!value && sent.length === 0) {
        toast.info(
          "Aucun fichier lisible n'a été envoyé. Consultez la raison affichée au-dessus des fichiers.",
        );
        setUnreadableAttachments((current) => ({ ...current, ...unreadable }));
        return;
      }

      const knowledgeContext = await loadAssistantKnowledgeContext();
      lastKnowledgeContext.current = knowledgeContext;
      fileContents.forEach((file) => {
        sentFileContents.current.set(file.id, {
          content: file.content,
          ...(file.encoding ? { encoding: file.encoding } : {}),
          ...(file.mimeType ? { mimeType: file.mimeType } : {}),
        });
      });
      const editIndex = editingId ? messages.findIndex((m) => m.id === editingId) : -1;
      if (editIndex >= 0) {
        // Réécriture : l'ancienne version et ses réponses restent accessibles avec ‹ 1/2 ›.
        const original = messages[editIndex]!;
        const current = original.versionIndex ?? 0;
        const versions = (
          original.versions ?? [
            { text: original.text, attachments: original.attachments, tail: [] },
          ]
        ).map((v, i) => (i === current ? { ...v, tail: messages.slice(editIndex + 1) } : v));
        versions.push({ text: value, attachments: sent, tail: [] });
        setMessages([
          ...messages.slice(0, editIndex),
          {
            ...original,
            text: value,
            attachments: sent,
            versions,
            versionIndex: versions.length - 1,
            createdAt: Date.now(),
          },
        ]);
        setEditingId(null);
      } else {
        setMessages((current) => [
          ...current,
          {
            id: nextId(),
            role: "user",
            text: value,
            createdAt: Date.now(),
            attachments: sent,
          },
        ]);
      }
      setInput("");
      const sentIds = new Set(sent.map((attachment) => attachment.id));
      setAttachments((current) => current.filter((attachment) => !sentIds.has(attachment.id)));
      setUnreadableAttachments(unreadable);
      for (const attachment of sent) attachedFiles.current.delete(attachment.id);
      pushRecent(value, ctx);
      if (!onboarding.welcomeSeen) {
        setOnboarding(saveOnboarding({ welcomeSeen: true }));
      }
      launchStream(value, sent, fileContents, knowledgeContext);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Impossible de préparer les fichiers pour l'envoi.",
      );
    } finally {
      setPreparingSend(false);
    }
  };

  const startNewConversation = () => {
    stream.abort();
    try {
      window.localStorage.removeItem(ACTIVE_CONV_KEY);
    } catch {}
    setMessages([]);
    setFeedbackMap({});
    setConversationId(createConversationId());
    setConversationCreatedAt(Date.now());
  };

  const loadConversation = (conv: Conversation) => {
    stream.abort();
    setMessages(conv.messages);
    setFeedbackMap({});
    setConversationId(conv.id);
    setConversationCreatedAt(conv.createdAt);
  };

  const loadDemo = () => {
    stream.abort();
    attachments.forEach((attachment) => {
      if (attachment.url?.startsWith("blob:")) URL.revokeObjectURL(attachment.url);
    });
    setMessages(demoConversation());
    setAttachments(demoQueuedAttachments());
    attachedFiles.current.clear();
    sentFileContents.current.clear();
    lastKnowledgeContext.current = "";
    setUnreadableAttachments({});
    setFeedbackMap({});
    setConversationId(createConversationId());
    setConversationCreatedAt(Date.now());
  };

  const handleRelaunch = (messageId: string) => {
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx < 0) return;
    const userMsg = messages[idx]!;
    if (userMsg.role !== "user") return;
    setMessages(messages.slice(0, idx + 1));
    launchStream(userMsg.text, userMsg.attachments ?? []);
  };

  const handleRegenerate = (messageId: string) => {
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx < 0) return;
    const agentMsg = messages[idx]!;
    if (agentMsg.role !== "agent") return;
    const userMsg = [...messages.slice(0, idx)].reverse().find((m) => m.role === "user");
    if (!userMsg) return;
    const userIdx = messages.indexOf(userMsg);
    setMessages(messages.slice(0, userIdx + 1));
    launchStream(userMsg.text, userMsg.attachments ?? []);
  };

  // Réécrire : le prompt et ses fichiers reviennent dans le champ, on peut les modifier
  // et ajouter un fichier oublié. L'envoi crée une nouvelle version.
  const handleEditPrompt = (messageId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg || msg.role !== "user") return;
    setEditingId(messageId);
    setInput(msg.text);
    setAttachments(msg.attachments ?? []);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setInput("");
    setAttachments([]);
  };

  const switchVersion = (messageId: string, next: number) => {
    const idx = messages.findIndex((m) => m.id === messageId);
    const msg = messages[idx];
    if (!msg?.versions || next < 0 || next >= msg.versions.length || isStreaming) return;
    const current = msg.versionIndex ?? msg.versions.length - 1;
    const versions = msg.versions.map((v, i) =>
      i === current ? { ...v, tail: messages.slice(idx + 1) } : v,
    );
    const target = versions[next]!;
    setMessages([
      ...messages.slice(0, idx),
      { ...msg, text: target.text, attachments: target.attachments, versions, versionIndex: next },
      ...target.tail,
    ]);
  };

  const handleFeedback = (messageId: string, value: FeedbackValue) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    setFeedbackMap((prev) => ({ ...prev, [messageId]: value }));
    if (value === null) return;
    persistFeedback({
      hash: hashMessage(msg.text, msg.role),
      role: msg.role,
      value,
      snippet: msg.text.slice(0, 140),
      at: Date.now(),
    });
  };

  const handlePinToggle = (messageId: string) => {
    const next = togglePin(conversationId, messageId);
    setPinnedIds(next);
  };

  const jumpToMessage = (id: string) => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useAssistantShortcuts({
    onToggleFocus: () => {},
    onOpenHelp: () => setHelpOpen(true),
    onNewConversation: startNewConversation,
  });

  const lastAgentId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.role === "agent") return m.id;
    }
    return null;
  }, [messages]);

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    if (!onboarding.searchHintSeen) {
      setOnboarding(saveOnboarding({ searchHintSeen: true }));
    }
  }, [onboarding.searchHintSeen]);

  const spacing = density === "compact" ? "space-y-3 py-3" : "space-y-6 py-4";
  const bubbleText = density === "compact" ? "text-[13px] leading-snug" : "text-sm leading-relaxed";

  const showSearchHint = !onboarding.searchHintSeen && messages.length >= 3 && !searchOpen;

  return (
    <div data-ui-elements data-assistant-panel className="relative flex h-full min-w-[280px] flex-col" {...dropBind}>
      <header
        className={cn(
          "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-3",
          mobile ? "py-2 kb-compact" : "py-3",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label="Fermer l'assistant"
            title="Fermer l'assistant"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary/50 hover:text-foreground"
          >
            <X className="size-4" strokeWidth={1.8} />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">Assistant</p>
            <p className="kb-collapse truncate text-xs text-muted-foreground">Page : {ctx}</p>
          </div>
        </div>

        <div className="relative flex shrink-0 items-center gap-1">
          {showSearchHint && (
            <OnboardingHintBubble
              visible
              title="Recherche rapide"
              body="Ctrl+F cherche dans toute la conversation et saute au message."
              placement="bottom"
              onDismiss={() => setOnboarding(saveOnboarding({ searchHintSeen: true }))}
              className="right-0 top-full"
            />
          )}

          <IconBtn label="Nouvelle conversation (Ctrl+Shift+O)" onClick={startNewConversation}>
            <Plus className="size-4" strokeWidth={1.6} />
          </IconBtn>

          <IconBtn label="Historique" onClick={() => setHistoryOpen(true)}>
            <History className="size-4" strokeWidth={1.6} />
          </IconBtn>

          <ChatSettingsMenu
            density={density}
            onDensityChange={setDensity}
            onOpenSearch={openSearch}
            onOpenLibrary={() => setLibraryOpen(true)}
            onOpenHelp={() => setHelpOpen(true)}
            onLoadDemo={loadDemo}
          />
        </div>
      </header>

      <div className="kb-collapse flex items-center gap-2 border-b border-border px-3 py-2">
        <div className="min-w-0 flex-1">
          <ModelSelector selectedConfig={selectedConfig} onConfigChange={updateSelection} />
        </div>
        <ShareMenu
          variant="round"
          messages={messages}
          title={deriveTitle(messages)}
          createdAt={conversationCreatedAt}
        />
      </div>

      <PinnedMessagesBar
        messages={messages}
        pinnedIds={pinnedIds}
        onJump={jumpToMessage}
        onUnpin={(id) => handlePinToggle(id)}
        onClearAll={() => {
          clearPins(conversationId);
          setPinnedIds([]);
        }}
      />

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <MessageSearch
          open={searchOpen}
          messages={messages}
          scrollRef={listRef}
          onClose={() => setSearchOpen(false)}
        />

        <div
          ref={listRef}
          data-density={density}
          className={cn(
            "h-full overflow-y-auto overflow-x-hidden overscroll-contain scrollbar-none px-4 pr-10",
            spacing,
          )}
        >
          {messages.length === 0 && !isStreaming && (
            <EmptyState salutation={greeting.salutation} pitch={greeting.pitch} />
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              data-message-id={m.id}
              className={cn(
                "group/msg flex flex-col gap-1 [&:hover_[data-msg-actions]]:opacity-100 [&:focus-within_[data-msg-actions]]:opacity-100",
                m.role === "user" ? "items-end" : "items-start",
              )}
            >
              <div
                className={cn(
                  "flex w-full gap-2",
                  m.role === "user" ? "justify-end" : "justify-start",
                )}
              >
                {m.role === "agent" && (
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center">
                    <BrandLogoMark size={16} />
                  </span>
                )}

                <div
                  className={cn("min-w-0 space-y-2", m.role === "user" ? "max-w-[85%]" : "flex-1")}
                >
                  {m.role === "agent" && m.reasoning && (
                    <ReasoningBlock text={m.reasoning.text} durationMs={m.reasoning.durationMs} />
                  )}
                  {m.role === "agent" && m.steps && <StepsList steps={m.steps} />}
                  {m.attachments && m.attachments.length > 0 && (
                    <AttachmentPillRow
                      attachments={m.attachments}
                      align={m.role === "user" ? "end" : "start"}
                      onOpen={(i) => openViewer(m.attachments ?? [], i)}
                    />
                  )}
                  {m.text && (
                    <div
                      className={cn(
                        bubbleText,
                        m.role === "user" &&
                          "rounded-2xl rounded-br-md bg-primary px-4 py-2 text-primary-foreground",
                      )}
                    >
                      {m.role === "user" ? (
                        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                          {m.text}
                        </p>
                      ) : (
                        <MessageContent
                          text={m.text}
                          {...(m.id === lastAgentId && !isStreaming ? { onAnswer: (t: string) => void send(t) } : {})}
                          autoOpen={Date.now() - m.createdAt < 20_000}
                        />
                      )}
                    </div>
                  )}
                  {m.role === "agent" && m.sources && <SourcesList sources={m.sources} />}
                </div>
              </div>

              {m.role === "agent" && m.text && !isStreaming && (
                <div
                  {...(m.id !== lastAgentId ? { "data-msg-actions": "" } : {})}
                  className={cn(
                    m.id !== lastAgentId &&
                      "opacity-0 transition-opacity [@media(pointer:coarse)]:opacity-100",
                  )}
                >
                  <MessageActions
                    message={m}
                    feedback={feedbackMap[m.id] ?? null}
                    onFeedback={(v) => handleFeedback(m.id, v)}
                    onRegenerate={m.id === lastAgentId ? () => handleRegenerate(m.id) : undefined}
                    className="ml-8"
                  />
                </div>
              )}

              {m.role === "agent" && m.id === lastAgentId && m.suggestions && !isStreaming && (
                <div className="ml-8 mt-1">
                  <SuggestionChips
                    suggestions={m.suggestions}
                    onPick={(text) => void send(text)}
                    disabled={preparingSend}
                  />
                </div>
              )}

              {m.role === "user" && (m.text || (m.attachments?.length ?? 0) > 0) && (
                <div className="flex w-full items-center justify-end gap-1">
                  {m.versions && m.versions.length > 1 && (
                    <VersionSwitcher
                      index={m.versionIndex ?? m.versions.length - 1}
                      count={m.versions.length}
                      onChange={(next) => switchVersion(m.id, next)}
                      disabled={isStreaming}
                    />
                  )}
                  <div
                    data-msg-actions
                    className="opacity-0 transition-opacity [@media(pointer:coarse)]:opacity-100"
                  >
                    <PromptActions
                      message={m}
                      onRelaunch={() => handleRelaunch(m.id)}
                      onEdit={() => handleEditPrompt(m.id)}
                      disabled={isStreaming}
                    />
                  </div>
                </div>
              )}
            </div>
          ))}

          {isStreaming && (
            <div className="group/msg flex flex-col gap-1">
              <div className="flex w-full gap-2 justify-start">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center">
                  <BrandLogoMark size={16} />
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  {stream.reasoning && (
                    <ReasoningBlock text={stream.reasoning} live={!stream.text} />
                  )}
                  {stream.text ? (
                    <div className={cn(bubbleText)}>
                      <MessageContent text={stream.text} />
                    </div>
                  ) : stream.reasoning ? null : (
                    <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                      <Loader2 className="size-3.5 animate-spin" />
                      {selectedConfig.team.research === selectedConfig.team.work ? (
                        <span>
                          <span className="font-medium text-foreground/80">
                            {capabilities.work.name}{" "}
                            {
                              resolveModel(
                                selectedConfig.team.work,
                                selectedConfig.models?.work?.model,
                              ).name
                            }
                          </span>{" "}
                          cherche et rédige · {ctx}
                        </span>
                      ) : (
                        <span>
                          <span className="font-medium text-foreground/80">
                            {
                              resolveModel(
                                selectedConfig.team.research,
                                selectedConfig.models?.research?.model,
                              ).name
                            }
                          </span>{" "}
                          cherche,{" "}
                          <span className="font-medium text-foreground/80">
                            {
                              resolveModel(
                                selectedConfig.team.work,
                                selectedConfig.models?.work?.model,
                              ).name
                            }
                          </span>{" "}
                          rédige · {ctx}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {streamError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              <p className="font-medium">La réponse n'a pas pu être générée</p>
              <p className="mt-1 text-destructive/85">{streamError}</p>
            </div>
          )}
        </div>

        <PromptRail messages={messages} scrollRef={listRef} onJump={jumpToMessage} />
      </div>

      <div
        className={cn(
          "border-t border-border",
          // Sur téléphone, le panneau couvre la barre du bas : on ne garde que la
          // marge de sécurité de l'écran (barre d'accueil iPhone / gestes Android).
          mobile
            ? "kb-safe-bottom px-2.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
            : "p-3",
        )}
      >
        <div className="rounded-xl border border-border bg-background transition-colors focus-within:border-primary/50">
          {editingId && (
            <div className="flex items-center justify-between gap-2 rounded-t-xl border-b border-border/60 bg-surface/50 px-3 py-1.5 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                <Pencil className="size-3.5 shrink-0" />
                <span className="truncate">Modification du message</span>
              </span>
              <button
                type="button"
                onClick={cancelEdit}
                className="shrink-0 rounded-md px-1.5 py-0.5 font-medium text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
              >
                Annuler
              </button>
            </div>
          )}
          {attachments.length > 0 && (
            <div className="rounded-t-xl border-b border-border/60 p-2">
              <AttachmentPillRow
                attachments={attachments}
                variant="input"
                align="start"
                errors={attachmentErrors}
                onOpen={(i) => openViewer(attachments, i)}
                onRemove={
                  preparingSend
                    ? undefined
                    : (id) => {
                        const attachment = attachments.find((item) => item.id === id);
                        if (attachment?.url?.startsWith("blob:")) {
                          URL.revokeObjectURL(attachment.url);
                        }
                        attachedFiles.current.delete(id);
                        setUnreadableAttachments((current) => {
                          const next = { ...current };
                          delete next[id];
                          return next;
                        });
                        setAttachments((current) => current.filter((item) => item.id !== id));
                      }
                }
              />
            </div>
          )}

          <textarea
            ref={textareaRef}
            value={input}
            disabled={preparingSend}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={editingId ? "Modifiez votre demande…" : "Écrivez votre demande…"}
            className="kb-textarea block w-full resize-none overflow-y-auto bg-transparent px-3 pt-3 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
            style={{ minHeight: TEXTAREA_MIN_PX, maxHeight: TEXTAREA_MAX_PX }}
          />
          <div className="flex items-center gap-1 px-2 pb-2">
            <AddMenu
              ctx={ctx}
              onPickDocument={() => fileInput.current?.click()}
              onPickImage={() => imageInput.current?.click()}
              onPickContext={addContext}
            />
            <div className="ml-auto flex items-center gap-1">
              <VoiceInputButton
                disabled={isStreaming}
                className="rounded-lg border-transparent bg-transparent hover:bg-secondary/60"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => stream.abort()}
                  aria-label="Arrêter la réponse"
                  title=""
                  className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground transition-opacity hover:opacity-85"
                >
                  <span className="size-2.5 rounded-[2px] bg-current" />
                </button>
              ) : input.trim() || attachments.length > 0 || preparingSend ? (
                <button
                  type="button"
                  onClick={() => void send()}
                  aria-label="Envoyer"
                  disabled={preparingSend}
                  className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm transition-[opacity,transform] hover:opacity-90 active:scale-95 disabled:opacity-60"
                >
                  {preparingSend ? (
                    <Loader2 className="size-4 animate-spin" strokeWidth={2} />
                  ) : (
                    <ArrowUp className="size-4" strokeWidth={2.4} />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    toast.info("Mode vocal : bientôt disponible", {
                      description: "Vous pourrez parler à l'assistant et l'entendre répondre.",
                    })
                  }
                  aria-label="Mode vocal"
                  className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
                >
                  <AudioLinesIcon className="size-4" />
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="kb-collapse mt-1.5 flex min-w-0 items-center justify-between gap-2 px-0.5">
          <button
            type="button"
            onClick={addContext}
            disabled={attachments.some((a) => a.kind === "context" && a.name === ctx)}
            aria-label={`Joindre le contexte de la page ${ctx}`}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground disabled:text-foreground disabled:hover:bg-transparent"
          >
            <FileText className="size-3.5 shrink-0" />
            <span className="truncate">{ctx}</span>
            {attachments.some((a) => a.kind === "context" && a.name === ctx) ? (
              <Check className="size-3.5 shrink-0 text-primary" />
            ) : (
              <Plus className="size-3 shrink-0" />
            )}
          </button>
          <ModelMenu config={selectedConfig} onChange={updateSelection} />
        </div>
        {fileLimitNotice && (
          <p role="alert" className="mt-2 px-1 text-xs text-destructive">
            {fileLimitNotice}
          </p>
        )}
        <input
          ref={imageInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      <HistoryPanel
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        currentId={conversationId}
        onSelect={loadConversation}
        onNew={startNewConversation}
      />

      <PromptLibraryPanel
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        currentDraft={input}
        currentCtx={ctx}
        onUsePrompt={(text) => {
          setInput(text);
          requestAnimationFrame(() => textareaRef.current?.focus());
        }}
      />

      <ShortcutsHelp open={helpOpen} onOpenChange={setHelpOpen} />

      {viewer && (
        <FileViewer
          files={viewer.files}
          index={viewer.index}
          onIndexChange={(index) => setViewer((v) => (v ? { ...v, index } : v))}
          onClose={() => setViewer(null)}
          resolve={resolveViewerFile}
          store={annotationStore.current}
          edits={editedFiles.current}
          canReplace={(id) => attachments.some((a) => a.id === id)}
          onSave={(original, out, replaceIt) => {
            if (!replaceIt) {
              addFiles([out]);
              return;
            }
            // Remplace le fichier en attente par sa version modifiée.
            attachedFiles.current.set(original.id, out);
            editedFiles.current.delete(original.id);
            const isImage = out.type.startsWith("image/");
            setAttachments((current) =>
              current.map((a) => {
                if (a.id !== original.id) return a;
                if (a.url?.startsWith("blob:")) URL.revokeObjectURL(a.url);
                return {
                  ...a,
                  name: out.name,
                  size: out.size,
                  kind: isImage ? "image" : "document",
                  url: isImage ? URL.createObjectURL(out) : undefined,
                };
              }),
            );
            setViewer((v) =>
              v
                ? {
                    ...v,
                    files: v.files.map((f) =>
                      f.id === original.id ? { ...f, name: out.name, size: out.size } : f,
                    ),
                  }
                : v,
            );
          }}
        />
      )}
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  children,
  size = "size-8",
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  size?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary/50 hover:text-foreground",
        size,
      )}
    >
      {children}
    </button>
  );
}

function AddMenu({
  ctx,
  onPickDocument,
  onPickImage,
  onPickContext,
}: {
  ctx: string;
  onPickDocument: () => void;
  onPickImage: () => void;
  onPickContext: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const items = [
    {
      id: "document" as const,
      label: "Document",
      desc: "PDF, DOCX, CSV…",
      icon: FileText,
      onSelect: onPickDocument,
    },
    {
      id: "image" as const,
      label: "Image",
      desc: "PNG, JPG, capture d'écran",
      icon: ImageIcon,
      onSelect: onPickImage,
    },
    {
      id: "context" as const,
      label: "Contexte",
      desc: `Page ${ctx}`,
      icon: Link2,
      onSelect: onPickContext,
    },
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={open ? "Fermer le menu d'ajout" : "Ajouter du contenu"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground",
          open && "bg-secondary/60 text-foreground",
        )}
      >
        <Plus
          className={cn("size-4 transition-transform duration-200 ease-out", open && "rotate-45")}
          strokeWidth={1.8}
        />
      </button>

      <div
        role="menu"
        className={cn(
          "absolute bottom-full left-0 z-30 mb-2 w-60 origin-bottom-left rounded-lg border border-border bg-surface p-1 shadow-float transition-all duration-150 ease-out",
          open
            ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
            : "pointer-events-none translate-y-1 scale-95 opacity-0",
        )}
      >
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <button
              key={it.id}
              role="menuitem"
              type="button"
              onClick={() => {
                it.onSelect();
                setOpen(false);
              }}
              className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-secondary/60"
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.7} />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium leading-tight">{it.label}</span>
                <span className="mt-0.5 block truncate text-xs leading-tight text-muted-foreground">
                  {it.desc}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Ondes sonores : mode vocal. */
function AudioLinesIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className={className}
      aria-hidden
    >
      <path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3" />
    </svg>
  );
}

function EmptyState({ salutation, pitch }: { salutation: string; pitch: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4 pb-6 text-center">
      <BrandLogoMark size={40} />
      <h3 className="mt-4 text-base font-semibold leading-tight text-foreground">{salutation}</h3>
      <p className="mt-2 max-w-[34ch] text-sm leading-relaxed text-muted-foreground">{pitch}</p>
    </div>
  );
}
