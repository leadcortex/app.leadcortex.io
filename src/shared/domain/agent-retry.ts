// src/shared/domain/agent-retry.ts
//
// Persévérance de l'agent : quand une commande échoue, le modèle reçoit l'échec et
// propose un plan corrigé. Au plus MAX_ATTEMPTS plans par demande, donc au plus
// MAX_ATTEMPTS - 1 appels IA de relance (chacun passe par le quota).

import type { AgentCommand } from "./agent";

export const MAX_ATTEMPTS = 3;

export type AgentFailure = { command: AgentCommand; output: string };

export type RetryDeps = {
  /** Exécute et affiche une commande (étape « A exécuté »). */
  runCommand: (command: AgentCommand) => Promise<{ ok: boolean; output: string }>;
  /** Redemande un plan au modèle avec les échecs ; vide : le modèle n'a plus de piste. */
  replan: (failures: AgentFailure[]) => Promise<AgentCommand[]>;
  cancelled: () => boolean;
};

export type RetryResult = {
  status: "done" | "stopped" | "gave_up";
  attempts: number;
  failures: AgentFailure[];
};

export async function runWithRetries(first: AgentCommand[], deps: RetryDeps): Promise<RetryResult> {
  const failures: AgentFailure[] = [];
  let commands = first;
  let attempts = 0;
  while (attempts < MAX_ATTEMPTS) {
    attempts++;
    let failed = false;
    for (const command of commands) {
      if (deps.cancelled()) return { status: "stopped", attempts, failures };
      const result = await deps.runCommand(command);
      if (!result.ok) {
        failures.push({ command, output: result.output });
        failed = true;
        break;
      }
    }
    if (!failed) return { status: "done", attempts, failures };
    if (deps.cancelled()) return { status: "stopped", attempts, failures };
    if (attempts === MAX_ATTEMPTS) break;
    commands = await deps.replan(failures);
    if (deps.cancelled()) return { status: "stopped", attempts, failures };
    if (commands.length === 0) break;
  }
  return { status: "gave_up", attempts, failures };
}

const describe = (c: AgentCommand) => {
  const { type, ...rest } = c;
  const detail = Object.values(rest).filter(Boolean).join(" ");
  return detail ? `${type} « ${detail} »` : type;
};

/** Message final après abandon : ce qui a été essayé, une ligne par échec. */
export function giveUpMessage({ attempts, failures }: RetryResult): string {
  const tried = failures.map((f, i) => `${i + 1}. ${describe(f.command)} : ${f.output}`).join("\n");
  return `Je n'ai pas réussi après ${attempts} essai${attempts > 1 ? "s" : ""}. Ce que j'ai tenté :\n${tried}\nPrécisez l'activité ou la ville et je réessaie.`;
}

/** Échecs en texte compact pour la requête au modèle (limites du schéma serveur). */
export const failuresForModel = (failures: AgentFailure[]) =>
  failures.slice(-MAX_ATTEMPTS).map((f) => ({
    command: JSON.stringify(f.command).slice(0, 500),
    output: f.output.slice(0, 500),
  }));
