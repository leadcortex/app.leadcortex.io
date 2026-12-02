// frontend/components/file-viewer/tool-icons.tsx
// Icônes des outils de la visionneuse (annotation, texte, tableur, vectoriel), au trait,
// lisibles à petite taille.

type P = { className?: string };

function Svg({ className, children }: P & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/* ---------- Annotation ---------- */

export const PointerIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 3.5 18.5 10l-6 1.6L9.8 18z" />
  </Svg>
);

export const PenIcon = (p: P) => (
  <Svg {...p}>
    <path d="M16.9 3.6a2 2 0 0 1 2.9 0l.6.6a2 2 0 0 1 0 2.9L8 19.5 3.5 20.5l1-4.5z" />
    <path d="m14.5 6 3.5 3.5" />
  </Svg>
);

export const MarkerIcon = (p: P) => (
  <Svg {...p}>
    <path d="m9 11-5.5 5.5V20h3.5L12.5 14.5" />
    <path d="m9 11 6.8-6.8a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L13 15z" />
    <path d="M14 20h7" />
  </Svg>
);

export const ArrowIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 19 19 5" />
    <path d="M10 5h9v9" />
  </Svg>
);

export const RectIcon = (p: P) => (
  <Svg {...p}>
    <rect x="4" y="5" width="16" height="14" rx="2" />
  </Svg>
);

export const EllipseIcon = (p: P) => (
  <Svg {...p}>
    <ellipse cx="12" cy="12" rx="8.5" ry="7" />
  </Svg>
);

export const TextIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 6V4.5h14V6" />
    <path d="M12 4.5v15" />
    <path d="M9 19.5h6" />
  </Svg>
);

export const EraserIcon = (p: P) => (
  <Svg {...p}>
    <path d="m7 20-3.3-3.3a1.5 1.5 0 0 1 0-2.1l9.9-9.9a1.5 1.5 0 0 1 2.1 0l5 5a1.5 1.5 0 0 1 0 2.1L13 20" />
    <path d="M7 20h14" />
    <path d="m9 10.5 6 6" />
  </Svg>
);

/* ---------- Texte ---------- */

export const WrapIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 6h18M3 12h15a3 3 0 0 1 0 6h-4" />
    <path d="m16 16-2 2 2 2" />
    <path d="M3 18h7" />
  </Svg>
);

export const BoldIcon = (p: P) => (
  <Svg {...p}>
    <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7z" strokeWidth={2.2} />
    <path d="M7 12h7a3.5 3.5 0 0 1 0 7H7z" strokeWidth={2.2} />
  </Svg>
);

export const ItalicIcon = (p: P) => (
  <Svg {...p}>
    <path d="M10 5h8M6 19h8M14 5l-4 14" />
  </Svg>
);

export const UnderlineIcon = (p: P) => (
  <Svg {...p}>
    <path d="M7 4v7a5 5 0 0 0 10 0V4" />
    <path d="M5 20h14" />
  </Svg>
);

export const StrikeIcon = (p: P) => (
  <Svg {...p}>
    <path d="M16 6.5C15 5 13.6 4.5 12 4.5c-2.5 0-4.3 1.4-4.3 3.3 0 1.2.7 2.1 1.9 2.7" />
    <path d="M4 12h16" />
    <path d="M8 17.5c1 1.4 2.5 2 4.2 2 2.6 0 4.3-1.4 4.3-3.4 0-.6-.2-1.2-.5-1.6" />
  </Svg>
);

export const TextColorIcon = ({ className, color }: P & { color: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path
      d="m6.5 16 5.5-13 5.5 13M8.4 11.5h7.2"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <rect
      x="4"
      y="18.5"
      width="16"
      height="3.5"
      rx="1"
      fill={color}
      stroke="rgba(0,0,0,.15)"
      strokeWidth={0.6}
    />
  </svg>
);

export const HighlightIcon = ({ className, color }: P & { color: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m8 12.5-3 3V17h3l3-3" />
      <path d="m8 12.5 6.5-6.5a1.8 1.8 0 0 1 2.5 0l1 1a1.8 1.8 0 0 1 0 2.5L11.5 16" />
    </g>
    <rect
      x="4"
      y="18.5"
      width="16"
      height="3.5"
      rx="1"
      fill={color}
      stroke="rgba(0,0,0,.15)"
      strokeWidth={0.6}
    />
  </svg>
);

export const BulletsIcon = (p: P) => (
  <Svg {...p}>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1" fill="currentColor" />
    <circle cx="4.5" cy="12" r="1" fill="currentColor" />
    <circle cx="4.5" cy="18" r="1" fill="currentColor" />
  </Svg>
);

export const NumbersIcon = (p: P) => (
  <Svg {...p}>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <path
      d="M4 5h1.5v4M4 9h3M4 14.5c.5-.7 1-1 1.7-1 .8 0 1.3.5 1.3 1.1 0 1.2-3 1.6-3 3.4h3"
      strokeWidth={1.4}
    />
  </Svg>
);

export const AlignIcon = ({
  className,
  to,
}: P & { to: "left" | "center" | "right" | "justify" }) => {
  const short = {
    left: "M4 12h10M4 18h13",
    center: "M7 12h10M5.5 18h13",
    right: "M10 12h10M7 18h13",
    justify: "M4 12h16M4 18h16",
  }[to];
  return (
    <Svg className={className}>
      <path d="M4 6h16" />
      <path d={short} />
    </Svg>
  );
};

export const IndentIcon = ({ className, out }: P & { out?: boolean }) => (
  <Svg className={className}>
    <path d="M11 6h9M11 12h9M4 18h16M4 6h0" />
    <path d={out ? "m7 9-3 3 3 3" : "m4 9 3 3-3 3"} />
  </Svg>
);

export const ClearFormatIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 5h12M12 5l-3.5 14" />
    <path d="m15 14 5 5M20 14l-5 5" />
  </Svg>
);

export const PaintbrushIcon = (p: P) => (
  <Svg {...p}>
    <path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L13 13.8l-2.8-2.8z" />
    <path d="M10.2 11 7.6 13.6a3 3 0 0 0-.8 1.5L6 19a2.5 2.5 0 0 1-3 2c2.5-.8 3.6-3.4 4.5-5.4" />
    <path d="m10.2 11 2.8 2.8-1.6 1.7a3 3 0 0 1-2.2.9" />
  </Svg>
);

/* ---------- Tableur ---------- */

export const RowAddIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="10" rx="1.5" />
    <path d="M3 9h18M12 17v5M9.5 19.5h5" />
  </Svg>
);

export const ColAddIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="3" width="10" height="18" rx="1.5" />
    <path d="M8 3v18M17 12h5M19.5 9.5v5" />
  </Svg>
);

export const RowRemoveIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="10" rx="1.5" />
    <path d="M3 9h18M9.5 19.5h5" />
  </Svg>
);

export const ColRemoveIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="3" width="10" height="18" rx="1.5" />
    <path d="M8 3v18M17 12h5" />
  </Svg>
);

/* ---------- Vectoriel ---------- */

/** Flèche noire : sélection d'objets entiers. */
export const SelectIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path
      d="M6 3.5v15.2l4-3.8 2.6 5.7 2.4-1.1-2.6-5.6 5.6-.4z"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={1.2}
      strokeLinejoin="round"
    />
  </svg>
);

/** Flèche blanche : sélection directe des points. */
export const DirectSelectIcon = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path
      d="M6 3.5v15.2l4-3.8 2.6 5.7 2.4-1.1-2.6-5.6 5.6-.4z"
      fill="var(--background, #fff)"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
  </svg>
);

export const PenNibIcon = (p: P) => (
  <Svg {...p}>
    <path d="m12 3 6 7-2.5 9h-7L6 10z" />
    <path d="M12 3v8" />
    <circle cx="12" cy="12.5" r="1.5" />
    <path d="M8.5 21h7" />
  </Svg>
);

export const PencilIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 21c3-1 5-4 8-4s3 2 6 1 4-4 4-4" />
    <path d="m14 3 4 4-7 7-4.5 1 1-4.5z" />
  </Svg>
);

export const LineIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 19 19 5" />
  </Svg>
);

export const StarIcon = (p: P) => (
  <Svg {...p}>
    <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
  </Svg>
);

export const HandIcon = (p: P) => (
  <Svg {...p}>
    <path d="M18 11V6.5a1.5 1.5 0 0 0-3 0V11M15 10V4.5a1.5 1.5 0 0 0-3 0V10M12 10V5.5a1.5 1.5 0 0 0-3 0V12" />
    <path d="M18 8.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1.5a7 7 0 0 1-5.6-2.8L4 14.6a1.6 1.6 0 0 1 2.5-2L9 15" />
  </Svg>
);

export const PipetteIcon = (p: P) => (
  <Svg {...p}>
    <path d="m14 7 3 3M5 16l9.5-9.5 3 3L8 19H5z" />
    <path d="m14.5 4.5 1.8-1.8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L19.5 9.5" />
  </Svg>
);

export const DuplicateIcon = (p: P) => (
  <Svg {...p}>
    <rect x="8" y="8" width="13" height="13" rx="2" />
    <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
  </Svg>
);

export const GroupIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
    <rect x="7" y="7" width="6" height="5" rx="1" />
    <rect x="11" y="12" width="6" height="5" rx="1" />
  </Svg>
);

export const UngroupIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4" width="8" height="7" rx="1" />
    <rect x="13" y="13" width="8" height="7" rx="1" />
  </Svg>
);

export const FrontIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="3" width="11" height="11" rx="1.5" strokeDasharray="2 2" />
    <rect x="10" y="10" width="11" height="11" rx="1.5" fill="currentColor" fillOpacity={0.25} />
  </Svg>
);

export const BackIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="3" width="11" height="11" rx="1.5" fill="currentColor" fillOpacity={0.25} />
    <rect x="10" y="10" width="11" height="11" rx="1.5" strokeDasharray="2 2" />
  </Svg>
);

export const AlignObjIcon = ({
  className,
  to,
}: P & { to: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" }) => {
  const d = {
    left: "M4 3v18M7 7h10M7 14h6",
    hcenter: "M12 3v18M6 7h12M8.5 14h7",
    right: "M20 3v18M7 7h10M11 14h6",
    top: "M3 4h18M7 7v10M14 7v6",
    vcenter: "M3 12h18M7 6v12M14 8.5v7",
    bottom: "M3 20h18M7 7v10M14 11v6",
  }[to];
  return (
    <Svg className={className}>
      <path d={d} strokeWidth={2} />
    </Svg>
  );
};
