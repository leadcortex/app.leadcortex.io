// frontend/lib/__tests__/crm-sync.test.ts
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dealFromRecord,
  LEGACY_CRM_KEY,
  migrateLocalCrm,
  taskFromRecord,
  toTaskPatch,
} from "@/lib/crm/crm-sync";
import type { DealRecord, TaskRecord } from "@server/crm/crm.schema";

const mocks = vi.hoisted(() => ({ createTask: vi.fn(), createDeal: vi.fn() }));
vi.mock("@server/crm/crm.functions", () => mocks);

const record: TaskRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Appeler",
  type: "call",
  priority: "high",
  status: "done",
  done: true,
  prospectId: null,
  contact: "Jean Morel",
  dueAt: new Date(2026, 1, 15, 14, 30).toISOString(),
  description: "",
  tags: [],
  subtasks: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

describe("conversion serveur -> écran", () => {
  it("dérive dueDate et dueTime de dueAt", () => {
    const t = taskFromRecord(record);
    expect(t).toMatchObject({ dueDate: "2026-02-15", dueTime: "14:30", contact: "Jean Morel" });
    expect(t.completedAt).toBe(record.updatedAt);
  });

  it("tâche sans échéance", () => {
    const t = taskFromRecord({ ...record, dueAt: null, done: false });
    expect(t.dueDate).toBeUndefined();
    expect(t.due).toBe("Sans échéance");
    expect(t.completedAt).toBeUndefined();
  });

  it("recompose dueAt à l'envoi", () => {
    expect(toTaskPatch({ dueDate: "2026-02-15", dueTime: "14:30" }).dueAt).toBe(record.dueAt);
    expect(toTaskPatch({ dueDate: undefined, dueTime: undefined }).dueAt).toBeNull();
    expect(toTaskPatch({ category: "Relance" })).toEqual({});
  });

  it("formate la date de clôture d'une affaire", () => {
    const d = dealFromRecord({
      id: "d",
      name: "A",
      company: "Acme",
      contact: "",
      amount: 1200,
      stage: "proposal",
      probability: 40,
      closeDate: "2026-02-15",
      nextStep: "",
      notes: "",
    } as DealRecord);
    expect(d).toMatchObject({ close: "15 févr", closeDate: "2026-02-15", amount: 1200 });
  });
});

describe("migration localStorage", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.createTask.mockReset().mockResolvedValue({});
    mocks.createDeal.mockReset().mockResolvedValue({});
  });

  const legacy = {
    tasks: [
      {
        id: "t1",
        title: "A",
        type: "call",
        priority: "med",
        contact: "Jean",
        due: "",
        done: false,
      },
      { id: "t2", title: "B", type: "email", priority: "low", contact: "", due: "", done: true },
    ],
    deals: [
      {
        id: "d1",
        name: "D",
        company: "Acme",
        contact: "Jean",
        amount: 10,
        stage: "won",
        probability: 100,
        close: "",
      },
    ],
  };

  it("envoie tout puis efface la clé", async () => {
    localStorage.setItem(LEGACY_CRM_KEY, JSON.stringify(legacy));
    await migrateLocalCrm();
    expect(mocks.createTask).toHaveBeenCalledTimes(2);
    expect(mocks.createTask.mock.calls[0][0].data.description).toBe("Contact : Jean");
    expect(mocks.createDeal).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(LEGACY_CRM_KEY)).toBeNull();
  });

  it("garde ce qui n'est pas parti en cas d'échec, sans doublon au second essai", async () => {
    localStorage.setItem(LEGACY_CRM_KEY, JSON.stringify(legacy));
    mocks.createTask.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("Hors ligne"));
    await expect(migrateLocalCrm()).rejects.toThrow();
    expect(JSON.parse(localStorage.getItem(LEGACY_CRM_KEY)!).tasks).toHaveLength(1);
    await migrateLocalCrm();
    expect(mocks.createTask).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem(LEGACY_CRM_KEY)).toBeNull();
  });

  it("ne fait rien sans ancienne donnée", async () => {
    await migrateLocalCrm();
    expect(mocks.createTask).not.toHaveBeenCalled();
  });
});
