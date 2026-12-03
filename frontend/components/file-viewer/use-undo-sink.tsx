// frontend/components/file-viewer/use-undo-sink.tsx
// Annuler / rétablir fiables, même quand Ctrl+Z n'arrive jamais à la page.
//
// Certaines fenêtres (applications de bureau, menus Édition) captent Ctrl+Z pour lancer
// l'annulation native du navigateur au lieu d'envoyer la touche à la page : un dessin ou
// un tableau ne l'entendent donc jamais (alors que Ctrl+Maj+Z passe). On garde un champ
// invisible qui a le focus pendant la modification et dont l'historique natif suit le nôtre :
// chaque action y écrit un caractère ; l'annulation native de ce champ déclenche la nôtre.

"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

export type HistoryHandlers = {
  undo: () => void;
  redo: () => void;
  /** Touches du clavier pendant que le champ invisible a le focus (navigation, raccourcis). */
  key?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
};

export type UndoSink = {
  /** À appeler après chaque action enregistrée dans l'historique. */
  record: () => void;
  undo: () => void;
  redo: () => void;
  /** Redonne le focus au champ invisible (sans faire défiler). */
  focus: () => void;
  /** Branche l'historique de l'éditeur actif. `native` : l'éditeur gère lui-même son historique (texte). */
  bind: (handlers: HistoryHandlers | null, native?: boolean) => void;
  isSink: (el: EventTarget | null) => boolean;
  element: React.ReactNode;
};

export function useUndoSink(): UndoSink {
  const ref = useRef<HTMLTextAreaElement>(null);
  const handlers = useRef<HistoryHandlers | null>(null);
  const native = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onInput = (e: Event) => {
      const type = (e as InputEvent).inputType;
      if (type === "historyUndo") handlers.current?.undo();
      else if (type === "historyRedo") handlers.current?.redo();
    };
    el.addEventListener("input", onInput);
    return () => el.removeEventListener("input", onInput);
  }, []);

  const focus = useCallback(() => {
    const el = ref.current;
    if (!el || native.current || !handlers.current) return;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
  }, []);

  const record = useCallback(() => {
    if (!handlers.current) return;
    const el = ref.current;
    if (!el || native.current) return;
    const previous = document.activeElement as HTMLElement | null;
    el.focus({ preventScroll: true });
    // Déplacer le curseur avant d'écrire sépare chaque action dans l'historique natif.
    el.setSelectionRange(0, 0);
    document.execCommand("insertText", false, "·");
    if (
      previous &&
      previous !== el &&
      previous.isConnected &&
      previous.matches("input, textarea, [contenteditable='true']")
    ) {
      previous.focus({ preventScroll: true });
    }
  }, []);

  const run = useCallback((command: "undo" | "redo") => {
    const h = handlers.current;
    if (!h) return;
    if (native.current) {
      h[command]();
      return;
    }
    const el = ref.current;
    el?.focus({ preventScroll: true });
    // L'annulation native déclenche l'événement « historyUndo » → handlers ; sinon, directe.
    if (!el || !document.execCommand(command)) h[command]();
  }, []);

  return useMemo<UndoSink>(
    () => ({
      record,
      focus,
      undo: () => run("undo"),
      redo: () => run("redo"),
      bind: (h, isNative = false) => {
        handlers.current = h;
        native.current = isNative;
        if (ref.current) ref.current.value = "";
      },
      isSink: (t) => t === ref.current,
      element: (
        <textarea
          ref={ref}
          aria-hidden
          tabIndex={-1}
          // Téléphone : ce champ invisible ne doit jamais ouvrir le clavier.
          inputMode="none"
          autoComplete="off"
          spellCheck={false}
          className="pointer-events-none fixed left-0 top-0 size-px resize-none overflow-hidden border-0 p-0 opacity-0"
          onKeyDown={(e) => {
            const mod = e.ctrlKey || e.metaKey;
            const k = e.key.toLowerCase();
            // Annuler / rétablir : laissés au navigateur (→ historyUndo / historyRedo).
            if (mod && (k === "z" || k === "y")) return;
            handlers.current?.key?.(e);
            // Le reste ne doit pas écrire dans ce champ.
            if (k.length === 1 || k === "backspace" || k === "delete" || k === "enter")
              e.preventDefault();
          }}
          onPaste={(e) => e.preventDefault()}
          onCut={(e) => e.preventDefault()}
          onDrop={(e) => e.preventDefault()}
        />
      ),
    }),
    [record, focus, run],
  );
}
