// frontend/lib/crm/crm-sync.ts
//
// Tâches et affaires : le serveur est la source de vérité. Ce fichier convertit
// les enregistrements serveur vers les types de l'écran (et inversement) et
// reprend une fois les anciennes données du navigateur.

import type { Deal, Task } from "@/lib/data/mock-data";
import { createDeal, createTask } from "@server/crm/crm.functions";
import type {
  CreateDealInput,
  CreateTaskInput,
  DealRecord,
  TaskRecord,
  UpdateDealInput,
  UpdateTaskInput,
} from "@server/crm/crm.schema";

/** Anciennes tâches/affaires du navigateur, mises à part en attendant leur envoi au serveur. */
export const LEGACY_CRM_KEY = "leadcortex-anciens-crm";

const MONTHS = [
  "janv",
  "févr",
  "mars",
  "avr",
  "mai",
  "juin",
  "juil",
  "août",
  "sept",
  "oct",
  "nov",
  "déc",
];

/** "2026-02-15" -> "15 févr". */
export function formatCloseDate(iso: string | null): string {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : "—";
}

const pad = (n: number) => String(n).padStart(2, "0");

export function taskFromRecord(r: TaskRecord): Task {
  const due = r.dueAt ? new Date(r.dueAt) : null;
  const dueDate = due
    ? `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}`
    : undefined;
  const hasTime = !!due && (due.getHours() !== 0 || due.getMinutes() !== 0);
  return {
    id: r.id,
    title: r.title,
    type: r.type,
    contact: r.contact,
    due: dueDate ? "" : "Sans échéance",
    ...(dueDate ? { dueDate } : {}),
    ...(due && hasTime ? { dueTime: `${pad(due.getHours())}:${pad(due.getMinutes())}` } : {}),
    priority: r.priority,
    done: r.done,
    status: r.status,
    description: r.description,
    tags: r.tags,
    subtasks: r.subtasks,
    createdAt: r.createdAt,
    ...(r.done ? { completedAt: r.updatedAt } : {}),
  };
}

export function dealFromRecord(r: DealRecord): Deal {
  return {
    id: r.id,
    name: r.name,
    company: r.company,
    contact: r.contact,
    amount: r.amount,
    stage: r.stage,
    probability: r.probability,
    close: formatCloseDate(r.closeDate),
    ...(r.closeDate ? { closeDate: r.closeDate } : {}),
    nextStep: r.nextStep,
    notes: r.notes,
  };
}

function dueAt(t: Pick<Task, "dueDate" | "dueTime">): string | null {
  if (!t.dueDate) return null;
  const d = new Date(`${t.dueDate}T${t.dueTime || "00:00"}:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Champs de l'écran que le serveur ne stocke pas (recurrence, reminder, category, estimate, completedAt) : ignorés. */
export function toTaskPatch(p: Partial<Task>): UpdateTaskInput["patch"] {
  const out: UpdateTaskInput["patch"] = {};
  if (p.title !== undefined) out.title = p.title;
  if (p.type !== undefined) out.type = p.type;
  if (p.priority !== undefined) out.priority = p.priority;
  if (p.status !== undefined) out.status = p.status;
  if (p.done !== undefined) out.done = p.done;
  if (p.description !== undefined) out.description = p.description;
  if (p.tags !== undefined) out.tags = p.tags;
  if (p.subtasks !== undefined) out.subtasks = p.subtasks;
  if ("dueDate" in p || "dueTime" in p) out.dueAt = dueAt(p);
  return out;
}

export function toTaskInput(
  t: Omit<Task, "id" | "done"> & { done?: boolean },
  prospectId?: string | null,
): CreateTaskInput {
  return {
    title: t.title,
    type: t.type,
    priority: t.priority,
    status: t.status ?? "todo",
    done: t.done ?? false,
    prospectId: prospectId ?? null,
    dueAt: dueAt(t),
    description: t.description ?? "",
    tags: t.tags ?? [],
    subtasks: t.subtasks ?? [],
  };
}

export function toDealPatch(p: Partial<Omit<Deal, "id">>): UpdateDealInput["patch"] {
  const out: UpdateDealInput["patch"] = {};
  if (p.name !== undefined) out.name = p.name;
  if (p.amount !== undefined) out.amount = p.amount;
  if (p.stage !== undefined) out.stage = p.stage;
  if (p.probability !== undefined) out.probability = Math.round(p.probability);
  if (p.closeDate !== undefined) out.closeDate = p.closeDate || null;
  if (p.nextStep !== undefined) out.nextStep = p.nextStep;
  if (p.notes !== undefined) out.notes = p.notes;
  return out;
}

export function toDealInput(d: Omit<Deal, "id">, prospectId?: string | null): CreateDealInput {
  const link = [d.company && `Entreprise : ${d.company}`, d.contact && `Contact : ${d.contact}`];
  const notes = [d.notes, ...(prospectId ? [] : link)].filter(Boolean).join("\n");
  return {
    name: d.name,
    prospectId: prospectId ?? null,
    amount: Math.max(0, d.amount || 0),
    currency: "eur",
    stage: d.stage,
    probability: Math.min(100, Math.max(0, Math.round(d.probability || 0))),
    closeDate: d.closeDate && /^\d{4}-\d{2}-\d{2}$/.test(d.closeDate) ? d.closeDate : null,
    nextStep: d.nextStep ?? "",
    notes,
  };
}

function readLegacy(): { tasks: Task[]; deals: Deal[] } | null {
  const raw = window.localStorage.getItem(LEGACY_CRM_KEY);
  if (raw === null) return null;
  try {
    const p = JSON.parse(raw);
    // Les entrées sans titre seraient refusées par le serveur : on les écarte.
    const valid = (x: unknown, key: string) =>
      Array.isArray(x) ? x.filter((i) => typeof i?.[key] === "string" && i[key].trim()) : [];
    return { tasks: valid(p?.tasks, "title"), deals: valid(p?.deals, "name") };
  } catch {
    return { tasks: [], deals: [] };
  }
}

/**
 * Envoie une fois les anciennes tâches et affaires au serveur, puis efface la clé.
 * Chaque élément envoyé est retiré tout de suite : en cas d'échec (erreur levée),
 * il ne reste que ce qui n'est pas parti, pour réessayer sans doublon.
 * Le contact d'une tâche (un simple nom) est replacé dans la description.
 */
export async function migrateLocalCrm(): Promise<void> {
  const legacy = readLegacy();
  if (!legacy) return;
  const save = () => window.localStorage.setItem(LEGACY_CRM_KEY, JSON.stringify(legacy));
  while (legacy.tasks.length) {
    const t = legacy.tasks[0];
    const note = t.contact ? `Contact : ${t.contact}` : "";
    await createTask({
      data: toTaskInput({ ...t, description: [t.description, note].filter(Boolean).join("\n") }),
    });
    legacy.tasks.shift();
    save();
  }
  while (legacy.deals.length) {
    await createDeal({ data: toDealInput(legacy.deals[0]) });
    legacy.deals.shift();
    save();
  }
  window.localStorage.removeItem(LEGACY_CRM_KEY);
}
