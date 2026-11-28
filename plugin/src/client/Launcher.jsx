// 总入口 (decision 63): a top-bar button listing every page of DSH's sidebar, DSH's own and other
// plugins' (launcher.js groups them; rt.pages is kept current by index.jsx). Picking one switches
// DSH to it (layout.selectPanel); the planet comes back from 星球 in the sidebar. Below the pages,
// the planet's own settings: 省电 (power.js), notices (notify.jsx) and Mod 管理 (decision 64:
// GET/PUT /api/dsh-planet/mods, one switch per plugin that has sent something).
import React, { useEffect, useState } from "react";
import { POWER_MODES } from "./power.js";
import { noticeSettings, setNoticeSettings } from "./notify.jsx";
import { ago } from "../shared/rules.js";
import { hud, setHud } from "./hudStore.js";
import { Popover } from "./Popover.jsx";
import { Btn, Icon } from "./ui.jsx";
import { SETTING_LIMITS, planetSettings, setPlanetSettings } from "./settings.js";
import { SummarySwitch } from "./SummarySwitch.jsx";
import { MAX_OPEN as MAX_CHATS } from "./chatWindows.js";
import { parseTokenMultiplier, WALLET_MULTIPLIER } from "./wallet.js";
import { openOnboarding } from "./onboarding.js";
import { WALLET_SETTINGS } from "./features.js";
import { DEFAULT_NAME_POOL, NAME_MAX, NAME_POOL_MAX, parseNameList } from "../shared/names.js";

const GRID = "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z";

function GridIcon({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden="true">
      <path d={GRID} />
    </svg>
  );
}

/** A page's own icon (its sidebar component), or a plain square when it needs more than { size }. */
class PageIcon extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { /* the plain icon is drawn instead */ }
  render() {
    const { Comp } = this.props;
    if (!Comp || this.state.failed) return <GridIcon size={15} />;
    return <span className="dpl-pg-ic" aria-hidden="true"><Comp size={15} active={false} /></span>;
  }
}

export function LauncherButton({ rt, tight }) {
  const open = hud(rt).pop === "launcher";
  return (
    <span className="dpl-popw" data-pop="launcher">
      <button type="button" className="dpl-hud dpl-panel dpl-new-btn" aria-haspopup="dialog" aria-expanded={open}
        aria-label="总入口" title="总入口：DSH 的其他页面和别的插件" onClick={() => setHud(rt, { pop: open ? null : "launcher" })}>
        <GridIcon size={15} />
        {tight ? null : <span>入口</span>}
      </button>
      {open ? (
        <Popover rt={rt} id="launcher" className="dpl-pop-new" label="总入口">
          <LauncherMenu rt={rt} />
        </Popover>
      ) : null}
    </span>
  );
}

function LauncherMenu({ rt }) {
  const [step, setStep] = useState("menu");
  if (step === "mods") return <ModsStep rt={rt} onBack={() => setStep("menu")} />;
  const pages = rt.pages ?? { own: [], others: [] };
  const go = (id) => {
    setHud(rt, { pop: null });
    rt.log?.("launcher", { page: id });
    rt.stayUntil = 0;
    try { rt.ctx?.layout?.selectPanel(id); } catch (err) { rt.fail?.("launcher", err); rt.emit?.(); }
  };
  return (
    <>
      <div className="dpl-pop-h">总入口</div>
      <div className="dpl-menu" role="menu" aria-label="DSH 自带">
        <div className="dpl-menu-k">DSH 自带</div>
        <button type="button" role="menuitem" autoFocus onClick={() => go(null)}>
          <Icon name="talk" size={15} />
          <span>对话页</span>
          <small>DSH 原来的对话界面</small>
        </button>
        {pages.own.map((p) => (
          <button key={p.id} type="button" role="menuitem" onClick={() => go(p.id)}>
            <PageIcon Comp={p.Icon} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>
      <div className="dpl-menu" role="menu" aria-label="其他插件">
        <div className="dpl-menu-k">其他插件</div>
        {pages.others.length ? pages.others.map((p) => (
          <button key={p.id} type="button" role="menuitem" onClick={() => go(p.id)}>
            <PageIcon Comp={p.Icon} />
            <span>{p.label}</span>
          </button>
        )) : <p className="dpl-menu-none">别的插件没有自己的页面</p>}
      </div>
      <p className="dpl-menu-none">星球的设置在右上角的齿轮里。</p>
    </>
  );
}

/** ⚙ 设置: the planet's own settings (省电, notices, presets, windows) and Mod 管理, in one place. */
export function SettingsButton({ rt, tight }) {
  const open = hud(rt).pop === "settings";
  return (
    <span className="dpl-popw" data-pop="settings">
      <button type="button" className="dpl-hud dpl-panel dpl-new-btn" data-tour="settings" aria-haspopup="dialog" aria-expanded={open}
        aria-label="星球设置" title="星球设置：省电、提示、预设、居民名单、窗口、Mod 管理" onClick={() => setHud(rt, { pop: open ? null : "settings" })}>
        <Icon name="gear" size={15} />
        {tight ? null : <span>设置</span>}
      </button>
      {open ? (
        <Popover rt={rt} id="settings" className="dpl-pop-new" label="星球设置">
          <SettingsMenu rt={rt} />
        </Popover>
      ) : null}
    </span>
  );
}

function SettingsMenu({ rt }) {
  const [step, setStep] = useState("menu");
  if (step === "mods") return <ModsStep rt={rt} onBack={() => setStep("menu")} />;
  if (step === "names") return <NamesStep rt={rt} onBack={() => setStep("menu")} />;
  return <Settings rt={rt} onMods={() => setStep("mods")} onNames={() => setStep("names")} />;
}

function Settings({ rt, onMods, onNames }) {
  const [n, setN] = useState(() => noticeSettings());
  const flip = (k) => setN(setNoticeSettings({ [k]: !n[k] }));
  const [ps, setPs] = useState(() => rt.settings ?? planetSettings());
  const savePs = (patch) => {
    const next = rt.setSettings ? rt.setSettings(patch) : setPlanetSettings(patch);
    setPs(next);
  };
  const mods = rt.mods ?? {};
  const limit = rt.chatLimit ?? MAX_CHATS;
  return (
    <div className="dpl-menu dpl-set" aria-label="星球设置">
      <div className="dpl-pop-h">星球设置</div>
      <div className="dpl-set-row" role="radiogroup" aria-label="省电">
        <span className="dpl-set-l" title="自动：在动时满帧，静止时 20 帧，拔电时按省电；流畅：一直这样；省电：在动 30 帧，静止 8 帧。窗口盖住星球时都不画。">省电</span>
        <span className="dpl-set-seg">
          {POWER_MODES.map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={rt.powerMode === k} onClick={() => rt.setPowerMode(k)}>{l}</button>
          ))}
        </span>
      </div>
      <label className="dpl-set-chk"><input type="checkbox" checked={n.toast} onChange={() => flip("toast")} />在别的页面时弹提示（请示、提问、交差）</label>
      <label className="dpl-set-chk"><input type="checkbox" checked={n.system} onChange={() => flip("system")} />DSH 在后台时发系统通知</label>
      <label className="dpl-set-chk"><input type="checkbox" checked={ps.autoPreset} onChange={() => savePs({ autoPreset: !ps.autoPreset })} />AI 改好的岛，点「采用」时顺手存成预设</label>
      <SummarySwitch rt={rt} />
      {/* 星球布局 (continentMode.js): the same projects as islands or on continents; the planet is drawn again */}
      <div className="dpl-set-row" role="radiogroup" aria-label="星球布局">
        <span className="dpl-set-l" style={WIDE} title="群岛：每个项目一座岛；大陆（实验功能）：相关的项目拼成大陆，每个项目是其中一个区。两种布局共用同样的成长、风格和小人，切换不丢东西。">星球布局</span>
        <span className="dpl-set-seg">
          {LAYOUTS.map(([k, l, exp]) => (
            <button key={k} type="button" role="radio" aria-checked={(ps.planetLayout ?? "islands") === k} onClick={() => savePs({ planetLayout: k })}>
              {l}{exp ? <span className="dpl-exp-tag">实验</span> : null}
            </button>
          ))}
        </span>
      </div>
      {ps.planetLayout === "continent" ? (
        <div className="dpl-set-row" role="radiogroup" aria-label="大陆上限">
          <span className="dpl-set-l" style={WIDE} title="星球上最多几块大陆。同一个父文件夹的项目先拼在一起，多出来的按相关度合并。改了上限会重新分一次。">大陆上限</span>
          <span className="dpl-set-seg">
            {CAPS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={ps.continentCap === k} onClick={() => savePs({ continentCap: k })}>{k}</button>
            ))}
          </span>
        </div>
      ) : null}
      <div className="dpl-set-row" role="radiogroup" aria-label="同时开几个交谈窗口">
        <span className="dpl-set-l" title="同时浮着的交谈窗口最多几个；多了最久没看的那个收起来">窗口</span>
        <span className="dpl-set-seg">
          {[1, 2, 3, 4].filter((k) => k <= MAX_CHATS).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={limit === k} onClick={() => { rt.setChatLimit?.(k); rt.emit?.(); }}>{k} 个</button>
          ))}
        </span>
      </div>
      {WALLET_SETTINGS && rt.wallet && rt.updateWalletSettings ? <WalletSettings rt={rt} /> : null}
      <div className="dpl-set-sep" />
      <label className="dpl-set-num" title="子代理闲置超过这么多分钟没被用到，就摘下铁碗变成自由人「大肥鱼」到处逛（默认 30 分钟）">
        <span className="dpl-set-nl">子代理变自由人</span>
        <span className="dpl-set-ni">
          <input type="number" min={SETTING_LIMITS.freeAgentAfterMin.min} max={SETTING_LIMITS.freeAgentAfterMin.max} step={1}
            aria-label="子代理多久没被用到变成自由人（分钟）" value={ps.freeAgentAfterMin}
            onChange={(e) => { const v = e.target.value; if (v !== "") savePs({ freeAgentAfterMin: Number(v) }); }} />
          <small>分钟</small>
        </span>
      </label>
      <label className="dpl-set-num" title="世界上同时最多有几条自由人「大肥鱼」在逛（默认 8 条；设 0 关掉，闲了很久的子代理就回家待着不出来）">
        <span className="dpl-set-nl">自由人最多几条</span>
        <span className="dpl-set-ni">
          <input type="number" min={SETTING_LIMITS.maxFreeAgents.min} max={SETTING_LIMITS.maxFreeAgents.max} step={1}
            aria-label="自由人最多几条（0 为关掉）" value={ps.maxFreeAgents}
            onChange={(e) => { const v = e.target.value; if (v !== "") savePs({ maxFreeAgents: Number(v) }); }} />
          <small>{ps.maxFreeAgents === 0 ? "已关" : "条"}</small>
        </span>
      </label>
      <label className="dpl-set-num" title="外面人不够这么多时，从很久没动待在家里的居民中轮流叫人出来走走（默认 4 人；设 0 关掉）">
        <span className="dpl-set-nl">外面至少几个人</span>
        <span className="dpl-set-ni">
          <input type="number" min={SETTING_LIMITS.minOutdoor.min} max={SETTING_LIMITS.minOutdoor.max} step={1}
            aria-label="外面至少几个人（0 为关）" value={ps.minOutdoor}
            onChange={(e) => { const v = e.target.value; if (v !== "") savePs({ minOutdoor: Number(v) }); }} />
          <small>{ps.minOutdoor === 0 ? "已关" : "人"}</small>
        </span>
      </label>
      <div className="dpl-set-sep" />
      <button type="button" role="menuitem" onClick={onNames}>
        <Icon name="people" size={15} />
        <span>居民名单</span>
        <small>{rt.customNamePool ? `自定义（${rt.customNamePool.names.length} 个）` : `默认（${DEFAULT_NAME_POOL.length} 个）`}</small>
      </button>
      <button type="button" role="menuitem" onClick={() => openOnboarding(rt)}>
        <Icon name="compass" size={15} />
        <span>重新看新手引导</span>
        <small>6 步快速了解星球</small>
      </button>
      <button type="button" role="menuitem" onClick={() => { setHud(rt, { pop: null, keys: true }); }}>
        <Icon name="keys" size={15} />
        <span>快捷键</span>
        <small>星球上能用的按键</small>
      </button>
      <button type="button" role="menuitem" onClick={onMods}>
        <Icon name="gear" size={15} />
        <span>Mod 管理</span>
        <small>{mods.status === "restart" ? "重启 DSH 后可用" : "别的插件往星球发的东西"}</small>
      </button>
    </div>
  );
}

function WalletSettings({ rt }) {
  const { wallet } = rt;
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState({});
  const [errors, setErrors] = useState({});
  const setError = (field, message) => setErrors((state) => ({ ...state, [field]: message }));
  async function save(field, value) {
    setError(field, "");
    setSaving((state) => ({ ...state, [field]: true }));
    const result = await rt.updateWalletSettings({ [field]: value });
    setSaving((state) => ({ ...state, [field]: false }));
    if (!result.ok) setError(field, result.error);
    else if (field === "multiplier") setDraft(null);
  }
  const commitMultiplier = () => {
    if (draft === null || saving.multiplier) return;
    const value = parseTokenMultiplier(draft);
    if (value === null) return setError("multiplier", "请输入 0.001 到 1000 之间的倍率。");
    if (value === wallet.multiplier) return setDraft(null);
    void save("multiplier", value);
  };
  return (
    <div data-wallet-settings>
      <div className="dpl-set-sep" />
      <label className="dpl-set-num">
        <span className="dpl-set-nl">Token 倍率</span>
        <span className="dpl-set-ni">
          <input type="number" min={WALLET_MULTIPLIER.min} max={WALLET_MULTIPLIER.max} step="any"
            aria-label="Token 倍率" aria-invalid={draft !== null && Boolean(errors.multiplier) && parseTokenMultiplier(draft) === null}
            value={draft ?? String(wallet.multiplier)} disabled={Boolean(saving.multiplier)}
            onChange={(event) => { setDraft(event.target.value); setError("multiplier", ""); }}
            onBlur={commitMultiplier}
            onKeyDown={(event) => {
              if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
            }} />
          <small>倍</small>
        </span>
      </label>
      <label className="dpl-set-chk">
        <input type="checkbox" aria-label="无限 Token" checked={wallet.infinite} disabled={Boolean(saving.infinite)}
          onChange={(event) => { void save("infinite", event.target.checked); }} />
        无限 Token
      </label>
      {errors.multiplier || errors.infinite ? (
        <p className="dpl-wallet-setting-error" role="status">{[errors.multiplier, errors.infinite].filter(Boolean).join(" ")}</p>
      ) : null}
    </div>
  );
}

const LAYOUTS = [["islands", "群岛", false], ["continent", "大陆", true]];
const CAPS = [1, 2, 3, 4, 6, 8];
const WIDE = { width: "auto", whiteSpace: "nowrap" };

const COUNT_WORDS = [["notify", "通报"], ["badge", "徽章"], ["bubble", "气泡"], ["islandNote", "注记"]];

const SAMPLE_NAME_LIST = [
  "# DSH 星球居民名单示例（以 # 开头的行会被忽略）",
  "# 每行一个名字，也可以用逗号分隔；每个名字 1–12 个字",
  "林深",
  "苏晴",
  "陆禾",
  "艾丽丝",
  "奥利弗",
  "克拉拉",
  "",
].join("\n");

function downloadSampleNames() {
  const blob = new Blob([SAMPLE_NAME_LIST], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "dsh-planet-names.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 居民名单: upload a custom .txt/.csv/.json name list, reassign existing residents, or restore defaults. */
function NamesStep({ rt, onBack }) {
  const [reassign, setReassign] = useState(true);
  const [note, setNote] = useState(null); // { ok, text }
  const custom = rt.customNamePool ?? null;
  const activeList = custom ? custom.names : DEFAULT_NAME_POOL;
  const preview = activeList.slice(0, 12).join("、") + (activeList.length > 12 ? "…" : "");

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 512 * 1024) {
      setNote({ ok: false, text: "文件太大了（请控制在 512 KB 以内）" });
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseNameList(text);
      if (!parsed.ok) {
        setNote({ ok: false, text: parsed.error });
        return;
      }
      const r = rt.setCustomNamePool?.(parsed.names, { label: file.name, reassign });
      if (!r?.ok) {
        setNote({ ok: false, text: r?.error ?? "保存名单失败" });
        return;
      }
      const extra = [];
      if (parsed.skipped) extra.push(`跳过 ${parsed.skipped} 个重复或无效项`);
      if (parsed.truncated) extra.push(`最多保留 ${NAME_POOL_MAX} 个`);
      setNote({
        ok: true,
        text: `已载入「${file.name}」，共 ${parsed.names.length} 个名字${extra.length ? `（${extra.join("，")}）` : ""}${reassign ? "，已重新分配" : ""}`,
      });
    } catch (err) {
      setNote({ ok: false, text: `读取文件失败：${String(err?.message ?? err)}` });
    }
  };

  const restoreDefault = () => {
    rt.clearCustomNamePool?.({ reassign });
    setNote({ ok: true, text: `已恢复默认名单${reassign ? "，并重新分配名字" : ""}` });
  };

  const reroll = () => {
    rt.reassignAllNames?.();
    setNote({ ok: true, text: "已按当前名单重新分配所有居民名字" });
  };

  return (
    <>
      <div className="dpl-pop-hr">
        <button type="button" className="dpl-icon-btn small" aria-label="返回" title="返回" onClick={onBack}><Icon name="back" size={14} /></button>
        <div className="dpl-pop-h">居民名单</div>
      </div>
      <div className="dpl-names">
        <div className="dpl-names-card">
          <div className="dpl-names-top">
            <b>{custom ? custom.label : "默认名单"}</b>
            <span>{activeList.length} 个</span>
          </div>
          <p className="dpl-names-sub">{custom ? "自定义上传名单" : "常见东方 / 西方名字"}</p>
          <p className="dpl-names-prev">{preview}</p>
        </div>
        <div className="dpl-names-acts">
          <label className="dpl-btn primary small dpl-file" title="上传 .txt / .csv / .json 名字列表">
            <Icon name="folder" size={13} />上传名单文件
            <input type="file" accept=".txt,.csv,.json,text/plain,application/json" aria-label="上传自定义居民名单" onChange={onFile} />
          </label>
          <Btn kind="small" title="按当前生效的名单重新给所有小人起名" onClick={reroll}>
            <Icon name="reset" size={13} />重新分配
          </Btn>
          {custom ? (
            <Btn kind="small" title="删掉自定义名单，换回默认的常见东方 / 西方名字" onClick={restoreDefault}>
              恢复默认
            </Btn>
          ) : null}
        </div>
        <label className="dpl-set-chk dpl-names-chk">
          <input type="checkbox" checked={reassign} onChange={(e) => setReassign(e.target.checked)} />
          上传或恢复后，立即给现有小人换新名字
        </label>
        {note ? (
          <p className={`dpl-names-msg${note.ok ? " ok" : " bad"}`} role={note.ok ? "status" : "alert"}>{note.text}</p>
        ) : null}
        <p className="dpl-mods-note">
          支持 <code>.txt</code> / <code>.csv</code> / <code>.json</code>：每行一个名字，或用逗号分隔；也支持 JSON 数组。每个名字 1–{NAME_MAX} 个字，最多 {NAME_POOL_MAX} 个。
          {" "}
          <button type="button" className="dpl-link" onClick={downloadSampleNames}>下载示例</button>
        </p>
      </div>
    </>
  );
}

/** Mod 管理: every plugin that has sent something to the planet, with a switch. */
function ModsStep({ rt, onBack }) {
  const [list, setList] = useState(null); // null = loading
  const [err, setErr] = useState(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/dsh-planet/mods", { credentials: "same-origin" }).then(async (res) => {
      if (stop) return;
      if (res.status === 404) { setErr("restart"); return; }
      if (!res.ok) { setErr(`读不到（${res.status}）`); return; }
      const body = await res.json();
      if (!stop) setList(Array.isArray(body?.mods) ? body.mods : []);
    }, () => { if (!stop) setErr("读不到"); });
    return () => { stop = true; };
  }, []);
  const toggle = async (m) => {
    try {
      const res = await fetch("/api/dsh-planet/mods", {
        method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: m.name, enabled: !m.enabled }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      setList(Array.isArray(body?.mods) ? body.mods : []);
      rt.log?.("mod-switch", { on: !m.enabled });
    } catch (e) {
      setErr(`没改成：${String(e?.message ?? e)}`);
    }
  };
  return (
    <>
      <div className="dpl-pop-hr">
        <button type="button" className="dpl-icon-btn small" aria-label="返回" title="返回" onClick={onBack}><Icon name="back" size={14} /></button>
        <div className="dpl-pop-h">Mod 管理</div>
      </div>
      <div className="dpl-mods">
        {err === "restart" ? <p className="dpl-menu-none">Mod 接口是新装的后台部分，重启一次 DSH 后才能用。</p>
          : err ? <p className="dpl-menu-none">{err}</p>
          : list === null ? <p className="dpl-menu-none">读取中…</p>
          : !list.length ? <p className="dpl-menu-none">还没有插件给星球发过东西。写法见 docs/mod-api.md。</p>
          : list.map((m) => {
            const counts = COUNT_WORDS.map(([k, w]) => (m.counts?.[k] ? `${w} ${m.counts[k]}` : null)).filter(Boolean).join(" · ");
            return (
              <label key={m.name} className="dpl-mod">
                <input type="checkbox" checked={m.enabled} onChange={() => toggle(m)} />
                <span className="dpl-mod-m">
                  <b>{m.name}</b>
                  <small>{[m.lastSeenAt ? `上次 ${ago(Date.now() - m.lastSeenAt)}` : "这次还没发过", counts].filter(Boolean).join(" · ")}</small>
                </span>
              </label>
            );
          })}
        <p className="dpl-mods-note">关掉一个插件，它的通报和气泡会清掉，关着时也不再显示；它的徽章、注记和星球先藏起来，再打开就回来。</p>
      </div>
    </>
  );
}
