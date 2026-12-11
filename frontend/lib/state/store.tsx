// frontend/lib/state/store.tsx

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type {
  Lead,
  Company,
  Task,
  Deal,
  Email,
  Meeting,
  Conversation,
  Workflow,
  FormItem,
  ListItem,
  Visitor,
  CallItem,
} from "../data/mock-data";
import {
  errorMessage,
  fetchAllLeads,
  isServerId,
  serverBulkUpdate,
  serverCreateLead,
  serverImport,
  serverRestore,
  serverTrash,
  serverUpdateLead,
  toServerInput,
  toServerPatch,
} from "../people/lead-sync";
import { toast } from "sonner";
import {
  dealFromRecord,
  LEGACY_CRM_KEY,
  migrateLocalCrm,
  taskFromRecord,
  toDealInput,
  toDealPatch,
  toTaskInput,
  toTaskPatch,
} from "../crm/crm-sync";
import {
  LEGACY_COMPANIES_KEY,
  companyFromServer,
  fetchAllCompanies,
  migrateLocalCompanies,
  toCompanyInput,
  toCompanyPatch,
} from "../companies/company-sync";
import {
  createCompany as serverCreateCompany,
  deleteCompany as serverDeleteCompany,
  syncCompaniesFromProspects,
  updateCompany as serverUpdateCompany,
} from "@server/companies/companies.functions";
import {
  createDeal,
  createTask,
  deleteDeal,
  deleteTask,
  listDeals,
  listTasks,
  updateDeal,
  updateTask,
} from "@server/crm/crm.functions";
import type { ParsedLeadInput } from "@shared/domain/lead";

import type { EmailLabel } from "@shared/types/email-types";

export type SequenceStep = {
  id: string;
  type: "email" | "linkedin" | "call";
  subject?: string;
  content: string;
  delay: number;
};

export type SequenceSettings = {
  dailyLimit: number;
  sendWindowStart: string;
  sendWindowEnd: string;
  sendDays: string[];
  timezone: string;
  stopOnReply: boolean;
  trackOpens: boolean;
  trackClicks: boolean;
  priority: "low" | "normal" | "high";
};

export type Sequence = {
  id: string;
  name: string;
  steps: number;
  leads: number;
  opens: string;
  replies: string;
  status: "active" | "paused" | "draft";
  description?: string;
  objective?: string;
  audience?: string;
  tags?: string[];
  stepsDetail?: SequenceStep[];
  settings?: SequenceSettings;
  createdAt?: string;
};

export const DEFAULT_SEQUENCE_SETTINGS: SequenceSettings = {
  dailyLimit: 50,
  sendWindowStart: "09:00",
  sendWindowEnd: "18:00",
  sendDays: ["Lun", "Mar", "Mer", "Jeu", "Ven"],
  timezone: "Europe/Paris",
  stopOnReply: true,
  trackOpens: true,
  trackClicks: true,
  priority: "normal",
};

export type SequenceCreateInput = {
  name: string;
  description?: string;
  objective?: string;
  audience?: string;
  tags?: string[];
  status?: Sequence["status"];
  stepsDetail: SequenceStep[];
  settings?: SequenceSettings;
};

export type UndoEntry = {
  id: string;
  label: string;
  revert: () => void;
  expiresAt: number;
};

type State = {
  version: number;
  user: {
    name: string | null;
    email: string | null;
    avatarUrl: string | null;
    plan: string | null;
  };
  /** Copie en mémoire des prospects du serveur (jamais enregistrée dans le navigateur). */
  leads: Lead[];
  leadsStatus: "idle" | "loading" | "ready" | "error";
  /** Entreprises du serveur (jamais enregistrées dans le navigateur). */
  companies: Company[];
  companiesStatus: "idle" | "loading" | "ready" | "error";
  tasks: Task[];
  /** Tâches et affaires viennent du serveur (jamais enregistrées dans le navigateur). */
  crmStatus: "idle" | "loading" | "ready" | "error";
  sequences: Sequence[];
  workflows: Workflow[];
  deals: Deal[];
  emails: Email[];
  meetings: Meeting[];
  conversations: Conversation[];
  forms: FormItem[];
  lists: ListItem[];
  visitors: Visitor[];
  calls: CallItem[];
  labels: EmailLabel[];
  snoozedEmails: Record<string, string>;
  activity: { id: string; label: string; detail: string; status: string; time: string }[];
  notifications: NotificationItem[];
  syncStatus: "idle" | "syncing" | "synced" | "error";
};

export type NotificationItem = {
  id: string;
  label: string;
  time: string;
  read: boolean;
  important?: boolean;
  saved?: boolean;
  kind?: "info" | "success" | "warning" | "tokens" | "message" | "email";
  detail?: string;
  href?: string;
  meta?: Record<string, unknown>;
};

const MAX_SECONDARY_NOTIFICATIONS = 50;

function trimSecondaryNotifications(notifications: NotificationItem[]): NotificationItem[] {
  const secondary = notifications.filter((notification) => !notification.important);
  const retainedIds = new Set(
    secondary
      .filter((notification) => notification.saved)
      .slice(0, MAX_SECONDARY_NOTIFICATIONS)
      .map((notification) => notification.id),
  );
  let remainingSlots = MAX_SECONDARY_NOTIFICATIONS - retainedIds.size;

  for (const notification of secondary) {
    if (!notification.saved && remainingSlots > 0) {
      retainedIds.add(notification.id);
      remainingSlots -= 1;
    }
  }

  return notifications.filter(
    (notification) => notification.important || retainedIds.has(notification.id),
  );
}

function normalizeNotifications(value: unknown): NotificationItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const notifications = value.filter(
    (notification): notification is NotificationItem =>
      !!notification &&
      typeof notification === "object" &&
      typeof notification.id === "string" &&
      !notification.id.startsWith("demo-") &&
      typeof notification.label === "string" &&
      typeof notification.time === "string" &&
      typeof notification.read === "boolean",
  );
  return trimSecondaryNotifications(
    notifications.map((notification) =>
      notification.id === "n1" && notification.label.startsWith("Bienvenue sur Sonavit")
        ? { ...notification, label: "Bienvenue sur Sonavit" }
        : notification,
    ),
  );
}

type Actions = {
  setUser: (user: State["user"]) => void;
  clearUser: () => void;

  toggleTask: (id: string) => void;
  addTask: (t: Omit<Task, "id" | "done">) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  deleteTask: (id: string) => void;

  toggleLeadSaved: (id: string) => void;
  /** Ajout immédiat à l'écran, enregistré ensuite sur le serveur (retiré en cas d'échec). */
  addLead: (l: Omit<Lead, "id"> & { id?: string }) => Lead;
  /** Création attendue : renvoie le prospect enregistré, ou lève une erreur lisible. */
  createLead: (l: Omit<Lead, "id">) => Promise<Lead>;
  updateLead: (id: string, patch: Partial<Lead>) => void;
  /** Met à la corbeille un prospect (restaurable). */
  deleteLead: (id: string) => void;
  loadLeads: () => Promise<void>;
  loadCrm: () => Promise<void>;
  trashLeads: (ids: string[]) => Promise<string[]>;
  restoreLeads: (ids: string[]) => Promise<Lead[]>;
  bulkUpdateLeads: (
    ids: string[],
    patch: { stage?: Lead["stage"]; saved?: boolean },
  ) => Promise<void>;
  importLeads: (
    inputs: ParsedLeadInput[],
    onProgress?: (done: number) => void,
  ) => Promise<{ created: number; duplicates: number; ids: string[] }>;

  toggleCompanySaved: (id: string) => void;
  addCompany: (c: Omit<Company, "id"> & { id?: string }) => Company;
  updateCompany: (id: string, patch: Partial<Company>) => void;
  deleteCompany: (id: string) => void;

  addSequence: (s: SequenceCreateInput) => Sequence;
  updateSequence: (id: string, patch: Partial<Sequence>) => void;
  deleteSequence: (id: string) => void;
  /** Remet une séquence supprimée à sa place (bouton « Annuler »). */
  restoreSequence: (seq: Sequence, index: number) => void;
  duplicateSequence: (id: string) => void;
  toggleSequenceStatus: (id: string) => void;

  toggleWorkflowStatus: (id: string) => void;
  advanceDealStage: (id: string) => void;
  addDeal: (d: Omit<Deal, "id">) => Deal;
  updateDeal: (id: string, patch: Partial<Omit<Deal, "id">>) => void;
  deleteDeal: (id: string) => void;
  /** Remet une opportunité supprimée à sa place (bouton « Annuler »). */
  restoreDeal: (deal: Deal, index: number) => void;

  markEmailRead: (id: string) => void;
  markAllEmailsRead: () => void;
  toggleEmailRead: (id: string) => void;

  toggleEmailStar: (id: string) => void;
  archiveEmail: (id: string) => void;
  unarchiveEmail: (id: string) => void;
  deleteEmail: (id: string) => void;
  restoreEmail: (id: string) => void;
  moveEmailToFolder: (id: string, folder: string) => void;
  snoozeEmail: (id: string, until: string) => void;
  unsnoozeEmail: (id: string) => void;

  toggleEmailLabel: (emailId: string, labelId: string) => void;
  addEmailLabel: (label: EmailLabel) => void;
  deleteEmailLabel: (id: string) => void;

  saveDraft: (draft: Email) => void;
  deleteDraft: (id: string) => void;
  scheduleEmail: (email: Email, at: string) => void;
  sendEmail: (email: Email) => void;

  addActivity: (label: string, detail: string) => void;
  markNotificationsRead: (ids?: string[]) => void;
  markNotificationRead: (id: string) => void;
  markNotificationUnread: (id: string) => void;
  toggleNotificationSaved: (id: string) => void;
  deleteNotification: (id: string) => void;
  deleteNotifications: (ids: string[]) => void;
  restoreNotifications: (items: NotificationItem[], order: string[]) => void;
  deleteReadNotifications: () => void;
  addNotification: (n: Omit<NotificationItem, "id" | "time" | "read"> & { id?: string }) => void;
  addList: (name: string, type: "people" | "company") => void;
  deleteList: (id: string) => void;
  toggleFormStatus: (id: string) => void;
  addForm: (f: Omit<FormItem, "id" | "submissions" | "conversion">) => FormItem;
  updateForm: (id: string, patch: Partial<Omit<FormItem, "id">>) => void;
  deleteForm: (id: string) => void;
  /** Remet un formulaire supprimé à sa place (bouton « Annuler »). */
  restoreForm: (form: FormItem, index: number) => void;
  duplicateForm: (id: string) => void;
  addWorkflow: (w: Workflow) => void;
  duplicateWorkflow: (id: string) => void;
  deleteWorkflow: (id: string) => void;
  reset: () => void;
  syncData: () => Promise<void>;
  setSyncStatus: (status: State["syncStatus"]) => void;
  setLeads: (leads: Lead[]) => void;
  /** Applique une liste (annuler, rétablir, réordonner) : les entreprises en moins sont
   * supprimées du serveur, celles en plus y sont recréées. */
  setCompanies: (companies: Company[]) => void;
  loadCompanies: () => Promise<void>;
  /** Création attendue : renvoie l'entreprise enregistrée, ou lève une erreur lisible. */
  createCompany: (c: Omit<Company, "id">) => Promise<Company>;

  pushUndo: (entry: UndoEntry) => void;
  undoLastAction: () => void;
  clearUndo: () => void;
};

type Runtime = { hydrated: boolean };

const STORAGE_KEY = "leadcortex-state-v1";
export const LEGACY_LEADS_KEY = "leadcortex-anciens-prospects";
const CURRENT_VERSION = 3;

const initialState: State = {
  version: CURRENT_VERSION,
  user: { name: null, email: null, avatarUrl: null, plan: null },
  leads: [],
  leadsStatus: "idle",
  companies: [],
  companiesStatus: "idle",
  tasks: [],
  crmStatus: "idle",
  sequences: [],
  workflows: [],
  deals: [],
  emails: [],
  meetings: [],
  conversations: [],
  forms: [],
  lists: [],
  visitors: [],
  calls: [],
  labels: [
    { id: "label-important", name: "Important", color: "var(--destructive)" },
    { id: "label-client", name: "Client", color: "var(--primary)" },
    { id: "label-interne", name: "Interne", color: "var(--chart-4)" },
    { id: "label-a-faire", name: "À faire", color: "var(--warning)" },
  ],
  snoozedEmails: {},
  activity: [],
  notifications: [{ id: "n1", label: "Bienvenue sur Sonavit", time: "à l'instant", read: false }],
  syncStatus: "idle",
};

const Ctx = createContext<(State & Actions & Runtime) | null>(null);

const UNDO_TTL_MS = 8000;

function uniqueId(prefix: string): string {
  return `${prefix}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function enrichCompanyFromLead(company: Company, lead: Lead): Company {
  const next = { ...company };
  if ((!next.industry || next.industry === "—") && lead.industry) {
    next.industry = lead.industry;
  }
  if ((!next.location || next.location === "—") && lead.location) {
    next.location = lead.location;
  }
  if (!next.companyLogoUrl && lead.companyLogoUrl) {
    next.companyLogoUrl = lead.companyLogoUrl;
  }
  return next;
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(initialState);
  const [hydrated, setHydrated] = useState(false);
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // Les prospects viennent du serveur. Les anciens prospects du navigateur sont
        // mis à part une fois, pour pouvoir les importer (voir Importer un CSV).
        if (parsed && Array.isArray(parsed.leads)) {
          if (parsed.leads.length > 0 && !localStorage.getItem(LEGACY_LEADS_KEY)) {
            localStorage.setItem(LEGACY_LEADS_KEY, JSON.stringify(parsed.leads));
          }
          delete parsed.leads;
        }
        // Tâches et affaires viennent du serveur : les anciennes sont mises à part une fois,
        // puis envoyées au serveur (voir migrateLocalCrm).
        if (parsed && (Array.isArray(parsed.tasks) || Array.isArray(parsed.deals))) {
          const tasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
          const deals = Array.isArray(parsed.deals) ? parsed.deals : [];
          if (tasks.length + deals.length > 0 && !localStorage.getItem(LEGACY_CRM_KEY)) {
            localStorage.setItem(LEGACY_CRM_KEY, JSON.stringify({ tasks, deals }));
          }
        }
        delete parsed?.tasks;
        delete parsed?.deals;
        // Entreprises : même principe (voir migrateLocalCompanies).
        if (Array.isArray(parsed?.companies)) {
          if (parsed.companies.length > 0 && !localStorage.getItem(LEGACY_COMPANIES_KEY)) {
            localStorage.setItem(LEGACY_COMPANIES_KEY, JSON.stringify(parsed.companies));
          }
        }
        delete parsed?.companies;
        delete parsed?.companiesStatus;
        if (parsed?.version === CURRENT_VERSION) {
          const persistedNotifications = normalizeNotifications(parsed.notifications);
          setState((s) => ({
            ...s,
            ...parsed,
            ...(persistedNotifications
              ? {
                  notifications: trimSecondaryNotifications(persistedNotifications),
                }
              : {}),
            user: initialState.user,
          }));
        } else if (parsed?.version === 2) {
          const persistedNotifications = normalizeNotifications(parsed.notifications);
          setState((s) => ({
            ...s,
            ...parsed,
            version: CURRENT_VERSION,
            labels: s.labels,
            snoozedEmails: parsed.snoozedEmails ?? {},
            ...(persistedNotifications ? { notifications: persistedNotifications } : {}),
            user: initialState.user,
          }));
        } else {
          localStorage.removeItem(STORAGE_KEY);
          setState(initialState);
        }
      }
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const {
        user: _user,
        leads: _leads,
        leadsStatus: _status,
        tasks: _tasks,
        deals: _deals,
        crmStatus: _crm,
        companies: _companies,
        companiesStatus: _companiesStatus,
        ...persistedState
      } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedState));
    } catch {}
  }, [state, hydrated]);

  useEffect(() => {
    if (!undoEntry) return;
    const delay = Math.max(0, undoEntry.expiresAt - Date.now());
    const timer = window.setTimeout(() => setUndoEntry(null), delay);
    return () => window.clearTimeout(timer);
  }, [undoEntry]);

  const update = useCallback(
    <K extends keyof State>(k: K, v: State[K] | ((prev: State[K]) => State[K])) => {
      setState((s) => ({
        ...s,
        [k]: typeof v === "function" ? (v as (p: State[K]) => State[K])(s[k]) : v,
      }));
    },
    [],
  );

  const setUser = useCallback((user: State["user"]) => {
    setState((s) => ({ ...s, user }));
  }, []);

  const clearUser = useCallback(() => {
    setState((s) => ({
      ...s,
      user: initialState.user,
      leads: [],
      leadsStatus: "idle",
      tasks: [],
      deals: [],
      crmStatus: "idle",
      companies: [],
      companiesStatus: "idle",
    }));
  }, []);

  // Dernier état connu, pour annuler une modification refusée par le serveur.
  const stateRef = useRef(state);
  stateRef.current = state;

  const addActivity = useCallback((label: string, detail: string) => {
    setState((s) => ({
      ...s,
      activity: [
        { id: `a${Date.now()}`, label, detail, status: "active" as const, time: "à l'instant" },
        ...s.activity,
      ].slice(0, 12),
    }));
  }, []);

  const syncData = useCallback(async () => {
    try {
      setState((s) => ({ ...s, syncStatus: "syncing" }));
      await new Promise((resolve) => setTimeout(resolve, 1500));
      setState((s) => ({ ...s, syncStatus: "synced" }));
      setTimeout(() => setState((s) => ({ ...s, syncStatus: "idle" })), 3000);
    } catch {
      setState((s) => ({ ...s, syncStatus: "error" }));
      setTimeout(() => setState((s) => ({ ...s, syncStatus: "idle" })), 5000);
    }
  }, []);

  const setSyncStatus = useCallback((status: State["syncStatus"]) => {
    setState((s) => ({ ...s, syncStatus: status }));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const interval = setInterval(
      () => {
        if (state.syncStatus === "idle") syncData();
      },
      5 * 60 * 1000,
    );
    return () => clearInterval(interval);
  }, [hydrated, state.syncStatus, syncData]);

  const pushUndo = useCallback((entry: UndoEntry) => setUndoEntry(entry), []);
  const undoLastAction = useCallback(() => {
    setUndoEntry((current) => {
      current?.revert();
      return null;
    });
  }, []);
  const clearUndo = useCallback(() => setUndoEntry(null), []);

  // Fiches entreprises des prospects : créées par le serveur, un passage à la fois
  // (un appel pendant un passage en relance un seul après).
  const syncCompanies = useMemo(() => {
    let running = false;
    let again = false;
    const run = async (): Promise<void> => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const created = (await syncCompaniesFromProspects()).map(companyFromServer);
        if (created.length) {
          setState((s) => {
            const known = new Set(s.companies.map((c) => c.id));
            return {
              ...s,
              companies: [...created.filter((c) => !known.has(c.id)), ...s.companies],
            };
          });
        }
      } catch {
        // Sans gravité : le prochain chargement refera le passage.
      } finally {
        running = false;
      }
      if (again) {
        again = false;
        await run();
      }
    };
    return run;
  }, []);

  // Prospects : écran mis à jour tout de suite, serveur ensuite ; un refus du
  // serveur remet l'écran dans l'état d'avant et affiche la raison.
  const leadActions = useMemo(() => {
    const insertLocal = (lead: Lead) =>
      setState((s) => ({
        ...s,
        leads: [lead, ...s.leads.filter((l) => l.id !== lead.id)],
      }));
    const replaceLocal = (id: string, lead: Lead | undefined) =>
      setState((s) => ({
        ...s,
        leads: lead
          ? s.leads.map((l) => (l.id === id ? lead : l))
          : s.leads.filter((l) => l.id !== id),
      }));
    const fail = (error: unknown) => toast.error(errorMessage(error));

    const updateLead = (id: string, patch: Partial<Lead>) => {
      const before = stateRef.current.leads.find((l) => l.id === id);
      if (!before) return;
      let serverPatch;
      try {
        serverPatch = toServerPatch(patch);
      } catch (error) {
        fail(error);
        return;
      }
      setState((s) => ({
        ...s,
        leads: s.leads.map((l) => (l.id === id ? { ...l, ...patch, id: l.id } : l)),
      }));
      if (!isServerId(id)) {
        toast.info("Enregistrement du prospect en cours, réessayez dans un instant.");
        replaceLocal(id, before);
        return;
      }
      serverUpdateLead(id, serverPatch).then(
        (saved) => {
          replaceLocal(id, saved);
          if (patch.company) void syncCompanies();
        },
        (error) => {
          replaceLocal(id, before);
          fail(error);
        },
      );
    };

    const trashLeads = async (ids: string[]) => {
      const serverIds = ids.filter(isServerId);
      const removed = stateRef.current.leads.filter((l) => ids.includes(l.id));
      setState((s) => ({ ...s, leads: s.leads.filter((l) => !ids.includes(l.id)) }));
      try {
        const done: string[] = [];
        for (let i = 0; i < serverIds.length; i += 500) {
          done.push(...(await serverTrash(serverIds.slice(i, i + 500))).ids);
        }
        return done;
      } catch (error) {
        setState((s) => ({ ...s, leads: [...removed, ...s.leads] }));
        fail(error);
        return [];
      }
    };

    return {
      loadLeads: async () => {
        setState((s) => ({ ...s, leadsStatus: "loading" }));
        try {
          const leads = await fetchAllLeads();
          setState((s) => ({ ...s, leads, leadsStatus: "ready" }));
        } catch {
          setState((s) => ({ ...s, leadsStatus: "error" }));
        }
      },
      createLead: async (l: Omit<Lead, "id">) => {
        const saved = await serverCreateLead(toServerInput(l));
        insertLocal(saved);
        void syncCompanies();
        return saved;
      },
      addLead: (l: Omit<Lead, "id"> & { id?: string }) => {
        const draft: Lead = { stage: "new", saved: false, tags: [], ...l, id: uniqueId("tmp-") };
        let input: ParsedLeadInput;
        try {
          input = toServerInput(draft);
        } catch (error) {
          fail(error);
          return draft;
        }
        insertLocal(draft);
        serverCreateLead(input).then(
          (saved) => {
            replaceLocal(draft.id, saved);
            void syncCompanies();
          },
          (error) => {
            replaceLocal(draft.id, undefined);
            fail(error);
          },
        );
        return draft;
      },
      updateLead,
      deleteLead: (id: string) => void trashLeads([id]),
      trashLeads,
      restoreLeads: async (ids: string[]) => {
        try {
          const restored = await serverRestore(ids.filter(isServerId));
          setState((s) => ({
            ...s,
            leads: [...restored, ...s.leads.filter((l) => !restored.some((r) => r.id === l.id))],
          }));
          return restored;
        } catch (error) {
          fail(error);
          return [];
        }
      },
      bulkUpdateLeads: async (ids: string[], patch: { stage?: Lead["stage"]; saved?: boolean }) => {
        const before = stateRef.current.leads;
        setState((s) => ({
          ...s,
          leads: s.leads.map((l) => (ids.includes(l.id) ? { ...l, ...patch } : l)),
        }));
        try {
          const serverIds = ids.filter(isServerId);
          for (let i = 0; i < serverIds.length; i += 500) {
            await serverBulkUpdate(serverIds.slice(i, i + 500), patch);
          }
        } catch (error) {
          setState((s) => ({ ...s, leads: before }));
          fail(error);
          throw error;
        }
      },
      importLeads: async (inputs: ParsedLeadInput[], onProgress?: (done: number) => void) => {
        const { created, duplicates } = await serverImport(inputs, onProgress);
        setState((s) => ({ ...s, leads: [...created, ...s.leads] }));
        void syncCompanies();
        return { created: created.length, duplicates, ids: created.map((l) => l.id) };
      },
    };
  }, []);

  // Tâches et affaires : même principe que les prospects (écran tout de suite,
  // serveur ensuite ; un refus remet l'écran comme avant et affiche la raison).
  const crmActions = useMemo(() => {
    const fail = (error: unknown) => toast.error(errorMessage(error));
    const prospectIdOf = (name: string) => {
      const n = name.trim().toLowerCase();
      const lead = n
        ? stateRef.current.leads.find((l) => l.name.trim().toLowerCase() === n)
        : undefined;
      return lead && isServerId(lead.id) ? lead.id : null;
    };
    // Remplace l'élément id (undefined = le retire) ; "at" le remet à sa place.
    const put = <K extends "tasks" | "deals">(
      key: K,
      id: string,
      item?: State[K][number],
      at?: number,
    ) =>
      setState((s) => {
        const list = s[key] as { id: string }[];
        const next = item
          ? list.some((x) => x.id === id)
            ? list.map((x) => (x.id === id ? item : x))
            : at === undefined
              ? [item, ...list]
              : [...list.slice(0, at), item, ...list.slice(at)]
          : list.filter((x) => x.id !== id);
        return { ...s, [key]: next };
      });
    const pending = () => toast.info("Enregistrement en cours, réessayez dans un instant.");

    const patchTask = (id: string, patch: Partial<Task>) => {
      const before = stateRef.current.tasks.find((t) => t.id === id);
      if (!before) return;
      if (!isServerId(id)) return pending();
      put("tasks", id, { ...before, ...patch, id });
      const serverPatch = toTaskPatch(patch);
      if (Object.keys(serverPatch).length === 0) return;
      updateTask({ data: { id, patch: serverPatch } }).then(
        (r) => put("tasks", id, { ...taskFromRecord(r), ...localOnly(patch, before) }),
        (error) => {
          put("tasks", id, before);
          fail(error);
        },
      );
    };
    // Champs gardés en mémoire seulement (non stockés par le serveur).
    const localOnly = (patch: Partial<Task>, before: Task): Partial<Task> => ({
      recurrence: patch.recurrence ?? before.recurrence,
      reminder: patch.reminder ?? before.reminder,
      category: patch.category ?? before.category,
      estimate: patch.estimate ?? before.estimate,
    });
    const patchDeal = (id: string, patch: Partial<Omit<Deal, "id">>) => {
      const before = stateRef.current.deals.find((d) => d.id === id);
      if (!before) return;
      if (!isServerId(id)) return pending();
      put("deals", id, { ...before, ...patch });
      const serverPatch = toDealPatch(patch);
      if (Object.keys(serverPatch).length === 0) return;
      updateDeal({ data: { id, patch: serverPatch } }).then(
        (r) => put("deals", id, dealFromRecord(r)),
        (error) => {
          put("deals", id, before);
          fail(error);
        },
      );
    };
    const insertDeal = (draft: Deal, at?: number) => {
      put("deals", draft.id, draft, at);
      createDeal({ data: toDealInput(draft, prospectIdOf(draft.contact)) }).then(
        (r) => put("deals", draft.id, dealFromRecord(r)),
        (error) => {
          put("deals", draft.id, undefined);
          fail(error);
        },
      );
    };

    return {
      loadCrm: async () => {
        setState((s) => ({ ...s, crmStatus: "loading" }));
        try {
          await migrateLocalCrm().catch((error) => {
            toast.error(
              errorMessage(
                error,
                "Vos anciennes tâches et affaires n'ont pas pu être transférées.",
              ),
            );
          });
          const [tasks, deals] = await Promise.all([listTasks(), listDeals()]);
          setState((s) => ({
            ...s,
            tasks: tasks.map(taskFromRecord),
            deals: deals.map(dealFromRecord),
            crmStatus: "ready",
          }));
        } catch (error) {
          setState((s) => ({ ...s, crmStatus: "error" }));
          toast.error(errorMessage(error, "Tâches et affaires indisponibles pour le moment."));
        }
      },
      toggleTask: (id: string) => {
        const t = stateRef.current.tasks.find((x) => x.id === id);
        if (!t) return;
        const done = !t.done;
        patchTask(id, {
          done,
          status: done ? "done" : t.status === "done" ? "todo" : (t.status ?? "todo"),
          completedAt: done ? new Date().toISOString() : undefined,
        });
      },
      addTask: (t: Omit<Task, "id" | "done">) => {
        const draft: Task = { ...t, id: uniqueId("tmp-"), done: false };
        put("tasks", draft.id, draft);
        createTask({ data: toTaskInput(draft, prospectIdOf(t.contact)) }).then(
          (r) => put("tasks", draft.id, { ...taskFromRecord(r), ...localOnly(draft, draft) }),
          (error) => {
            put("tasks", draft.id, undefined);
            fail(error);
          },
        );
      },
      updateTask: patchTask,
      toggleSubtask: (taskId: string, subtaskId: string) => {
        const t = stateRef.current.tasks.find((x) => x.id === taskId);
        if (t) {
          patchTask(taskId, {
            subtasks: (t.subtasks ?? []).map((x) =>
              x.id === subtaskId ? { ...x, done: !x.done } : x,
            ),
          });
        }
      },
      deleteTask: (id: string) => {
        const index = stateRef.current.tasks.findIndex((t) => t.id === id);
        const before = stateRef.current.tasks[index];
        if (!before) return;
        if (!isServerId(id)) return pending();
        put("tasks", id, undefined);
        deleteTask({ data: { id } }).catch((error) => {
          put("tasks", id, before, index);
          fail(error);
        });
      },
      advanceDealStage: (id: string) => {
        const d = stateRef.current.deals.find((x) => x.id === id);
        const order: Deal["stage"][] = ["qualified", "proposal", "negotiation", "won"];
        const i = d ? order.indexOf(d.stage) : -1;
        if (!d || i < 0 || i >= order.length - 1) return;
        const next = order[i + 1];
        patchDeal(id, {
          stage: next,
          probability: next === "won" ? 100 : Math.min(100, d.probability + 20),
        });
      },
      addDeal: (d: Omit<Deal, "id">) => {
        const draft: Deal = { id: uniqueId("tmp-"), ...d };
        insertDeal(draft);
        return draft;
      },
      updateDeal: patchDeal,
      deleteDeal: (id: string) => {
        const index = stateRef.current.deals.findIndex((d) => d.id === id);
        const before = stateRef.current.deals[index];
        if (!before) return;
        if (!isServerId(id)) return pending();
        put("deals", id, undefined);
        deleteDeal({ data: { id } }).catch((error) => {
          put("deals", id, before, index);
          fail(error);
        });
      },
      // L'affaire supprimée est recréée côté serveur (nouvel identifiant).
      restoreDeal: (deal: Deal, index: number) => {
        if (stateRef.current.deals.some((d) => d.id === deal.id)) return;
        insertDeal(
          { ...deal, id: uniqueId("tmp-") },
          Math.max(0, Math.min(index, stateRef.current.deals.length)),
        );
      },
    };
  }, []);

  // Entreprises : même principe que les tâches (écran tout de suite, serveur ensuite).
  const companyActions = useMemo(() => {
    const fail = (error: unknown) => toast.error(errorMessage(error));
    const pending = () => toast.info("Enregistrement en cours, réessayez dans un instant.");
    const put = (id: string, item?: Company, at?: number) =>
      setState((s) => {
        const list = s.companies;
        const next = item
          ? list.some((x) => x.id === id)
            ? list.map((x) => (x.id === id ? item : x))
            : at === undefined
              ? [item, ...list]
              : [...list.slice(0, at), item, ...list.slice(at)]
          : list.filter((x) => x.id !== id);
        return { ...s, companies: next };
      });
    const withLeadDetails = (company: Company) =>
      stateRef.current.leads
        .filter((l) => l.company.trim().toLowerCase() === company.name.trim().toLowerCase())
        .reduce(enrichCompanyFromLead, company);
    const draftOf = (c: Omit<Company, "id">): Company =>
      withLeadDetails({
        ...c,
        id: uniqueId("tmp-"),
        industry: c.industry || "—",
        location: c.location || "—",
        size: c.size || "—",
        revenue: c.revenue || "—",
        employees: c.employees ?? 0,
        intent: c.intent ?? "warm",
        saved: c.saved ?? false,
        tags: c.tags ?? [],
      });
    const insert = (draft: Company, at?: number) => {
      put(draft.id, draft, at);
      serverCreateCompany({ data: toCompanyInput(draft) }).then(
        (saved) => put(draft.id, companyFromServer(saved)),
        (error) => {
          put(draft.id, undefined);
          fail(error);
        },
      );
    };
    const patchCompany = (id: string, patch: Partial<Company>) => {
      const before = stateRef.current.companies.find((c) => c.id === id);
      if (!before) return;
      if (!isServerId(id)) return pending();
      put(id, { ...before, ...patch, id });
      // Renommer l'entreprise renomme aussi ses prospects (enregistrés sur le serveur).
      const oldName = before.name.trim().toLowerCase();
      const newName = patch.name?.trim();
      if (newName && newName.toLowerCase() !== oldName) {
        for (const lead of stateRef.current.leads) {
          if (lead.company.trim().toLowerCase() === oldName) {
            leadActions.updateLead(lead.id, { company: newName });
          }
        }
      }
      serverUpdateCompany({ data: { id, patch: toCompanyPatch(patch) } }).then(
        (saved) => put(id, companyFromServer(saved)),
        (error) => {
          put(id, before);
          fail(error);
        },
      );
    };
    const removeCompany = (id: string) => {
      const index = stateRef.current.companies.findIndex((c) => c.id === id);
      const before = stateRef.current.companies[index];
      if (!before) return;
      if (!isServerId(id)) return pending();
      put(id, undefined);
      serverDeleteCompany({ data: { id } }).catch((error) => {
        put(id, before, index);
        fail(error);
      });
    };

    return {
      loadCompanies: async () => {
        setState((s) => ({ ...s, companiesStatus: "loading" }));
        try {
          const companies = await fetchAllCompanies();
          const migrated = await migrateLocalCompanies(companies).catch((error) => {
            toast.error(
              errorMessage(
                error,
                "Vos anciennes entreprises n'ont pas toutes pu être transférées.",
              ),
            );
            return [];
          });
          setState((s) => ({
            ...s,
            companies: [...migrated, ...companies],
            companiesStatus: "ready",
          }));
          void syncCompanies();
        } catch (error) {
          setState((s) => ({ ...s, companiesStatus: "error" }));
          toast.error(errorMessage(error, "Entreprises indisponibles pour le moment."));
        }
      },
      addCompany: (c: Omit<Company, "id"> & { id?: string }) => {
        const draft = draftOf(c);
        insert(draft);
        return draft;
      },
      createCompany: async (c: Omit<Company, "id">) => {
        const saved = companyFromServer(
          await serverCreateCompany({ data: toCompanyInput(draftOf(c)) }),
        );
        put(saved.id, saved);
        return saved;
      },
      updateCompany: patchCompany,
      toggleCompanySaved: (id: string) => {
        const c = stateRef.current.companies.find((x) => x.id === id);
        if (c) patchCompany(id, { saved: !c.saved });
      },
      deleteCompany: removeCompany,
      setCompanies: (next: Company[]) => {
        const current = stateRef.current.companies;
        const nextIds = new Set(next.map((c) => c.id));
        const currentIds = new Set(current.map((c) => c.id));
        // L'ordre reste à l'écran seulement ; les entreprises revenues sont recréées.
        setState((s) => ({ ...s, companies: next }));
        for (const c of current) if (!nextIds.has(c.id)) removeCompanyQuiet(c);
        next.forEach((c, at) => {
          if (!currentIds.has(c.id)) {
            put(c.id, undefined);
            insert({ ...c, id: uniqueId("tmp-") }, at);
          }
        });
      },
    };

    // Suppression déjà retirée de l'écran par l'appelant.
    function removeCompanyQuiet(c: Company) {
      if (!isServerId(c.id)) return;
      serverDeleteCompany({ data: { id: c.id } }).catch((error) => {
        put(c.id, c);
        fail(error);
      });
    }
  }, [leadActions, syncCompanies]);

  const actions: Actions = useMemo(
    () => ({
      setUser,
      clearUser,

      ...crmActions,

      toggleLeadSaved: (id) => {
        const lead = stateRef.current.leads.find((l) => l.id === id);
        if (lead) leadActions.updateLead(id, { saved: !lead.saved });
      },
      ...leadActions,

      ...companyActions,

      addSequence: (input) => {
        const newSequence: Sequence = {
          id: `seq${Date.now()}`,
          name: input.name,
          steps: input.stepsDetail.length,
          leads: 0,
          opens: "0%",
          replies: "0%",
          status: input.status ?? "draft",
          description: input.description ?? "",
          objective: input.objective ?? "",
          audience: input.audience ?? "",
          tags: input.tags ?? [],
          stepsDetail: input.stepsDetail,
          settings: input.settings ?? DEFAULT_SEQUENCE_SETTINGS,
          createdAt: new Date().toISOString(),
        };
        update("sequences", (xs) => [newSequence, ...xs]);
        return newSequence;
      },
      updateSequence: (id, patch) =>
        update("sequences", (xs) =>
          xs.map((x) => {
            if (x.id !== id) return x;
            const next = { ...x, ...patch, id: x.id };
            if (patch.stepsDetail) next.steps = patch.stepsDetail.length;
            return next;
          }),
        ),
      deleteSequence: (id) => update("sequences", (xs) => xs.filter((x) => x.id !== id)),
      restoreSequence: (seq, index) =>
        update("sequences", (xs) => {
          if (xs.some((x) => x.id === seq.id)) return xs;
          const next = [...xs];
          next.splice(Math.max(0, Math.min(index, next.length)), 0, seq);
          return next;
        }),
      duplicateSequence: (id) =>
        update("sequences", (xs) => {
          const src = xs.find((x) => x.id === id);
          if (!src) return xs;
          return [
            {
              ...src,
              id: `seq${Date.now()}`,
              name: `${src.name} (copie)`,
              status: "draft" as const,
              leads: 0,
              opens: "0%",
              replies: "0%",
              createdAt: new Date().toISOString(),
            },
            ...xs,
          ];
        }),
      toggleSequenceStatus: (id) =>
        update("sequences", (xs) =>
          xs.map((x) =>
            x.id === id ? { ...x, status: x.status === "active" ? "paused" : "active" } : x,
          ),
        ),

      toggleWorkflowStatus: (id) =>
        update("workflows", (xs) =>
          xs.map((x) =>
            x.id === id ? { ...x, status: x.status === "active" ? "draft" : "active" } : x,
          ),
        ),
      markEmailRead: (id) =>
        update("emails", (es) => es.map((e) => (e.id === id ? { ...e, unread: false } : e))),
      markAllEmailsRead: () => update("emails", (es) => es.map((e) => ({ ...e, unread: false }))),
      toggleEmailRead: (id) =>
        update("emails", (es) => es.map((e) => (e.id === id ? { ...e, unread: !e.unread } : e))),

      toggleEmailStar: (id) =>
        update("emails", (es) => es.map((e) => (e.id === id ? { ...e, starred: !e.starred } : e))),
      archiveEmail: (id) =>
        update("emails", (es) => es.map((e) => (e.id === id ? { ...e, folder: "archive" } : e))),
      unarchiveEmail: (id) =>
        update("emails", (es) => es.map((e) => (e.id === id ? { ...e, folder: "inbox" } : e))),
      deleteEmail: (id) =>
        update("emails", (es) => es.map((e) => (e.id === id ? { ...e, folder: "trash" } : e))),
      restoreEmail: (id) =>
        update("emails", (es) => es.map((e) => (e.id === id ? { ...e, folder: "inbox" } : e))),
      moveEmailToFolder: (id, folder) =>
        update("emails", (es) => es.map((e) => (e.id === id ? { ...e, folder } : e))),
      snoozeEmail: (id, until) => {
        setState((s) => ({
          ...s,
          emails: s.emails.map((e) => (e.id === id ? { ...e, snoozedUntil: until } : e)),
          snoozedEmails: { ...s.snoozedEmails, [id]: until },
        }));
      },
      unsnoozeEmail: (id) => {
        setState((s) => {
          const next = { ...s.snoozedEmails };
          delete next[id];
          return {
            ...s,
            emails: s.emails.map((e) => (e.id === id ? { ...e, snoozedUntil: undefined } : e)),
            snoozedEmails: next,
          };
        });
      },

      toggleEmailLabel: (emailId, labelId) =>
        update("emails", (es) =>
          es.map((e) => {
            if (e.id !== emailId) return e;
            const current = new Set(e.labels ?? []);
            current.has(labelId) ? current.delete(labelId) : current.add(labelId);
            return { ...e, labels: Array.from(current) };
          }),
        ),
      addEmailLabel: (label) => update("labels", (xs) => [...xs, label]),
      deleteEmailLabel: (id) => {
        setState((s) => ({
          ...s,
          labels: s.labels.filter((l) => l.id !== id),
          emails: s.emails.map((e) => ({
            ...e,
            labels: (e.labels ?? []).filter((lid) => lid !== id),
          })),
        }));
      },

      saveDraft: (draft) => {
        update("emails", (es) => {
          const exists = es.some((e) => e.id === draft.id);
          if (exists) return es.map((e) => (e.id === draft.id ? draft : e));
          return [draft, ...es];
        });
      },
      deleteDraft: (id) => update("emails", (es) => es.filter((e) => e.id !== id)),
      scheduleEmail: (email, at) => {
        const next: Email = { ...email, status: "scheduled", scheduledAt: at, folder: "scheduled" };
        update("emails", (es) => {
          const exists = es.some((e) => e.id === next.id);
          if (exists) return es.map((e) => (e.id === next.id ? next : e));
          return [next, ...es];
        });
      },
      sendEmail: (email) => {
        const next: Email = {
          ...email,
          status: "sent",
          folder: "sent",
          unread: false,
          time: "à l'instant",
          date: new Date().toISOString(),
        };
        update("emails", (es) => {
          const exists = es.some((e) => e.id === next.id);
          if (exists) return es.map((e) => (e.id === next.id ? next : e));
          return [next, ...es];
        });
      },

      addActivity,
      markNotificationsRead: (ids) =>
        update("notifications", (ns) =>
          ns.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)),
        ),
      markNotificationRead: (id) =>
        update("notifications", (ns) => ns.map((n) => (n.id === id ? { ...n, read: true } : n))),
      markNotificationUnread: (id) =>
        update("notifications", (ns) => ns.map((n) => (n.id === id ? { ...n, read: false } : n))),
      toggleNotificationSaved: (id) =>
        update("notifications", (ns) =>
          ns.map((n) => (n.id === id ? { ...n, saved: !n.saved } : n)),
        ),
      deleteNotification: (id) => update("notifications", (ns) => ns.filter((n) => n.id !== id)),
      deleteNotifications: (ids) =>
        update("notifications", (ns) => ns.filter((n) => !ids.includes(n.id))),
      restoreNotifications: (items, order) =>
        update("notifications", (ns) => {
          const present = new Set(ns.map((n) => n.id));
          const merged = [...ns, ...items.filter((n) => !present.has(n.id))];
          const rank = new Map(order.map((id, i) => [id, i]));
          return merged
            .map((n, i) => ({ n, i }))
            .sort((a, b) => (rank.get(a.n.id) ?? -1) - (rank.get(b.n.id) ?? -1) || a.i - b.i)
            .map(({ n }) => n);
        }),
      deleteReadNotifications: () =>
        update("notifications", (ns) => ns.filter((n) => !n.read || n.saved)),
      addNotification: (n) =>
        update("notifications", (ns) => {
          const id =
            n.id ?? `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          return trimSecondaryNotifications([
            { ...n, id, time: "à l'instant", read: false },
            ...ns.filter((notification) => notification.id !== id),
          ]);
        }),
      addList: (name, type) =>
        update("lists", (xs) => [
          { id: `list${Date.now()}`, name, type, count: 0, updated: "à l'instant" },
          ...xs,
        ]),
      deleteList: (id) => update("lists", (xs) => xs.filter((x) => x.id !== id)),
      addForm: (f) => {
        const form: FormItem = { id: `f${Date.now()}`, submissions: 0, conversion: "—", ...f };
        update("forms", (xs) => [form, ...xs]);
        return form;
      },
      updateForm: (id, patch) =>
        update("forms", (xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x))),
      deleteForm: (id) => update("forms", (xs) => xs.filter((x) => x.id !== id)),
      restoreForm: (form, index) =>
        update("forms", (xs) => {
          if (xs.some((x) => x.id === form.id)) return xs;
          const next = [...xs];
          next.splice(Math.max(0, Math.min(index, next.length)), 0, form);
          return next;
        }),
      duplicateForm: (id) =>
        update("forms", (xs) => {
          const src = xs.find((x) => x.id === id);
          if (!src) return xs;
          return [
            {
              ...src,
              id: `f${Date.now()}`,
              name: `${src.name} (copie)`,
              status: "draft" as const,
              submissions: 0,
              conversion: "—",
              fields: src.fields?.map((f) => ({ ...f, id: `${f.id}-${Date.now()}` })),
            },
            ...xs,
          ];
        }),
      toggleFormStatus: (id) =>
        update("forms", (xs) =>
          xs.map((x) =>
            x.id === id ? { ...x, status: x.status === "live" ? "draft" : "live" } : x,
          ),
        ),
      addWorkflow: (w) => update("workflows", (ws) => [w, ...ws]),
      duplicateWorkflow: (id) =>
        update("workflows", (ws) => {
          const src = ws.find((w) => w.id === id);
          if (!src) return ws;
          return [{ ...src, id: `wf${Date.now()}`, name: `${src.name} (copie)` }, ...ws];
        }),
      deleteWorkflow: (id) => update("workflows", (ws) => ws.filter((w) => w.id !== id)),
      reset: () => {
        setState(initialState);
        setUndoEntry(null);
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {}
      },
      syncData,
      setSyncStatus,
      setLeads: (leads) => setState((s) => ({ ...s, leads })),

      pushUndo,
      undoLastAction,
      clearUndo,
    }),
    [
      update,
      addActivity,
      syncData,
      setSyncStatus,
      setUser,
      clearUser,
      pushUndo,
      undoLastAction,
      clearUndo,
      leadActions,
      crmActions,
      companyActions,
    ],
  );

  const value = useMemo(
    () => ({ ...state, ...actions, hydrated, lastUndo: undoEntry }),
    [state, actions, hydrated, undoEntry],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAppStore must be used inside <AppStoreProvider>");
  return ctx as State & Actions & Runtime & { lastUndo: UndoEntry | null };
}
