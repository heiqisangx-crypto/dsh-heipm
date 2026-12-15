---
name: quest-list
description: 维护任务清单：开始做某条时标 running、做完写证据标 awaiting、用户验收后才标 done；用户提出「新需求」时也用它拆任务。
whenToUse: 用户要开始或继续做任务清单里的某一条、说某条做完了、给出验收结论，或提出「新需求」时。
---

# quest-list（任务清单）

> **触发**：开始/继续做某条、报告做完、给出验收结论、提出「新需求」时。
> **存储**：项目需求和开发任务统一通过 `quest_read`、`quest_write` 管理，存储在项目下的 `.dsh/dsh-heipm/quest.db`（SQLite）。
> **范围**：禁止读写旧版 Markdown 任务清单。独立的 Bug 登记表（`buglist.md`）不受此限制，可正常读写和维护。

## 三步状态流转（必须，不许跳步）

1. **开工前** `set_state` → `running`。
2. **做完** 先 `set_evidence` 写证据，再 `set_state` → `awaiting`。
3. **用户验收后** 才 `set_state` → `done`；没验收就置 done 等于伪造证据。

状态含义：`open` 未完成 / `running` 执行中 / `awaiting` 写完待验证 / `done` 已验证。

## 复杂任务拆分

**何时拆**：跨多个文件、步骤有先后依赖、需要分轮验证，或单条预计改动超过 100 行。

**怎么拆**
1. 每个子任务能独立执行、独立验证，标题里带上验证方式或产出物。
2. 一层 3–7 项；深度够用即止，通常 2–3 层。
3. 顺序：先「盘点/定稿」这类调研步，再实现步，最后回归 + 冒烟。
4. 用 `add_item` 传 `parentId` 挂到父节点；`quest_read` 递归返回 `children`。

**状态**
- 父节点状态由叶子派生，**不能手设**；进度看 `progress: doneLeaves/leaves`。
- 按叶子走三步流转；叶子全 `done` 时父节点自动完成。

**别做**
- 不为拆而拆：一条能做完就不建子任务。
- 不建没有验证方式的空壳子任务。

## 工具

| 工具 | 用途 |
|------|------|
| `quest_read` | 读需求树：需求、子任务、状态、证据、计数 |
| `quest_write` | 写入，`op`：add_req / add_item / set_state / set_evidence / remove |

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
```

## 派生规则

- 空需求（无子任务）读出来是 `state: 'empty'`，表示还没拆任务，不是完成。
- 中间节点（有子任务）状态由叶子派生，不能手设；面板显示 `doneLeaves/leaves` 进度。
- 叶子全 `done` 时需求自动完成，重新打开子任务会撤销。
- 复杂任务可多层嵌套：`add_item` 传 `parentId`，`quest_read` 递归返回 `children`。
- 序号由 `seq` 管理，面板渲染，标题只存纯文字。
