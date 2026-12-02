// frontend/components/file-viewer/svg-path.ts
// Lecture et écriture de l'attribut `d` d'un tracé SVG, en coordonnées absolues,
// pour déplacer ses points d'ancrage et ses poignées (sélection directe).

export type Seg =
  | { c: "M" | "L"; v: [number, number] }
  | { c: "C"; v: [number, number, number, number, number, number] }
  | { c: "Q"; v: [number, number, number, number] }
  | { c: "A"; v: [number, number, number, number, number, number, number] }
  | { c: "Z"; v: [] };

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

export function parsePath(d: string): Seg[] {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: Seg[] = [];
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let lastC: [number, number] | null = null;
  let lastQ: [number, number] | null = null;
  const num = () => Number(tokens[i++]);

  while (i < tokens.length) {
    const t = tokens[i]!;
    if (/[a-z]/i.test(t)) {
      cmd = t;
      i++;
      if (cmd === "Z" || cmd === "z") {
        out.push({ c: "Z", v: [] });
        x = sx;
        y = sy;
        lastC = lastQ = null;
        continue;
      }
    } else if (!cmd) {
      i++;
      continue;
    }
    const up = cmd.toUpperCase();
    const rel = cmd !== up;
    if (i + ARGS[up]! > tokens.length) break;
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (up) {
      case "M": {
        x = ox + num();
        y = oy + num();
        sx = x;
        sy = y;
        out.push({ c: "M", v: [x, y] });
        cmd = rel ? "l" : "L";
        lastC = lastQ = null;
        break;
      }
      case "L":
        x = ox + num();
        y = oy + num();
        out.push({ c: "L", v: [x, y] });
        lastC = lastQ = null;
        break;
      case "H":
        x = (rel ? x : 0) + num();
        out.push({ c: "L", v: [x, y] });
        lastC = lastQ = null;
        break;
      case "V":
        y = (rel ? y : 0) + num();
        out.push({ c: "L", v: [x, y] });
        lastC = lastQ = null;
        break;
      case "C": {
        const v: [number, number, number, number, number, number] = [
          ox + num(),
          oy + num(),
          ox + num(),
          oy + num(),
          ox + num(),
          oy + num(),
        ];
        out.push({ c: "C", v });
        lastC = [v[2], v[3]];
        lastQ = null;
        x = v[4];
        y = v[5];
        break;
      }
      case "S": {
        const c1: [number, number] = lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y];
        const v: [number, number, number, number, number, number] = [
          c1[0],
          c1[1],
          ox + num(),
          oy + num(),
          ox + num(),
          oy + num(),
        ];
        out.push({ c: "C", v });
        lastC = [v[2], v[3]];
        lastQ = null;
        x = v[4];
        y = v[5];
        break;
      }
      case "Q": {
        const v: [number, number, number, number] = [
          ox + num(),
          oy + num(),
          ox + num(),
          oy + num(),
        ];
        out.push({ c: "Q", v });
        lastQ = [v[0], v[1]];
        lastC = null;
        x = v[2];
        y = v[3];
        break;
      }
      case "T": {
        const c1: [number, number] = lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y];
        const v: [number, number, number, number] = [c1[0], c1[1], ox + num(), oy + num()];
        out.push({ c: "Q", v });
        lastQ = c1;
        lastC = null;
        x = v[2];
        y = v[3];
        break;
      }
      case "A": {
        const v: [number, number, number, number, number, number, number] = [
          num(),
          num(),
          num(),
          num(),
          num(),
          ox + num(),
          oy + num(),
        ];
        out.push({ c: "A", v });
        lastC = lastQ = null;
        x = v[5];
        y = v[6];
        break;
      }
    }
  }
  return out;
}

const r = (n: number) => String(Math.round(n * 100) / 100);

export function serializePath(segs: Seg[]): string {
  return segs.map((s) => (s.c === "Z" ? "Z" : `${s.c}${s.v.map(r).join(" ")}`)).join(" ");
}

/** Point d'arrivée d'un segment (ancre). */
export function endOf(s: Seg): [number, number] | null {
  switch (s.c) {
    case "M":
    case "L":
      return [s.v[0], s.v[1]];
    case "C":
      return [s.v[4], s.v[5]];
    case "Q":
      return [s.v[2], s.v[3]];
    case "A":
      return [s.v[5], s.v[6]];
    default:
      return null;
  }
}
