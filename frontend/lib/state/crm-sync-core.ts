// frontend/lib/state/crm-sync-core.ts
//
// Logique pure (sans React) de la synchronisation CRM : calcul des positions
// et des différences entre l'état local et ce que le serveur a déjà reçu.

import { crmDataSchemas, type CrmKind } from "@server/crm/crm-schemas";

export type SyncedEntry = { hash: string; position: number };
export type SyncedSnapshot = Map<string, SyncedEntry>;

export type CrmUpsertOp = {
  kind: CrmKind;
  id: string;
  position: number;
  data: Record<string, unknown>;
};
export type CrmDeleteOp = { kind: CrmKind; id: string };

const MIN_GAP = 1e-6;

/**
 * Attribue une position (tri décroissant) à chaque id en conservant au maximum
 * les positions déjà connues : on garde la plus longue sous-suite déjà
 * correctement ordonnée et on ne recalcule que les éléments déplacés/nouveaux.
 * Ainsi, ajouter un élément en tête ou en déplacer un seul n'envoie qu'une
 * mise à jour, pas toute la liste.
 */
export function assignPositions(ids: string[], previous: Map<string, number>): number[] {
  const n = ids.length;
  const known = ids.map((id) => previous.get(id));

  // Plus longue sous-suite strictement décroissante des positions connues
  // (algorithme patience, O(n log n)).
  const tailsIdx: number[] = [];
  const parent = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const p = known[i];
    if (p === undefined) continue;
    let lo = 0;
    let hi = tailsIdx.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((known[tailsIdx[mid]!] as number) > p) lo = mid + 1;
      else hi = mid;
    }
    parent[i] = lo > 0 ? tailsIdx[lo - 1]! : -1;
    tailsIdx[lo] = i;
  }
  const keep = new Array<boolean>(n).fill(false);
  let cursor = tailsIdx.length > 0 ? tailsIdx[tailsIdx.length - 1]! : -1;
  while (cursor !== -1) {
    keep[cursor] = true;
    cursor = parent[cursor]!;
  }

  const result = new Array<number>(n);
  let i = 0;
  while (i < n) {
    if (keep[i]) {
      result[i] = known[i] as number;
      i++;
      continue;
    }
    let j = i;
    while (j < n && !keep[j]) j++;
    const upper = i > 0 ? result[i - 1]! : Number.POSITIVE_INFINITY;
    const lower = j < n ? (known[j] as number) : Number.NEGATIVE_INFINITY;
    const count = j - i;
    for (let k = 0; k < count; k++) {
      let value: number;
      if (upper === Number.POSITIVE_INFINITY && lower === Number.NEGATIVE_INFINITY) {
        value = count - k;
      } else if (upper === Number.POSITIVE_INFINITY) {
        value = lower + (count - k);
      } else if (lower === Number.NEGATIVE_INFINITY) {
        value = upper - (k + 1);
      } else {
        value = upper - ((upper - lower) * (k + 1)) / (count + 1);
      }
      result[i + k] = value;
    }
    i = j;
  }

  // Si l'espace entre deux positions devient trop petit (beaucoup d'insertions
  // au même endroit), on renumérote tout proprement.
  for (let k = 1; k < n; k++) {
    if (!(result[k - 1]! - result[k]! > MIN_GAP)) {
      return ids.map((_, index) => n - index);
    }
  }
  return result;
}

export type CrmDiff = {
  upserts: CrmUpsertOp[];
  deletes: CrmDeleteOp[];
  /** Éléments refusés par la validation (jamais envoyés). */
  invalid: { id: string; hash: string; position: number }[];
};

export function hashRecord(item: { id: string }): string {
  return JSON.stringify(item);
}

export function computeCrmDiff(
  kind: CrmKind,
  items: { id: string }[],
  synced: SyncedSnapshot,
): CrmDiff {
  const previousPositions = new Map<string, number>();
  for (const [id, entry] of synced) previousPositions.set(id, entry.position);

  const seen = new Set<string>();
  const unique = items.filter((item) => {
    if (typeof item?.id !== "string" || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  const positions = assignPositions(
    unique.map((item) => item.id),
    previousPositions,
  );

  const upserts: CrmUpsertOp[] = [];
  const invalid: CrmDiff["invalid"] = [];
  unique.forEach((item, index) => {
    const position = positions[index]!;
    const hash = hashRecord(item);
    const previous = synced.get(item.id);
    if (previous && previous.hash === hash && previous.position === position) return;

    const { id, ...rest } = item as { id: string } & Record<string, unknown>;
    const parsed = crmDataSchemas[kind].safeParse(rest);
    if (!parsed.success || !/^[A-Za-z0-9_.:-]{1,64}$/.test(id)) {
      invalid.push({ id, hash, position });
      return;
    }
    upserts.push({ kind, id, position, data: parsed.data as Record<string, unknown> });
  });

  const deletes: CrmDeleteOp[] = [];
  for (const id of synced.keys()) {
    if (!seen.has(id)) deletes.push({ kind, id });
  }

  return { upserts, deletes, invalid };
}

/** Découpe les opérations en lots (nombre et taille bornés). */
export function chunkOperations(
  upserts: CrmUpsertOp[],
  deletes: CrmDeleteOp[],
  options: { maxOps: number; maxBytes: number },
): { upserts: CrmUpsertOp[]; deletes: CrmDeleteOp[] }[] {
  const batches: { upserts: CrmUpsertOp[]; deletes: CrmDeleteOp[] }[] = [];
  let current = { upserts: [] as CrmUpsertOp[], deletes: [] as CrmDeleteOp[] };
  let ops = 0;
  let bytes = 0;

  const flush = () => {
    if (ops > 0) batches.push(current);
    current = { upserts: [], deletes: [] };
    ops = 0;
    bytes = 0;
  };

  for (const del of deletes) {
    if (ops >= options.maxOps) flush();
    current.deletes.push(del);
    ops++;
    bytes += 80;
  }
  for (const up of upserts) {
    const size = JSON.stringify(up).length;
    if (ops >= options.maxOps || (ops > 0 && bytes + size > options.maxBytes)) flush();
    current.upserts.push(up);
    ops++;
    bytes += size;
  }
  flush();
  return batches;
}
