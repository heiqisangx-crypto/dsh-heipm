// Markdown is the export format; the database stores these fields.
const SECTION_KINDS = {
  流程: 'step', 首选: 'preferred', 被挡时: 'blocked',
  注意: 'note', 验券: 'check', 别再来: 'antipattern',
}
const META_LINE = /^>\s*\*\*(.+?)\*\*\s*[:：]\s*(.*)$/
const HEADING = /^##\s*(.+?)\s*$/
const LIST_ITEM = /^\s*(?:[-*]|\d+\.)\s+(.*)$/
const TABLE_ROW = /^\s*\|(.+)\|\s*$/

const clean = value => String(value ?? '').replace(/\r\n/g, '\n').trimEnd()
const TAG_BREAKS = new Set(['/', '、', ',', '，'])
const TAG_ESCAPES = new Set(['\\', '/', '、', ',', '，'])
// Structured writes escape separators so an anchor such as .git/info/exclude survives a round trip.
function splitTags(value) {
  const text = String(value ?? '')
  const out = []
  let part = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\\' && i + 1 < text.length && TAG_ESCAPES.has(text[i + 1])) {
      part += text[++i]
    } else if (TAG_BREAKS.has(ch)) {
      if (part.trim()) out.push(part.trim())
      part = ''
    } else part += ch
  }
  if (part.trim()) out.push(part.trim())
  return out
}

export function joinTags(tags) {
  return tags.map(tag => String(tag).replace(/[\\/、,，]/g, ch => '\\' + ch)).join(' / ')
}

export function restoreScope(meta, text) {
  const values = new Set()
  const conflict = 'Scope冲突（待复核）'
  const fenced = new Set()
  let header = true, fence = ''
  const lines = clean(text).split('\n')
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim()
    if (fence) {
      const field = META_LINE.exec(line)
      if (field?.[1].trim().toLowerCase() === 'scope') fenced.add(field[2].trim())
      if (line.startsWith(fence) && !line.replaceAll(fence[0], '')) fence = ''
      continue
    }
    fence = line.match(/^(`{3,}|~{3,})/)?.[0] ?? ''
    if (HEADING.test(line)) header = false
    const plain = /^Scope\s*[:：]\s*(.+)$/i.exec(line)?.[1]
    if (!header) {
      // Legacy evidence footer: preserve it without granting project scope.
      if (i === lines.length - 3 && /^project:\S+$/.test(plain) && !lines[i+1].trim() && /^证据[:：]/.test(lines[i+2])) {
        meta['Scope尾注（待复核）'] = plain
      }
      continue
    }
    const field = META_LINE.exec(line)
    const value = plain ?? (field?.[1].trim().toLowerCase() === 'scope' ? field[2].trim() : '')
    if (value) values.add(value)
  }
  for (const key of Object.keys(meta).filter(key => key.toLowerCase() === 'scope')) {
    const value = meta[key].trim()
    if (value && !fenced.has(value)) values.add(value)
    delete meta[key]
  }
  if (values.size > 1 || meta[conflict]) {
    if (meta[conflict]) {
      let previous
      try { previous = JSON.parse(meta[conflict]) } catch { /* free text */ }
      if (Array.isArray(previous)) previous.forEach(value => values.add(value))
      else values.add(meta[conflict])
    }
    meta[conflict] = JSON.stringify([...values])
  } else if (values.size) meta.Scope = [...values][0]
}

const typeGroups = new Map([
  ['流程', '执行'], ['操作', '执行'],
  ['排障', '保障'], ['验证', '保障'],
  ['约束', '指导'], ['说明', '指导'],
])

// Only explicit metadata counts. Legacy title prefixes describe unrelated dimensions.
export function cardType(meta) {
  const primaryType = meta['主类型']
  const typeGroup = typeGroups.get(primaryType)
  return typeGroup ? { primaryType, typeGroup } : {}
}

export function validateType(value) {
  if (value != null && value !== '' && !typeGroups.has(value)) {
    throw new Error('主类型只能单选：' + [...typeGroups.keys()].join('、'))
  }
}

export function parseCardMarkdown(text, { validate = false } = {}) {
  const lines = clean(text).split('\n')
  const card = { title: '', summary: '', meta: {}, triggers: [], anchors: [], steps: [], checks: [], antipatterns: [], notes: [], preamble: {}, extra: [] }
  let section = null
  let current = null
  for (const line of lines) {
    const heading = HEADING.exec(line)
    if (heading) {
      section = SECTION_KINDS[heading[1]] ?? 'extra'
      if (section === 'extra') card.extra.push({ heading: heading[1], lines: [] })
      current = null
      continue
    }
    if (!section) {
      const title = /^#\s+(.+)$/.exec(line)
      if (title) { card.title = title[1].trim(); continue }
      const meta = META_LINE.exec(line)
      if (validate && meta?.[1].trim() === '主类型') {
        if (Object.hasOwn(card.meta, '主类型')) throw new Error('主类型不能重复')
        validateType(meta[2].trim())
      }
      if (meta && meta[1].trim().toLowerCase() !== 'scope') card.meta[meta[1].trim()] = meta[2].trim()
      continue
    }
    if (section === 'extra') { card.extra.at(-1).lines.push(line); continue }
    if (section === 'antipattern') {
      const row = TABLE_ROW.exec(line)
      if (row) {
        const cells = row[1].split('|').map(cell => cell.trim())
        if (!cells.every(cell => /^:?-{2,}:?$/.test(cell)) && cells[0] !== '弯路') {
          card.antipatterns.push({ wrong: cells[0] ?? '', why: cells[1] ?? '' })
        }
      } else if (line.trim()) card.notes.push(line.trim())
      continue
    }
    const item = LIST_ITEM.exec(line)
    if (item) {
      current = { text: item[1].trim(), body: [] }
      if (section === 'step' || section === 'preferred' || section === 'blocked') card.steps.push({ kind: section, ...current })
      else if (section === 'check') card.checks.push(current.text)
      else card.notes.push(current.text)
      continue
    }
    if (current) current.body.push(line)
    else if (!line.trim()) continue
    else if (section === 'step' || section === 'preferred' || section === 'blocked') {
      card.preamble[section] = (card.preamble[section] ? card.preamble[section] + '\n' : '') + line.trimEnd()
    } else card.notes.push(line.trim())
  }
  restoreScope(card.meta, text)
  card.triggers = splitTags(card.meta['触发'])
  card.anchors = splitTags(card.meta['锚点'])
  card.summary = card.meta['适用范围'] || ''
  for (const step of card.steps) {
    // Blank lines around a fence are layout, not content.
    while (step.body.length && !step.body[0].trim()) step.body.shift()
    while (step.body.length && !step.body.at(-1).trim()) step.body.pop()
    if (!step.body.length) step.body = []
  }
  for (const extra of card.extra) {
    while (extra.lines.length && !extra.lines[0].trim()) extra.lines.shift()
    while (extra.lines.length && !extra.lines.at(-1).trim()) extra.lines.pop()
  }
  return card
}

function renderSteps(steps, preambleOf = {}) {
  const titles = { step: '流程', preferred: '首选', blocked: '被挡时' }
  const out = []
  const used = new Set()
  let current = null
  let index = 0
  for (const step of steps) {
    if (step.kind !== current) {
      out.push(`## ${titles[step.kind]}`, '')
      if (preambleOf[step.kind] && !used.has(step.kind)) { out.push(preambleOf[step.kind], ''); used.add(step.kind) }
      current = step.kind
      index = 0
    }
    out.push(`${++index}. ${step.text}`)
    // Keep original indentation: a fence nested under a list item must stay nested.
    const body = step.body.join('\n')
    if (body.trim()) out.push('', body, '')
  }
  for (const [kind, title] of Object.entries(titles)) {
    if (preambleOf[kind] && !used.has(kind)) out.push(`## ${title}`, '', preambleOf[kind], '')
  }
  if (out.length) out.push('')
  return out
}

export function renderCardMarkdown(card) {
  validateType(card.meta?.['主类型'])
  const meta = { ...card.meta }
  const same = (a, b) => a.length === b.length && a.every((item, index) => item === b[index])
  // Keep the author's original separator unless the tags were actually edited.
  if (card.triggers && !same(splitTags(meta['触发']), card.triggers)) {
    if (card.triggers.length) meta['触发'] = joinTags(card.triggers)
    else delete meta['触发']
  }
  if (card.anchors && !same(splitTags(meta['锚点']), card.anchors)) {
    if (card.anchors.length) meta['锚点'] = joinTags(card.anchors)
    else delete meta['锚点']
  }
  const out = [`# ${card.title || '未命名'}`, '']
  for (const [key, value] of Object.entries(meta)) {
    if (value && key !== '标题') out.push(`> **${key}**：${value}`)
  }
  out.push('')
  out.push(...renderSteps(card.steps ?? [], card.preamble ?? {}))
  if (card.checks?.length) out.push('## 验券', '', ...card.checks.map(text => `- ${text}`), '')
  if (card.antipatterns?.length) {
    out.push('## 别再来', '', '| 弯路 | 为什么不通 |', '| --- | --- |')
    for (const row of card.antipatterns) out.push(`| ${row.wrong} | ${row.why} |`)
    out.push('')
  }
  if (card.notes?.length) out.push('## 注意', '', ...card.notes.map(text => `- ${text}`), '')
  for (const extra of card.extra ?? []) {
    out.push(`## ${extra.heading}`, '', ...extra.lines.map(line => line.trimEnd()), '')
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}


// Edit ordinary metadata lines in place. Derived keys or legacy plain headers fall back to full rendering.
export function setMetaHeader(text, key, value, known = {}) {
  if (!key || key === '标题' || key.includes('待复核') || key.includes('冲突')) return null
  if (key === '主类型') validateType(value)
  const next = value == null || value === '' ? '' : String(value)
  const original = String(text ?? '')
  const tokens = original.match(/[^\r\n]*(?:\r\n|\n|$)/g) ?? []
  if (tokens.at(-1) === '') tokens.pop()
  let end = tokens.length
  for (let i = 0; i < tokens.length; i++) if (/^##\s*(.+?)\s*(?:\r?\n)?$/.test(tokens[i])) { end = i; break }
  const found = []
  let lastMeta = -1, title = -1
  for (let i = 0; i < end; i++) {
    const line = tokens[i].replace(/\r?\n$/, '')
    if (/^#\s+(.+)$/.test(line)) { title = i; continue }
    const meta = META_LINE.exec(line)
    if (!meta) continue
    lastMeta = i
    if (meta[1].trim() === key) found.push(i)
  }
  if (found.length > 1) return null
  if (found.length === 1) {
    const raw = tokens[found[0]]
    const ending = raw.endsWith('\r\n') ? '\r\n' : raw.endsWith('\n') ? '\n' : ''
    if (!next) { tokens.splice(found[0], 1); return tokens.join('') }
    const line = raw.slice(0, raw.length - ending.length)
    const prefix = line.match(/^>\s*\*\*[^*]+\*\*\s*[:：]\s*/)?.[0] ?? '> **' + key + '**：'
    tokens[found[0]] = prefix + next + ending
    return tokens.join('')
  }
  if (Object.prototype.hasOwnProperty.call(known, key) && known[key] !== undefined) return null
  if (!next) return original
  const eol = original.includes('\r\n') ? '\r\n' : '\n'
  const line = '> **' + key + '**：' + next
  if (lastMeta >= 0) {
    const previous = tokens[lastMeta]
    tokens.splice(lastMeta + 1, 0, /\r?\n$/.test(previous) ? line + eol : eol + line)
    return tokens.join('')
  }
  if (title < 0) return null
  let at = title + 1
  if (tokens[at] !== undefined && tokens[at].trim() === '') at++
  if (!/\r?\n$/.test(tokens[title])) tokens[title] += eol
  tokens.splice(at, 0, line + eol, eol)
  return tokens.join('')
}

// Change only the type line; keep the author's metadata order and body bytes.
export function setPrimaryTypeHeader(text, value) {
  return setMetaHeader(text, '主类型', value)
  validateType(value)
  const next = value == null || value === '' ? '' : String(value)
  const original = String(text ?? '')
  const tokens = original.match(/[^\r\n]*(?:\r\n|\n|$)/g) ?? []
  if (tokens.at(-1) === '') tokens.pop()
  let end = tokens.length
  for (let i = 0; i < tokens.length; i++) if (/^##\s*(.+?)\s*(?:\r?\n)?$/.test(tokens[i])) { end = i; break }
  let found = -1, lastMeta = -1, title = -1
  for (let i = 0; i < end; i++) {
    const line = tokens[i].replace(/\r?\n$/, '')
    if (/^#\s+(.+)$/.test(line)) { title = i; continue }
    if (!META_LINE.test(line)) continue
    lastMeta = i
    if (/^>\s*\*\*主类型\*\*\s*[:：]/.test(line)) { found = i; break }
  }
  if (found >= 0) {
    const raw = tokens[found]
    const ending = /\r?\n$/.test(raw) ? raw.slice(raw.length - (raw.endsWith('\r\n') ? 2 : 1)) : ''
    if (!next) { tokens.splice(found, 1); return tokens.join('') }
    const line = raw.slice(0, raw.length - ending.length)
    const prefix = line.match(/^>\s*\*\*主类型\*\*\s*[:：]\s*/)?.[0] ?? '> **主类型**：'
    tokens[found] = prefix + next + ending
    return tokens.join('')
  }
  if (!next) return original
  const eol = original.includes('\r\n') ? '\r\n' : '\n'
  const line = `> **主类型**：${next}`
  if (lastMeta >= 0) {
    const previous = tokens[lastMeta]
    tokens.splice(lastMeta + 1, 0, /\r?\n$/.test(previous) ? line + eol : eol + line)
    return tokens.join('')
  }
  if (title < 0) return null
  let at = title + 1
  if (tokens[at] !== undefined && tokens[at].trim() === '') at++
  if (!/\r?\n$/.test(tokens[title])) tokens[title] += eol
  tokens.splice(at, 0, line + eol, eol)
  return tokens.join('')
}

export function searchableText(card) {
  return [
    card.title, Object.values(card.meta ?? {}).join(' '),
    card.triggers.join(' '), card.anchors.join(' '),
    card.steps.map(step => step.text + ' ' + step.body.join(' ')).join(' '),
    card.checks.join(' '), card.antipatterns.map(row => `${row.wrong} ${row.why}`).join(' '),
    card.notes.join(' '),
  ].join('\n').toLowerCase()
}
