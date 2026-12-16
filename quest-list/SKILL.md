---
name: quest-list
description: 维护任务清单：正常推进 running→awaiting→done；用户明确要求时可挂起（suspended，记录原因）或恢复；用户提出「新需求」时也用它拆任务。
whenToUse: 用户要开始或继续做任务清单里的某一条、说某条做完了、给出验收结论、要求挂起/跳过/恢复某条，或提出「新需求」时。
---

# quest-list（任务清单）

> **触发**：开始/继续做某条、报告做完、给出验收结论、要求挂起或恢复某条、提出「新需求」时。
> **存储**：项目需求和开发任务统一通过 `quest_read`、`quest_write` 管理，存储在项目下的 `.dsh/dsh-heipm/quest.db`（SQLite）。
> **范围**：禁止读写旧版 Markdown 任务清单。独立的 Bug 登记表（`buglist.md`）不受此限制，可正常读写和维护。

## 三步状态流转（必须，不许跳步）

正常推进：
1. **开工前** `set_state` → `running`。
2. **做完** 先 `set_evidence` 写证据，再 `set_state` → `awaiting`。
3. **用户验收后** 才 `set_state` → `done`；没验收就置 done 等于伪造证据。

状态含义：`open` 未完成 / `running` 执行中 / `awaiting` 写完待验收 / `done` 已验收 / `suspended` 已挂起（用户暂时不做，以后回来）。

### 已挂起（只按用户明确要求）

- **谁决定**：只有用户明确说「先挂起 / 跳过 / 暂不做这条」才可挂起；agent 不能因为难做、等待、失败或想换任务就自行挂起。面板由用户直接操作。
- **写法**：`quest_write({ op: 'set_state', itemId, state: 'suspended', reason: '挂起原因' })`。`reason` 必填；时间由服务端记录为 `suspendedAt`，不要自己编时间。批量 `itemIds` 可共用一个 `reason`；中间节点不能手设。
- **边界**：挂起不算完成，也不算验收，不要求 `evidence`；挂起期间不推进它。任何叶子（包括 `done`）都可被用户改为挂起，状态切换不做额外合法性判断。
- **恢复**：只有用户明确说恢复/继续才变更；默认置回 `open`，之后按正常三步重新开工。也可以由用户明确指定其他状态。证据保留；离开挂起时清空当前挂起原因和时间。
- **看挂起**：`quest_read({ mode: 'suspended' })` 只取挂起叶子，带 `suspendReason`、`suspendedAt`；`pending` 默认排除挂起，不把它们当当前待办。`requirement` / `full` 仍包含挂起叶子及其字段。

## 复杂任务拆分

**何时拆**：跨多个文件、步骤有先后依赖、需要分轮验证，或单条预计改动超过 100 行。

**怎么拆**
1. 每个子任务能独立执行、独立验证，标题里带上验证方式或产出物。
2. 一层 3–7 项；深度够用即止，通常 2–3 层。
3. 顺序：先「盘点/定稿」这类调研步，再实现步，最后回归 + 冒烟。
4. 用 `add_item` 传 `parentId` 挂到父节点；`quest_read` 递归返回 `children`。

**状态**
- 父节点状态由叶子派生，**不能手设**；进度看 `progress: doneLeaves/leaves`。
- 正常推进按叶子走三步；叶子全 `done` 时父节点自动完成。
- 挂起由用户决定；用户挂起叶子后，父级按派生规则显示，不单独写父节点状态。

**别做**
- 不为拆而拆：一条能做完就不建子任务。
- 不建没有验证方式的空壳子任务。

## 工具

| 工具 | 用途 |
|------|------|
| `quest_read` | 读需求树：需求、子任务、状态、证据、计数；`pending` 只看还能推进的未完成叶子，`suspended` 只找回挂起任务 |
| `quest_write` | 写入，`op`：add_req / add_item / set_state / set_evidence / remove；`set_state` 支持 open / running / awaiting / done / suspended |

- **先读再写**：任何 `quest_write` 前先 `quest_read`，id 只有读出来才知道。
- **证据是一张三列表**：**用户每一次回答**（原话）｜**日期**｜**耗时**。一行 = 一轮，**行数就是改了几次**；自动验证全绿的过程与结果**不要写**——用户点头才算证据。
- **回复口径**：正文、标题、表格、结论里提到需求或任务，一律写成 `id + 标题`（如 `r84 dsh-heipm 技术债清理`、`r84-i1 文案同步`）；**禁止单独出现 id**，发送前自查一遍。
- `remove` 只给面板用，**agent 不要调用**。

## 常用写法

```js
quest_write({ op: 'add_req', title: '登录页验证码' })              // → { id: 'r5', seq: 5, state: 'empty' }
quest_write({ op: 'add_item', requirementId: 'r5', title: '生成接口' }) // → { id: 'r5-i1' }
quest_write({ op: 'set_state', itemId: 'r5-i1', state: 'running' })
quest_write({ op: 'set_evidence', itemId: 'r5-i1', evidence: '| 用户每一次回答 | 日期 | 耗时 |\n|---|---|---|\n| 「这里不对」 | 2026-11-20 | 约 20 分钟 |\n| 「好多了」 | 2026-11-20 | 约 15 分钟 |\n| 「可以了」 | 2026-11-20 | 约 5 分钟 |' })
quest_write({ op: 'set_state', itemId: 'r5-i1', state: 'awaiting' })
quest_write({ op: 'set_state', itemId: 'r5-i1', state: 'done' })
quest_write({ op: 'set_state', itemId: 'r5-i1', state: 'suspended', reason: '用户要求先搁置，等接口就绪再做' })
quest_write({ op: 'set_state', itemId: 'r5-i1', state: 'open' })     // 只有用户明确要求恢复
quest_read({ mode: 'suspended' })                                      // 以后回来做时找回挂起任务
```

## 派生规则

- 空需求（无子任务）读出来是 `state: 'empty'`，表示还没拆任务，不是完成。
- 中间节点（有子任务）状态由叶子派生，不能手设；面板显示 `doneLeaves/leaves` 进度。
- 派生优先级：全部叶子 `done` → `done`；否则有 `running` → `running`；否则有 `awaiting` → `awaiting`；否则有 `open` → `open`；剩余未完成叶子全是 `suspended` → `suspended`。需求状态同理。
- `doneLeaves/leaves` 的分母包含挂起任务，挂起不算完成；重新打开或挂起已完成叶子，会撤销父级完成状态。
- 复杂任务可多层嵌套：`add_item` 传 `parentId`，`quest_read` 递归返回 `children`。
- 序号由 `seq` 管理，面板渲染，标题只存纯文字。
