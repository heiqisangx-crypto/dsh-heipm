import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { findTwin } from './tools.js'
import { lookupCard, transaction } from './store.js'

// Snapshots are derived, never imported as project cards.
export function createNotes(db, directory) {
  db.exec('CREATE TABLE IF NOT EXISTS notes( seq INTEGER PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL, card TEXT NOT NULL, note TEXT NOT NULL, text TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'open\', tool TEXT NOT NULL DEFAULT \'\', created_at TEXT, updated_at TEXT, resolved_at TEXT, resolved_by TEXT NOT NULL DEFAULT \'\', resolution TEXT NOT NULL DEFAULT \'\', linked_rev INTEGER, UNIQUE(project,kind,card,note)) STRICT')
  db.exec('CREATE TABLE IF NOT EXISTS resolved_notes( token TEXT PRIMARY KEY, project TEXT NOT NULL, text TEXT NOT NULL, id TEXT NOT NULL REFERENCES cards, rev INTEGER NOT NULL, resolved TEXT DEFAULT CURRENT_TIMESTAMP) STRICT')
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
  ]) if (!columns.has(name)) db.exec('ALTER TABLE notes ADD COLUMN ' + ddl)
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

  const readAll = db.prepare('SELECT seq,text,note,status,tool,created_at,updated_at,resolved_at,resolved_by,resolution,linked_rev FROM notes WHERE project=? AND kind=? AND card=? ORDER BY seq')
  const legacy = db.prepare("SELECT 1 FROM sqlite_master WHERE name='legacy_rows' AND type='table'")
  const nowIso = () => new Date().toISOString()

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
    const items = rows(project, 'pit', '').map(({ line, text }) => ({ line, text }))
    return { total: items.length, path: snapshot(project, 'pit', '', items), items }
  }

  function addNote({ project, kind, date, note, card, tool }) {
    if (!['pit', 'toolbug', 'cardfix'].includes(kind)) throw new Error('Unsupported note kind')
    const stamp = nowIso()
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
          db.prepare("UPDATE notes SET status='open', updated_at=?, resolved_at=NULL, resolved_by='', resolution='', linked_rev=NULL WHERE seq=?").run(stamp, exact.seq)
          event(exact.seq, 'reopen', exact.status, 'open', '', 'agent', stamp)
          const reopened = { ...exact, status: 'open', updated_at: stamp, line: openItems.length + 3 }
          return { id, currentCard, duplicate: true, reopened: true, item: reopened, items: [...openItems, reopened] }
        }
        return { id, currentCard, duplicate: true, item: lineItem, items: openItems }
      }
      const twin = kind === 'pit' && findTwin(openItems, note)
      if (twin) return { id, currentCard, duplicate: true, merged: true, item: twin.item, items: openItems }
      const text = '- [' + date + '] ' + note
      const info = db.prepare('INSERT INTO notes(project,kind,card,note,text,status,tool,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(project, kind, id, note, text, 'open', String(tool || '').trim(), stamp, stamp)
      const seq = Number(info.lastInsertRowid)
      event(seq, 'create', '', 'open', '', 'agent', stamp)
      const item = { seq, text, note, status: 'open', tool: String(tool || '').trim(), created_at: stamp, updated_at: stamp, line: openItems.length + 3 }
      return { id, currentCard, duplicate: false, item, items: [...openItems, item] }
    })
    const { id, currentCard, item, items, duplicate, merged, reopened } = key
    const path = snapshot(project, kind, id, items)
    const out = { ok: true, duplicate, line: item.line, text: item.text }
    if (item.seq != null) out.seq = item.seq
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
      return { ...out, target: path, hint: '已记入项目私有反馈（工具问题）：这是插件自身问题，留给插件侧处理，项目工作区的 agent 不需要修。路径为只读快照。' }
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
      db.prepare('INSERT INTO resolved_notes(token,project,text,id,rev) VALUES(?,?,?,?,?)').run(token, project, item.text, version.id, version.rev)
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

  const readFeedback = db.prepare("SELECT n.seq,n.project,n.kind,n.card,n.note,n.text,n.status,n.tool,n.created_at,n.updated_at,n.resolved_at,n.resolved_by,n.resolution,n.linked_rev,v.name AS card_name FROM notes n LEFT JOIN cards c ON c.id=n.card AND c.deleted=0 LEFT JOIN versions v ON v.id=c.id AND v.rev=c.rev ORDER BY n.seq")
  const readOne = db.prepare("SELECT n.seq,n.project,n.kind,n.card,n.note,n.text,n.status,n.tool,n.created_at,n.updated_at,n.resolved_at,n.resolved_by,n.resolution,n.linked_rev,v.name AS card_name FROM notes n LEFT JOIN cards c ON c.id=n.card AND c.deleted=0 LEFT JOIN versions v ON v.id=c.id AND v.rev=c.rev WHERE n.seq=?")
  const readArchivedPit = db.prepare('SELECT r.token,r.project,r.text,r.id,r.rev,r.resolved,v.name AS card_name FROM resolved_notes r LEFT JOIN cards c ON c.id=r.id AND c.deleted=0 LEFT JOIN versions v ON v.id=c.id AND v.rev=c.rev ORDER BY r.resolved DESC, r.token')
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
      status, tool: row.tool || '', cardId: row.card || '', cardName: row.card_name || '', linkedRev: row.linked_rev ?? null,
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
        createdAt: created, updatedAt: resolvedAt || created, resolvedAt, resolvedBy: 'card', resolution: '',
        history: [{ action: 'resolve', from: 'open', to: 'resolved', detail: 'v' + row.rev, actor: 'card', createdAt: resolvedAt }],
      })
    }
    items.sort((a, b) => (a.seq == null ? -1 : a.seq) - (b.seq == null ? -1 : b.seq))
    return { total: items.length, items }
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

  return { listNotes, addNote, resolveNote, listFeedback, updateFeedback, resolveCardfix }
}
