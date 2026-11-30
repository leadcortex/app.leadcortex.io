// frontend/lib/state/crm-sync.ts
//
// Synchronise les données CRM du store avec la base Postgres.
//  1. Au montage de l'espace /app : chargement des données de l'utilisateur.
//     Si la base est vide et que le navigateur contient déjà des données
//     (ancienne version locale), elles sont importées une fois.
//  2. Ensuite, chaque modification locale est envoyée en arrière-plan
//     (regroupée, par lots), sans changer le comportement de l'interface.

import { useEffect, useRef } from "react";

import { loadCrmData, syncCrmChanges, type CrmSnapshot } from "@server/crm/crm.functions";
import { MAX_OPERATIONS_PER_SYNC, type CrmKind } from "@server/crm/crm-schemas";

import { useAppStore, type CrmCollections } from "./store";
import {
  chunkOperations,
  computeCrmDiff,
  hashRecord,
  type CrmDeleteOp,
  type CrmUpsertOp,
  type SyncedSnapshot,
} from "./crm-sync-core";

const KIND_TO_KEY = {
  lead: "leads",
  company: "companies",
  deal: "deals",
  task: "tasks",
  sequence: "sequences",
} as const satisfies Record<CrmKind, keyof CrmCollections>;

const KINDS = Object.keys(KIND_TO_KEY) as CrmKind[];
const DEBOUNCE_MS = 800;
const RETRY_DELAYS_MS = [3_000, 10_000, 30_000, 60_000];
const MAX_BATCH_BYTES = 900_000;

function emptySynced(): Record<CrmKind, SyncedSnapshot> {
  return {
    lead: new Map(),
    company: new Map(),
    deal: new Map(),
    task: new Map(),
    sequence: new Map(),
  };
}

function snapshotToCollections(snapshot: CrmSnapshot): CrmCollections {
  const toItems = (kind: CrmKind) =>
    snapshot[kind].map((record) => ({ ...record.data, id: record.id }));
  return {
    leads: toItems("lead") as unknown as CrmCollections["leads"],
    companies: toItems("company") as unknown as CrmCollections["companies"],
    deals: toItems("deal") as unknown as CrmCollections["deals"],
    tasks: toItems("task") as unknown as CrmCollections["tasks"],
    sequences: toItems("sequence") as unknown as CrmCollections["sequences"],
  };
}

export function useCrmServerSync(): void {
  const store = useAppStore();
  const { hydrated, crmSyncMode, setCrmSyncMode, replaceCrmCollections, setSyncStatus } = store;

  const collections: CrmCollections = {
    leads: store.leads,
    companies: store.companies,
    deals: store.deals,
    tasks: store.tasks,
    sequences: store.sequences,
  };
  const latest = useRef(collections);
  latest.current = collections;

  const synced = useRef(emptySynced());
  const startedRef = useRef(false);
  const flushing = useRef(false);
  const rerun = useRef(false);
  const retryIndex = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  const warnedInvalid = useRef(new Set<string>());
  const modeRef = useRef(crmSyncMode);
  modeRef.current = crmSyncMode;

  // 1. Chargement initial.
  useEffect(() => {
    if (!hydrated || startedRef.current) return;
    startedRef.current = true;
    setCrmSyncMode("loading");

    loadCrmData()
      .then((snapshot) => {
        const serverIsEmpty = KINDS.every((kind) => snapshot[kind].length === 0);
        const local = latest.current;
        const localHasData = Object.values(local).some((items) => items.length > 0);

        const next = emptySynced();
        if (!serverIsEmpty || !localHasData) {
          const loaded = snapshotToCollections(snapshot);
          for (const kind of KINDS) {
            for (const record of snapshot[kind]) {
              const item = loaded[KIND_TO_KEY[kind]].find((x) => x.id === record.id);
              if (item)
                next[kind].set(record.id, { hash: hashRecord(item), position: record.position });
            }
          }
          synced.current = next;
          replaceCrmCollections(loaded);
        } else {
          // Base vide + données locales : premier passage, on importe tout.
          synced.current = next;
          dirty.current = true;
        }
        setCrmSyncMode("server");
      })
      .catch((error: unknown) => {
        console.warn("[crm-sync] Chargement depuis le serveur impossible, mode local.", error);
        setCrmSyncMode("local");
      });
  }, [hydrated, setCrmSyncMode, replaceCrmCollections]);

  // 2. Envoi des modifications.
  useEffect(() => {
    if (crmSyncMode !== "server") return;

    async function flush(): Promise<void> {
      if (modeRef.current !== "server") return;
      if (flushing.current) {
        rerun.current = true;
        return;
      }
      flushing.current = true;
      try {
        const upserts: CrmUpsertOp[] = [];
        const deletes: CrmDeleteOp[] = [];
        for (const kind of KINDS) {
          const items = latest.current[KIND_TO_KEY[kind]] as { id: string }[];
          const diff = computeCrmDiff(kind, items, synced.current[kind]);
          upserts.push(...diff.upserts);
          deletes.push(...diff.deletes);
          for (const bad of diff.invalid) {
            // Élément non valide : on le marque pour ne pas réessayer en boucle.
            synced.current[kind].set(bad.id, { hash: bad.hash, position: bad.position });
            const key = `${kind}:${bad.id}`;
            if (!warnedInvalid.current.has(key)) {
              warnedInvalid.current.add(key);
              console.warn(`[crm-sync] Élément ignoré (données invalides) : ${key}`);
            }
          }
        }

        if (upserts.length === 0 && deletes.length === 0) {
          dirty.current = false;
          return;
        }

        setSyncStatus("syncing");
        const batches = chunkOperations(upserts, deletes, {
          maxOps: MAX_OPERATIONS_PER_SYNC,
          maxBytes: MAX_BATCH_BYTES,
        });
        for (const batch of batches) {
          if (modeRef.current !== "server") return;
          await syncCrmChanges({ data: batch });
          for (const del of batch.deletes) synced.current[del.kind].delete(del.id);
          for (const up of batch.upserts) {
            const item = (latest.current[KIND_TO_KEY[up.kind]] as { id: string }[]).find(
              (x) => x.id === up.id,
            );
            // On mémorise la version envoyée ; si l'élément a encore changé
            // entre-temps, le prochain passage le renverra.
            synced.current[up.kind].set(up.id, {
              hash: item ? hashRecord(item) : "",
              position: up.position,
            });
          }
        }
        retryIndex.current = 0;
        dirty.current = false;
        setSyncStatus("synced");
        window.setTimeout(() => setSyncStatus("idle"), 2_000);
      } catch (error) {
        console.warn("[crm-sync] Échec de l'enregistrement, nouvel essai prévu.", error);
        setSyncStatus("error");
        const delay = RETRY_DELAYS_MS[Math.min(retryIndex.current, RETRY_DELAYS_MS.length - 1)]!;
        retryIndex.current += 1;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void flush(), delay);
      } finally {
        flushing.current = false;
        if (rerun.current) {
          rerun.current = false;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => void flush(), DEBOUNCE_MS);
        }
      }
    }

    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer.current);
  }, [
    crmSyncMode,
    store.leads,
    store.companies,
    store.deals,
    store.tasks,
    store.sequences,
    setSyncStatus,
  ]);

  // 3. Prévenir avant de fermer l'onglet si des modifications ne sont pas encore enregistrées.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (modeRef.current === "server" && (dirty.current || flushing.current)) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
}
