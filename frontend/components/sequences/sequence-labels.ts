// frontend/components/sequences/sequence-labels.ts
import type { EnrollmentStatus, SequenceStatus } from "@server/sequences/sequences.schema";

export const STATUS_LABEL: Record<SequenceStatus, string> = {
  draft: "Brouillon",
  active: "Active",
  paused: "En pause",
  archived: "Archivée",
};

export const STEP_LABEL = { email: "Email", linkedin: "LinkedIn", call: "Appel" } as const;

export const ENROLLMENT_LABEL: Record<EnrollmentStatus, string> = {
  active: "En cours",
  paused: "En pause",
  replied: "A répondu",
  finished: "Terminé",
  unsubscribed: "Désinscrit",
  error: "Erreur",
};
