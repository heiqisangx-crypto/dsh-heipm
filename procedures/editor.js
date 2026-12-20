import { insertVersion, lookupCard, sharedCards, transaction } from './store.js'
import { readStructure } from './structure.js'
import { cardType, parseCardMarkdown, renderCardMarkdown, setMetaHeader, validateType } from './model.js'
import { analyzeReferences } from './references.js'

export function createEditor(db, notes, hooks = {}) {
  const LIST_FIELDS = { triggers: 'string', anchors: 'string', checks: 'string', notes: 'string' }
  const readById = db.prepare(`SELECT v.id,v.rev,v.name,v.body FROM cards c JOIN versions v USING(id,rev)
    WHERE c.deleted=0 AND v.shared=1 AND c.id=?`)

  function feedbackSeqs(input) {
    const wanted = []
    if (input.feedbackSeq != null) wanted.push(input.feedbackSeq)
    if (input.feedbackSeqs != null) {
      if (!Array.isArray(input.feedbackSeqs)) throw new Error('feedbackSeqs 需要整数数组')
      wanted.push(...input.feedbackSeqs)
    }
    const unique = []
    for (const raw of wanted) {
      const seq = Number(raw)
      if (!Number.isSafeInteger(seq) || seq <= 0) throw new Error('feedbackSeq / feedbackSeqs 需要正整数')
      if (!unique.includes(seq)) unique.push(seq)
    }
    return unique
  }

  // 同一次保存可同时归档多条反馈，也兼容旧的 inbox 快照；任何一条失败都整体回滚。
  function archiveFeedback(project, input, version) {
    const seqs = feedbackSeqs(input)
    let archived = false
    let feedbackResolved = false
    if (input.inbox) {
      notes.resolveNote(project, input.inbox, version)
      archived = true
    }
    for (const seq of seqs) {
      const kind = notes.feedbackKind(seq)
      notes.resolveFeedbackSeq(project, seq, version)
      if (kind === 'cardfix') feedbackResolved = true
      else if (kind === 'pit') archived = true
    }
    const out = { archived }
    if (feedbackResolved) out.feedbackResolved = true
    if (seqs.length) out.resolvedFeedbackSeqs = seqs
    return out
  }

  function withOpenFeedback(result, cardId) {
    const open = notes.openFeedbackForCard ? notes.openFeedbackForCard(cardId) : { total: 0, items: [] }
    if (!open.total) return result
    const seqs = open.items.map(item => item.seq).join(', ')
    return {
      ...result,
      unresolvedFeedback: open,
      hint: '这张卡还有 ' + open.total + ' 条未归档反馈（seq: ' + seqs + '）。如果本次修正已覆盖它们，把 seq 放进 feedbackSeqs 随同一次保存归档；否则按需处理。',
    }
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

  function readCard(input) {
    const id = typeof input.id === 'string' ? input.id.trim() : ''
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (!name && !id) throw new Error('read 需要 name 或 id（卡名不带 .md）')
    let row
    if (name) {
      if (/[\x00-\x1f\\/:*?"<>|]/.test(name)) throw new Error('name 含非法字符：不能包含 \\ / : * ? " < > |')
      row = lookupCard(db, name)
    } else row = readById.get(id)
    if (!row) throw new Error(name ? '找不到卡：' + name : '找不到卡 ID：' + id)
    if (name && id && row.id !== id) throw new Error('name 与 id 不一致')
    return {
      ...row,
      card: readStructure(db, row),
      openFeedback: notes.openFeedbackForCard ? notes.openFeedbackForCard(row.id) : { total: 0, items: [] },
      ...(input.maintenance === true ? { maintenance: true } : {}),
    }
  }

  function listCards(input) {
    const rows = db.prepare(`SELECT v.id,v.rev,v.name,v.body FROM cards c JOIN versions v USING(id,rev)
      WHERE c.deleted=0 AND v.shared=1 ORDER BY v.name`).all()
    const offset = Math.max(0, Number.isInteger(input.offset) ? input.offset : 0)
    const limit = Math.max(1, Math.min(Number(input.limit) || 50, 200))
    const cards = rows.slice(offset, offset + limit).map(({id,rev,name,body}) => ({
      id,rev,name,...cardType(parseCardMarkdown(body).meta),meta:parseCardMarkdown(body).meta,
    }))
    const nextOffset = offset + cards.length
    return { total:rows.length, offset, limit, shown:cards.length, nextOffset:nextOffset < rows.length ? nextOffset : null, cards }
  }

  function referenceReport(input) {
    const cards = sharedCards(db)
    const resolve = name => {
      const clean = String(name ?? '').trim().normalize('NFC')
      if (!clean) return null
      const alias = db.prepare('SELECT id FROM aliases WHERE name=?').get(clean)
      if (!alias) return null
      const card = db.prepare('SELECT rev,deleted FROM cards WHERE id=?').get(alias.id)
      if (!card) return null
      const row = card.deleted
        ? db.prepare('SELECT name,body FROM versions WHERE id=? ORDER BY rev DESC LIMIT 1').get(alias.id)
        : db.prepare('SELECT name,body FROM versions WHERE id=? AND rev=?').get(alias.id, card.rev)
      return row ? { name: row.name, body: row.body, deleted: Boolean(card.deleted) } : null
    }
    const target = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : null
    return analyzeReferences(cards, { target, resolve })
  }

  function editCard(project, input) {
    const { op, name, body, rev } = input
    if (op === 'export' || op === 'changes' || op === 'apply') return syncOp(input)
    if (op === 'pending' || op === 'review-pending' || op === 'inspect' || op === 'publish' || op === 'reject') {
      return review(project, op === 'review-pending' ? { ...input, op: 'pending' } : input)
    }
    if (op === 'tidy_hint') return { question:'需要我帮你整理这次任务相关的知识卡吗？如果要，回复「要，帮我整理这次任务的知识卡」；需要先看改动方案也可以直接说。', reply:'要，帮我整理这次任务的知识卡', sent:false, changed:[] }
    if (op === 'list') return listCards(input)
    if (op === 'read') return readCard(input)
    if (op === 'references') return referenceReport(input)
    if (typeof name !== 'string' || !name.trim()) throw new Error('缺少 name（卡名，不带 .md）')
    if (/[\x00-\x1f\\/:*?"<>|]/.test(name)) throw new Error('name 含非法字符：不能包含 \\ / : * ? " < > |')
    if (op === 'set') return setField(project, name, input)
    if (op === 'patch') return patchCard(project, name, input)
    if (op === 'save') return saveCard(project, name, input)
    if (!['create','update'].includes(op) || typeof body !== 'string' || !/^# +\S/m.test(body)) throw new Error('Invalid card content')
    if (input.reviewed !== true) throw new Error('仅可提交已核对、可全局共享的内容')
    return transaction(db,()=>{
      const current = op==='update' ? lookupCard(db,name) : null
      if (op==='update' && (!current || current.rev!==rev || current.id!==input.id)) throw new Error('Stale card')
      const saved = insertVersion(db,{id:current?.id,rev,name:current?.name ?? name,body,reviewed:true,source:project})
      return withOpenFeedback({ ...saved, ...archiveFeedback(project, input, saved) }, saved.id)
    })
  }
  function setField(project, name, input) {
    const row = lookupCard(db,name)
    if (!row) throw new Error('找不到卡：'+name)
    if (input.rev !== undefined && input.rev !== row.rev) throw new Error('Stale card')
    if (input.reviewed !== true) throw new Error('仅可提交已核对、可全局共享的内容')
    const card = readStructure(db, row)
    const originalMeta = { ...card.meta }
    if (!card.title) card.title = name
    let rawBody = null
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
      if (key === '主类型') validateType(value)
      if (value === null || value === '') delete card.meta[key]
      else card.meta[key] = String(value)
      rawBody = setMetaHeader(row.body, key, card.meta[key] ?? null, originalMeta)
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
    const body = rawBody ?? renderCardMarkdown(card)
    const saved = transaction(db, () => {
      const version = insertVersion(db, {...row, body, source: project, reviewed: true})
      return { ...version, ...archiveFeedback(project, input, version) }
    })
    return withOpenFeedback({ ...saved, field }, saved.id)
  }

  function patchCard(project, name, input) {
    const row = lookupCard(db, name)
    if (!row) throw new Error('找不到卡：' + name)
    if (input.rev !== undefined && input.rev !== row.rev) throw new Error('Stale card')
    if (input.id !== undefined && input.id !== row.id) throw new Error('Stale card')
    if (input.reviewed !== true) throw new Error('仅可提交已核对、可全局共享的内容')
    const patch = input.patch
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('patch 需要对象')
    for (const key of Object.keys(patch)) if (!['append','remove','set'].includes(key)) throw new Error('patch 不支持字段：' + key)
    const card = readStructure(db, row)
    const originalMeta = { ...card.meta }
    if (!card.title) card.title = name
    const changes = []
    const strings = (value, label) => {
      if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new Error(label + ' 需要字符串数组')
      return value.map(item => item.trim()).filter(Boolean)
    }
    const part = key => {
      if (patch[key] === undefined) return {}
      if (!patch[key] || typeof patch[key] !== 'object' || Array.isArray(patch[key])) throw new Error('patch.' + key + ' 需要对象')
      return patch[key]
    }
    const set = part('set')
    for (const key of Object.keys(set)) {
      const value = set[key]
      if (key === 'title') {
        if (typeof value !== 'string' || !value.trim()) throw new Error('title 不能为空')
        const after = value.trim()
        if (card.title !== after) changes.push({ field: 'title', before: card.title, after })
        card.title = after
      } else if (key === 'summary') {
        const after = value == null ? '' : String(value)
        const before = card.meta['适用范围'] ?? ''
        if (before !== after) changes.push({ field: 'summary', before, after })
        card.summary = after
        if (after) card.meta['适用范围'] = after
        else delete card.meta['适用范围']
      } else if (key === 'meta') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('patch.set.meta 需要对象')
        for (const [metaKey, metaValue] of Object.entries(value)) {
          if (!metaKey) throw new Error('meta 需要字段名')
          if (metaKey === '主类型') validateType(metaValue)
          const before = card.meta[metaKey]
          if (metaValue === null || metaValue === '') {
            delete card.meta[metaKey]
            if (metaKey === '适用范围') card.summary = ''
          } else {
            card.meta[metaKey] = String(metaValue)
            if (metaKey === '适用范围') card.summary = String(metaValue)
          }
          const after = card.meta[metaKey]
          if (before !== after) {
            const change = { field: 'meta.' + metaKey }
            if (before !== undefined) change.before = before
            if (after !== undefined) change.after = after
            changes.push(change)
          }
        }
      } else throw new Error('patch.set 不支持字段：' + key + '（支持 title、summary、meta）')
    }
    const append = part('append')
    for (const key of Object.keys(append)) {
      const value = append[key]
      if (key === 'steps') {
        if (!Array.isArray(value)) throw new Error('steps 需要数组')
        const additions = value.map((item, index) => {
          if (!item || typeof item.text !== 'string' || !item.text.trim()) throw new Error('steps[' + index + '] 需要 text')
          const kind = item.kind ?? 'step'
          if (!['step','preferred','blocked'].includes(kind)) throw new Error('steps[' + index + '] kind 非法')
          return { kind, text: item.text.trim(), body: Array.isArray(item.body) ? item.body : [] }
        })
        const before = card.steps.length
        card.steps.push(...additions)
        if (additions.length) changes.push({ field: 'steps', op: 'append', added: additions.map(step => step.text), before, after: card.steps.length })
      } else if (key === 'antipatterns') {
        if (!Array.isArray(value)) throw new Error('antipatterns 需要数组')
        const additions = value.map((item, index) => {
          if (!item || typeof item.wrong !== 'string' || typeof item.why !== 'string') throw new Error('antipatterns[' + index + '] 需要 wrong/why')
          return { wrong: item.wrong.trim(), why: item.why.trim() }
        })
        const before = card.antipatterns.length
        card.antipatterns.push(...additions)
        if (additions.length) changes.push({ field: 'antipatterns', op: 'append', added: additions.map(item => item.wrong), before, after: card.antipatterns.length })
      } else if (LIST_FIELDS[key]) {
        const additions = strings(value, key)
        const before = card[key].length
        card[key].push(...additions)
        if (additions.length) changes.push({ field: key, op: 'append', added: additions, before, after: card[key].length })
      } else throw new Error('patch.append 不支持字段：' + key)
    }
    const remove = part('remove')
    for (const key of Object.keys(remove)) {
      const value = remove[key]
      if (key === 'steps') {
        const values = strings(value, 'steps')
        const before = card.steps.length
        const removed = card.steps.filter(step => values.includes(step.text)).map(step => step.text)
        card.steps = card.steps.filter(step => !values.includes(step.text))
        if (removed.length) changes.push({ field: 'steps', op: 'remove', removed, before, after: card.steps.length })
      } else if (key === 'antipatterns') {
        const values = strings(value, 'antipatterns')
        const before = card.antipatterns.length
        const removed = card.antipatterns.filter(item => values.includes(item.wrong)).map(item => item.wrong)
        card.antipatterns = card.antipatterns.filter(item => !values.includes(item.wrong))
        if (removed.length) changes.push({ field: 'antipatterns', op: 'remove', removed, before, after: card.antipatterns.length })
      } else if (LIST_FIELDS[key]) {
        const values = strings(value, key)
        const before = card[key].length
        const removed = card[key].filter(item => values.includes(item))
        card[key] = card[key].filter(item => !values.includes(item))
        if (removed.length) changes.push({ field: key, op: 'remove', removed, before, after: card[key].length })
      } else throw new Error('patch.remove 不支持字段：' + key)
    }
    let rawBody = null
    const setKeys = Object.keys(set)
    if (!Object.keys(part('append')).length && !Object.keys(part('remove')).length && setKeys.length === 1 && setKeys[0] === 'meta') {
      rawBody = row.body
      for (const [metaKey, metaValue] of Object.entries(set.meta)) {
        rawBody = setMetaHeader(rawBody, metaKey, metaValue, originalMeta)
        if (rawBody === null) break
      }
    }
    const body = rawBody ?? renderCardMarkdown(card)
    const saved = transaction(db, () => {
      const version = insertVersion(db, { ...row, body, source: project, reviewed: true })
      return { ...version, ...archiveFeedback(project, input, version) }
    })
    return withOpenFeedback({ ...saved, field: 'patch', changes }, saved.id)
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
    return withOpenFeedback({ ...saved, field: 'card' }, saved.id)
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
    description:'Read or edit shared cards. read accepts name or id and returns that card open feedback; add maintenance:true when reading only to maintain, audit, dedupe or backfill types so the read stays out of adoption stats and pending reports. Use op:list with offset/limit to enumerate all shared cards as summaries without direct database access. Use op:references (optional name) to list a card inline `引用` fields, find backlinks, and check broken/renamed/disabled references and cycles. Use op:tidy_hint after finishing a real task when follow-up curation is worth offering: it only returns a fixed question for the user, never edits cards or sends a message. patch edits selected fields with a diff receipt (append/remove/set); save rewrites the whole card; set changes one field. create/update need a complete card body. feedbackSeqs archives several pit/cardfix tickets in the same save. review-pending lists private imported cards (old name pending is kept as an alias).',
    parameters:{type:'object',additionalProperties:false,required:['op'],properties:{
      op:{type:'string',enum:['list','tidy_hint','read','references','create','update','set','save','patch','review-pending','pending','inspect','publish','reject','export','changes','apply']},
      reason:{type:'string',description:'reject 时可写拒绝原因'},
      card:{type:'object',description:'meta.主类型 可单选流程、操作、排障、验证、约束、说明，标题无需前缀。save 的整卡字段：title/summary/meta/triggers/anchors/steps/checks/antipatterns/notes'},
      dir:{type:'string',description:'export/changes/apply 的导出目录绝对路径'},
      confirm:{type:'boolean',description:'apply 时确认回导外部文件改动'},
      field:{type:'string',description:'set 的字段：title/summary/meta.<key>/triggers/anchors/steps/checks/antipatterns/notes'},
      value:{description:'set 的新值；数组字段传数组，删 meta 传 null'},
      patch:{type:'object',description:'patch 的改动：{append?:{triggers/anchors/checks/notes/steps/antipatterns},remove?:同前（字符串数组，steps 按 text、antipatterns 按 wrong）,set?:{title/summary/meta}}。数组字段追加或移除并返回 changes 摘要',additionalProperties:false,properties:{append:{type:'object'},remove:{type:'object'},set:{type:'object'}}},
      maintenance:{type:'boolean',description:'read 专用：卡片维护/查重/补分类时传 true，不进入采用统计，不产生待确认，也无需 proc_report'},
      name:{type:'string'},body:{type:'string'},reviewed:{type:'boolean'},
      id:{type:'string'},rev:{type:'integer'},limit:{type:'integer'},offset:{type:'integer',description:'list 的分页起点（默认 0）；只返回摘要，不写库、不计统计。正文仍用 read + maintenance:true。'},
      inbox:{type:'object',description:'旧版待整理快照条目（path/line/text）；pit 与 cardfix 快照均可，保存时归档。建议改用稳定 seq 的 feedbackSeqs；可与 feedbackSeqs 同时提交',additionalProperties:false,required:['path','line','text'],properties:{
        path:{type:'string'},line:{type:'integer'},text:{type:'string'},
      }},
      feedbackSeq:{type:'integer',description:'单条 pit/cardfix 反馈编号（旧参数，仍兼容）；随本次 create/update/set/save/patch 保存归档，保存失败会回滚'},
      feedbackSeqs:{type:'array',items:{type:'integer'},description:'要随本次保存归档的多条反馈 seq（pit 或 cardfix，来自 proc_feedback_list）；一次保存可批量归档，任一失败整体回滚'},
    }},
    output:{schema:{type:'object'},render:(_,value)=>[{type:'text',text:JSON.stringify(value)}]},
    async execute(args,exec) { return backend.editCard(projectOf(ctx,exec),args) },
  })
}
