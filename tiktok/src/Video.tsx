import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { SceneAides, SceneCover, SceneEnd, SceneHook, SceneJanvier, SceneMontage, SceneSalaire } from "./Scenes";
import { TimeScale } from "./time";
import { C } from "./theme";

export type VideoProps = { prix: string; prixBarre: string; cta: string };

// orig : durée d'écriture de la scène ; dur : durée réelle à l'écran (30 i/s)
// 0–2,5 s · 2,5–6 s · 6–11 s · 11–15 s · 15–19 s · 19–25 s · 25–30 s
const PLAN = [
  { orig: 60, dur: 75 },
  { orig: 90, dur: 105 },
  { orig: 120, dur: 150 },
  { orig: 90, dur: 120 },
  { orig: 90, dur: 120 },
  { orig: 90, dur: 180 },
  { orig: 120, dur: 150 },
];
export const TOTAL = PLAN.reduce((a, p) => a + p.dur, 0);

export const PlannerTikTok: React.FC<VideoProps> = ({ prix, prixBarre, cta }) => {
  const scenes = [
    <SceneHook />,
    <SceneCover dur={90} />,
    <SceneJanvier dur={120} />,
    <SceneSalaire dur={90} />,
    <SceneAides dur={90} />,
    <SceneMontage dur={90} />,
    <SceneEnd prix={prix} prixBarre={prixBarre} cta={cta} />,
  ];
  let from = 0;
  return (
    <AbsoluteFill style={{ background: C.creme }}>
      {PLAN.map((p, i) => {
        const el = (
          <Sequence key={i} from={from} durationInFrames={p.dur}>
            <TimeScale s={p.orig / p.dur}>{scenes[i]}</TimeScale>
          </Sequence>
        );
        from += p.dur;
        return el;
      })}
    </AbsoluteFill>
  );
};
