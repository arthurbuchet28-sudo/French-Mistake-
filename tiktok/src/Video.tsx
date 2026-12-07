import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { SceneAides, SceneCover, SceneEnd, SceneHook, SceneJanvier, SceneMontage, SceneSalaire } from "./Scenes";
import { C } from "./theme";

export type VideoProps = { prix: string; prixBarre: string; cta: string };

// Découpage (30 i/s) : 0–2 s, 2–5 s, 5–9 s, 9–12 s, 12–15 s, 15–18 s, 18–22 s
export const SCENES = [
  { id: "accroche", from: 0, dur: 60 },
  { id: "couverture", from: 60, dur: 90 },
  { id: "janvier", from: 150, dur: 120 },
  { id: "salaire", from: 270, dur: 90 },
  { id: "aides", from: 360, dur: 90 },
  { id: "enchainement", from: 450, dur: 90 },
  { id: "prix", from: 540, dur: 120 },
];
export const TOTAL = 660;

export const PlannerTikTok: React.FC<VideoProps> = ({ prix, prixBarre, cta }) => (
  <AbsoluteFill style={{ background: C.creme }}>
    <Sequence from={0} durationInFrames={60}><SceneHook /></Sequence>
    <Sequence from={60} durationInFrames={90}><SceneCover dur={90} /></Sequence>
    <Sequence from={150} durationInFrames={120}><SceneJanvier dur={120} /></Sequence>
    <Sequence from={270} durationInFrames={90}><SceneSalaire dur={90} /></Sequence>
    <Sequence from={360} durationInFrames={90}><SceneAides dur={90} /></Sequence>
    <Sequence from={450} durationInFrames={90}><SceneMontage dur={90} /></Sequence>
    <Sequence from={540} durationInFrames={120}><SceneEnd prix={prix} prixBarre={prixBarre} cta={cta} /></Sequence>
  </AbsoluteFill>
);
