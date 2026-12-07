import { useT, useTimeScale } from "./time";
import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { fitText } from "@remotion/layout-utils";
import { BODY, C, PAGE_H, PAGE_W, SAFE, SAFE_W, TITLE } from "./theme";

/* ---------- Texte qui apparaît mot par mot (spring) ---------- */

export type Word = { t: string; color?: string };
export type Line = { words: Word[]; maxSize?: number };

const lineText = (l: Line) => l.words.map((w) => w.t).join(" ");

export const SpringWords: React.FC<{
  lines: Line[];
  top: number;
  start?: number;
  stagger?: number;
  color?: string;
  maxSize?: number;
  lineGap?: number;
  font?: string;
  left?: number;
  width?: number;
  uniform?: boolean;
}> = ({ uniform = true, lines, top, start = 0, stagger = 3, color = C.vert, maxSize = 96, lineGap = 1.05, font = TITLE, left = SAFE.left, width = SAFE_W }) => {
  const frame = useT();
  const { fps } = useVideoConfig();
  let idx = 0;
  let y = top;
  return (
    <>
      {(() => {
        const sizes = lines.map((line) =>
          Math.min(line.maxSize ?? maxSize, fitText({ text: lineText(line), withinWidth: width, fontFamily: font, fontWeight: font === TITLE ? "400" : "700" }).fontSize),
        );
        const m = Math.min(...sizes.filter((_, i) => lines[i].maxSize === undefined));
        return uniform ? sizes.map((sz, i) => (lines[i].maxSize === undefined ? m : sz)) : sizes;
      })().map((fs, li) => {
        const line = lines[li];
        const thisTop = y;
        y += fs * lineGap + 6;
        return (
          <div
            key={li}
            style={{
              position: "absolute",
              left,
              width,
              top: thisTop,
              textAlign: "center",
              fontFamily: font,
              fontWeight: font === TITLE ? 400 : 700,
              fontSize: fs,
              lineHeight: 1,
              color,
              whiteSpace: "nowrap",
            }}
          >
            {line.words.map((w, wi) => {
              const s = spring({ frame: frame - start - idx++ * stagger, fps, config: { damping: 12, stiffness: 180, mass: 0.6 } });
              return (
                <span
                  key={wi}
                  style={{
                    display: "inline-block",
                    marginRight: wi < line.words.length - 1 ? "0.25em" : 0,
                    color: w.color ?? color,
                    opacity: interpolate(s, [0, 0.4], [0, 1], { extrapolateRight: "clamp" }),
                    transform: `translateY(${(1 - s) * 60}px) scale(${0.6 + 0.4 * s})`,
                  }}
                >
                  {w.t}
                </span>
              );
            })}
          </div>
        );
      })}
    </>
  );
};

/* ---------- Page du planner en 3D, avec « caméra » ----------
   (fx, fy) : point de la page (en pixels de l'image 1653×2339) placé à l'écran en (sx, sy).
   Le zoom et les rotations se font autour de ce point. */
export const Page3D: React.FC<{
  src: string;
  fx: number;
  fy: number;
  sx: number;
  sy: number;
  scale: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  w?: number;
  h?: number;
  radius?: number;
  children?: React.ReactNode;
}> = ({ src, fx, fy, sx, sy, scale, rotX = 0, rotY = 0, rotZ = 0, w = PAGE_W, h = PAGE_H, radius = 18, children }) => (
  <div
    style={{
      position: "absolute",
      left: sx - fx,
      top: sy - fy,
      width: w,
      height: h,
      transformOrigin: `${fx}px ${fy}px`,
      transform: `perspective(2600px) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg) scale(${scale})`,
      borderRadius: radius / scale,
      overflow: "hidden",
      boxShadow: `0 ${40 / scale}px ${90 / scale}px rgba(20, 50, 42, 0.30), 0 ${10 / scale}px ${24 / scale}px rgba(20, 50, 42, 0.18)`,
      background: C.creme,
    }}
  >
    {src ? <Img src={staticFile(src)} style={{ width: w, height: h, display: "block" }} /> : null}
    {children}
  </div>
);

/* ---------- Bruitages ---------- */
export const Sfx: React.FC<{ at: number; name: "whoosh" | "click" | "pop"; volume?: number }> = ({ at, name, volume }) => {
  const v = volume ?? (name === "whoosh" ? 0.35 : name === "click" ? 0.3 : 0.25);
  const ts = useTimeScale();
  return (
    <Sequence from={Math.round(at / ts)} durationInFrames={20} layout="none">
      <Audio src={staticFile(`sfx/${name}.wav`)} volume={v} />
    </Sequence>
  );
};

/* ---------- Décor de fond ---------- */
export const Backdrop: React.FC<{ bg: string; accent: string; seed?: number }> = ({ bg, accent, seed = 0 }) => {
  const frame = useT();
  const d = (n: number) => Math.sin((frame + seed * 37) / 40 + n) * 18;
  return (
    <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>
      <div style={{ position: "absolute", width: 900, height: 900, borderRadius: "50%", background: accent, opacity: 0.55, left: -380 + d(1), top: 1180 + d(2) }} />
      <div style={{ position: "absolute", width: 620, height: 620, borderRadius: "50%", background: accent, opacity: 0.45, left: 720 + d(3), top: -260 + d(4) }} />
      {/* Bande de pastilles « cours / entreprise » comme sur la couverture */}
    </AbsoluteFill>
  );
};

/* ---------- Pastille C / E qui se coche ---------- */
export const Tick: React.FC<{ x: number; y: number; kind: "C" | "E"; at: number; r?: number }> = ({ x, y, kind, at, r = 17 }) => {
  const frame = useT();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - at, fps, config: { damping: 9, stiffness: 220, mass: 0.5 } });
  const ring = interpolate(frame - at, [0, 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  if (frame < at) return null;
  const col = kind === "C" ? C.safran : C.vert;
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: x - r * 2.4,
          top: y - r * 2.4,
          width: r * 4.8,
          height: r * 4.8,
          borderRadius: "50%",
          border: `4px solid ${col}`,
          opacity: 1 - ring,
          transform: `scale(${0.4 + ring * 0.8})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: x - r,
          top: y - r,
          width: r * 2,
          height: r * 2,
          borderRadius: "50%",
          background: col,
          transform: `scale(${s * 1.12})`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: BODY,
          fontWeight: 700,
          fontSize: r * 1.15,
          color: kind === "C" ? C.vert : C.creme,
        }}
      >
        {kind}
      </div>
    </>
  );
};

/* ---------- Case à cocher qui se coche ---------- */
export const CheckBox: React.FC<{ size: number; at: number; color?: string }> = ({ size, at, color = C.vert }) => {
  const frame = useT();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - at, fps, config: { damping: 10, stiffness: 200, mass: 0.5 } });
  const draw = interpolate(frame - at, [0, 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const on = frame >= at;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        border: `${size * 0.09}px solid ${color}`,
        background: on ? color : "transparent",
        transform: `scale(${on ? 0.85 + 0.15 * s : 1})`,
        position: "relative",
        flexShrink: 0,
      }}
    >
      <svg viewBox="0 0 24 24" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <path d="M5 12.5 L10 17.5 L19 7" fill="none" stroke={C.safran} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={24} strokeDashoffset={24 * (1 - draw)} />
      </svg>
    </div>
  );
};

/* Ombre/teinte des scènes */
export const Fade: React.FC<{ dur: number; children: React.ReactNode }> = ({ dur, children }) => {
  const frame = useT();
  const out = interpolate(frame, [dur - 5, dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ transform: `translateX(${-out * 140}px)`, opacity: 1 - out * 0.6 }}>{children}</AbsoluteFill>;
};
