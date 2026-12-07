import React from "react";
import { Composition, Still } from "remotion";
import { PlannerTikTok, TOTAL } from "./Video";
import { Couverture } from "./Couverture";
import { FontGate } from "./FontGate";
import type { VideoProps } from "./Video";

const Video: React.FC<VideoProps> = (p) => <FontGate><PlannerTikTok {...p} /></FontGate>;
const Cover: React.FC = () => <FontGate><Couverture /></FontGate>;

// Modifier ici le prix et l'appel à l'action
const defaultProps = { prix: "9,90 €", prixBarre: "12,90 €", cta: "Lien en bio" };

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="PlannerTikTok" component={Video} durationInFrames={TOTAL} fps={30} width={1080} height={1920} defaultProps={defaultProps} />
    <Still id="Couverture" component={Cover} width={1080} height={1920} />
  </>
);
