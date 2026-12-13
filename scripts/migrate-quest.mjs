// One-shot migration: legacy 任务清单.md -> quest.db, with a verbatim comparison.
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { parseQuestMarkdown } from './parse-legacy.mjs'
import { openQuestDb, readTree, importRequirements } from '../quest-store.js'

if (import.meta.main) {
  const projectPath = process.argv[2]
  if (!projectPath) {
    console.error('usage: node scripts/migrate-quest.mjs <projectPath>')
    process.exit(1)
  }
  const dir = path.join(projectPath, '.dsh', 'dsh-heipm')
  const legacy = path.join(dir, '任务清单.md')
  if (!existsSync(legacy)) { console.error('legacy file missing: ' + legacy); process.exit(1) }
  try {
    process.exitCode = migrateQuest(readFileSync(legacy, 'utf8'), path.join(dir, 'quest.db'))
  } catch (error) {
    console.error('ABORT: ' + error.message)
    process.exitCode = 3
  }
}

/** 旧树 -> 库要的形状；标题去掉行首序号。 */
function toStore(items) {
  return items.map((req, index) => ({
    id: 'r' + (index + 1),
    seq: index + 1,
    title: String(req.label || '').replace(/^[一二三四五六七八九十百]+、\s*/, '').trim(),
    items: (req.children || []).map((child, order) => ({
      id: 'r' + (index + 1) + '-i' + (order + 1),
      title: String(child.label || '').trim(),
      state: child.state || 'open',
      line: child.line,
    })),
  }))
}

export function migrateQuest(content, dbFile) {
  const parsed = parseQuestMarkdown(content)
  if (!parsed.items.length) throw new Error('no requirement parsed')
  if (parsed.items.some(req => req.children.some(item => item.children.length))) {
    throw new Error('nested legacy items need manual review')
  }
  const wanted = toStore(parsed.items)
  if (!wanted.some(req => req.items.length)) throw new Error('0 subtasks; check indentation')
  const db = openQuestDb(dbFile)
  try {
    const result = importRequirements(db, wanted, { onlyEmpty: true })
    console.log('imported=' + JSON.stringify(result))
    return verify(wanted, readTree(db))
  } finally { db.close() }
}

// 逐条核对：标题、状态、数量必须完全相等。
function verify(wanted, tree) {
let mismatches = Math.abs(tree.requirements.length - wanted.length)
for (let i = 0; i < wanted.length; i += 1) {
  const want = wanted[i]
  const got = tree.requirements[i]
  if (!got) { console.log('MISSING req ' + want.id); mismatches += 1; continue }
  if (got.title !== want.title) { console.log('TITLE ' + want.id + ': ' + JSON.stringify([want.title, got.title])); mismatches += 1 }
  if (got.items.length !== want.items.length) { console.log('COUNT ' + want.id + ': ' + want.items.length + ' vs ' + got.items.length); mismatches += 1 }
  for (let j = 0; j < want.items.length; j += 1) {
    const w = want.items[j]
    const g = got.items[j]
    if (!g) { console.log('MISSING item ' + w.id); mismatches += 1; continue }
    if (g.title !== w.title) { console.log('ITEM TITLE ' + w.id + ': ' + JSON.stringify([w.title, g.title])); mismatches += 1 }
    if (g.state !== w.state) { console.log('ITEM STATE ' + w.id + ': ' + JSON.stringify([w.state, g.state])); mismatches += 1 }
  }
}
console.log('mismatches=' + mismatches)
console.log('store counts=' + JSON.stringify(tree.counts))
console.log('store revision=' + tree.revision)

// 需求状态是派生的，不与旧 md 的父行标记比较。
const storeReqStates = tree.requirements.reduce((acc, r) => { acc[r.state] = (acc[r.state] || 0) + 1; return acc }, {})
console.log('derived requirement states=' + JSON.stringify(storeReqStates))
return mismatches === 0 ? 0 : 2
}
