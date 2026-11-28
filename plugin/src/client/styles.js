// Planet page CSS: the game HUD (docs/M3a-game.md §5, §8). The HUD floats on the planet, which is
// always dark space, so its panels use their own palette (deep indigo glass, thin gold lines, the
// whale maid's colours) in both DSH themes; the conversation windows are DSH's own UI and follow DSH's
// --dsw-alias-* theme variables. State colours: docs/M3a-game.md §5 (hud.js LOOK_HEX).
export const CSS = `
.dpl-root,.dpl-mk,.dpl-modal-back{
  --hud-fg:#eef1ff;
  --hud-fg2:#bcc3e4;
  --hud-fg3:#8f97bf;
  --hud-gold:#d8b46a;
  --hud-gold-hi:#f3d892;
  --hud-line:rgba(216,180,106,.42);
  --hud-line-soft:rgba(216,180,106,.2);
  --hud-hover:rgba(255,255,255,.07);
  --hud-active:rgba(216,180,106,.15);
  --hud-well:rgba(6,9,30,.5);
  --hud-shadow:0 10px 28px rgba(3,5,20,.5),0 2px 6px rgba(3,5,20,.3);
  --hud-ok:#3CCB7F;
  --hud-bad:#FF5A5F;
  --hud-wait:#FF9F1C;
  --dpl-mono:ui-monospace,"Cascadia Code","JetBrains Mono",Consolas,monospace;
}
.dpl-root{
  --top:58px;
  --roster-w:300px;
  --alerts-w:236px;
  position:relative;flex:1 1 auto;min-height:0;min-width:0;width:100%;height:100%;overflow:hidden;
  background:radial-gradient(120% 90% at 50% 45%,#1A1F4A 0%,#0B1030 70%);
  color:var(--hud-fg);font-size:13px;line-height:1.45;-webkit-font-smoothing:antialiased;
  /* a game-like page: dragging (on the planet or across the overlays) never selects text … */
  -webkit-user-select:none;user-select:none;
}
/* … except the text worth copying: what a 请示 is about, notes, bubbles, typed text, the debug rows */
.dpl-root .dpl-ask,.dpl-root .dpl-note,.dpl-root .dpl-bubble,.dpl-root input,.dpl-root .dpl-debug dl{-webkit-user-select:text;user-select:text}
.dpl-root .dpl-ask,.dpl-root .dpl-bubble{cursor:text}
.dpl-root *,.dpl-root *::before,.dpl-root *::after,.dpl-mk,.dpl-mk *,.dpl-mk *::before,.dpl-mk *::after,.dpl-modal-back,.dpl-modal-back *,.dpl-modal-back *::before,.dpl-modal-back *::after{box-sizing:border-box}
.dpl-compact{--alerts-w:212px}
.dpl-tiny{--alerts-w:50px;--top:54px}
/* the engine's labels stack (z-index 1–4) inside the stage, under the HUD (docs/M1-contracts.md: cards on top) */
.dpl-stage{position:absolute;inset:0;isolation:isolate}
.dpl-ui{position:absolute;inset:0;pointer-events:none;z-index:2}
/* the top bar and the bottom row: above the conversation windows (.dpl-wins, z 3) */
.dpl-ui-top{z-index:4}
.dpl-root button:focus-visible,.dpl-root [role="option"]:focus-visible,.dpl-mk button:focus-visible,.dpl-modal-back button:focus-visible{outline:2px solid var(--hud-gold-hi);outline-offset:2px}
.dpl-boot{position:absolute;inset:0;z-index:1;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;color:#c9d2f0;pointer-events:none}
.dpl-boot .dpl-btn{pointer-events:auto}
.dpl-root kbd,.dpl-kbd{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:5px;
  font:600 10.5px/1 var(--dpl-mono);color:var(--hud-gold-hi);background:rgba(216,180,106,.1);box-shadow:inset 0 0 0 1px rgba(216,180,106,.4);white-space:nowrap}

/* ---- panels: deep indigo glass, a thin gold frame and a brighter gold glint on top ---- */
.dpl-panel,.dpl-card{position:relative;pointer-events:auto;color:var(--hud-fg);
  background:linear-gradient(180deg,rgba(32,38,90,.9),rgba(16,20,52,.92));
  border:1px solid var(--hud-line);border-radius:14px;box-shadow:var(--hud-shadow),inset 0 1px 0 rgba(255,255,255,.05);
  -webkit-backdrop-filter:blur(12px) saturate(1.2);backdrop-filter:blur(12px) saturate(1.2)}
.dpl-panel::after{content:"";position:absolute;left:18%;right:18%;top:-1px;height:1px;pointer-events:none;
  background:linear-gradient(90deg,transparent,var(--hud-gold-hi),transparent);opacity:.8}
.dpl-muted{color:var(--hud-fg3);font-weight:400}
.dpl-note{margin:6px 0 0;font-size:12px;line-height:1.45;color:var(--hud-fg2)}
.dpl-note.bad{color:#ff9396}
.dpl-note.good{color:#8fe3b5}
.dpl-mono{font-family:var(--dpl-mono);font-size:11.5px}
.dpl-chev{flex:none;color:var(--hud-fg3);transition:transform .15s}
.dpl-chev.side{transform:rotate(-90deg)}
.dpl-chev.up{transform:rotate(180deg)}
.dpl-grp-h[aria-expanded="false"] > .dpl-chev,.dpl-home-t[aria-expanded="false"] > .dpl-chev{transform:rotate(-90deg)}
.dpl-clock[aria-expanded="true"] > .dpl-chev{transform:rotate(180deg)}
.dpl-look-b[aria-expanded="true"] > .dpl-chev.up{transform:none}
/* ScrollArea: the edge fades out (mask) only while more content is hidden that way */
.dpl-fade{position:relative;display:flex;flex-direction:column;min-height:0}
.dpl-fade > :first-child{min-height:0;scrollbar-width:thin;scrollbar-color:rgba(216,180,106,.35) transparent}
.dpl-fade.down > :first-child{-webkit-mask-image:linear-gradient(#000 calc(100% - 28px),transparent);mask-image:linear-gradient(#000 calc(100% - 28px),transparent)}
.dpl-fade.up > :first-child{-webkit-mask-image:linear-gradient(transparent,#000 28px);mask-image:linear-gradient(transparent,#000 28px)}
.dpl-fade.up.down > :first-child{-webkit-mask-image:linear-gradient(transparent,#000 28px,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(transparent,#000 28px,#000 calc(100% - 28px),transparent)}
.dpl-more{position:relative;z-index:2;align-self:center;margin:2px 0 4px;padding:3px 10px;border:0;border-radius:10px;background:rgba(216,180,106,.14);color:var(--hud-gold-hi);font:inherit;font-size:11px;cursor:pointer}

/* ---- buttons ---- */
.dpl-btn{font:inherit;font-size:12.5px;font-weight:650;line-height:1;min-height:30px;padding:0 12px;border-radius:9px;
  border:1px solid rgba(216,180,106,.45);background:rgba(255,255,255,.04);color:var(--hud-fg);cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;transition:background-color .12s,filter .12s,opacity .12s}
.dpl-btn:hover:not(:disabled){background:rgba(216,180,106,.14)}
.dpl-btn.primary{background:linear-gradient(180deg,#f7dd9b,#d4a54c);border-color:#f7dd9b;color:#1d1838;box-shadow:0 2px 8px rgba(216,180,106,.25)}
.dpl-btn.primary:hover:not(:disabled){background:linear-gradient(180deg,#fbe5ad,#dcb05a);filter:brightness(1.04)}
.dpl-btn.ok{background:linear-gradient(180deg,#5ad996,#2fae6c);border-color:#69e0a2;color:#06240f}
.dpl-btn.ok:hover:not(:disabled){background:linear-gradient(180deg,#6be2a4,#38bb78)}
.dpl-btn.no{color:#ff9a9d;border-color:rgba(255,90,95,.6);background:rgba(255,90,95,.08)}
.dpl-btn.no:hover:not(:disabled){background:rgba(255,90,95,.18)}
.dpl-btn.danger{background:linear-gradient(180deg,#ff767a,#d93f45);border-color:#ff8f93;color:#fff;box-shadow:0 2px 8px rgba(255,90,95,.28)}
.dpl-btn.danger:hover:not(:disabled){background:linear-gradient(180deg,#ff878b,#e44c52);filter:brightness(1.04)}
.dpl-btn.small{min-height:26px;padding:0 9px;font-size:12px;border-radius:8px}
.dpl-btn.big{min-height:38px;padding:0 20px;font-size:13.5px;border-radius:11px}
.dpl-btn:disabled{opacity:.5;cursor:default}
.dpl-icon-btn{flex:none;width:28px;height:28px;border-radius:8px;border:0;padding:0;background:transparent;color:var(--hud-fg2);
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.dpl-icon-btn:hover{background:var(--hud-hover);color:var(--hud-fg)}
.dpl-icon-btn.small{width:22px;height:22px;border-radius:6px}
.dpl-link{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;border-radius:3px;
  text-decoration:underline;text-decoration-color:rgba(216,180,106,.5);text-underline-offset:3px}
.dpl-link:hover{text-decoration-color:var(--hud-gold-hi);color:var(--hud-gold-hi)}

/* ---- state tags, portraits, little counters ---- */
.dpl-tag{flex:none;display:inline-flex;align-items:center;gap:3px;height:20px;padding:0 7px 0 5px;border-radius:999px;
  font-size:11.5px;font-weight:650;line-height:1;white-space:nowrap;color:var(--c);
  background:color-mix(in srgb,var(--c) 15%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c) 45%,transparent)}
.dpl-pt{position:relative;flex:none;width:var(--pt);height:var(--pt);border-radius:50%;padding:2px;
  background:var(--c);box-shadow:0 0 0 1px rgba(243,216,146,.75),0 2px 6px rgba(0,0,0,.35)}
.dpl-pt-in{position:relative;display:block;width:100%;height:100%;border-radius:50%;overflow:hidden;
  background:radial-gradient(circle at 50% 30%,#4a55a8,#1b2052 75%);box-shadow:inset 0 0 0 1px rgba(10,12,40,.6)}
.dpl-pt-img{position:absolute;inset:0;background-repeat:no-repeat;background-size:205%;background-position:46% 30%}
.dpl-pt.dim .dpl-pt-in{filter:saturate(.45) brightness(.78)}
.dpl-pt.none .dpl-pt-in{background:radial-gradient(circle at 50% 30%,hsl(var(--h) 45% 46%),hsl(var(--h) 45% 26%));display:flex;align-items:center;justify-content:center}
.dpl-pt-ch{font-weight:750;font-size:calc(var(--pt) * .42);color:#fff;line-height:1}
.dpl-pt-b{position:absolute;right:-3px;bottom:-3px;display:flex;align-items:center;justify-content:center;width:calc(var(--pt) * .44);height:calc(var(--pt) * .44);
  min-width:15px;min-height:15px;border-radius:50%;background:var(--c);color:#14183a;box-shadow:0 0 0 1.5px #151a40}
.dpl-need{flex:none;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--hud-wait);color:#1a1230;
  font-size:11px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums}

/* ---- top bar: counts · 找人 · clock ---- */
.dpl-topbar{position:absolute;left:12px;right:12px;top:10px;height:38px;display:flex;align-items:center;gap:8px;pointer-events:none}
.dpl-res{display:flex;align-items:center;height:38px;padding:0 4px;border-radius:12px;min-width:0}
.dpl-res-i{position:relative;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:8px;border:0;background:transparent;
  color:var(--hud-fg);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.dpl-res-i + .dpl-res-i::before{content:"";position:absolute;left:-1px;top:8px;bottom:8px;width:1px;background:var(--hud-line-soft)}
.dpl-res-i:hover:not(:disabled){background:var(--hud-hover)}
.dpl-res-ic{flex:none;color:var(--c)}
.dpl-res-n{min-width:10px;font-size:15px;font-weight:800;color:var(--c);font-variant-numeric:tabular-nums;text-align:left}
.dpl-res-i.zero{cursor:default}
.dpl-res-i.zero .dpl-res-ic,.dpl-res-i.zero .dpl-res-n{color:var(--hud-fg3)}
.dpl-res-i.zero .dpl-res-l{color:var(--hud-fg3)}
.dpl-topbar-r{margin-left:auto;display:flex;align-items:center;gap:8px}
.dpl-find-btn,.dpl-clock{display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 10px 0 12px;border-radius:12px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.dpl-find-btn:hover,.dpl-clock:hover{border-color:var(--hud-gold)}
.dpl-find-btn svg{color:var(--hud-gold-hi)}
.dpl-clock-ic{color:var(--hud-gold-hi)}
.dpl-clock-t{font-size:14px;font-weight:750;font-variant-numeric:tabular-nums;letter-spacing:.02em}
.dpl-clock-p{color:var(--hud-fg2)}
.dpl-clock-fix{font-size:11px;color:var(--hud-gold-hi);padding:1px 6px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--hud-line)}
.dpl-wallet-button{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 10px;border-radius:12px;font:inherit;color:var(--hud-fg);cursor:pointer;white-space:nowrap}
.dpl-wallet-button:hover,.dpl-wallet-button:focus-visible{border-color:var(--hud-gold-hi)}
.dpl-wallet-button svg{flex:none;color:var(--hud-gold-hi)}
.dpl-wallet-button b{font-size:13px;font-variant-numeric:tabular-nums}
.dpl-wallet-pop{right:0;top:100%;min-width:218px}
.dpl-wallet-rows{display:grid;gap:4px;margin:0 2px;font-size:12px;color:var(--hud-fg2)}
.dpl-wallet-rows>div{display:flex;justify-content:space-between;gap:12px;min-width:0}
.dpl-wallet-rows dd{margin:0;color:var(--hud-fg);font-variant-numeric:tabular-nums;text-align:right;overflow-wrap:anywhere}
.dpl-tiny .dpl-res-i{padding:0 7px;gap:4px}
.dpl-tiny .dpl-find-btn,.dpl-tiny .dpl-clock{padding:0 9px;gap:5px}
.dpl-tiny:has(.dpl-wallet){--top:89px}
.dpl-tiny .dpl-wallet{position:absolute;right:0;top:calc(100% + 4px)}
.dpl-tiny .dpl-wallet-button{height:31px}

/* ---- popovers (昼夜 at the clock, 小人 at the dock) ---- */
.dpl-popw{position:relative;display:inline-flex}
.dpl-pop{position:absolute;z-index:6;min-width:220px;padding:10px;border-radius:12px}
.dpl-pop-day{top:calc(100% + 8px);right:0}
.dpl-pop-look{bottom:calc(100% + 8px);left:0;width:270px}
.dpl-pop-h{margin:0 2px 8px;font-size:12px;font-weight:700;letter-spacing:.12em;color:var(--hud-gold-hi)}
.dpl-radios{display:flex;flex-direction:column;gap:2px}
.dpl-radios button{display:grid;grid-template-columns:18px auto 1fr;align-items:center;gap:8px;height:34px;padding:0 10px;border-radius:8px;border:0;
  background:transparent;color:var(--hud-fg);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.dpl-radios button svg{color:var(--hud-fg3)}
.dpl-radios button small{color:var(--hud-fg3);font-size:11.5px;text-align:right}
.dpl-radios button:hover{background:var(--hud-hover)}
.dpl-radios button[aria-checked="true"]{background:var(--hud-active);box-shadow:inset 0 0 0 1px var(--hud-line)}
.dpl-radios button[aria-checked="true"] svg{color:var(--hud-gold-hi)}
.dpl-pick{display:flex;align-items:center;gap:8px;min-height:40px;padding:2px 4px;border-radius:9px}
.dpl-pick + .dpl-pick{margin-top:4px}
.dpl-pick-l{flex:none;width:30px;font-size:12px;color:var(--hud-fg3)}
.dpl-select{position:relative;flex:1;min-width:0;display:flex;align-items:center}
.dpl-select select{appearance:none;-webkit-appearance:none;width:100%;height:32px;padding:0 26px 0 10px;border-radius:8px;font:inherit;font-size:12.5px;font-weight:600;
  color:var(--hud-fg);background:var(--hud-well);border:1px solid var(--hud-line-soft);outline:none;cursor:pointer;text-overflow:ellipsis}
.dpl-select select:focus-visible{border-color:var(--hud-gold-hi)}
.dpl-select select option{background:#1b2050;color:#eef1ff}
.dpl-pick-v{position:absolute;right:9px;pointer-events:none;color:var(--hud-fg3)}
.dpl-pop-note{margin:8px 4px 0;font-size:11.5px;color:var(--hud-fg3)}

/* ---- DSH's own actions: 新建 (top bar), 更多 (cards), titles edited in place, asking first ---- */
.dpl-new-btn{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 10px 0 11px;border-radius:12px;font:inherit;font-size:12.5px;font-weight:650;cursor:pointer;white-space:nowrap}
.dpl-new-btn:hover{border-color:var(--hud-gold)}
.dpl-new-btn > svg:first-child{color:var(--hud-gold-hi)}
.dpl-new-btn[aria-expanded="true"],.dpl-more-b[aria-expanded="true"]{border-color:var(--hud-gold-hi)}
.dpl-new-btn[aria-expanded="true"] > .dpl-chev{transform:rotate(180deg)}
.dpl-tiny .dpl-new-btn{padding:0 9px;gap:5px}
.dpl-pop-new{top:calc(100% + 8px);right:0;width:300px}
.dpl-pop-more{bottom:calc(100% + 8px);left:0;min-width:220px}
.dpl-pop-hr{display:flex;align-items:center;gap:4px;margin:-3px 0 8px -4px}
.dpl-pop-hr .dpl-pop-h{margin:0}
.dpl-pop-p{margin:0 2px 10px;font-size:12.5px;line-height:1.55;color:var(--hud-fg2)}
.dpl-pop-p.good{display:flex;align-items:center;gap:6px;margin-bottom:6px;color:#8fe3b5;font-weight:650}
.dpl-pop-alt{margin-left:6px;font-size:12px;color:var(--hud-fg2)}
.dpl-menu{display:flex;flex-direction:column;gap:2px}
.dpl-menu button{display:grid;grid-template-columns:18px auto 1fr;align-items:center;gap:8px;height:34px;padding:0 10px;border-radius:8px;border:0;
  background:transparent;color:var(--hud-fg);font:inherit;font-size:13px;text-align:left;cursor:pointer;white-space:nowrap}
.dpl-menu button svg{color:var(--hud-gold)}
.dpl-menu button small{color:var(--hud-fg3);font-size:11.5px;text-align:right}
.dpl-menu button:hover:not(:disabled){background:var(--hud-hover)}
.dpl-menu button:disabled{opacity:.5;cursor:default}
.dpl-menu button.bad,.dpl-menu button.bad svg{color:#ff9396}
.dpl-menu button.bad:hover{background:rgba(255,90,95,.12)}
.dpl-isle-pickw{margin:0 -4px}
.dpl-isle-pick{max-height:min(300px,48vh);overflow:auto;display:flex;flex-direction:column;gap:2px;padding:0 4px}
.dpl-isle-opt{flex:none;display:flex;align-items:center;gap:9px;min-height:42px;padding:4px 10px;border-radius:9px;border:0;background:transparent;
  color:var(--hud-fg);font:inherit;text-align:left;cursor:pointer}
.dpl-isle-opt > svg{flex:none;color:var(--hud-gold)}
.dpl-isle-opt:hover{background:var(--hud-hover)}
.dpl-isle-opt-m{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.dpl-isle-opt-t{font-size:13px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-isle-opt-p{font-family:var(--dpl-mono);font-size:10.5px;color:var(--hud-fg3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-isle-opt-sel{flex:none;font-style:normal;font-size:11px;color:var(--hud-gold-hi);padding:1px 6px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--hud-line)}
.dpl-isle-opt small{flex:none;font-size:11.5px;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-edit-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.dpl-edit-row input{flex:1 1 150px;min-width:0;height:28px;padding:0 9px;border-radius:8px;border:1px solid var(--hud-gold);background:var(--hud-well);color:var(--hud-fg);
  font:inherit;font-size:13px;font-weight:600;outline:none}
.dpl-edit-row input[aria-invalid="true"]{border-color:var(--hud-bad)}
.dpl-edit-row .dpl-name-err{flex-basis:100%}
.dpl-path-f{margin-top:10px}
.dpl-path-f input{font-family:var(--dpl-mono);font-size:12px;font-weight:500}
.dpl-path-f input::placeholder{color:var(--hud-fg3)}
.dpl-unit-dl dd.editing{overflow:visible;white-space:normal}
.dpl-confirm{padding:10px 12px;border-radius:11px;background:rgba(255,90,95,.07);border:1px solid rgba(255,90,95,.42)}
.dpl-confirm-t{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:750;color:var(--hud-fg)}
.dpl-confirm-t svg{flex:none;color:#ff9396}
.dpl-confirm-d{margin:4px 0 10px;font-size:12.5px;line-height:1.55;color:var(--hud-fg2)}
.dpl-confirm-d b{color:var(--hud-fg);font-weight:700}
.dpl-confirm-l{margin:4px 0 0;padding-left:18px}
.dpl-pin-tag{flex:none;display:inline-flex;align-items:center;gap:3px;height:20px;padding:0 7px 0 5px;border-radius:999px;font-size:11.5px;font-weight:650;line-height:1;
  color:var(--hud-gold-hi);box-shadow:inset 0 0 0 1px var(--hud-line)}
.dpl-thumb{position:relative;flex:none;width:24px;height:24px;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;
  background:radial-gradient(circle at 50% 30%,#4a55a8,#1b2052 75%);box-shadow:0 0 0 1px rgba(243,216,146,.7)}
.dpl-thumb img{position:absolute;width:205%;height:205%;max-width:none;left:-48.3%;top:-31.5%;display:block}
.dpl-thumb.big{width:36px;height:36px}
.dpl-thumb.none{color:#cfd7ff}
.dpl-thumb.none img{display:none}
.dpl-spin{position:absolute;inset:3px;border-radius:50%;border:2px solid rgba(255,255,255,.25);border-top-color:#fff;animation:dpl-spin .8s linear infinite;background:rgba(11,16,48,.45)}
.dpl-spin.small{position:static;flex:none;width:12px;height:12px;inset:auto;margin-left:2px}
@keyframes dpl-spin{to{transform:rotate(360deg)}}
.dpl-look-err{position:absolute;left:0;bottom:calc(100% + 8px);width:max-content;max-width:min(360px,calc(100vw - 48px));padding:8px 11px;border-radius:10px;z-index:7;
  background:#1b1f4a;border:1px solid var(--hud-bad);color:var(--hud-fg);font-size:12px;line-height:1.45;box-shadow:var(--hud-shadow);pointer-events:auto}

/* ---- 小人管理 (left) ---- */
.dpl-roster{position:absolute;left:12px;top:var(--top);max-height:calc(100% - var(--top) - 62px);width:var(--roster-w);display:flex;flex-direction:column;overflow:hidden}
.dpl-roster.drawer{max-height:calc(100% - var(--top) - 12px);width:min(340px,calc(100% - 24px));z-index:6}
.dpl-roster-btn{position:absolute;left:12px;top:var(--top);display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 10px 0 12px;border-radius:12px;
  font:inherit;font-size:12.5px;font-weight:650;cursor:pointer;white-space:nowrap}
.dpl-roster-btn > svg:first-child{color:var(--hud-gold-hi)}
.dpl-roster-btn:hover{border-color:var(--hud-gold)}
.dpl-roster-btn-n{font-variant-numeric:tabular-nums;color:var(--hud-fg2);font-weight:650}
.dpl-ph{flex:none;display:flex;align-items:center;gap:8px;height:44px;padding:0 6px 0 14px;border-bottom:1px solid var(--hud-line-soft)}
.dpl-ph-ic{color:var(--hud-gold-hi)}
.dpl-ph h2{margin:0;font-size:13.5px;font-weight:750;letter-spacing:.1em;color:var(--hud-gold-hi)}
.dpl-ph-n{flex:1;font-size:12px;color:var(--hud-fg3)}
.dpl-search{flex:none;margin:9px 10px 7px;display:flex;align-items:center;gap:7px;height:32px;padding:0 5px 0 10px;border-radius:9px;
  background:var(--hud-well);border:1px solid var(--hud-line-soft);color:var(--hud-fg3)}
.dpl-search:focus-within{border-color:var(--hud-gold);color:var(--hud-gold-hi)}
.dpl-search input{flex:1;min-width:0;height:100%;background:transparent;border:0;outline:none;color:var(--hud-fg);font:inherit;font-size:12.5px}
.dpl-search input::placeholder{color:var(--hud-fg3)}
.dpl-search input::-webkit-search-cancel-button{display:none}
.dpl-filters{flex:none;display:flex;gap:3px;padding:0 10px 9px}
.dpl-filters button{flex:1 1 auto;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:26px;padding:0 6px;border-radius:7px;
  border:1px solid transparent;background:transparent;color:var(--hud-fg2);font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.dpl-filters button:hover{background:var(--hud-hover)}
.dpl-filters button[aria-checked="true"]{background:var(--hud-active);border-color:var(--hud-line);color:var(--hud-gold-hi)}
.dpl-filters-n{font-size:11px;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-isle{flex:none;padding:0 10px 8px;border-bottom:1px solid var(--hud-line)}
.dpl-isle-bar{display:flex;align-items:center;gap:4px}
.dpl-isle-l{font-size:11px;font-weight:700;color:var(--hud-fg3);margin-right:2px}
.dpl-isle-sort{display:flex;gap:2px;flex:1 1 auto;min-width:0}
.dpl-isle-sort button,.dpl-isle-cs button{height:24px;padding:0 5px;border-radius:7px;border:1px solid transparent;background:none;color:var(--hud-fg2);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.dpl-isle-sort button:hover,.dpl-isle-cs button:hover{background:var(--hud-hover)}
.dpl-isle-sort button[aria-checked="true"],.dpl-isle-cs button[aria-checked="true"]{background:var(--hud-active);border-color:var(--hud-line);color:var(--hud-gold-hi)}
.dpl-isle-fb{flex:none;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:7px;border:1px solid var(--hud-line);background:none;color:var(--hud-fg2);font:inherit;font-size:11.5px;cursor:pointer}
.dpl-isle-fb:hover{background:var(--hud-hover)}
.dpl-isle-fb.on{color:var(--hud-gold-hi);border-color:var(--hud-gold-hi)}
.dpl-isle-n{min-width:15px;height:15px;padding:0 4px;border-radius:8px;background:var(--hud-gold-hi);color:#1b1d33;font-size:10px;line-height:15px;text-align:center}
.dpl-isle-p{display:flex;flex-direction:column;gap:5px;margin-top:7px}
.dpl-isle-row{display:flex;align-items:flex-start;gap:6px}
.dpl-isle-k{flex:none;width:30px;padding-top:5px;font-size:11px;color:var(--hud-fg3)}
.dpl-isle-cs{display:flex;flex-wrap:wrap;gap:3px}
.dpl-isle-clear{align-self:flex-start;margin:2px 0 0 36px;font-size:11.5px}
.dpl-grp-m{flex:none;font-size:11px;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-filters button[aria-checked="true"] .dpl-filters-n{color:var(--hud-gold)}
.dpl-roster-lw{flex:0 1 auto;min-height:0;border-top:1px solid var(--hud-line-soft)}
.dpl-roster-list{flex:0 1 auto;overflow:auto;padding:4px 0 10px;overscroll-behavior:contain}
.dpl-roster-none{margin:18px 14px;color:var(--hud-fg3);font-size:12.5px;text-align:center}
.dpl-grp + .dpl-grp{border-top:1px solid rgba(216,180,106,.1)}
.dpl-grp-h{display:flex;align-items:center;gap:6px;width:100%;height:34px;padding:0 12px 0 10px;border:0;background:transparent;color:var(--hud-fg);
  font:inherit;font-size:12.5px;font-weight:700;text-align:left;cursor:pointer}
.dpl-grp-h:hover{background:var(--hud-hover)}
.dpl-grp-ic{flex:none;color:var(--hud-gold)}
.dpl-grp-t{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-grp-lv{flex:none;font-size:11.5px;font-weight:600;color:var(--hud-gold);white-space:nowrap}
.dpl-grp-k{flex:none;font-size:11px;font-weight:500;color:var(--hud-fg3)}
.dpl-grp-pl{flex:none;max-width:8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 6px;border-radius:6px;font-size:10.5px;font-weight:600;
  color:#a9d4ff;background:rgba(120,170,255,.12);box-shadow:inset 0 0 0 1px rgba(140,185,255,.28)}
.dpl-grp-n{margin-left:auto;flex:none;font-size:11.5px;font-weight:500;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-grp-n b{color:var(--hud-fg2);font-weight:700}
.dpl-rows{list-style:none;margin:0;padding:0}
.dpl-rli.context > .dpl-rrow-w{opacity:.6}
.dpl-subs{margin-left:26px;border-left:1px dashed rgba(216,180,106,.3)}
.dpl-rrow-w{position:relative;display:flex;align-items:center;border-radius:0}
.dpl-rrow-w:hover{background:var(--hud-hover)}
.dpl-rrow-w.on{background:var(--hud-active);box-shadow:inset 3px 0 0 var(--hud-gold-hi)}
.dpl-rrow{flex:1;min-width:0;display:flex;align-items:center;gap:9px;min-height:48px;padding:5px 2px 5px 14px;border:0;background:transparent;color:inherit;
  font:inherit;text-align:left;cursor:pointer}
.dpl-subs .dpl-rrow{min-height:40px;padding-left:10px}
.dpl-rrow-m{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.dpl-rrow-1{display:flex;align-items:baseline;gap:6px;min-width:0}
.dpl-rrow-n{flex:none;max-width:62%;font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-rrow-t{flex:1;min-width:0;font-size:12px;color:var(--hud-fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-rrow-2{font-size:11.5px;color:var(--hud-fg3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-rrow-talk{flex:none;width:28px;height:28px;margin:0 6px 0 2px;border-radius:8px;border:0;background:transparent;color:var(--hud-fg3);cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;opacity:.7}
.dpl-rrow-w:hover .dpl-rrow-talk,.dpl-rrow-w.on .dpl-rrow-talk,.dpl-rrow-talk:focus-visible{opacity:1;color:var(--hud-gold-hi)}
.dpl-rrow-talk:hover{background:rgba(216,180,106,.16)}
.dpl-home-t{display:flex;align-items:center;gap:6px;width:100%;height:32px;padding:0 12px 0 22px;border:0;background:transparent;color:var(--hud-fg3);
  font:inherit;font-size:12px;font-weight:600;cursor:pointer;text-align:left}
.dpl-home-t:hover{color:var(--hud-fg2);background:var(--hud-hover)}

/* ---- 通报栏 (right edge) ---- */
.dpl-alerts{position:absolute;right:12px;top:var(--top);width:var(--alerts-w);max-height:calc(100% - var(--top) - 12px);display:flex;flex-direction:column;align-items:stretch;gap:6px;pointer-events:none}
.dpl-alerts-h{flex:none;align-self:flex-end;display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:700;color:var(--hud-gold-hi);letter-spacing:.06em}
.dpl-alerts-h b{font-variant-numeric:tabular-nums;color:var(--hud-fg)}
.dpl-alerts-hint{display:inline-flex;align-items:center;gap:4px;margin-left:4px;font-size:11px;font-weight:500;letter-spacing:0;color:var(--hud-fg3)}
.dpl-alerts-lw{flex:0 1 auto;min-height:0;pointer-events:auto}
.dpl-alerts-list{list-style:none;margin:0;padding:0 0 2px;display:flex;flex-direction:column;gap:6px;overflow:auto;overscroll-behavior:contain}
.dpl-alert{flex:none;border-radius:12px;border-color:color-mix(in srgb,var(--c) 30%,rgba(216,180,106,.25));
  box-shadow:var(--hud-shadow),inset 3px 0 0 var(--c)}
.dpl-alert::after{display:none}
.dpl-alert.active{border-color:var(--hud-gold-hi);box-shadow:var(--hud-shadow),inset 3px 0 0 var(--c),0 0 0 1px var(--hud-gold-hi)}
.dpl-alert-main{position:relative;display:flex;align-items:center;gap:9px;width:100%;padding:8px 8px 8px 12px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:12px}
.dpl-alert-main:hover{background:var(--hud-hover)}
.dpl-alert-pt{position:relative;flex:none;display:flex}
.dpl-root .dpl-alert-k{position:absolute;z-index:1;right:-5px;bottom:-4px;min-width:15px;height:15px;padding:0 3px;font-size:9.5px;color:#1d1838;background:var(--hud-gold-hi);box-shadow:0 0 0 1.5px #151a40}
.dpl-alert-m{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dpl-alert-1{display:flex;align-items:center;gap:5px;min-width:0}
.dpl-alert-n{min-width:0;font-size:13px;font-weight:750;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-alert-w{flex:none;display:inline-flex;align-items:center;gap:3px;font-size:12px;font-weight:700;color:var(--c)}
.dpl-alert-t{margin-left:auto;flex:none;font-size:11px;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-alert-2{font-size:12px;color:var(--hud-fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-alert-2 .dpl-tool{margin-right:4px}
.dpl-alert-f{padding:0 8px 8px 53px}
.dpl-alert-f .dpl-note{margin-top:5px;font-size:11.5px}
.dpl-alerts.tiny .dpl-alerts-h{align-self:stretch;justify-content:center;padding:0}
.dpl-alerts.tiny .dpl-alert-main{justify-content:center;padding:6px 0}
.dpl-root .dpl-alerts.tiny .dpl-alert-k{right:auto;bottom:auto;left:-6px;top:-4px}

/* ---- 请示: what is asked, 准了 / 不准 ---- */
.dpl-ask{margin-top:8px;padding:7px 10px;border-radius:9px;background:rgba(255,159,28,.08);border:1px solid rgba(255,159,28,.35);
  font-size:12.5px;line-height:1.55;color:var(--hud-fg);word-break:break-word;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.dpl-tool{font-family:var(--dpl-mono);font-size:11px;padding:1px 6px;margin-right:6px;border-radius:5px;background:rgba(255,159,28,.2);color:#ffd59a}
.dpl-answer{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.dpl-answer.small{gap:5px}

/* ---- 选中的小人 / 岛 / 房子 (bottom centre) ---- */
.dpl-unit-wrap{position:absolute;left:0;right:0;bottom:12px;display:flex;justify-content:center;pointer-events:none;z-index:3;
  padding:0 12px 0 calc(var(--roster-w) + 24px)}
.dpl-has-alerts .dpl-unit-wrap{padding-right:calc(var(--alerts-w) + 24px)}
.dpl-unit{width:100%;max-width:640px;display:flex;align-items:flex-start;gap:14px;padding:14px 40px 12px 16px;border-radius:16px}
.dpl-unit-x{position:absolute;right:7px;top:7px}
.dpl-unit-pt{margin-top:2px}
.dpl-unit-isl{flex:none;width:56px;height:56px;margin-top:2px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--hud-gold-hi);
  background:radial-gradient(circle at 50% 35%,#3c4796,#181d4c 75%);box-shadow:0 0 0 1px rgba(243,216,146,.75),inset 0 0 0 2px rgba(216,180,106,.25)}
.dpl-unit-m{flex:1;min-width:0;display:flex;flex-direction:column}
.dpl-unit-1{display:flex;align-items:center;gap:8px;min-width:0;min-height:28px;flex-wrap:wrap}
.dpl-unit-ago{font-size:11.5px;color:var(--hud-fg3);white-space:nowrap}
.dpl-unit-title{margin:0;min-width:0;max-width:100%;font-size:16px;font-weight:750;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-unit-kick{min-width:0;font-size:12px;color:var(--hud-fg3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-unit-path{color:var(--hud-fg3);font-family:var(--dpl-mono);font-size:11px}
.dpl-unit-dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 10px;margin:4px 0 0;font-size:12.5px}
.dpl-unit-dl dt{color:var(--hud-gold);font-size:12px}
.dpl-unit-dl dd{margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--hud-fg2)}
.dpl-unit-dl dd.dpl-unit-task{color:var(--hud-fg);font-weight:600}
.dpl-unit-ask{margin-top:8px}
.dpl-bubble-w{margin-top:8px}
.dpl-bubble-s{max-height:66px;overflow:auto}
.dpl-bubble{position:relative;margin:0;padding:6px 10px;border-radius:10px;font-size:12.5px;line-height:1.55;color:var(--hud-fg);word-break:break-word;
  background:color-mix(in srgb,var(--c) 10%,rgba(6,9,30,.4));border:1px solid color-mix(in srgb,var(--c) 40%,transparent)}
.dpl-unit-act{margin-top:10px}
.dpl-unit-act .dpl-note{margin-top:6px}
.dpl-unit-note{font-size:12px;color:var(--hud-fg3)}
/* the island card's growth (M3b): level badge with how the points are made, progress, specialties */
.dpl-unit-isl.art{overflow:hidden;background:#0d1236}
.dpl-unit-isl.art .dpl-art{display:block;width:100%;height:100%}
.dpl-lv-w{position:relative;flex:none;display:inline-flex}
.dpl-lv{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 9px 0 6px;border-radius:999px;font-size:12px;font-weight:800;line-height:1;white-space:nowrap;
  color:#1d1838;background:linear-gradient(180deg,#f7dd9b,#d4a54c);box-shadow:0 1px 5px rgba(216,180,106,.3);cursor:help;outline:none}
.dpl-lv:focus-visible{outline:2px solid var(--hud-gold-hi);outline-offset:2px}
.dpl-lv-w:hover .dpl-tip,.dpl-lv:focus-visible + .dpl-tip{opacity:1;transform:none}
.dpl-lv-tip{min-width:236px}
.dpl-pts{display:grid;grid-template-columns:12px 1fr auto;gap:2px 8px;margin:7px 0 4px;font-variant-numeric:tabular-nums;color:var(--hud-fg2)}
.dpl-pts-r{display:contents}
.dpl-pts-op{color:var(--hud-gold);text-align:center;font-weight:700}
.dpl-tip .dpl-pts b{font-size:12px;color:var(--hud-fg);font-weight:700}
.dpl-pts-v{text-align:right;color:var(--hud-fg);font-weight:700}
.dpl-pts-r.sum > *{padding-top:3px;border-top:1px solid var(--hud-line-soft);color:var(--hud-gold-hi);font-weight:750}
.dpl-grow{display:flex;flex-wrap:wrap;align-items:center;gap:5px 14px;margin-top:5px;font-size:12px;color:var(--hud-fg2)}
.dpl-grow-p{display:inline-flex;align-items:center;gap:8px;min-width:0;white-space:nowrap}
.dpl-bar{position:relative;flex:none;display:block;width:120px;height:7px;border-radius:999px;overflow:hidden;background:rgba(6,9,30,.65);box-shadow:inset 0 0 0 1px rgba(216,180,106,.35)}
.dpl-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:inherit;background:linear-gradient(90deg,#c8963f,#f7dd9b)}
.dpl-bar.top i{background:linear-gradient(90deg,#f7dd9b,#fff4cf,#f7dd9b)}
.dpl-grow-t b{color:var(--hud-gold-hi);font-weight:750;font-variant-numeric:tabular-nums}
.dpl-grow-s{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px}
.dpl-spec{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 7px 0 6px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap;
  color:var(--hud-fg);background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px var(--hud-line-soft)}
.dpl-spec svg{color:var(--hud-gold)}
.dpl-spec small{font-size:11px;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-lively{color:var(--hud-fg3)}
.dpl-lively.on{color:#f6c56d}
.dpl-unit-stats{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:4px;font-size:12.5px;color:var(--hud-fg2)}
.dpl-unit-stats span{display:inline-flex;align-items:center;gap:4px}
.dpl-unit-stats b{color:var(--hud-fg);font-weight:750}
.dpl-unit-facesw{margin-top:8px}
.dpl-unit-faces{max-height:132px;overflow:auto;display:flex;flex-direction:column;gap:6px;padding-right:4px}
.dpl-faces{display:flex;align-items:flex-start;gap:6px}
.dpl-faces > .dpl-tag{margin-top:5px;min-width:56px;justify-content:center}
.dpl-faces-n{flex:none;margin-top:7px;min-width:16px;font-size:11.5px;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-faces-l{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:4px 6px}
.dpl-face{display:inline-flex;align-items:center;gap:5px;max-width:110px;height:32px;padding:0 8px 0 1px;border-radius:999px;border:0;background:transparent;color:var(--hud-fg2);
  font:inherit;font-size:12px;cursor:pointer}
.dpl-face:hover{background:var(--hud-hover);color:var(--hud-fg)}
.dpl-face > span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-faces-more{align-self:center;font-size:12px;color:var(--hud-fg3)}
.dpl-unit-rowsw{margin-top:6px}
.dpl-unit-rows{list-style:none;margin:0;padding:0;max-height:150px;overflow:auto}
.dpl-hrow{display:flex;align-items:center;gap:8px;width:100%;height:36px;padding:0 6px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:12.5px;text-align:left;cursor:pointer}
.dpl-hrow:hover{background:var(--hud-hover)}
.dpl-hrow > b{flex:none;max-width:30%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-hrow-t{flex:1;min-width:0;color:var(--hud-fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-hrow-a{flex:none;font-size:11.5px;color:var(--hud-fg3)}
/* the name: click to rename, hover for where the name came from */
.dpl-name{position:relative;flex:0 0 auto;display:inline-flex;min-width:0;max-width:100%}
.dpl-name-b{display:inline-flex;align-items:center;gap:5px;padding:1px 6px 1px 2px;margin-left:-2px;border:0;border-radius:7px;background:transparent;
  color:var(--hud-fg);font:inherit;font-size:17px;font-weight:800;letter-spacing:.02em;cursor:text}
.dpl-name-b:disabled{cursor:default}
.dpl-name-b:hover:not(:disabled){background:var(--hud-hover)}
.dpl-name-t{white-space:nowrap}
.dpl-name-ic{flex:none;color:var(--hud-gold);opacity:.75}
.dpl-name-b:hover .dpl-name-ic{opacity:1}
.dpl-tip{position:absolute;left:0;bottom:calc(100% + 8px);z-index:5;width:max-content;max-width:280px;padding:8px 11px;border-radius:10px;pointer-events:none;
  background:#1b2050;border:1px solid var(--hud-line);box-shadow:var(--hud-shadow);font-size:12px;line-height:1.5;color:var(--hud-fg2);
  opacity:0;transform:translateY(4px);transition:opacity .12s,transform .12s}
.dpl-tip b{color:var(--hud-fg);font-size:13px}
.dpl-tip-f{margin-left:6px;padding:0 6px;border-radius:999px;font-size:11px;color:var(--hud-gold-hi);box-shadow:inset 0 0 0 1px var(--hud-line)}
.dpl-tip em{display:block;margin-top:3px;font-style:normal;font-size:11px;color:var(--hud-fg3)}
.dpl-name:hover .dpl-tip,.dpl-name-b:focus-visible + .dpl-tip{opacity:1;transform:none}
.dpl-name-edit{display:contents}
.dpl-name-edit input{width:150px;height:30px;padding:0 9px;border-radius:8px;border:1px solid var(--hud-gold);background:var(--hud-well);color:var(--hud-fg);
  font:inherit;font-size:15px;font-weight:700;outline:none}
.dpl-name-edit input[aria-invalid="true"]{border-color:var(--hud-bad)}
.dpl-name-err{order:10;flex-basis:100%;font-size:12px;color:#ff9396}

/* ---- 找人 (centre) ---- */
.dpl-finder-back{position:absolute;inset:0;z-index:8;pointer-events:auto;display:flex;justify-content:center;align-items:flex-start;
  padding:max(70px,12vh) 16px 16px;background:rgba(4,6,24,.5)}
.dpl-finder{width:min(560px,100%);max-height:100%;display:flex;flex-direction:column;overflow:hidden;border-radius:16px}
.dpl-finder-in{flex:none;display:flex;align-items:center;gap:10px;height:54px;padding:0 14px 0 16px;border-bottom:1px solid var(--hud-line-soft)}
.dpl-finder-ic{flex:none;color:var(--hud-gold-hi)}
.dpl-finder-in input{flex:1;min-width:0;height:100%;border:0;outline:none;background:transparent;color:var(--hud-fg);font:inherit;font-size:16px}
.dpl-finder-in input::placeholder{color:var(--hud-fg3)}
.dpl-finder-list{list-style:none;margin:0;padding:6px;overflow:auto;min-height:0;max-height:440px;overscroll-behavior:contain}
.dpl-fi{display:flex;align-items:center;gap:10px;min-height:48px;padding:4px 10px;border-radius:10px;cursor:pointer}
.dpl-fi.sub{padding-left:22px}
.dpl-fi[aria-selected="true"]{background:var(--hud-active);box-shadow:inset 0 0 0 1px var(--hud-line)}
.dpl-fi-m{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.dpl-fi-1{display:flex;align-items:baseline;gap:8px;min-width:0}
.dpl-fi-1 b{flex:none;max-width:55%;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-fi-t{flex:1;min-width:0;font-size:12.5px;color:var(--hud-fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-fi-2{display:flex;align-items:center;gap:4px;min-width:0;font-size:11.5px;color:var(--hud-fg3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-fi-2 svg{flex:none;color:var(--hud-gold)}
.dpl-fi-none{padding:18px;text-align:center;color:var(--hud-fg3)}
/* the sections once conversation contents are searched: 人 n · 对话里说过 n, and the quiet lines */
.dpl-fi-h{display:flex;align-items:baseline;gap:6px;margin:6px 10px 3px;font-size:11.5px;font-weight:750;letter-spacing:.12em;color:var(--hud-gold-hi)}
.dpl-fi-h:first-child{margin-top:2px}
.dpl-fi-h span{font-weight:650;letter-spacing:0;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-fi-h em{margin-left:auto;font-style:normal;font-weight:500;letter-spacing:0;color:var(--hud-fg3)}
.dpl-fi + .dpl-fi-h,.dpl-fi-none + .dpl-fi-h,.dpl-fi + .dpl-fi-quiet,.dpl-fi-none + .dpl-fi-quiet{margin-top:8px;padding-top:9px;border-top:1px solid var(--hud-line-soft)}
.dpl-fi-quiet{display:flex;align-items:center;gap:7px;padding:9px 12px;font-size:12px;color:var(--hud-fg3)}
.dpl-fi-quiet svg{flex:none;opacity:.8}
.dpl-fi-quiet.bad{color:#ff9396}
.dpl-fh{align-items:flex-start;padding-top:7px;padding-bottom:7px}
.dpl-fh > .dpl-pt{margin-top:2px}
.dpl-fh > .dpl-tag,.dpl-fh-k{margin-top:4px}
.dpl-fh-s{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;margin-top:2px;font-size:12px;line-height:1.5;color:var(--hud-fg2);word-break:break-word}
.dpl-fh-s mark{background:rgba(243,216,146,.22);color:var(--hud-gold-hi);border-radius:3px;padding:0 1px;box-shadow:inset 0 -1px 0 rgba(243,216,146,.55)}
.dpl-fh-k{flex:none;font-size:11px;color:var(--hud-fg3);padding:1px 7px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--hud-line-soft)}
.dpl-fh.off{cursor:default;opacity:.62}
.dpl-finder-f{flex:none;display:flex;flex-wrap:wrap;gap:4px 16px;padding:8px 16px;border-top:1px solid var(--hud-line-soft);font-size:11.5px;color:var(--hud-fg3)}
.dpl-finder-f span{display:inline-flex;align-items:center;gap:4px}

/* ---- the ? card (KeyHelp.jsx): every key, two columns ---- */
.dpl-keys-back{position:absolute;inset:0;z-index:8;pointer-events:auto;display:flex;justify-content:center;align-items:flex-start;
  padding:max(70px,11vh) 16px 16px;background:rgba(4,6,24,.32)}
.dpl-keys{width:min(700px,100%);max-height:100%;overflow:auto;padding:12px 16px 14px;border-radius:16px}
.dpl-keys-h{display:flex;align-items:center;gap:9px;margin:0 -6px 6px 0}
.dpl-keys-h h2{flex:1;margin:0;font-size:13px;font-weight:750;letter-spacing:.14em;color:var(--hud-gold-hi)}
.dpl-keys-ic{flex:none;color:var(--hud-gold-hi)}
.dpl-keys-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:6px 24px}
.dpl-keys-col h3{margin:8px 0 4px;font-size:11.5px;font-weight:650;color:var(--hud-fg3)}
.dpl-keys-col dl{margin:0}
.dpl-keys-r{display:grid;grid-template-columns:96px minmax(0,1fr);align-items:center;gap:10px;min-height:28px;border-top:1px solid rgba(216,180,106,.1)}
.dpl-keys-r:first-child{border-top:0}
.dpl-keys-r dt{display:flex;flex-wrap:wrap;align-items:center;gap:3px}
.dpl-keys-r dd{margin:0;font-size:12.5px;color:var(--hud-fg2)}
.dpl-keys-r .dpl-kbd{min-width:20px;height:20px;font-size:11px}
.dpl-keys-to{color:var(--hud-fg3);font-size:11px}
.dpl-keys-f{margin:10px 0 0;padding-top:9px;border-top:1px solid var(--hud-line-soft);font-size:11.5px;line-height:1.5;color:var(--hud-fg3)}

/* ---- an apprentice's card and window: 找主代理 ---- */
.dpl-unit-dl dd.dpl-master{display:flex;align-items:center;gap:8px}
.dpl-master-n{min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--hud-fg)}
.dpl-master .dpl-link{display:inline-flex;align-items:center;gap:3px;flex:none;font-size:12px;color:var(--hud-gold-hi)}
.dpl-master .dpl-link svg{flex:none}
.dpl-chat-master{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline;
  text-decoration-color:color-mix(in srgb,currentColor 45%,transparent);text-underline-offset:3px}
.dpl-chat-master:hover{color:var(--dpl-fg);text-decoration-color:currentColor}
.dpl-chat-master:focus-visible{outline:2px solid #f3d892;outline-offset:1px;border-radius:3px}

/* ---- bottom-left dock ---- */
.dpl-dock{position:absolute;left:12px;right:12px;bottom:12px;display:flex;flex-wrap:wrap-reverse;align-items:center;gap:6px;pointer-events:none}
.dpl-dock > :not(.dpl-cw-tray){flex:none}
.dpl-dock-b{display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 12px 0 10px;border-radius:12px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.dpl-dock-b > svg:first-child{color:var(--hud-gold-hi)}
.dpl-dock-b:hover{border-color:var(--hud-gold)}
.dpl-dock-b.icon{width:38px;padding:0;justify-content:center}
.dpl-dock-b.icon > svg{color:var(--hud-fg2)}
.dpl-freecam-dot{width:6px;height:6px;border-radius:50%;background:var(--hud-fg3);opacity:.55;transition:background .15s,box-shadow .15s,opacity .15s}
.dpl-freecam-b.on{border-color:var(--hud-gold-hi);background:linear-gradient(180deg,rgba(216,180,106,.26),rgba(130,96,38,.22));color:var(--hud-gold-hi);box-shadow:var(--hud-shadow),0 0 0 1px rgba(243,216,146,.38)}
.dpl-freecam-b.on .dpl-freecam-dot{background:#7fe7d8;opacity:1;box-shadow:0 0 6px rgba(127,231,216,.85)}
.dpl-look-b{padding:0 9px 0 7px}
.dpl-dock.compact .dpl-dock-t{display:none}
.dpl-dock.compact .dpl-dock-b:not(.icon){padding:0 10px}
/* the planet switcher (PlanetSwitch.jsx): one chip per planet, the one shown lit in gold */
.dpl-planets{display:flex;align-items:center;gap:2px;height:38px;padding:3px;border-radius:12px;max-width:100%}
.dpl-planet{position:relative;display:inline-flex;align-items:center;gap:6px;height:30px;min-width:0;padding:0 10px 0 8px;border:0;border-radius:9px;
  font:inherit;font-size:12.5px;font-weight:600;color:var(--hud-fg2);background:transparent;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s}
.dpl-planet:hover{background:var(--hud-hover);color:var(--hud-fg)}
.dpl-planet.on{color:var(--hud-gold-hi);background:linear-gradient(180deg,rgba(216,180,106,.24),rgba(130,96,38,.2));box-shadow:inset 0 0 0 1px rgba(243,216,146,.42);cursor:default}
.dpl-planet-ic{display:inline-flex;align-items:center;justify-content:center;width:16px;flex:none;color:var(--hud-fg3)}
.dpl-planet.on .dpl-planet-ic{color:var(--hud-gold-hi)}
.dpl-planet-g{font-style:normal;font-size:13px;line-height:1}
.dpl-planet-n{min-width:0;max-width:9.5em;overflow:hidden;text-overflow:ellipsis}
.dpl-planet-m{font-size:11.5px;font-weight:500;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-planet-m small{font-size:10.5px;margin-left:1px}
.dpl-planet.on .dpl-planet-m{color:rgba(243,216,146,.72)}
.dpl-planet-ks{position:absolute;top:-6px;right:-4px;display:flex;gap:2px;pointer-events:none}
.dpl-root .dpl-planet-k{min-width:15px;height:15px;padding:0 4px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;
  font:700 9.5px/1 system-ui,sans-serif;color:#1d1838;box-shadow:0 0 0 1.5px #151a40}
.dpl-planet-k.wait{background:var(--hud-wait)}
.dpl-planet-k.bad{background:var(--hud-bad);color:#fff}
.dpl-tiny .dpl-planet{padding:0 8px 0 6px;gap:5px}
.dpl-tiny .dpl-planet-n{max-width:6.5em}
/* going to another planet: the stage fades out, the world changes, it fades back in (planetSwitch.js) */
.dpl-stage{transition:opacity .32s ease-out}
.dpl-stage.dpl-stage-out{opacity:0;transition-duration:.18s;transition-timing-function:ease-in}

/* ---- empty state: a wooden sign (art colours) and the 新建对话 button ---- */
.dpl-empty{position:absolute;bottom:64px;left:50%;transform:translateX(-50%);width:min(332px,calc(100% - 24px));
  display:flex;flex-direction:column;align-items:center;pointer-events:none;filter:drop-shadow(0 10px 18px rgba(2,5,18,.5))}
.dpl-sign-board{pointer-events:auto;width:100%;padding:14px 20px 15px;border-radius:12px;background:linear-gradient(#F7E8BC,#EBCF8D);color:#5B3D1C;
  text-align:center;box-shadow:0 3px 0 #C29A57;display:flex;flex-direction:column;align-items:center;gap:4px}
.dpl-sign-board strong{font-size:16.5px;font-weight:750;letter-spacing:.05em}
.dpl-sign-board span{font-size:12.5px;line-height:1.55;color:#7A5A33}
.dpl-sign-board .dpl-btn{margin-top:9px;background:#6B4A22;border-color:transparent;color:#FFF6DF}
.dpl-sign-board .dpl-btn:hover{background:#5B3D1C}
.dpl-sign-board .dpl-btn:focus-visible{outline-color:#3D6FD9}
.dpl-sign-posts{display:flex;gap:120px;height:18px}
.dpl-sign-posts i{display:block;width:8px;height:100%;background:#A97B45;border-radius:0 0 3px 3px}

/* ---- debug panel (Alt+D) ---- */
.dpl-debug{position:absolute;left:12px;top:var(--top);max-height:calc(100% - var(--top) - 62px);width:min(380px,calc(100% - 24px));overflow:auto;padding:8px 12px 12px;font-size:11.5px;line-height:1.5;z-index:7}
.dpl-debug-h{display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:12px}
.dpl-debug-h .dpl-icon-btn{margin-left:auto}
.dpl-debug dl{margin:0}
.dpl-debug .dpl-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.dpl-dbg-row{display:grid;grid-template-columns:44px minmax(0,1fr);gap:8px;padding:5px 0;border-top:1px solid var(--hud-line-soft)}
.dpl-dbg-row dt{color:var(--hud-fg3)}
.dpl-dbg-row dd{margin:0;color:var(--hud-fg2);word-break:break-word}
.dpl-dbg-row.bad dd{color:#ff9396}

/* ---- narrow or short planet area: the unit panel is a bottom sheet above the dock ---- */
.dpl-compact .dpl-unit-wrap{bottom:60px;padding-left:12px}
.dpl-compact .dpl-unit{max-width:560px;padding:12px 38px 10px 12px;gap:11px}
.dpl-compact .dpl-unit-pt{--pt:48px !important}
.dpl-compact .dpl-unit-isl{width:44px;height:44px}
.dpl-compact .dpl-bubble-s{max-height:46px}
.dpl-compact .dpl-unit-faces{max-height:84px}
.dpl-compact .dpl-name-b{font-size:15.5px}
.dpl-compact .dpl-bar{width:96px}
.dpl-compact .dpl-grow{margin-top:3px}

/* ---- conversation windows: DSH's own chat, embedded over the planet (ChatWindows.jsx) ---- */
.dpl-shell{position:relative;display:flex;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden}
.dpl-shell > .dpl-root{flex:1 1 auto;width:auto}
/* the windows' layer: the whole panel, but windows stay over the planet area (chatWindows.js bounds) */
.dpl-wins{position:absolute;inset:0;z-index:3;pointer-events:none;overflow:hidden}
.dpl-wins.dragging{pointer-events:auto;cursor:grabbing}
.dpl-wins.dragging .dpl-cw{pointer-events:none}
.dpl-wins.rz-n,.dpl-wins.rz-s{cursor:ns-resize}
.dpl-wins.rz-e,.dpl-wins.rz-w{cursor:ew-resize}
.dpl-wins.rz-ne,.dpl-wins.rz-sw{cursor:nesw-resize}
.dpl-wins.rz-nw,.dpl-wins.rz-se{cursor:nwse-resize}
/* a narrow panel: the front conversation docked on the right, in this space */
.dpl-chat-space{flex:0 0 clamp(360px,38%,480px)}
.dpl-chat{
  --dpl-fg:var(--dsw-alias-label-primary,#eef2ff);
  --dpl-fg2:var(--dsw-alias-label-secondary,#b4bdd9);
  --dpl-line:var(--dsw-alias-border-l2,rgba(255,255,255,.08));
  --dpl-hover:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));
  display:flex;flex-direction:column;min-width:0;min-height:0;
  background:var(--dsw-alias-bg-layer-1,#171c33);color:var(--dpl-fg);
  font-size:13px;line-height:1.45;
}
.dpl-chat[hidden]{display:none}
.dpl-cw{position:absolute;box-sizing:border-box;pointer-events:auto;border:1px solid rgba(216,180,106,.38);border-radius:12px;
  box-shadow:0 18px 44px rgba(2,4,18,.5),0 3px 10px rgba(2,4,18,.32)}
.dpl-cw.front{border-color:rgba(243,216,146,.72);box-shadow:0 22px 56px rgba(2,4,18,.6),0 4px 12px rgba(2,4,18,.38),0 0 0 1px rgba(243,216,146,.12)}
.dpl-cw.docked{top:0;right:0;bottom:0;width:clamp(360px,38%,480px);border:0;border-left:1px solid rgba(216,180,106,.45);border-radius:0;box-shadow:none}
.dpl-chat-h{position:relative;flex:none;display:flex;align-items:center;gap:10px;min-height:56px;padding:8px 8px 8px 14px;border-bottom:1px solid var(--dpl-line)}
.dpl-chat-h::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,rgba(216,180,106,.7),rgba(216,180,106,0) 70%);pointer-events:none}
.dpl-cw .dpl-chat-h{border-radius:11px 11px 0 0;cursor:grab;-webkit-user-select:none;user-select:none;touch-action:none}
.dpl-cw.front .dpl-chat-h{background:linear-gradient(180deg,rgba(216,180,106,.11),rgba(216,180,106,.02))}
.dpl-cw:not(.front) .dpl-chat-h::after{opacity:.45}
.dpl-cw:not(.front) .dpl-chat-t{color:var(--dpl-fg2)}
.dpl-cw.max .dpl-chat-h,.dpl-cw.docked .dpl-chat-h{cursor:default}
.dpl-cw.docked .dpl-chat-h{border-radius:0;background:none}
.dpl-chat-h .dpl-pt{box-shadow:0 0 0 1px rgba(216,180,106,.8)}
.dpl-chat-tt{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:1px}
.dpl-chat-1{display:flex;align-items:center;gap:8px;min-width:0}
.dpl-chat-t{min-width:0;font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpl-chat-s{font-size:12px;color:var(--dpl-fg2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpl-chat .dpl-icon-btn{flex:none;width:28px;height:28px;border-radius:8px;border:0;padding:0;background:transparent;color:var(--dpl-fg2);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.dpl-chat .dpl-icon-btn:hover{background:var(--dpl-hover);color:var(--dpl-fg)}
.dpl-chat .dpl-icon-btn:focus-visible{outline:2px solid #f3d892;outline-offset:1px}
.dpl-chat .dpl-tag{flex:none;display:inline-flex;align-items:center;gap:3px;height:20px;padding:0 7px 0 5px;border-radius:999px;font-size:11.5px;font-weight:650;line-height:1;white-space:nowrap;
  color:color-mix(in srgb,var(--c) 75%,var(--dpl-fg));background:color-mix(in srgb,var(--c) 14%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c) 45%,transparent)}
.dpl-chat .dpl-pt{position:relative;flex:none;width:var(--pt);height:var(--pt);border-radius:50%;padding:2px;background:var(--c);box-sizing:border-box}
.dpl-chat .dpl-pt-in{position:relative;display:block;width:100%;height:100%;border-radius:50%;overflow:hidden;background:radial-gradient(circle at 50% 30%,#4a55a8,#1b2052 75%)}
.dpl-chat .dpl-pt-img{position:absolute;inset:0;background-repeat:no-repeat;background-size:205%;background-position:46% 30%}
.dpl-chat .dpl-pt.none .dpl-pt-in{background:radial-gradient(circle at 50% 30%,hsl(var(--h) 45% 46%),hsl(var(--h) 45% 26%));display:flex;align-items:center;justify-content:center}
.dpl-chat .dpl-pt-ch{font-weight:750;font-size:calc(var(--pt) * .42);color:#fff;line-height:1}
.dpl-chat-body{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.dpl-cw .dpl-chat-body{overflow:hidden;border-radius:0 0 11px 11px}
/* DSH's suggestion menu (/ commands, @ mentions: a listbox over the input, as tall as the screen
   allows) reaches above a small window: while it is open nothing between it and the window clips */
.dpl-cw .dpl-chat-body:has([role="listbox"]),.dpl-cw .dpl-chat-body *:has([role="listbox"]){overflow:visible!important}
.dpl-cw.docked .dpl-chat-body{border-radius:0}
.dpl-chat-body > *{flex:1 1 auto;min-height:0}
.dpl-chat-note{margin:auto;padding:24px;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;text-align:center;color:var(--dpl-fg2);max-width:380px}
.dpl-chat-note-ic{color:#ff9396}
.dpl-chat-note-b{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.dpl-chat .dpl-btn{font:inherit;font-size:12.5px;font-weight:600;min-height:30px;padding:0 12px;border-radius:9px;cursor:pointer;
  background:var(--dsw-alias-button-primary-fill,#eef2ff);color:var(--dsw-alias-label-primary-inverted,#141933);border:0}
.dpl-chat .dpl-btn:not(.primary){background:transparent;color:var(--dpl-fg);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l4,rgba(255,255,255,.18))}
.dpl-chat .dpl-btn:not(.primary):hover{background:var(--dpl-hover)}
/* resize from every edge and corner: thin strips half outside the frame (clear of the scrollbar) */
.dpl-cw-rz{position:absolute;z-index:2;display:block;touch-action:none}
.dpl-cw-rz.n{top:-5px;left:12px;right:12px;height:9px;cursor:ns-resize}
.dpl-cw-rz.s{bottom:-5px;left:12px;right:12px;height:9px;cursor:ns-resize}
.dpl-cw-rz.e{right:-5px;top:12px;bottom:12px;width:9px;cursor:ew-resize}
.dpl-cw-rz.w{left:-5px;top:12px;bottom:12px;width:9px;cursor:ew-resize}
.dpl-cw-rz.ne,.dpl-cw-rz.nw,.dpl-cw-rz.se,.dpl-cw-rz.sw{width:16px;height:16px}
.dpl-cw-rz.ne{top:-5px;right:-5px;cursor:nesw-resize}
.dpl-cw-rz.sw{bottom:-5px;left:-5px;cursor:nesw-resize}
.dpl-cw-rz.nw{top:-5px;left:-5px;cursor:nwse-resize}
.dpl-cw-rz.se{bottom:-5px;right:-5px;cursor:nwse-resize}
/* minimized conversations: chips in the bottom row, right of the dock buttons */
.dpl-cw-tray{position:relative;flex:1 1 0;min-width:0;display:flex;align-items:center;gap:6px;margin-left:4px;padding-left:11px}
.dpl-cw-tray::before{content:"";position:absolute;left:0;top:9px;bottom:9px;width:1px;background:var(--hud-line)}
.dpl-cw-chip{flex:0 1 164px;min-width:92px;display:inline-flex;align-items:center;height:38px;padding:0 5px 0 0;border-radius:12px}
.dpl-cw-chip:hover{border-color:var(--hud-gold)}
.dpl-cw-chip-b{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:7px;height:100%;padding:0 4px 0 6px;border:0;border-radius:11px;
  background:transparent;color:var(--hud-fg);font:inherit;font-size:12.5px;font-weight:600;text-align:left;cursor:pointer}
.dpl-cw-chip-b > svg{flex:none;color:var(--hud-gold-hi)}
.dpl-cw-chip-t{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-cw-chip-x{flex:none;width:22px;height:22px;border-radius:7px;border:0;padding:0;background:transparent;color:var(--hud-fg3);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.dpl-cw-chip-x:hover{background:var(--hud-hover);color:var(--hud-fg)}
/* a narrow planet area: the chips get a row of their own, above the buttons */
.dpl-compact .dpl-cw-tray{flex:1 0 100%;margin-left:0;padding-left:0}
.dpl-compact .dpl-cw-tray::before{display:none}
.dpl-compact .dpl-cw-chip{min-width:70px}
/* the bottom row is busy: the island card and the alert column stop above it */
.dpl-has-tray .dpl-unit-wrap{bottom:60px}
.dpl-has-tray .dpl-alerts{max-height:calc(100% - var(--top) - 62px)}
.dpl-compact.dpl-has-tray .dpl-unit-wrap{bottom:104px}
.dpl-compact.dpl-has-tray .dpl-alerts{max-height:calc(100% - var(--top) - 106px)}

/* ---- 升级通报 (M3b): under the top bar, between the roster and the alerts ---- */
.dpl-toasts{position:absolute;left:0;right:0;top:calc(var(--top) + 2px);z-index:5;display:flex;flex-direction:column;align-items:center;gap:6px;padding:0 12px;pointer-events:none}
.dpl-has-roster .dpl-toasts{padding-left:calc(var(--roster-w) + 24px)}
.dpl-has-alerts .dpl-toasts{padding-right:calc(var(--alerts-w) + 24px)}
.dpl-compact .dpl-toasts{padding-left:176px}
.dpl-tiny .dpl-toasts{padding-left:12px;top:calc(var(--top) + 46px)}
.dpl-toast{display:flex;align-items:center;gap:2px;max-width:100%;padding:3px 5px 3px 3px;border-radius:999px;border-color:var(--hud-gold-hi);
  box-shadow:var(--hud-shadow),0 0 0 3px rgba(243,216,146,.12),0 0 24px rgba(243,216,146,.28);animation:dpl-toast-in .4s cubic-bezier(.2,.9,.3,1.15)}
.dpl-toast::after{left:24%;right:24%}
.dpl-toast-b{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:8px;height:34px;padding:0 10px 0 3px;border:0;border-radius:999px;background:transparent;
  color:var(--hud-fg);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.dpl-toast-b:hover{background:var(--hud-hover)}
.dpl-toast-ic{flex:none;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#1d1838;
  background:linear-gradient(180deg,#f7dd9b,#d4a54c);box-shadow:0 0 10px rgba(243,216,146,.45)}
.dpl-toast-t{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-toast-n{font-weight:750}
.dpl-toast-lv{color:var(--hud-gold-hi);font-weight:800}
.dpl-toast-k{flex:none;font-size:11px;font-weight:750;color:var(--hud-gold-hi);padding:2px 7px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--hud-line)}
@keyframes dpl-toast-in{from{opacity:0;transform:translateY(-10px) scale(.96)}to{opacity:1;transform:none}}

/* ---- 改造 (M3b): docked right of the planet, where the conversation dock goes ---- */
.dpl-mk{position:relative;flex:0 0 clamp(300px,30%,372px);display:flex;flex-direction:column;min-width:0;min-height:0;outline:none;
  background:linear-gradient(180deg,#1f2560,#121641);border-left:1px solid rgba(216,180,106,.45);color:var(--hud-fg);
  font-size:13px;line-height:1.45;-webkit-font-smoothing:antialiased;-webkit-user-select:none;user-select:none}
.dpl-mk::before{content:"";position:absolute;left:-1px;top:16%;bottom:16%;width:1px;pointer-events:none;background:linear-gradient(transparent,var(--hud-gold-hi),transparent);opacity:.7}
.dpl-mk-h{flex:none;display:flex;align-items:center;gap:10px;min-height:62px;padding:10px 8px 10px 14px;border-bottom:1px solid var(--hud-line-soft)}
.dpl-mk-art{flex:none;width:42px;height:42px;border-radius:50%;overflow:hidden;background:#0d1236;box-shadow:0 0 0 1px rgba(243,216,146,.75),0 2px 6px rgba(0,0,0,.35)}
.dpl-mk-art .dpl-art{display:block;width:100%;height:100%}
.dpl-mk-tt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dpl-mk-tt h2{margin:0;display:flex;align-items:center;gap:6px;min-width:0;font-size:13px;font-weight:750;letter-spacing:.1em;color:var(--hud-gold-hi);white-space:nowrap}
.dpl-mk-tt h2 b{min-width:0;margin-left:2px;overflow:hidden;text-overflow:ellipsis;font-size:15px;letter-spacing:.01em;color:var(--hud-fg)}
.dpl-mk-s{font-size:12px;color:var(--hud-fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-mk-back{flex:none;display:flex;align-items:center;gap:7px;height:36px;margin:10px 14px 0;padding:0 10px 0 12px;border-radius:10px;
  border:1px solid var(--hud-line);background:rgba(216,180,106,.08);color:var(--hud-fg);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.dpl-mk-back:hover{background:rgba(216,180,106,.16)}
.dpl-mk-back > svg:first-child{color:var(--hud-gold-hi)}
.dpl-mk-back span{flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-mk-bw{flex:1 1 auto;min-height:0}
.dpl-mk-body{flex:1 1 auto;overflow:auto;padding:2px 14px 16px;overscroll-behavior:contain}
.dpl-mk-sec{padding:12px 0 2px}
.dpl-mk-sec + .dpl-mk-sec{margin-top:6px;border-top:1px solid rgba(216,180,106,.12)}
.dpl-mk-l{display:flex;align-items:baseline;gap:8px;margin:0 0 8px;font-size:12px;font-weight:750;letter-spacing:.14em;color:var(--hud-gold-hi)}
.dpl-mk-tab svg{display:none}
.dpl-ver{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.dpl-ver-row{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.03)}
.dpl-ver-row.now{background:rgba(216,180,106,.10);outline:1px solid rgba(216,180,106,.25)}
.dpl-ver-n{font-size:12px;font-weight:700;color:var(--hud-gold-hi);white-space:nowrap}
.dpl-ver-t{font-size:12px;color:var(--hud-fg2);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-ver-t small{display:block;font-size:11px;color:var(--hud-fg3)}
.dpl-ver-b{font-size:11px;padding:3px 8px;white-space:nowrap}
.dpl-host-old{position:absolute;top:58px;left:50%;transform:translateX(-50%);max-width:min(620px,calc(100% - 32px));z-index:5;display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;background:rgba(52,38,14,.95);border:1px solid rgba(240,170,60,.55);color:var(--hud-fg1,#fff);font-size:12px;pointer-events:auto}
.dpl-host-old button{margin-left:auto}
.dpl-mk-l small{font-size:11px;font-weight:500;letter-spacing:0;color:var(--hud-fg3)}
.dpl-mk-sub{margin:0 0 8px}
.dpl-mk-l2{display:flex;align-items:baseline;gap:6px;margin:0 0 5px;font-size:11px;font-weight:650;color:var(--hud-fg2)}
.dpl-mk-l2 small{font-size:10.5px;font-weight:500;color:var(--hud-fg3)}
.dpl-mk-dev-s{margin:2px 0 6px;font-size:11.5px;line-height:1.5;color:var(--hud-fg2)}
.dpl-mk-n{margin-left:auto;font-size:11.5px;font-weight:650;letter-spacing:0;color:var(--hud-fg2);font-variant-numeric:tabular-nums}
.dpl-mk-n.full{color:#ffc27a}
.dpl-pre-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:8px}
.dpl-pre{position:relative;display:flex;flex-direction:column;gap:5px;min-width:0;padding:4px 4px 6px;border-radius:11px;border:1px solid var(--hud-line-soft);
  background:rgba(255,255,255,.03);color:var(--hud-fg2);font:inherit;font-size:12px;font-weight:650;text-align:center;cursor:pointer}
.dpl-pre:hover{border-color:var(--hud-line);background:rgba(255,255,255,.07);color:var(--hud-fg)}
.dpl-pre[aria-pressed="true"]{border-color:var(--hud-gold-hi);background:var(--hud-active);color:var(--hud-gold-hi);box-shadow:0 0 0 1px var(--hud-gold-hi)}
.dpl-pre-art{position:relative;display:block;aspect-ratio:2/1;border-radius:7px;overflow:hidden;box-shadow:0 0 0 1px rgba(0,0,0,.3)}
.dpl-pre-art .dpl-art{display:block;width:100%;height:100%}
.dpl-pre-badge{position:absolute;right:4px;bottom:3px;padding:1px 5px;border-radius:999px;font-size:10px;font-weight:700;line-height:1.3;
  color:var(--hud-gold-hi);background:rgba(13,18,54,.84);box-shadow:inset 0 0 0 1px rgba(216,180,106,.45);pointer-events:none;white-space:nowrap}
.dpl-pre-n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-pre-g{align-self:center;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;line-height:1.35;white-space:nowrap;
  color:var(--hud-fg2);background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(188,195,228,.24)}
.dpl-pre-g.g-preset{color:#8ef0c0;background:rgba(60,203,127,.14);box-shadow:inset 0 0 0 1px rgba(60,203,127,.45)}
.dpl-pre-g.g-homes{color:#ffd585;background:rgba(255,180,68,.14);box-shadow:inset 0 0 0 1px rgba(255,180,68,.45)}
.dpl-pre-save{flex:1 1 100%;display:flex;flex-direction:column;gap:6px;padding:9px 10px;border-radius:10px;
  border:1px solid var(--hud-line-soft);background:rgba(255,255,255,.03)}
.dpl-pre-save .dpl-mk-sub{margin:0}
.dpl-pre-save .dpl-mk-warn{margin:0}
.dpl-pre-ck{position:absolute;right:7px;top:7px;width:18px;height:18px;border-radius:50%;display:flex;align-items:center;justify-content:center;
  color:#1d1838;background:linear-gradient(180deg,#f7dd9b,#d4a54c);box-shadow:0 0 0 2px rgba(27,33,86,.85),0 1px 4px rgba(0,0,0,.4)}
.dpl-chips{display:flex;flex-wrap:wrap;gap:6px}
.dpl-chip{position:relative;display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 10px 0 8px;border-radius:9px;border:1px solid var(--hud-line-soft);
  background:rgba(255,255,255,.03);color:var(--hud-fg2);font:inherit;font-size:12.5px;font-weight:600;white-space:nowrap;cursor:pointer}
.dpl-chip:hover{border-color:var(--hud-line);background:rgba(255,255,255,.07);color:var(--hud-fg)}
.dpl-chip[aria-checked="true"]{border-color:var(--hud-gold-hi);background:var(--hud-active);color:var(--hud-fg);box-shadow:inset 0 0 0 1px var(--hud-gold-hi)}
.dpl-chip-ic{flex:none;color:var(--hud-fg3)}
.dpl-chip[aria-checked="true"] .dpl-chip-ic{color:var(--hud-gold-hi)}
.dpl-chip[aria-disabled="true"]{opacity:.42;cursor:not-allowed}
.dpl-chip[aria-disabled="true"]:hover{border-color:var(--hud-line-soft);background:rgba(255,255,255,.03);color:var(--hud-fg2)}
.dpl-chip-ck{flex:none;margin-left:1px;color:var(--hud-gold-hi)}
.dpl-chip.pal{padding-left:5px}
.dpl-sw{flex:none;width:22px;height:20px;overflow:visible}
.dpl-mk-full{margin-top:8px;color:#ffc27a}
.dpl-mk-f{flex:none;display:flex;align-items:center;gap:12px;padding:10px 14px 12px;border-top:1px solid var(--hud-line-soft);background:rgba(8,11,36,.35)}
.dpl-mk-note{flex:1;min-width:0;margin:0;font-size:11.5px;line-height:1.45;color:var(--hud-fg2)}
.dpl-mk-note.bad{color:#ff9396}
/* 自定义: tabs, the planner's knobs, presets, models, the AI's draft */
.dpl-mk-tabs{flex:none;display:flex;gap:0;padding:8px 6px 0;border-bottom:1px solid var(--hud-line-soft);overflow-x:auto;scrollbar-width:none}
.dpl-mk-tab{flex:none;display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 8px;border:0;border-bottom:2px solid transparent;border-radius:8px 8px 0 0;
  background:transparent;color:var(--hud-fg2);font:inherit;font-size:12.5px;font-weight:650;cursor:pointer;white-space:nowrap}
.dpl-mk-tab:hover{color:var(--hud-fg);background:rgba(255,255,255,.05)}
.dpl-mk-tab[aria-selected="true"]{color:var(--hud-gold-hi);border-bottom-color:var(--hud-gold-hi);background:rgba(216,180,106,.08)}
.dpl-mk-tab:focus-visible{outline:2px solid var(--hud-gold-hi);outline-offset:-2px}
.dpl-mk-tabp.off .dpl-mk-sec{opacity:.55}
.dpl-mk-warn{display:flex;align-items:center;gap:6px;margin:10px 0 0;padding:7px 9px;border-radius:9px;font-size:12px;line-height:1.45;color:#ffd38a;background:rgba(255,194,122,.1);border:1px solid rgba(255,194,122,.3)}
.dpl-mk-warn svg{flex:none}
.dpl-mk-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0 4px}
.dpl-mk-range{display:flex;align-items:center;gap:10px}
.dpl-mk-range input[type=range]{flex:1;min-width:0;accent-color:#e8c77b}
.dpl-mk-range output{flex:none;min-width:58px;font-size:12px;font-weight:650;color:var(--hud-fg);font-variant-numeric:tabular-nums}
.dpl-mk-range.follow input[type=range]{opacity:.45}
.dpl-mk-range.follow output{color:var(--hud-fg3);font-weight:500}
.dpl-mk-prev{flex:none;margin:8px 14px 0;padding:8px 10px;border-radius:10px;border:1px solid var(--hud-line-soft);background:rgba(255,255,255,.03)}
.dpl-mk-prev.on{border-color:var(--hud-gold);background:rgba(216,180,106,.11)}
.dpl-mk-prev-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:4px}
.dpl-mk-prev-h label{display:flex;align-items:baseline;gap:6px;min-width:0;font-size:12px}
.dpl-mk-prev-h b{color:var(--hud-gold-hi);font-weight:750;white-space:nowrap}
.dpl-mk-prev-h small{font-size:10.5px;color:var(--hud-fg3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-mk-prev-h .dpl-link{flex:none;font-size:11px;color:var(--hud-gold-hi)}
.dpl-recipe-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px}
.dpl-recipe-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.035);border:1px solid rgba(216,180,106,.16)}
.dpl-recipe-m{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.dpl-recipe-m b{font-size:12px;font-weight:700;color:var(--hud-fg)}
.dpl-recipe-m span{font-size:11.5px;color:var(--hud-fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-recipe-clr{flex:none}
.dpl-chip[aria-pressed="true"]{border-color:var(--hud-gold-hi);background:var(--hud-active);color:var(--hud-fg);box-shadow:inset 0 0 0 1px var(--hud-gold-hi)}
.dpl-chip[aria-pressed="false"]{opacity:.62;text-decoration:line-through;text-decoration-color:rgba(255,255,255,.35)}
.dpl-chips .dpl-chip:disabled{opacity:.4;cursor:default}
.dpl-pre-w{position:relative;min-width:0}
.dpl-pre-w .dpl-pre{width:100%}
.dpl-pre-sel{position:absolute;left:7px;top:7px;display:flex;padding:2px;border-radius:5px;background:rgba(13,18,54,.75)}
.dpl-pre-sel input{margin:0;width:13px;height:13px;accent-color:#e8c77b;cursor:pointer}
.dpl-pre-acts{position:absolute;right:5px;top:5px;display:flex;gap:1px;padding:1px 2px;border-radius:7px;background:rgba(13,18,54,.82);opacity:0;transition:opacity .12s}
.dpl-pre-w:hover .dpl-pre-acts,.dpl-pre-w:focus-within .dpl-pre-acts{opacity:1}
.dpl-pre-acts .dpl-link{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:5px;color:var(--hud-fg2)}
.dpl-pre-acts .dpl-link:hover{color:var(--hud-fg);background:rgba(255,255,255,.1)}
.dpl-pre-acts .dpl-link.bad:hover{color:#ff9396}
.dpl-pre-icons{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:10px 0 0;padding:8px;border-radius:10px;border:1px solid var(--hud-line-soft);background:rgba(255,255,255,.03)}
.dpl-pre-ic{width:34px;height:34px;padding:0;border-radius:50%;overflow:hidden;border:1px solid var(--hud-line-soft);background:#0d1236;cursor:pointer}
.dpl-pre-ic[aria-pressed="true"],.dpl-pre-ic:hover{border-color:var(--hud-gold-hi);box-shadow:0 0 0 1px var(--hud-gold-hi)}
.dpl-pre-ic .dpl-art{display:block;width:100%;height:100%}
.dpl-file{position:relative;display:inline-flex;align-items:center;gap:6px;cursor:pointer}
.dpl-file input[type=file]{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
/* 自定义 → 模型: the model library (CustomModels.jsx): search and filters, a grid of pictures, a detail view */
.dpl-ml-tools{display:flex;flex-direction:column;gap:6px;padding:12px 0 2px}
.dpl-ml-search{margin:0 0 2px}
.dpl-ml-row{display:flex;align-items:flex-start;gap:6px;min-width:0}
.dpl-ml-k{flex:none;width:28px;padding-top:4px;font-size:11px;color:var(--hud-fg3)}
.dpl-ml-cs{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:3px}
.dpl-ml-cs button{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 7px;border-radius:7px;border:1px solid transparent;background:rgba(255,255,255,.04);
  color:var(--hud-fg2);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.dpl-ml-cs button:hover{background:var(--hud-hover);color:var(--hud-fg)}
.dpl-ml-cs button[aria-checked="true"]{background:var(--hud-active);border-color:var(--hud-line);color:var(--hud-gold-hi)}
.dpl-ml-cs small{font-size:10.5px;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-ml-cs button[aria-checked="true"] small{color:var(--hud-gold)}
.dpl-ml-sort .dpl-ml-cs{flex:none}
.dpl-ml-look{flex:0 1 136px;min-width:0;margin-left:auto;height:24px;padding:0 4px;border-radius:7px;border:1px solid var(--hud-line-soft);background:var(--hud-well);
  color:var(--hud-fg2);font:inherit;font-size:11.5px;cursor:pointer}
.dpl-ml-look:focus-visible{outline:2px solid var(--hud-gold-hi);outline-offset:1px}
.dpl-ml-look option{background:#1b2058;color:var(--hud-fg)}
.dpl-ml-grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:8px}
.dpl-ml-card{position:relative;min-width:0}
.dpl-ml-b{display:flex;flex-direction:column;gap:1px;width:100%;min-width:0;padding:4px 4px 6px;border-radius:11px;border:1px solid var(--hud-line-soft);
  background:rgba(255,255,255,.03);color:var(--hud-fg2);font:inherit;text-align:left;cursor:pointer}
.dpl-ml-b:hover{border-color:var(--hud-line);background:rgba(255,255,255,.07)}
.dpl-ml-card.on .dpl-ml-b{border-color:var(--hud-gold-hi);box-shadow:inset 0 0 0 1px var(--hud-gold-hi)}
.dpl-ml-art,.dpl-ml-big{position:relative;display:flex;align-items:center;justify-content:center;aspect-ratio:4/3;overflow:hidden;
  background:radial-gradient(90% 85% at 50% 36%,#45509a 0%,#2a3172 55%,#1b2052 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)}
.dpl-ml-art{margin-bottom:4px;border-radius:8px}
.dpl-ml-img{display:block;width:100%;height:100%;object-fit:contain}
.dpl-ml-ph{width:30%;aspect-ratio:1;border-radius:50%;background:rgba(255,255,255,.07);animation:dpl-ml-pulse 1.4s ease-in-out infinite}
@keyframes dpl-ml-pulse{0%,100%{opacity:.45}50%{opacity:1}}
.dpl-ml-q{font-size:26px;font-weight:800;line-height:1;color:var(--hud-fg3)}
.dpl-ml-n{padding:0 2px;font-size:12px;font-weight:650;color:var(--hud-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-ml-s{padding:0 2px;font-size:10.5px;color:var(--hud-fg3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-ml-sel{position:absolute;left:8px;top:8px;display:flex;padding:2px;border-radius:5px;background:rgba(13,18,54,.75)}
.dpl-ml-sel input{margin:0;width:13px;height:13px;accent-color:#e8c77b;cursor:pointer}
.dpl-ml-selbar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px;padding:5px 9px;border-radius:9px;
  background:rgba(255,255,255,.03);border:1px solid var(--hud-line-soft);font-size:11.5px;color:var(--hud-fg2);font-variant-numeric:tabular-nums}
.dpl-ml-selbar.on{border-color:var(--hud-line);background:rgba(216,180,106,.09);color:var(--hud-gold-hi)}
.dpl-ml-selacts{flex:none;display:inline-flex;align-items:center;gap:10px}
.dpl-ml-selacts .dpl-link{font-size:11.5px;color:var(--hud-gold-hi)}
.dpl-ml-selacts .dpl-link:disabled{opacity:.45;cursor:default;text-decoration:none}
.dpl-ml-del-list{list-style:none;margin:6px 0;padding:0;max-height:150px;overflow:auto;display:flex;flex-direction:column;gap:4px;
  scrollbar-width:thin;scrollbar-color:rgba(216,180,106,.35) transparent}
.dpl-ml-del-list li{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:4px 7px;border-radius:7px;
  background:rgba(6,9,30,.45);border:1px solid rgba(255,255,255,.07);font-size:12px}
.dpl-ml-del-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--hud-fg);font-weight:600}
.dpl-ml-del-use{flex:none;max-width:54%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:#ffd38a}
.dpl-ml-flag{position:absolute;right:8px;top:8px;padding:1px 5px;border-radius:5px;font-size:10px;font-weight:700;color:#ffd38a;background:rgba(13,18,54,.82);pointer-events:none}
.dpl-ml-none{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:14px 0}
.dpl-ml-dt{display:flex;flex-direction:column;gap:9px;padding:10px 0 4px}
.dpl-ml-dt .dpl-ml-back{margin:0}
.dpl-ml-big{border-radius:12px;box-shadow:inset 0 0 0 1px rgba(216,180,106,.28)}
.dpl-ml-big .dpl-ml-q{font-size:56px}
.dpl-ml-big .dpl-ml-ph{width:20%}
.dpl-ml-title{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}
.dpl-ml-title h3{margin:0;min-width:0;font-size:15px;font-weight:750;color:var(--hud-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-ml-meta{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:0;font-size:12px;line-height:1.5}
.dpl-ml-meta dt{color:var(--hud-fg3)}
.dpl-ml-meta dd{margin:0;min-width:0;color:var(--hud-fg2);overflow-wrap:anywhere}
.dpl-ml-meta code{font:11px/1.5 var(--dpl-mono);color:var(--hud-fg2);-webkit-user-select:text;user-select:text}
.dpl-ml-ai{display:flex;align-items:center;gap:9px;padding:7px 10px;border-radius:9px;border:1px solid var(--hud-line-soft);background:rgba(255,255,255,.03);
  font-size:12.5px;font-weight:650;color:var(--hud-fg);cursor:pointer}
.dpl-ml-ai input{margin:0;accent-color:#7fd6a5}
.dpl-ml-ai span{display:flex;flex-direction:column}
.dpl-ml-ai small{font-size:11px;font-weight:500;color:var(--hud-fg3)}
.dpl-ml-sub .dpl-mk-l2{margin-bottom:6px}
.dpl-ml-tags{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
.dpl-ml-tag{display:inline-flex;align-items:center;gap:2px;height:24px;padding:0 3px 0 8px;border-radius:999px;background:rgba(157,139,255,.14);
  border:1px solid rgba(157,139,255,.38);font-size:12px;color:var(--hud-fg)}
.dpl-ml-tag button{display:inline-flex;align-items:center;justify-content:center;width:17px;height:17px;padding:0;border:0;border-radius:50%;background:none;color:var(--hud-fg3);cursor:pointer}
.dpl-ml-tag button:hover{background:rgba(255,255,255,.12);color:var(--hud-fg)}
.dpl-ml-tagin{flex:1 1 96px;min-width:96px;height:24px;padding:0 9px;border-radius:999px;border:1px dashed var(--hud-line);background:transparent;
  color:var(--hud-fg);font:inherit;font-size:12px;outline:none}
.dpl-ml-tagin::placeholder{color:var(--hud-fg3)}
.dpl-ml-tagin:focus{border-style:solid;border-color:var(--hud-gold)}
.dpl-ml-sugg{display:flex;flex-wrap:wrap;align-items:center;gap:7px;margin-top:6px;font-size:11.5px;color:var(--hud-fg3)}
.dpl-ml-sugg .dpl-link{font-size:11.5px;color:var(--hud-fg2)}
.dpl-ml-uses{margin:0;font-size:12px;line-height:1.55;color:var(--hud-fg2)}
@media (prefers-reduced-motion:reduce){.dpl-ml-ph{animation:none}}
.dpl-mk-ask{display:block;box-sizing:border-box;width:100%;min-height:84px;margin:0 0 10px;padding:8px 10px;border-radius:10px;border:1px solid var(--hud-line);
  background:rgba(8,11,36,.55);color:var(--hud-fg);font:inherit;font-size:12.5px;line-height:1.5;resize:vertical}
.dpl-mk-ask:focus{outline:2px solid var(--hud-gold-hi);outline-offset:-1px}
.dpl-mk-how{margin:4px 0 0;padding-left:18px;font-size:11.5px;line-height:1.6;color:var(--hud-fg2)}
.dpl-mk-how b{color:var(--hud-gold-hi)}
.dpl-draft{flex:none;margin:10px 14px 0;padding:9px 10px;border-radius:11px;border:1px solid rgba(127,214,165,.45);background:linear-gradient(180deg,rgba(66,170,118,.16),rgba(66,170,118,.06))}
.dpl-draft.compact{margin:8px 0 0}
.dpl-draft-dock{position:absolute;left:0;right:0;top:calc(var(--top) + 4px);z-index:6;display:flex;flex-direction:column;align-items:center;gap:6px;padding:0 12px;pointer-events:none}
.dpl-has-roster .dpl-draft-dock{padding-left:calc(var(--roster-w) + 24px)}
.dpl-has-alerts .dpl-draft-dock{padding-right:calc(var(--alerts-w) + 24px)}
.dpl-compact .dpl-draft-dock{padding-left:176px}
.dpl-tiny .dpl-draft-dock{padding-left:12px;top:calc(var(--top) + 46px)}
.dpl-draft.floating{width:min(450px,100%);margin:0;pointer-events:auto;background:linear-gradient(180deg,rgba(22,42,58,.96),rgba(15,24,50,.96));border-color:rgba(127,214,165,.62);box-shadow:var(--hud-shadow),0 0 0 1px rgba(127,214,165,.22)}
.dpl-draft-pill{display:inline-flex;align-items:center;gap:2px;max-width:100%;padding:3px 5px 3px 10px;border-radius:999px;pointer-events:auto;border-color:rgba(127,214,165,.62);
  background:linear-gradient(180deg,rgba(22,42,58,.95),rgba(15,24,50,.95));box-shadow:var(--hud-shadow),0 0 16px rgba(66,170,118,.28)}
.dpl-draft-pill-b{display:inline-flex;align-items:center;gap:7px;min-width:0;height:28px;padding:0 4px 0 0;border:0;border-radius:999px;background:transparent;color:var(--hud-fg);font:inherit;font-size:12.5px;cursor:pointer}
.dpl-draft-pill-b b{color:#bff2d4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px}
.dpl-draft-pill-b small{flex:none;font-size:11.5px;color:var(--hud-fg2)}
.dpl-draft-pill-k{flex:none;font-size:11px;font-weight:700;color:#bff2d4;padding:1px 7px;border-radius:999px;background:rgba(66,170,118,.2);box-shadow:inset 0 0 0 1px rgba(127,214,165,.45)}
.dpl-draft-pill.live .dpl-draft-dot{animation:dpl-draft-pulse 1.4s ease-in-out infinite}
.dpl-custom-btn.has-draft{border-color:rgba(127,214,165,.65)}
.dpl-custom-dot{width:7px;height:7px;border-radius:50%;background:#7fd6a5;box-shadow:0 0 0 2px rgba(127,214,165,.28);flex:none}
.dpl-draft-h{display:flex;align-items:center;gap:8px;min-width:0}
.dpl-draft-dot{flex:none;width:9px;height:9px;border-radius:50%;background:#7fd6a5;box-shadow:0 0 0 3px rgba(127,214,165,.18)}
.dpl-draft.live .dpl-draft-dot{animation:dpl-draft-pulse 1.4s ease-in-out infinite}
@keyframes dpl-draft-pulse{0%,100%{box-shadow:0 0 0 2px rgba(127,214,165,.25)}50%{box-shadow:0 0 0 6px rgba(127,214,165,.05)}}
.dpl-draft-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.dpl-draft-t b{font-size:12.5px;color:#bff2d4}
.dpl-draft-t small{font-size:11.5px;color:var(--hud-fg2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-draft-steps{margin:7px 0 0;padding:0 0 0 20px;max-height:132px;overflow:auto;font-size:11.5px;line-height:1.55;color:var(--hud-fg2)}
.dpl-draft-steps li{display:list-item}
.dpl-draft-steps li span{margin-right:6px}
.dpl-draft-steps li small{color:var(--hud-fg3)}
.dpl-draft-b{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.dpl-draft-q{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;padding:5px 8px;border-radius:8px;font-size:11.5px;line-height:1.45}
.dpl-draft-q>span{display:flex;align-items:center;gap:5px;min-width:0}
.dpl-draft-q.ok{color:#bff2d4;background:rgba(60,203,127,.12)}
.dpl-draft-q.bad{color:#ffd2d3;background:rgba(255,90,95,.14);border:1px solid rgba(255,90,95,.35)}
.dpl-draft-qs{color:#ffd2d3}
/* ---- centered modal dialogs (DraftBar discard confirmation, etc.) ---- */
.dpl-modal-back{position:fixed;inset:0;z-index:1200;pointer-events:auto;display:flex;align-items:center;justify-content:center;padding:20px;
  background:rgba(4,6,24,.64);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);
  color:var(--hud-fg);font-size:13px;line-height:1.45;-webkit-font-smoothing:antialiased;-webkit-user-select:none;user-select:none}
.dpl-modal{width:min(480px,100%);max-height:min(620px,calc(100vh - 40px));display:flex;flex-direction:column;overflow:hidden;border-radius:16px;padding:16px 18px 14px}
.dpl-modal-h{flex:none;display:flex;align-items:flex-start;gap:10px;margin-bottom:10px}
.dpl-modal-ic{flex:none;width:30px;height:30px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;
  color:#ff9396;background:rgba(255,90,95,.12);border:1px solid rgba(255,90,95,.38)}
.dpl-modal-tt{flex:1;min-width:0}
.dpl-modal-tt h3{margin:0;font-size:15px;font-weight:750;line-height:1.35;color:var(--hud-fg)}
.dpl-modal-desc{margin:4px 0 0;font-size:12px;line-height:1.5;color:var(--hud-fg2)}
.dpl-modal-bar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin-bottom:8px;border-radius:9px;
  background:rgba(255,255,255,.04);border:1px solid var(--hud-line-soft);font-size:12px;color:var(--hud-fg2)}
.dpl-modal-bar-l{display:inline-flex;align-items:center;gap:10px}
.dpl-modal-bar .dpl-link{color:var(--hud-gold-hi);font-size:12px}
.dpl-modal-cnt{font-variant-numeric:tabular-nums;color:var(--hud-gold-hi);font-weight:650}
.dpl-modal-list{flex:1 1 auto;min-height:0;overflow:auto;list-style:none;margin:0;padding:2px 2px 2px 0;display:flex;flex-direction:column;gap:6px;
  overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(216,180,106,.35) transparent}
.dpl-modal-item{display:flex;align-items:center;gap:10px;padding:7px 9px;border-radius:10px;border:1px solid var(--hud-line-soft);
  background:rgba(255,255,255,.03);cursor:pointer;transition:background-color .12s,border-color .12s}
.dpl-modal-item:hover{background:var(--hud-hover);border-color:var(--hud-line)}
.dpl-modal-item.on{border-color:rgba(255,120,124,.5);background:rgba(255,90,95,.07)}
.dpl-modal-item input[type=checkbox]{flex:none;margin:0;width:15px;height:15px;accent-color:#e8c77b;cursor:pointer}
.dpl-modal-thumb{flex:none;width:44px;height:34px;border-radius:7px;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;
  background:radial-gradient(90% 85% at 50% 36%,#45509a 0%,#2a3172 55%,#1b2052 100%);box-shadow:inset 0 0 0 1px rgba(0,0,0,.28);
  color:var(--hud-fg3);font-size:10px;font-weight:700}
.dpl-modal-thumb img{display:block;width:100%;height:100%;object-fit:contain}
.dpl-modal-meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dpl-modal-name{font-size:13px;font-weight:650;color:var(--hud-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-modal-sub{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:11.5px;color:var(--hud-fg3);font-variant-numeric:tabular-nums}
.dpl-modal-badge{padding:0 5px;border-radius:4px;font-size:10px;font-weight:700;color:var(--hud-gold-hi);background:rgba(216,180,106,.12);
  box-shadow:inset 0 0 0 1px rgba(216,180,106,.32)}
.dpl-modal-foot{flex:none;display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid var(--hud-line-soft)}
@media (prefers-reduced-motion:reduce){.dpl-draft.live .dpl-draft-dot{animation:none}}

@media (prefers-reduced-motion:reduce){.dpl-root *,.dpl-mk *{transition:none!important}.dpl-toast{animation:none}}
/* 总入口 + 星球设置 + Mod 管理 (Launcher.jsx) */
.dpl-popw[data-pop="launcher"] .dpl-pop-new,.dpl-popw[data-pop="settings"] .dpl-pop-new{width:320px;max-height:min(640px,calc(100vh - 120px));overflow:auto}
.dpl-menu + .dpl-menu{margin-top:6px;padding-top:6px;border-top:1px solid var(--hud-line)}
.dpl-menu-k{padding:2px 10px 4px;font-size:11px;font-weight:700;color:var(--hud-fg3)}
.dpl-menu-none{margin:2px 10px 6px;font-size:12px;color:var(--hud-fg3)}
.dpl-pg-ic{display:inline-flex;width:15px;height:15px;align-items:center;justify-content:center;color:var(--hud-gold);overflow:hidden}
.dpl-pg-ic svg{width:15px;height:15px}
.dpl-set-row{display:flex;align-items:center;gap:8px;padding:4px 10px}
.dpl-set-l{flex:none;width:34px;font-size:12.5px;color:var(--hud-fg2);cursor:help}
.dpl-set-seg{display:flex;gap:2px}
.dpl-set-seg button{display:inline-flex!important;align-items:center;gap:4px;height:26px!important;padding:0 10px!important;border-radius:7px;border:1px solid transparent;background:none;color:var(--hud-fg2);font:inherit;font-size:12px;cursor:pointer}
.dpl-set-seg button[aria-checked="true"]{background:var(--hud-active);border-color:var(--hud-line);color:var(--hud-gold-hi)}
.dpl-exp-tag{display:inline-flex;align-items:center;height:15px;padding:0 4px;border-radius:4px;font-size:10px;font-weight:700;line-height:1;
  color:#ffd38a;background:rgba(255,194,122,.16);box-shadow:inset 0 0 0 1px rgba(255,194,122,.4)}
.dpl-set-chk{display:flex;align-items:center;gap:7px;padding:4px 10px;font-size:12.5px;color:var(--hud-fg2);cursor:pointer}
.dpl-set-chk input,.dpl-mod input{accent-color:var(--hud-gold-hi);margin:0}
.dpl-set-sep{height:1px;margin:4px 10px;background:var(--hud-line-soft)}
.dpl-set-num{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 10px;font-size:12.5px;color:var(--hud-fg2);cursor:help}
.dpl-set-nl{flex:1;min-width:0;white-space:nowrap}
.dpl-set-ni{display:inline-flex;align-items:center;gap:5px;flex:none}
.dpl-set-ni input{width:64px;height:26px;padding:0 7px;border-radius:7px;border:1px solid var(--hud-line-soft);background:var(--hud-well);color:var(--hud-fg);font:600 12.5px/1 var(--dpl-mono);text-align:right;font-variant-numeric:tabular-nums;outline:none}
.dpl-set-ni input:focus{border-color:var(--hud-gold-hi)}
.dpl-set-ni small{min-width:26px;font-size:11.5px;color:var(--hud-fg3)}
.dpl-wallet-setting-error{margin:2px 10px 6px;color:var(--hud-bad);font-size:11.5px}
.dpl-free-tag{flex:none;display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:700;line-height:1;white-space:nowrap;
  color:#7fe7d8;background:rgba(46,196,182,.15);box-shadow:inset 0 0 0 1px rgba(127,231,216,.45)}
.dpl-free-tag.sm{height:17px;padding:0 5px;font-size:10px}
.dpl-mods{display:flex;flex-direction:column;gap:4px;padding:2px 4px 6px}
.dpl-mod{display:flex;align-items:center;gap:9px;padding:7px 8px;border-radius:8px;cursor:pointer}
.dpl-mod:hover{background:var(--hud-hover)}
.dpl-mod-m{display:flex;flex-direction:column;min-width:0}
.dpl-mod-m b{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-mod-m small{font-size:11.5px;color:var(--hud-fg3)}
.dpl-mods-note{margin:6px 8px 0;font-size:11.5px;line-height:1.5;color:var(--hud-fg3)}
.dpl-names{display:flex;flex-direction:column;gap:8px;padding:2px 4px 6px}
.dpl-names-card{padding:8px 10px;border-radius:10px;border:1px solid var(--hud-line-soft);background:rgba(255,255,255,.03)}
.dpl-names-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.dpl-names-top b{font-size:13px;color:var(--hud-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-names-top span{flex:none;font-size:11.5px;font-weight:700;color:var(--hud-gold-hi);font-variant-numeric:tabular-nums}
.dpl-names-sub{margin:2px 0 0;font-size:11.5px;color:var(--hud-fg3)}
.dpl-names-prev{margin:5px 0 0;font-size:11.5px;line-height:1.5;color:var(--hud-fg2);word-break:break-all}
.dpl-names-acts{display:flex;flex-wrap:wrap;gap:6px;padding:0 2px}
.dpl-names-chk{padding:0 2px}
.dpl-names-msg{margin:0 2px;padding:6px 8px;border-radius:8px;font-size:11.5px;line-height:1.45}
.dpl-names-msg.ok{color:#bff2d4;background:rgba(60,203,127,.12);border:1px solid rgba(127,214,165,.35)}
.dpl-names-msg.bad{color:#ff9fa4;background:rgba(255,90,95,.14);border:1px solid rgba(255,90,95,.45)}
.dpl-names .dpl-mods-note{margin:2px 2px 0}
.dpl-names .dpl-mods-note code{font:11px/1.4 var(--dpl-mono);color:var(--hud-fg2)}
/* other plugins' 通报 (Alerts.jsx) and island notes (UnitPanel.jsx) */
.dpl-alert.k-mod{display:flex;align-items:center}
.dpl-alert.k-mod .dpl-alert-main{flex:1 1 auto;min-width:0}
.dpl-mod-ic{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:rgba(123,97,255,.14);flex:none}
.dpl-mod-x{flex:none;margin-right:6px}
.dpl-unit-notes{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:3px}
.dpl-unit-bp{margin:6px 0 0;padding:6px 8px;border-radius:8px;background:rgba(157,139,255,.10);border:1px solid rgba(157,139,255,.28);font-size:12px;color:var(--hud-fg2)}
.dpl-unit-bp-h{display:flex;align-items:center;gap:6px;min-width:0}
.dpl-unit-bp-h svg{color:#9d8bff;flex:none}
.dpl-unit-bp-h span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-unit-bp-h .dpl-link{margin-left:auto;flex:none}
.dpl-unit-bp-note{margin:3px 0 0;color:var(--hud-fg3);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-unit-bp-l{list-style:none;margin:4px 0 0;padding:0;display:flex;flex-direction:column;gap:2px;font-size:11.5px;color:var(--hud-fg3)}
.dpl-unit-bp-l li.bad{color:var(--hud-bad)}
.dpl-unit-notes li{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--hud-fg2)}
.dpl-unit-notes li svg{color:#9d8bff;flex:none}
.dpl-unit-notes li span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dpl-unit-notes li small{margin-left:auto;flex:none;font-size:10.5px;color:var(--hud-fg3)}
/* 右键菜单 (ContextMenu.jsx) */
.dpl-ctx{position:absolute;z-index:20;min-width:220px;max-width:300px;padding:6px;border-radius:12px;pointer-events:auto;box-shadow:0 12px 36px rgba(0,0,0,.45)}
.dpl-ctx-h{display:flex;align-items:baseline;gap:8px;padding:4px 8px 6px;border-bottom:1px solid var(--hud-line);margin-bottom:4px;min-width:0}
.dpl-ctx-h b{font-size:13px;color:var(--hud-gold-hi);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpl-ctx-h small{font-size:11px;color:var(--hud-fg3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.dpl-ctx-l{display:flex;flex-direction:column}
.dpl-ctx-l hr{border:0;border-top:1px solid var(--hud-line);margin:4px 6px}
.dpl-ctx-l button{display:flex;align-items:center;gap:9px;height:30px;padding:0 8px;border:0;border-radius:7px;background:none;color:var(--hud-fg);font:inherit;font-size:12.5px;text-align:left;cursor:pointer}
.dpl-ctx-l button svg{color:var(--hud-gold);flex:none}
.dpl-ctx-l button span{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpl-ctx-l button kbd{flex:none;padding:0 5px;border-radius:4px;border:1px solid var(--hud-line);font:11px/16px Consolas,monospace;color:var(--hud-fg3)}
.dpl-ctx-l button:hover,.dpl-ctx-l button:focus-visible{background:var(--hud-hover);outline:none}
.dpl-ctx-l button.bad,.dpl-ctx-l button.bad svg{color:#ff9396}
.dpl-ctx-step{display:flex;flex-direction:column;gap:7px;padding:4px 6px 6px;font-size:12.5px;color:var(--hud-fg2)}
.dpl-ctx-step p{margin:0;line-height:1.55}
.dpl-ctx-step ul{margin:0;padding-left:18px}
.dpl-ctx-step label{display:flex;flex-direction:column;gap:5px}
.dpl-ctx-step input{height:30px;padding:0 9px;border-radius:7px;border:1px solid var(--hud-line);background:rgba(0,0,0,.25);color:var(--hud-fg);font:inherit}
.dpl-ctx-btns{display:flex;gap:6px}
.dpl-ctx-btns button{height:28px;padding:0 12px;border-radius:7px;border:1px solid var(--hud-line);background:none;color:var(--hud-fg);font:inherit;font-size:12.5px;cursor:pointer}
.dpl-ctx-btns button.ok{background:var(--hud-gold-hi);border-color:transparent;color:#1b1d33;font-weight:700}
.dpl-ctx-btns button.bad{border-color:rgba(255,90,95,.6);color:#ff9396}
.dpl-ctx-btns button:disabled{opacity:.5;cursor:default}
.dpl-ctx-err{color:#ff9396!important}
.dpl-ctx-note{margin:4px 8px 2px;font-size:12px;color:var(--hud-fg3)}
/* 交谈 apart from flying there (Alerts.jsx, Finder.jsx: decision 76) */
.dpl-alert{position:relative}
.dpl-alert-talk{position:absolute;top:6px;right:6px}
.dpl-alert:not(.k-mod) .dpl-alert-main{padding-right:34px}
.dpl-fi-talk{flex:none;margin-left:2px}
/* the conversation window's portrait flies to the person (ChatWindows.jsx) */
.dpl-chat-pt{flex:none;display:inline-flex;padding:0;border:0;border-radius:50%;background:none;cursor:pointer}
.dpl-chat-pt:hover:not(:disabled){box-shadow:0 0 0 2px var(--hud-gold-hi)}
.dpl-chat-pt:disabled{cursor:default}
/* M5a: 查看模式 (I) 与 建造模式 (B) */
.dpl-mode-btn.on{background:linear-gradient(180deg,rgba(18,64,104,.94),rgba(12,35,68,.95));border-color:#5be7ff;color:#e8fbff;box-shadow:var(--hud-shadow),0 0 0 1px rgba(91,231,255,.4)}
.dpl-mode-btn.on svg{color:#6ef0ff}
.dpl-mode-btn.on .dpl-kbd{color:#c9f7ff;background:rgba(91,231,255,.16);box-shadow:inset 0 0 0 1px rgba(91,231,255,.45)}
.dpl-compact .dpl-topbar{gap:5px}
.dpl-compact .dpl-topbar-r{gap:5px}
.dpl-compact .dpl-res-i{padding:0 7px;gap:4px}
.dpl-compact .dpl-res-l,.dpl-compact .dpl-topbar-r .dpl-kbd,.dpl-compact .dpl-clock-p,.dpl-compact .dpl-clock > .dpl-chev{display:none}
.dpl-compact .dpl-new-btn,.dpl-compact .dpl-find-btn,.dpl-compact .dpl-clock{padding:0 8px;gap:4px;font-size:12px}
.dpl-bld{width:330px}
.dpl-bld-av{flex:none;width:36px;height:36px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#7fd6a5;
  background:radial-gradient(circle at 35% 30%,rgba(66,170,118,.32),rgba(13,18,54,.92));box-shadow:0 0 0 1px rgba(127,214,165,.55),0 2px 6px rgba(0,0,0,.35)}
.dpl-bld-hact{flex:none;display:flex;align-items:center;gap:2px}
.dpl-bld-bar{flex:none;margin:8px 12px 0;padding:8px 10px;border-radius:10px;border:1px solid var(--hud-line);background:rgba(255,255,255,.04);display:flex;align-items:center;gap:8px;justify-content:space-between}
.dpl-bld-bar.active{border-color:rgba(91,231,255,.45);background:rgba(91,231,255,.09)}
.dpl-bld-bar.ok{border-color:rgba(45,224,116,.6);background:rgba(45,224,116,.14)}
.dpl-bld-bar.bad{border-color:rgba(255,69,80,.65);background:rgba(255,69,80,.15)}
.dpl-bld-bar-t{display:flex;flex-direction:column;gap:2px;min-width:0}
.dpl-bld-bar-t b{font-size:12.5px;color:var(--hud-fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpl-bld-bar-t small{font-size:11px;color:var(--hud-fg2)}
.dpl-bld-bar.ok .dpl-bld-bar-t small{color:#9bffc6}
.dpl-bld-bar.bad .dpl-bld-bar-t small{color:#ff9ea4}
.dpl-bld-bar-b{display:flex;gap:4px;flex:none}
.dpl-bld-hints{display:flex;flex-wrap:wrap;gap:6px 10px;font-size:11.5px;color:var(--hud-fg2)}
.dpl-bld-hints span{display:inline-flex;align-items:center;gap:4px}
.dpl-bld-sel{flex:none;margin:8px 12px 0;padding:9px 10px;border-radius:10px;border:1px solid rgba(94,200,255,.45);background:rgba(94,200,255,.1);display:flex;flex-direction:column;gap:6px}
.dpl-bld-sel-h{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dpl-bld-sel-h b{font-size:13px;color:var(--hud-fg)}
.dpl-bld-sel-tag,.dpl-bld-type{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:600;background:rgba(91,231,255,.15);border:1px solid rgba(91,231,255,.35);color:#bdf5ff}
.dpl-bld-sel-sub{font-size:11px;color:var(--hud-fg2);line-height:1.4}
.dpl-bld-sel-act{display:flex;flex-wrap:wrap;gap:6px}
.dpl-bld-note{flex:none;margin:6px 12px 0;padding:6px 9px;border-radius:8px;font-size:11.5px;background:rgba(127,214,165,.12);border:1px solid rgba(127,214,165,.35);color:#bff2d4}
.dpl-bld-note.bad{background:rgba(255,90,95,.14);border-color:rgba(255,90,95,.45);color:#ff9fa4}
.dpl-bld-tools{flex:none;padding:8px 12px 6px;display:flex;flex-direction:column;gap:7px}
.dpl-bld-cats{display:flex;flex-wrap:wrap;gap:5px}
.dpl-bld-body{padding:4px 12px 14px}
.dpl-bld-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.dpl-bld-card.on{border-color:#2de074;box-shadow:0 0 0 1px rgba(45,224,116,.55),0 4px 14px rgba(45,224,116,.18)}
.dpl-bld-meta{display:flex;align-items:center;justify-content:space-between;gap:4px;width:100%}
.dpl-bld-price,.dpl-bld-price-tag{font-size:11px;font-weight:700;color:var(--hud-gold-hi);background:rgba(245,200,104,.13);border:1px solid rgba(245,200,104,.32);border-radius:999px;padding:1px 6px;white-space:nowrap}
.dpl-unit.building{max-width:520px}
.dpl-bld-dl{grid-template-columns:56px minmax(0,1fr) 56px minmax(0,1fr)}
.dpl-bld-id{font:11px/1.35 var(--dpl-mono);color:var(--hud-fg2);word-break:break-all;user-select:text}
.dpl-bld-ppl{grid-column:2 / -1;display:flex;flex-wrap:wrap;gap:5px;align-items:center}
/* ---- 新手引导 (Onboarding.jsx) ---- */
.dpl-tour-group{display:inline-flex;align-items:center;gap:8px}
.dpl-compact .dpl-tour-group{gap:5px}
.dpl-tour-layer{position:absolute;inset:0;z-index:9;pointer-events:none}
.dpl-tour-ring{position:absolute;border-radius:14px;border:2px solid var(--hud-gold-hi);
  background:rgba(243,216,146,.07);
  box-shadow:0 0 0 4px rgba(243,216,146,.16),0 0 22px rgba(243,216,146,.32);
  pointer-events:none;transition:left .18s ease,top .18s ease,width .18s ease,height .18s ease;
  animation:dpl-tour-pulse 2.2s ease-in-out infinite}
@keyframes dpl-tour-pulse{0%,100%{box-shadow:0 0 0 3px rgba(243,216,146,.16),0 0 18px rgba(243,216,146,.28)}50%{box-shadow:0 0 0 6px rgba(243,216,146,.08),0 0 26px rgba(243,216,146,.42)}}
.dpl-tour-card{position:absolute;padding:13px 15px 12px;border-radius:14px;border-color:rgba(243,216,146,.62);
  background:linear-gradient(180deg,rgba(32,38,90,.96),rgba(16,20,52,.97));
  box-shadow:0 14px 36px rgba(3,5,20,.65),0 0 0 1px rgba(243,216,146,.18);
  pointer-events:auto;transition:left .16s ease,top .16s ease}
.dpl-tour-card.side-bottom::after{opacity:0}
.dpl-tour-arrow{position:absolute;width:10px;height:10px;transform:rotate(45deg);pointer-events:none}
.dpl-tour-arrow.side-bottom{top:-6px;left:calc(var(--arrow-pos, 50%) - 5px);background:rgba(32,38,90,.98);
  border-left:1px solid rgba(243,216,146,.62);border-top:1px solid rgba(243,216,146,.62)}
.dpl-tour-arrow.side-top{bottom:-6px;left:calc(var(--arrow-pos, 50%) - 5px);background:rgba(16,20,52,.98);
  border-right:1px solid rgba(243,216,146,.62);border-bottom:1px solid rgba(243,216,146,.62)}
.dpl-tour-arrow.side-right{left:-6px;top:calc(var(--arrow-pos, 50%) - 5px);background:rgba(27,32,77,.98);
  border-left:1px solid rgba(243,216,146,.62);border-bottom:1px solid rgba(243,216,146,.62)}
.dpl-tour-arrow.side-left{right:-6px;top:calc(var(--arrow-pos, 50%) - 5px);background:rgba(27,32,77,.98);
  border-right:1px solid rgba(243,216,146,.62);border-top:1px solid rgba(243,216,146,.62)}
.dpl-tour-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.dpl-tour-badge{font-size:11px;font-weight:700;letter-spacing:.08em;color:var(--hud-gold-hi)}
.dpl-tour-dots{display:inline-flex;align-items:center;gap:4px}
.dpl-tour-dots i{display:block;width:5px;height:5px;border-radius:999px;background:rgba(188,195,228,.28);transition:width .16s ease,background-color .16s ease}
.dpl-tour-dots i.done{background:rgba(216,180,106,.55)}
.dpl-tour-dots i.on{width:14px;background:var(--hud-gold-hi)}
.dpl-tour-title{margin:0 0 5px;font-size:14.5px;font-weight:750;line-height:1.35;color:var(--hud-fg)}
.dpl-tour-body{margin:0;font-size:12.5px;line-height:1.6;color:var(--hud-fg2)}
.dpl-tour-body .dpl-kbd{vertical-align:1px;margin:0 1px}
.dpl-tour-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:11px;padding-top:9px;border-top:1px solid var(--hud-line-soft)}
.dpl-tour-skip{min-height:32px;padding:0 8px;margin-left:-8px;border:0;border-radius:8px;background:transparent;color:var(--hud-fg3);
  font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.dpl-tour-skip:hover{background:var(--hud-hover);color:var(--hud-fg2)}
.dpl-tour-acts{display:inline-flex;align-items:center;gap:6px}
.dpl-tour-acts .dpl-btn.small{min-height:32px;padding:0 11px}
@media (prefers-reduced-motion:reduce){.dpl-tour-ring{animation:none}}
`;
