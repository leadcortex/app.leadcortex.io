// frontend/hooks/use-drop-target.ts
// Déclare une zone qui accepte des fichiers déposés. Le dépôt se fait sur toute la page :
// la couche globale (GlobalDropLayer) choisit la bonne zone et lui confie les fichiers.

"use client";

import { useCallback, useEffect, useId, useRef, useSyncExternalStore } from "react";
import {
  getActiveDropId,
  registerDropTarget,
  subscribeActiveDrop,
  type DropLayer,
} from "@/lib/files/drop-registry";

export type UseDropTargetOptions = {
  label: string;
  onFiles: (files: File[]) => void;
  layer?: DropLayer;
  accept?: string;
  single?: boolean;
  enabled?: boolean;
  /** Suivre l'état « zone choisie » (re-rendu au début et à la fin du glisser). */
  track?: boolean;
};

const noop = () => () => {};

export function useDropTarget({
  label,
  onFiles,
  layer = "page",
  accept,
  single,
  enabled = true,
  track = true,
}: UseDropTargetOptions) {
  const id = useId();
  const elRef = useRef<HTMLElement | null>(null);
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;

  useEffect(() => {
    if (!enabled) return;
    return registerDropTarget({
      id,
      label,
      layer,
      accept,
      single,
      element: () => elRef.current,
      onFiles: (files) => onFilesRef.current(files),
    });
  }, [id, label, layer, accept, single, enabled]);

  const isActive = useSyncExternalStore(
    track ? subscribeActiveDrop : noop,
    () => getActiveDropId() === id,
    () => false,
  );

  const ref = useCallback((el: HTMLElement | null) => {
    elRef.current = el;
  }, []);

  return { ref, isActive };
}
