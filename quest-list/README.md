# dsh-heipm · 任务清单子插件（quest-list）

> 所属项目：`dsh-heipm`。本目录是 DSH 的 Host 子插件，负责向会话注入任务清单规则，并注册可按需读取的 `quest-list` 运行时技能。SQLite 存储、Agent 工具、面板 API 与浏览器界面位于包根的 `quest-store.js`、`quest-tools.js`、`index.js` 和 `client.quest.js`，由主插件挂载；这些入口只在子插件运行时启用。

## 一句话定位

把项目的需求、子任务、状态和验收证据存成一份**项目本地的 SQLite 任务树**：人从面板直接维护，agent 用 `quest_read` / `quest_write` 按同一套状态流转读写，避免「读全文 → 改一处 → 写全文」带来的截断覆盖。

## 用户入口

DSH 侧边栏 → **项目管理** → 选择项目 → **任务清单**。

- 每个项目一份任务库，库文件位于项目根目录下的 `.dsh/dsh-heipm/quest.db`，不上传到 git，也不跨项目共享。
- 右侧主面板负责展示与操作；窄屏时跟随主面板外壳自动适配。
- 子插件 `dsh-heipm-quest-list` 默认开启，见[配置与生效时机](#六配置与生效时机)。

## 一、面板能力

### 顶部摘要与分组

- 顶部状态胶囊按**叶子任务**计数：未完成、执行中（数量大于 0 才出现）、待验收、已挂起（数量大于 0 才出现）、已完成；中间节点不重复计数。
- 任务列表分「未完成的需求」与「已完成的需求」两组；已完成组默认收起，可展开或再收起。
- 左侧「全部任务」旁的数字是当前未完成的大需求数量；右侧「任务跟踪」旁的数字是当前已跟踪的大需求数量，不再逐项列出「剩 n」。
- 没有任务时显示空态和「+ 新增需求」入口；若 SQLite 为空又检测到旧版 Markdown 清单，会显示迁移命令，不会在运行时偷偷导入。

### 任务树与状态

| 状态值 | 面板文案 | 叶子任务的显示 |
| --- | --- | --- |
| `open` | 未完成 | 空复选框 |
| `running` | 执行中 | 旋转圆环 |
| `awaiting` | 待验收 | 横线标记；没有证据时额外显示红色「缺证据」 |
| `done` | 已完成 | 对勾 |
| `suspended` | 已挂起 | 琥珀色虚线暂停标记；标题弱化，下方显示挂起原因和本地时间 |

- **状态下拉菜单**：只有点击叶子任务的**状态框**才展开菜单，列出全部五种状态，选择即写回 SQLite；点标题、行内空白或其他位置不会切换状态。双击标题仍可改名，证据胶囊、加子任务、改名、删除等按钮保持各自功能。选择「已挂起」会弹出必填原因输入框，时间由宿主记录；从挂起改为其他状态（恢复默认选「未完成」）无需确认，证据保留并清空当前挂起原因和时间。
- 带子任务的大任务和子任务组是**中间节点**：不能直接改状态，只展示由叶子派生的状态；剩余未完成叶子全部挂起时显示「已挂起」，列表、卡片和任务跟踪同样弱化显示。
- 状态流转约定：正常推进时开工先置 `running`，做完先写证据再置 `awaiting`，**只有用户验收后**才置 `done`；不自行判定完成。`suspended` 只用于用户明确要求「先挂起 / 跳过 / 暂不做这条」，agent 不自行挂起；挂起不算完成或验收，不要求证据，挂起期间不推进它。只有用户明确要求恢复才继续，恢复默认回 `open`；任何叶子（包括 `done`）都可被用户挂起。
- 数据库接受五种合法状态（`open` / `running` / `awaiting` / `done` / `suspended`）；状态切换不再循环，也不限制来源状态，面板下拉和 agent 都可直接指定目标状态。工作流约束由提示词、技能和验收习惯保证，数据库只强制挂起时必须填写非空原因，并自动记录挂起时间。

**派生规则**：无叶子的需求显示 `empty`；叶子全部 `done` 时节点与需求为 `done`；否则有 `running` 就为 `running`，再其次有 `awaiting` 为 `awaiting`、有 `open` 为 `open`；剩余未完成叶子全是 `suspended` 时节点与需求为 `suspended`。重新打开或挂起一个叶子，整条上级链会自动撤销完成。`doneLeaves/leaves` 的分母包含挂起任务，挂起不算完成。

### 验收证据

- 证据独立存在 `item.evidence`，是文本字段，通常保存三列 Markdown 表格：用户每一次回答的原话、日期、耗时。
- 有证据的条目显示「证据」胶囊，点击打开只读「验收证据」弹窗；正文按 Markdown 渲染，支持标题、列表、代码块、表格、加粗与项目内图片。
- 弹窗提供「复制」与「关闭」，不提供直接编辑证据的入口；写入由 agent 通过 `quest_write` 的 `set_evidence` 完成。
- `awaiting` 的叶子缺少证据时显示红色「缺证据」提示；`suspended` 不显示旋转、缺证据或红标，但已有证据仍可点开查看。
- 在面板里把任意非 `done` 叶子直接选为 `done` 会视为用户验收；若经验流程子插件也启用，会用 `panel-confirmed` 触发该任务范围的验收复盘。挂起不会触发验收；知识卡按固定流程是否走通记成功，任务挂起不等于流程失败，也不会阻止流程成功后的上报和建卡。

### 新建、改名与删除

- 全部任务视图顶部有「+ 新增需求」；需求、子任务和子任务组上有「加子任务」「改名」「删除」入口。
- 输入与确认都使用页内弹窗，不依赖 `window.prompt`；标题只写正文，序号由面板单独显示。
- 只有点击叶子的状态框才会展开状态菜单，单击标题不会切换；双击标题可改名。删除前必须确认，删除需求会连同其下子任务一起删除。
- 状态切换携带页面加载时的修订号；若磁盘上的任务库已被修改，宿主返回 `stale`，面板提示并重新加载，不会覆盖新内容。

### 排列与任务跟踪

- **全部任务**支持两种排列：列表与卡片（网格）。卡片布局可用滑块调整宽度，范围 160–440 px、步长 10 px、默认 240 px。
- **任务跟踪**只放被盯上的大需求：点「跟踪需求」展开可搜索列表，再点一次取消；当前跟踪数 / 全部大需求数显示为「已跟踪 N · 全部 M」。
- 被跟踪的大需求始终展开、禁止折叠；任务跟踪视图固定用列表布局，不跟随卡片排列。
- 排列方式、卡片宽度、跟踪列表都存在浏览器 `localStorage`，按项目路径分开保存，刷新后保留；它们不写入 SQLite，也不跨浏览器同步。

| 本地键前缀 | 内容 |
| --- | --- |
| `dsh-heipm:quest:tracked:` + 项目路径 | 已跟踪的大需求行号 |
| `dsh-heipm:quest:layout:` + 项目路径 | `list` 或 `grid` |
| `dsh-heipm:quest:cardwidth:` + 项目路径 | 卡片最小宽度像素 |

## 二、Agent 侧能力

### 提示词与运行时技能

- `prompt.md` 由 `quest-list/index.js` 作为常驻系统提示词段注入，段名 `heipm:quest-list`，顺序 8990。它强调通过工具读写、先读再写、按需选择读取模式、状态流转、证据门槛、复杂任务拆分和回复口径。
- `SKILL.md` 注册为运行时技能 `quest-list`，带 `description`、`whenToUse` 与目录资源基础；技能正文供 agent 按需加载，讲清正常三步流转、挂起与恢复、证据格式、任务拆分、批量写法、派生规则和常用调用示例。
- 子插件 `apply` 还维护运行标记，主插件据此决定是否挂载任务面板入口和两个 Agent 工具。
- 启用、停用或修改注入内容后，需要完全重启 DSH；提示词与技能改动还要新开会话才对已有会话生效。

### `quest_read`：按需读任务树

| `mode` | 返回内容 |
| --- | --- |
| `summary`（默认） | 未完成需求（含已挂起）的概况：`id`、`seq`、`title`、状态、叶子总数与完成数；不展开子任务，默认隐藏已完成需求 |
| `pending` | 全项目还能推进的未完成叶子（`open` / `running` / `awaiting`）拍平后分页返回，每项带所属 `req`、稳定 id、标题、状态；默认排除已完成和已挂起，`page.hiddenSuspended` 报告被隐藏的挂起数 |
| `suspended` | 只返回全项目的挂起叶子，每项带 `req`、id、标题、`suspendReason`、`suspendedAt`；分页字段与 `pending` 一致，用来以后回来做时找回任务 |
| `requirement` | 配合 `requirementId` 读取单条需求；默认只返回分页叶子，`leafOnly:false` 返回带 `children`、状态与进度的嵌套树 |
| `full` | 返回全部可见需求；默认仍按叶子分页，`leafOnly:false` 才展开嵌套结构；数据可能很大，没有明确需要别用 |

- `includeDone` 默认 `false`，只过滤已完成需求与已完成叶子并报告隐藏数量；需要历史时传 `true`。挂起不算完成：`requirement` / `full` 默认仍返回挂起叶子及 `suspendReason`、`suspendedAt`，`pending` 始终排除挂起，用 `mode='suspended'` 专门读取。
- `withEvidence` 默认 `false`，只读结构化字段时不把长证据带入上下文。
- `limit` 默认 60、范围 1–100；`offset` 从 0 起，按返回的 `page.nextOffset` 翻页。超过上限会被压回并给出提示。
- 输出为紧凑 JSON；超过 30000 字符会附 `notice` 提醒缩小范围或翻页。

### `quest_write`：统一写入口

| `op` | 参数 | 行为 |
| --- | --- | --- |
| `add_req` | `title` | 新建需求，自动分配 `r<seq>` 与顺序号；初始 `state` 为 `empty` |
| `add_item` | `requirementId` + `title`，可选 `parentId`；或传 `items` 任务树（同样可配 `parentId` 挂到已有父节点下） | 新增叶子或子树；`items` 可多层，整棵树一次事务、一次修订；空标题分支连同子树跳过并写入 `failed`，最多 200 个节点 |
| `set_state` | `itemId` + `state`，挂起时加 `reason`；或 `itemIds` 批量（共用一个 `reason`） | 只允许改叶子；目标可为 `open` / `running` / `awaiting` / `done` / `suspended`，任意来源状态均可切换。`suspended` 必须给非空 `reason`，服务端记录 `suspendedAt`；切到其他状态会清空当前挂起原因和时间；批量一次事务、一次修订，最多 200 个 id |
| `set_evidence` | `itemId` 或 `itemIds` + `evidence` | 写入或清空证据；允许给中间节点写证据；批量规则同上，最多 200 个 id |
| `remove` | `itemId` | 删除任务节点或需求；接口保留，但流程约定归面板操作，agent 不调用 |

- `quest_write` 返回 `{ ok: true, result }`；单条写入遇到未知 id 直接报错；批量写入跳过未知 id 或带子任务的中间节点，并在 `failed` 中逐项说明。
- `add_item` 用 `items` 批量建树时返回新增数量、ids、失败路径与生效的 `parentId`；空批量、空树、超过上限均拒绝，全被跳过时不递增修订号。
- 所有写入使用 `BEGIN IMMEDIATE` 事务；`meta.revision` 随有效写入递增，用于面板并发校验与前台自动刷新。
- 两个工具只在 `dsh-heipm-quest-list` 运行时由主插件注册；native 预设直接可见，在 PTC 预设里可按宿主约定从运行时调用。

## 三、存储与兼容

- 主存储：每项目一个 `.dsh/dsh-heipm/quest.db`，使用 Node 内置 `node:sqlite`，零第三方运行时依赖。
- 连接参数：`journal_mode=DELETE`、`busy_timeout=5000`、`foreign_keys=ON`。

| 表 | 作用 |
| --- | --- |
| `requirement` | 需求：`id`、`seq`、`title`、`sort`、`created_at`；**没有 state 列**，完成度由叶子派生 |
| `item` | 任务节点：`id`、`requirement_id`、`parent_id`、`title`、`state`、`evidence`、`suspend_reason`、`suspended_at`、`sort`、`line_no`、创建/更新时间；旧库打开时自动补挂起原因和时间两列；`parent_id` 为空是顶层任务，可多层嵌套 |
| `meta` | 键值元数据，`revision` 为当前修订号 |

- 需求 id 形如 `r12`，任务 id 形如 `r12-i3`，稳定且不随标题改变；`seq` 与标题分离，标题只存纯文本。
- 读取时一次组装完整需求树，并按叶子统计 `open` / `running` / `awaiting` / `done` / `suspended`；挂起原因和时间只属于挂起叶子，中间节点与需求只返回派生状态和 `doneLeaves/leaves` 进度。
- 旧版 `.dsh/dsh-heipm/任务清单.md` 已退役：运行时不再解析或写回，只提示迁移。
- 迁移前先退出 DSH 并备份项目的 `.dsh/dsh-heipm/`，在插件根目录运行：

```bash
node scripts/migrate-quest.mjs "/path/to/project"
```

  脚本保留旧文件，只向空的 `quest.db` 导入；库非空或旧条目有多层嵌套时会中止，需人工核对，不要删库重试。只有退出码为 `0` 且输出 `mismatches=0` 才算通过。

## 四、与经验流程的联动

- 面板把任意非 `done` 叶子直接选为 `done` 时，若主插件持有经验流程后端，会调用其验收入口 `backend.accept(projectPath, task:<itemId>, panel-confirmed)`；从完成改为挂起不触发验收，复盘失败只记录日志，不回滚任务状态。
- `quest_read` / `quest_write` 的调用由使用观测器记录为任务/需求作用域的信号，供经验流程的自动计步与验收统计使用；任务信号也识别 `suspended`，只用于停止把后续步骤归到已暂停任务，不代表流程失败，也不改变知识卡成败判定或建卡条件。流程是否成功仍看固定流程是否走通并如实上报，与任务最终为 `done` 还是 `suspended` 无关。关闭经验流程不影响任务库读写。

## 五、主要文件

| 文件 | 职责 |
| --- | --- |
| `quest-list/index.js` | Host 子插件入口：解析技能 front matter，注册运行时技能与常驻提示词段，维护运行标记 |
| `quest-list/prompt.md` | 每次请求注入的任务清单精简规则 |
| `quest-list/SKILL.md` | `quest-list` 运行时技能的完整工作流说明 |
| `quest-list/locale/*.json`、`quest-list/icon.png` | 插件管理的标题、描述与图标 |
| `quest-store.js` | SQLite schema、需求树读取、状态派生、单条/批量增删改与迁移导入 |
| `quest-tools.js` | `quest_read` / `quest_write` 的参数 schema、分页、批量限制与注册 |
| `index.js`（包根） | 主插件：任务面板 API、按修订号检测刷新、工具延迟挂载、与经验流程验收联动 |
| `client.quest.js`（包根） | 任务清单浏览器界面，由主面板懒加载 |
| `scripts/migrate-quest.mjs`、`scripts/parse-legacy.mjs` | 旧 Markdown 清单的一次性迁移与解析 |

## 六、配置与生效时机

- 子插件 id：`dsh-heipm-quest-list`，入口 `dsh-heipm/quest-list`，`cordis.patch.yml` 中默认 `disabled: false`。
- 在 profile 的 `cordis.patch.yml` 中可按 id 覆盖开关：

```yaml
- id: dsh-heipm-quest-list
  disabled: true
```

- 关闭后：常驻提示词与技能不再注入，`quest_read` / `quest_write` 不再挂载，主面板不显示任务清单分区；已有 `quest.db` 保留在磁盘，重新启用即可继续使用。
- 启用、停用或更新子插件后需完全退出并重启 DSH（含托盘进程）；提示词与技能改动需新开会话。面板在前台时约每 3 秒比对一次数据库修订号，外部写入会自动刷新显示。

## 七、开发与验证

- 全量测试：在 `dsh-heipm` 项目根运行 `npm test`。
- 任务清单相关专项：`node test/quest-list.mjs`、`node test/quest-store.mjs`、`node test/quest-tools.mjs`、`node test/host.mjs`、`node test/smoke.mjs`。
- 覆盖范围：子插件只注册一个技能与一个提示词段；SQLite schema、事务、修订号、状态派生、嵌套任务与旧数据导入；工具的读模式、过滤、分页、批量、上限和注销；宿主路由的读写与 409 冲突；面板渲染、证据弹窗、布局与任务跟踪计数。
- 纯界面与提示词改动可能需要重启 DSH 或新开会话后生效；README 与说明文档不参与运行时逻辑。
