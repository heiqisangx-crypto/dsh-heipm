import {findCards,reportDir,searchProfile} from './tools.js'
import {digest,injectContext,seenKeys,shadowCandidates} from './injection.js'

function task(messages) {
  const message = messages.findLast(m=>m.role==='user' && m.source?.kind==='user')
  const input = message?.content.filter(c=>c.type==='text').map(c=>c.text).join(' ') ?? ''
  if (!input || /暂停|停止|叫停|先别|不要|不用|只查|只看|只列|进度|总结|解释|什么是|[?？]|\b(stop|pause|status)\b/i.test(input)) return
  const stage = /报错|失败|异常|error/i.test(input) ? 'error' : /测试|验证|回归|test/i.test(input) ? 'test'
    : /修复|修改|实现|开发|新增|fix|implement/i.test(input) ? 'implementation' : /需求核对|核对需求|盘点/.test(input) ? 'requirements' : null
  if (!stage) return
  const targetPath = input.match(/(?:^|\s)([\w.-]+(?:[\\/][\w.-]+){1,5}(?:[\\/]\w[\w.-]*)?)(?=\s|$)/)?.[1]
  const searchText = targetPath ? input.replace(targetPath,' ') : input
  const tokens = searchText.slice(0,1000).match(/[\p{Script=Han}]{2,32}|[a-z][\w-]{2,36}/giu) ?? []
  const keyword = [...new Set(tokens)].slice(0,12).join(' ')
  if (keyword) return {stage,keyword,targetPath}
}
export function observeShadow(ctx,backend,record,{enabled=false,handoff}={}) {
  ctx.on('agent/pre-step',async (payload,next)=>{
    const decision = await next()
    const {agent,signal} = payload
    if (decision.kind==='reject' || signal.aborted || !decision.messages?.length) return decision
    try {
      const session=agent.session, project=reportDir(ctx,{agent})
      if (!project || session.header.delegationDepth>0) return decision
      const job=task(decision.messages)
      if (!job) return decision
      const {unit}=backend.ledger.scope(project,String(agent.id))
      const profile=searchProfile(ctx,agent,project,job.targetPath)
      if (!job.targetPath) Object.assign(profile,{directory:null,engine:null,version:null,projectKey:null,projectAliases:[],stacks:[]})
      const context=digest([agent.id,project,profile,unit])
      const result=findCards('.',job.keyword,6,backend,profile,{stage:job.stage})
      if (job.stage==='requirements') {
        const entry=findCards('.','project-flow',1,backend,profile).cards.find(c=>c.card==='workflow-project')
        if (entry && !result.cards.some(c=>c.card===entry.card)) result.cards.unshift(entry)
      }
      const shadow=shadowCandidates(result,job.stage,context,backend.lookup,seenKeys(session),600)
      record(agent,'shadow',{stage:job.stage,count:shadow.candidates.length,bytes:shadow.bytes,
        targetKnown:Boolean(job.targetPath && profile.directory),keys:shadow.candidates.map(c=>c.key),
        references:result.cards.filter(c=>c.mode==='summary').length})
      if (!enabled || !job.targetPath || profile.directory===null || signal.aborted) return decision
      const extra=[handoff?.(payload,project,unit),injectContext(shadow)].filter(Boolean)
      return extra.length ? {...decision,messages:[...decision.messages,...extra]} : decision
    } catch { return decision }
  },{prepend:true})
}
