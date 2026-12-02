// frontend/lib/ai/file-support.ts
// Ce que chaque modèle sait lire. Les fichiers non pris en charge restent dans la zone
// de saisie avec une raison claire, au lieu d'un « fichier invalide » générique.

import type { AiBrand } from "@/components/ai-assistant/model-selector-types";

export type FileFamily =
  "text" | "pdf" | "office" | "image" | "audio" | "video" | "archive" | "design" | "3d" | "binary";

const FAMILY_LABEL: Record<FileFamily, string> = {
  text: "texte",
  pdf: "PDF",
  office: "Office",
  image: "image",
  audio: "audio",
  video: "vidéo",
  archive: "archive",
  design: "design",
  "3d": "3D",
  binary: "binaire",
};

/** Extensions toujours lues comme du texte (code, données, notes, configuration…). */
export const TEXT_EXTENSIONS = new Set(
  (
    "txt md markdown mdx rst adoc org tex log csv tsv json jsonl ndjson geojson yaml yml toml ini cfg conf env properties xml svg html htm xhtml css scss sass less " +
    "js jsx mjs cjs ts tsx mts cts vue svelte astro py pyw ipynb rb php java kt kts scala groovy go rs c h cc cpp hpp cs fs swift m mm dart lua pl pm r jl " +
    "sh bash zsh fish ps1 psm1 bat cmd sql graphql gql proto prisma tf hcl dockerfile makefile cmake gradle lock gitignore gitattributes editorconfig npmrc " +
    "srt vtt ics vcf eml rtf diff patch"
  ).split(/\s+/),
);

const EXT_FAMILY: Record<string, FileFamily> = {
  pdf: "pdf",
  doc: "office",
  docx: "office",
  odt: "office",
  xls: "office",
  xlsx: "office",
  ods: "office",
  ppt: "office",
  pptx: "office",
  odp: "office",
  epub: "office",
  pages: "office",
  numbers: "office",
  key: "office",
  jpg: "image",
  jpeg: "image",
  png: "image",
  gif: "image",
  webp: "image",
  heic: "image",
  heif: "image",
  bmp: "image",
  tif: "image",
  tiff: "image",
  avif: "image",
  mp3: "audio",
  wav: "audio",
  m4a: "audio",
  aac: "audio",
  ogg: "audio",
  flac: "audio",
  opus: "audio",
  mp4: "video",
  mov: "video",
  webm: "video",
  mkv: "video",
  avi: "video",
  m4v: "video",
  zip: "archive",
  rar: "archive",
  "7z": "archive",
  tar: "archive",
  gz: "archive",
  tgz: "archive",
  psd: "design",
  ai: "design",
  indd: "design",
  sketch: "design",
  fig: "design",
  xd: "design",
  blend: "3d",
  fbx: "3d",
  obj: "3d",
  stl: "3d",
  glb: "3d",
  gltf: "3d",
  usdz: "3d",
};

type ModelSupport = {
  families: Set<FileFamily>;
  /** Restrictions plus fines à l'intérieur d'une famille. */
  only?: Partial<Record<FileFamily, Set<string>>>;
  maxBytes: number;
  maxArchiveBytes: number;
};

const MB = 1024 * 1024;

const ALL_OFFICE = new Set([
  "doc",
  "docx",
  "odt",
  "xls",
  "xlsx",
  "ods",
  "ppt",
  "pptx",
  "odp",
  "epub",
]);

/** Basé sur ce que chaque service accepte en pièce jointe dans son interface de chat. */
export const MODEL_FILE_SUPPORT: Record<AiBrand, ModelSupport> = {
  claude: {
    families: new Set(["text", "pdf", "office", "image", "archive"]),
    only: {
      image: new Set(["jpg", "jpeg", "png", "gif", "webp"]),
      archive: new Set(["zip"]),
      office: ALL_OFFICE,
    },
    maxBytes: 30 * MB,
    maxArchiveBytes: 30 * MB,
  },
  chatgpt: {
    families: new Set(["text", "pdf", "office", "image", "archive"]),
    only: {
      image: new Set(["jpg", "jpeg", "png", "gif", "webp"]),
      archive: new Set(["zip", "tar", "gz", "tgz"]),
      office: ALL_OFFICE,
    },
    maxBytes: 512 * MB,
    maxArchiveBytes: 512 * MB,
  },
  gemini: {
    families: new Set(["text", "pdf", "office", "image", "audio", "video"]),
    only: {
      image: new Set(["jpg", "jpeg", "png", "webp", "heic", "heif"]),
      office: new Set(["docx", "xlsx", "pptx", "odt", "ods"]),
    },
    maxBytes: 100 * MB,
    maxArchiveBytes: 0,
  },
  perplexity: {
    families: new Set(["text", "pdf", "office", "image"]),
    only: {
      image: new Set(["jpg", "jpeg", "png", "gif", "webp"]),
      office: new Set(["docx", "xlsx", "pptx"]),
    },
    maxBytes: 40 * MB,
    maxArchiveBytes: 0,
  },
  deepseek: {
    families: new Set(["text", "pdf", "office", "image"]),
    only: {
      image: new Set(["jpg", "jpeg", "png", "webp"]),
      office: new Set(["docx", "xlsx", "pptx"]),
    },
    maxBytes: 100 * MB,
    maxArchiveBytes: 0,
  },
  mistral: {
    families: new Set(["text", "pdf", "office", "image"]),
    only: {
      image: new Set(["jpg", "jpeg", "png", "gif", "webp"]),
      office: new Set(["docx", "pptx", "xlsx"]),
    },
    maxBytes: 50 * MB,
    maxArchiveBytes: 0,
  },
  groq: {
    families: new Set(["text", "image"]),
    only: { image: new Set(["jpg", "jpeg", "png", "webp"]) },
    maxBytes: 20 * MB,
    maxArchiveBytes: 0,
  },
};

export function extensionOf(name: string): string {
  const n = name.trim().toLowerCase();
  const base = n.split(/[\\/]/).pop() ?? n;
  if (["dockerfile", "makefile", ".gitignore", ".env", ".editorconfig"].includes(base)) {
    return base.replace(/^\./, "");
  }
  return base.includes(".") ? (base.split(".").pop() ?? "") : "";
}

/**
 * Famille d'un fichier. `looksLikeText` vient de la lecture du début du fichier :
 * un fichier sans extension connue mais qui contient du texte est traité comme du texte.
 */
export function fileFamily(name: string, mime?: string, looksLikeText?: boolean): FileFamily {
  const ext = extensionOf(name);
  if (TEXT_EXTENSIONS.has(ext)) return "text";
  const byExt = EXT_FAMILY[ext];
  if (byExt) return byExt;
  if (mime?.startsWith("text/") || mime === "application/json") return "text";
  if (mime?.startsWith("image/")) return "image";
  if (mime?.startsWith("audio/")) return "audio";
  if (mime?.startsWith("video/")) return "video";
  if (looksLikeText) return "text";
  return "binary";
}

function sizeLabel(bytes: number) {
  return bytes >= MB ? `${Math.round(bytes / MB)} Mo` : `${Math.round(bytes / 1024)} Ko`;
}

/** `label` : 2 ou 3 mots affichés sous le nom du fichier ; `reason` : l'explication au survol. */
export type FileVerdict = { readable: true } | { readable: false; label: string; reason: string };

/** Le modèle peut-il lire ce fichier ? Sinon, une raison lisible, sans jargon. */
export function canModelRead(
  model: { id: AiBrand; name: string },
  file: { name: string; size: number; mime?: string; looksLikeText?: boolean },
): FileVerdict {
  const support = MODEL_FILE_SUPPORT[model.id] ?? MODEL_FILE_SUPPORT.claude;
  const ext = extensionOf(file.name);
  const family = fileFamily(file.name, file.mime, file.looksLikeText);
  const extLabel = ext ? `.${ext}` : "sans extension";

  if (family === "binary") {
    return {
      readable: false,
      label: "Fichier invalide",
      reason: `Ce fichier (${extLabel}) ne contient ni texte ni format reconnu.`,
    };
  }
  if (!support.families.has(family)) {
    return {
      readable: false,
      label: "Fichier invalide",
      reason: `${model.name} ne lit pas les fichiers ${FAMILY_LABEL[family]} (${extLabel}).`,
    };
  }
  const only = support.only?.[family];
  if (only && ext && !only.has(ext)) {
    return {
      readable: false,
      label: "Fichier invalide",
      reason: `${model.name} ne lit pas le format ${extLabel}.`,
    };
  }
  const limit = family === "archive" ? support.maxArchiveBytes : support.maxBytes;
  if (file.size > limit) {
    return {
      readable: false,
      label:
        family === "archive"
          ? `${ext.toUpperCase()} limité à ${sizeLabel(limit)}`
          : "Fichier trop lourd",
      reason: `${sizeLabel(file.size)} : ${model.name} accepte ${sizeLabel(limit)} au maximum.`,
    };
  }
  return { readable: true };
}

/** Lit le début du fichier : du texte sans octet nul et presque entièrement imprimable. */
export async function sniffIsText(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  if (head.length === 0) return true;
  let printable = 0;
  for (const b of head) {
    if (b === 0) return false;
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b !== 127)) printable++;
  }
  return printable / head.length > 0.95;
}
