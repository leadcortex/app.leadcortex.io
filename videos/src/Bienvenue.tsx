import React from "react";
import {
  AbsoluteFill,
  Img,
  staticFile,
  Easing,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadSerif } from "@remotion/google-fonts/InstrumentSerif";
import { FPS, type BienvenueProps } from "./props";

const inter = loadInter("normal", { weights: ["400", "500", "600"], subsets: ["latin"] });
const serif = loadSerif("italic", { weights: ["400"], subsets: ["latin"] });

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = Easing.out(Easing.cubic);
const prog = (f: number, a: number, b: number) =>
  interpolate(f, [a, b], [0, 1], { ...clamp, easing: ease });

type Theme = Pick<
  BienvenueProps,
  "background" | "surface" | "surfaceHigh" | "text" | "muted" | "accent" | "accentText"
>;

// Fondu d'entrée/sortie commun à chaque scène.
const SceneFade: React.FC<{ duration: number; children: React.ReactNode }> = ({
  duration,
  children,
}) => {
  const f = useCurrentFrame();
  const opacity = interpolate(f, [0, 12, duration - 12, duration], [0, 1, 1, 0], clamp);
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
};

// Logo du site (mêmes tracés que frontend/components/brand), ratio conservé, proportions de l'en-tête.
const LogoLockup: React.FC<{ size: number }> = ({ size }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f, fps, config: { damping: 200 } });
  const wordH = Math.round(size * 0.44);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: Math.round(size * 0.28),
        marginBottom: 48,
        opacity: s,
        scale: interpolate(s, [0, 1], [0.94, 1]),
      }}
    >
      <Img src={staticFile("sonavit-mark-sombre.svg")} style={{ width: size, height: size }} />
      <Img src={staticFile("sonavit-wordmark-sombre.svg")} style={{ height: wordH, width: (wordH * 1012) / 179 }} />
    </div>
  );
};

// ---------- Écran d'intro / de fin ----------
const TitleScene: React.FC<{
  t: Theme;
  eyebrow?: string;
  title: string;
  subtitle: string;
}> = ({ t, eyebrow, title, subtitle }) => {
  const f = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const sq = width < 1500;
  const up = (delay: number) => {
    const s = spring({ frame: f - delay, fps, config: { damping: 200 } });
    return {
      opacity: s,
      translate: `0px ${interpolate(s, [0, 1], [32, 0])}px`,
    };
  };
  return (
    <AbsoluteFill
      style={{ justifyContent: "center", alignItems: "center", padding: 96, textAlign: "center" }}
    >
      <LogoLockup size={sq ? 120 : 144} />
      {eyebrow ? (
        <div
          style={{
            ...up(0),
            fontSize: 28,
            fontWeight: 500,
            color: t.accent,
            letterSpacing: 2,
            textTransform: "uppercase",
            marginBottom: 32,
          }}
        >
          {eyebrow}
        </div>
      ) : null}
      <div
        style={{
          ...up(6),
          fontFamily: serif.fontFamily,
          fontStyle: "italic",
          fontSize: sq ? 112 : 144,
          lineHeight: 1.05,
          color: t.text,
          maxWidth: 1500,
        }}
      >
        {title}
      </div>
      <div
        style={{
          ...up(16),
          marginTop: 32,
          fontSize: sq ? 40 : 48,
          color: t.muted,
          maxWidth: 1200,
          lineHeight: 1.3,
        }}
      >
        {subtitle}
      </div>
    </AbsoluteFill>
  );
};

// ---------- Maquettes d'interface (coordonnées dans une fenêtre 1040 x 640) ----------
const WIN_W = 1040;
const WIN_H = 640;
const CTA = { x: 880, y: 112, w: 200, h: 52 }; // centre du bouton

const Bar: React.FC<{ w: number; h?: number; color: string; style?: React.CSSProperties }> = ({
  w,
  h = 14,
  color,
  style,
}) => <div style={{ width: w, height: h, borderRadius: h / 2, background: color, ...style }} />;

// Étape 1 : des lignes de prospects apparaissent.
const AddRows: React.FC<{ t: Theme; f: number; clickAt: number }> = ({ t, f, clickAt }) => (
  <>
    {[0, 1, 2, 3].map((i) => {
      const p = prog(f, clickAt + 4 + i * 6, clickAt + 22 + i * 6);
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: 260,
            top: 190 + i * 88,
            width: 740,
            height: 68,
            borderRadius: 16,
            background: t.surfaceHigh,
            display: "flex",
            alignItems: "center",
            gap: 20,
            padding: "0 24px",
            opacity: p,
            translate: `0px ${(1 - p) * 24}px`,
          }}
        >
          <div style={{ width: 36, height: 36, borderRadius: 18, background: t.muted, opacity: 0.5 }} />
          <Bar w={220 - i * 20} color={t.muted} style={{ opacity: 0.6 }} />
          <Bar w={120} color={t.muted} style={{ opacity: 0.3, marginLeft: "auto" }} />
        </div>
      );
    })}
  </>
);

// Étape 2 : les champs vides se remplissent (mail, téléphone) et une coche apparaît.
const EnrichRows: React.FC<{ t: Theme; f: number; clickAt: number }> = ({ t, f, clickAt }) => (
  <>
    {[0, 1, 2, 3].map((i) => {
      const p = prog(f, clickAt + 4 + i * 8, clickAt + 26 + i * 8);
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: 260,
            top: 190 + i * 88,
            width: 740,
            height: 68,
            borderRadius: 16,
            background: t.surfaceHigh,
            display: "flex",
            alignItems: "center",
            gap: 20,
            padding: "0 24px",
          }}
        >
          <div style={{ width: 36, height: 36, borderRadius: 18, background: t.muted, opacity: 0.5 }} />
          <Bar w={200 - i * 16} color={t.muted} style={{ opacity: 0.6 }} />
          {[170, 130].map((w, k) => (
            <div
              key={k}
              style={{
                width: w,
                height: 28,
                borderRadius: 14,
                border: `2px dashed ${t.muted}`,
                opacity: 0.55 * (1 - p),
                marginLeft: k === 0 ? "auto" : 0,
                position: "relative",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  inset: -2,
                  borderRadius: 14,
                  background: t.accent,
                  opacity: p,
                  width: `${p * 100}%`,
                }}
              />
            </div>
          ))}
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              background: t.accent,
              scale: p,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="18" height="18" viewBox="0 0 18 18">
              <path d="M3 9.5 L7.5 14 L15 4.5" stroke={t.accentText} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      );
    })}
  </>
);

// Étape 3 : un brouillon généré (2 e-mails avec {{prenom}}), puis des prospects inscrits.
const SequenceDraft: React.FC<{ t: Theme; f: number; clickAt: number }> = ({ t, f, clickAt }) => {
  const cards = [
    { top: 190, day: "Jour de l'inscription", subject: "Bonjour {{prenom}}," },
    { top: 340, day: "Jour 3", subject: "Une question, {{prenom}}" },
  ];
  const enroll = prog(f, clickAt + 34, clickAt + 52);
  return (
    <>
      {cards.map((c, i) => {
        const p = prog(f, clickAt + 4 + i * 12, clickAt + 22 + i * 12);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 260,
              top: c.top,
              width: 740,
              height: 130,
              borderRadius: 16,
              background: t.surfaceHigh,
              padding: "16px 24px",
              boxSizing: "border-box",
              opacity: p,
              translate: `0px ${(1 - p) * 24}px`,
              fontFamily: inter.fontFamily,
            }}
          >
            <div style={{ display: "flex", gap: 16, fontSize: 20, color: t.muted }}>
              <span style={{ color: t.text, fontWeight: 600 }}>{i + 1}</span>
              <span>E-mail</span>
              <span>{c.day}</span>
            </div>
            <div style={{ marginTop: 12, fontSize: 26, fontWeight: 600, color: t.accent }}>{c.subject}</div>
            <Bar w={560} h={12} color={t.muted} style={{ opacity: 0.4, marginTop: 16 }} />
            <Bar w={400 - i * 60} h={12} color={t.muted} style={{ opacity: 0.4, marginTop: 10 }} />
          </div>
        );
      })}
      <div
        style={{
          position: "absolute",
          left: 260,
          top: 500,
          height: 64,
          width: 740,
          display: "flex",
          alignItems: "center",
          gap: 16,
          opacity: enroll,
          translate: `0px ${(1 - enroll) * 16}px`,
          fontFamily: inter.fontFamily,
        }}
      >
        <div style={{ padding: "0 24px", height: 48, borderRadius: 12, border: `2px solid ${t.muted}`, color: t.text, fontSize: 22, fontWeight: 500, display: "flex", alignItems: "center" }}>
          Inscrire des prospects
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ width: 36, height: 36, borderRadius: 18, background: t.accent, opacity: 0.9 - i * 0.2, marginLeft: i === 0 ? "auto" : -20 }} />
        ))}
      </div>
    </>
  );
};

// Étape 4 : histogramme + courbe de résultats.
const Results: React.FC<{ t: Theme; f: number; clickAt: number }> = ({ t, f, clickAt }) => {
  const hs = [120, 180, 150, 240, 300, 360];
  const base = 570;
  const pts = hs.map((h, i) => `${290 + i * 120 + 32},${base - h - 30}`);
  const lineLen = 640;
  const lp = prog(f, clickAt + 20, clickAt + 50);
  return (
    <>
      {hs.map((h, i) => {
        const p = prog(f, clickAt + 4 + i * 5, clickAt + 26 + i * 5);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 290 + i * 120,
              top: base - h * p,
              width: 64,
              height: h * p,
              borderRadius: "12px 12px 4px 4px",
              background: i === hs.length - 1 ? t.accent : t.surfaceHigh,
            }}
          />
        );
      })}
      <svg style={{ position: "absolute", left: 0, top: 0 }} width={WIN_W} height={WIN_H}>
        <polyline
          points={pts.join(" ")}
          fill="none"
          stroke={t.accent}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={lineLen}
          strokeDashoffset={lineLen * (1 - lp)}
        />
      </svg>
    </>
  );
};

const Cursor: React.FC<{ f: number; from: { x: number; y: number }; clickAt: number; t: Theme }> = ({
  f,
  from,
  clickAt,
  t,
}) => {
  const p = interpolate(f, [18, clickAt - 4], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const x = from.x + (CTA.x + 20 - from.x) * p;
  const y = from.y + (CTA.y + 14 - from.y) * p;
  const press = interpolate(f, [clickAt - 3, clickAt, clickAt + 5], [1, 0.82, 1], clamp);
  const ring = prog(f, clickAt, clickAt + 16);
  const appear = prog(f, 14, 24);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: appear }}>
      <div
        style={{
          position: "absolute",
          left: -36,
          top: -36,
          width: 72,
          height: 72,
          borderRadius: 36,
          border: `4px solid ${t.accent}`,
          opacity: f >= clickAt ? 1 - ring : 0,
          scale: 0.3 + ring * 0.9,
        }}
      />
      <svg width="44" height="44" viewBox="0 0 24 24" style={{ scale: press, transformOrigin: "0 0" }}>
        <path
          d="M4 2 L4 19 L8.6 14.8 L11.6 21.5 L14.2 20.3 L11.2 13.7 L17.5 13.4 Z"
          fill={t.text}
          stroke={t.background}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

const Window: React.FC<{
  t: Theme;
  f: number;
  index: number;
  total: number;
  label: string;
  cta: string;
  clickAt: number;
}> = ({ t, f, index, total, label, cta, clickAt }) => {
  const press = interpolate(f, [clickAt - 3, clickAt, clickAt + 5], [1, 0.94, 1], clamp);
  const from = [
    { x: 760, y: 560 },
    { x: 300, y: 560 },
    { x: 620, y: 580 },
    { x: 940, y: 520 },
  ][index % 4];
  return (
    <div
      style={{
        position: "relative",
        width: WIN_W,
        height: WIN_H,
        borderRadius: 24,
        background: t.surface,
        border: `2px solid ${t.surfaceHigh}`,
        overflow: "hidden",
      }}
    >
      <div style={{ position: "absolute", left: 24, top: 22, display: "flex", gap: 10 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ width: 14, height: 14, borderRadius: 7, background: t.surfaceHigh }} />
        ))}
      </div>
      {/* barre latérale : une entrée par étape, l'étape courante en vert */}
      <div style={{ position: "absolute", left: 24, top: 80, width: 188 }}>
        {Array.from({ length: total }).map((_, i) => (
          <div
            key={i}
            style={{
              height: 44,
              borderRadius: 12,
              marginBottom: 12,
              background: i === index ? t.surfaceHigh : "transparent",
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "0 14px",
            }}
          >
            <div
              style={{
                width: 16,
                height: 16,
                borderRadius: 5,
                background: i === index ? t.accent : t.muted,
                opacity: i === index ? 1 : 0.35,
              }}
            />
            <Bar w={90} h={10} color={t.muted} style={{ opacity: i === index ? 0.9 : 0.35 }} />
          </div>
        ))}
      </div>
      {/* en-tête : libellé de l'étape + bouton d'action */}
      <div
        style={{
          position: "absolute",
          left: 260,
          top: CTA.y - 30,
          fontSize: 34,
          fontWeight: 600,
          color: t.text,
          fontFamily: inter.fontFamily,
          lineHeight: "60px",
        }}
      >
        {label}
      </div>
      <div
        style={{
          position: "absolute",
          left: CTA.x - CTA.w / 2,
          top: CTA.y - CTA.h / 2,
          width: CTA.w,
          height: CTA.h,
          borderRadius: 14,
          background: t.accent,
          color: t.accentText,
          fontFamily: inter.fontFamily,
          fontWeight: 600,
          fontSize: 24,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          scale: press,
        }}
      >
        {cta}
      </div>
      {index === 0 && <AddRows t={t} f={f} clickAt={clickAt} />}
      {index === 1 && <EnrichRows t={t} f={f} clickAt={clickAt} />}
      {index === 2 && <SequenceDraft t={t} f={f} clickAt={clickAt} />}
      {index === 3 && <Results t={t} f={f} clickAt={clickAt} />}
      <Cursor f={f} from={from} clickAt={clickAt} t={t} />
    </div>
  );
};

// ---------- Scène d'une étape ----------
const StepScene: React.FC<{
  t: Theme;
  index: number;
  total: number;
  stepWord: string;
  label: string;
  overview: string;
  cta: string;
}> = ({ t, index, total, stepWord, label, overview, cta }) => {
  const f = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const portrait = width < 1500;
  const s = (delay: number) => spring({ frame: f - delay, fps, config: { damping: 200 } });
  const win = s(8);
  const scale = portrait ? (width - 96) / WIN_W : 1;
  const clickAt = 72;

  const text = (
    <div style={{ width: portrait ? "100%" : 640, flexShrink: 0 }}>
      <div
        style={{
          opacity: s(0),
          fontSize: 28,
          fontWeight: 500,
          color: t.accent,
          letterSpacing: 1,
          textTransform: "uppercase",
          fontFamily: inter.fontFamily,
          marginBottom: 24,
        }}
      >
        {stepWord} {index + 1} / {total}
      </div>
      <div
        style={{
          opacity: s(4),
          translate: `0px ${interpolate(s(4), [0, 1], [28, 0])}px`,
          fontFamily: serif.fontFamily,
          fontStyle: "italic",
          fontSize: portrait ? 84 : 92,
          lineHeight: 1.05,
          color: t.text,
        }}
      >
        {label}
      </div>
      <div
        style={{
          opacity: s(14),
          translate: `0px ${interpolate(s(14), [0, 1], [28, 0])}px`,
          marginTop: 24,
          fontSize: portrait ? 36 : 38,
          lineHeight: 1.3,
          color: t.muted,
          fontFamily: inter.fontFamily,
        }}
      >
        {overview}
      </div>
      <div style={{ marginTop: 32, display: "flex", gap: 12 }}>
        {Array.from({ length: total }).map((_, i) => (
          <div
            key={i}
            style={{
              width: i === index ? 48 : 16,
              height: 8,
              borderRadius: 4,
              background: i <= index ? t.accent : t.surfaceHigh,
            }}
          />
        ))}
      </div>
    </div>
  );

  const mock = (
    <div
      style={{
        width: WIN_W * scale,
        height: WIN_H * scale,
        flexShrink: 0,
        opacity: win,
        translate: `0px ${interpolate(win, [0, 1], [48, 0])}px`,
      }}
    >
      <div style={{ transformOrigin: "0 0", scale }}>
        <Window t={t} f={f} index={index} total={total} label={label} cta={cta} clickAt={clickAt} />
      </div>
    </div>
  );

  return (
    <AbsoluteFill
      style={{
        padding: portrait ? 48 : 80,
        flexDirection: portrait ? "column" : "row",
        alignItems: "center",
        justifyContent: portrait ? "center" : "space-between",
        gap: portrait ? 48 : 64,
      }}
    >
      {text}
      {mock}
    </AbsoluteFill>
  );
};

const NOMBRES = ["zéro", "une", "deux", "trois", "quatre", "cinq"];

// ---------- Composition ----------
export const Bienvenue: React.FC<BienvenueProps> = (p) => {
  const t: Theme = p;
  const intro = Math.round(p.introSeconds * FPS);
  const step = Math.round(p.stepSeconds * FPS);
  const outro = Math.round(p.outroSeconds * FPS);
  return (
    <AbsoluteFill style={{ background: p.background, fontFamily: inter.fontFamily }}>
      <Sequence durationInFrames={intro} premountFor={FPS}>
        <SceneFade duration={intro}>
          <TitleScene t={t} eyebrow={p.introEyebrow} title={p.introTitle} subtitle={p.introSubtitle.replace("{n}", NOMBRES[p.steps.length] ?? String(p.steps.length))} />
        </SceneFade>
      </Sequence>
      {p.steps.map((st, i) => (
        <Sequence
          key={i}
          from={intro + i * step}
          durationInFrames={step}
          premountFor={FPS}
          name={`Étape ${i + 1}`}
        >
          <SceneFade duration={step}>
            <StepScene
              t={t}
              index={i}
              total={p.steps.length}
              stepWord={p.stepWord}
              label={st.label}
              overview={st.overview}
              cta={st.cta}
            />
          </SceneFade>
        </Sequence>
      ))}
      <Sequence from={intro + p.steps.length * step} durationInFrames={outro} premountFor={FPS}>
        <SceneFade duration={outro}>
          <TitleScene t={t} title={p.outroTitle} subtitle={p.outroSubtitle} />
        </SceneFade>
      </Sequence>
    </AbsoluteFill>
  );
};
