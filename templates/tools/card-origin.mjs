#!/usr/bin/env node
// card-origin.mjs —— 反推每张经验卡出自哪些会话（只读，不改卡）
//
// 用法：
//   node card-origin.mjs --procedures <卡库目录> [--workspace <slug>] [--sessions <会话根>]
//                        [--limit <n>] [--max-len <n>] [--json <out.json>] [--log <out.txt>]
//
// 判据：卡名或卡标题出现在某会话的工具参数里
//   写入类（write/edit/run_code 里带写文件调用）→ 记为「写入会话」（作者）
//   其余（read/grep/proc_find…）→ 记为「读取会话」（消费者）
// 产物：JSON 给程序用；TXT 给人看，量大就分批读。

import { zstdDecompressSync } from 'node:zlib'
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { homedir } from 'node:os'

const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
const SESSION_FILES = ['session.v4.jsonl.zstd', 'session.v3.jsonl.zstd', 'session.jsonl.zstd']
const META = new Set(['README.md', 'INDEX.md', 'INDEX.template.md', '_模板.md', '_inbox.md', '_layers.md', 'PROJECT.md', 'CLASSIFY.md', 'card-template.md'])
const WRITE_TOOLS = new Set(['write', 'edit', 'write_file', 'ops_write_file', 'ops_edit_file', 'apply_patch'])
const WRITE_CALL = /writeFileSync|createWriteStream|appendFileSync|writeFile\(|tools\.edit\(|tools\.write\(/

const argv = process.argv.slice(2)
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d }
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d }

const PROCEDURES = resolve(arg('--procedures', join(process.cwd(), '.dsh', 'dsh-heipm', 'procedures')))
const MAX_LEN = num(arg('--max-len'), 120)
const LIMIT = num(arg('--limit'), 0)
const JSON_OUT = resolve(arg('--json', join(PROCEDURES, '_stats', 'origins.json')))
const LOG_OUT = resolve(arg('--log', join(PROCEDURES, '_stats', 'origins.txt')))

function asSessionsDir(p) {
  if (!p) return null
  const abs = resolve(p)
  try { if (!statSync(abs).isDirectory()) return null } catch { return null }
  const nested = join(abs, 'sessions')
  try { if (statSync(nested).isDirectory()) return nested } catch {}
  return abs
}

function findRoot(flag) {
  for (const cand of [flag, process.env.DSH_HOME, process.env.DSH_SESSIONS, join(homedir(), '.dsh')]) {
    const dir = asSessionsDir(cand)
    if (dir) return dir
  }
  return null
}

// 工作区路径 → 宿主 slug：非字母数字折叠成 '-'，中文按 ~码点~ 转写
function slugOf(p) {
  let out = ''
  for (const ch of p) {
    const cp = ch.codePointAt(0)
    if (/[A-Za-z0-9]/.test(ch)) out += ch
    else if (cp > 127) out += '~' + cp.toString(16).toUpperCase() + '~'
    else out += '-'
  }
  return '--' + out.replace(/-+/g, '-').replace(/^-|-$/g, '') + '--'
}

function sessionFileIn(dir) {
  for (const n of SESSION_FILES) { const f = join(dir, n); if (existsSync(f)) return f }
  return null
}

function decode(buf) {
  const idx = []
  for (let i = 0; i + 4 <= buf.length; i++) if (buf.compare(MAGIC, 0, 4, i, i + 4) === 0) idx.push(i)
  if (!idx.length) return ''
  let t = ''
  for (let k = 0; k < idx.length; k++) {
    try { t += zstdDecompressSync(buf.subarray(idx[k], idx[k + 1] ?? buf.length)).toString('utf8') } catch {}
  }
  return t
}

function cardsIn(dir) {
  const out = []
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.md') || META.has(f)) continue
    const card = f.replace(/\.md$/, '')
    const needles = [card]
    try {
      const head = /^#\s+(.+)$/m.exec(readFileSync(join(dir, f), 'utf8'))
      if (head && head[1].trim() !== card) needles.push(head[1].trim())
    } catch {}
    out.push({ card, needles })
  }
  return out
}

function main() {
  const cards = cardsIn(PROCEDURES)
  const needleCard = new Map()
  for (const c of cards) for (const n of c.needles) needleCard.set(n, c.card)
  const needles = [...needleCard.keys()].sort((a, b) => b.length - a.length)
  const ANY = new RegExp(needles.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'))

  const root = findRoot(arg('--sessions'))
  if (!root) { console.error('[card-origin] 找不到会话根目录，用 --sessions 指定'); return 2 }
  const wsPath = resolve(PROCEDURES, '..', '..', '..')
  const slug = arg('--workspace', slugOf(wsPath))
  const wsDir = join(root, slug)
  if (!existsSync(wsDir)) {
    console.error('[card-origin] 会话目录不存在: ' + wsDir)
    console.error('[card-origin] 可先用 scan-sessions.mjs list 看现有 slug')
    return 2
  }

  const sessions = readdirSync(wsDir)
    .map(sid => ({ sid, dir: join(wsDir, sid) }))
    .filter(s => { try { return statSync(s.dir).isDirectory() && sessionFileIn(s.dir) } catch { return false } })
    .map(s => ({ sid: s.sid, file: sessionFileIn(s.dir), size: statSync(sessionFileIn(s.dir)).size }))
    .sort((a, b) => b.size - a.size)
  const picked = LIMIT ? sessions.slice(0, LIMIT) : sessions

  const stats = new Map()
  for (const c of cards) stats.set(c.card, { card: c.card, write: [], read: [] })

  console.error('[card-origin] 卡 ' + cards.length + ' 张 / 会话 ' + picked.length + ' 个 / 工作区 ' + slug)
  let done = 0
  for (const s of picked) {
    done += 1
    let text = ''
    try { text = decode(readFileSync(s.file)) } catch { continue }
    /* 先看这段会话提到哪些卡（includes 比大正则快一个量级），一张都没有就跳过。 */
    const present = cards.filter(c => c.needles.some(n => text.includes(n)))
    if (!present.length) {
      if (done % 10 === 0) console.error('  [' + done + '/' + picked.length + '] ' + s.sid + ' 无命中')
      continue
    }
    const perCard = new Map()
    const marker = '"tool/call"'
    let pos = 0
    while ((pos = text.indexOf(marker, pos)) >= 0) {
      const lineStart = text.lastIndexOf('\n', pos) + 1
      let lineEnd = text.indexOf('\n', pos)
      if (lineEnd < 0) lineEnd = text.length
      const line = text.slice(lineStart, lineEnd)
      pos = lineEnd + 1
      let e
      try { e = JSON.parse(line) } catch { continue }
      if (e.type !== 'tool/call') continue
      const tool = String(e.data?.name ?? '?')
      const args = JSON.stringify(e.data?.arguments ?? {})
      if (args.length < 8) continue
      const isWrite = WRITE_TOOLS.has(tool) || (tool === 'run_code' && WRITE_CALL.test(args))
      for (const c of present) {
        let at = -1
        for (const n of c.needles) { const i = args.indexOf(n); if (i >= 0 && (at < 0 || i < at)) at = i }
        if (at < 0) continue
        if (!perCard.has(c.card)) perCard.set(c.card, { tools: new Set(), write: false, turn: e.data?.turn ?? null, snippet: args.slice(Math.max(0, at - 40), at + 120) })
        const hit = perCard.get(c.card)
        hit.tools.add(tool)
        if (isWrite) hit.write = true
      }
    }
    for (const [card, hit] of perCard) {
      const entry = stats.get(card)
      if (!entry) continue
      const rec = { session: s.sid, tools: [...hit.tools], turn: hit.turn, snippet: hit.snippet.slice(0, MAX_LEN) }
      if (hit.write) entry.write.push(rec)
      else entry.read.push(rec)
    }
    if (done % 10 === 0 || perCard.size) console.error('  [' + done + '/' + picked.length + '] ' + s.sid + ' 命中 ' + perCard.size + ' 张')
  }

  const list = [...stats.values()].map(c => ({
    card: c.card,
    writeSessions: c.write.map(h => h.session),
    readSessions: c.read.map(h => h.session),
    writeTools: [...new Set(c.write.flatMap(h => h.tools))],
    readTools: [...new Set(c.read.flatMap(h => h.tools))],
  }))
  const noOrigin = list.filter(c => !c.writeSessions.length).map(c => c.card)
  const out = { generatedAt: new Date().toISOString(), workspace: slug, procedures: PROCEDURES, sessionsScanned: picked.length, cards: list, noOrigin }

  mkdirSync(dirname(JSON_OUT), { recursive: true })
  writeFileSync(JSON_OUT, JSON.stringify(out, null, 1), 'utf8')

  const lines = []
  lines.push('# 经验卡来源反推')
  lines.push('')
  lines.push('- 工作区：' + slug)
  lines.push('- 卡：' + cards.length + ' 张；会话：' + picked.length + ' 个')
  lines.push('- 有写入记录：' + list.filter(c => c.writeSessions.length).length + ' 张；无写入记录：' + noOrigin.length + ' 张')
  lines.push('')
  for (const c of list) {
    lines.push('## ' + c.card)
    if (c.writeSessions.length) {
      lines.push('- 写入：' + c.writeSessions.map(s => s.slice(0, 12)).join(', ') + '（工具 ' + (c.writeTools.join('/') || '?') + '）')
    } else {
      lines.push('- 写入：无（可能是手抄、批量生成、或日志已轮转）')
    }
    if (c.readSessions.length) lines.push('- 读取：' + c.readSessions.length + ' 个会话')
    lines.push('')
  }
  writeFileSync(LOG_OUT, lines.join('\n'), 'utf8')

  console.log(JSON.stringify({ json: JSON_OUT, log: LOG_OUT, cards: cards.length, sessions: picked.length, withWrite: list.filter(c => c.writeSessions.length).length, noOrigin: noOrigin.length }))
  return 0
}

try { process.exitCode = main() } catch (e) { console.error('[card-origin] ' + (e && e.message ? e.message : e)); process.exitCode = 1 }
