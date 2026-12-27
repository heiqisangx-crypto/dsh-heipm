<p align="center">
  <img src="icon.png" width="84" height="84" alt="dsh-heipm">
</p>

<h1 align="center">dsh-heipm</h1>

<p align="center">DSH 项目管理面板：把约束、技能、经验流程与任务清单收进一处，让人和 Agent 共用同一份项目上下文。</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-heipm"><img src="https://img.shields.io/npm/v/dsh-heipm?style=flat&amp;labelColor=475569&amp;color=7c3aed" alt="npm version"></a>
  <a href="https://github.com/heiqisangx-crypto/dsh-heipm/releases"><img src="https://img.shields.io/github/v/release/heiqisangx-crypto/dsh-heipm?include_prereleases&amp;label=release&amp;style=flat&amp;labelColor=475569&amp;color=f59e0b" alt="GitHub release"></a>
  <a href="https://github.com/heiqisangx-crypto/dsh-heipm/blob/main/LICENSE"><img src="https://img.shields.io/github/license/heiqisangx-crypto/dsh-heipm?label=license&amp;style=flat&amp;labelColor=475569&amp;color=10b981" alt="License: MIT"></a>
  <a href="#安装"><img src="https://img.shields.io/badge/Node-%5E22.19%20%7C%20%3E%3D24-339933?style=flat&amp;labelColor=475569&amp;logo=nodedotjs&amp;logoColor=white" alt="Node ^22.19 or >=24"></a>
  <a href="#安装"><img src="https://img.shields.io/badge/DSH-0.2.x%20%7C%200.3.x-2563eb?style=flat&amp;labelColor=475569" alt="DSH 0.2.x or 0.3.x"></a>
</p>

<p align="center"><strong>中文</strong> · <a href="README.en.md">English</a></p>

[亮点](#亮点) · [功能一览](#功能一览) · [界面预览](#界面预览) · [安装](#安装) · [配置](#配置) · [数据与迁移](#数据与迁移) · [安全边界](#安全边界) · [开发](#开发) · [兼容性](#兼容性) · [来源与致谢](#来源与致谢)

## 亮点

dsh-heipm 是运行在 DeepSeek Harness（DSH）里的项目管理插件。会话一关，约束、技能、踩过的坑和进度很容易散落；dsh-heipm 把它们落在项目里、带回面板中，让人和 Agent 共用同一份项目上下文。你用过的经验被沉淀成知识卡，下一次开工前再被查出来。

- **一个面板看全项目**：约束、技能、知识卡、任务清单集中管理，支持模糊搜索、分区刷新与界面缩放。
- **存在 SQLite 里的任务树**：每个项目一份任务库，多层子任务、五种状态、验收证据和挂起原因都有明确位置；`quest_read` / `quest_write` 让 Agent 精确读写，不再整文件覆盖。
- **会生长的经验流程**：全局知识卡跨项目复用，支持多短 tag 检索、结果上报与健康度；待整理、卡片待修、工具问题进入**反馈中心**，处理过程留有记录；agent 写入的知识卡待办会在当轮自己改卡、建卡并归档，不等用户说「修复」。
- **顺手整理会话体验**：可选子插件把思考、工具调用和上下文注入收进过程图标条，给会话宽表加样式，还可以要求模型用简体中文思考。
- **文件优先、可关可控**：零第三方运行时依赖，任务库用 Node 内置的 `node:sqlite`；保存带版本校验，每个可选子插件都能单独关闭，脆弱的 UI 依赖还有一键降级开关。

## 功能一览

### 项目工作台

| 能力 | 当前行为 |
| --- | --- |
| 项目列表 | 从 DSH workspace registry 读取已注册项目，并列出 DSH 全局与共享全局；按名称、路径等做子序列模糊搜索，`/` 聚焦、`Esc` 清除。支持拖拽列宽，`Ctrl/Cmd + 滚轮`、`+` / `-` / `0` 在 75%–200% 间缩放，设置存在浏览器本地。 |
| 约束 | 查看和编辑每个项目根目录的 `AGENTS.md`，以及 DSH 全局与共享全局的 `AGENTS.md`。带行号编辑、`Ctrl+S` 保存、还原与确认删除；保存携带版本号，过期冲突返回 409，单文件上限 512 KB。 |
| 技能 | 只读扫描 `.dsh/skills`、`skills/`、`.agents/skills`，展示名称、front-matter 描述与来源路径。 |
| 自动刷新 | 面板在前台时约每 3 秒校验指纹；点某个分区只刷新对应模块，切换项目则整体刷新该项目。约束、技能、经验库或任务库被外部改动后自动更新；正在编辑的约束只显示「重载」提示，不覆盖你的草稿。 |
| 工作区右键菜单 | 在 DSH 侧边栏的工作区行上右键，可「打开项目根目录 / 重命名 / 删除工作区」。重命名只改显示名，删除只取消 DSH 登记，不删除目录、文件或会话。 |

### 任务清单

每个项目一份**项目本地**的 `.dsh/dsh-heipm/quest.db`，不跨项目共享，也不随 git 上传。面板、Agent 工具与提示词共用这套任务树。

| 叶子状态 | 面板显示 | 含义 |
| --- | --- | --- |
| `open` | 未完成 | 还没开始或已恢复可用 |
| `running` | 执行中 | 正在做 |
| `awaiting` | 待验收 | 做完了并写了证据，等用户验收；没有证据时标红「缺证据」 |
| `done` | 已完成 | 只有用户验收后才由 Agent 置为完成 |
| `suspended` | 已挂起 | 用户明确要求先跳过；必须填写原因并记录挂起时间 |

- **树与派生状态**：需求、子任务组可以继续嵌套多层。中间节点不能直接改状态，由最末级叶子派生：全完成才是已完成，否则有执行中取执行中，再取待验收、未完成；剩余未完成叶子全挂起时派生为已挂起。重新打开或挂起一个叶子，会撤销上级链的已完成。
- **直接选状态**：只点叶子的状态框才弹菜单，五种状态可任意切换。选择「已挂起」必须填原因，时间由宿主记录；恢复时保留证据并清空当前挂起原因与时间。标题双击改名，新增、改名、删除都用页内弹窗并带并发版本校验。
- **列表 / 卡片与任务跟踪**：全部任务可在列表与卡片布局间切换，卡片宽度 160–440 px（默认 240 px）。「任务跟踪」只放你盯上的大需求，跟踪项始终展开，跟踪视图固定列表；排列、宽度、跟踪列表保存在浏览器本地。
- **验收证据**：证据独立存在 `item.evidence`，通常写成「用户每一次回答 / 日期 / 耗时」的 Markdown 表格。点「证据」胶囊只读查看，支持标题、列表、代码块、表格、加粗和项目内图片；证据由 Agent 通过 `set_evidence` 写入。面板里把非完成叶子直接点成完成视为用户验收；若经验流程也启用，会触发该任务范围的验收复盘。
- **给 Agent 的任务工具**：`quest_read` 支持 `summary`（默认）、`pending`（跨需求列出还能做的未完成叶子）、`suspended`（只取挂起项）、`requirement`（看单条需求或子树）、`full`，可按需包含已完成项与证据并分页。`quest_write` 的 `add_req`、`add_item`、`set_state`、`set_evidence` 支持单条或批量，`add_item` 可用 `items` 一次事务建多层子树；`remove` 接口保留，流程约定由面板删除。

### 经验流程

可选子插件 `dsh-heipm-procedures`，**默认关闭**。它把会话中验证过的方法沉淀成可跨项目复用的知识卡，并把仍待整理的问题送进反馈中心。完整说明见[经验流程子插件文档](procedures/README.md)。

**知识卡**

- 卡片存放在系统用户级的全局 SQLite 库 `~/.dsh/dsh-heipm/procedures.db`，同一台机器的所有项目共用；主数据带版本，更新、删除使用版本号防并发覆盖。
- 面板支持按主类型、所属组和关键词筛选。标题无需前缀，未标类型的旧卡保留原名，可筛选「未分类」。「打开」进入居中弹窗：正文按 Markdown 渲染，同时展示适用范围与适用性提示；窄屏下自动全屏。
- 支持新建、编辑、删除全局知识卡，结构化字段包括标题、适用范围、触发条件、锚点、流程步骤、验券、反例与注意事项。保存到全局前有确认，保存成功后更新版本并关闭弹窗。
- 有未保存修改时，取消、点遮罩、按 `Esc` 都会先确认「继续编辑 / 不保存 / 保存并关闭」，刷新或关闭页面也会提醒。
- 可以只读导入项目旧版 `procedures/` 卡片为私有草稿，原文件不变；草稿审阅后可发布为全局卡或拒绝，不会直接进入跨项目检索。
- 主流程卡支持 `引用`：必需操作始终随主卡展开，验证引用只在验证阶段展开，条件排障引用只在故障且命中触发词时展开，脚本只列路径不执行；`proc_card` 的 `references` 操作可反查引用并检查循环、断链、改名与停用。

**反馈中心**

| 队列 / 类型 | 用来记什么 | 怎么流转 |
| --- | --- | --- |
| 待处理 | 所有未归档的待整理、卡片待修、工具问题 | 两个视图顶部的数量实时更新；可按内容、卡片名、工具名、来源项目、处理结果搜索，按项目、状态、近 7 / 30 / 90 天筛选，按最早 / 最新 / 最近更新排序，并提供手动刷新 |
| 待整理 `pit` | 踩到但还没写进知识卡的新坑或经验线索 | 手动解决或忽略需填写说明；被 `proc_card` 整理进知识卡时自动归档并关联卡片版本，这类自动归档的原始线索只读保留；agent 写入后会在当轮按返回提示分流，够格就入卡 |
| 卡片待修 `cardfix` | 已有知识卡需要修正的地方 | 从「去修卡」打开目标卡编辑器；保存卡片时在同一事务里生成新版本并自动归档该反馈，保存错卡会整体回滚；agent 收到返回的卡 id / rev / body 与 feedbackSeq 后，会在当轮立即改卡并归档 |
| 工具问题 `toolbug` | 插件工具自身的故障或异常行为 | 可开始处理；解决要填写修复说明或版本，忽略要填原因；只记录，留给插件侧，不要求项目工作区的 agent 修复 |
| 已归档 | 已解决或已忽略的历史记录 | 普通归档可重新打开；列表行可点开右侧详情抽屉，查看摘要、关联对象、来源项目、状态、处理人/时间和完整历史时间线 |

**Agent 侧能力**

| 工具 / 入口 | 作用 |
| --- | --- |
| `proc_find` | 用多个短 tag 定向查卡，返回名称、适用范围、流程步骤、验收检查与健康度；适用性三态 `applicable`/`unknown`/`incompatible`（不兼容只在 `excluded` 列卡名与原因）；过滤后按意图把对应主类型排在前面，`intent`/`recommendation` 说明原因并支持 `stage` 兜底，意图不明返回 `clarify`，零命中会提示拆词重查；纯维护/查重传 `maintenance:true`，不计命中或待确认 |
| `proc_card` | 读卡（支持 `name` / `id`，返回该卡 `openFeedback`）；`create` / `update` / `save` / `set` / `patch` 改卡，`patch` 返回字段级 `changes` 摘要；`feedbackSeqs` 可随一次保存批量归档 pit / cardfix（兼容 `feedbackSeq` 与 `inbox` 快照）；`maintenance:true` 的维护读卡不计入采用统计；读取与审阅私有草稿（`review-pending`）、发布或拒绝，导出 / 查看差异 / 回导 |
| `proc_report` | 上报某张卡的 `success` / `fail` / `worse` / `skip` 及原因、步数，维护健康度与首发步数基线；交付前可查 `pending` 漏报；`skip` 支持 `readSeqs` 批量确认维护读卡记录 |
| `proc_feedback_list` | 统一列出本项目 pit / cardfix / toolbug 反馈，默认只看未办结；返回稳定 `seq`、`kind`、`cardId`、`cardName`、`text`、`createdAt`，用于 `feedbackSeqs` 归档 |
| `proc_inbox_add` / `proc_inbox_list` | 记录反馈（新坑 / 卡片待修 / 工具问题，自动判重并生成只读快照）；`proc_inbox_list` 是旧版 pit 专用快照入口。cardfix 返回当前卡与 feedbackSeq 供当轮直接修复，pit 返回当轮分流指令 |
| `procedures-writing` 技能 | 按需加载写卡判据、分类、适用范围、字段要求与旧卡审阅流程 |
| 斜杠命令 | `/proc-find` 查卡、`/proc-scan` 扫历史会话挖经验、`/proc-audit` 卡片库体检、`/proc-review` 按复核期统计、`/proc-stats` 看新鲜度/命中率/成功率/效率、`/proc-probe` 验证任务词触发、`/proc-accept confirm [任务或需求编号 / session]` 在用户明确验收后触发复盘 |

- 每轮先按阶段查卡、按卡执行并验证、如实上报，踩坑当场分流记录；**知识卡待办当轮自己收口**：cardfix 用返回的 card 与 feedbackSeq 立即 update 归档，pit 在当轮分流，不看历史遗留；toolbug 留给插件侧。经验卡按固定流程是否真正走通记成功，任务最终是完成还是挂起不影响卡片成败。
- 默认存储为 `sqlite`；可通过子插件配置 `storage` 或环境变量 `HEIPM_PROCEDURES_STORAGE` 切回旧的 Markdown 文件兼容模式（`_inbox.md`、`_toolbugs.md` 等）。可选的上下文注入与观测开关默认关闭，适合想研究检索效果的高级用户。

### 界面体验

| 功能 | 当前行为 |
| --- | --- |
| 界面美化 | 可选子插件 `dsh-heipm-ui-beautify`，默认关闭。给会话宽表加圆角、描边、斑马纹与展开 / 收起；配色跟随 heipm 样式设置。 |
| 过程收纳 | 把思考、工具调用、系统上下文注入收进图标条；点图标在**原位下方**直接查看该步骤原文，默认展开且不重复标题，保留原生控件。原文框固定约 20 行、超出后在框内滚动；支持前进、后退、跟随当前步骤，任务结束自动收起，点图标可重看。只有实际观察到从执行中停止的步骤才显示耗时，可选显示工具名与整轮用量，并尊重系统的减少动态效果设置。 |
| 样式设置 | 设置弹窗里的 **heipm 样式**：强调色、面板底、卡片底、正文、次要文字、边框色与圆角（0–24 px，默认 10）。留空跟随宿主主题，颜色只接受 `#rrggbb`；改完即时生效并预览，约 400 ms 后写入 `~/.dsh/dsh-heipm/theme.json`，所有窗口共享。设置页自身只用宿主令牌，不受自定义配色影响。 |
| 中文思考 | 可选子插件 `dsh-heipm-thinking`，默认关闭、无配置项。开启后通过系统提示词、必需运行时上下文，以及宿主支持时每轮开局的用户提醒，请求模型用简体中文思考；回复语言仍跟随用户，实际效果取决于模型。 |
| UI 一键降级 | 个别特性异常时，可按[兼容性](#兼容性)里的方法只关闭 `workspace-menu` 或 `process-shelf`，刷新页面即回到宿主原生行为。 |

## 界面预览

截图来自真实运行中的 DSH 界面，仅截取插件面板；其他工作区与会话名称未展示。

**任务清单：嵌套子任务、执行中 / 待验收 / 已完成 / 已挂起状态与只读验收证据**

![任务清单](docs/assets/overview.png)

**经验流程：全局知识卡按分类折叠，可搜索、导入旧卡、审阅草稿或新建**

![经验流程](docs/assets/procedures.png)

**工作区右键菜单：打开项目根目录、重命名、删除工作区登记**

<p align="center"><img src="docs/assets/workspace-menu.png" width="369" alt="工作区右键菜单"></p>

## 安装

当前源码包版本是 **`1.1.0`**，最新 GitHub 预览标签为 **`1.1.0-rc1`**。要求：

- Node.js `^22.19 || >=24`
- DSH `>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`
- Cordis `~4.1.0 || ~4.2.0 || ~4.3.0`（可选 peer，由宿主提供）

### 从 npm 安装

```bash
dsh plugin --profile desktop add dsh-heipm
```

> [!WARNING]
> npm 注册表的 `latest` 可能落后于当前源码和 GitHub 预览。截至 `1.1.0-rc1`，npm 上的最新版本仍是旧的 `0.22.0`，不包含 1.x 的任务清单、经验流程与反馈中心改动。要体验本版，请用下面的 GitHub 标签或本地链接安装。

### 从 GitHub 固定到 1.1.0-rc1

```bash
dsh plugin --profile desktop add github:heiqisangx-crypto/dsh-heipm#1.1.0-rc1
```

也可以从 [Releases](https://github.com/heiqisangx-crypto/dsh-heipm/releases) 下载对应标签的源码 zip，解压后按本地开发方式接入。

### 本地开发安装（改代码用这个）

1. 克隆到任意目录：

   ```bash
   git clone https://github.com/heiqisangx-crypto/dsh-heipm.git D:/dsh-Workspace/dsh-heipm
   ```

2. 在目标 profile（例如 `~/.dsh/profiles/desktop`）的 `package.json` 中：

   - `dependencies` 增加 `"dsh-heipm": "link:D:/dsh-Workspace/dsh-heipm"`
   - `dsh.profile.bundles` 增加 `"dsh-heipm"`

3. 在 profile 目录执行 `pnpm install`，或直接重启 DSH 让它安装 profile 依赖。

装完或切换版本后，**完全退出 DSH（含托盘进程）再启动**；经验流程、任务清单、中文思考等会注入提示词的改动还要**新开一个会话**才生效。

## 配置

子插件默认值见 `cordis.patch.yml`：

| 子插件 id | 默认 | 提供的功能 |
| --- | --- | --- |
| `dsh-heipm` | 开 | 项目管理主面板：约束、技能、经验流程与任务清单入口、工作区右键菜单、样式设置与刷新 |
| `dsh-heipm-procedures` | 关 | 经验流程：全局知识卡、反馈中心、提示词注入、技能与 `/proc-*` 命令 |
| `dsh-heipm-quest-list` | 开 | 任务清单提示词、`quest-list` 技能与 `quest_read` / `quest_write` 工具；关闭后面板隐藏任务分区并保留磁盘数据 |
| `dsh-heipm-ui-beautify` | 关 | 界面美化：表格外观与会话过程收纳 |
| `dsh-heipm-thinking` | 关 | 提示模型用简体中文思考，无额外配置项 |

在 profile 的 `cordis.patch.yml` 里按 id 覆盖开关。例如启用经验流程：

```yaml
- id: dsh-heipm-procedures
  disabled: false
```

- 启用、停用或更新任何子插件后都要**完全重启 DSH**。只改 profile 触发的热重载不会重新注册系统提示词，实测可能导致注入静默消失。提示词 / 技能 / 命令相关改动需**新开会话**，已有会话不会热更新。
- 旧原子插件 `dsh-heipm-markdown` 已改名为 `dsh-heipm-ui-beautify`。升级后请把 profile 里对应 id 改过来，否则按默认关处理。
- 经验流程的 `storage` 默认为 `sqlite`，可用子插件配置或环境变量 `HEIPM_PROCEDURES_STORAGE` 覆盖；非 SQLite 模式回退旧的 Markdown 文件读写。`injection`、`shadowLogging`、`corrections` 等研究性观测能力默认关闭。

## 数据与迁移

| 数据 | 位置 | 说明 |
| --- | --- | --- |
| 经验知识卡与反馈 | `~/.dsh/dsh-heipm/procedures.db` | 当前系统用户共享的 SQLite 库；反馈写入时会生成只读快照到 `~/.dsh/dsh-heipm/snapshots/` |
| 任务清单 | `<项目根目录>/.dsh/dsh-heipm/quest.db` | 每项目独立，`node:sqlite`，事务写入；连接使用 `journal_mode=DELETE`、`busy_timeout=5000`、`foreign_keys=ON` |
| 样式主题 | `~/.dsh/dsh-heipm/theme.json` | 所有窗口共用；坏 JSON 或非法色值回落默认 |
| 约束与技能 | 项目内 `AGENTS.md`、技能目录等 | 原文件原地管理，不另建副本 |

**任务库结构**：`requirement` 存需求标题、序号与排序；`item` 存任务树节点的父级、状态、证据、挂起原因 / 时间与排序；`meta.revision` 每次有效写入递增，用于面板并发校验与前台刷新。需求没有 `state` 列，完成度由叶子派生。旧库打开时会自动补新增列。

**从旧版 Markdown 任务清单迁移**：`.dsh/dsh-heipm/任务清单.md` 已退役，运行时不再解析或写回，也**不会自动导入**。请先退出 DSH 并备份项目的 `.dsh/dsh-heipm/`，进入插件根目录运行：

```bash
node scripts/migrate-quest.mjs "/path/to/project"
```

脚本保留旧文件，只向空 `quest.db` 导入。遇到非空库或多层嵌套旧条目会中止，应人工核对而不是删库重试；仅当退出码为 `0` 且输出 `mismatches=0` 才重新打开 DSH 核对需求数量、标题与状态。已有 SQLite 数据的项目无需迁移。

**经验流程数据**：卡片主数据版本化保存，旧版本保留；反馈含 `notes`、`note_events`、`resolved_notes` 等表，启动时自动升级旧表。旧项目的 `procedures/` 文件不会被修改，可在面板里导入为私有草稿或迁移旧目录；默认 SQLite 模式下，全局 SQLite 是唯一正式知识库。

## 安全边界

- 本地 HTTP 路由 `/dsh-heipm/api` 只接受同源请求，校验调用者身份，写操作只走 POST；图片资产路由 `/dsh-heipm/asset` 同样鉴权。
- 约束与文件读写限定在候选文件与已注册项目的白名单路径内；单文件编辑上限 512 KB，保存携带版本号，冲突返回 409。
- 主题只写全局 `~/.dsh/dsh-heipm/theme.json`，不接受非法颜色，圆角限制在 0–24 px。
- 验收证据图片只从项目根内读取 `png / jpg / jpeg / gif / webp`，单张上限 16 MB，拒绝 SVG 与越界路径。
- 「重命名」只改显示名；「删除工作区」只移除 DSH 登记，不删除目录、文件或会话记录。

## 开发

零第三方运行时依赖，测试只用 Node 内置模块，SQLite 使用 Node 内置 `node:sqlite`。

```bash
npm test                  # 全量测试：16 个脚本
npm run test:procedures   # 经验流程专项
```

测试覆盖任务存储、迁移、状态派生、批量与嵌套写入、Agent 工具、宿主路由、面板渲染、经验流程知识卡与反馈中心、界面美化、过程收纳、样式设置、工作区菜单及降级契约。发布到 npm 时，`prepublishOnly` 会自动运行 `npm test`。

```text
index.js                  Host 入口：面板 API、子插件开关、自动刷新与插件挂载
client.js                 浏览器主入口：项目管理面板与共享样式
client.procedures.js      经验流程客户端：知识卡、编辑器与反馈中心
client.quest.js           任务清单客户端：任务树、证据、跟踪与布局
client.settings.js        heipm 样式设置页
client.workspace.js       侧边栏工作区右键菜单
client.process.js         过程收纳：图标条、原位原文与动画
procedures/               经验流程 Host 子插件：SQLite 卡库、反馈、提示词、工具、命令
procedures/README.md      经验流程功能与数据口径
quest-list/               任务清单 Host 子插件：技能、提示词与工具定义
quest-list/README.md      任务清单功能与接口口径
quest-store.js            任务 SQLite schema、查询、事务与状态派生
quest-tools.js            quest_read / quest_write 工具
ui-beautify/              界面美化子插件
thinking/                 中文思考子插件
templates/                写卡模板与辅助工具
scripts/                  旧任务清单迁移脚本
docs/                     宿主契约、存储说明与 README 截图资源
test/                     零依赖测试
```

> 浏览器分块必须留在包根且命名为 `client.*.js`，这是 DSH `client-modules` 的硬约束；Host 子插件入口放在各自目录。新增的 `procedures/README.md`、`quest-list/README.md` 与截图资源随包发布。

## 兼容性

- DSH `>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`，Cordis `~4.1.0 || ~4.2.0 || ~4.3.0`，Node `^22.19 || >=24`；自行安装 Node 时还要满足宿主要求。
- 客户端界面依赖宿主提供的 `slots`、`locale`、`workspaces` 服务；样式设置页依赖 `settings.section` 槽位；工作区右键菜单依赖侧边栏工作区行的 `data-row-key`。过程收纳依赖会话流语义属性（`data-chat-flow-kind`、`data-chat-group-part`、`data-variant="think"`、`data-tool`、`data-disclosure-row`），不依赖 CSS Module 哈希类名。
- 宿主契约缺失时失败关闭。所有脆弱依赖集中在 `client.js` 的 `HOST_CONTRACT` 与 [docs/HOST_CONTRACT.md](docs/HOST_CONTRACT.md)，升级 DSH 后按文档逐项核对。
- 个别 UI 特性异常时可一键降级，刷新后回到宿主原生行为：

  ```js
  localStorage.setItem('dsh-heipm:ui:disabled:v1', JSON.stringify(['process-shelf']))
  ```

  可用 id：`workspace-menu`、`process-shelf`。它们只关闭对应界面增强，不替代子插件开关。

## 来源与致谢

- **经验流程**的原始提示词、知识卡格式与「开工前按任务词定向查卡」约定来自 [DSH-agent-procedures](https://github.com/MiHjy12138/DSH-agent-procedures)。dsh-heipm 把它改造成全局 SQLite 知识卡库、检索 / 上报工具与反馈中心，并按本插件的数据契约重新接线。
- **中文思考**的提示词文本源自 [dsh-thinking-language](https://github.com/liangzz1998/dsh-thinking-language)（MIT，Copyright (c) liangzz1998）。本插件把它收编成默认关闭的 `thinking/` 子插件，并适配当前宿主的三通道注入。
- 工程判断参考了 [UB mode](https://github.com/unclebob/ub-mode)（Uncle Bob）与 [AI Coding 的第一性](https://www.bilibili.com/opus/1261918888325545988)，感谢上游作者与公开材料。

## License

[MIT](LICENSE) © 2026 heiqisang and the dsh-heipm contributors.
