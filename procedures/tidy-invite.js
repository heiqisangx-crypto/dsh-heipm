/** 任务完成后的知识卡整理邀请：只提供选择，不改任何卡。 */
import { randomUUID } from 'node:crypto'

/* 自动回复的固定摘要；完整消息由 tidyAcceptText 带入工作区和回合。 */
export const TIDY_ACCEPT_TEXT = '整理知识卡（来自任务完成提醒：用户已点击同意，授权你自行判断并直接完成整理）。'

export function tidyAcceptText(invite = {}) {
  const turn = Number.isSafeInteger(invite.turn) && invite.turn >= 0 ? `第 ${invite.turn} 轮` : '本次'
  const raw = typeof invite.workspace === 'string' ? invite.workspace.trim() : ''
  const workspace = raw || '当前工作区'
  return [
    `整理知识卡（来自${turn}任务完成提醒：用户已点击同意，授权你自行判断并直接完成整理）。`,
    `范围只限本工作区 \`${workspace}\`：只处理属于本工作区、由本次任务产生或直接影响本次任务的知识卡。不要把“整理知识卡”理解为全库整理；不要处理其他工作区/其他项目的卡、与本次任务无关的旧卡或历史反馈。无法确认归属或相关性的卡只在汇报里列为疑点，不要改动。`,
    '在以上范围内，已经授权你自行判断并直接完成知识卡的新建、优化、重命名、合并和删除：优化包括主类型、Scope、工具依赖、引擎/平台、正文、验证等字段；该新建、改名、合并或删除的按证据自行决定。不需要再向用户展示提案、逐项请示或等待确认。请遵守知识卡写入规范并先查重，合并、重命名、删除前确认不会丢失有效知识；拿不准的保持不动，只在汇报里说明。',
    '完成后用简短中文向用户汇报：新建、优化、重命名、合并、删除了哪些卡（写卡名），各自一句话原因；没有改动也直接说明无需整理。不要贴长篇提案或完整卡正文。',
  ].join('\n')
}

const TIDY_REQUEST = /(?:整理|清理|维护|复盘|体检|审查|梳理).{0,10}(?:知识卡|经验卡|卡片|卡库)|(?:知识卡|经验卡|卡库).{0,8}(?:整理|清理|维护|体检|复盘)|全库整理/
const RUN_MUTATION = /ops_write_file|ops_edit_file|\bwriteFile(?:Sync)?\b|\bappendFile(?:Sync)?\b|\bcreateWriteStream\b|\bmkdir(?:Sync)?\b|\brm(?:Sync)?\b|\bunlink(?:Sync)?\b|\brename(?:Sync)?\b|\bcopyFile(?:Sync)?\b|\bsymlink(?:Sync)?\b|\bexec(?:Sync|File|FileSync)?\b|\bspawn(?:Sync)?\b|child_process|\bapply_patch\b|git\s+(?:add|commit|push|merge|rebase|tag)|npm\s+(?:install|i|uninstall)|pnpm\s+(?:add|install|remove)|sed\s+-i|\btee\b|\bmv\s+[^=]|\bcp\s+[^=]/
const RUN_KNOWLEDGE = /tools\.proc_card\b|\bproc_card\s*\(|proc_inbox_add|proc_report/
const MUTATING_TOOL = /(?:^|_)(?:write|edit|patch|create|delete|remove|move|copy|rename|mkdir|append|replace|save|apply|install|commit|push|upload|download|generate|render|convert|publish|deploy|build|bash|shell|pwsh|powershell|exec|spawn)(?:_|$)/i
const BOOKKEEPING_TOOLS = new Set(['quest_write', 'update_goal', 'timeline_tasks', 'timeline_tree', 'proc_report', 'proc_card', 'proc_inbox_add', 'proc_inbox_list', 'proc_feedback_list', 'proc_find', 'proc_tidy_hint'])
const PROGRESS_CUE = /(?:接下来|下一步|稍后|待会|我继续|将继续|正在(?:处理|进行|检查|修改|实现|排查)|尚未|还没(?:有)?(?:完成|做完)|未完成|先到这里|暂时到这)/i

function objectOf(value) {
  if (value && typeof value === 'object') return value
  if (typeof value !== 'string') return {}
  try { const parsed = JSON.parse(value); return parsed && typeof parsed === 'object' ? parsed : {} } catch { return {} }
}

function textOfMessage(message) {
  const content = message && message.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(block => block && block.type === 'text' && typeof block.text === 'string' ? block.text : '').join('')
}

export function looksFinal(text) {
  const value = String(text || '').trim()
  if (!value) return false
  if (/[?？]$/.test(value)) return false
  return !PROGRESS_CUE.test(value.slice(-180))
}

function isSubagent(agent) {
  const depth = agent && agent.session && agent.session.header ? Number(agent.session.header.delegationDepth || 0) : 0
  return depth > 0
}

export function createTidyInvites(options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  /* 默认只在宿主进程存活期间有效；只有显式测试配置才按时间过期。 */
  const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : Infinity
  const agents = new Map()
  const sessions = new Map()
  const invites = new Map()

  function recordOf(id) {
    const key = String(id)
    if (!sessions.has(key)) sessions.set(key, { activeTurn: null, otherWork: 0, knowledgeWork: 0, goalComplete: false, tasksAwaiting: false, lastText: '', maintenanceRequested: false, skipNextEnd: false })
    return sessions.get(key)
  }

  function cleanup() {
    const timestamp = now()
    for (const [id, invite] of invites) if (invite.expiresAt !== null && invite.expiresAt <= timestamp) invites.delete(id)
  }

  function agentCreated(agent) {
    if (agent && agent.id) agents.set(String(agent.id), agent)
  }

  function agentDisposed(agent) {
    const id = typeof agent === 'object' ? agent && agent.id : agent
    if (id) agents.delete(String(id))
  }

  function turnStart(session, data) {
    const id = session && session.id != null ? String(session.id) : ''
    if (!id) return
    const rec = recordOf(id)
    rec.activeTurn = data && data.turn != null ? data.turn : null
    rec.otherWork = 0
    rec.knowledgeWork = 0
    rec.goalComplete = false
    rec.tasksAwaiting = false
    rec.lastText = ''
    rec.maintenanceRequested = false
  }

  function userMessage(session, data) {
    const id = session && session.id != null ? String(session.id) : ''
    if (!id || !data || !data.source || data.source.kind !== 'user') return
    if (TIDY_REQUEST.test(textOfMessage(data))) recordOf(id).maintenanceRequested = true
    /* 用户已经开启下一轮：上一轮未处理的邀请保留为不可点击的只读记录。 */
    for (const invite of invites.values()) {
      if (invite.sessionId !== id || invite.clickable === false) continue
      invite.clickable = false
      invite.lockedAt = now()
    }
  }

  function assistantMessage(session, data) {
    const id = session && session.id != null ? String(session.id) : ''
    if (!id) return
    const text = textOfMessage(data && data.message).trim()
    if (text) recordOf(id).lastText = text
  }

  function goalChanged(agent, change) {
    const id = agent && agent.id != null ? String(agent.id) : ''
    if (!id) return
    const phase = change && change.goal && change.goal.phase
    if (phase === 'complete') recordOf(id).goalComplete = true
  }

  function toolResult(exec, result) {
    const id = exec && exec.agent && exec.agent.id != null ? String(exec.agent.id) : ''
    if (!id || !exec || result && result.isError) return
    const rec = recordOf(id)
    const name = String(exec.name || '')
    const args = objectOf(exec.arguments)
    if (name === 'quest_write' && args.op === 'set_state' && args.state === 'awaiting' && result && result.value && result.value.ok === true) {
      rec.tasksAwaiting = true
      return
    }
    if (name === 'update_goal' && args.action === 'complete' && result && result.value && result.value.goal && result.value.goal.phase === 'complete') {
      rec.goalComplete = true
      return
    }
    if (BOOKKEEPING_TOOLS.has(name)) {
      if (name === 'proc_card' && !['read', 'list', 'pending', 'inspect', 'changes', 'export', 'tidy_hint', 'review-pending'].includes(String(args.op || 'read'))) rec.knowledgeWork += 1
      if (name === 'proc_report' || name === 'proc_inbox_add') rec.knowledgeWork += 1
      return
    }
    if (name === 'run_code') {
      const code = typeof args.code === 'string' ? args.code : ''
      if (!code) return
      if (RUN_MUTATION.test(code) || /tools\.ops_bash\b/.test(code)) {
        if (RUN_KNOWLEDGE.test(code) && !RUN_MUTATION.test(code)) rec.knowledgeWork += 1
        else rec.otherWork += 1
      } else if (RUN_KNOWLEDGE.test(code)) rec.knowledgeWork += 1
      return
    }
    if (name === 'present') return
    if (MUTATING_TOOL.test(name)) rec.otherWork += 1
  }

  function turnEnd(session, data) {
    const id = session && session.id != null ? String(session.id) : ''
    if (!id) return null
    const rec = recordOf(id)
    const reason = data && data.reason && data.reason.kind
    const turn = data && data.turn != null ? data.turn : rec.activeTurn
    const skip = rec.skipNextEnd
    const maintenance = rec.maintenanceRequested
    rec.skipNextEnd = false
    rec.activeTurn = null
    rec.maintenanceRequested = false
    const goalComplete = rec.goalComplete
    const tasksAwaiting = rec.tasksAwaiting
    const otherWork = rec.otherWork
    const lastText = rec.lastText
    rec.goalComplete = false
    rec.tasksAwaiting = false
    rec.otherWork = 0
    rec.knowledgeWork = 0
    rec.lastText = ''
    if (reason !== 'completed' || skip || maintenance) return null
    if (isSubagent({ session })) return null
    const agent = agents.get(id)
    if (agent && isSubagent(agent)) return null
    let trigger = null
    if (goalComplete) trigger = 'goal'
    else if (tasksAwaiting) trigger = 'tasks'
    else if (otherWork > 0 && looksFinal(lastText)) trigger = 'work'
    if (!trigger) return null
    for (const [inviteId, invite] of invites) if (invite.sessionId === id) invites.delete(inviteId)
    const createdAt = now()
    const headerCwd = fromSession => fromSession && fromSession.header && typeof fromSession.header.cwd === 'string' ? fromSession.header.cwd.trim() : ''
    const workspace = headerCwd(session) || headerCwd(agent && agent.session)
    const invite = { id: 'tidy-' + randomUUID(), sessionId: id, trigger, turn, workspace, clickable: true, createdAt, expiresAt: Number.isFinite(ttlMs) ? createdAt + ttlMs : null }
    invites.set(invite.id, invite)
    return { ...invite }
  }

  function pending() {
    cleanup()
    return [...invites.values()].sort((a, b) => a.createdAt - b.createdAt).map(invite => ({ ...invite }))
  }

  function respond(inviteId, decision) {
    cleanup()
    const invite = invites.get(String(inviteId || ''))
    if (!invite) return { resolved: false, reason: 'expired' }
    if (invite.clickable === false) return { resolved: false, reason: 'locked' }
    if (decision === 'decline') {
      invites.delete(invite.id)
      return { resolved: true, declined: true }
    }
    if (decision !== 'accept') return { resolved: false, reason: 'invalid-decision' }
    const agent = agents.get(invite.sessionId)
    if (!agent || typeof agent.followup !== 'function') {
      invites.delete(invite.id)
      return { resolved: false, reason: 'session-unavailable' }
    }
    const message = { id: randomUUID(), role: 'user', content: [{ type: 'text', text: tidyAcceptText(invite) }], source: { kind: 'user' } }
    const rec = recordOf(invite.sessionId)
    rec.skipNextEnd = true
    try {
      agent.followup(message)
    } catch (error) {
      rec.skipNextEnd = false
      return { resolved: false, reason: 'send-failed', error: error && error.message ? error.message : String(error) }
    }
    invites.delete(invite.id)
    return { resolved: true, accepted: true }
  }

  return { agents, sessions, invites, agentCreated, agentDisposed, turnStart, userMessage, assistantMessage, goalChanged, toolResult, turnEnd, pending, respond }
}

export function observeTidy(ctx, tracker) {
  if (!ctx || typeof ctx.on !== 'function') return () => {}
  const offs = []
  const on = (name, fn) => { try { const off = ctx.on(name, fn); if (typeof off === 'function') offs.push(off) } catch {} }
  on('agent/created', payload => { if (payload && payload.agent) tracker.agentCreated(payload.agent) })
  on('agent/disposed', payload => { if (payload && payload.agent) tracker.agentDisposed(payload.agent) })
  on('goal/changed', payload => { if (payload) tracker.goalChanged(payload.agent, payload.change) })
  on('tools/result', (exec, result) => tracker.toolResult(exec, result))
  on('session/event', (session, event) => {
    if (!session || !event) return
    const data = event.data
    if (event.type === 'turn/start') tracker.turnStart(session, data)
    else if (event.type === 'user/message') tracker.userMessage(session, data)
    else if (event.type === 'assistant/message') tracker.assistantMessage(session, data)
    else if (event.type === 'turn/end') tracker.turnEnd(session, data)
  })
  return () => { for (const off of offs.reverse()) { try { off() } catch {} } }
}
