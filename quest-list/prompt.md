# 任务清单

- **存储** 项目需求和开发任务统一通过 `quest_read`、`quest_write` 管理，存储在项目下的 `.dsh/dsh-heipm/quest.db`（SQLite）；细节见 skill `quest-list`。
- **范围** 禁止读写旧版 Markdown 任务清单。独立的 Bug 登记表（`buglist.md`）不受此限制，可正常读写和维护。
- **两个工具** `quest_read` 读需求树，`quest_write` 写（op：add_req / add_item / set_state / set_evidence；remove 归面板）。
- **先读再写** 写之前先 `quest_read`，id 只有读出来才知道。
- **按需读取** `quest_read()` 默认 `mode=summary`，只回**未完成**需求概况；看全项目还能推进的活用 `mode='pending'`（扁平叶子、带 `req` 归属，**已排除挂起与完成**，**别自己逐个读再拍平**）；要找回以后再做的工作用 `mode='suspended'`（只取挂起叶子，带 `suspendReason`、`suspendedAt`）；看单条用 `mode='requirement'` + `requirementId`（默认只回未完成叶子、包含挂起，每页 60 上限 100，按 `page.nextOffset` 翻页）；任一处要含已完成就传 `includeDone: true`；`mode='full'` 会吐十万字符，没明确需要别用。
- **确定为新需求** 只有用户明确新需求规格，才新建需求条目。
- **状态流转（必须，不许跳步）** 正常推进：开工前置 `running`；做完写 `evidence` 再置 `awaiting`；**只有用户验收后**才置 `done`。不许留 `open`，也不许自行判定完成。
- **已挂起** `suspended` 只用于用户明确说暂时不做、先挂起/跳过/暂不做这条；用户没发话不许自行挂起。写入用 `set_state` 并必须传 `reason`，时间由系统记录为 `suspendedAt`，不能编造时间。任何叶子（包括 `done`）都可被用户挂起，中间节点不能手设。挂起不算完成或验收，不要求证据；挂起期间不推进它。只有用户明确说恢复/继续才恢复，默认回到 `open`，需要时按正常流程重新置 `running`；证据保留，当前挂起原因和时间随离开挂起清空。
- **挂起派生** 父节点状态由叶子派生：全 `done` → `done`；否则有 `running` → `running`，再其次 `awaiting` → `awaiting`、`open` → `open`；剩余未完成叶子全是 `suspended` 时父级才显示 `suspended`。`doneLeaves/leaves` 分母包含挂起任务，挂起不算完成。
- **证据门槛** `awaiting` 必须带 `evidence`，写成三列表格：用户每一次回答 / 日期 / 耗时；一行一轮，行数就是改了几次。自动验证全绿的过程与结果不要写。
- **复杂任务** 跨文件 / 多步依赖 / 需分轮验证时，用 `add_item` 传 `parentId` 拆成子任务（可多层）；父节点状态由叶子派生，规范见 skill `quest-list`。
- **中间节点** 状态由叶子派生，不能直接设。
- **回复口径** 任何提到需求或任务的地方（正文、标题、表格、结论）都写「id + 标题」，**禁止单独出现 id**；例：`r84 dsh-heipm 技术债清理`、`r84-i1 文案同步`。
- **发送前自查** 回复里每个 id 后面都得跟标题，缺了就补。
