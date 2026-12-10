// frontend/components/agent/use-agent.ts
// État de l'Agent IA et exécution des commandes, avec les mêmes appels que les pages.

import { useRef, useState } from "react";

import { askAi, mailFetch, saveDraft, sendMessage } from "@/components/mailbox/mail-api";
import type { MapZoneView } from "@/components/map/map-canvas";
import { useModelSelector } from "@/components/ai-assistant/model-selector";
import { resolveModel } from "@/components/ai-assistant/ai-models";
import { mergeResults, placeToLead, activity } from "@/lib/agent/results";
import { guessDomainFromName } from "@/lib/companies/database";
import { useAppStore } from "@/lib/state/store";
import { planAgent } from "@server/agent/agent.functions";
import { findNearbyCompanies, planMapSearch } from "@server/map/map.functions";
import {
  listWhyNowCompanies,
  searchCompanySiren,
  setCompanySiren,
} from "@server/why-now/why-now.functions";
import { MAX_AGENT_FILE_CHARS, type AgentCommand } from "@shared/domain/agent";
import { planTurn } from "@shared/domain/agent-supervisor";
import { failuresForModel, giveUpMessage, runWithRetries } from "@shared/domain/agent-retry";
import { csvFileName, leadsToCsv, parseCsv } from "@/lib/people/csv";
import { flattenPages } from "@/lib/people/list-layout";
import { leadListActions, loadedLeadLists } from "@/lib/people/use-lead-lists";
import type { QuestionnaireQuestion } from "@/components/ai-assistant/assistant-engine";
import { fileMediaType, sizeRefusal, toBase64 } from "@shared/domain/attachments";
import type { MapPlace, MapSearchPlan } from "@shared/domain/map";
import type { SirenCandidate, WhyNowCompany } from "@shared/domain/why-now";
import type {
  MailAccountSummary,
  MailDraftFields,
  MailThread,
  MailThreadPage,
  MailThreadSummary,
} from "@shared/types/mail-types";
import type { AgentFile } from "./agent-composer";
import {
  addPreview,
  resolveFocus,
  sectionsFor,
  type Preview,
  type SectionId,
} from "./agent-previews";

export type { SectionId };

/** Fichier exporté, montré en tableau dans l'espace de travail. */
export type AgentTable = {
  name: string;
  url: string;
  headers: string[];
  rows: string[][];
  total: number;
};

/** Prospects montrés dans l'espace de travail (liste rangée, tableur, fiches créées). */
export type LeadsView = { title: string; ids: string[] };

/** Lignes de CSV affichées au plus. */
export const FILE_MAX_ROWS = 500;

export type AgentDownload = { name: string; url: string; size: number };

export type Line = {
  id: number;
  from: "me" | "agent" | "step";
  text: string;
  state?: "running" | "done" | "failed";
  files?: AgentFile[];
  questions?: QuestionnaireQuestion[];
  /** Étape : la commande tapée par l'agent, sa sortie et sa durée (bloc « A exécuté › », terminal). */
  command?: AgentCommand;
  output?: string;
  startedAt?: number;
  ms?: number;
  download?: AgentDownload;
  /** Étape : aperçus que ce résultat a créés (lien « Voir »). */
  sections?: SectionId[];
};

export type AgentDraft = MailDraftFields & {
  draftId?: string;
  sourceMessageId?: string;
  mode?: "new" | "reply";
};

const EMPTY_DRAFT: AgentDraft = { to: "", cc: "", bcc: "", subject: "", body: "" };

/** Pages demandées par zone à chaque tour (25 entreprises par page). */
const PAGES_PER_TURN = 2;
/** Recherches au registre d'un coup : les services publics limitent le débit. */
const ENRICH_BATCH = 8;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

type StepResult = string | { text: string; download: AgentDownload; table?: AgentTable };

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export const errorText = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "Une erreur est survenue.";

export function useAgent() {
  const { companies, leads, addCompany, importLeads, updateLead } = useAppStore();
  const { selectedConfig, updateSelection } = useModelSelector();

  const [lines, setLines] = useState<Line[]>([]);
  const [running, setRunning] = useState(false);
  const [active, setActive] = useState<SectionId | null>(null);
  const asked = useRef("");
  const lineId = useRef(0);
  const cancelled = useRef(false);
  const companiesRef = useRef(companies);
  companiesRef.current = companies;

  const add = (line: Omit<Line, "id">) => {
    const id = ++lineId.current;
    setLines((all) => [...all, { ...line, id }]);
    return id;
  };
  const patch = (id: number, change: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.id === id ? { ...l, ...change } : l)));

  /** Aperçus produits pendant la conversation (le plus récent en haut) et celui montré en grand. */
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [focus, setFocus] = useState<SectionId | null>(null);
  /** Change à chaque résultat : les pages réelles de l'aperçu se rechargent. */
  const [rev, setRev] = useState(0);
  const focused = resolveFocus(previews, focus);

  // ---------- Entreprises et carte ----------

  const [places, setPlaces] = useState<MapPlace[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [zones, setZones] = useState<MapZoneView[]>([]);
  const [next, setNext] = useState<{ plan: MapSearchPlan; page: number } | null>(null);
  const [created, setCreated] = useState<ReadonlySet<string>>(new Set());
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  /** Prospects créés pendant la conversation : ce que « to_list » range. */
  const createdIds = useRef<string[]>([]);
  const [leadsView, setLeadsView] = useState<LeadsView | null>(null);
  const [table, setTable] = useState<AgentTable | null>(null);
  const found = useRef<MapPlace[]>([]);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const dismissed = useRef(new Set<string>());

  const publish = (list: MapPlace[]) => {
    found.current = list;
    setPlaces(list);
  };

  /** Les cochées s'il y en a, sinon toutes. */
  const targets = () => {
    const chosen = found.current.filter((p) => pickedRef.current.has(p.siren));
    return chosen.length ? chosen : found.current;
  };

  async function sweep(plan: MapSearchPlan, fromPage: number) {
    let more = false;
    const before = found.current.length;
    for (const [index, zone] of plan.zones.entries()) {
      const id = `${zone.label}-${zone.radiusKm}-${index}`;
      const view = { id, ...zone, count: 0, status: "searching" as const };
      setZones((all) => [...all.filter((z) => z.id !== id), view]);
      const start = found.current.length;
      const update = (status: MapZoneView["status"]) =>
        setZones((all) =>
          all.map((z) => (z.id === id ? { ...z, status, count: found.current.length - start } : z)),
        );
      try {
        for (let page = fromPage; page < fromPage + PAGES_PER_TURN; page++) {
          if (cancelled.current) break;
          const batch = await findNearbyCompanies({
            data: {
              lat: zone.lat,
              lon: zone.lon,
              radiusKm: zone.radiusKm,
              section: plan.naf ? null : plan.section,
              naf: plan.naf,
              page,
            },
          });
          publish(mergeResults(found.current, batch, dismissed.current));
          update("searching");
          if (batch.length === 0) break;
          if (page === fromPage + PAGES_PER_TURN - 1) more = true;
        }
      } catch (error) {
        update("failed");
        throw error;
      }
      update("done");
    }
    setNext(more ? { plan, page: fromPage + PAGES_PER_TURN } : null);
    return found.current.length - before;
  }

  async function search(query: string) {
    const plan = await planMapSearch({ data: { instruction: query, center: null } });
    if (plan.zones.length === 0) throw new Error("Aucun lieu trouvé. Citez au moins une ville.");
    const added = await sweep(plan, 1);
    if (found.current.length === 0) {
      const where = plan.zones.map((z) => z.label).join(", ");
      throw new Error(`Aucune entreprise trouvée pour « ${query} » (${where}).`);
    }
    return `${plural(added, "entreprise")} en plus · ${plan.zones.map((z) => z.label).join(", ")}`;
  }

  /** Même recherche, rayon doublé (30 km au plus). */
  async function widen() {
    if (!next) return "";
    const zonesUp = next.plan.zones.map((z) => ({ ...z, radiusKm: Math.min(30, z.radiusKm * 2) }));
    const added = await sweep({ ...next.plan, zones: zonesUp }, 1);
    return `${plural(added, "entreprise")} en plus avec un rayon élargi`;
  }

  async function saveCompanies() {
    const list = targets();
    if (list.length === 0) throw new Error("Aucune entreprise à ajouter : lancez une recherche.");
    const known = new Set(companiesRef.current.map((c) => c.name.trim().toLowerCase()));
    let count = 0;
    for (const place of list) {
      const key = place.name.trim().toLowerCase();
      if (known.has(key)) continue;
      known.add(key);
      addCompany({
        name: place.name,
        domain: guessDomainFromName(place.name) ?? "",
        industry: activity(place),
        location: place.city || place.address || "—",
        size: place.size,
        revenue: "—",
        employees: 0,
        intent: "warm",
        saved: true,
        description: `SIREN ${place.siren}${place.address ? ` · ${place.address}` : ""}`,
      });
      count++;
    }
    setSaved((s) => new Set([...s, ...list.map((p) => p.siren)]));
    return `${plural(count, "entreprise")} ajoutée${count > 1 ? "s" : ""}, ${list.length - count} déjà là`;
  }

  async function createProspects() {
    const list = targets().filter((p) => p.director);
    if (list.length === 0) throw new Error("Aucune entreprise avec un dirigeant publié.");
    const result = await importLeads(list.flatMap((p) => placeToLead(p) ?? []));
    setCreated((s) => new Set([...s, ...list.map((p) => p.siren)]));
    createdIds.current.push(...result.ids);
    setLeadsView({ title: "Prospects créés ici", ids: [...createdIds.current] });
    return `${plural(result.created, "prospect")} créé${result.created > 1 ? "s" : ""}, ${result.duplicates} déjà là`;
  }

  const toggle = (siren: string) =>
    setPicked((current) => {
      const copy = new Set(current);
      if (!copy.delete(siren)) copy.add(siren);
      return copy;
    });

  const dismiss = (sirens: string[]) => {
    for (const s of sirens) dismissed.current.add(s);
    publish(found.current.filter((p) => !dismissed.current.has(p.siren)));
    setPicked((current) => new Set([...current].filter((s) => !dismissed.current.has(s))));
  };

  // ---------- Enrichissement ----------

  const [registry, setRegistry] = useState<WhyNowCompany[] | null>(null);
  const [candidates, setCandidates] = useState<Record<string, SirenCandidate[]>>({});

  async function loadRegistry() {
    const list = await listWhyNowCompanies();
    setRegistry(list);
    return list;
  }

  async function enrich() {
    const todo = (await loadRegistry()).filter((c) => c.status === "unmatched");
    if (todo.length === 0) return "Toutes les entreprises des prospects sont déjà reliées";
    // Les pas encore cherchées d’abord, pour avancer d’un lot à l’autre.
    const fresh = todo.filter((c) => !candidates[c.name]);
    if (fresh.length === 0) return "Tout est cherché : confirmez les entreprises proposées";
    const batch = fresh.slice(0, ENRICH_BATCH);
    let hits = 0;
    for (const company of batch) {
      if (cancelled.current) break;
      const list = await searchCompanySiren({ data: { companyName: company.name } });
      if (list.length) hits++;
      setCandidates((c) => ({ ...c, [company.name]: list }));
    }
    const rest = fresh.length - batch.length;
    return `${hits} sur ${batch.length} trouvées au registre, à confirmer${rest ? ` · ${rest} restantes` : ""}`;
  }

  async function confirmSiren(company: WhyNowCompany, candidate: SirenCandidate) {
    await setCompanySiren({ data: { companyName: company.name, siren: candidate.siren } });
    // Seuls les champs vides sont complétés : rien de saisi n'est écrasé.
    const empty = leads.filter(
      (l) => company.prospectIds.includes(l.id) && (!l.location || l.location === "—"),
    );
    if (candidate.city) {
      for (const lead of empty) await updateLead(lead.id, { location: candidate.city });
    }
    await loadRegistry();
  }

  // ---------- Emails ----------

  const [accounts, setAccounts] = useState<MailAccountSummary[] | null>(null);
  const [threads, setThreads] = useState<MailThreadSummary[] | null>(null);
  const [thread, setThread] = useState<MailThread | null>(null);
  const [summary, setSummary] = useState("");
  const [draft, setDraft] = useState<AgentDraft | null>(null);
  const accountRef = useRef<MailAccountSummary | null>(null);

  async function loadAccounts() {
    const { accounts: list } = await mailFetch<{ accounts: MailAccountSummary[] }>("accounts");
    setAccounts(list);
    accountRef.current = list.find((a) => a.id === accountRef.current?.id) ?? list[0] ?? null;
    return accountRef.current;
  }

  async function requireAccount() {
    const account = accountRef.current ?? (await loadAccounts());
    if (!account) throw new Error("Aucune boîte Gmail connectée.");
    return account;
  }

  async function searchMail(query: string) {
    const account = await requireAccount();
    const params = new URLSearchParams({ accountId: account.id, label: "INBOX", q: query });
    const page = await mailFetch<MailThreadPage>(`threads?${params}`);
    setThread(null);
    setThreads(page.threads);
    return `${plural(page.threads.length, "conversation")}${query ? ` · ${query}` : ""}`;
  }

  async function openThread(id: string) {
    const account = await requireAccount();
    const params = new URLSearchParams({ accountId: account.id, id });
    setSummary("");
    setThread(await mailFetch<MailThread>(`thread?${params}`));
  }

  async function summarize() {
    const account = await requireAccount();
    if (thread) setSummary((await askAi(account.id, thread.id, "summary")).text);
  }

  async function prepareReply() {
    const account = await requireAccount();
    const last = thread?.messages.at(-1);
    if (!thread || !last) return;
    const { text } = await askAi(account.id, thread.id, "reply");
    setDraft({ ...last.reply, body: text, sourceMessageId: last.id, mode: "reply" });
  }

  async function storeDraft() {
    const account = await requireAccount();
    if (!draft) return;
    const { draftId } = await saveDraft({ ...draft, accountId: account.id });
    setDraft((d) => d && { ...d, draftId });
  }

  async function sendDraft() {
    const account = await requireAccount();
    if (!draft) return;
    await sendMessage({ ...draft, accountId: account.id });
    setDraft(null);
    add({ from: "agent", text: `E-mail envoyé à ${draft.to}.` });
  }

  // ---------- Tableur, listes, export ----------

  /** Onglet ouvert dans le Tableur ; null : fermé. */
  const [sheet, setSheet] = useState<string | null>(null);
  const leadsRef = useRef(leads);
  leadsRef.current = leads;

  async function openSheet(name?: string) {
    const list = name ? (await loadedLeadLists()).find((l) => sameName(l.name, name)) : undefined;
    setSheet(list?.id ?? "all");
    setLeadsView({
      title: list?.name ?? "Tous les prospects",
      ids: list ? flattenPages(list.pages) : leadsRef.current.map((l) => l.id),
    });
    return list ? `Tableur ouvert sur « ${list.name} »` : "Tableur ouvert sur tous les prospects";
  }

  async function toList(name: string) {
    const ids = createdIds.current.length ? createdIds.current : leadsRef.current.map((l) => l.id);
    if (ids.length === 0) throw new Error("Aucun prospect à ranger.");
    const list =
      (await loadedLeadLists()).find((l) => sameName(l.name, name)) ??
      (await leadListActions.create(name));
    if (!list) throw new Error(`Liste « ${name} » impossible à créer.`);
    const present = new Set(flattenPages(list.pages));
    const fresh = ids.filter((id) => !present.has(id));
    leadListActions.add(list.id, fresh);
    setLeadsView({ title: list.name, ids: [...present, ...fresh] });
    return `${plural(fresh.length, "prospect")} dans « ${list.name} », ${ids.length - fresh.length} déjà là`;
  }

  async function exportCsv(name?: string): Promise<StepResult> {
    let rows = leadsRef.current;
    let label = `prospects-${new Date().toISOString().slice(0, 10)}`;
    if (name) {
      const list = (await loadedLeadLists()).find((l) => sameName(l.name, name));
      if (!list) throw new Error(`Aucune liste « ${name} ».`);
      const ids = new Set(flattenPages(list.pages));
      rows = rows.filter((l) => ids.has(l.id));
      label = list.name;
    }
    if (rows.length === 0) throw new Error("Aucun prospect à exporter.");
    const csv = leadsToCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const download = { name: csvFileName(label), url: URL.createObjectURL(blob), size: blob.size };
    const [headers = [], ...body] = parseCsv(csv);
    const table = { ...download, headers, rows: body.slice(0, FILE_MAX_ROWS), total: body.length };
    return { text: `${plural(rows.length, "prospect")} dans ${download.name}`, download, table };
  }

  // ---------- Exécution ----------

  async function execute(command: AgentCommand): Promise<StepResult> {
    switch (command.type) {
      case "search":
        return search(command.query);
      case "save_companies":
        return saveCompanies();
      case "create_prospects":
        return createProspects();
      case "enrich":
        return enrich();
      case "mail_search":
        return searchMail(command.query);
      case "mail_draft":
        setDraft({ ...EMPTY_DRAFT, to: command.to, subject: command.subject, body: command.body });
        return "Message prêt dans l'éditeur, non envoyé";
      case "open_map":
        return found.current.length
          ? `${plural(found.current.length, "entreprise")} sur la carte`
          : "Carte vide : lancez une recherche";
      case "open_sheet":
        return openSheet(command.list);
      case "to_list":
        return toList(command.name);
      case "export_csv":
        return exportCsv(command.list);
    }
  }

  const LABELS: Record<AgentCommand["type"], string> = {
    search: "Recherche au registre",
    save_companies: "Ajout aux entreprises",
    create_prospects: "Création des prospects",
    enrich: "Enrichissement",
    mail_search: "Lecture de la boîte",
    mail_draft: "Rédaction d'un e-mail",
    open_map: "Affichage de la carte",
    open_sheet: "Ouverture du Tableur",
    to_list: "Rangement dans une liste",
    export_csv: "Export CSV",
  };

  /** Une action lancée à la main ou par un plan, suivie en direct dans la discussion. */
  async function step(
    label: string,
    sections: SectionId[],
    work: () => Promise<StepResult>,
    command?: AgentCommand,
  ) {
    const startedAt = Date.now();
    const id = add({
      from: "step",
      text: label,
      state: "running",
      startedAt,
      ...(command ? { command } : {}),
    });
    setActive(sections[0] ?? null);
    try {
      const result = await work();
      const {
        text,
        download,
        table: shown,
      } = typeof result === "string" ? { text: result } : result;
      patch(id, { output: text, state: "done", ms: Date.now() - startedAt });
      if (shown) setTable(shown);
      if (download) add({ from: "agent", text: "", download });
      patch(id, { sections });
      const at = Date.now();
      setPreviews((all) =>
        sections.reduce((list, section) => addPreview(list, { section, at }), all),
      );
      // Un seul résultat : montré en grand tout de suite ; plusieurs : la liste d'aperçus.
      setFocus(sections.length === 1 ? sections[0]! : null);
      setRev((n) => n + 1);
      return { ok: true, output: text };
    } catch (error) {
      const output = errorText(error);
      patch(id, { output, state: "failed", ms: Date.now() - startedAt });
      return { ok: false, output };
    } finally {
      setActive(null);
    }
  }

  async function busy(work: () => Promise<unknown>) {
    cancelled.current = false;
    setRunning(true);
    try {
      await work();
    } finally {
      setRunning(false);
    }
  }

  const run = (label: string, section: SectionId, work: () => Promise<string>) =>
    busy(() => step(label, [section], work));

  const ask = (text: string, files: AgentFile[]) => {
    const instruction = text.trim() || (files.length ? "Analyse les fichiers joints." : "");
    if (instruction.length < 3 || running) return;
    const history = lines
      .filter((l) => l.from !== "step")
      .slice(-6)
      .map((l) => ({
        role: l.from === "me" ? ("user" as const) : ("assistant" as const),
        content: l.text.slice(0, 2000),
      }));
    // L'agent venait de poser une question : la réponse n'a de sens qu'avec le fil.
    const followUp = !![...lines].reverse().find((l) => l.from === "agent")?.questions?.length;
    add({ from: "me", text: instruction, files });
    asked.current = instruction;
    void busy(async () => {
      try {
        const sent: { name: string; content: string; encoding?: "base64" }[] = [];
        const unread: string[] = [];
        let used = 0;
        for (const f of files) {
          const type = f.readable ? await fileMediaType(f.file) : null;
          const name = f.name.slice(0, 200);
          if (!f.readable || (type && sizeRefusal(type, f.size, used))) {
            unread.push(f.name);
          } else if (type) {
            used += f.size;
            sent.push({ name, content: toBase64(await f.file.arrayBuffer()), encoding: "base64" });
          } else {
            sent.push({ name, content: (await f.file.text()).slice(0, MAX_AGENT_FILE_CHARS) });
          }
        }
        const brand = selectedConfig.team.work;
        const askModel = (
          allowed: AgentCommand["type"][] | null,
          failures: Parameters<typeof failuresForModel>[0] = [],
        ) =>
          planAgent({
            data: {
              instruction,
              history,
              found: found.current.length,
              files: sent,
              brand,
              model: resolveModel(brand, selectedConfig.models?.work?.model).id,
              allowed,
              failures: failuresForModel(failures),
            },
          });
        // Avec des fichiers joints, le modèle doit les lire : pas de raccourci du superviseur.
        const turn = sent.length
          ? { source: "model" as const, ...(await askModel(null)) }
          : await planTurn(instruction, askModel, { followUp });
        if (turn.source === "model") {
          const notes = [
            turn.note,
            unread.length ? `Non lus (format ou taille) : ${unread.join(", ")}.` : null,
          ];
          add({
            from: "agent",
            text: [turn.reply, ...notes, turn.model && `Modèle : ${turn.model}`]
              .filter(Boolean)
              .join("\n"),
            ...(turn.questions?.length ? { questions: turn.questions } : {}),
          });
        }
        const outcome = await runWithRetries(turn.commands, {
          runCommand: (command) => {
            return step(
              LABELS[command.type],
              sectionsFor(command.type, asked.current),
              () => execute(command),
              command,
            );
          },
          // Chaque relance est un appel IA (quota) ; sans clé, plan vide : on s'arrête.
          replan: async (failures) => {
            try {
              const retry = await askModel(null, failures);
              if (retry.reply.trim()) add({ from: "agent", text: retry.reply.trim() });
              return retry.commands;
            } catch {
              return [];
            }
          },
          cancelled: () => cancelled.current,
        });
        if (outcome.status === "gave_up") add({ from: "agent", text: giveUpMessage(outcome) });
      } catch (error) {
        add({ from: "agent", text: errorText(error) });
      }
    });
  };

  return {
    selectedConfig,
    updateSelection,
    lines,
    running,
    active,
    previews,
    focused,
    rev,
    openPreview: (id: SectionId) => setFocus(id),
    closePreview: () => setFocus(null),
    ask,
    stop: () => {
      cancelled.current = true;
    },
    run,
    places,
    picked,
    setPicked,
    toggle,
    dismiss,
    zones,
    next,
    created,
    saved,
    leadsView,
    table,
    searchMore: () =>
      next &&
      run("Suite de la recherche", "map", async () => {
        const added = await sweep(next.plan, next.page);
        return `${plural(added, "entreprise")} en plus`;
      }),
    widen: () => run("Rayon élargi", "map", widen),
    saveCompanies: () => run("Ajout aux entreprises", "companies", saveCompanies),
    createProspects: () => run("Création des prospects", "prospects", createProspects),
    enrich: () => run("Enrichissement", "enrich", enrich),
    leads,
    sheet,
    closeSheet: () => setSheet(null),
    registry,
    candidates,
    loadRegistry,
    confirmSiren,
    accounts,
    loadAccounts,
    account: accountRef.current,
    threads,
    thread,
    setThread,
    summary,
    searchMail,
    openThread,
    summarize,
    prepareReply,
    draft,
    setDraft,
    storeDraft,
    sendDraft,
    newDraft: () => setDraft({ ...EMPTY_DRAFT }),
  };
}

export type Agent = ReturnType<typeof useAgent>;
