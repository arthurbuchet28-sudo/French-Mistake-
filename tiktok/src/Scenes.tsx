import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Backdrop, CheckBox, Fade, Page3D, Sfx, SpringWords, Tick } from "./components";
import { BODY, C, PAGE_H, PAGE_W, PT, SAFE, SAFE_CX, SAFE_W, TITLE } from "./theme";
import { fitText } from "@remotion/layout-utils";

const ez = Easing.bezier(0.22, 1, 0.36, 1);
const io = Easing.bezier(0.65, 0, 0.35, 1);
const k = (f: number, a: number[], b: number[], easing = io) =>
  interpolate(f, a, b, { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });

/* Entrée d'une page : glisse depuis le côté avec une inclinaison 3D */
const useEnter = (from: "left" | "right", delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 15, stiffness: 120, mass: 0.8 } });
  const dir = from === "right" ? 1 : -1;
  return { dx: (1 - s) * 1150 * dir, rotY: (1 - s) * -38 * dir, rotZ: (1 - s) * 8 * dir, s };
};

/* =================== 1. Accroche (0–2 s) =================== */
export const SceneHook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = [
    { t: "ÉCOLE.", c: C.creme },
    { t: "ENTREPRISE.", c: C.safran },
    { t: "SALAIRE.", c: C.creme },
    { t: "AIDES.", c: C.safran },
  ];
  const step = 8;
  const active = Math.min(3, Math.floor(frame / step));
  const showWords = frame < 34;
  const s = spring({ frame: frame - active * step, fps, config: { damping: 11, stiffness: 260, mass: 0.5 } });
  const shake = frame < 34 ? Math.sin(frame * 3.1) * (1 - s) * 14 : 0;
  const w = words[active];
  const fs = Math.min(190, fitText({ text: w.t, withinWidth: SAFE_W - 20, fontFamily: TITLE }).fontSize);
  return (
    <AbsoluteFill style={{ background: C.vert }}>
      {/* rappel des pastilles de la couverture */}
      <div style={{ position: "absolute", left: SAFE.left, right: SAFE.right, top: 1440, display: "flex", gap: 14, justifyContent: "center" }}>
        {["C", "E", "E", "C", "E", "E", "C"].map((l, i) => {
          const on = frame > 4 + i * 4;
          return (
            <div key={i} style={{ width: 92, height: 50, borderRadius: 10, background: l === "C" ? C.safran : "transparent", border: `3px solid ${l === "C" ? C.safran : C.vertClair}`, opacity: on ? 0.9 : 0, transform: `translateY(${on ? 0 : 30}px)` }} />
          );
        })}
      </div>
      {showWords ? (
        <div
          style={{
            position: "absolute",
            left: SAFE.left,
            width: SAFE_W,
            top: 820,
            textAlign: "center",
            fontFamily: TITLE,
            fontSize: fs,
            lineHeight: 1,
            color: w.c,
            transform: `translate(${shake}px, ${-shake * 0.5}px) scale(${2.1 - 1.1 * s}) rotate(${(1 - s) * -6}deg)`,
            opacity: Math.min(1, s * 3),
          }}
        >
          {w.t}
        </div>
      ) : null}
      {showWords ? (
        <div style={{ position: "absolute", left: SAFE.left, width: SAFE_W, top: 640, display: "flex", justifyContent: "center", gap: 12 }}>
          {words.map((x, i) => (
            <div key={i} style={{ width: 70, height: 10, borderRadius: 5, background: i <= active ? C.safran : "rgba(250,246,238,0.25)" }} />
          ))}
        </div>
      ) : null}
      {!showWords ? (
        <SpringWords
          start={35}
          stagger={3}
          top={700}
          color={C.creme}
          maxSize={150}
          lines={[{ words: [{ t: "TU" }, { t: "PERDS" }] }, { words: [{ t: "LE" }, { t: "FIL" }, { t: "?", color: C.safran }] }]}
        />
      ) : null}
      {words.map((_, i) => (
        <Sfx key={i} at={i * step} name="click" volume={0.4} />
      ))}
      <Sfx at={33} name="whoosh" volume={0.25} />
    </AbsoluteFill>
  );
};

/* =================== 2. Couverture (2–5 s) =================== */
export const SceneCover: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const e = useEnter("right", 2);
  const scale = k(frame, [10, dur], [0.43, 0.5], Easing.linear);
  return (
    <Fade dur={dur}>
      <Backdrop bg={C.creme} accent={C.vertClair} />
      <SpringWords
        start={6}
        top={190}
        maxSize={104}
        lines={[{ words: [{ t: "LE" }, { t: "PLANNER" }, { t: "DE" }] }, { words: [{ t: "L'ALTERNANT" }, { t: "2027", color: C.safran }] }]}
      />
      <Page3D
        src="video/p-01.png"
        fx={PAGE_W / 2}
        fy={PAGE_H / 2}
        sx={SAFE_CX + 40 + e.dx}
        sy={1110}
        scale={scale}
        rotY={e.rotY - 10 + k(frame, [15, dur], [0, 16], Easing.linear)}
        rotX={6}
        rotZ={e.rotZ - 2}
      />
      <Sfx at={0} name="whoosh" />
    </Fade>
  );
};

/* =================== 3. Janvier (5–9 s) =================== */
// Pastilles relevées dans le PDF (points), converties en pixels de l'image
const colC = (c: number) => (88.33 + 74.19 * c) * PT;
const colE = (c: number) => (101.06 + 74.19 * c) * PT;
const rowY = (r: number) => (284.7 + 86.25 * r) * PT; // r = 0 : semaine du 4 janvier

export const SceneJanvier: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const e = useEnter("left", 0);
  // Zoom sur les semaines du 4 et du 11 janvier, puis panoramique de lundi à vendredi
  // Lundi–vendredi : x 111–1130 px, donc lisible en entier à l'échelle 1
  const scale = k(frame, [14, 42], [0.44, 1.0], ez) + k(frame, [42, 120], [0, 0.06], Easing.linear);
  const fx = k(frame, [14, 42, 120], [PAGE_W / 2, 600, 660]);
  const fy = k(frame, [14, 42], [PAGE_H / 2, rowY(0.5) - 40]);
  // Rythme d'exemple : C = jour d'école, E = jour en entreprise
  const plan: ("C" | "E")[][] = [
    ["C", "E"], // lun 4, lun 11
    ["C", "E"],
    ["E", "C"],
    ["E", "C"],
    ["E", "E"],
  ];
  const ticks: { x: number; y: number; kind: "C" | "E"; at: number }[] = [];
  let t = 44;
  plan.forEach((col, c) =>
    col.forEach((kind, r) => {
      ticks.push({ x: kind === "C" ? colC(c) : colE(c), y: rowY(r), kind, at: t });
      t += 6;
    }),
  );
  return (
    <Fade dur={dur}>
      <Backdrop bg={C.creme} accent={C.vertClair} seed={1} />
      <Page3D src="video/p-06.png" fx={fx} fy={fy} sx={540 + e.dx} sy={1130} scale={scale} rotY={e.rotY + k(frame, [40, dur], [-3, 3], Easing.linear)} rotX={3} rotZ={e.rotZ}>
        {ticks.map((tk, i) => (
          <Tick key={i} {...tk} />
        ))}
      </Page3D>
      <CaptionPlate top={170} h={300} />
      <SpringWords
        start={4}
        top={205}
        maxSize={100}
        lines={[{ words: [{ t: "COCHE" }, { t: "TES" }, { t: "JOURS" }] }, { words: [{ t: "ÉCOLE", color: C.safran }, { t: "/" }, { t: "ENTREPRISE" }] }]}
      />
      <Sfx at={0} name="whoosh" />
      {ticks.map((tk, i) => (
        <Sfx key={i} at={tk.at} name="click" />
      ))}
    </Fade>
  );
};

/* Bandeau crème derrière le texte quand une page passe dessous */
const CaptionPlate: React.FC<{ top: number; h: number }> = ({ top, h }) => (
  <div style={{ position: "absolute", left: 0, width: 1080, top: 0, height: top + h, background: `linear-gradient(${C.creme} 82%, rgba(250,246,238,0))` }} />
);

/* =================== 4. Salaire (9–12 s) =================== */
export const SceneSalaire: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const e = useEnter("right", 0);
  // grille : x 111–1542, y 386–820 ; encadré « Brut ≠ Net » : titre y ≈ 1000–1035
  const scale = k(frame, [12, 34, 58, 78], [0.44, 0.7, 0.7, 0.98], ez);
  const fx = k(frame, [12, 34, 58, 78], [PAGE_W / 2, 826, 826, 480], ez);
  const fy = k(frame, [12, 34, 58, 78], [PAGE_H / 2, 600, 600, 1080], ez);
  const hl1 = k(frame, [34, 48], [0, 1], ez);
  const hl2 = k(frame, [74, 86], [0, 1], ez);
  return (
    <Fade dur={dur}>
      <Backdrop bg={C.creme} accent={C.vertClair} seed={2} />
      <Page3D src="video/p-23.png" fx={fx} fy={fy} sx={540 + e.dx} sy={1110} scale={scale} rotY={e.rotY + k(frame, [30, dur], [5, -4], Easing.linear)} rotX={3} rotZ={e.rotZ}>
        {/* surlignage orange de la 1re année */}
        <div style={{ position: "absolute", left: 113, top: 450, height: 121, width: 1428 * hl1, background: C.safran, opacity: 0.38, mixBlendMode: "multiply", borderRadius: 8 }} />
        {/* soulignage du titre « Brut ≠ Net » */}
        <div style={{ position: "absolute", left: 140, top: 990, height: 46, width: 570 * hl2, background: C.safran, opacity: 0.45, mixBlendMode: "multiply", borderRadius: 6 }} />
      </Page3D>
      <CaptionPlate top={170} h={300} />
      <SpringWords
        start={4}
        top={205}
        maxSize={92}
        lines={[{ words: [{ t: "TON" }, { t: "SALAIRE" }, { t: "D'APPRENTI," }] }, { words: [{ t: "BRUT", color: C.safran }, { t: "ET" }, { t: "NET", color: C.safran }, { t: "EXPLIQUÉS" }] }]}
      />
      <Sfx at={0} name="whoosh" />
      <Sfx at={36} name="pop" />
      <Sfx at={60} name="whoosh" volume={0.2} />
      <Sfx at={76} name="pop" />
    </Fade>
  );
};

/* =================== 5. Aides (12–15 s) =================== */
// Haut de la vraie page 25 (titre + phrase d'accroche), puis checklist redessinée
// avec des intitulés génériques tirés du PDF, sans nom d'organisme.
const AIDES = [
  { t: "Aides au logement", d: "Si tu paies un loyer" },
  { t: "Prime d'activité", d: "Dès 18 ans, selon tes ressources" },
  { t: "Aides au permis", d: "Des aides locales existent encore" },
  { t: "Premier équipement", d: "Le matériel nécessaire à ta formation" },
];
const AIDES_H = 330 + 100 + AIDES.length * 200 + 70;

export const SceneAides: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const e = useEnter("left", 0);
  const scale = k(frame, [10, 34], [0.5, 0.64], ez) + k(frame, [34, 90], [0, 0.03], Easing.linear);
  const fy = k(frame, [10, 34], [AIDES_H / 2, AIDES_H / 2 + 60], ez);
  return (
    <Fade dur={dur}>
      <Backdrop bg={C.creme} accent={C.vertClair} seed={3} />
      <Page3D src="" w={PAGE_W} h={AIDES_H} fx={PAGE_W / 2} fy={fy} sx={530 + e.dx} sy={1080} scale={scale} rotY={e.rotY + k(frame, [20, dur], [-5, 4], Easing.linear)} rotX={4} rotZ={e.rotZ}>
        <Img src={staticFile("video/p25-top.png")} style={{ width: PAGE_W, display: "block" }} />
        <div style={{ position: "absolute", left: 110, right: 110, top: 330, borderRadius: 26, overflow: "hidden", border: `3px solid #E4DED2`, background: C.carte }}>
          <div style={{ background: C.vert, color: C.creme, fontFamily: BODY, fontWeight: 700, fontSize: 40, letterSpacing: 3, height: 100, display: "flex", alignItems: "center", padding: "0 50px 0 130px" }}>
            <div style={{ flex: 1 }}>AIDE</div>
            <div style={{ width: 360 }}>STATUT</div>
          </div>
          {AIDES.map((a, i) => {
            const at = 30 + i * 11;
            const st = frame >= at + 4;
            return (
              <div key={i} style={{ height: 200, display: "flex", alignItems: "center", padding: "0 50px 0 40px", borderTop: i ? "3px solid #E4DED2" : undefined }}>
                <CheckBox size={64} at={at} />
                <div style={{ flex: 1, marginLeft: 36 }}>
                  <div style={{ fontFamily: BODY, fontWeight: 700, fontSize: 66, color: C.vert }}>{a.t}</div>
                  <div style={{ fontFamily: BODY, fontWeight: 500, fontSize: 44, color: "#5C6B66", marginTop: 8 }}>{a.d}</div>
                </div>
                <div style={{ width: 360, fontFamily: BODY, fontWeight: 700, fontSize: 40, color: C.vert }}>
                  {["À voir", "Demandé", "Reçu"].map((s, j) => (
                    <div key={j} style={{ display: "flex", alignItems: "center", gap: 14, opacity: st && j !== 0 ? 0.45 : 1, height: 50 }}>
                      <div style={{ width: 30, height: 30, borderRadius: "50%", border: `3px solid ${C.vert}`, background: j === 0 && st ? C.safran : "transparent" }} />
                      {s}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Page3D>
      <CaptionPlate top={170} h={300} />
      <SpringWords
        start={4}
        top={205}
        maxSize={96}
        lines={[{ words: [{ t: "LES" }, { t: "AIDES" }, { t: "À" }, { t: "VÉRIFIER," }] }, { words: [{ t: "EN" }, { t: "CHECKLIST", color: C.safran }] }]}
      />
      <Sfx at={0} name="whoosh" />
      {AIDES.map((_, i) => (
        <Sfx key={i} at={30 + i * 11} name="click" />
      ))}
    </Fade>
  );
};

/* =================== 6. Enchaînement rapide (15–18 s) =================== */
const MONTAGE = [
  { src: "video/p-19.png", label: "MISSIONS" },
  { src: "video/p-21.png", label: "COMPÉTENCES" },
  { src: "video/p-26.png", label: "EXAMENS" },
  { src: "video/p28-clean.png", label: "CV" },
];
export const SceneMontage: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const seg = dur / MONTAGE.length;
  const active = Math.min(MONTAGE.length - 1, Math.floor(frame / seg));
  const hi = (i: number) => (i === active ? C.safran : C.vert);
  return (
    <Fade dur={dur}>
      <Backdrop bg={C.creme} accent={C.vertClair} seed={4} />
      {MONTAGE.map((m, i) => {
        if (i > active || i < active - 1) return null;
        const local = frame - i * seg;
        const s = spring({ frame: local, fps, config: { damping: 16, stiffness: 150, mass: 0.7 } });
        const dir = i % 2 ? -1 : 1;
        const zoom = 0.6 + local * 0.0022;
        // la page suivante pousse celle-ci hors de l'écran, du côté opposé
        const next = spring({ frame: frame - (i + 1) * seg, fps, config: { damping: 16, stiffness: 150, mass: 0.7 } });
        const push = i < MONTAGE.length - 1 ? next * 1150 * dir : 0;
        return (
          <div key={i} style={{ position: "absolute", inset: 0, zIndex: i }}>
          <Page3D
            src={m.src}
            fx={PAGE_W / 2}
            fy={620}
            sx={540 + (1 - s) * 1150 * dir + push}
            sy={760}
            scale={zoom}
            rotY={(1 - s) * -40 * dir + 4 * dir}
            rotZ={(1 - s) * 9 * dir + (i % 2 ? 1.5 : -1.5)}
            rotX={4}
          />
          </div>
        );
      })}
      <div style={{ position: "absolute", inset: 0, zIndex: 10 }}>
      <CaptionPlate top={170} h={300} />
      <div style={{ position: "absolute", left: SAFE.left, width: SAFE_W, top: 205 }}>
        <SpringWords
          start={2}
          stagger={2}
          top={0}
          maxSize={92}
          lines={[{ words: [{ t: "MISSIONS", color: hi(0) }, { t: "·" }, { t: "COMPÉTENCES", color: hi(1) }] }, { words: [{ t: "EXAMENS", color: hi(2) }, { t: "·" }, { t: "CV", color: hi(3) }] }]}
          left={0}
        />
      </div>
      </div>
      {MONTAGE.map((_, i) => (
        <Sfx key={i} at={Math.round(i * seg)} name="whoosh" volume={0.28} />
      ))}
    </Fade>
  );
};

/* =================== 7. Prix + appel à l'action (18–22 s) =================== */
export const SceneEnd: React.FC<{ prix: string; prixBarre: string; cta: string }> = ({ prix, prixBarre, cta }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cover = spring({ frame: frame - 2, fps, config: { damping: 8, stiffness: 120, mass: 0.7 } });
  const price = spring({ frame: frame - 26, fps, config: { damping: 7, stiffness: 180, mass: 0.6 } });
  const ctaS = spring({ frame: frame - 40, fps, config: { damping: 8, stiffness: 160, mass: 0.6 } });
  const pulse = 1 + Math.max(0, Math.sin((frame - 55) / 5)) * 0.05 * (frame > 55 ? 1 : 0);
  const float = Math.sin(frame / 14);
  return (
    <AbsoluteFill>
      <Backdrop bg={C.creme} accent={C.vertClair} seed={5} />
      <SpringWords
        start={6}
        top={190}
        maxSize={96}
        lines={[{ words: [{ t: "30", color: C.safran }, { t: "PAGES" }] }, { words: [{ t: "À" }, { t: "IMPRIMER" }, { t: "OU" }, { t: "SUR" }, { t: "TABLETTE" }], maxSize: 60 }]}
      />
      <Page3D
        src="video/p-01.png"
        fx={PAGE_W / 2}
        fy={PAGE_H / 2}
        sx={SAFE_CX}
        sy={720 + float * 8}
        scale={0.27 * cover}
        rotY={(1 - cover) * 60 + float * 7}
        rotZ={-3 + (1 - cover) * -10}
        rotX={5}
      />
      {/* prix */}
      <div style={{ position: "absolute", left: SAFE.left, width: SAFE_W, top: 1080, textAlign: "center", transform: `scale(${price})`, opacity: Math.min(1, price * 2) }}>
        <div style={{ display: "inline-block", fontFamily: TITLE, fontSize: 140, lineHeight: 1, color: C.vert, background: C.safran, padding: "18px 44px 22px", borderRadius: 34, transform: "rotate(-2deg)" }}>{prix}</div>
        <div style={{ fontFamily: BODY, fontWeight: 700, fontSize: 46, color: C.vert, marginTop: 22 }}>
          au lieu de <span style={{ textDecoration: "line-through", textDecorationColor: C.rouge, textDecorationThickness: 6, color: C.rouge }}>{prixBarre}</span>
        </div>
      </div>
      {/* appel à l'action */}
      <div style={{ position: "absolute", left: SAFE.left, width: SAFE_W, top: 1430, display: "flex", justifyContent: "center", transform: `scale(${ctaS * pulse})`, opacity: Math.min(1, ctaS * 2) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22, background: C.vert, color: C.creme, fontFamily: TITLE, fontSize: 64, lineHeight: 1, padding: "30px 54px", borderRadius: 999 }}>
          {cta.toUpperCase()}
          <svg width={52} height={52} viewBox="0 0 24 24">
            <path d="M12 20 V5 M5 11 L12 4 L19 11" fill="none" stroke={C.safran} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
      <Sfx at={0} name="whoosh" />
      <Sfx at={26} name="pop" volume={0.35} />
      <Sfx at={40} name="pop" volume={0.3} />
    </AbsoluteFill>
  );
};
