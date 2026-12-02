// frontend/lib/files/demo-samples.ts
// Fichiers d'exemple des formats courants en entreprise (OpenDocument, RTF, TSV, JSON,
// code, HTML, XML, logo SVG, images PNG et JPEG), pour voir chaque aperçu et chaque éditeur.

import { PROSPECTS } from "./demo-files";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <rect x="0" y="0" width="640" height="400" fill="#f8fafc"/>
  <g id="symbole">
    <circle cx="170" cy="200" r="92" fill="#1d4ed8"/>
    <path d="M128 250 L128 150 L156 150 L156 224 L214 224 L214 250 Z" fill="#ffffff"/>
    <path d="M232 118 C262 150 262 250 232 282" fill="none" stroke="#f97316" stroke-width="10" stroke-linecap="round"/>
  </g>
  <g id="texte">
    <text x="300" y="196" font-family="Inter, Arial, sans-serif" font-size="58" font-weight="700" fill="#0f172a">LeadCortex</text>
    <text x="302" y="240" font-family="Inter, Arial, sans-serif" font-size="22" fill="#64748b">Prospection intelligente</text>
  </g>
  <polygon points="560,300 572,326 600,328 578,346 586,374 560,358 534,374 542,346 520,328 548,326" fill="#facc15"/>
</svg>`;

export const TSV = () => PROSPECTS.map((r) => r.join("\t")).join("\n");

export const JSON_CONFIG = JSON.stringify(
  {
    sequence: "Recrutement CTO",
    etapes: [
      { jour: 0, canal: "email", objet: "Votre recrutement de CTO" },
      { jour: 3, canal: "linkedin", action: "invitation" },
      { jour: 7, canal: "email", objet: "Petite relance" },
    ],
    horaires: { debut: "09:00", fin: "18:00", fuseau: "Europe/Paris" },
    actif: true,
  },
  null,
  2,
);

export const TS_CODE = `// Score d'un lead : signal d'intention, taille, fraîcheur du dernier contact.
type Lead = {
  employees: number;
  signal: "recrutement" | "levee" | "expansion" | null;
  lastTouchDays: number;
};

const SIGNAL_WEIGHT: Record<string, number> = {
  recrutement: 0.4,
  levee: 0.35,
  expansion: 0.25,
};

export function scoreLead(lead: Lead): number {
  const size = Math.min(1, lead.employees / 200);
  const signal = lead.signal ? SIGNAL_WEIGHT[lead.signal] : 0;
  const freshness = Math.max(0, 1 - lead.lastTouchDays / 30);
  return Math.round((size * 0.3 + signal * 0.5 + freshness * 0.2) * 100);
}
`;

export const HTML_PAGE = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>Webinaire prospection</title>
  </head>
  <body>
    <h1>Webinaire : trouver ses prochains clients</h1>
    <p>Jeudi 12 décembre, 11 h. 45 minutes, questions incluses.</p>
    <a href="#inscription">Je m'inscris</a>
  </body>
</html>
`;

export const XML_FEED = `<?xml version="1.0" encoding="UTF-8"?>
<prospects>
  <prospect score="92">
    <nom>Claire Martin</nom>
    <entreprise>Novacorp</entreprise>
  </prospect>
  <prospect score="87">
    <nom>Hugo Bernard</nom>
    <entreprise>Helios Labs</entreprise>
  </prospect>
</prospects>
`;

export const RTF_DOC = [
  "{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Calibri;}}",
  "\\f0\\fs36\\b Devis n\\'b0 2024-118\\b0\\par",
  "\\fs22 Client : Helios Labs\\par",
  "\\par",
  "Licence LeadCortex, 8 utilisateurs : 12 000 \\'80 HT par an.\\par",
  "Accompagnement au d\\'e9marrage : offert.\\par",
  "\\par",
  "Validit\\'e9 du devis : 30 jours.\\par",
  "}",
].join("\n");

export async function odt(): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  zip.file(
    "META-INF/manifest.xml",
    `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`,
  );
  const p = (t: string) => `<text:p>${esc(t)}</text:p>`;
  const h = (t: string) => `<text:h text:outline-level="1">${esc(t)}</text:h>`;
  const body = [
    h("Contrat de prestation"),
    p("Entre LeadCortex et Helios Labs."),
    h("Article 1 : objet"),
    p("Mise à disposition de la plateforme LeadCortex pour 8 utilisateurs."),
    h("Article 2 : durée"),
    p("Douze mois à compter de la signature, renouvelables."),
    h("Article 3 : prix"),
    p("12 000 € HT par an, payables à la commande."),
  ].join("");
  zip.file(
    "content.xml",
    `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:body><office:text>${body}</office:text></office:body></office:document-content>`,
  );
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.oasis.opendocument.text" });
}

export async function ods(): Promise<Blob> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["Poste", "Janvier", "Février", "Mars", "Total"],
      ["Logiciels", 1200, 1200, 1350, 3750],
      ["Publicité", 3000, 2500, 4000, 9500],
      ["Événements", 0, 4500, 0, 4500],
      ["Total", 4200, 8200, 5350, 17750],
    ]),
    "Budget T1",
  );
  const out = XLSX.write(wb, { type: "array", bookType: "ods" }) as ArrayBuffer;
  return new Blob([out], { type: "application/vnd.oasis.opendocument.spreadsheet" });
}

/** Image matricielle dessinée à la volée (PNG ou JPEG). */
export async function raster(kind: "png" | "jpeg"): Promise<Blob | null> {
  if (typeof OffscreenCanvas === "undefined") return null;
  const c = new OffscreenCanvas(1200, 750);
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  if (kind === "png") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 1200, 750);
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 44px Arial";
    ctx.fillText("Taux de réponse par séquence", 70, 110);
    const bars: [string, number][] = [
      ["Recrutement CTO", 18],
      ["Levée de fonds", 14],
      ["Relance J+3", 11],
      ["Webinaire", 7],
    ];
    bars.forEach(([label, v], i) => {
      ctx.fillStyle = ["#1d4ed8", "#3b82f6", "#60a5fa", "#93c5fd"][i]!;
      ctx.fillRect(330, 190 + i * 130, v * 42, 80);
      ctx.fillStyle = "#334155";
      ctx.font = "28px Arial";
      ctx.fillText(label, 70, 240 + i * 130);
      ctx.fillText(`${v} %`, 345 + v * 42, 240 + i * 130);
    });
  } else {
    const g = ctx.createLinearGradient(0, 0, 1200, 750);
    g.addColorStop(0, "#1e3a8a");
    g.addColorStop(1, "#f97316");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1200, 750);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(150 + i * 130, 560 - (i % 3) * 120, 60 + (i % 4) * 25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 72px Arial";
    ctx.fillText("Campagne de décembre", 80, 230);
    ctx.font = "34px Arial";
    ctx.fillText("40 rendez-vous qualifiés avant le 31", 84, 300);
  }
  return c.convertToBlob({ type: `image/${kind}`, quality: 0.9 });
}

/** Fichiers d'exemple des formats courants en entreprise. */
export const SAMPLE_FILES = [
  "prospects.csv",
  "export-prospects.tsv",
  "pipeline.xlsx",
  "budget.ods",
  "proposition.docx",
  "contrat.odt",
  "devis.rtf",
  "rapport-q3.pdf",
  "pitch.pptx",
  "brief.txt",
  "notes-reunion.md",
  "config.json",
  "score.ts",
  "page.html",
  "flux.xml",
  "logo.svg",
  "pipeline.svg",
  "capture.png",
  "visuel-campagne.jpg",
  "exports.zip",
];
