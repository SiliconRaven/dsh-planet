// A small HUD popover next to its button. The button and the popover share a wrapper with
// data-pop={id}; a press anywhere else closes it (Esc too, see PlanetPage's keys).
import React, { useEffect } from "react";
import { hud, setHud } from "./hudStore.js";

export function Popover({ rt, id, className = "", label, children }) {
  useEffect(() => {
    const onDown = (e) => {
      if (hud(rt).pop !== id) return;
      if (e.target?.closest?.(`[data-pop="${id}"]`)) return;
      setHud(rt, { pop: null });
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`dpl-pop dpl-hud dpl-panel ${className}`.trim()} role="dialog" aria-label={label}>
      {children}
    </div>
  );
}
