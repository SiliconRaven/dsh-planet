# 星球 Mod API

## 宿主端 v1

DSH 插件可以通过 Cordis 服务 `dshPlanet` 给星球发通报、给会话小人挂徽章或气泡，也可以给工作区岛卡片加注记，还可以声明自己的星球（见[多星球](#多星球)）。

- **调用位置**：`dshPlanet` 是**宿主端（Node）服务**，只能在插件的宿主入口里通过 `ctx.inject(["dshPlanet"], ...)` 调用；客户端代码不能直接注入 `dshPlanet`，如需读取联动数据请走下方的客户端拉取接口 `/api/dsh-planet/mods/feed`。
- **版本承诺**：`dshPlanet.version` 固定为字符串 `"1"`，保证 v1 已有方法向后兼容；后续新增能力会列在 `dshPlanet.features` 数组里（例如 `"planets"`），插件应同时检查 `features` 或对应方法是否存在。
- 在宿主端安装或更新插件后，重启一次 DSH。

### 用户怎么管理联动插件

普通用户可以在星球右上角 **「设置 → Mod 管理」** 里查看所有向星球发过内容的插件，并逐个开关：

- 关掉一个插件后，它发出的通报和临时气泡会立刻清掉，关着时也不再接收新消息；
- 它挂上的徽章、岛注记以及声明的星球会被暂时隐藏（认领的岛回到本机星球），重新打开后会立刻恢复，无需重启 DSH。

### 在另一个插件里试用

把下面的代码放进插件的宿主入口。`ctx.inject` 让这段联动在星球服务就绪后运行。星球尚未安装时，插件的其他功能仍可正常加载。

```js
export const name = "build-watch";

export function apply(ctx) {
  ctx.inject(["dshPlanet"], ({ dshPlanet }) => {
    if (dshPlanet.version === "1") {
      dshPlanet.notify({ from: name, text: "构建监视已就绪", level: "good" });
    }
  });
}
```

每次调用都传自己的插件名作 `from`，例如 `build-watch` 或 `@org/build-watch`。绑定会话和工作区时，使用 DSH 提供的原始 `sessionId` 和 `workspaceId`。各方法同步返回布尔值。成功处理返回 `true`，无效内容、已关闭的来源或超出频率限制返回 `false`。

| 方法 | 用途与有效期 |
| --- | --- |
| `notify({ from, text, level?, workspaceId?, sessionId? })` | 发一条通报，正文最多 240 个字符，保留 1 小时。可附加跳转目标。 |
| `badge(sessionId, { from, key, icon?, text?, tone?, ttlMs? })` | 挂上或替换徽章。正文最多 8 个字符，默认旗帜图标。省略 `ttlMs` 时保留至清除，传入时最多 24 小时。 |
| `clearBadge(sessionId, from, key)` | 清除此来源在该会话的指定徽章。重复清除有效。 |
| `bubble(sessionId, { from, text, ttlMs? })` | 临时覆盖小人气泡，正文最多 30 个字符，默认 5 秒，最长 60 秒。 |
| `islandNote(workspaceId, { from, key, text, icon? })` | 给岛卡片添加或替换一行注记，最多 120 个字符，保留至清除。 |
| `clearIslandNote(workspaceId, from, key)` | 清除此来源在该工作区的指定注记。重复清除有效。 |
| `planet({ from, key, name, icon?, order?, claim })` | 声明或替换一颗星球，认领哪些岛放在上面。保留至清除。需要 `features` 含 `"planets"`，见[多星球](#多星球)。 |
| `clearPlanet(from, key)` | 清除此来源的指定星球，它认领的岛回到本机星球。重复清除有效。 |

`level` 和 `tone` 支持 `info`、`good`、`warn`，默认及未知值均取 `info`。图标清单为 `flag`、`check`、`warn`、`work`、`clock`、`bell`、`spark`、`gear`、`book`、`radio`。未识别的徽章图标取 `flag`，注记忽略未识别的图标。客户端按这些名字绘制。

正文是单行纯文本。宿主清理控制字符、双向文本控制符和首尾空白，连续空白折成一个空格，按 Unicode 码点截断。`from` 最长 128 个字符，`key` 最长 64，目标 ID 最长 200。有限数值的 `ttlMs` 向下取整，最小为 1 毫秒。每个来源在滚动的 60 秒内可处理 60 次调用，所有方法共用额度。

### 客户端拉取

`GET /api/dsh-planet/mods/feed?since=<cursor>` 返回如下 JSON。示例中一次轮询收到了通报、气泡和一份当前状态。

```json
{
  "cursor": 1700000000000001,
  "items": [
    { "seq": 1700000000000000, "kind": "notify", "from": "build-watch", "text": "构建成功", "level": "good", "workspaceId": "w1", "at": 1700000000000, "expiresAt": 1700003600000 },
    { "seq": 1700000000000001, "kind": "bubble", "from": "build-watch", "sessionId": "s1", "text": "测试通过", "at": 1700000000000, "expiresAt": 1700000005000 }
  ],
  "state": {
    "badges": { "s1": [{ "sessionId": "s1", "from": "build-watch", "key": "tests", "text": "通过", "tone": "good", "icon": "check", "at": 1700000000000, "expiresAt": null }] },
    "notes": { "w1": [{ "workspaceId": "w1", "from": "build-watch", "key": "ci", "text": "主分支通过", "at": 1700000000000, "expiresAt": null }] },
    "planets": [{ "from": "dsh-wsl", "key": "ubuntu", "name": "WSL · Ubuntu", "icon": null, "order": 0, "claim": { "workspaceIds": [], "posix": true, "pathPrefixes": [] }, "at": 1700000000000 }]
  }
}
```

首次省略 `since` 或传 `0`。以后原样回传上次收到的非负整数 `cursor`。事件按 `seq` 递增排列，只返回 `seq > since` 且仍有效的通报或气泡。即使 `items` 为空，也应保存本次的 `cursor`，并用完整的 `state` 替换本地徽章、注记和星球。旧宿主的 `state` 没有 `planets`，按空数组处理。徽章或注记有相同的目标、`from` 和 `key` 时，最新内容覆盖旧内容。`at` 和 `expiresAt` 均为 Unix 毫秒时间戳，`expiresAt: null` 表示没有定时过期。

宿主分别保留最新的 500 条事件、500 个徽章和 500 条注记，超量时淘汰各自最旧的一项。星球另有上限，见[多星球](#多星球)。过期内容从下一次响应起消失。重启宿主后，事件、状态及计数重新开始。

### 开关与统计

`GET /api/dsh-planet/mods` 列出发过内容或保存过开关的来源。

```json
{ "mods": [{ "name": "build-watch", "enabled": true, "lastSeenAt": 1700000000000, "counts": { "notify": 1, "bubble": 1, "badge": 1, "islandNote": 1, "planet": 0 } }] }
```

`counts` 按本次宿主运行期间成功处理的调用累计，清除也计入对应的徽章、注记或星球。有效调用即使被关闭或限流也会更新 `lastSeenAt`。仅有已保存开关且本次尚未出现的来源，该字段为 `null`。

向 `PUT /api/dsh-planet/mods` 发送 JSON `{"name":"build-watch","enabled":false}`。成功时返回更新后的 `{ "mods": [...] }`。关闭会立即移除该来源的事件（提示、气泡），关着时也不再接收；它的徽章、注记和星球只是藏起来（它认领的岛回到本机星球），关着时插件对它们的声明和清除照样记下，重新开启后立刻恢复，插件不用再声明一次。开关保存在 `~/.dsh/dsh-planet/mods.json`，沿用摘要的 `config.storeDir` 和 WSL 目录解析。非法参数返回 HTTP 400，设置写入失败返回 HTTP 500，并保留先前的开关和内容。

## 多星球

插件可以声明一颗自己的星球，并认领哪些岛放在上面。没被任何星球认领的岛留在本机星球（「本机」），漂流木筏和空岛也总在本机。存在插件的星球时，星球页左下角「回到全景」旁边出现切换星球的控件，每颗星球显示名字、岛数和在忙人数，有人等你回复（橙色）或出事（红色）时带角标。引擎一次只画一颗星球，星球大小按这颗星球上的岛算；大陆模式在每颗星球内部照常，各自记各自的地图。

小人管理、通报、找人和浮窗对话仍然覆盖全部星球。小人管理先列当前星球的岛，别的星球的岛带星球名的标签。点另一颗星球上的人、岛或通报时，星球先淡出切过去，再飞到目标。当前看的星球记在浏览器里，下次打开还是它；那颗星球暂时不在（声明它的插件关了，或 DSH 刚重启、插件还没重新声明）时显示本机，它回来后自动回到它。

### 判断宿主支不支持

`version` 仍是 `"1"`，判断 `=== "1"` 的插件照常工作。星球是后加的能力：`dshPlanet.features` 含 `"planets"`，或 `typeof dshPlanet.planet === "function"`。旧宿主上两者都没有，这时跳过星球即可，其他方法照常可用。星球插件更新后要重启一次 DSH，宿主端才有这两个方法；没重启时星球页顶部会提示「重启一次 DSH 才能用上：插件的星球」。

### 声明和清除

```js
dshPlanet.planet({ from, key, name, icon?, order?, claim })  // → true | false
dshPlanet.clearPlanet(from, key)                             // → true | false
```

| 字段 | 说明 |
| --- | --- |
| `from` | 自己的插件名，最长 128 个字符，同 v1。 |
| `key` | 这颗星球在本来源内的名字，最长 64 个字符。同一来源、同一 `key` 再次调用就是替换。 |
| `name` | 显示的名字，单行纯文本，最多 24 个字符（按码点截断）。必填。 |
| `icon` | 可选，取 v1 的图标清单，例如 `gear`、`radio`。不认识的值忽略，客户端画一个小地球。 |
| `order` | 可选的有限数字，默认 `0`，限制在 −1000 到 1000。越小越先认领。 |
| `claim` | 必填的纯数据对象，见下。 |

`claim` 的三个字段都可省略，任一条命中即认领：

- `workspaceIds: string[]`：按 DSH 的原始 `workspaceId` 认领工作区岛。每项最长 200 个字符，最多 200 项，空项和重复项去掉。
- `posix: boolean`：认领路径是 Linux 格式的岛，和星球原来判断 WSL 的规则一样：以 `/` 开头的路径，以及 `\\wsl$\…`、`\\wsl.localhost\…` 这样进 WSL 的 Windows 网络路径。默认 `false`。
- `pathPrefixes: string[]`：按文件夹前缀认领，命中这个文件夹本身或它里面的路径（按整段文件夹比较，`C:\work` 不认领 `C:\workshop`）。斜杠方向和多余的斜杠不影响比较；Windows 路径不分大小写，Linux 路径区分大小写；`\\wsl$\` 和 `\\wsl.localhost\` 视为同一处。每项最长 512 个字符，最多 32 项。

岛的路径是工作区的文件夹，或没有工作区的自动岛的工作目录。`claim` 什么也没认领也合法，星球照样出现，只是空的。

几颗星球都认领同一座岛时，按 `order` 从小到大、再按声明时间从早到晚，第一颗拿走。替换星球不改它的声明时间（feed 里的 `at`），也不改它在 `state.planets` 里的位置。

被插件星球认领的岛不再默认是雪岛（雪地原来用来区分 WSL 的岛，现在由星球区分），岛名旁也不再标「WSL」；玩家给岛改过的样子不受影响。星球被清除后，岛回到本机星球原来的位置，重新变回雪岛。

非法参数（缺 `from`、`key`、`name` 或 `claim`，`claim` 不是对象，`posix` 不是布尔值，`workspaceIds` 或 `pathPrefixes` 不是数组，`order` 不是有限数字）返回 `false`，不计入额度。每个来源最多 8 颗星球，总共最多 16 颗；超出时声明新星球返回 `false`，替换已有的星球不受影响。`planet` 和 `clearPlanet` 与 v1 的方法共用每个来源每分钟 60 次的额度，计入 `counts.planet`；来源被关闭时它们返回 `false`。

星球只在本次宿主运行期间有效，不写盘。DSH 重启后，`ctx.inject` 的回调会再跑一次，在那里重新声明即可。

### 例子：WSL 插件

声明一颗「WSL · Ubuntu」星球，把路径是 Linux 格式的岛都放过去。插件卸载时清掉它，岛回到本机星球。

```js
export const name = "dsh-wsl";

export function apply(ctx) {
  ctx.inject(["dshPlanet"], (ctx) => {
    const { dshPlanet } = ctx;
    // 旧宿主没有星球：跳过（通报、徽章等 v1 方法照常可用）
    if (typeof dshPlanet.planet !== "function") return;
    const ok = dshPlanet.planet({
      from: name,
      key: "ubuntu",
      name: "WSL · Ubuntu",
      icon: "gear",
      claim: { posix: true },
    });
    if (!ok) ctx.logger?.warn?.("[dsh-wsl] 没能声明星球：参数不对、来源被关掉或调用太频繁");
    ctx.effect(() => () => dshPlanet.clearPlanet(name, "ubuntu"));
  });
}
```

有几个发行版时，每个发行版一颗星球，用 `pathPrefixes` 按各自的网络路径认领，再用一颗 `order` 较大的星球兜底认领剩下的 Linux 路径（本机 DSH 里的 Linux 路径不带发行版名）：

```js
dshPlanet.planet({ from: name, key: "debian", name: "WSL · Debian", order: -1, claim: { pathPrefixes: ["\\\\wsl.localhost\\Debian"] } });
dshPlanet.planet({ from: name, key: "ubuntu", name: "WSL · Ubuntu", order: 0, claim: { posix: true } });
```

feed 的 `state.planets` 里会出现：

```json
{ "from": "dsh-wsl", "key": "ubuntu", "name": "WSL · Ubuntu", "icon": "gear", "order": 0, "claim": { "workspaceIds": [], "posix": true, "pathPrefixes": [] }, "at": 1700000000000 }
```

开发时可以用 `dev/harness.html?modPlanets=1` 看效果：假数据里 Linux 路径的岛会被一颗「WSL · Ubuntu」星球认领；`?modPlanets=2` 再加一颗按前缀认领的「WSL · Debian」；`&planet=dsh-wsl:ubuntu` 直接打开那颗星球。
