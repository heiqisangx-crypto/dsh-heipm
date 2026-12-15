import { digest, notice, seenKeys } from './injection.js'
const byteLength = text => Buffer.byteLength(text, 'utf8')
export const routeChanged = (selection, header) => {
  const previous = header?.config ?? header
  return Boolean(previous && selection && typeof previous.provider === 'string' && previous.provider
    && typeof previous.model === 'string' && previous.model
    && selection.provider && selection.model
    && (selection.provider !== previous.provider || selection.model !== previous.model))
}

export function createHandoff(ctx, backend) {
  const starts = new Map()
  const issued = new Set()
  ctx.on('agent/created', ({agent,source}) => {
    if (source === 'resume' || source === 'compact') starts.set(String(agent.id), source)
    else starts.delete(String(agent.id))
  })
  ctx.on('agent/disposed', ({agent}) => starts.delete(String(agent.id)))
  return (payload, project, unit) => {
    const agent = payload?.agent, session = agent?.session
    const reason = starts.get(String(agent?.id ?? ''))
    if (!session || !project || session.header?.delegationDepth > 0) return null
    const scope = /^[\w:-]{1,80}$/.test(String(unit)) ? String(unit) : 'session'
    const previous = session.requestHeader?.()
    const changed = routeChanged(payload.modelSelection, previous)
    if (!reason && !changed) return null
    if (reason) starts.delete(String(agent.id))
    const key = digest([agent.id,project,scope,reason,session.seq,previous?.config?.provider,previous?.config?.model,
      payload.modelSelection?.provider,payload.modelSelection?.model])
    if (issued.has(key) || seenKeys(session).has(key)) return null
    let pending = null
    try { pending = backend.ledger.pending(project,{agent:{id:agent.id}}).length } catch {}
    const text = [
      `经验交接补充（${reason === 'compact' ? '压缩后' : reason === 'resume' ? '恢复后' : '模型路由变化'}）`,
      `当前工作单元：${scope}。只按用户本轮明确指示继续，不跨单元扩展。`,
      `暂停或待验收事项：不得自动续跑或代为验收。`,
      `待反馈经验：${pending == null ? '状态未知' : `${pending} 条`}；以当前会话记录为准。`,
      `最近验证与未解决事项：本交接不推断，先核对本会话最新验证记录。`,
    ].join('\n')
    if (byteLength(text) > 700) return null
    issued.add(key)
    return notice(text,[key])
  }
}
