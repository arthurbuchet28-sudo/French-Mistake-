import React, { useEffect, useState } from "react";
import { continueRender, delayRender } from "remotion";
import { fontsReady } from "./theme-fonts";

// N'affiche la scène qu'une fois les polices chargées, pour que fitText mesure les bonnes largeurs.
export const FontGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ok, setOk] = useState(false);
  const [handle] = useState(() => delayRender("Polices"));
  useEffect(() => {
    fontsReady.then(() => {
      setOk(true);
      continueRender(handle);
    });
  }, [handle]);
  return ok ? <>{children}</> : null;
};
