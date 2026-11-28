// 「重启一次 DSH」: after an update DSH hot-reloads the planet's page at once but keeps the old host
// running until it restarts. Name what waits for the restart (src/shared/hostFeatures.js); the
// player can close the notice for this set of features.
import React, { useState } from "react";
import { HOST_FEATURE_NAMES, hostMissing } from "../shared/hostFeatures.js";
import { Btn, Icon } from "./ui.jsx";

export function HostRestartNotice({ rt }) {
  const missing = hostMissing(rt.blueprints?.host);
  const key = missing.join(",");
  const [closed, setClosed] = useState(null);
  if (!missing.length || closed === key) return null;
  return (
    <div className="dpl-host-old" role="status">
      <Icon name="warn" size={14} />
      <span>星球插件更新了，但 DSH 还在跑旧的后台。重启一次 DSH 才能用上：{missing.map((f) => HOST_FEATURE_NAMES[f] ?? f).join("、")}。</span>
      <Btn onClick={() => setClosed(key)}>知道了</Btn>
    </div>
  );
}
