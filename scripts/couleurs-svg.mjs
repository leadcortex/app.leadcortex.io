// Repère les verts dans les illustrations SVG et, avec --bleu, les remplace par le bleu de la marque.
// Usage : node scripts/couleurs-svg.mjs [--bleu] <dossiers ou fichiers .svg>
// Les couleurs sont tournées de teinte (vert → bleu) en gardant leur clarté et leur saturation,
// pour que les dégradés et les ombres restent cohérents.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const apply = args.includes("--bleu");
const targets = args.filter((a) => a !== "--bleu");
const BLUE_HUE = 218; // ≈ oklch(… 262) du site, en teinte HSL

function list(p) {
  if (p.endsWith(".svg")) return [p];
  return fs.readdirSync(p, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? list(path.join(p, d.name)) : d.name.endsWith(".svg") ? [path.join(p, d.name)] : [],
  );
}

function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [0, 8, 4].map((n) => Math.round(f(n) * 255).toString(16).padStart(2, "0")).join("");
}

export function isGreen(hex) {
  const [h, s] = hexToHsl(hex);
  return h >= 80 && h <= 175 && s > 0.12;
}

export function toBlue(hex) {
  const [, s, l] = hexToHsl(hex);
  return hslToHex(BLUE_HUE, s, l);
}

// Auto-vérification : un vert devient bleu, un gris reste gris.
if (!isGreen("#3ddc84") || isGreen("#888888") || isGreen(toBlue("#3ddc84"))) throw new Error("couleurs-svg : calcul faux");

for (const file of targets.flatMap(list)) {
  const text = fs.readFileSync(file, "utf8");
  const greens = new Map();
  // Formes acceptées : #rrggbb, #rgb et rgb(r,g,b) ; tout est ramené à #rrggbb pour le calcul.
  const out = text.replace(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)/g, (raw) => {
    const m = raw.startsWith("rgb")
      ? "#" + raw.match(/\d+/g).map((n) => Number(n).toString(16).padStart(2, "0")).join("")
      : raw.length === 4
        ? "#" + [...raw.slice(1)].map((c) => c + c).join("")
        : raw;
    if (!isGreen(m)) return raw;
    greens.set(m.toLowerCase(), (greens.get(m.toLowerCase()) ?? 0) + 1);
    return apply ? toBlue(m) : m;
  });
  if (greens.size === 0) continue;
  const total = [...greens.values()].reduce((a, b) => a + b, 0);
  console.log(`${file.replaceAll("\\", "/")} : ${total} verts (${greens.size} teintes)${apply ? " → bleu" : ""}`);
  if (apply) fs.writeFileSync(file, out);
}
