import React, { createContext, useContext } from "react";
import { useCurrentFrame } from "remotion";

// Ralenti uniforme d'une scène : les scènes sont écrites dans leur timing d'origine,
// et `s` (< 1) étire toutes les animations, ressorts et bruitages compris.
const Scale = createContext(1);
export const TimeScale: React.FC<{ s: number; children: React.ReactNode }> = ({ s, children }) => <Scale.Provider value={s}>{children}</Scale.Provider>;
export const useTimeScale = () => useContext(Scale);
export const useT = () => useCurrentFrame() * useContext(Scale);
