import { insertVersion, lookupCard, transaction } from './store.js'
import { readStructure } from './structure.js'
import { renderCardMarkdown } from './model.js'

export function createEditor(db, notes, hooks = {}) {
  const LIST_FIELDS = { triggers: 'string', anchors: 'string', checks: 'string', notes: 'string' }

  // 一次保存最多归档一条反馈（inbox 快照或反馈编号二选一）。
  function archiveFeedback(project, input, version) {
    if (input.inbox != null && input.feedbackSeq != null) throw new Error('inbox 与 feedbackSeq 只能提交一个')
    if (input.feedbackSeq != null) {
      if (typeof notes.resolveCardfix !== 'function') throw new Error('反馈归档不可用')
      notes.resolveCardfix(project, input.feedbackSeq, version)
      return { feedbackResolved: true }
    }
    if (input.inbox) {
      notes.resolveNote(project, input.inbox, version)
      return { archived: true }
    }
    return { archived: false }
  }

  // File sync: export writes artifacts, apply must be confirmed explicitly.
  function syncOp(input) {
    if (!hooks.sync) throw new Error('文件同步不可用')
    const dir = String(input.dir ?? '').trim()
    if (!dir) throw new Error('需要 dir（导出目录的绝对路径）')
    if (input.op === 'export') return hooks.sync.exportCards(dir)
    if (input.op === 'changes') return { rows: hooks.sync.changes(dir) }
    return hooks.sync.apply(dir, input.confirm === true)
  }

  function editCard(project, input) {
    const { op, name, body, rev } = input
    if (op === 'export' || op === 'changes' || op === 'apply') return syncOp(input)
    if (op === 'pending' || op === 'inspect' || op === 'publish' || op === 'reject') return review(project, input)
    if (typeof name !== 'string' || !name.trim() || /[\x00-\x1f\\/:*?"<>|]/.test(name)) throw new Error('Invalid name')
    if (op === 'read') {
      const row = lookupCard(db,name)
      if (!row) throw new Error('找不到卡：'+name)
      return {...row, card: readStructure(db, row)}
    }
    if (op === 'set') return setField(project, name, input)
    if (op === 'save') return saveCard(project, name, input)
    if (!['create','update'].includes(op) || typeof body !== 'string' || !/^# +\S/m.test(body)) throw new Error('Invalid card content')
    if (input.reviewed !== true) throw new Error('仅可提交已核对、可全局共享的内容')
    return transaction(db,()=>{
      const current = op==='update' ? lookupCard(db,name) : null
      if (op==='update' && (!current || current.rev!==rev || current.id!==input.id)) throw new Error('Stale card')
      const saved = insertVersion(db,{id:current?.id,rev,name:current?.name ?? name,body,reviewed:true,source:project})
      return { ...saved, ...archiveFeedback(project, input, saved) }
    })
  }
  function setField(project, name, input) {
    const row = lookupCard(db,name)
    if (!row) throw new Error('找不到卡：'+name)
    if (input.rev !== undefined && input.rev !== row.rev) throw new Error('Stale card')
    if (input.reviewed !== true) throw new Error('仅可提交已核对、可全局共享的内容')
    const card = readStructure(db, row)
    if (!card.title) card.title = name
    const { field, value } = input
    if (typeof field !== 'string' || !field) throw new Error('set 需要 field')
    if (field === 'title') {
      if (typeof value !== 'string' || !value.trim()) throw new Error('title 不能为空')
      card.title = value.trim()
    } else if (field === 'summary') {
      card.summary = String(value ?? '')
      card.meta['适用范围'] = card.summary
    } else if (field.startsWith('meta.')) {
      const key = field.slice(5)
      if (!key) throw new Error('meta 需要字段名')
      if (value === null || value === '') delete card.meta[key]
      else card.meta[key] = String(value)
    } else if (LIST_FIELDS[field]) {
      if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new Error(field + ' 需要字符串数组')
      card[field] = value.map(item => item.trim()).filter(Boolean)
    } else if (field === 'steps') {
      if (!Array.isArray(value)) throw new Error('steps 需要数组')
      card.steps = value.map((item, index) => {
        if (!item || typeof item.text !== 'string') throw new Error('steps[' + index + '] 需要 text')
        const kind = item.kind ?? 'step'
        if (!['step','preferred','blocked'].includes(kind)) throw new Error('steps[' + index + '] kind 非法')
        return { kind, text: item.text.trim(), body: Array.isArray(item.body) ? item.body : [] }
      })
    } else if (field === 'antipatterns') {
      if (!Array.isArray(value)) throw new Error('antipatterns 需要数组')
      card.antipatterns = value.map((item, index) => {
        if (!item || typeof item.wrong !== 'string' || typeof item.why !== 'string') throw new Error('antipatterns[' + index + '] 需要 wrong/why')
        return { wrong: item.wrong.trim(), why: item.why.trim() }
      })
    } else throw new Error('不支持的字段：' + field)
    const body = renderCardMarkdown(card)
    const saved = transaction(db, () => {
      const version = insertVersion(db, {...row, body, source: project, reviewed: true})
      return { ...version, ...archiveFeedback(project, input, version) }
    })
    return { ...saved, field }
  }

  // The panel form submits the whole card once, so a multi-field edit stays a single version.
  function saveCard(project, name, input) {
    const row = lookupCard(db, name)
    if (row && input.rev !== undefined && input.rev !== row.rev) throw new Error('Stale card')
    // No existing card means the form is creating one.
    if (input.reviewed !== true) throw new Error('仅可提交已核对、可全局共享的内容')
    const fields = input.card
    if (!fields || typeof fields !== 'object') throw new Error('save 需要 card 对象')
    if (typeof fields.title !== 'string' || !fields.title.trim()) throw new Error('title 不能为空')
    const list = value => Array.isArray(value) ? value.map(item => String(item).trim()).filter(Boolean) : []
    const card = row ? readStructure(db, row) : { title:'', summary:'', meta:{}, triggers:[], anchors:[], steps:[], checks:[], antipatterns:[], notes:[], preamble:{}, extra:[] }
    card.title = fields.title.trim()
    card.meta = { ...card.meta, ...(fields.meta && typeof fields.meta === 'object' ? fields.meta : {}) }
    if (typeof fields.summary === 'string') card.summary = fields.summary.trim()
    if (card.summary) card.meta['适用范围'] = card.summary
    card.triggers = list(fields.triggers)
    card.anchors = list(fields.anchors)
    if (Array.isArray(fields.checks)) card.checks = list(fields.checks)
    if (Array.isArray(fields.notes)) card.notes = list(fields.notes)
    if (Array.isArray(fields.steps)) {
      card.steps = fields.steps
        .filter(step => step && String(step.text ?? '').trim())
        .map(step => ({
          kind: ['step','preferred','blocked'].includes(step.kind) ? step.kind : 'step',
          text: String(step.text).trim(),
          body: Array.isArray(step.body) ? step.body : [],
        }))
    }
    if (Array.isArray(fields.antipatterns)) {
      card.antipatterns = fields.antipatterns
        .filter(row => String(row?.wrong ?? '').trim())
        .map(row => ({ wrong: String(row.wrong).trim(), why: String(row.why ?? '').trim() }))
    }
    const body = renderCardMarkdown(card)
    const base = row ? { ...row } : { name: name.trim() }
    const saved = transaction(db, () => {
      const version = insertVersion(db, { ...base, body, source: project, reviewed: true })
      return { ...version, ...archiveFeedback(project, input, version) }
    })
    return { ...saved, field: 'card', feedbackResolved: input.feedbackSeq != null }
  }

  // Only the agent-facing triage path; publishing still needs an explicit review flag.
  function review(project, input) {
    const op = input.op
    if (!hooks.pending || !hooks.publish) throw new Error('待审阅功能不可用')
    if (op === 'pending') {
      const rows = hooks.pending(project)
      const items = hooks.summarize(rows)
      const limit = Math.max(1, Math.min(Number(input.limit) || 20, 100))
      return { total: items.length, shown: items.slice(0,limit).length, items: items.slice(0,limit),
        risky: items.filter(item=>item.risky).length }
    }
    const row = hooks.pending(project).find(item=>item.id===input.id && item.rev===input.rev)
    if (!row) throw new Error('Stale private card')
    if (op === 'inspect') return {id:row.id,rev:row.rev,name:row.name,body:row.body,...hooks.flags(row.body)}
    if (op === 'reject') {
      if (!hooks.reject) throw new Error('拒绝功能不可用')
      return hooks.reject(project, { ...row, reason: String(input.reason ?? '') })
    }
    if (input.reviewed !== true) throw new Error('仅可提交已核对、可全局共享的内容')
    const body = typeof input.body === 'string' ? input.body : row.body
    if (!/^# +\S/m.test(body)) throw new Error('Invalid card content')
    return {...hooks.publish(project,{...row,body}), published:true}
  }

  return editCard
}

export function registerEditor(ctx,backend,projectOf) {
  return ctx.tools.register({
    name:'proc_card',
    description:'Read or edit shared cards. op:pending lists private imported cards with risk flags; op:inspect returns one private card; op:publish shares it after reviewed:true (body optional to publish a scrubbed copy). create/update need a complete card body.',
    parameters:{type:'object',additionalProperties:false,required:['op'],properties:{
      op:{type:'string',enum:['read','create','update','set','save','pending','inspect','publish','reject','export','changes','apply']},
      reason:{type:'string',description:'reject 时可写拒绝原因'},
      card:{type:'object',description:'save 的整卡字段：title/summary/meta/triggers/anchors/steps/checks/antipatterns/notes'},
      dir:{type:'string',description:'export/changes/apply 的导出目录绝对路径'},
      confirm:{type:'boolean',description:'apply 时确认回导外部文件改动'},
      field:{type:'string',description:'set 的字段：title/summary/meta.<key>/triggers/anchors/steps/checks/antipatterns/notes'},
      value:{description:'set 的新值；数组字段传数组，删 meta 传 null'},
      name:{type:'string'},body:{type:'string'},reviewed:{type:'boolean'},
      id:{type:'string'},rev:{type:'integer'},limit:{type:'integer'},
      inbox:{type:'object',description:'待整理快照条目（path/line/text）；pit 与 cardfix 快照均可，保存时归档。与 feedbackSeq 二选一',additionalProperties:false,required:['path','line','text'],properties:{
        path:{type:'string'},line:{type:'integer'},text:{type:'string'},
      }},
      feedbackSeq:{type:'integer',description:'cardfix 反馈编号；随本次 create/update/set/save 保存归档，保存失败会回滚'},
    }},
    output:{schema:{type:'object'},render:(_,value)=>[{type:'text',text:JSON.stringify(value)}]},
    async execute(args,exec) { return backend.editCard(projectOf(ctx,exec),args) },
  })
}
