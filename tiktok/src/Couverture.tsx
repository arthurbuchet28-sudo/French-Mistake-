import React from "react";
import { AbsoluteFill } from "remotion";
import { Page3D, SpringWords } from "./components";
import { C, PAGE_H, PAGE_W, SAFE, SAFE_W, TITLE, BODY } from "./theme";

// Couverture TikTok 1080×1920. L'essentiel reste dans la zone centrale 3:4
// (y 240–1680) visible dans la grille du profil.
export const Couverture: React.FC = () => (
  <AbsoluteFill style={{ background: C.vert, overflow: "hidden" }}>
    <div style={{ position: "absolute", width: 900, height: 900, borderRadius: "50%", background: "#24594A", left: -420, top: 1150 }} />
    <div style={{ position: "absolute", width: 700, height: 700, borderRadius: "50%", background: "#24594A", left: 700, top: -300 }} />
    <SpringWords
      start={-100}
      top={280}
      color={C.creme}
      maxSize={112}
      lines={[{ words: [{ t: "TON" }, { t: "ANNÉE" }, { t: "D'ALTERNANCE" }] }, { words: [{ t: "ENFIN" }, { t: "ORGANISÉE", color: C.safran }] }]}
    />
    <Page3D src="video/p-23.png" fx={PAGE_W / 2} fy={PAGE_H / 2} sx={760} sy={1060} scale={0.3} rotZ={9} rotY={-10} />
    <Page3D src="video/p-06.png" fx={PAGE_W / 2} fy={PAGE_H / 2} sx={250} sy={1080} scale={0.3} rotZ={-9} rotY={10} />
    <Page3D src="video/p-01.png" fx={PAGE_W / 2} fy={PAGE_H / 2} sx={505} sy={1020} scale={0.36} rotZ={-1.5} rotX={4} />
    <div style={{ position: "absolute", left: SAFE.left, width: SAFE_W, top: 1500, display: "flex", justifyContent: "center", gap: 16 }}>
      {["CALENDRIER", "SALAIRE", "AIDES", "EXAMENS"].map((t) => (
        <div key={t} style={{ fontFamily: BODY, fontWeight: 700, fontSize: 30, letterSpacing: 1.5, color: C.vert, background: C.vertClair, padding: "12px 20px", borderRadius: 999 }}>{t}</div>
      ))}
    </div>
    <div style={{ position: "absolute", left: SAFE.left, width: SAFE_W, top: 1585, textAlign: "center", fontFamily: TITLE, fontSize: 40, color: C.safran }}>PLANNER 2027 · 30 PAGES</div>
  </AbsoluteFill>
);
