// frontend/components/sequences/send-notice.tsx
// État réel de l'envoi automatique d'une séquence.

import { useSendStatus } from "@/hooks/use-sequences";

const when = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  });

export function SequenceSendNotice({
  sequenceId,
  active,
}: {
  sequenceId: string;
  active: boolean;
}) {
  const { data } = useSendStatus(sequenceId);
  if (!data) return null;

  const text = !data.gmailConnected
    ? "Connectez Gmail (page E-mails) pour que la séquence puisse envoyer."
    : !active
      ? "Séquence inactive : rien n'est envoyé. Activez-la pour lancer les envois."
      : data.nextSendAt
        ? `Prochain envoi au plus tôt ${when(data.nextSendAt)} (heure de Paris).`
        : "Aucun envoi prévu : inscrivez des prospects.";

  return (
    <div className="space-y-1 rounded-xl border border-border bg-surface/50 px-4 py-3 text-sm">
      <p>{text}</p>
      <p className="text-muted-foreground tabular-nums">
        Envoyés aujourd'hui : {data.sentToday} / {data.dailyCap} · du lundi au vendredi, 8 h à 18 h
        · arrêt automatique dès qu'un prospect répond.
      </p>
    </div>
  );
}
