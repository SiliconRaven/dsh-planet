# dsh-planet · DSH 星球

把 DeepSeek Harness（DSH）画成一颗可以玩的小星球：**一座岛是一个项目，一个小人是一个对话。** 打开就能看出哪里在忙、谁在等你；可以直接批准、跳去对话，也可以把岛当成一座小城来经营和改造。

![DSH 星球全景](https://raw.githubusercontent.com/SiliconRaven/dsh-planet/main/docs/media/hero.jpg)

## 截图预览

| 大岛近景（密集热闹 · 樱花和风町） | 小人超近景（动作、子代理与气泡） |
| --- | --- |
| ![大岛近景](https://raw.githubusercontent.com/SiliconRaven/dsh-planet/main/docs/media/island.jpg) | ![小人超近景](https://raw.githubusercontent.com/SiliconRaven/dsh-planet/main/docs/media/closeup.jpg) |
| **小岛近景（人少宁静 · Lv.1 营地）** | **夜景近景（霓虹都市）** |
| ![小岛近景](https://raw.githubusercontent.com/SiliconRaven/dsh-planet/main/docs/media/small-island.jpg) | ![夜景近景](https://raw.githubusercontent.com/SiliconRaven/dsh-planet/main/docs/media/night.jpg) |
| **夜景远景（星球夜色）** | **大陆模式（实验 · 多项目连片）** |
| ![夜景远景](https://raw.githubusercontent.com/SiliconRaven/dsh-planet/main/docs/media/night-overview.jpg) | ![大陆模式](https://raw.githubusercontent.com/SiliconRaven/dsh-planet/main/docs/media/continent.jpg) |

| 自定义改造面板（预设与成长预览 · 江南水乡） |
| --- |
| ![自定义改造面板](https://raw.githubusercontent.com/SiliconRaven/dsh-planet/main/docs/media/customize.jpg) |

## 能做什么

**看清 DSH 在干什么**
- 每个工作区一座岛；不属于工作区的对话（比如 WSL 里开的）按目录自动分岛，零散的老对话坐「漂流木筏」。
- 每个对话一个小人，头上的气泡写着他在干什么：改文件敲锤子、看文件读书、搜索举放大镜、跑命令打字、派子代理挥手……小人默认分配常见的东方 / 西方名字，也可以在「设置 → 居民名单」上传自己的名字列表（`.txt` / `.csv` / `.json`）或点击单独改名。
- 请示、有话问你、交差、出事会出现在右上角的通报里，可以直接「准了 / 不准」或打开对话；对话也能开成星球上的浮窗（最多 4 个）。
- 子代理戴着不锈钢盆跟在主代理身边；用完闲久了会变成到处逛的自由人「大肥鱼」。
- 昼夜跟本地时间走，夜里窗户和路灯会亮。

**岛会长大**
- 对话写得越多（输出 token），岛的等级越高（营地 → 城市，共 6 级），解锁更多建筑；项目越大，岛越大；对话越多，房子越多。
- 11 种建筑风格、多种地貌和配色，12 个内置预设；也可以把自己的岛存成预设、导出分享。
- 设置里可以切换「群岛」和「大陆」两种星球布局（大陆模式标有「实验」标签，属实验功能）。

**自己动手改**
- **自定义**：预设（一整套设计好的风格、形状、街道与海岸）、配色与发展（自动成长 / 手动定级 / 岛大小调节 + 1–6 级成长预览滑杆）、模型库（支持多选批量导出与批量删除）、让 AI 改、版本（最近 50 版，随时回到某一版）。
- **查看（I）**：点任何建筑看详情。自定义的改动可以 Ctrl+Z 撤销。
- **自由视角**：右键 / 中键拖动或 WASD 平移，Q/E 转、R/F 抬低，滚轮缩放。

**让 AI 改岛**
- 在岛的「自定义 → 让 AI 改」里写下想法，会直接在星球里打开一个浮动对话窗（也可以在任意 DSH 对话里输入 `/planet 想要的样子`）。AI 会一步步写出草稿并在星球上实时预览；即使关掉岛卡片和自定义面板，屏幕上方中央也会浮出草稿操作条，随时可以「采用 / 看原样 / 丢弃」。丢弃草稿时如果这次新造了模型，会弹出清理确认框让你勾选是否一并删除。
- 支持**两层 AI 建岛**（9 篇内置教程：默认层 + `expert` 专家层）与**参数化建筑套件**（`kind: "building"`，声明式一键生成贴地、带可开合真门扇与夜亮窗的建筑）：默认层支持地面与风格解耦、住宅模型池、无扣额试算（`dryRun`）与步间地图对比（`mapDiff`）；专家层开放数据化街区模板、单地块控制与岛内自画道路/河道桥梁。
- AI 能拿到包含真实分区地块尺寸的文字地图和两级质量检查（硬错误 / 软提醒）；能看图的模型还能通过后台无头 Chrome / Edge 拿到单模型四视图（附 36 mm 小人比例尺）以及带小人比例参照的自由 3D 机位、街道近景、特写和夜景截图（只有岛，没有界面）。自制积木模型支持 `window` 夜亮窗、`wedge`/`gable`/`arch`/`extrude` 形状、原地更新与废稿清理。

**Token 钱包**：顶栏显示你在 DSH 里用掉的全部 token（输入、输出、缓存读写，从历史累计）。它不影响岛的成长。

## 安装

需要 DSH 桌面版 0.2.2（`>=0.2.2-rc.5`）。安装完成后重启 DSH，侧栏就会多一个「星球」。

### 方式一：通过 npm 安装（推荐）

在 DSH 左侧 **「插件 → 安装」** 里输入 `dsh-planet`（如需指定版本填 `dsh-planet@0.2.0`），或使用命令行：

```bash
dsh plugin --profile <profile> add dsh-planet
```

### 方式二：通过 GitHub Release `.tgz` 链接安装

在 DSH 左侧 **「插件 → 安装」** 里直接粘贴最新 Release 压缩包链接：

```text
https://github.com/SiliconRaven/dsh-planet/releases/latest/download/dsh-planet.tgz
```

也可以到 [Releases](https://github.com/SiliconRaven/dsh-planet/releases) 页面复制指定版本的 `dsh-planet-<版本>.tgz` 链接。

> **注意**：不要直接粘贴 GitHub 仓库首页地址（`https://github.com/SiliconRaven/dsh-planet`）——插件包位于 `plugin/` 子目录且源码仓库不含预编译产物，直接填仓库地址会提示 `declares no dsh.bundle`。

### 方式三：从源码安装（开发）

```powershell
git clone https://github.com/SiliconRaven/dsh-planet.git
cd dsh-planet/plugin
npm install
node tools/build.mjs --release           # 生成 lib/
node tools/dev-install.mjs install .     # 链接进 DSH 的桌面配置（会备份改动的文件）
```

卸载源码链接：`node tools/dev-install.mjs uninstall .`，再重启 DSH。

### 如何更新（数据不丢失）

- DSH 内更新插件需先卸载旧版，再通过 npm 包名或 `.tgz` 链接安装新版并重启 DSH（源码安装时拉取代码后重新 `--release`，改到宿主部分时星球顶部会提示「重启一次 DSH」）。
- 所有自制模型、岛屿蓝图、草稿与预设都独立保存在 `~/.dsh/dsh-planet/`，卸载重装**不会丢失**任何已建好的模型和岛屿。

## 自己做小人（自定义模型与动作）

左下角「小人」菜单可以随时切换小人模型和动作集。想用自己的角色模型或动作集时，把文件夹放到本机：

```text
~/.dsh/dsh-planet/packs/<id>/
```

刷新星球页即可在菜单里选中。模型采用 `chibi-rig-1` 分件骨架（`pack.json` + `model.glb` + 可选 `preview.png`），动作集使用 `anims.json` 且与模型解耦。完整格式、坐标单位与材质说明见 [docs/character-packs.md](docs/character-packs.md)（已随插件包附带）。

## 和其他插件配合（Mod 联动）

- **对普通用户**：在右上角 **「设置 → Mod 管理」** 里，可以看到所有向星球发过消息的插件，并逐个开关。关掉后它的通报与气泡会立刻清除，徽章、岛注记与声明的星球会先藏起来，重新打开后自动恢复。
- **对插件作者**：`dsh-planet` 在**宿主端**提供 Cordis 服务 `dshPlanet`（通过 `ctx.inject(["dshPlanet"], ...)` 接入，星球没装时你的插件照常加载）。可以给星球发通报、给小人挂徽章或临时气泡、给岛加注记，或声明一颗独立星球来认领指定工作区 / 路径的岛（例如 WSL 插件把 Linux 路径的岛放到单独的星球上）。`version` 固定为 `"1"`，新能力通过 `features` 声明。完整接口与示例见随包附带的 [docs/mod-api.md](docs/mod-api.md)。

## 性能与画质

- **7 档自动画质**：引擎会根据帧耗时自动在 `full` → `no-bloom` → `dpr-1.5` → `dpr-1` → `lean` → `lite` → `low` 之间调档。
  - 在核显或性能较弱的显卡上，会自动降到 `lite`（简化地表着色、隔帧更新阴影）或 `low`（3/4 渲染分辨率、省略建筑描边但保留小人描边）；检测到软件渲染器时会直接从最低档起步。
  - 每次自动稳定下来的档位会按当前显卡记住，下次打开不再从头卡着降档；帧时间富余时仍会自动回升。
- **省电模式**：在右上角 **「设置 → 省电」** 可选「自动 / 流畅 / 省电」。自动模式下画面静止时自动降到 20 帧、拔电时按省电策略；省电模式下移动 30 帧、静止 8 帧。无论哪种模式，当浮窗或侧栏把星球盖住超过 90% 时都会完全暂停绘制。
- **首次打开着色器编译**：第一次打开星球或首次切换画质档位时，浏览器需要编译 WebGL 着色器，可能需要等待几秒，编译完成并缓存后会流畅很多。

## 常见问题

- **顶部提示「重启一次 DSH」是什么意思？**
  插件更新了宿主端功能（如多星球、蓝图、钱包或新路由），界面热重载了但 DSH 后台仍在运行旧版宿主代码。完整重启一次 DSH 即可消除提示；未重启前，可能引起数据丢失的操作会被安全跳过。
- **星球刚打开前几秒是空白的？**
  星球页按需加载 3D 引擎、编译 WebGL 着色器并分帧建造各座岛屿，通常等待几秒即会显示。如果长时间黑屏或空白，请按 `Alt+D` 查看加载状态与 WebGL 报错。
- **如何查看状态或反馈问题？**
  在星球页按 **`Alt+D`** 可以打开调试面板，查看当前显卡、画质档位、帧率与最近事件日志。如果页面触发崩溃保护页，直接点击复制报错信息并提交到 GitHub Issues 即可。

## 隐私

- **读了什么**：DSH 本地的会话事件，用来知道每个对话的状态、在用什么工具、改了哪些文件名；会话里 usage 的数字（Token 钱包）；项目文件夹的文件数（决定岛的大小）。插件不读你的凭证。
- **写在哪里**：都在本机的 `~/.dsh/dsh-planet/`（蓝图、预设、模型、摘要、钱包、Mod 开关），界面偏好与自定义居民名单存在浏览器本地存储。
- **会发给模型的**：
  - 一句话摘要：默认只用规则摘要（工具名、文件名），不调用模型。在设置里打开「用 AI 写一句话摘要」后，DeepSeek 的小模型会给每一轮对话写一句摘要，这时会把这一轮的片段发给模型、花少量 token。
  - 让 AI 改岛时：AI 会读到岛的蓝图、文字地图，能看图的模型还会收到这座岛的截图。截图里只有星球画面，没有对话内容。
- 插件本身不联网，不上传任何数据；模型调用都经过 DSH 自己的模型通道。

## 开发

```powershell
cd plugin
npm test                       # 单元测试和端到端测试
node tools/build.mjs           # 开发构建 → dist/，配合 dev/*.html 测试页
node tools/build.mjs --release # 发布构建 → lib/（DSH 读这里）
```

- `plugin/src/client/`：React 界面，打成 `lib/client.js`。
- `plugin/src/scene/`：three.js 场景和小人，打成按需加载的 `lib/client.three.js`。
- `plugin/lib/host-*.js`：宿主部分（会话投影、蓝图、预设、模型库、钱包、AI 工具、Mod 服务）。
- `plugin/dev/`：不依赖 DSH 的测试页，`harness.html` 带一个假的 DSH 宿主。
- 接口与角色包说明在 `docs/mod-api.md`、`docs/character-packs.md`（均随发布包附带）。

## English

**dsh-planet** turns DeepSeek Harness into a small planet you can play with: one island per project, one little person per conversation. See at a glance who is busy and who is waiting for you, approve requests, open conversations in floating windows, and grow each island into a town. Residents get everyday Eastern/Western names by default, and you can upload your own name list (`.txt` / `.csv` / `.json`) under **Settings → 居民名单** or rename individuals inline.

It includes 11 building styles, 12 built-in presets, a Lv.1–6 growth preview slider, a model library with batch export/delete, an inspect mode, a free camera, an experimental continent layout, custom character/animation packs (`~/.dsh/dsh-planet/packs/<id>/`, see `docs/character-packs.md`), and a host-side Mod API (`ctx.inject(["dshPlanet"])`, see `docs/mod-api.md`) for notifications, badges, bubbles, island notes, and plugin-owned planets. Open **Customize → 让 AI 改** to launch an in-planet floating chat window (or type `/planet <what you want>` in any DSH conversation) to let the AI redesign an island as a live draft with a top-center floating draft bar, a declarative parametric building kit, decoupled ground/styles, dry-run & map diffs, 4-view model previews, free 3D camera views with 36mm resident scale reference, and two-tier quality checks. Rendering adapts automatically across 7 quality tiers (remembered per GPU) with power-saving frame throttling. Requires DSH desktop 0.2.2 (`>=0.2.2-rc.5`); install via npm (`dsh-planet`), via the GitHub Release tarball (`https://github.com/SiliconRaven/dsh-planet/releases/latest/download/dsh-planet.tgz` — do not paste the GitHub repo URL directly), or from source above. Everything stays local in `~/.dsh/dsh-planet/` and survives uninstall/reinstall upgrades.

## 许可证

MIT，见 [LICENSE](LICENSE)。随包打包的第三方开源库（`three.js`）版权与许可声明见 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)。
