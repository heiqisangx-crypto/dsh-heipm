import { notice } from './injection.js'

const seen = new WeakMap()
const SAFE = /^[A-Za-z][\w.-]{0,63}$/
function detail(exec, result) {
  const info = result?.error?.info
  if (!result?.isError || info?.code !== 'INVALID_ARGS') return null
  const props = exec?.definition?.parameters?.properties ?? exec?.schema?.parameters?.properties ?? exec?.schema?.properties ?? {}
  const args = exec?.arguments && typeof exec.arguments === 'object' ? exec.arguments : {}
  const field = Object.keys(props).find(key => Array.isArray(props[key]?.enum)
    && !props[key].enum.some(value => Object.is(value, args[key])))
  if (!field && exec?.name!=='run_code') return null
  const safeTool = SAFE.test(exec.name) ? exec.name : 'tool'
  const safeField=field ? (SAFE.test(field) ? field : 'field') : 'ptc'
  return { tool:safeTool, field:safeField, category:`${safeTool}:INVALID_ARGS:enum` }
}
function observe(ctx, record, exec, result, enabled) {
  try {
    const found = detail(exec,result)
    if (!found) return null
    const agent = exec.agent?.id ?? ''
    let state = seen.get(ctx)
    if (!state) { state={calls:new Set(),counts:new Map()}; seen.set(ctx,state) }
    const call = `${agent}:${exec.callId ?? exec.rootCallId ?? ''}`
    if (state.calls.has(call)) return found
    state.calls.add(call)
    if (state.calls.size>512) state.calls.delete(state.calls.values().next().value)
    const key = `${agent}:${found.category}:${found.field}`
    const recurrence = (state.counts.get(key) ?? 0)+1
    state.counts.set(key,recurrence)
    const data={tool:found.tool,field:found.field,category:found.category,recurrence}
    try { record?.(agent,'error',data) } catch {}
    if (enabled && recurrence>1) try { record?.(agent,'correction',data) } catch {}
    return {...found,recurrence,key}
  } catch { return null }
}

/** Observe schema-confirmed enum failures; preserve the result and waterfall chain. */
export function observeErrors(ctx, record, enabled=false) {
  if (!ctx || typeof ctx.on!=='function') return () => {}
  const run = (exec,result) => observe(ctx,record,exec,result,enabled)
  const text = field => `工具 ${field.tool} 的 ${field.field} 参数不符合 schema 枚举；请核对允许值，不要猜测或提高权限。`
  ctx.on('tools/result',(exec,result)=>{ run(exec,result) })
  ctx.on('tools/post-execute',async (exec,result,next)=>{
    let found=null
    try { found=run(exec,result) } catch {}
    const decision=await next()
    if (!enabled || !found || (found.recurrence<2 && found.tool!=='run_code') || decision?.kind!=='accept') return decision
    try {
      const context=notice(text(found),[`correction:${found.key}`])
      return {...decision,additionalContexts:[...(decision.additionalContexts ?? []),context]}
    } catch { return decision }
  })
  return () => {}
}
