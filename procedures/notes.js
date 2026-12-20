import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { findTwin } from './tools.js'
import { lookupCard, transaction } from './store.js'

// toolbug 拆成两类：dsh-heipm 自己的工具/面板问题，以及其他插件的问题。
const TOOLBUG_PLUGINS = ['dsh-heipm', 'other']
const HEIPM_TOOLS = new Set(['dsh-heipm', 'proc_find', 'proc_card', 'proc_report', 'proc_inbox_add', 'proc_inbox_list', 'proc_feedback_list', 'quest_read', 'quest_write'])
export function toolbugPlugin(tool, note = '', explicit = '') {
  const chosen = String(explicit || '').trim()
  if (chosen) {
    if (!TOOLBUG_PLUGINS.includes(chosen)) throw new Error('toolbug 的 plugin 只能是 ' + TOOLBUG_PLUGINS.join(' / '))
    return chosen
  }
  const name = String(tool || '').trim()
  if (HEIPM_TOOLS.has(name)) return 'dsh-heipm'
  // 旧记录没填 tool：从摘要里的插件名或工具前缀回推归属。
  if (!name && /dsh-heipm|proc_[a-z_]+|quest_[a-z_]+/i.test(String(note || ''))) return 'dsh-heipm'
  return 'other'
}

// Snapshots are derived, never imported as project cards.
export function createNotes(db, directory) {
  db.exec('CREATE TABLE IF NOT EXISTS notes( seq INTEGER PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL, card TEXT NOT NULL, note TEXT NOT NULL, text TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'open\', tool TEXT NOT NULL DEFAULT \'\', created_at TEXT, updated_at TEXT, resolved_at TEXT, resolved_by TEXT NOT NULL DEFAULT \'\', resolution TEXT NOT NULL DEFAULT \'\', linked_rev INTEGER, session_id TEXT NOT NULL DEFAULT \'\', session_seq INTEGER, turn INTEGER, step INTEGER, call_id TEXT NOT NULL DEFAULT \'\', UNIQUE(project,kind,card,note)) STRICT')
  db.exec('CREATE TABLE IF NOT EXISTS resolved_notes( token TEXT PRIMARY KEY, project TEXT NOT NULL, text TEXT NOT NULL, id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, resolved TEXT DEFAULT CURRENT_TIMESTAMP, session_id TEXT NOT NULL DEFAULT \'\', session_seq INTEGER, turn INTEGER, step INTEGER, call_id TEXT NOT NULL DEFAULT \'\') STRICT')
  db.exec('CREATE TABLE IF NOT EXISTS note_events( id INTEGER PRIMARY KEY AUTOINCREMENT, note_seq INTEGER NOT NULL, action TEXT NOT NULL, from_status TEXT NOT NULL DEFAULT \'\', to_status TEXT NOT NULL DEFAULT \'\', detail TEXT NOT NULL DEFAULT \'\', actor TEXT NOT NULL DEFAULT \'user\', created_at TEXT NOT NULL) STRICT')
  // Upgrade older notes tables in place.
  const columns = new Set(db.prepare('PRAGMA table_info(notes)').all().map(c => c.name))
  for (const [name, ddl] of [
    ['status', 'status TEXT NOT NULL DEFAULT \'open\''],
    ['tool', 'tool TEXT NOT NULL DEFAULT \'\''],
    ['created_at', 'created_at TEXT'],
    ['updated_at', 'updated_at TEXT'],
    ['resolved_at', 'resolved_at TEXT'],
    ['resolved_by', 'resolved_by TEXT NOT NULL DEFAULT \'\''],
    ['resolution', 'resolution TEXT NOT NULL DEFAULT \'\''],
    ['linked_rev', 'linked_rev INTEGER'],
    ['session_id', "session_id TEXT NOT NULL DEFAULT ''"],
    ['session_seq', 'session_seq INTEGER'],
    ['turn', 'turn INTEGER'],
    ['step', 'step INTEGER'],
    ['call_id', "call_id TEXT NOT NULL DEFAULT ''"],
    ['plugin', "plugin TEXT NOT NULL DEFAULT ''"],
  ]) if (!columns.has(name)) db.exec('ALTER TABLE notes ADD COLUMN ' + ddl)
  const resolvedColumns = new Set(db.prepare('PRAGMA table_info(resolved_notes)').all().map(c => c.name))
  for (const [name, ddl] of [
    ['session_id', "session_id TEXT NOT NULL DEFAULT ''"],
    ['session_seq', 'session_seq INTEGER'],
    ['turn', 'turn INTEGER'],
    ['step', 'step INTEGER'],
    ['call_id', "call_id TEXT NOT NULL DEFAULT ''"],
  ]) if (!resolvedColumns.has(name)) db.exec('ALTER TABLE resolved_notes ADD COLUMN ' + ddl)
  const missing = db.prepare('SELECT seq,text FROM notes WHERE created_at IS NULL OR created_at=\'\'').all()
  const setCreated = db.prepare('UPDATE notes SET created_at=?, updated_at=COALESCE(updated_at,?) WHERE seq=?')
  for (const row of missing) {
    const m = /\[(\d{4}-\d{2}-\d{2})\]/.exec(row.text || '')
    const stamp = m ? m[1] + 'T00:00:00.000Z' : new Date().toISOString()
    setCreated.run(stamp, stamp, row.seq)
  }
  db.exec('UPDATE notes SET updated_at=created_at WHERE updated_at IS NULL OR updated_at=\'\'')
  db.exec('CREATE INDEX IF NOT EXISTS notes_kind_status ON notes(kind,status,project)')
  db.exec('CREATE INDEX IF NOT EXISTS note_events_seq ON note_events(note_seq,id)')

  const readAll = db.prepare('SELECT seq,text,note,status,tool,created_at,updated_at,resolved_at,resolved_by,resolution,linked_rev,session_id,session_seq,turn,step,call_id FROM notes WHERE project=? AND kind=? AND card=? ORDER BY seq')
  const legacy = db.prepare("SELECT 1 FROM sqlite_master WHERE name='legacy_rows' AND type='table'")
  const nowIso = () => new Date().toISOString()
  function originFields(origin = {}) {
    const text = value => typeof value === 'string' ? value : ''
    const integer = value => Number.isSafeInteger(value) ? value : null
    return { sessionId: text(origin.sessionId), sessionSeq: integer(origin.sessionSeq), turn: integer(origin.turn), step: integer(origin.step), callId: text(origin.callId) }
  }

  function legacyRows(project, kind) {
    if (!legacy.get()) return []
    return db.prepare("SELECT token,text FROM legacy_rows WHERE project=? AND kind=? AND NOT EXISTS(SELECT 1 FROM resolved_notes r WHERE r.token=legacy_rows.token) ORDER BY line,rowid").all(project, kind)
      .map(r => ({ ...r, note: '', status: 'open' }))
  }

  function rows(project, kind, card, includeArchived = false) {
    const old = card ? [] : legacyRows(project, kind)
    const fresh = readAll.all(project, kind, card).filter(row => includeArchived || (row.status || 'open') === 'open')
    return old.concat(fresh).map((r, i) => ({ ...r, line: i + 3 }))
  }

  function event(noteSeq, action, from, to, detail = '', actor = 'user', at = nowIso()) {
    db.prepare('INSERT INTO note_events(note_seq,action,from_status,to_status,detail,actor,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(noteSeq, action, from || '', to || '', detail || '', actor, at)
  }

  function snapshot(project, kind, card, items) {
    const body = ['# SQLite snapshot', '## 待整理', ...items.map(r => r.text), ''].join('\n')
    const digest = createHash('sha256').update(JSON.stringify([project, kind, card, body])).digest('hex')
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    const file = join(directory, kind + '-' + digest + '.md')
    try { writeFileSync(file, body, { flag: 'wx', mode: 0o600 }) }
    catch (e) { if (e.code !== 'EEXIST' || readFileSync(file, 'utf8') !== body) throw e }
    return file
  }

  function listNotes(project) {
    const items = rows(project, 'pit', '').map(({ line, text, seq }) => (seq == null ? { line, text } : { seq, line, text }))
    return { total: items.length, path: snapshot(project, 'pit', '', items), items }
  }

  function addNote({ project, kind, date, note, card, tool, plugin, origin }) {
    if (!['pit', 'toolbug', 'cardfix'].includes(kind)) throw new Error('Unsupported note kind')
    const stamp = nowIso()
    const source = originFields(origin)
    const bugPlugin = kind === 'toolbug' ? toolbugPlugin(tool, note, plugin) : ''
    const key = transaction(db, () => {
      let id = ''
      let currentCard = null
      if (kind === 'cardfix') {
        const name = String(card || '').replace(/\.md$/, '').trim()
        if (!name) throw new Error('kind=cardfix 需要 card')
        currentCard = lookupCard(db, name)
        if (!currentCard) throw new Error('找不到卡：' + name)
        id = currentCard.id
      }
      const all = rows(project, kind, id, true)
      const openItems = all.filter(row => (row.status || 'open') === 'open').map((row, i) => ({ ...row, line: i + 3 }))
      const exact = all.find(r => r.note === note || r.text.replace(/^-\s*\[\d{4}-\d{2}-\d{2}\]\s*/, '').trim() === note)
      if (exact) {
        const lineItem = openItems.find(row => row.seq === exact.seq || (exact.token && row.token === exact.token)) || exact
        if ((exact.status || 'open') !== 'open' && exact.seq != null) {
          db.prepare("UPDATE notes SET status='open', updated_at=?, resolved_at=NULL, resolved_by='', resolution='', linked_rev=NULL, session_id=?, session_seq=?, turn=?, step=?, call_id=? WHERE seq=?").run(stamp, source.sessionId, source.sessionSeq, source.turn, source.step, source.callId, exact.seq)
          event(exact.seq, 'reopen', exact.status, 'open', '', 'agent', stamp)
          const reopened = { ...exact, status: 'open', updated_at: stamp, session_id: source.sessionId, session_seq: source.sessionSeq, turn: source.turn, step: source.step, call_id: source.callId, line: openItems.length + 3 }
          return { id, currentCard, duplicate: true, reopened: true, item: reopened, items: [...openItems, reopened] }
        }
        return { id, currentCard, duplicate: true, item: lineItem, items: openItems }
      }
      const twin = kind === 'pit' && findTwin(openItems, note)
      if (twin) return { id, currentCard, duplicate: true, merged: true, item: twin.item, items: openItems }
      const text = '- [' + date + '] ' + note
      const info = db.prepare('INSERT INTO notes(project,kind,card,note,text,status,tool,plugin,created_at,updated_at,session_id,session_seq,turn,step,call_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(project, kind, id, note, text, 'open', String(tool || '').trim(), bugPlugin, stamp, stamp, source.sessionId, source.sessionSeq, source.turn, source.step, source.callId)
      const seq = Number(info.lastInsertRowid)
      event(seq, 'create', '', 'open', '', 'agent', stamp)
      const item = { seq, text, note, status: 'open', tool: String(tool || '').trim(), plugin: bugPlugin, created_at: stamp, updated_at: stamp, session_id: source.sessionId, session_seq: source.sessionSeq, turn: source.turn, step: source.step, call_id: source.callId, line: openItems.length + 3 }
      return { id, currentCard, duplicate: false, item, items: [...openItems, item] }
    })
    const { id, currentCard, item, items, duplicate, merged, reopened } = key
    const path = snapshot(project, kind, id, items)
    const out = { ok: true, duplicate, line: item.line, text: item.text }
    if (item.seq != null) out.seq = item.seq
    const itemSession = item.session_id ?? item.sessionId ?? ''
    if (itemSession) out.sessionId = itemSession
    const itemTurn = item.turn ?? null
    const itemStep = item.step ?? null
    const itemSeq = item.session_seq ?? item.sessionSeq ?? null
    if (itemTurn != null) out.turn = itemTurn
    if (itemStep != null) out.step = itemStep
    if (itemSeq != null) out.sessionSeq = itemSeq
    const itemCall = item.call_id ?? item.callId ?? ''
    if (itemCall) out.callId = itemCall
    if (reopened) out.reopened = true
    if (kind === 'cardfix') {
      const seq = item.seq
      const fixOut = {
        ...out,
        target: path,
        card: { name: currentCard.name, id: currentCard.id, rev: currentCard.rev, body: currentCard.body },
        hint: '',
      }
      if (seq != null) {
        fixOut.feedbackSeq = seq
        fixOut.hint = '卡片待修已记录。必须在本轮立即修复，不要等用户说「修复」，也不用再查指令：按返回的 card.body 改写完整正文，然后调用 '
          + 'proc_card({op:"update", name:"' + currentCard.name + '", id:"' + currentCard.id + '", rev:' + currentCard.rev
          + ', reviewed:true, body:"<改写后的完整正文>", feedbackSeq:' + seq + '})。'
          + '保存成功会自动归档此条；保存失败会回滚，卡片被改动过就重新 read 后再改。'
      } else {
        fixOut.hint = '卡片待修已记录。必须在本轮立即修复，不要等用户说「修复」：按返回的 card.body 改写完整正文，然后调用 '
          + 'proc_card({op:"update", name:"' + currentCard.name + '", id:"' + currentCard.id + '", rev:' + currentCard.rev
          + ', reviewed:true, body:"<改写后的完整正文>", inbox:{path:返回的 target, line:' + item.line + ', text:返回的 text}})。'
          + '保存成功会自动归档此条。'
      }
      return fixOut
    }
    if (kind === 'toolbug') {
      const hint = bugPlugin === 'dsh-heipm'
        ? '已记入反馈中心（工具问题 · dsh-heipm）：这是插件自身问题，留给插件侧处理，项目工作区的 agent 不需要修；可在反馈中心「dsh-heipm 问题」子页获取处理提示词。'
        : '已记入反馈中心（工具问题 · 其他插件）：记录已保留，留给插件侧按需处理，项目工作区的 agent 不需要修；如需处理，可在反馈中心「其他插件问题」子页获取提示词。'
      return { ...out, plugin: bugPlugin, target: path, hint }
    }
    const tip = '本轮结束前必须分流这条新坑，不要等用户提醒：够格（复发 / 代价大 / 可复用流程）→ 加载 procedures-writing，用 proc_card create/update 写入正式卡，保存时传 inbox:{path,line,text} 归档；不够格 → 保留并说明原因。'
    if (merged) Object.assign(out, { merged: true, hint: '与已有记录相似，未新增；又见一次说明它可能在复发。' + tip })
    else if (items.length > 30) out.hint = '待整理超过 30 条上限，请先整理。' + tip
    else out.hint = tip
    return { ...out, path, pending: items.length }
  }

  function resolveNote(project, expected, version) {
    if (!db.isTransaction) throw new Error('Transaction required')
    const path = String(expected?.path || '')
    const kind = /^(pit|cardfix)-[0-9a-f]{64}\.md$/.exec(basename(path))?.[1]
    if (kind === 'pit') {
      const items = rows(project, 'pit', '')
      const item = items.find(row => row.line === expected.line)
      if (!item || item.text !== expected.text || snapshot(project, 'pit', '', items) !== expected.path) throw new Error('Stale inbox snapshot')
      const token = item.token || 'note:' + randomUUID()
      db.prepare('INSERT INTO resolved_notes(token,project,text,id,rev,session_id,session_seq,turn,step,call_id) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(token, project, item.text, version.id, version.rev, item.session_id ?? '', item.session_seq ?? null, item.turn ?? null, item.step ?? null, item.call_id ?? '')
      if (!item.token) db.prepare('DELETE FROM notes WHERE project=? AND seq=?').run(project, item.seq)
      return
    }
    if (kind === 'cardfix') {
      const cards = db.prepare("SELECT DISTINCT card FROM notes WHERE project=? AND kind='cardfix'").all(project)
      for (const { card } of cards) {
        const items = rows(project, 'cardfix', card)
        const item = items.find(row => row.line === expected.line)
        if (!item || item.text !== expected.text || snapshot(project, 'cardfix', card, items) !== expected.path) continue
        resolveCardfix(project, item.seq, version)
        return
      }
      throw new Error('Stale inbox snapshot')
    }
    throw new Error('这种反馈不能随卡片保存消费：' + (kind || '未知来源'))
  }

  const readFeedback = db.prepare("SELECT n.seq,n.project,n.kind,n.card,n.note,n.text,n.status,n.tool,n.plugin,n.created_at,n.updated_at,n.resolved_at,n.resolved_by,n.resolution,n.linked_rev,n.session_id,n.session_seq,n.turn,n.step,n.call_id,v.name AS card_name FROM notes n LEFT JOIN cards c ON c.id=n.card AND c.deleted=0 LEFT JOIN versions v ON v.id=c.id AND v.rev=c.rev ORDER BY n.seq")
  const readOne = db.prepare("SELECT n.seq,n.project,n.kind,n.card,n.note,n.text,n.status,n.tool,n.plugin,n.created_at,n.updated_at,n.resolved_at,n.resolved_by,n.resolution,n.linked_rev,n.session_id,n.session_seq,n.turn,n.step,n.call_id,v.name AS card_name FROM notes n LEFT JOIN cards c ON c.id=n.card AND c.deleted=0 LEFT JOIN versions v ON v.id=c.id AND v.rev=c.rev WHERE n.seq=?")
  const readArchivedPit = db.prepare('SELECT r.token,r.project,r.text,r.id,r.rev,r.resolved,r.session_id,r.session_seq,r.turn,r.step,r.call_id,v.name AS card_name FROM resolved_notes r LEFT JOIN cards c ON c.id=r.id AND c.deleted=0 LEFT JOIN versions v ON v.id=c.id AND v.rev=c.rev ORDER BY r.resolved DESC, r.token')
  const readEvents = db.prepare('SELECT note_seq,action,from_status,to_status,detail,actor,created_at FROM note_events ORDER BY id')

  function cleanText(text) {
    return String(text || '').replace(/^-\s*\[\d{4}-\d{2}-\d{2}\]\s*/, '').replace(/（\d{4}-\d{2}-\d{2} 又见）/g, '').trim()
  }
  function iso(value) {
    const s = String(value || '').trim()
    if (!s) return null
    if (s.includes('T')) return s
    return s.replace(' ', 'T') + 'Z'
  }
  function dateFromText(text, fallback) {
    const m = /\[(\d{4}-\d{2}-\d{2})\]/.exec(text || '')
    return m ? m[1] + 'T00:00:00.000Z' : fallback
  }
  function eventsMap() {
    const map = new Map()
    for (const e of readEvents.all()) {
      const list = map.get(e.note_seq) || []
      list.push({ action: e.action, from: e.from_status, to: e.to_status, detail: e.detail, actor: e.actor, createdAt: e.created_at })
      map.set(e.note_seq, list)
    }
    return map
  }
  function mapRow(row, events) {
    const created = row.created_at || dateFromText(row.text, nowIso())
    const status = row.status || 'open'
    return {
      id: 'note:' + row.seq, seq: row.seq, project: row.project, kind: row.kind, note: row.note || cleanText(row.text), text: row.text,
      status, tool: row.tool || '', plugin: row.kind === 'toolbug' ? toolbugPlugin(row.tool, row.note || cleanText(row.text), row.plugin || '') : '', cardId: row.card || '', cardName: row.card_name || '', linkedRev: row.linked_rev ?? null,
      sessionId: row.session_id || '', sessionSeq: row.session_seq ?? null, turn: row.turn ?? null, step: row.step ?? null, callId: row.call_id || '',
      createdAt: created, updatedAt: row.updated_at || created, resolvedAt: row.resolved_at || null, resolvedBy: row.resolved_by || '', resolution: row.resolution || '',
      history: events.get(row.seq) || [],
    }
  }

  function listFeedback() {
    const events = eventsMap()
    const items = readFeedback.all().map(row => mapRow(row, events))
    for (const row of readArchivedPit.all()) {
      const created = dateFromText(row.text, iso(row.resolved))
      const resolvedAt = iso(row.resolved)
      items.push({
        id: 'archive:' + row.token, seq: null, project: row.project, kind: 'pit', note: cleanText(row.text), text: row.text,
        status: 'resolved', tool: '', cardId: row.id, cardName: row.card_name || '', linkedRev: row.rev,
        sessionId: row.session_id || '', sessionSeq: row.session_seq ?? null, turn: row.turn ?? null, step: row.step ?? null, callId: row.call_id || '',
        createdAt: created, updatedAt: resolvedAt || created, resolvedAt, resolvedBy: 'card', resolution: '',
        history: [{ action: 'resolve', from: 'open', to: 'resolved', detail: 'v' + row.rev, actor: 'card', createdAt: resolvedAt }],
      })
    }
    items.sort((a, b) => (a.seq == null ? -1 : a.seq) - (b.seq == null ? -1 : b.seq))
    return { total: items.length, items }
  }

  // Agent-facing inventory: stable seq plus card identity, all kinds in one list.
  function feedbackList({ project, status = 'open', kind = 'all', plugin = 'all' } = {}) {
    const wantedStatus = status === 'pending' ? 'open' : status
    const wantedPlugin = String(plugin || 'all')
    if (!['all', ...TOOLBUG_PLUGINS].includes(wantedPlugin)) throw new Error('plugin 只能是 all / ' + TOOLBUG_PLUGINS.join(' / '))
    const statusMatch = item => wantedStatus === 'all' ? true
      : wantedStatus === 'open' ? ['open', 'in_progress'].includes(item.status)
        : item.status === wantedStatus
    const items = listFeedback().items.filter(item =>
      (!project || item.project === project)
      && (kind === 'all' || item.kind === kind)
      && (wantedPlugin === 'all' || (item.kind === 'toolbug' && item.plugin === wantedPlugin))
      && statusMatch(item))
    return {
      total: items.length,
      counts: {
        pit: items.filter(item => item.kind === 'pit').length,
        cardfix: items.filter(item => item.kind === 'cardfix').length,
        toolbug: items.filter(item => item.kind === 'toolbug').length,
      },
      items: items.map(item => {
        const out = {
          seq: item.seq, kind: item.kind, status: item.status,
          cardId: item.cardId || '', cardName: item.cardName || '',
          text: item.note || cleanText(item.text), createdAt: item.createdAt, project: item.project,
          sessionId: item.sessionId || '', sessionSeq: item.sessionSeq ?? null, turn: item.turn ?? null, step: item.step ?? null, callId: item.callId || '',
        }
        if (item.tool) out.tool = item.tool
        if (item.kind === 'toolbug') out.plugin = item.plugin || 'other'
        if (item.seq == null) out.archived = true
        return out
      }),
    }
  }

  // Open tickets attached to one card, so reading a card never hides pending work on it.
  function openFeedbackForCard(cardId) {
    if (!cardId) return { total: 0, items: [] }
    const events = eventsMap()
    const items = readFeedback.all()
      .filter(row => row.card === cardId && ['open', 'in_progress'].includes(row.status || 'open'))
      .map(row => mapRow(row, events))
    return {
      total: items.length,
      items: items.slice(0, 20).map(item => ({
        seq: item.seq, kind: item.kind, status: item.status,
        text: item.note || cleanText(item.text), project: item.project, createdAt: item.createdAt,
        sessionId: item.sessionId || '', sessionSeq: item.sessionSeq ?? null, turn: item.turn ?? null, step: item.step ?? null, callId: item.callId || '',
      })),
    }
  }

  function updateFeedback(seq, action, input = {}) {
    const target = Number(seq)
    if (!Number.isSafeInteger(target)) throw new Error('反馈编号无效')
    return transaction(db, () => {
      const row = readOne.get(target)
      if (!row) throw new Error('反馈不存在：' + seq)
      const from = row.status || 'open'
      const detail = String(input.detail ?? input.reason ?? input.resolution ?? '').trim()
      const stamp = nowIso()
      let to = from, resolvedAt = row.resolved_at || null, resolvedBy = row.resolved_by || '', resolution = row.resolution || '', linkedRev = row.linked_rev ?? null
      if (action === 'start') {
        if (from !== 'open') throw new Error('只有待处理的反馈可以开始处理')
        to = 'in_progress'
      } else if (action === 'resolve') {
        if (!['open', 'in_progress'].includes(from)) throw new Error('当前反馈不在待处理状态')
        if (!detail) throw new Error('标记已解决前请填写处理说明')
        to = 'resolved'; resolvedAt = stamp; resolvedBy = 'user'; resolution = detail
      } else if (action === 'dismiss') {
        if (!['open', 'in_progress'].includes(from)) throw new Error('当前反馈不在待处理状态')
        if (!detail) throw new Error('忽略反馈前请填写原因')
        to = 'dismissed'; resolvedAt = stamp; resolvedBy = 'user'; resolution = detail
      } else if (action === 'reopen') {
        if (!['resolved', 'dismissed'].includes(from)) throw new Error('只有已归档的反馈可以重新打开')
        to = 'open'; resolvedAt = null; resolvedBy = ''; resolution = ''; linkedRev = null
      } else throw new Error('不支持的反馈操作：' + action)
      db.prepare('UPDATE notes SET status=?,updated_at=?,resolved_at=?,resolved_by=?,resolution=?,linked_rev=? WHERE seq=?').run(to, stamp, resolvedAt, resolvedBy, resolution, linkedRev, target)
      event(target, action, from, to, detail, 'user', stamp)
      return mapRow(readOne.get(target), eventsMap())
    })
  }

  function resolveCardfix(project, seq, version) {
    if (!db.isTransaction) throw new Error('Transaction required')
    const target = Number(seq)
    const row = readOne.get(target)
    if (!row || row.kind !== 'cardfix') throw new Error('待修反馈不存在：' + seq)
    if (row.card && version && row.card !== version.id) throw new Error('待修反馈与保存的卡片不一致')
    const from = row.status || 'open'
    if (from === 'resolved') return false
    if (!['open', 'in_progress'].includes(from)) throw new Error('待修反馈已关闭，无法自动归档')
    const stamp = nowIso()
    db.prepare("UPDATE notes SET status='resolved',updated_at=?,resolved_at=?,resolved_by='card',resolution=?,linked_rev=? WHERE seq=?")
      .run(stamp, stamp, 'card v' + version.rev, version.rev, target)
    event(target, 'resolve', from, 'resolved', 'v' + version.rev, 'card', stamp)
    return true
  }

  // One stable seq resolves either a pit or a cardfix inside the caller's transaction.
  function resolveFeedbackSeq(project, seq, version) {
    if (!db.isTransaction) throw new Error('Transaction required')
    const target = Number(seq)
    if (!Number.isSafeInteger(target)) throw new Error('反馈编号无效：' + seq)
    const row = readOne.get(target)
    if (!row) throw new Error('反馈不存在：' + seq)
    if (row.kind === 'pit') {
      const from = row.status || 'open'
      if (!['open', 'in_progress'].includes(from)) throw new Error('反馈已归档，无法再次归档：' + seq)
      db.prepare('INSERT INTO resolved_notes(token,project,text,id,rev,session_id,session_seq,turn,step,call_id) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run('note:' + randomUUID(), row.project, row.text, version.id, version.rev, row.session_id || '', row.session_seq ?? null, row.turn ?? null, row.step ?? null, row.call_id || '')
      db.prepare('DELETE FROM notes WHERE project=? AND seq=?').run(row.project, target)
      return true
    }
    if (row.kind === 'cardfix') return resolveCardfix(row.project, target, version)
    throw new Error('toolbug 反馈不能随卡片保存归档：' + seq)
  }

  function feedbackKind(seq) {
    const row = readOne.get(Number(seq))
    return row ? row.kind : ''
  }

  return { listNotes, addNote, resolveNote, listFeedback, feedbackList, openFeedbackForCard, updateFeedback, resolveCardfix, resolveFeedbackSeq, feedbackKind }
}
