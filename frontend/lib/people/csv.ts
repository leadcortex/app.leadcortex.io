// frontend/lib/people/csv.ts
// Export et import CSV des prospects, entièrement dans le navigateur.
// Le serveur revalide et dédoublonne chaque ligne importée.

import { LEAD_STAGES, toLeadInput, type ParsedLeadInput } from "@shared/domain/lead";

import type { Lead } from "@/lib/data/mock-data";
import { stageLabels } from "@/lib/people/preferences";

const BOM = String.fromCharCode(0xfeff);

export const CSV_MAX_BYTES = 2 * 1024 * 1024;
export const CSV_MAX_ROWS = 5_000;

const EXPORT_COLUMNS: { header: string; value: (lead: Lead) => string }[] = [
  { header: "Nom", value: (l) => l.name },
  { header: "Poste", value: (l) => l.title },
  { header: "Entreprise", value: (l) => l.company },
  { header: "Email", value: (l) => l.email ?? "" },
  { header: "Téléphone", value: (l) => l.phone ?? "" },
  { header: "Secteur", value: (l) => l.industry },
  { header: "Localisation", value: (l) => l.location },
  { header: "Étape", value: (l) => stageLabels[l.stage ?? "new"] ?? "" },
  { header: "Score", value: (l) => (l.score == null ? "" : String(l.score)) },
  { header: "Favori", value: (l) => (l.saved ? "oui" : "non") },
  { header: "Tags", value: (l) => (l.tags ?? []).join(", ") },
  { header: "LinkedIn", value: (l) => l.linkedin ?? "" },
  { header: "Site web", value: (l) => l.website ?? "" },
  { header: "Signal", value: (l) => l.signal ?? "" },
  {
    header: "Prochaine relance",
    value: (l) => (l.nextFollowUpAt ? l.nextFollowUpAt.slice(0, 10) : ""),
  },
  { header: "Notes", value: (l) => l.notes ?? "" },
];

/**
 * Neutralise une cellule qu'un tableur prendrait pour une formule
 * (=, +, -, @, tabulation, retour chariot en tête) : injection CSV.
 */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function cell(value: string): string {
  return `"${neutralizeFormula(value.replace(/\r?\n/g, " ")).replace(/"/g, '""')}"`;
}

/** CSV séparé par « ; » avec BOM, lisible directement par Excel en français. */
export function leadsToCsv(leads: Lead[]): string {
  const lines = [EXPORT_COLUMNS.map((c) => cell(c.header)).join(";")];
  for (const lead of leads) lines.push(EXPORT_COLUMNS.map((c) => cell(c.value(lead))).join(";"));
  return `${BOM}${lines.join("\r\n")}\r\n`;
}

export function downloadCsv(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Découpe un CSV (guillemets, retours à la ligne dans une cellule, « , » ou « ; »). */
export function parseCsv(text: string): string[][] {
  const source = text.startsWith(BOM) ? text.slice(1) : text;
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const delimiter =
    firstLine.split(";").length > firstLine.split(",").length
      ? ";"
      : firstLine.split("\t").length > firstLine.split(",").length
        ? "\t"
        : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"' && value === "") quoted = true;
    else if (char === delimiter) {
      row.push(value);
      value = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else value += char;
  }
  if (value !== "" || row.length > 0) {
    row.push(value);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const HEADER_ALIASES: Record<string, string[]> = {
  name: ["nom", "name", "nomcomplet", "fullname", "contact", "prospect"],
  firstName: ["prenom", "firstname"],
  lastName: ["nomdefamille", "lastname", "surname"],
  title: ["poste", "titre", "title", "jobtitle", "fonction"],
  company: ["entreprise", "societe", "company", "organisation", "organization", "companyname"],
  email: ["email", "mail", "courriel", "adresseemail", "emailaddress", "eaddress"],
  phone: ["telephone", "tel", "phone", "mobile", "portable", "phonenumber"],
  industry: ["secteur", "industrie", "industry"],
  location: ["localisation", "ville", "location", "city", "adresse"],
  linkedin: ["linkedin", "linkedinurl", "profillinkedin"],
  website: ["siteweb", "site", "website", "url", "siteinternet"],
  tags: ["tags", "etiquettes", "tag"],
  notes: ["notes", "note", "commentaire", "commentaires"],
  signal: ["signal"],
  stage: ["etape", "stage", "statut", "status"],
  score: ["score"],
};

const STAGE_BY_LABEL = new Map<string, string>(
  LEAD_STAGES.flatMap((stage) => [
    [normalize(stage), stage],
    [normalize(stageLabels[stage] ?? stage), stage],
  ]),
);

/** Retire l'apostrophe ajoutée par notre export devant une fausse formule. */
const unneutralize = (value: string) => (/^'[=+\-@]/.test(value) ? value.slice(1) : value);

export type CsvImportPreview = {
  valid: ParsedLeadInput[];
  invalid: number;
  duplicatesInFile: number;
  unknownHeaders: string[];
};

export function prepareImport(rows: string[][]): CsvImportPreview {
  const [header = [], ...body] = rows;
  const fields = header.map((h) => {
    const key = normalize(h);
    return Object.entries(HEADER_ALIASES).find(([, aliases]) => aliases.includes(key))?.[0];
  });
  const unknownHeaders = header.filter((_, i) => !fields[i] && header[i]!.trim() !== "");
  const valid: ParsedLeadInput[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  let duplicatesInFile = 0;

  for (const cells of body.slice(0, CSV_MAX_ROWS)) {
    const raw: Record<string, string> = {};
    fields.forEach((field, i) => {
      const value = unneutralize((cells[i] ?? "").trim());
      if (field && value && raw[field] === undefined) raw[field] = value;
    });
    if (!raw.name && (raw.firstName || raw.lastName)) {
      raw.name = [raw.firstName, raw.lastName].filter(Boolean).join(" ");
    } else if (raw.name && raw.firstName && !raw.name.includes(raw.firstName)) {
      raw.name = `${raw.firstName} ${raw.name}`;
    }
    const draft: Record<string, unknown> = { ...raw };
    delete draft.firstName;
    delete draft.lastName;
    if (raw.tags) {
      draft.tags = [
        ...new Set(
          raw.tags
            .split(/[,|]/)
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ];
    }
    if (raw.score) draft.score = Number(raw.score.replace(",", "."));
    if (raw.stage) draft.stage = STAGE_BY_LABEL.get(normalize(raw.stage));
    const input = toLeadInput(draft);
    if (!input) {
      invalid += 1;
      continue;
    }
    const key = input.email
      ? `e:${input.email.toLowerCase()}`
      : `n:${input.name.toLowerCase()}|${input.company.toLowerCase()}`;
    if (seen.has(key)) {
      duplicatesInFile += 1;
      continue;
    }
    seen.add(key);
    valid.push(input);
  }
  invalid += Math.max(0, body.length - CSV_MAX_ROWS);
  return { valid, invalid, duplicatesInFile, unknownHeaders };
}

/** Nom de fichier pour l'export d'une liste : « Salon Lyon » → « Salon Lyon.csv ». */
export function csvFileName(listName: string): string {
  const safe = listName
    .replace(/[\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 100);
  return `${safe || "prospects"}.csv`;
}
