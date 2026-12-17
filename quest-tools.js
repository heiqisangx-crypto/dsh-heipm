// Agent-facing quest tools. Registered only while the quest-list sub-plugin runs.
import {
  readTree, addRequirement, addItem, setItemState, setItemEvidence, removeNode,
  setItemsState, setItemsEvidence, addItems,
} from './quest-store.js'

const STATE_VALUES = ['open', 'running', 'awaiting', 'done', 'suspended']
const BATCH_LIMIT = 200

/** 显式给了 itemIds 就走批量（跳过失败项）；否则退回单条旧语义。 */
function batchIds(args) {
  return Array.isArray(args.itemIds) ? args.itemIds.map(id => String(id)) : null
}

function capBatch(op, ids) {
  if (!ids.length) throw new Error(op + ' needs at least one id in itemIds')
  if (ids.length > BATCH_LIMIT) throw new Error('itemIds accepts at most ' + BATCH_LIMIT + ' ids; split into batches')
  return ids
}

/** 数整棵树有多少个节点，用来挡一次挂太多。 */
function countNodes(nodes) {
  let total = 0
  for (const node of Array.isArray(nodes) ? nodes : []) {
    total += 1
    if (node && Array.isArray(node.items)) total += countNodes(node.items)
  }
  return total
}

function capTree(nodes) {
  const total = countNodes(nodes)
  if (!total) throw new Error('add_item needs at least one node in items')
  if (total > BATCH_LIMIT) throw new Error('items accepts at most ' + BATCH_LIMIT + ' nodes; split into batches')
  return nodes
}

const READ_SCHEMA = {
  type: 'object',
  properties: {
    projectPath: {
      type: 'string',
      description: 'Absolute path of the project whose task list to read; defaults to the current session working directory.',
    },
    mode: {
      type: 'string',
      enum: ['summary', 'requirement', 'full', 'pending', 'suspended'],
      description: 'summary (default) returns requirement-level overview only; pending returns actionable unfinished leaves (open/running/awaiting) across all requirements, hiding suspended and done; suspended returns only parked leaves with their suspend reason and time; requirement returns one requirement subtree (non-done leaves including suspended unless includeDone); full returns everything (can be 100k+ chars, use only when truly needed).',
    },
    requirementId: {
      type: 'string',
      description: 'Required when mode=requirement: the requirement id (e.g. r84).',
    },
    withEvidence: {
      type: 'boolean',
      description: 'Include full evidence text; defaults to false to keep the payload small.',
    },
    includeDone: {
      type: 'boolean',
      description: 'Include finished (done) items; defaults to false — done requirements and done leaf tasks are skipped. Suspended is not done.',
    },
    leafOnly: {
      type: 'boolean',
      description: 'Return only leaf tasks instead of the nested tree; defaults to true to keep the payload small.',
    },
    limit: {
      type: 'number',
      description: 'Max leaf tasks per page (default 60, max 100). Pair it with offset to page through a big requirement.',
    },
    offset: {
      type: 'number',
      description: 'Leaf offset for paging; defaults to 0. Use page.nextOffset from the previous call.',
    },
  },
  additionalProperties: false,
}

const WRITE_SCHEMA = {
  type: 'object',
  properties: {
    op: {
      type: 'string',
      enum: ['add_req', 'add_item', 'set_state', 'set_evidence', 'remove'],
      description: 'Which write to perform.',
    },
    projectPath: {
      type: 'string',
      description: 'Absolute path of the project; defaults to the current session working directory.',
    },
    requirementId: {
      type: 'string',
      description: 'Target requirement id, required by add_item. Use quest_read to find it.',
    },
    itemId: {
      type: 'string',
      description: 'Target task id, required by set_state, set_evidence and remove.',
    },
    itemIds: {
      type: 'array',
      items: { type: 'string' },
      description: 'Batch targets for set_state / set_evidence: one transaction, one revision bump. Unknown ids and intermediate nodes are skipped and reported in failed. Max 200 ids; takes precedence over itemId.',
    },
    items: {
      type: 'array',
      description: 'Tree of tasks for add_item: each node is {title, evidence?, items?: [...]}. One transaction, one revision bump; blank titles skip that branch and are reported in failed. Max 200 nodes; takes precedence over title.',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          evidence: { type: 'string' },
          items: { type: 'array', items: { type: 'object' } },
        },
      },
    },
    parentId: {
      type: 'string',
      description: 'Parent task id for add_item. Applies to the single title or the top-level nodes of items; omit to add at top level.',
    },
    title: {
      type: 'string',
      description: 'Plain title text. Never include the sequence number or a state marker.',
    },
    state: {
      type: 'string',
      enum: STATE_VALUES,
      description: 'Target state for set_state. Any leaf may be suspended including a done one; restoring defaults to open.',
    },
    reason: {
      type: 'string',
      description: 'Why the task is suspended. Required when state is suspended including batch calls; the server records the time. Ignored for other states.',
    },
    evidence: {
      type: 'string',
      description: 'Evidence for set_evidence, as a 3-column Markdown table: one row per user reply (quote), with its date and time spent; the row count is how many rounds it took. Do not paste automated test output.',
    },
  },
  required: ['op'],
  additionalProperties: false,
}

const READ_OUTPUT = {
  type: 'object',
  properties: {
    mode: { type: 'string' },
    requirements: { type: 'array', items: { type: 'object' } },
    requirement: { type: 'object' },
    omitted: { type: 'number' },
    notice: { type: 'string' },
    counts: { type: 'object' },
    revision: { type: 'number' },
  },
}

const WRITE_OUTPUT = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    result: { type: 'object' },
  },
}

function textResult(value) {
  // 紧凑输出：模型读紧凑 JSON 无压力，2 空格缩进会让体积翻 1.5 倍。
  return { type: 'text', text: JSON.stringify(value) }
}

/** 子任务可能有多层：递归带上 children，空数组不输出保持体积。 */
function toItem(item, withEvidence) {
  const out = { id: item.id, title: item.title, state: item.state }
  if (item.state === 'suspended' && item.suspendReason !== undefined) {
    out.suspendReason = item.suspendReason
    out.suspendedAt = item.suspendedAt ?? null
  }
  if (withEvidence && item.evidence) out.evidence = item.evidence
  if (item.nested) out.progress = item.doneLeaves + '/' + item.leaves
  if (item.children && item.children.length) out.children = item.children.map(child => toItem(child, withEvidence))
  return out
}

/** 需求级只给进度，不给 item：95 条需求从十万字符压到一万五。 */
function countLeaves(items) {
  let leaves = 0
  let done = 0
  const walk = nodes => {
    for (const node of nodes || []) {
      const children = node.children || []
      if (!children.length) {
        leaves += 1
        if (node.state === 'done') done += 1
      } else {
        walk(children)
      }
    }
  }
  walk(items)
  return { leaves, done }
}

/** 拍平叶子：pending 排除挂起；onlySuspended 只取挂起；其余默认保留挂起、只按需隐藏已完成。 */
function collectLeaves(items, { includeDone = false, includeSuspended = true, onlySuspended = false } = {}) {
  const leaves = []
  let hiddenDone = 0
  let hiddenSuspended = 0
  const walk = nodes => {
    for (const node of nodes || []) {
      const children = node.children || []
      if (!children.length) {
        const suspended = node.state === 'suspended'
        if (onlySuspended) {
          if (suspended) leaves.push(node)
          else if (node.state === 'done') hiddenDone += 1
        } else if (!includeDone && node.state === 'done') hiddenDone += 1
        else if (!includeSuspended && suspended) hiddenSuspended += 1
        else leaves.push(node)
      } else {
        walk(children)
      }
    }
  }
  walk(items)
  return { leaves, hiddenDone, hiddenSuspended }
}

/** 只取叶子并分页：一条大需求（r41 有 116 个子任务）也能压到可控体积，且能翻页取全。 */
function flattenLeaves(items, limit, offset, includeDone, includeSuspended = true) {
  const { leaves, hiddenDone, hiddenSuspended } = collectLeaves(items, { includeDone, includeSuspended })
  return {
    shown: leaves.slice(offset, offset + limit),
    total: leaves.length,
    hiddenDone,
    hiddenSuspended,
  }
}

function describeRequirement(req, options) {
  const progress = countLeaves(req.items)
  const out = { id: req.id, seq: req.seq, title: req.title, state: req.state, leaves: progress.leaves, done: progress.done }
  if (!options.withItems) return out
  if (options.leafOnly) {
    const { shown, total, hiddenDone, hiddenSuspended } = flattenLeaves(req.items, options.limit, options.offset, options.includeDone)
    out.items = shown.map(item => {
      const leaf = { id: item.id, title: item.title, state: item.state }
      if (item.state === 'suspended' && item.suspendReason !== undefined) {
        leaf.suspendReason = item.suspendReason
        leaf.suspendedAt = item.suspendedAt ?? null
      }
      if (options.withEvidence && item.evidence) leaf.evidence = item.evidence
      return leaf
    })
    const returned = shown.length
    const nextOffset = options.offset + returned
    out.page = {
      offset: options.offset,
      limit: options.limit,
      total,
      returned,
      remaining: Math.max(0, total - nextOffset),
      nextOffset: nextOffset < total ? nextOffset : null,
      // 被过滤掉的完成/挂起叶子数：不报就成了静默丢数据。
      hiddenDone,
      hiddenSuspended,
    }
  } else {
    out.items = req.items.map(item => toItem(item, options.withEvidence))
  }
  return out
}

const SUMMARY_NOTICE_BYTES = 30000

function describeTree(tree, mode, requirementId, options) {
  const requirements = tree.requirements || []
  if (mode === 'requirement') {
    const req = requirements.find(entry => entry.id === requirementId)
    if (!req) throw new Error('没有这个需求：' + requirementId + '（先用 quest_read() 的 summary 看 id）')
    return {
      revision: tree.revision,
      counts: tree.counts,
      mode,
      requirement: describeRequirement(req, { ...options, withItems: true }),
    }
  }
  const visible = requirements.filter(req => options.includeDone || req.state !== 'done')
  if (mode === 'pending') {
    // 还能推进的未完成叶子：挂起任务默认不打扰当前工作。
    const all = []
    let hiddenDone = 0
    let hiddenSuspended = 0
    for (const req of visible) {
      const flat = collectLeaves(req.items, { includeDone: options.includeDone, includeSuspended: false })
      hiddenDone += flat.hiddenDone
      hiddenSuspended += flat.hiddenSuspended
      for (const leaf of flat.leaves) {
        all.push({ req: req.id, id: leaf.id, title: leaf.title, state: leaf.state })
      }
    }
    const shown = all.slice(options.offset, options.offset + options.limit)
    const nextOffset = options.offset + shown.length
    return {
      revision: tree.revision,
      counts: tree.counts,
      mode: 'pending',
      leaves: all.length,
      page: {
        offset: options.offset,
        limit: options.limit,
        total: all.length,
        returned: shown.length,
        remaining: Math.max(0, all.length - nextOffset),
        nextOffset: nextOffset < all.length ? nextOffset : null,
        hiddenDone,
        hiddenSuspended,
      },
      items: shown,
    }
  }
  if (mode === 'suspended') {
    // 以后回来做时，只取挂起任务及其原因和时间。
    const all = []
    for (const req of requirements) {
      for (const leaf of collectLeaves(req.items, { onlySuspended: true }).leaves) {
        all.push({
          req: req.id,
          id: leaf.id,
          title: leaf.title,
          state: leaf.state,
          suspendReason: leaf.suspendReason ?? null,
          suspendedAt: leaf.suspendedAt ?? null,
        })
      }
    }
    const shown = all.slice(options.offset, options.offset + options.limit)
    const nextOffset = options.offset + shown.length
    return {
      revision: tree.revision,
      counts: tree.counts,
      mode: 'suspended',
      leaves: all.length,
      page: {
        offset: options.offset,
        limit: options.limit,
        total: all.length,
        returned: shown.length,
        remaining: Math.max(0, all.length - nextOffset),
        nextOffset: nextOffset < all.length ? nextOffset : null,
      },
      items: shown,
    }
  }
  const listMeta = {
    requirementsTotal: requirements.length,
    requirementsShown: visible.length,
    doneHidden: requirements.length - visible.length,
  }
  if (mode === 'full') {
    return {
      revision: tree.revision,
      counts: tree.counts,
      mode,
      ...listMeta,
      requirements: visible.map(req => describeRequirement(req, { ...options, withItems: true })),
    }
  }
  return {
    revision: tree.revision,
    counts: tree.counts,
    mode: 'summary',
    ...listMeta,
    requirements: visible
      .map(req => describeRequirement(req, { withItems: false })),
  }
}

/** 超阈值就加一句提示：别让一次查询把上下文吃掉。 */
function withSizeNotice(value) {
  // 与实际输出同口径：render 现在是紧凑 JSON。
  const size = JSON.stringify(value).length
  if (size > SUMMARY_NOTICE_BYTES) {
    value.notice = '本次返回 ' + size + ' 字符，偏大：改用 leafOnly=true / 更小的 limit，或只看未完成需求（includeDone=false）'
  }
  return value
}

export function readQuestTool(getDb) {
  return {
    name: 'quest_read',
    description: 'Read the project task list. Default mode=summary returns requirement-level overview only (small); '
      + 'pass mode=requirement + requirementId to get one subtree with item ids; mode=full returns everything (large).',
    parameters: READ_SCHEMA,
    output: { schema: READ_OUTPUT, render: (args, value) => [textResult(value)] },
    async execute(args, exec) {
      const db = await getDb(args.projectPath, exec)
      const mode = ['summary', 'requirement', 'full', 'pending', 'suspended'].includes(args.mode) ? args.mode : 'summary'
      const requirementId = String(args.requirementId || '').trim()
      if (mode === 'requirement' && !requirementId) throw new Error('mode=requirement 需要 requirementId')
      const requestedLimit = Number(args.limit)
      const limit = Number.isFinite(requestedLimit) ? Math.max(1, Math.min(100, Math.floor(requestedLimit))) : 60
      const requestedOffset = Number(args.offset)
      const offset = Number.isFinite(requestedOffset) ? Math.max(0, Math.floor(requestedOffset)) : 0
      const options = {
        withEvidence: args.withEvidence === true,
        includeDone: args.includeDone === true,
        leafOnly: args.leafOnly !== false,
        limit,
        offset,
      }
      const result = withSizeNotice(describeTree(readTree(db), mode, requirementId, options))
      // 传了超过上限的 limit：明确告知已压回，别让调用方以为拿到了全量。
      if (Number.isFinite(requestedLimit) && requestedLimit > limit) {
        result.notice = (result.notice ? result.notice + '；' : '') + 'limit 上限 100，本次已按 ' + limit + ' 返回；要全部请用 offset 翻页'
      }
      return result
    },
  }
}

export function writeQuestTool(getDb) {
  return {
    name: 'quest_write',
    description: 'Write to the project task list. '
      + 'add_req adds a requirement, add_item adds a task under one, set_state changes a task state (open/running/awaiting/done/suspended); suspending requires reason and records the server time, '
      + 'set_evidence records the proof for a task, remove deletes a node. '
      + 'set_state and set_evidence take itemIds to write many nodes at once. '
      + 'add_item takes items to add a whole tree of tasks at once. '
      + 'Tasks with subtasks derive their state from the leaves and cannot be set directly.',
    parameters: WRITE_SCHEMA,
    output: { schema: WRITE_OUTPUT, render: (args, value) => [textResult(value)] },
    async execute(args, exec) {
      const op = String(args.op || '')
      const db = await getDb(args.projectPath, exec)
      if (op === 'add_req') {
        if (!args.title) throw new Error('add_req needs a title')
        return { ok: true, result: addRequirement(db, args.title) }
      }
      if (op === 'add_item') {
        if (!args.requirementId) throw new Error('add_item needs a requirementId')
        if (Array.isArray(args.items)) return { ok: true, result: addItems(db, args.requirementId, capTree(args.items), args.parentId) }
        if (!args.title) throw new Error('add_item needs a title')
        return { ok: true, result: addItem(db, args.requirementId, args.title, args.evidence, args.parentId) }
      }
      if (op === 'set_state') {
        if (!STATE_VALUES.includes(args.state)) throw new Error('set_state needs a valid state')
        const reason = args.state === 'suspended' ? args.reason : undefined
        if (args.state === 'suspended' && !String(reason ?? '').trim()) throw new Error('set_state to suspended needs a reason')
        const batch = batchIds(args)
        if (batch) return { ok: true, result: setItemsState(db, capBatch(op, batch), args.state, reason) }
        if (!args.itemId) throw new Error('set_state needs an itemId')
        return { ok: true, result: setItemState(db, args.itemId, args.state, reason) }
      }
      if (op === 'set_evidence') {
        const batch = batchIds(args)
        if (batch) return { ok: true, result: setItemsEvidence(db, capBatch(op, batch), args.evidence) }
        if (!args.itemId) throw new Error('set_evidence needs an itemId')
        return { ok: true, result: setItemEvidence(db, args.itemId, args.evidence) }
      }
      if (op === 'remove') {
        if (!args.itemId) throw new Error('remove needs an itemId')
        return { ok: true, result: removeNode(db, args.itemId) }
      }
      throw new Error('Unknown op: ' + op)
    },
  }
}

/**
 * 注册两个工具，返回取消函数；没拿到 tools 服务时返回 null。
 * 不能返回空函数：调用方会把它当成"已注册"，轮询补注册就永远不跑了。
 */
export function registerQuestTools(ctx, getDb) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') return null
  const offs = []
  try {
    offs.push(ctx.tools.register(readQuestTool(getDb)))
    offs.push(ctx.tools.register(writeQuestTool(getDb)))
  } catch (error) {
    for (const off of offs) { try { off() } catch {} }
    ctx.logger?.warn?.('dsh-heipm: quest tools registration failed: ' + (error && error.message))
    return null
  }
  return () => { for (const off of offs) { try { off() } catch {} } }
}
