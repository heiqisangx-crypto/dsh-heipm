import { reportDir } from './tools.js'
import { createHmac, randomBytes } from 'node:crypto'

export function observeUsage(ctx, backend) {
  const {ledger} = backend
  const failures = new Map(), salt = randomBytes(32)
  ctx.on('agent/inbox/claimed',({agent,turn})=>{
    if (!agent?.id) return
    const project = reportDir(ctx,{agent})
    const session = String(agent.id)
    const current = ledger.scope(project,session)
    ledger.bind(project,session,current.unit,turn)
  })
  ctx.on('tools/result',(exec,result)=>{
    if (!exec.agent?.id || !exec.callId) return
    const args = exec.arguments ?? {}
    const project = reportDir(ctx,exec,exec.name.startsWith('proc_') || exec.name==='quest_write' ? args.projectPath : undefined)
    if (exec.name==='quest_write' && args.op==='set_state' && !result.isError && result.value?.ok) {
      const receipt = result.value.result
      if (Array.isArray(args.itemIds)) {
        if (!receipt?.updated || !Array.isArray(receipt.failed)) return
        const failed = new Set(receipt.failed.map(row=>row.id))
        const ids = args.itemIds.map(String).filter(id=>!failed.has(id))
        // The store counts repeated successful IDs before deduplication.
        if (ids.length!==receipt.updated) return
        ledger.task(project,exec,{ids:[...new Set(ids)],state:args.state})
      } else if (receipt) ledger.task(project,exec,receipt)
      return
    }
    if (exec.name==='proc_find' && !result.isError) {
      // Maintenance searches are not workflow adoption or pending work.
      if (args.maintenance !== true) {
        ledger.event(project,exec,'find',{outcome:result.value.total ? 'match' : 'miss'})
        for (const hit of result.value.cards) {
          const card = backend.lookup(hit.card)
          if (card) ledger.event(project,exec,'hit',{...card, outcome:hit.mode})
        }
      }
    } else if (exec.name==='proc_card' && !result.isError && args.op==='read') {
      // Maintenance/dedupe reads are not workflow adoption.
      if (args.maintenance !== true && result.value?.maintenance !== true) ledger.event(project,exec,'read',result.value)
    } else if (!/^(proc_|quest_|timeline_)/.test(exec.name) && !['run_code','multi_tool_use.parallel'].includes(exec.name)) {
      if (!ledger.event(project,exec,'step',{outcome:result.isError ? 'error' : 'ok'})) return
      const {unit} = ledger.scope(project,String(exec.agent.id))
       const key = createHmac('sha256',salt).update(JSON.stringify([project,unit,exec.agent.id,exec.name,args])).digest('hex')
      const root = exec.rootCallId ?? exec.callId
       if (failures.has(key) && failures.get(key)!==root) ledger.event(project,exec,'retry')
      if (result.isError) failures.set(key,root)
      else failures.delete(key)
      if (failures.size>256) failures.delete(failures.keys().next().value)
    }
  })
}
