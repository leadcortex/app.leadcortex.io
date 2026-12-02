// frontend/hooks/use-file-drop.ts
// Ancienne API de dépôt, désormais branchée sur le dépôt global (toute la page) :
// `bind` se pose sur l'élément qui représente la zone, `isDragging` indique qu'elle est choisie.

"use client";

import { useDropTarget } from "@/hooks/use-drop-target";
import type { DropLayer } from "@/lib/files/drop-registry";

export type UseFileDropOptions = {
  onDrop: (files: File[]) => void;
  filter?: (file: File) => boolean;
  enabled?: boolean;
  /** Où vont les fichiers : « dans l'assistant IA ». */
  label?: string;
  layer?: DropLayer;
  accept?: string;
  /** Mettre à jour `isDragging` (re-rendu de la zone au début et à la fin du glisser). */
  track?: boolean;
};

export function useFileDrop({
  onDrop,
  filter,
  enabled = true,
  label = "ici",
  layer = "page",
  accept,
  track = false,
}: UseFileDropOptions) {
  const { ref, isActive } = useDropTarget({
    label,
    layer,
    accept,
    enabled,
    track,
    onFiles: (files) => {
      const kept = filter ? files.filter(filter) : files;
      if (kept.length) onDrop(kept);
    },
  });
  return { isDragging: isActive, bind: { ref } };
}
