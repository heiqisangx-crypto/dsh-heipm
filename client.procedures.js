window.__ModuleLoader__.load({
  id: 'dsh-heipm',
  chunk: 'client.procedures.js',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useState } = React

    const CSS = `      .pm-setup-block { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 10px 12px; border-radius: 10px;
        border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
      .pm-setup-dir { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px;
        padding: 1px 5px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); color: var(--pm-accent-strong); }
      .pm-proc-setup {
        display: grid; align-items: start; gap: 8px; padding: 0 0 10px;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
      }
      .pm-proc-setup > .pm-banner { grid-column: 1 / -1; order: 9; }
      .pm-proc-setup > .pm-setup-block.meta { order: 2; }
      .pm-proc-setup > .pm-setup-block.legacy { order: 3; }
      .pm-chip-wrap { display: flex; flex-wrap: wrap; gap: 4px; max-height: 76px; overflow-y: auto; }
      .pm-chip-wrap .pm-chip { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .pm-dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; background: var(--dsw-alias-border-l1); }
      .pm-dot.on { background: var(--pm-accent); }
      .pm-proc-bar, .pm-proc-actions, .pm-proc-pending {
        display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0;
      }
      .pm-proc-bar { padding: 14px 24px 0; font-size: 12.5px; gap: 10px; }
      .pm-proc-bar strong { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; }
      .pm-proc-bar .pm-proc-count { border-radius: 12px; padding: 2px 8px; font-size: 11px;
        background: var(--pm-accent-soft); color: var(--pm-accent-strong); font-variant-numeric: tabular-nums; }
      .pm-proc-field { box-sizing: border-box; min-width: 0; max-width: 100%; border-radius: 8px; padding: 7px 10px;
        border: 1px solid var(--dsw-alias-border-l1); font: inherit; font-size: 12.5px;
        color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); }
      .pm-proc-field:focus { outline: 2px solid var(--pm-accent-ring); outline-offset: 1px; }
      .pm-proc-bar input { flex: 1 1 210px; max-width: min(360px,100%); }
      .pm-proc-bar > .pm-proc-actions { margin-inline-start: auto; }
      .pm-proc-bar .pm-btn { white-space: nowrap; }
      .pm-proc-pending, .pm-proc-bar [role=alert] { flex-basis: 100%; max-height: 140px; overflow: auto; }
      .pm-proc-pending .pm-btn { white-space: normal; overflow-wrap: anywhere; }
      .pm-proc-bar [role=alert] { color: var(--dsw-alias-state-error-primary); }
      .pm-proc-editor { display: flex; flex-direction: column; gap: 10px; }
      .pm-form { display: flex; flex-direction: column; gap: 14px; }
      .pm-form-block { display: flex; flex-direction: column; gap: 6px; }
      .pm-form-label { font-size: 11px; font-weight: 600; letter-spacing: .02em;
        color: var(--dsw-alias-label-secondary); text-transform: uppercase; }
      .pm-form-row { display: flex; align-items: flex-start; gap: 6px; }
      .pm-form-row > input, .pm-form-row > textarea, .pm-form-row > select { flex: 1 1 auto; }
      .pm-form-row > select { flex: 0 0 96px; }
      .pm-form-chips { display: flex; flex-wrap: wrap; gap: 6px; }
      .pm-form-chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 4px 3px 10px;
        border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-2); font-size: 11.5px; }
      .pm-form-chip button { border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
        cursor: pointer; font-size: 13px; line-height: 1; padding: 2px 4px; border-radius: 999px; }
      .pm-form-chip button:hover { background: var(--pm-accent-soft); color: var(--pm-accent-strong); }
      .pm-form-add { align-self: flex-start; }
      .pm-proc-editor textarea { flex: 1; min-height: 160px; resize: vertical; font-family: ui-monospace, monospace; line-height: 1.6; }
      .pm-proc-split {
        flex: 1 1 auto; min-height: 0; display: flex; margin-top: 12px;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .pm-proc-list-wrap { flex: 1 1 auto; min-width: 0; overflow: auto; padding: 16px 24px 24px; }
      .pm-proc-groups { display: flex; flex-direction: column; gap: 8px; }
      .pm-proc-group {
        border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; overflow: hidden;
        background: var(--dsw-alias-bg-layer-1);
      }
      .pm-proc-group-head {
        display: flex; align-items: center; gap: 7px; width: 100%; padding: 6px 10px;
        border: 0; background: var(--dsw-alias-bg-layer-2); color: inherit;
        font: inherit; font-size: 12px; font-weight: 600; text-align: left; cursor: pointer;
      }
      .pm-proc-group-head:hover { background: var(--pm-accent-soft); }
      .pm-proc-group-head:focus-visible { outline: 2px solid var(--pm-accent-ring); outline-offset: -2px; }
      .pm-proc-group-caret {
        flex: 0 0 auto; width: 9px; font-size: 9px; line-height: 1; color: var(--dsw-alias-label-secondary);
      }
      .pm-proc-group-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .pm-proc-group-count { flex: 0 0 auto; font-size: 11px; font-weight: 500; color: var(--dsw-alias-label-secondary); }
      .pm-proc-row {
        display: flex; align-items: center; gap: 10px; width: 100%; min-height: 28px;
        padding: 4px 10px 4px 26px; border: 0; border-top: 1px solid var(--dsw-alias-border-l1);
        background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
      }
      .pm-proc-row:hover { background: var(--pm-accent-soft); }
      .pm-proc-row:active { background: var(--pm-accent); }
      .pm-proc-row:active .pm-proc-row-title,
      .pm-proc-row:active .pm-proc-row-size { color: var(--pm-accent-ink); }
      .pm-proc-row:focus-visible { outline: 2px solid var(--pm-accent-ring); outline-offset: -2px; }
      .pm-proc-row.active { background: var(--pm-accent-soft); box-shadow: inset 2px 0 0 var(--pm-accent); }
      .pm-proc-row.active .pm-proc-row-title { color: var(--pm-accent-strong); }
      .pm-proc-row-title {
        flex: 1 1 auto; min-width: 0; font-size: 12.5px; line-height: 1.4;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .pm-proc-row-size { flex: 0 0 auto; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .pm-proc-preview {
        flex: 0 0 var(--pm-preview-width, 42%); min-width: 280px; display: flex; flex-direction: column; min-height: 0;
        border-left: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1);
      }
      .pm-preview-scroll { flex: 1 1 auto; overflow: auto; padding: 16px 20px 28px; }
      .pm-preview-head {
        display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; padding-bottom: 10px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
      }
      .pm-preview-title { font-size: 14px; font-weight: 600; word-break: break-word; }
      .pm-preview-path { font-size: 11px; color: var(--dsw-alias-label-secondary); word-break: break-all; }
      .pm-preview-empty {
        margin: auto; padding: 32px 20px; text-align: center;
        font-size: 12.5px; color: var(--dsw-alias-label-secondary);
      }
      .pm-md { font-size: 12.5px; line-height: 1.7; color: var(--dsw-alias-label-primary); }
      .pm-md h1, .pm-md h2, .pm-md h3, .pm-md h4 { margin: 16px 0 8px; line-height: 1.35; }
      .pm-md h1 { font-size: 17px; }
      .pm-md h2 { font-size: 15px; }
      .pm-md h3 { font-size: 13.5px; }
      .pm-md h4 { font-size: 12.5px; }
      .pm-md > :first-child { margin-top: 0; }
      .pm-md p { margin: 8px 0; }
      .pm-md ul, .pm-md ol { margin: 8px 0; padding-left: 22px; }
      .pm-md li { margin: 3px 0; }
      .pm-md code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px;
        padding: 1px 4px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2);
      }
      .pm-md pre {
        margin: 10px 0; padding: 10px 12px; overflow: auto; border-radius: 8px;
        background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1);
      }
      .pm-md pre code { padding: 0; background: transparent; font-size: 11.5px; line-height: 1.55; }
      .pm-md blockquote {
        margin: 10px 0; padding: 2px 0 2px 12px;
        border-left: 3px solid var(--pm-accent); color: var(--dsw-alias-label-secondary);
      }
      .pm-md a { color: var(--pm-accent-strong); text-decoration: none; }
      .pm-md a:hover { text-decoration: underline; }
      .pm-md hr { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); margin: 14px 0; }
      .pm-md table { border-collapse: collapse; margin: 10px 0; width: 100%; display: block; overflow: auto; }
      .pm-md th, .pm-md td { border: 1px solid var(--dsw-alias-border-l1); padding: 5px 8px; text-align: left; vertical-align: top; }
      .pm-md th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
      @media (max-width: 1180px) {
        .pm-proc-split { flex-direction: column; overflow: auto; }
        .pm-proc-list-wrap { overflow: visible; }
        .pm-proc-preview {
          flex: 1 1 auto; width: auto; min-width: 0; max-height: 46vh;
          border-left: 0; border-top: 1px solid var(--dsw-alias-border-l1);
        }
        .pm-proc-split > .pm-resizer { display: none; }
      }`

    function injectStyles() {
      if (typeof document === 'undefined' || !document.head || typeof document.createElement !== 'function') return
      if (document.querySelector('style[data-dsh-heipm-procedures]')) return
      const style = document.createElement('style')
      style.setAttribute('data-dsh-heipm-procedures', '')
      if (style.dataset) style.dataset.plugin = 'dsh-heipm'
      style.textContent = CSS
      document.head.appendChild(style)
    }

    injectStyles()


    const NS = 'dsh-heipm/procedures'

    const EN = {
      'global.scope': 'Shared library',
      'global.search': 'Search titles and content',
      'global.new': 'New card', 'global.edit': 'Edit', 'global.delete': 'Delete',
      'global.save': 'Save globally', 'global.cancel': 'Cancel', 'global.name': 'Card name',
      'global.confirm': 'This affects all projects. Confirm that this content is safe to share.',
      'global.remove': 'Delete this shared card from all projects?',
      'global.empty': 'No matching shared cards.',
      'global.import': 'Import project cards', 'global.review':'Review private imports',
      'global.counts':'Cards / duplicates / conflicts / warnings', 'global.question':'Back up and import privately? Source files stay unchanged.',
      'global.none':'No private cards to review.',
      'global.reject':'Reject', 'global.rejectAsk':'Discard this private draft? The source file is not changed.',
      'form.title':'Title', 'form.summary':'When it applies', 'form.triggers':'Triggers', 'form.anchors':'Anchors',
      'form.steps':'Steps', 'form.checks':'Checks', 'form.anti':'Dead ends', 'form.notes':'Notes',
      'form.add':'+ Add', 'form.wrong':'Dead end', 'form.why':'Why it fails', 'form.meta':'Extra fields',
      'step.step':'Step', 'step.preferred':'Preferred', 'step.blocked':'Blocked',
      'col.preview': 'Preview',
      'empty.procedures.title': 'No procedures yet',
      'empty.procedures.body': 'Create procedures/ in this project to collect cards. Record one line in procedures/_inbox.md the moment a pitfall costs a retry.',
      'doc.exists': 'present',
      'doc.missing': 'missing',
      'card.meta': 'Index / support file',
      'procedures.templates.title': 'Index & templates',
      'procedures.templates.desc': 'Files are created at ',
      'procedures.templates.descTail': ' — not in the project root. A missing file is copied from the templates bundled with this plugin.',
      'procedures.templates.ok': 'all present',
      'procedures.templates.creating': 'Creating…',
      'procedures.templates.create': 'Create',
      'procedures.templates.createAll': 'Create missing files',
      'procedures.templates.created': 'Created',
      'procedures.templates.failed': 'Could not create',
      'procedures.templates.stale': 'out of date',
      'procedures.templates.update': 'Update',
      'procedures.templates.updating': 'Updating…',
      'procedures.templates.updateAll': 'Update out-of-date files',
      'procedures.templates.updated': 'Updated',
      'procedures.templates.syncFailed': 'Could not update',
      'procedures.templates.confirmUpdate': 'Overwrite these files with the plugin templates?',
      'procedures.legacy.title': 'Legacy procedures/',
      'procedures.legacy.desc': 'Files still sit in ',
      'procedures.legacy.source': 'procedures/',
      'procedures.legacy.descTail': ' at the project root. They stay readable, but migrating moves them into the plugin folder.',
      'procedures.legacy.migrate': 'Migrate into .dsh/dsh-heipm/procedures',
      'procedures.legacy.migrating': 'Migrating…',
      'procedures.legacy.moved': 'Migrated',
      'procedures.legacy.conflicts': 'kept in place (name already exists)',
      'procedures.legacy.failed': 'Migration failed',
      'doc.skipped': 'skipped',
      'procedures.group.other': 'Uncategorized',
      'procedures.group.count': 'cards',
      'procedures.preview.empty': 'Select a card to preview it here.',
      'procedures.preview.tooLarge': 'This file is too large to preview.',
      'procedures.preview.error': 'The file could not be read.',
    }

    const ZH = {
      'global.scope': '全局知识库',
      'global.search': '搜索卡名和正文',
      'global.new': '新建卡片', 'global.edit': '编辑', 'global.delete': '删除',
      'global.save': '保存到全局', 'global.cancel': '取消', 'global.name': '卡名',
      'global.confirm': '此变更影响所有项目。请确认已移除私有路径、日志与敏感信息。',
      'global.remove': '确定从所有项目删除这张共享卡片？',
      'global.empty': '没有匹配的共享卡片。',
      'global.import': '导入本项目旧卡', 'global.review':'审阅未发布卡',
      'global.counts':'卡片 / 重复 / 冲突 / 警告', 'global.question':'备份后导入为私有草稿？不会修改原文件。',
      'global.none':'没有待审阅的私有卡。',
      'global.reject':'拒绝', 'global.rejectAsk':'丢弃这张私有草稿？原始文件不会被修改。',
      'form.title':'标题', 'form.summary':'适用范围', 'form.triggers':'触发', 'form.anchors':'锚点',
      'form.steps':'流程步骤', 'form.checks':'验券', 'form.anti':'别再来', 'form.notes':'注意',
      'form.add':'+ 添加', 'form.wrong':'弯路', 'form.why':'为什么不通', 'form.meta':'其他字段',
      'step.step':'步骤', 'step.preferred':'首选', 'step.blocked':'被挡时',
      'col.preview': '预览',
      'empty.procedures.title': '还没有经验流程',
      'empty.procedures.body': '在本项目创建 procedures/ 以收集卡片。每当一次踩坑多花了重试，就立刻在 procedures/_inbox.md 记一行。',
      'doc.exists': '已存在',
      'doc.missing': '缺失',
      'card.meta': '索引 / 附属文件',
      'procedures.templates.title': '索引与模板',
      'procedures.templates.desc': '文件创建在 ',
      'procedures.templates.descTail': '，不会写到项目根目录；缺失的从插件内置模板复制。',
      'procedures.templates.ok': '齐全',
      'procedures.templates.creating': '创建中…',
      'procedures.templates.create': '创建',
      'procedures.templates.createAll': '创建缺失文件',
      'procedures.templates.created': '已创建',
      'procedures.templates.failed': '创建失败',
      'procedures.templates.stale': '有更新',
      'procedures.templates.update': '更新',
      'procedures.templates.updating': '更新中…',
      'procedures.templates.updateAll': '更新过期的模板',
      'procedures.templates.updated': '已更新',
      'procedures.templates.syncFailed': '更新失败',
      'procedures.templates.confirmUpdate': '确认用插件内置模板覆盖这些文件？',
      'procedures.legacy.title': '老目录 procedures/',
      'procedures.legacy.desc': '这些卡片仍在项目根目录的 ',
      'procedures.legacy.source': 'procedures/',
      'procedures.legacy.descTail': ' 下。它们照常可读，迁移会把它们搬到插件目录里。',
      'procedures.legacy.migrate': '迁移到 .dsh/dsh-heipm/procedures',
      'procedures.legacy.migrating': '迁移中…',
      'procedures.legacy.moved': '已迁移',
      'procedures.legacy.conflicts': '同名未覆盖，仍留在原处',
      'procedures.legacy.failed': '迁移失败',
      'doc.skipped': '跳过',
      'procedures.group.other': '未分类',
      'procedures.group.count': '张',
      'procedures.preview.empty': '选择一张卡片，在这里查看内容。',
      'procedures.preview.tooLarge': '文件过大，无法预览。',
      'procedures.preview.error': '文件读取失败。',
    }

    function createProceduresUi(deps) {
      const { Badge, api, ResizeHandle, formatBytes, loadStoredWidth, saveStoredWidth, previewSpec, locale, registerLocale } = deps
      registerLocale(locale.register(NS, { en: EN, zh: ZH }))
      const t = locale.bind(NS)

    /* ----- markdown preview (read-only, small subset) ----- */

    function renderInline(text, keyPrefix) {
      const source = String(text == null ? '' : text)
      const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g
      const nodes = []
      let last = 0
      let index = 0
      let match
      while ((match = pattern.exec(source)) !== null) {
        if (match.index > last) nodes.push(source.slice(last, match.index))
        const token = match[0]
        const key = `${keyPrefix}-i${index}`
        if (token.startsWith('**')) nodes.push(h('strong', { key }, token.slice(2, -2)))
        else if (token.startsWith('`')) nodes.push(h('code', { key }, token.slice(1, -1)))
        else {
          const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
          nodes.push(h('a', { key, href: link[2], target: '_blank', rel: 'noreferrer' }, link[1]))
        }
        last = match.index + token.length
        index += 1
      }
      if (last < source.length) nodes.push(source.slice(last))
      return nodes.length ? nodes : ''
    }

    function splitTableRow(line) {
      return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim())
    }

    function isBlockStart(line) {
      return /^(#{1,4}\s|```|>|\||\s*[-*+]\s|\s*\d+[.)]\s|----|\*\*\*)/.test(line)
    }

    function parseMarkdown(source) {
      const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n')
      const blocks = []
      let index = 0
      let key = 0
      const nextKey = () => `md-${key++}`

      while (index < lines.length) {
        const line = lines[index]
        if (!line.trim()) { index += 1; continue }

        if (/^```/.test(line.trim())) {
          const body = []
          index += 1
          while (index < lines.length && !/^```\s*$/.test(lines[index].trim())) {
            body.push(lines[index])
            index += 1
          }
          if (index < lines.length) index += 1
          blocks.push(h('pre', { key: nextKey() }, h('code', null, body.join('\n'))))
          continue
        }

        if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
          blocks.push(h('hr', { key: nextKey() }))
          index += 1
          continue
        }

        const heading = /^(#{1,4})\s+(.*?)\s*#*\s*$/.exec(line)
        if (heading) {
          blocks.push(h(`h${heading[1].length}`, { key: nextKey() }, renderInline(heading[2], nextKey())))
          index += 1
          continue
        }

        if (/^\s*>/.test(line)) {
          const parts = []
          while (index < lines.length && /^\s*>/.test(lines[index])) {
            parts.push(lines[index].replace(/^\s*>\s?/, ''))
            index += 1
          }
          blocks.push(h('blockquote', { key: nextKey() },
            parts.map((part, partIndex) => h('p', { key: `q${partIndex}` }, renderInline(part, `q${partIndex}`)))))
          continue
        }

        if (/^\s*\|.*\|\s*$/.test(line) && index + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[index + 1])) {
          const head = splitTableRow(line)
          index += 2
          const rows = []
          while (index < lines.length && /^\s*\|.*\|\s*$/.test(lines[index])) {
            rows.push(splitTableRow(lines[index]))
            index += 1
          }
          const headCells = head.map((cell, cellIndex) =>
            h('th', { key: `h${cellIndex}` }, renderInline(cell, `h${cellIndex}`)))
          const bodyRows = rows.map((row, rowIndex) =>
            h('tr', { key: `r${rowIndex}` }, row.map((cell, cellIndex) =>
              h('td', { key: `c${cellIndex}` }, renderInline(cell, `r${rowIndex}-${cellIndex}`)))))
          blocks.push(h('div', { key: nextKey(), className: 'pm-table' },
            h('table', null,
              h('thead', null, h('tr', null, headCells)),
              h('tbody', null, bodyRows),
            ),
          ))
          continue
        }

        if (/^\s*[-*+]\s+/.test(line)) {
          const items = []
          while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
            items.push(h('li', { key: nextKey() }, renderInline(lines[index].replace(/^\s*[-*+]\s+/, ''), nextKey())))
            index += 1
          }
          blocks.push(h('ul', { key: nextKey() }, items))
          continue
        }

        if (/^\s*\d+[.)]\s+/.test(line)) {
          const items = []
          while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
            items.push(h('li', { key: nextKey() }, renderInline(lines[index].replace(/^\s*\d+[.)]\s+/, ''), nextKey())))
            index += 1
          }
          blocks.push(h('ol', { key: nextKey() }, items))
          continue
        }

        const paragraph = []
        while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) {
          paragraph.push(lines[index].trim())
          index += 1
        }
        if (!paragraph.length) { index += 1; continue }
        blocks.push(h('p', { key: nextKey() }, renderInline(paragraph.join(' '), nextKey())))
      }

      return blocks
    }

    function MarkdownView({ content }) {
      const blocks = useMemo(() => parseMarkdown(content), [content])
      return h('div', { className: 'pm-md' }, blocks)
    }

    /* ----- section: knowledge procedures ----- */

    function ProceduresSetup({ t, project, onReload }) {
      const inventory = project && project.inventory ? project.inventory : null
      const procedures = inventory && inventory.procedures ? inventory.procedures : { items: [], templates: [] }
      const items = Array.isArray(procedures.items) ? procedures.items : []
      const templates = Array.isArray(procedures.templates) ? procedures.templates : []
      const legacy = Array.isArray(procedures.legacy) ? procedures.legacy : []
      const legacyKeys = new Set(legacy.map(entry => entry.path))
      const extras = items.filter(item => item.role === 'meta' && !legacyKeys.has(item.path))
      const missing = templates.filter(entry => !entry.exists)
      const stale = templates.filter(entry => entry.exists && entry.inSync === false)
      const [busy, setBusy] = useState(null)
      const [notice, setNotice] = useState(null)
      const procedureDir = templates.length ? dirOf(templates[0].displayPath) : 'procedures'

      useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(null), 3600)
        return () => clearTimeout(timer)
      }, [notice])

      async function createFiles(files, key) {
        if (busy || !project || !project.path || !files.length) return
        setBusy(key)
        setNotice(null)
        try {
          const result = await api({ action: 'scaffold', projectPath: project.path, files })
          const count = result && Array.isArray(result.created) ? result.created.length : 0
          const skipped = result && Array.isArray(result.skipped) ? result.skipped.length : 0
          setNotice({ kind: 'success', text: `${t('procedures.templates.created')} ${count}${skipped ? ` · ${t('doc.skipped')} ${skipped}` : ''}` })
          if (onReload) onReload()
        } catch (error) {
          const message = error && error.message ? error.message : ''
          setNotice({ kind: 'error', text: `${t('procedures.templates.failed')}: ${message}`.trim() })
        } finally {
          setBusy(null)
        }
      }

      async function updateFiles(files, key) {
        if (busy || !project || !project.path || !files.length) return
        const listed = files.join('\n')
        if (!window.confirm(`${t('procedures.templates.confirmUpdate')}\n${listed}`)) return
        setBusy(key)
        setNotice(null)
        try {
          const result = await api({ action: 'sync-templates', projectPath: project.path, files })
          const count = result && Array.isArray(result.updated) ? result.updated.length : 0
          const skipped = result && Array.isArray(result.skipped) ? result.skipped.length : 0
          setNotice({ kind: 'success', text: `${t('procedures.templates.updated')} ${count}${skipped ? ` · ${t('doc.skipped')} ${skipped}` : ''}` })
          if (onReload) onReload()
        } catch (error) {
          const message = error && error.message ? error.message : ''
          setNotice({ kind: 'error', text: `${t('procedures.templates.syncFailed')}: ${message}`.trim() })
        } finally {
          setBusy(null)
        }
      }

      async function migrateLegacy() {
        if (busy || !project || !project.path) return
        setBusy('legacy:migrate')
        setNotice(null)
        try {
          const result = await api({ action: 'migrate', projectPath: project.path })
          const moved = result && Array.isArray(result.moved) ? result.moved.length : 0
          const conflicts = result && Array.isArray(result.conflicts) ? result.conflicts.length : 0
          setNotice({
            kind: moved ? 'success' : 'error',
            text: `${t('procedures.legacy.moved')} ${moved}${conflicts ? ` · ${t('procedures.legacy.conflicts')} ${conflicts}` : ''}`,
          })
          if (onReload) onReload()
        } catch (error) {
          const message = error && error.message ? error.message : ''
          setNotice({ kind: 'error', text: `${t('procedures.legacy.failed')}: ${message}`.trim() })
        } finally {
          setBusy(null)
        }
      }

      function dirOf(value) {
        const text = String(value || '')
        const cut = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'))
        return cut > 0 ? text.slice(0, cut) : text
      }

      function row(item, key, exists) {
        const side = []
        if (!exists) {
          side.push(h('button', {
            key: 'create',
            type: 'button',
            className: 'pm-btn sm',
            disabled: busy !== null,
            onClick: () => createFiles([item.name], `${key}:${item.name}`),
          }, busy === `${key}:${item.name}` ? t('procedures.templates.creating') : t('procedures.templates.create')))
        } else if (item.inSync === false) {
          side.push(h(Badge, { key: 'stale', on: false }, t('procedures.templates.stale')))
          side.push(h('button', {
            key: 'update',
            type: 'button',
            className: 'pm-btn sm',
            disabled: busy !== null,
            onClick: () => updateFiles([item.name], `${key}:${item.name}`),
          }, busy === `${key}:${item.name}` ? t('procedures.templates.updating') : t('procedures.templates.update')))
        } else {
          side.push(h(Badge, { key: 'exists', on: true }, t('doc.exists')))
        }
        return h('li', { key },
          h('div', { className: 'pm-row static' },
            h('span', { className: `pm-dot${exists ? ' on' : ''}` }),
            h('span', { className: 'pm-row-main' },
              h('span', { className: 'pm-row-title' }, item.label ? `${item.label} · ${item.name}` : item.name),
              h('span', { className: 'pm-row-path', title: item.displayPath }, item.displayPath),
            ),
            ...side,
          ),
        )
      }

      return h('div', { className: 'pm-proc-setup' },
        h('div', { className: 'pm-setup-block' },
          h('div', { className: 'pm-card-title' },
            t('procedures.templates.title'),
            h(Badge, { on: missing.length === 0 && stale.length === 0 },
              missing.length
                ? `${missing.length} ${t('doc.missing')}`
                : stale.length
                  ? `${stale.length} ${t('procedures.templates.stale')}`
                  : t('procedures.templates.ok')),
          ),
          h('div', { className: 'pm-card-body' }, t('procedures.templates.desc'), h('code', { className: 'pm-setup-dir' }, procedureDir), t('procedures.templates.descTail')),
          h('ul', { className: 'pm-list' }, templates.map(entry => row({ name: entry.name, label: entry.label, displayPath: entry.displayPath, inSync: entry.inSync }, 'tpl', entry.exists))),
          missing.length
            ? h('button', {
                type: 'button',
                className: 'pm-btn sm',
                disabled: busy !== null,
                onClick: () => createFiles(missing.map(entry => entry.name), 'tpl:all'),
              }, busy === 'tpl:all' ? t('procedures.templates.creating') : t('procedures.templates.createAll'))
            : null,
          stale.length
            ? h('button', {
                type: 'button',
                className: 'pm-btn sm',
                disabled: busy !== null,
                onClick: () => updateFiles(stale.map(entry => entry.name), 'tpl:update-all'),
              }, busy === 'tpl:update-all' ? t('procedures.templates.updating') : t('procedures.templates.updateAll'))
            : null,
        ), legacy.length
            ? h('div', { className: 'pm-setup-block legacy' },
                h('div', { className: 'pm-card-title' },
                  t('procedures.legacy.title'),
                  h(Badge, { on: false }, `${legacy.length} ${t('procedures.group.count')}`),
                ),
                h('div', { className: 'pm-card-body' }, t('procedures.legacy.desc'), h('code', { className: 'pm-setup-dir' }, t('procedures.legacy.source')), t('procedures.legacy.descTail')),
                h('div', { className: 'pm-chip-wrap', title: legacy.map(entry => entry.displayPath).join('\n') },
                  legacy.slice(0, 40).map(entry => h('span', { key: entry.path, className: 'pm-chip', title: entry.displayPath }, entry.name)),
                  legacy.length > 40 ? h('span', { className: 'pm-chip' }, `+${legacy.length - 40}`) : null,
                ),
                h('button', {
                  type: 'button',
                  className: 'pm-btn sm',
                  disabled: busy !== null,
                  onClick: () => migrateLegacy(),
                }, busy === 'legacy:migrate' ? t('procedures.legacy.migrating') : t('procedures.legacy.migrate')),
              )
            : null,
        extras.length ? h('div', { className: 'pm-setup-block meta' },
          h('div', { className: 'pm-card-title' }, t('card.meta'), h(Badge, { on: false }, `${extras.length} ${t('procedures.group.count')}`)),
          h('div', { className: 'pm-chip-wrap', title: extras.map(entry => entry.displayPath).join('\n') },
            extras.map(entry => h('span', { key: entry.path, className: 'pm-chip', title: entry.displayPath }, entry.name)),
          ),
        ) : null,
        notice ? h('div', { className: `pm-banner ${notice.kind}` }, notice.text) : null,
      )
    }

    const PROCEDURES_COLLAPSED_KEY = 'dsh-heipm:proceduresCollapsed:v1'

    function loadCollapsedGroups() {
      try {
        const parsed = JSON.parse(window.localStorage.getItem(PROCEDURES_COLLAPSED_KEY) || '[]')
        if (Array.isArray(parsed)) return parsed.filter(value => typeof value === 'string')
      } catch {}
      return []
    }

    function saveCollapsedGroups(names) {
      try {
        window.localStorage.setItem(PROCEDURES_COLLAPSED_KEY, JSON.stringify(names))
      } catch {}
    }

    function splitProcedureSlug(slug) {
      const text = String(slug || '')
      const match = /^([^-－]+)[-－](.+)$/.exec(text)
      if (!match) return { group: '', label: text }
      const group = match[1].trim()
      if (!group) return { group: '', label: text }
      return { group, label: match[2].trim() || text }
    }

    function groupProcedures(items) {
      const groups = new Map()
      for (const item of items) {
        const { group, label } = splitProcedureSlug(item.slug || item.name)
        if (!groups.has(group)) groups.set(group, { group, procedures: [] })
        groups.get(group).procedures.push({ item, label })
      }
      return [...groups.values()].sort((a, b) => {
        if (!a.group) return b.group ? 1 : 0
        if (!b.group) return -1
        return a.group.localeCompare(b.group)
      })
    }

    function ProceduresSection({ t, project, onReload }) {
      const inventory = project && project.inventory ? project.inventory : null
      const procedures = inventory && inventory.procedures ? inventory.procedures : { roots: [], items: [], templates: [], missing: [] }
      const items = Array.isArray(procedures.items) ? procedures.items : []
      const legacyPaths = new Set((Array.isArray(procedures.legacy) ? procedures.legacy : []).map(entry => entry.path))
      const visible = legacyPaths.size ? items.filter(item => !legacyPaths.has(item.path)) : items
      const [query,setQuery] = useState('')
      const [draft,setDraft] = useState(null)
      const [pending,setPending] = useState(null)
      const [chipText,setChipText] = useState({})
      const [saving,setSaving] = useState(false)
      const [error,setError] = useState('')
      const term = procedures.global ? query.trim().toLowerCase() : ''
      const list = visible.filter(item => (item.role === 'card' || (!item.role && item.kind === 'card')) &&
        (!term || `${item.slug} ${item.content || ''}`.toLowerCase().includes(term)))
      const [selected, setSelected] = useState(() => (list[0] ? list[0].path : null))
      const [collapsed, setCollapsed] = useState(() => loadCollapsedGroups())
      const [previewWidth, setPreviewWidth] = useState(() => loadStoredWidth(previewSpec.key, previewSpec.default, previewSpec.min, previewSpec.max))
      const active = list.find(item => item.path === selected) || null
      const groups = groupProcedures(list)
      const collapsedSet = new Set(collapsed)

      function toggleGroup(group) {
        setCollapsed(current => {
          const next = current.includes(group)
            ? current.filter(value => value !== group)
            : [...current, group]
          saveCollapsedGroups(next)
          return next
        })
      }

      useEffect(() => {
        if (active || !list.length) return
        setSelected(list[0].path)
      }, [active, list.length])

      async function migration(importing) {
        const request = async op=>(await api({action:'procedure.migration',projectPath:project.path,op})).result
        setSaving(true)
        setError('')
        try {
          if (importing) {
            const {counts,duplicates,conflicts,issues,empty} = await request('preview')
            const info = [counts.cards,duplicates.length,conflicts.length,issues.length].join(' / ')
            const text = `${t('global.counts')}: ${info}\n${issues.slice(0,5).map(i=>i.reason).join('\n')}`
            if (empty) { setError(text); return }
            if (!window.confirm(text+'\n'+t('global.question'))) return
            await request('import')
          }
          setPending((await request('pending')).items)
        } catch(e) { setError(e.message || String(e)) }
        finally { setSaving(false) }
      }

      async function changeCard(card) {
        const ask = card.op==='delete' ? 'global.remove' : card.op==='reject' ? 'global.rejectAsk' : 'global.confirm'
        if (saving || !window.confirm(t(ask)+'\n'+card.name)) return
        setSaving(true)
        setError('')
        try {
          const payload = card.op === 'reject'
            ? {op:'reject', id:card.id, rev:card.rev, scope:'global', reason:card.reason ?? ''}
            : card.op === 'save'
            ? {op:'save', name:card.name, rev:card.rev ?? undefined, reviewed:true, scope:'global', card:card.fields}
            : {...card, reviewed:true, scope:'global'}
          const reply = await api({action:'procedure.card',projectPath:project.path,card:payload})
          setDraft(null)
          setPending(null)
          setQuery('')
          if (onReload) await onReload()
          if (reply.result?.id) setSelected(`procedures:${reply.result.id}`)
        } catch (e) { setError(e.message || String(e)) }
        finally { setSaving(false) }
      }

      const blankFields = () => ({title:'',summary:'',meta:{},triggers:[],anchors:[],steps:[],checks:[],antipatterns:[],notes:[]})

      function setFields(patch) {
        setDraft(current => current ? {...current, fields:{...current.fields, ...patch}} : current)
      }

      async function openEdit(item) {
        if (saving) return
        setSaving(true)
        setError('')
        try {
          const reply = await api({action:'procedure.fields',projectPath:project.path,name:item.slug})
          const fields = reply?.result?.card ?? blankFields()
          setDraft({op:'save',id:item.id,rev:reply.result.rev,name:item.slug,fields:{...blankFields(),...fields}})
        } catch (e) { setError(e.message || String(e)) }
        finally { setSaving(false) }
      }

      function chipBlock(key, label) {
        const items = draft.fields[key] || []
        return h('div',{className:'pm-form-block'},
          h('div',{className:'pm-form-label'},label),
          h('div',{className:'pm-form-chips'},
            items.map((item,index)=>h('span',{key:index,className:'pm-form-chip'},item,
              h('button',{type:'button',disabled:saving,'aria-label':t('global.delete'),
                onClick:()=>setFields({[key]:items.filter((_,i)=>i!==index)})},'×'))),
            h('input',{className:'pm-proc-field',style:{flex:'1 1 120px',maxWidth:'180px'},value:chipText[key]||'',
              'aria-label':label,placeholder:t('form.add'),disabled:saving,
              onChange:e=>setChipText(prev=>({...prev,[key]:e.target.value})),
              onKeyDown:e=>{
                if(e.key!=='Enter'||!e.target.value.trim())return
                e.preventDefault()
                setFields({[key]:[...items,e.target.value.trim()]})
                setChipText(prev=>({...prev,[key]:''}))
              }})))
      }

      function lineBlock(key, label) {
        const items = draft.fields[key] || []
        return h('div',{className:'pm-form-block'},
          h('div',{className:'pm-form-label'},label),
          items.map((item,index)=>h('div',{key:index,className:'pm-form-row'},
            h('input',{className:'pm-proc-field',value:item,disabled:saving,
              onChange:e=>setFields({[key]:items.map((value,i)=>i===index?e.target.value:value)})}),
            h('button',{type:'button',className:'pm-btn sm',disabled:saving,'aria-label':t('global.delete'),
              onClick:()=>setFields({[key]:items.filter((_,i)=>i!==index)})},'×'))),
          h('button',{type:'button',className:'pm-btn sm pm-form-add',disabled:saving,
            onClick:()=>setFields({[key]:[...items,'']})},t('form.add')))
      }

      function form() {
        const f = draft.fields
        const steps = f.steps || []
        const anti = f.antipatterns || []
        return h('div',{className:'pm-preview-scroll pm-proc-editor'},
          h('div',{className:'pm-form'},
            draft.rev == null ? h('div',{className:'pm-form-block'},
              h('div',{className:'pm-form-label'},t('global.name')),
              h('input',{className:'pm-proc-field',value:draft.name,disabled:saving,
                onChange:e=>setDraft({...draft,name:e.target.value})})) : null,
            h('div',{className:'pm-form-block'},
              h('div',{className:'pm-form-label'},t('form.title')),
              h('input',{className:'pm-proc-field',value:f.title,disabled:saving,
                onChange:e=>setFields({title:e.target.value})})),
            h('div',{className:'pm-form-block'},
              h('div',{className:'pm-form-label'},t('form.summary')),
              h('input',{className:'pm-proc-field',value:f.summary||'',disabled:saving,
                onChange:e=>setFields({summary:e.target.value})})),
            chipBlock('triggers', t('form.triggers')),
            chipBlock('anchors', t('form.anchors')),
            h('div',{className:'pm-form-block'},
              h('div',{className:'pm-form-label'},t('form.steps')),
              steps.map((step,index)=>h('div',{key:index,className:'pm-form-row'},
                h('select',{className:'pm-proc-field',value:step.kind||'step',disabled:saving,
                  'aria-label':t('form.steps'),
                  onChange:e=>setFields({steps:steps.map((s,i)=>i===index?{...s,kind:e.target.value}:s)})},
                  ['step','preferred','blocked'].map(kind=>h('option',{key:kind,value:kind},t('step.'+kind)))),
                h('input',{className:'pm-proc-field',value:step.text||'',disabled:saving,
                  onChange:e=>setFields({steps:steps.map((s,i)=>i===index?{...s,text:e.target.value}:s)})}),
                h('button',{type:'button',className:'pm-btn sm',disabled:saving,'aria-label':t('global.delete'),
                  onClick:()=>setFields({steps:steps.filter((_,i)=>i!==index)})},'×'))),
              h('button',{type:'button',className:'pm-btn sm pm-form-add',disabled:saving,
                onClick:()=>setFields({steps:[...steps,{kind:'step',text:''}]})},t('form.add'))),
            lineBlock('checks', t('form.checks')),
            h('div',{className:'pm-form-block'},
              h('div',{className:'pm-form-label'},t('form.anti')),
              anti.map((row,index)=>h('div',{key:index,className:'pm-form-row'},
                h('input',{className:'pm-proc-field',value:row.wrong||'',placeholder:t('form.wrong'),disabled:saving,
                  onChange:e=>setFields({antipatterns:anti.map((r,i)=>i===index?{...r,wrong:e.target.value}:r)})}),
                h('input',{className:'pm-proc-field',value:row.why||'',placeholder:t('form.why'),disabled:saving,
                  onChange:e=>setFields({antipatterns:anti.map((r,i)=>i===index?{...r,why:e.target.value}:r)})}),
                h('button',{type:'button',className:'pm-btn sm',disabled:saving,'aria-label':t('global.delete'),
                  onClick:()=>setFields({antipatterns:anti.filter((_,i)=>i!==index)})},'×'))),
              h('button',{type:'button',className:'pm-btn sm pm-form-add',disabled:saving,
                onClick:()=>setFields({antipatterns:[...anti,{wrong:'',why:''}]})},t('form.add'))),
            lineBlock('notes', t('form.notes')),
          ),
          h('div',{className:'pm-proc-actions'},
            h('button',{className:'pm-btn primary',disabled:saving || !(f.title||'').trim() || !draft.name.trim(),
              onClick:()=>changeCard(draft)},t('global.save')),
            h('button',{className:'pm-btn',disabled:saving,onClick:()=>{setDraft(null);setError('')}},t('global.cancel'))))
      }

      function preview() {
        if (procedures.global && draft && draft.fields) return form()
        if (procedures.global && draft) return h('div',{className:'pm-preview-scroll pm-proc-editor'},
          h('input',{className:'pm-proc-field','aria-label':t('global.name'),placeholder:t('global.name'),value:draft.name,disabled:saving || draft.op!=='create',onChange:e=>setDraft({...draft,name:e.target.value})}),
          h('textarea',{className:'pm-proc-field','aria-label':t('global.edit'),value:draft.body,disabled:saving,onChange:e=>setDraft({...draft,body:e.target.value})}),
          h('div',{className:'pm-proc-actions'},
            h('button',{className:'pm-btn primary',disabled:saving || !draft.name.trim() || !/^# +\S/m.test(draft.body),onClick:()=>changeCard(draft)},t('global.save')),
            draft.op==='publish' ? h('button',{className:'pm-btn danger',disabled:saving,
              onClick:()=>changeCard({op:'reject',id:draft.id,rev:draft.rev,name:draft.name})},t('global.reject')) : null,
            h('button',{className:'pm-btn',disabled:saving,onClick:()=>{setDraft(null);setError('')}},t('global.cancel'))))
        if (!active) return h('div', { className: 'pm-preview-empty' }, t('procedures.preview.empty'))
        return h('div', { className: 'pm-preview-scroll' },
          h('div', { className: 'pm-preview-head' },
            h('div', { className: 'pm-preview-title' }, active.slug),
            h('div', { className: 'pm-preview-path' }, active.displayPath),
            procedures.global ? h('div',{className:'pm-proc-actions'},
              h('button',{className:'pm-btn sm',disabled:saving,onClick:()=>openEdit(active)},t('global.edit')),
              h('button',{className:'pm-btn sm danger',disabled:saving,onClick:()=>changeCard({op:'delete',id:active.id,rev:active.version,name:active.slug})},t('global.delete'))) : null,
          ),
          active.tooLarge
            ? h('div', { className: 'pm-preview-empty' }, t('procedures.preview.tooLarge'))
            : typeof active.content !== 'string'
              ? h('div', { className: 'pm-preview-empty' }, t('procedures.preview.error'))
              : h(MarkdownView, { content: active.content }),
        )
      }

      return h('div', { className: 'pm-section-body' },
        procedures.global ? h('div',{className:'pm-proc-bar'},
          h('strong',null,t('global.scope'),h('span',{className:'pm-proc-count'},term ? `${list.length} / ${items.length}` : items.length)),
          h('input',{className:'pm-proc-field',type:'search','aria-label':t('global.search'),placeholder:t('global.search'),value:query,disabled:!!draft,onChange:e=>setQuery(e.target.value)}),
          h('div',{className:'pm-proc-actions'},
            project.path ? h('button',{className:'pm-btn',disabled:saving || !!draft,onClick:()=>migration(true)},t('global.import')) : null,
            project.path ? h('button',{className:'pm-btn',disabled:saving || !!draft,'aria-expanded':!!pending,onClick:()=>pending ? setPending(null) : migration(false)},t('global.review'),pending ? ` (${pending.length})` : '') : null,
            h('button',{className:'pm-btn primary',disabled:saving || !!draft,onClick:()=>setDraft({op:'save',name:'',rev:null,fields:blankFields()})},'+ ',t('global.new'))),
          pending && !draft ? h('div',{className:'pm-proc-pending'},pending.length ? pending.map(row=>h('span',{key:row.id,className:'pm-form-chip'},'',
            h('button',{type:'button',className:'pm-btn sm',disabled:saving,'aria-label':row.name,
              onClick:()=>setDraft({...row,op:'publish'})},row.name),
            h('button',{type:'button',disabled:saving,title:t('global.reject'),'aria-label':t('global.reject'),
              onClick:()=>changeCard({op:'reject',id:row.id,rev:row.rev,name:row.name})},'×'))) : t('global.none')) : null,
          error ? h('div',{role:'alert'},error) : null) : h(ProceduresSetup, { t, project, onReload }),
        h('div', { className: 'pm-proc-split', style: { '--pm-preview-width': `${previewWidth}%` } },
          h('div', { className: 'pm-proc-list-wrap' },
            list.length
              ? h('div', { className: 'pm-proc-groups' }, groups.map(group => {
                  const open = !collapsedSet.has(group.group)
                  const name = group.group || t('procedures.group.other')
                  return h('div', { key: group.group || '__other__', className: 'pm-proc-group' },
                    h('button', {
                      type: 'button',
                      className: 'pm-proc-group-head',
                      'aria-expanded': open,
                      onClick: () => toggleGroup(group.group),
                    },
                      h('span', { className: 'pm-proc-group-caret', 'aria-hidden': 'true' }, open ? '▾' : '▸'),
                      h('span', { className: 'pm-proc-group-name' }, name),
                      h('span', { className: 'pm-proc-group-count' }, `${group.procedures.length} ${t('procedures.group.count')}`),
                    ),
                    open
                      ? h('div', { className: 'pm-proc-group-body' }, group.procedures.map(({ item, label }) => h('button', {
                          key: item.path,
                          type: 'button',
                          className: `pm-proc-row${active && active.path === item.path ? ' active' : ''}`,
                          title: item.displayPath,
                          disabled: procedures.global && (!!draft || saving),
                          onClick: () => setSelected(item.path),
                        },
                          h('span', { className: 'pm-proc-row-title' }, label || item.slug),
                          h('span', { className: 'pm-proc-row-size' }, formatBytes(item.size || 0)),
                        )))
                      : null,
                  )
                }))
              : h('div', { className: 'pm-preview-empty' },
                  h('strong', null, t('empty.procedures.title')),
                  h('div', null, t(procedures.global ? 'global.empty' : 'empty.procedures.body')),
                ),
          ),
          h(ResizeHandle, {
            value: previewWidth,
            min: previewSpec.min,
            max: previewSpec.max,
            step: previewSpec.step,
            unit: '%',
            invert: true,
            label: t('col.preview'),
            onResize: width => {
              setPreviewWidth(current => {
                if (current === width) return current
                saveStoredWidth(previewSpec.key, width)
                return width
              })
            },
            onReset: () => {
              saveStoredWidth(previewSpec.key, previewSpec.default)
              setPreviewWidth(previewSpec.default)
            },
          }),
          h('div', { className: 'pm-proc-preview' }, preview()),
        ),
      )
    }

      function ProceduresSectionLocalized(props) {
        return h(ProceduresSection, { ...props, key:props.project?.path, t })
      }

      return { ProceduresSection: ProceduresSectionLocalized }
    }

    return { createProceduresUi }
  },
})
