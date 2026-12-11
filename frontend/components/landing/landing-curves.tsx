// frontend/components/landing/landing-curves.tsx
// Courbes de fond marin (isobathes) posées sur un bord de section. Elles ondulent très lentement.

import type { CSSProperties } from "react";

const H = 900;
const LINES = Array.from({ length: 9 }, (_, i) => {
  let d = "";
  for (let k = 0; k <= 48; k++) {
    const y = (k / 48) * H;
    const x = 20 + i * 18 + 30 * Math.sin(y / 190 + i * 0.35) + 14 * Math.sin(y / 73 + i * 0.8);
    d += `${k ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return { d, opacity: 0.14 + 0.025 * (9 - i) };
});

export function SeaCurves({
  side,
  className = "",
}: {
  side: "left" | "right";
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 260 ${H}`}
      preserveAspectRatio="none"
      className={`lc-sea lc-sea-${side} ${className}`}
    >
      {LINES.map((l, i) => (
        <path key={l.d} d={l.d} strokeOpacity={l.opacity} style={{ "--i": i } as CSSProperties} />
      ))}
    </svg>
  );
}
