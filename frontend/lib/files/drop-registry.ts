// frontend/lib/files/drop-registry.ts
// Registre des zones qui acceptent des fichiers. Un fichier glissé n'importe où sur la page
// est confié à une seule zone : celle sous le pointeur si elle est visible, sinon la zone
// visible la plus « au-dessus » (fenêtre > panneau > page), puis la plus proche du pointeur.
// Une zone recouverte (par exemple l'assistant sous la fenêtre des paramètres) n'est jamais choisie.

export type DropLayer = "page" | "panel" | "dialog";
const LAYER_RANK: Record<DropLayer, number> = { page: 10, panel: 20, dialog: 30 };

export type DropTarget = {
  id: string;
  /** Où vont les fichiers, pour le message : « dans l'assistant IA ». */
  label: string;
  layer: DropLayer;
  /** Comme l'attribut `accept` d'un champ fichier : "image/*,.svg". Vide : tout. */
  accept?: string;
  /** Un seul fichier gardé (avatar, logo…). */
  single?: boolean;
  element: () => HTMLElement | null;
  onFiles: (files: File[]) => void;
  order: number;
};

const targets = new Map<string, DropTarget>();
let counter = 0;
const listeners = new Set<() => void>();
let activeId: string | null = null;

export function registerDropTarget(t: Omit<DropTarget, "order">) {
  targets.set(t.id, { ...t, order: ++counter });
  return () => {
    targets.delete(t.id);
  };
}

export function updateDropTarget(id: string, patch: Partial<Omit<DropTarget, "id" | "order">>) {
  const t = targets.get(id);
  if (t) targets.set(id, { ...t, ...patch });
}

export function getActiveDropId() {
  return activeId;
}

export function setActiveDropId(id: string | null) {
  if (id === activeId) return;
  activeId = id;
  listeners.forEach((l) => l());
}

export function subscribeActiveDrop(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const tokens = (accept?: string) =>
  (accept ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** Le fichier convient-il à la zone ? */
export function acceptsFile(t: DropTarget, file: File) {
  const list = tokens(t.accept);
  if (!list.length) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return list.some((tok) =>
    tok.startsWith(".")
      ? name.endsWith(tok)
      : tok.endsWith("/*")
        ? type.startsWith(tok.slice(0, -1))
        : type === tok,
  );
}

/** Pendant le glisser, seuls les types MIME sont connus (pas les noms). */
function mayAccept(t: DropTarget, mimes: string[]) {
  const list = tokens(t.accept);
  if (!list.length || !mimes.length) return true;
  if (list.some((tok) => tok.startsWith("."))) return true;
  return mimes.some((m) =>
    list.some((tok) => (tok.endsWith("/*") ? m.startsWith(tok.slice(0, -1)) : m === tok)),
  );
}

/** La zone est-elle réellement visible (ni masquée, ni recouverte par une fenêtre) ? */
export function visibleRect(el: HTMLElement): DOMRect | null {
  if (!el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return null;
  const left = Math.max(0, r.left);
  const top = Math.max(0, r.top);
  const right = Math.min(window.innerWidth, r.right);
  const bottom = Math.min(window.innerHeight, r.bottom);
  if (right - left < 4 || bottom - top < 4) return null;
  const inset = Math.min(10, (right - left) / 4, (bottom - top) / 4);
  const points: [number, number][] = [
    [(left + right) / 2, (top + bottom) / 2],
    [left + inset, top + inset],
    [right - inset, top + inset],
    [left + inset, bottom - inset],
    [right - inset, bottom - inset],
  ];
  const seen = points.some(([x, y]) => {
    const hit = document.elementFromPoint(x, y);
    return !!hit && (el.contains(hit) || hit.contains(el));
  });
  return seen ? new DOMRect(left, top, right - left, bottom - top) : null;
}

/** `scrolled` : la zone est hors de vue dans un panneau qui défile ; on montre le panneau. */
export type VisibleTarget = { target: DropTarget; rect: DOMRect; scrolled?: boolean };

/** Zone cachée seulement par le défilement de son panneau : rectangle visible de ce panneau. */
function scrollerRect(el: HTMLElement): DOMRect | null {
  // Une zone masquée (display: none, onglet fermé) n'a pas de taille : jamais choisie.
  const own = el.getBoundingClientRect();
  if (!el.isConnected || own.width < 4 || own.height < 4) return null;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    const scrolls =
      (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1) ||
      (/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1);
    if (scrolls) return visibleRect(p);
  }
  return null;
}

/**
 * Zones visibles et compatibles. Coûteux (mesures et tests de recouvrement) :
 * à calculer une fois au début du glisser, puis seulement si la page défile ou change de taille.
 */
export function collectVisibleTargets(mimes: string[]): VisibleTarget[] {
  const visible: VisibleTarget[] = [];
  for (const t of targets.values()) {
    const el = t.element();
    if (!el || !mayAccept(t, mimes)) continue;
    const rect = visibleRect(el);
    if (rect) {
      visible.push({ target: t, rect });
      continue;
    }
    const panel = scrollerRect(el);
    if (panel) visible.push({ target: t, rect: panel, scrolled: true });
  }
  return visible;
}

/**
 * Choix instantané parmi les zones déjà mesurées (aucune lecture du DOM) :
 * la zone sous le pointeur (la plus petite qui le contient), sinon la couche la plus haute,
 * puis la plus proche du pointeur, puis la plus récente.
 */
export function chooseDropTarget(
  visible: VisibleTarget[],
  x: number,
  y: number,
  hit: EventTarget | null,
): VisibleTarget | null {
  if (!visible.length) return null;
  if (hit instanceof Node) {
    let best: VisibleTarget | null = null;
    for (const v of visible) {
      const el = v.target.element();
      if (
        el?.contains(hit) &&
        (!best || v.rect.width * v.rect.height < best.rect.width * best.rect.height)
      )
        best = v;
    }
    if (best) return best;
  }
  const dist = (r: DOMRect) => {
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    return dx * dx + dy * dy;
  };
  let best = visible[0]!;
  for (const v of visible) {
    const diff =
      LAYER_RANK[v.target.layer] - LAYER_RANK[best.target.layer] ||
      dist(best.rect) - dist(v.rect) ||
      v.target.order - best.target.order;
    if (diff > 0) best = v;
  }
  return best;
}

export function pickDropTarget(x: number, y: number, mimes: string[]): VisibleTarget | null {
  return chooseDropTarget(collectVisibleTargets(mimes), x, y, document.elementFromPoint(x, y));
}

export function getDropTarget(id: string) {
  return targets.get(id);
}
