// The planet switcher (docs/mod-api.md 「多星球」): in the bottom-left dock beside 回到全景, only while a
// plugin has declared a planet. One chip per planet, home (本机) first: its name, how many islands and
// how many people at work, and a corner count when someone there waits for you (orange) or is in
// trouble (red). Picking one fades the planet over to it (planetSwitch.js).
import React from "react";
import { hud } from "./hudStore.js";
import { MOD_ICON_GLYPH } from "./modWorld.js";
import { choosePlanet, shownPlanet } from "./planetSwitch.js";
import { closeMakeover } from "./Makeover.jsx";
import { setInteractMode } from "./buildActions.js";
import { Icon } from "./ui.jsx";

/** What a chip says to a screen reader and in its tooltip. */
export function planetLine(p) {
  const need = [p.waiting ? `${p.waiting} 人等你回复` : null, p.error ? `${p.error} 人出事` : null].filter(Boolean);
  return `${p.name}：${p.islands} 座岛，${p.working} 人在忙${need.length ? `，${need.join("，")}` : ""}`;
}

export function PlanetSwitch({ rt, world, compact }) {
  const planets = world?.planets ?? [];
  if (planets.length < 2) return null;
  const shown = shownPlanet(world);
  const leaveModes = () => {
    if (hud(rt).makeover) closeMakeover(rt, { refocus: false });
    if ((hud(rt).interactMode ?? "normal") !== "normal") setInteractMode(rt, "normal");
  };
  return (
    <div className="dpl-hud dpl-panel dpl-planets" role="radiogroup" aria-label="星球">
      {planets.map((p) => {
        const on = p.id === shown;
        const glyph = p.id === "home" ? <Icon name="home" size={14} /> : MOD_ICON_GLYPH[p.icon] ? <i className="dpl-planet-g">{MOD_ICON_GLYPH[p.icon]}</i> : <Icon name="globe" size={14} />;
        return (
          <button key={p.id} type="button" role="radio" aria-checked={on} className={`dpl-planet${on ? " on" : ""}`}
            title={`${planetLine(p)}${p.from ? `\n由插件 ${p.from} 声明` : ""}${on ? "" : "\n点一下去这颗星球"}`}
            aria-label={planetLine(p)} onClick={() => { if (!on) choosePlanet(rt, p.id, { leaveModes }); }}>
            <span className="dpl-planet-ic" aria-hidden="true">{glyph}</span>
            <span className="dpl-planet-n">{p.name}</span>
            {compact ? null : (
              <span className="dpl-planet-m" aria-hidden="true">{p.islands}<small>岛</small>{p.working ? <> · {p.working}<small>忙</small></> : null}</span>
            )}
            {p.waiting || p.error ? (
              <span className="dpl-planet-ks" aria-hidden="true">
                {p.waiting ? <b className="dpl-planet-k wait">{p.waiting}</b> : null}
                {p.error ? <b className="dpl-planet-k bad">{p.error}</b> : null}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
