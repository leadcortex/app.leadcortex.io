// frontend/lib/files/demo-files.ts
// Contenu des fichiers de la conversation de démonstration : chaque format a un vrai
// fichier à ouvrir dans la visionneuse (CSV, PDF, Word, Excel, PowerPoint, ZIP…).

import { extensionOf } from "@/lib/ai/file-support";
import {
  HTML_PAGE,
  JSON_CONFIG,
  LOGO_SVG,
  RTF_DOC,
  TS_CODE,
  TSV,
  XML_FEED,
  odt,
  ods,
  raster,
} from "./demo-samples";

export const PROSPECTS = [
  ["Nom", "Entreprise", "Poste", "Email", "Score", "Signal"],
  ["Claire Martin", "Novacorp", "CTO", "claire@novacorp.fr", "92", "Recrutement"],
  ["Hugo Bernard", "Helios Labs", "CEO", "hugo@helioslabs.io", "87", "Levée 12 M€"],
  ["Léa Petit", "Kiwix", "Head of Sales", "lea@kiwix.com", "78", "Expansion US"],
  ["Nathan Roux", "Atria Cloud", "VP Engineering", "nathan@atria.cloud", "61", ""],
  ["Inès Moreau", "Bastide SA", "Directrice achats", "", "58", "Nouveau site"],
  ["Tom Lefèvre", "Ordo", "COO", "tom@ordo.fr", "55", ""],
];

const csv = () =>
  PROSPECTS.map((r) => r.map((c) => (c.includes(",") ? `"${c}"` : c)).join(",")).join("\n");

const BRIEF = `Brief de prospection — T4

Cible : ETI industrielles de 200 à 2 000 salariés, France et Benelux.
Interlocuteurs : direction des achats, direction des opérations.

Messages clés
- Réduire de 30 % le temps passé à qualifier les leads.
- Un seul outil pour l'enrichissement et les séquences.

Objectif : 40 rendez-vous qualifiés d'ici fin décembre.
`;

const NOTES = `# Notes de réunion — 14 novembre

**Présents :** Claire, Hugo, Léa

## Décisions

- Lancer la séquence *Recrutement CTO* lundi.
- Tester un objet d'email plus court.

## À faire

- [x] Exporter les prospects chauds
- [ ] Préparer l'appel Helios Labs
- [ ] Mettre à jour le brief T4
`;

export const DEMO_CHART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
<rect width="960" height="600" fill="#f8fafc"/>
<text x="60" y="80" font-family="Inter,Arial" font-size="30" font-weight="600" fill="#0f172a">Pipeline par étape</text>
<text x="60" y="114" font-family="Inter,Arial" font-size="18" fill="#64748b">Novembre · 48 opportunités</text>
<g font-family="Inter,Arial" font-size="16" fill="#475569">
<rect x="80" y="420" width="110" height="100" rx="8" fill="#93c5fd"/><text x="92" y="550">Nouveau</text>
<rect x="250" y="300" width="110" height="220" rx="8" fill="#60a5fa"/><text x="262" y="550">Qualifié</text>
<rect x="420" y="220" width="110" height="300" rx="8" fill="#3b82f6"/><text x="432" y="550">Démo</text>
<rect x="590" y="330" width="110" height="190" rx="8" fill="#2563eb"/><text x="602" y="550">Proposition</text>
<rect x="760" y="390" width="110" height="130" rx="8" fill="#1d4ed8"/><text x="772" y="550">Gagné</text>
</g>
<line x1="60" y1="520" x2="900" y2="520" stroke="#cbd5e1" stroke-width="2"/>
</svg>`;

export const DEMO_CHART_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(DEMO_CHART_SVG)}`;

async function pdf(): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.06, 0.09, 0.16);
  const muted = rgb(0.4, 0.45, 0.53);

  const p1 = doc.addPage([595, 842]);
  p1.drawText("Rapport T3", { x: 56, y: 770, size: 28, font: bold, color: ink });
  p1.drawText("Prospection sortante", { x: 56, y: 742, size: 14, font, color: muted });
  const lines = [
    "Le taux de reponse atteint 14 %, en hausse de 3 points sur le trimestre.",
    "Les sequences courtes (3 etapes) repondent mieux que les longues.",
    "Les signaux de recrutement doublent la vitesse de reponse.",
  ];
  lines.forEach((l, i) => p1.drawText(l, { x: 56, y: 690 - i * 24, size: 12, font, color: ink }));
  const bars = [9, 11, 14];
  bars.forEach((v, i) => {
    p1.drawRectangle({
      x: 80 + i * 150,
      y: 420,
      width: 90,
      height: v * 14,
      color: rgb(0.23, 0.51, 0.96),
    });
    p1.drawText(`${["Juillet", "Aout", "Septembre"][i]} · ${v} %`, {
      x: 80 + i * 150,
      y: 400,
      size: 11,
      font,
      color: muted,
    });
  });

  const p2 = doc.addPage([595, 842]);
  p2.drawText("Recommandations", { x: 56, y: 770, size: 22, font: bold, color: ink });
  [
    "1. Prioriser les comptes qui recrutent.",
    "2. Relancer sous 48 h apres une ouverture.",
    "3. Raccourcir les objets d'email.",
  ].forEach((l, i) => p2.drawText(l, { x: 56, y: 720 - i * 26, size: 13, font, color: ink }));
  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function docx(): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const para = (text: string, style?: string, bold = false) =>
    `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
  const body = [
    para("Proposition commerciale", "Title"),
    para("Helios Labs · Novembre", "Subtitle"),
    para("Contexte", "Heading1"),
    para(
      "Helios Labs vient de lever 12 M€ et recrute six commerciaux. L'équipe doit qualifier ses leads plus vite.",
    ),
    para("Notre proposition", "Heading1"),
    para("Déploiement de LeadCortex pour 8 utilisateurs, enrichissement inclus.", undefined, true),
    para("Mise en route en deux semaines, accompagnement sur les premières séquences."),
    para("Budget", "Heading1"),
    para("12 000 € par an, engagement annuel."),
  ].join("");
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  const style = (id: string, size: number, bold: boolean, color = "0F172A") =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id}"/><w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr>${bold ? "<w:b/>" : ""}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  zip.file(
    "word/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>${style("Title", 52, true)}${style("Subtitle", 26, false, "64748B")}${style("Heading1", 30, true, "1D4ED8")}</w:styles>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr></w:body></w:document>`,
  );
  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

async function xlsx(): Promise<Blob> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(PROSPECTS), "Prospects");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["Étape", "Opportunités", "Montant (€)"],
      ["Nouveau", 14, 168000],
      ["Qualifié", 12, 210000],
      ["Démo", 10, 245000],
      ["Proposition", 7, 189000],
      ["Gagné", 5, 96000],
    ]),
    "Pipeline",
  );
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Blob([out], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

async function pptx(): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const ns =
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    paras: { t: string; sz: number; b?: boolean; c?: string }[],
  ) =>
    `<p:sp><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm></p:spPr><p:txBody>${paras
      .map(
        (p) =>
          `<a:p><a:r><a:rPr sz="${p.sz}"${p.b ? ' b="1"' : ""}>${p.c ? `<a:solidFill><a:srgbClr val="${p.c}"/></a:solidFill>` : ""}</a:rPr><a:t>${esc(p.t)}</a:t></a:r></a:p>`,
      )
      .join("")}</p:txBody></p:sp>`;
  const E = 914400; // 1 pouce en EMU
  const slides = [
    box(E * 0.8, E * 2.2, E * 11.7, E * 2.5, [
      { t: "LeadCortex", sz: 5400, b: true, c: "1D4ED8" },
      { t: "Trouver, enrichir et contacter les bons comptes", sz: 2400, c: "475569" },
    ]),
    box(E * 0.8, E * 0.6, E * 11.7, E * 1, [{ t: "Le problème", sz: 3600, b: true }]) +
      box(E * 0.8, E * 1.8, E * 11.7, E * 4.5, [
        { t: "• 60 % du temps commercial part dans la recherche", sz: 2200 },
        { t: "• Données dispersées entre cinq outils", sz: 2200 },
        { t: "• Relances oubliées, leads chauds perdus", sz: 2200 },
      ]),
    box(E * 0.8, E * 0.6, E * 11.7, E * 1, [{ t: "Résultats clients", sz: 3600, b: true }]) +
      box(E * 0.8, E * 2, E * 5.5, E * 3, [
        { t: "x2", sz: 7200, b: true, c: "1D4ED8" },
        { t: "rendez-vous qualifiés", sz: 2000, c: "475569" },
      ]) +
      box(E * 7, E * 2, E * 5.5, E * 3, [
        { t: "-30 %", sz: 7200, b: true, c: "1D4ED8" },
        { t: "de temps de qualification", sz: 2000, c: "475569" },
      ]),
  ];
  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8"?><p:presentation ${ns}><p:sldSz cx="${E * 13.333}" cy="${E * 7.5}"/></p:presentation>`,
  );
  slides.forEach((content, i) =>
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8"?><p:sld ${ns}><p:cSld><p:spTree>${content}</p:spTree></p:cSld></p:sld>`,
    ),
  );
  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}

async function zipArchive(): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file("prospects.csv", csv());
  zip.file("notes/brief.txt", BRIEF);
  zip.file("notes/reunion.md", NOTES);
  zip.file("visuels/pipeline.svg", DEMO_CHART_SVG);
  return zip.generateAsync({ type: "blob", mimeType: "application/zip" });
}

/** Contenu d'un fichier de la démo, d'après son nom. `null` : pas de contenu (format sans aperçu). */
export async function demoFileBlob(name: string): Promise<Blob | null> {
  switch (extensionOf(name)) {
    case "csv":
      return new Blob([csv()], { type: "text/csv" });
    case "txt":
      return new Blob([BRIEF], { type: "text/plain" });
    case "md":
      return new Blob([NOTES], { type: "text/markdown" });
    case "svg":
      return new Blob([name.includes("logo") ? LOGO_SVG : DEMO_CHART_SVG], {
        type: "image/svg+xml",
      });
    case "tsv":
      return new Blob([TSV()], { type: "text/tab-separated-values" });
    case "json":
      return new Blob([JSON_CONFIG], { type: "application/json" });
    case "ts":
      return new Blob([TS_CODE], { type: "text/plain" });
    case "html":
      return new Blob([HTML_PAGE], { type: "text/html" });
    case "xml":
      return new Blob([XML_FEED], { type: "application/xml" });
    case "rtf":
      return new Blob([RTF_DOC], { type: "application/rtf" });
    case "odt":
      return odt();
    case "ods":
      return ods();
    case "png":
      return raster("png");
    case "jpg":
    case "jpeg":
      return raster("jpeg");
    case "pdf":
      return pdf();
    case "docx":
      return docx();
    case "xlsx":
      return xlsx();
    case "pptx":
      return pptx();
    case "zip":
      return zipArchive();
    default:
      return null;
  }
}
