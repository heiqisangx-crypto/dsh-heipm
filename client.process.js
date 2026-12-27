// 过程收纳：保留宿主原行，只在选中行前后插入控制条和高度手柄。
window.__ModuleLoader__.load({
  id: 'dsh-heipm',
  chunk: 'client.process.js',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** deps: { HOST_CONTRACT, uiFeatureDisabled } */
    function createProcessShelfModule(deps) {
      const { HOST_CONTRACT, uiFeatureDisabled } = deps
  /* ----- session process shelf: 过程行收进一条只有图标的框，点图标看详情 ----- */

  const PROC_SHELF_ATTR = 'data-hm-proc-shelf'
  const PROC_STEP_ATTR = 'data-hm-proc-step'
  const PROC_ROW_CLASS = 'hm-proc-row'
  const PROC_SHELF_CLASS = 'hm-proc-shelf'
  const PROC_STEP_CLASS = 'hm-proc-step'
  const PROC_SPIN_CLASS = 'hm-proc-spin'
  /* 每步的起止时间：只认我们亲眼看到「running → 停」的步骤，历史步骤没有这段数据。 */
  const PROC_STEP_TIMES = typeof Map === 'function' ? new Map() : null
  const PROC_FOLLOW_KEY = 'heipm:proc-drawer:follow:v1'
  const ACTIVE_CLASS = 'hm-proc-active'
  let follow = readFollowState()

  const PROCESS_SHELF_CSS = `
  .hm-proc-row{display:none!important}
  /* 宿主用 hidden=until-found 折叠整组；不改属性，卸载样式即可恢复。 */
  [data-step-process]:has(.hm-proc-shelf,.hm-proc-active),[data-step-process-body]:has(.hm-proc-shelf,.hm-proc-active),.hm-proc-active[hidden="until-found"]{display:block!important;content-visibility:visible!important;opacity:1!important}
  [data-step-process]:has(.hm-proc-shelf,.hm-proc-active)>:first-child:not([data-step-process-body]){display:none!important}
  [data-step-process-body]:has(.hm-proc-shelf,.hm-proc-active){max-height:none!important;overflow:visible!important;mask-image:none!important;scrollbar-gutter:auto}
  .hm-proc-shelf{align-items:center;align-self:flex-start;background:color-mix(in srgb, var(--hm-line, #94a3b8) 7%, transparent);border:1px solid color-mix(in srgb, var(--hm-line, #94a3b8) 28%, transparent);border-radius:var(--hm-radius, 10px);display:inline-flex;flex-wrap:wrap;gap:2px;margin:2px 0 6px;max-width:100%;padding:3px 6px}
  .hm-proc-step{align-items:center;appearance:none;background:transparent;border:0;border-radius:9px;box-sizing:border-box;color:var(--hm-dim, #a8adb8);cursor:pointer;display:inline-flex;height:32px;justify-content:center;line-height:1;padding:0;position:relative;width:32px}
  .hm-proc-step:hover{background:color-mix(in srgb, var(--hm-accent, #ff9f43) 18%, transparent);color:var(--hm-accent, #ff9f43)}
  .hm-proc-step[aria-expanded="true"]{background:color-mix(in srgb, var(--hm-accent, #ff9f43) 22%, transparent);color:var(--hm-accent, #ff9f43)}
  .hm-proc-step svg{display:block;fill:currentColor;height:19px;width:19px}
  .hm-proc-step[data-hm-proc-running="true"]{color:var(--hm-accent, #ff9f43)}
  .hm-proc-step[data-hm-proc-running="true"] svg{display:none}
  .hm-proc-step[data-hm-proc-count]::after{content:attr(data-hm-proc-count);position:absolute;right:0;bottom:0;border-radius:5px;background:var(--hm-panel,#1b1f26);color:var(--hm-dim,#a8adb8);font-size:10px;line-height:12px;padding:0 2px;pointer-events:none}
  .hm-proc-spin{display:block;width:16px;height:16px;box-sizing:border-box;border-radius:999px;border:2px solid color-mix(in srgb, var(--hm-accent, #ff9f43) 30%, transparent);border-top-color:var(--hm-accent, #ff9f43);animation:hm-proc-spin .7s linear infinite}
  @keyframes hm-proc-spin{to{transform:rotate(360deg)}}
  @media (prefers-reduced-motion: reduce){.hm-proc-spin{animation-duration:2.4s}}
  .hm-proc-follow[data-tracking="true"] svg{display:none}
  .hm-proc-follow[data-tracking="true"]::before{content:'';display:block;flex:0 0 auto;width:11px;height:11px;box-sizing:border-box;border-radius:999px;border:2px solid color-mix(in srgb, var(--hm-accent, #ff9f43) 30%, transparent);border-top-color:var(--hm-accent, #ff9f43);animation:hm-proc-spin .7s linear infinite}
  .hm-proc-toolbar,.hm-proc-active{background:var(--hm-panel, #1b1f26);border:1px solid color-mix(in srgb, var(--hm-line, #94a3b8) 30%, transparent);box-sizing:border-box;width:100%;min-width:0}
  .hm-proc-toolbar{display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:var(--hm-radius, 10px) var(--hm-radius, 10px) 0 0;color:var(--hm-ink, #eceef2);font-size:13px}
  .hm-proc-active{border-top:0;border-radius:0 0 var(--hm-radius, 10px) var(--hm-radius, 10px);margin-block:0!important;padding:8px;flex:none;height:calc(20lh + 17px)!important;max-height:none;overflow:auto!important}
  .hm-proc-toolbar[data-sliding],.hm-proc-toolbar[data-sliding]+.hm-proc-active{overflow:hidden!important;min-height:0!important}
  .hm-proc-active [data-hm-proc-heading]:is([aria-expanded="true"],:has(> button[aria-expanded="true"])){display:none!important}
  .hm-proc-active [data-disclosure-header]:has(> [data-hm-proc-heading]:only-child[aria-expanded="true"]){display:none!important}
  .hm-proc-active [data-program-call] [data-hm-proc-heading]{display:none!important}
  .hm-proc-title{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
  .hm-proc-meta{max-width:25%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--hm-dim, #a8adb8);font-size:12px}
  @media(max-width:540px){.hm-proc-meta{display:none}}
  .hm-proc-close{appearance:none;background:transparent;border:0;border-radius:8px;color:var(--hm-dim, #a8adb8);cursor:pointer;flex:0 0 auto;font-size:18px;height:28px;line-height:1;padding:0;width:28px}
  .hm-proc-close:hover{background:color-mix(in srgb, var(--hm-line, #94a3b8) 14%, transparent);color:var(--hm-ink, #eceef2)}
  .hm-proc-nav{appearance:none;background:transparent;border:1px solid color-mix(in srgb, var(--hm-line, #94a3b8) 35%, transparent);border-radius:8px;color:var(--hm-dim, #a8adb8);cursor:pointer;flex:0 0 auto;font-size:15px;height:26px;line-height:1;padding:0;width:26px}
  .hm-proc-nav:hover:not([disabled]){border-color:color-mix(in srgb, var(--hm-accent, #ff9f43) 55%, transparent);color:var(--hm-accent, #ff9f43)}
  .hm-proc-nav[disabled]{cursor:default;opacity:.35}
  .hm-proc-follow{appearance:none;background:transparent;border:1px solid color-mix(in srgb, var(--hm-line, #94a3b8) 35%, transparent);border-radius:8px;color:var(--hm-dim, #a8adb8);cursor:pointer;flex:0 0 auto;font-size:12px;height:26px;line-height:1;padding:0 9px;white-space:nowrap}
  .hm-proc-follow:hover{border-color:color-mix(in srgb, var(--hm-accent, #ff9f43) 55%, transparent);color:var(--hm-accent, #ff9f43)}
  .hm-proc-follow[aria-pressed="true"]{background:color-mix(in srgb, var(--hm-accent, #ff9f43) 22%, transparent);border-color:color-mix(in srgb, var(--hm-accent, #ff9f43) 60%, transparent);color:var(--hm-accent, #ff9f43)}
  .hm-proc-follow{align-items:center;display:inline-flex;gap:5px}
  .hm-proc-follow svg{display:block;fill:currentColor;height:13px;width:13px}
  `

  /* 一行算「过程」还是「正文」：只看 kind / groupPart / 内容特征，不认哈希类名。 */
  function classifyFlowRow(row) {
    const kind = row && row.kind
    /* turn-process 是宿主自己的「已折叠 N 行」摘要按钮，不是一步：藏掉，但不给图标。 */
    if (kind === 'turn-process') return 'skip'
    if (kind === 'tool-call' || kind === 'system-prompt') return 'process'
    /* 上下文注入是「系统塞进来的上下文」，和工具调用一样属于过程，不该占正文。 */
    if (row && row.isContextInjection) return 'process'
    if (kind === 'assistant-step') {
      if (row.part === 'reasoning') return 'process'
      if (row.part === 'response') return 'prose'
      if (row.hasProse) return 'prose'
      return row.hasThinking || row.hasTool ? 'process' : 'prose'
    }
    return 'prose'
  }

  /* 连续的过程行算一组；中间夹一条正文就断开，「跳过」的行不打断。 */
  function planProcessGroups(roles) {
    const groups = []
    let current = []
    for (let index = 0; index < roles.length; index += 1) {
      const role = roles[index]
      if (role === 'process') current.push(index)
      else if (role === 'skip') continue
      else if (current.length) {
        groups.push(current)
        current = []
      }
    }
    if (current.length) groups.push(current)
    return groups
  }

  function insideThinking(node) {
    return !!(node && node.closest && node.closest(HOST_CONTRACT.rowThinking))
  }

  function flowHasProse(row) {
    for (const node of row.querySelectorAll('p, ul, ol, pre, table, blockquote, h1, h2, h3, h4, h5, h6')) {
      if (!insideThinking(node)) return true
    }
    return false
  }

  function describeFlowRow(row) {
    return {
      kind: row.getAttribute('data-chat-flow-kind'),
      part: row.getAttribute('data-chat-group-part') || '',
      hasThinking: !!row.querySelector(HOST_CONTRACT.rowThinking),
      hasTool: !!row.querySelector(HOST_CONTRACT.rowTool),
      hasProse: flowHasProse(row),
      /* 上下文注入行（runtime-context / step-tail 等）：宿主新增，也要进过程组。 */
      isContextInjection: !!row.querySelector('[data-context-source], [data-context-injection-body]'),
    }
  }

  function svgIcon(doc, path) {
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 16 16')
    svg.setAttribute('aria-hidden', 'true')
    const shape = doc.createElementNS('http://www.w3.org/2000/svg', 'path')
    shape.setAttribute('d', path)
    shape.setAttribute('fill', 'currentColor')
    svg.appendChild(shape)
    return svg
  }

  const FOLLOW_ICON = 'M8 3.4a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2zm0 2.4a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z'

  /* 图标在文字左边；标签单独一个 span，刷新文案时不重画图标。 */
  function appendButtonIcon(button, doc, path) {
    const icon = svgIcon(doc, path)
    const shape = icon.querySelector('path')
    if (shape) shape.setAttribute('fill-rule', 'evenodd')
    icon.setAttribute('class', 'hm-proc-icon')
    const label = doc.createElement('span')
    label.className = 'hm-proc-label'
    button.appendChild(icon)
    button.appendChild(label)
  }

  /* 图标直接借宿主的：行标题前方那个 svg；借不到才画一个自己的。 */
  /* 只借「行首图标」：宿主展开时 leading 里只剩收起箭头，不能当图标用。 */
  /* 展开态拿不到图标时沿用同一 flowKey 上次借到的那个：重建不会把它冲成兜底菱形。 */
  const PROC_LAST_ICON = typeof Map === 'function' ? new Map() : null
  function rowIcon(row, doc) {
    const key = row.getAttribute('data-chat-flow-key')
    const leading = row.querySelector('[class*="_leading"]')
    const svgs = leading ? leading.querySelectorAll('svg') : []
    const toggle = row.querySelector('[data-disclosure-row][aria-expanded]')
    const open = !!(toggle && toggle.getAttribute('aria-expanded') === 'true')
    let host = null
    /* 收起态：图标 + 悬停箭头（2 个 svg）或只有图标（1 个）；展开态：只有箭头。 */
    if (svgs.length >= 2) host = svgs[0]
    else if (svgs.length === 1 && !open) host = svgs[0]
    if (host && typeof host.cloneNode === 'function') {
      const clone = host.cloneNode(true)
      clone.setAttribute('aria-hidden', 'true')
      if (PROC_LAST_ICON && key) PROC_LAST_ICON.set(key, clone)
      return clone
    }
    const cached = PROC_LAST_ICON && key ? PROC_LAST_ICON.get(key) : null
    if (cached && typeof cached.cloneNode === 'function') return cached.cloneNode(true)
    const kind = row.getAttribute('data-chat-flow-kind')
    const path = kind === 'tool-call'
      ? 'M8 2.4l5.6 5.6L8 13.6 2.4 8z'
      : 'M8 1.4l1.5 4.1 4.1 1.5-4.1 1.5L8 12.6 6.5 8.5 2.4 7l4.1-1.5z'
    return svgIcon(doc, path)
  }

  function rowSummary(row) {
    const label = row.querySelector(HOST_CONTRACT.rowDisclosure)
    const text = label ? label.textContent : row.textContent
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  }

  /* 批量调用（程序调用）的子调用数：宿主头部的 ×N 文案。 */
  function rowBatchCount(row) {
    const heading = row.querySelector(HOST_CONTRACT.rowDisclosure)
    if (!heading || !heading.closest('[data-program-call]')) return 0
    const found = /×\s*(\d+)/.exec(heading.textContent || '')
    return found ? Number(found[1]) : 0
  }

  // 只处理工具栏取标题的那一行，正文里的折叠控件不参与。
  function syncHeading(state, row) {
    const heading = row?.querySelector(HOST_CONTRACT.rowDisclosure) || null
    if (state.heading !== heading) {
      state.heading?.removeAttribute('data-hm-proc-heading')
      state.heading = heading
    }
    if (!row) return
    const header = heading?.parentElement
    const hasBody = header?.hasAttribute('data-disclosure-header') && header.nextElementSibling
    if (!hasBody) heading?.removeAttribute('data-hm-proc-heading')
    const toggle = heading?.hasAttribute('aria-expanded') ? heading
      : heading?.querySelector(':scope > button[aria-expanded]') || row.querySelector('[data-sample][aria-expanded]')
    if (toggle) {
      if (!state.visited.has(toggle)) {
        state.visited.add(toggle)
        if (toggle.getAttribute('aria-expanded') === 'false') toggle.click?.()
      }
    } else if (!heading?.closest('[data-program-call]')) {
      /* 程序调用的 verbose 头部本来就不带 aria-expanded，仍要标记它好藏掉重复标题。 */
      return
    }
    if (hasBody && !heading.hasAttribute('data-hm-proc-heading')) {
      heading.setAttribute('data-hm-proc-heading', '')
    }
  }


  /* 一步的耗时：只有「我们看着它从 running 变成结束」的步骤才有数。 */
  function stepTiming(key) {
    if (!PROC_STEP_TIMES || key === null || key === undefined) return null
    return PROC_STEP_TIMES.get(String(key)) || null
  }

  function formatStepTime(ms) {
    if (!(ms >= 0)) return ''
    if (ms < 1000) return Math.round(ms) + 'ms'
    const seconds = ms / 1000
    if (seconds < 60) return (seconds < 10 ? seconds.toFixed(1) : String(Math.round(seconds))) + 's'
    return Math.floor(seconds / 60) + 'm ' + Math.round(seconds % 60) + 's'
  }

  /* 单步没有 token 数据，能拿到的只有整轮用量；有就顺带显示，没有就不显示。 */
  function turnUsageText(row) {
    const turn = row.getAttribute('data-chat-turn')
    if (turn === null || turn === undefined || !row.parentElement) return ''
    let tail = null
    for (const node of row.parentElement.querySelectorAll('[data-chat-flow-kind="turn-tail"]')) {
      if (node.getAttribute('data-chat-turn') === String(turn)) {
        tail = node
        break
      }
    }
    if (!tail) return ''
    const text = String(tail.textContent || '').replace(/\s+/g, ' ').trim()
    return text.length > 48 ? '' : text
  }

  /* 「跟随」开关：状态记进 localStorage；点谁固定谁是默认行为。 */
  function readFollowState() {
    try {
      if (typeof localStorage === 'undefined') return false
      return localStorage.getItem(PROC_FOLLOW_KEY) === '1'
    } catch (error) {
      return false
    }
  }

  function writeFollowState(on) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(PROC_FOLLOW_KEY, on ? '1' : '0')
    } catch (error) {
      /* 存不下就只在本页生效 */
    }
  }

  function isRunningStep(row) {
    if (!row) return false
    return row.getAttribute('data-state') === 'running' || row.hasAttribute('data-streaming') && row.getAttribute('data-streaming') !== 'false'
      || !!(row.querySelector('[data-state="running"]') || row.querySelector('[data-streaming]:not([data-streaming="false"])'))
  }

  /* 有正在跑的步骤就跟它；都跑完了就停在最后一步。 */
  function pickFollowIndex(roles, running) {
    let last = -1
    let runningIndex = -1
    for (let index = 0; index < roles.length; index += 1) {
      if (roles[index] !== 'process') continue
      last = index
      if (running[index]) runningIndex = index
    }
    return runningIndex >= 0 ? runningIndex : last
  }

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value
  }

  const flowKey = row => row.getAttribute('data-chat-flow-key')
  const turnOf = row => row.getAttribute('data-chat-turn')
  const kindOf = row => row.getAttribute('data-chat-flow-kind')

  function createControls(state, doc) {
    const bar = doc.createElement('div')
    bar.className = 'hm-proc-toolbar'
    bar.setAttribute('role', 'group')
    bar.setAttribute('aria-label', '过程详情')
    const add = (name, label, action) => {
      const node = doc.createElement(action ? 'button' : 'span')
      node.className = 'hm-proc-' + name
      if (action) {
        node.type = 'button'
        node.setAttribute('aria-label', label)
        node.title = label
        node.addEventListener('click', action)
      }
      bar.appendChild(node)
      return node
    }
    state.bar = bar
    state.prev = add('prev', '上一步', () => navigate(state, -1))
    state.next = add('next', '下一步', () => navigate(state, 1))
    for (const button of [state.prev, state.next]) button.classList.add('hm-proc-nav')
    state.prev.textContent = '‹'
    state.next.textContent = '›'
    state.title = add('title')
    state.meta = add('meta')
    state.follow = add('follow', '跟随当前模型步', () => setFollow(state, !follow))
    appendButtonIcon(state.follow, doc, FOLLOW_ICON)
    add('close', '收起', () => selectRow(state, null)).textContent = '×'
  }

  function setFollow(state, on) {
    follow = !!on
    writeFollowState(follow)
    if (state && state.row) selectRow(state, follow && state.turn && state.latest || state.row)
    return follow
  }

  function navigate(state, delta) {
    const row = state.steps[state.steps.indexOf(state.row) + delta]
    if (!row) return
    selectRow(state, row, true)
    state.bar.scrollIntoView?.({ block: 'nearest' })
  }

  function updateControls(state, row) {
    const at = state.steps.indexOf(row)
    state.prev.disabled = at <= 0
    state.next.disabled = at >= state.steps.length - 1
    state.follow.setAttribute('aria-pressed', String(follow))
    state.follow.setAttribute('data-tracking', String(follow && !!state.turn))
    text(state.follow.querySelector('.hm-proc-label'), follow && state.turn ? '跟随中' : '跟随')
    text(state.title, rowSummary(row) || '过程')
    state.title.title = state.heading?.textContent?.trim() || state.title.textContent
    const parts = []
    const tool = row.querySelector('[data-tool]')
    if (tool) parts.push(tool.getAttribute('data-tool'))
    const timing = stepTiming(row.getAttribute('data-chat-flow-key'))
    if (timing && timing.end) parts.push('耗时 ' + formatStepTime(timing.end - timing.start))
    else if (timing) parts.push('进行中')
    const usage = turnUsageText(row)
    if (usage) parts.push(usage)
    text(state.meta, parts.join(' · '))
  }

  function stopSlide(state) {
    if (!state.slide) return
    for (const effect of state.slide.effects) effect.cancel()
    state.bar.removeAttribute('data-sliding')
    state.slide = null
  }

  function slidePanel(state, closing) {
    const nodes = [state.bar, state.row]
    if (!state.row.isConnected || !state.row.animate || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
    if (state.slide?.closing === closing) return true
    // 反向时镜像时间轴，避免对已缓动的进度再缓动一次。
    const previous = state.slide
    const start = previous ? 1 - Math.min(1, previous.effects[1].currentTime / previous.duration) : 0
    stopSlide(state)
    const heights = nodes.map(node => node.getBoundingClientRect().height)
    state.bar.setAttribute('data-sliding', '')
    const duration = closing ? 200 : 250
    const effects = nodes.map((node, i) => node.animate([
      { maxHeight: '0px', paddingBlock: '0px', borderBlockWidth: '0px' },
      { maxHeight: heights[i] + 'px' },
    ], { duration, direction: closing ? 'reverse' : 'normal', fill: 'both', easing: 'ease-in-out' }))
    const slide = state.slide = { effects, closing, duration }
    for (const effect of effects) effect.currentTime = duration * start
    effects[1].onfinish = () => {
      if (state.slide !== slide) return
      stopSlide(state)
      if (closing) selectRow(state, null, false, true)
    }
    return true
  }

  function selectRow(state, row, manual = false, instant = false) {
    const old = state.row
    if (old && !row && !instant && slidePanel(state, true)) return
    const reopening = state.slide?.closing && row
    if (instant || !row) stopSlide(state)
    else if (state.slide && !reopening && old !== row) {
      // 切步只换动画目标，不改变正在展开的时间轴。
      state.slide.effects[1].effect.target = row
    }
    const focused = old?.ownerDocument.activeElement
    const control = focused && state.bar.contains(focused)
    if (manual && state.turn && follow && row && !(row === state.latest && isRunningStep(row))) {
      follow = false
      writeFollowState(false)
    }
    if (old && old !== row) {
      old.classList.remove(ACTIVE_CLASS)
      if (state.steps.includes(old)) old.classList.add(PROC_ROW_CLASS)
      if (state.button) state.button.setAttribute('aria-expanded', 'false')
    }
    state.row = row
    if (!row) {
      syncHeading(state, null)
      state.bar?.remove()
      if (control) state.button?.focus?.({ preventScroll: true })
      state.button = null
      return
    }
    if (!state.bar) createControls(state, row.ownerDocument)
    state.button = state.buttons.get(flowKey(row))
    if (state.button) state.button.setAttribute('aria-expanded', 'true')
    if (row.classList.contains(PROC_ROW_CLASS)) row.classList.remove(PROC_ROW_CLASS)
    if (!row.classList.contains(ACTIVE_CLASS)) row.classList.add(ACTIVE_CLASS)
    const parent = row.parentNode
    if (row.previousElementSibling !== state.bar) parent.insertBefore(state.bar, row)
    syncHeading(state, row)
    updateControls(state, row)
    if (!old || reopening) slidePanel(state, false)
    if (control && (focused.disabled || focused !== row.ownerDocument.activeElement)) {
      const target = focused.disabled ? state.button : focused
      target?.focus?.({ preventScroll: true })
    }
  }

  function toggleProcessDetail(state, button) {
    const key = button.getAttribute('data-hm-proc-id')
    const row = state.steps.find(item => flowKey(item) === key)
    if (row) selectRow(state, state.row === row && !state.slide?.closing ? null : row, true)
  }

  /* 运行中的一步：图标换成旋转圈；跑完换回原图标。 */
  function stepSpinner(doc) {
    const spin = doc.createElement('span')
    spin.className = PROC_SPIN_CLASS
    spin.setAttribute('aria-hidden', 'true')
    return spin
  }

  function syncStepRunning(button, running, doc) {
    const next = running ? 'true' : 'false'
    if (button.getAttribute('data-hm-proc-running') === next) return
    button.setAttribute('data-hm-proc-running', next)
    const old = button.querySelector('.' + PROC_SPIN_CLASS)
    if (old) old.remove()
    if (running) button.appendChild(stepSpinner(doc))
  }

  /* 行内一变 cache 就失效：标题、×N 和宿主图标谁变了换谁。 */
  function syncStepDetails(button, entry, doc) {
    if (button.title !== entry.title) {
      button.title = entry.title
      button.setAttribute('aria-label', entry.title)
    }
    const count = entry.count > 1 ? '×' + entry.count : ''
    if (count) {
      if (button.getAttribute('data-hm-proc-count') !== count) button.setAttribute('data-hm-proc-count', count)
    } else if (button.hasAttribute('data-hm-proc-count')) button.removeAttribute('data-hm-proc-count')
    if (!entry.icon || button._hmProcIcon === entry.icon) return
    const old = button.querySelector('svg')
    const next = entry.icon.cloneNode(true)
    if (old) {
      button.insertBefore(next, old)
      old.remove()
    } else button.insertBefore(next, button.children[0] ?? null)
    button._hmProcIcon = entry.icon
  }

  function shelfButton(row, doc, state) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = PROC_STEP_CLASS
    button.setAttribute(PROC_STEP_ATTR, '')
    button.setAttribute('data-hm-proc-id', String(row.getAttribute('data-chat-flow-key') || ''))
    button.setAttribute('aria-expanded', 'false')
    const summary = rowSummary(row)
    button.title = summary || '过程'
    button.setAttribute('aria-label', button.title)
    button.appendChild(rowIcon(row, doc))
    syncStepRunning(button, isRunningStep(row), doc)
    button.addEventListener('click', event => {
      if (event) {
        if (typeof event.preventDefault === 'function') event.preventDefault()
        if (typeof event.stopPropagation === 'function') event.stopPropagation()
      }
      toggleProcessDetail(state, button)
    })
    return button
  }

  /* 步骤从「运行中」变成「结束」时记下耗时；挂载时就已结束的历史步骤不编数据。 */
  function trackStepTiming(row, running) {
    if (!PROC_STEP_TIMES) return
    const key = row.getAttribute('data-chat-flow-key')
    if (key === null || key === undefined) return
    const now = Date.now()
    const entry = PROC_STEP_TIMES.get(key)
    if (!entry) {
      if (running) PROC_STEP_TIMES.set(key, { start: now, end: 0 })
      return
    }
    if (running) {
      if (entry.end) {
        entry.start = now
        entry.end = 0
      }
      return
    }
    if (!entry.end) entry.end = now
  }

  function decorateProcessShelf(first, members, doc, state) {
    const parent = first.parentNode
    let shelf = first.previousElementSibling
    if (shelf && shelf === state.bar) shelf = shelf.previousElementSibling
    if (!shelf || !shelf.hasAttribute(PROC_SHELF_ATTR)) {
      shelf = doc.createElement('div')
      shelf.className = PROC_SHELF_CLASS
      shelf.setAttribute(PROC_SHELF_ATTR, '')
      parent.insertBefore(shelf, first.previousElementSibling === state.bar ? state.bar : first)
    }
    const keys = JSON.stringify(members.map(flowKey))
    if (shelf.getAttribute('data-hm-proc-keys') !== keys) {
      shelf.setAttribute('data-hm-proc-keys', keys)
      shelf.textContent = ''
      for (const row of members) shelf.appendChild(shelfButton(row, doc, state))
    }
    return shelf
  }

  function topFlowRows(container) {
    const rows = []
    for (const row of container.querySelectorAll(HOST_CONTRACT.flowRow)) {
      const parent = row.parentElement
      /* 只跳过「行里的行」；官方分组体 [data-step-process-content] 里的行正是过程行，必须处理。 */
      if (parent && parent.closest('[data-chat-flow-kind]')) continue
      rows.push(row)
    }
    return rows
  }

  function flowContainers(root) {
    const found = []
    if (!root || typeof root.querySelectorAll !== 'function') return found
    if (root.getAttribute && root.getAttribute('data-slot') === 'conversation.chat.flow') found.push(root)
    for (const node of root.querySelectorAll(HOST_CONTRACT.chatFlow)) {
      if (found.indexOf(node) < 0) found.push(node)
    }
    /* 兜底：槽位属性哪天不在了，退回认最外层的 [data-chat-flow] 列。 */
    if (!found.length) {
      for (const node of root.querySelectorAll('[data-chat-flow]')) {
        const parent = node.parentElement
        if (parent && parent.closest('[data-chat-flow]')) continue
        found.push(node)
      }
    }
    return found
  }

  /* 记住整轮，而不是把单个工具 running 消失当作结束。 */
  function syncTurn(state, rows, roles, running) {
    const latest = pickFollowIndex(roles, running)
    state.latest = rows[latest] || null
    let selected = state.row && state.steps.find(row => flowKey(row) === flowKey(state.row))
    const boundary = rows.findLastIndex(row => kindOf(row) === 'turn-tail' || kindOf(row) === 'user')
    const lastRunning = running.lastIndexOf(true)
    const ended = state.turn && rows.some((row, at) => {
      if (kindOf(row) !== 'turn-tail') return false
      if (state.turn.id != null && turnOf(row) != null) return turnOf(row) === state.turn.id
      const start = rows.findIndex(item => flowKey(item) === state.turn.key)
      return start >= 0 && at > start
    })
    if (ended) {
      selected = null
      state.turn = null
    }
    if (lastRunning > boundary && latest > boundary) {
      const id = turnOf(rows[lastRunning])
      if (!state.turn || state.turn.id !== id) {
        state.turn = { id, key: flowKey(rows[lastRunning]) }
        selected = state.latest
      }
    }
    if (state.slide?.closing && !ended && selected && flowKey(selected) === flowKey(state.row)) {
      if (selected !== state.row) selectRow(state, null, false, true)
      return
    }
    if (selected && follow && state.turn && state.latest) selected = state.latest
    if (state.row || selected) selectRow(state, selected || null)
  }

  function decorateFlowContainer(container, state, cache) {
    const doc = container.ownerDocument
    const rows = topFlowRows(container)
    /* 长会话不重复遍历历史正文；宿主更新单行时只失效该行。 */
    const info = rows.map(row => {
      if (!cache.has(row)) {
        const role = classifyFlowRow(describeFlowRow(row))
        const process = role === 'process'
        cache.set(row, {
          role, running: isRunningStep(row), title: process ? rowSummary(row) || '过程' : '',
          icon: process ? rowIcon(row, doc) : null, count: process ? rowBatchCount(row) : 0,
        })
      }
      return cache.get(row)
    })
    const roles = info.map(item => item.role)
    const running = info.map(item => item.running)
    state.steps = rows.filter((row, index) => roles[index] === 'process')
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index]
      if (roles[index] === 'process') trackStepTiming(row, running[index])
      const hidden = roles[index] !== 'prose' && row !== state.row
      if (hidden !== row.classList.contains(PROC_ROW_CLASS)) row.classList.toggle(PROC_ROW_CLASS, hidden)
    }
    const keep = new Set()
    for (const group of planProcessGroups(roles)) {
      const members = group.map(index => rows[index])
      keep.add(decorateProcessShelf(members[0], members, doc, state))
    }
    for (const shelf of container.querySelectorAll('[' + PROC_SHELF_ATTR + ']')) {
      if (!keep.has(shelf)) shelf.remove()
    }
    state.buttons = new Map()
    for (const button of container.querySelectorAll('.' + PROC_STEP_CLASS)) {
      state.buttons.set(button.getAttribute('data-hm-proc-id'), button)
    }
    for (const row of state.steps) {
      const button = state.buttons.get(flowKey(row))
      if (!button) continue
      const entry = cache.get(row)
      syncStepRunning(button, entry.running, doc)
      syncStepDetails(button, entry, doc)
    }
    syncTurn(state, rows, roles, running)
  }

  function installProcessShelfStyles(doc) {
    let tag = doc.querySelector('style[data-plugin-css="heipm:process-shelf"]')
    if (!tag) {
      tag = doc.createElement('style')
      tag.setAttribute('data-plugin-css', 'heipm:process-shelf')
      tag.setAttribute('data-dsh-heipm-process-shelf', '')
      doc.head.appendChild(tag)
    }
    tag.textContent = PROCESS_SHELF_CSS
    return () => {
      if (tag && typeof tag.remove === 'function') tag.remove()
    }
  }

  function createProcessShelf() {
    if (typeof document === 'undefined' || !document.body) return () => {}
    if (typeof document.querySelector !== 'function' || typeof document.querySelectorAll !== 'function') return () => {}
    if (typeof document.createElement !== 'function' || typeof document.addEventListener !== 'function') return () => {}
    if (typeof MutationObserver !== 'function') return () => {}
    if (uiFeatureDisabled('process-shelf')) return () => {}
    const doc = document
    const dropStyles = installProcessShelfStyles(doc)
    let scheduled = false
    let stopped = false
    const flows = new Map()
    let cache = new WeakMap()
    const run = () => {
      scheduled = false
      if (stopped) return
      const containers = flowContainers(doc)
      for (const [container, state] of flows) {
        if (containers.includes(container)) continue
        selectRow(state, null, false, true)
        flows.delete(container)
      }
      for (const container of containers) {
        if (!flows.has(container)) flows.set(container, { visited: new WeakSet() })
        decorateFlowContainer(container, flows.get(container), cache)
      }
    }
    const schedule = () => {
      if (scheduled || stopped) return
      scheduled = true
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
      else setTimeout(run, 30)
    }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement
        if (record.attributeName === 'class' && !target?.matches(HOST_CONTRACT.flowRow)) continue
        const row = target?.closest(HOST_CONTRACT.flowRow)
        if (row) {
          cache.delete(row)
          schedule()
          continue
        }
        if (record.removedNodes.length) schedule()
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && (node.matches(HOST_CONTRACT.flowRow) || node.querySelector(HOST_CONTRACT.flowRow))) schedule()
        }
      }
    })
    observer.observe(doc.body, {
      childList: true, subtree: true, attributes: true, characterData: true,
      attributeFilter: ['class', 'data-state', 'data-streaming', 'data-expanded', 'data-expandable', 'data-chat-flow-key', 'data-chat-flow-kind', 'data-chat-group-part', 'data-chat-turn'],
    })
    const onKeyDown = event => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      for (const [container, state] of flows) {
        if (!state.row || !container.contains(event.target)) continue
        if (!event.target.closest('.hm-proc-shelf, .hm-proc-toolbar')) continue
        if (event.key === 'Escape') selectRow(state, null)
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') navigate(state, event.key === 'ArrowLeft' ? -1 : 1)
        else return
        event.preventDefault()
        return
      }
    }
    doc.addEventListener('keydown', onKeyDown)
    const current = () => Array.from(flows.values()).find(state => state.row)
    if (typeof window !== 'undefined') {
      window.__heipmProc = {
        report: () => ({
          build: 'inline',
          flows: doc.querySelectorAll(HOST_CONTRACT.chatFlow).length,
          rows: doc.querySelectorAll(HOST_CONTRACT.flowRow).length,
          shelves: doc.querySelectorAll('[' + PROC_SHELF_ATTR + ']').length,
          steps: doc.querySelectorAll('.' + PROC_STEP_CLASS).length,
          hidden: doc.querySelectorAll('.' + PROC_ROW_CLASS).length,
          timed: PROC_STEP_TIMES ? PROC_STEP_TIMES.size : 0,
          active: current() ? flowKey(current().row) : null,
          follow,
        }),
        rescan: () => { cache = new WeakMap(); run() },
        setFollow: on => setFollow(current(), on),
      }
    }
    run()
    return () => {
      stopped = true
      observer.disconnect()
      doc.removeEventListener('keydown', onKeyDown)
      if (typeof window !== 'undefined' && window.__heipmProc) delete window.__heipmProc
      for (const state of flows.values()) selectRow(state, null, false, true)
      flows.clear()
      for (const shelf of doc.querySelectorAll('[' + PROC_SHELF_ATTR + ']')) shelf.remove()
      for (const row of doc.querySelectorAll('.' + PROC_ROW_CLASS)) row.classList.remove(PROC_ROW_CLASS)
      dropStyles()
    }
  }

      return { createProcessShelf, classifyFlowRow, describeFlowRow, planProcessGroups, pickFollowIndex, PROCESS_SHELF_CSS }
    }

    return { createProcessShelfModule }
  },
})
