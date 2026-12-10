// frontend/hooks/use-sequences.ts
// Séquences côté serveur : lecture avec TanStack Query, écritures qui rafraîchissent la liste.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getSequence,
  getSequenceSendStatus,
  listEnrollments,
  listSequences,
  previewSequenceStep,
} from "@server/sequences/sequences.functions";

export const SEQUENCES_KEY = ["sequences"] as const;

export function useSequences() {
  return useQuery({ queryKey: SEQUENCES_KEY, queryFn: () => listSequences(), retry: false });
}

export function useSequence(id: string) {
  return useQuery({
    queryKey: [...SEQUENCES_KEY, id],
    queryFn: () => getSequence({ data: { id } }),
    retry: false,
  });
}

export function useEnrollments(id: string) {
  return useQuery({
    queryKey: [...SEQUENCES_KEY, id, "enrollments"],
    queryFn: () => listEnrollments({ data: { id } }),
    retry: false,
  });
}

export function useSendStatus(id: string) {
  return useQuery({
    queryKey: [...SEQUENCES_KEY, id, "send-status"],
    queryFn: () => getSequenceSendStatus({ data: { id } }),
    retry: false,
    refetchInterval: 60_000,
  });
}

export function useStepPreview(sequenceId: string, stepId: string, prospectId: string | null) {
  return useQuery({
    queryKey: [...SEQUENCES_KEY, sequenceId, "preview", stepId, prospectId],
    queryFn: () => previewSequenceStep({ data: { sequenceId, stepId, prospectId: prospectId! } }),
    enabled: prospectId !== null,
    retry: false,
  });
}

/** Rafraîchit la liste et les fiches après une écriture. */
export function useRefreshSequences() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: SEQUENCES_KEY });
}

export function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Une erreur est survenue.";
}
