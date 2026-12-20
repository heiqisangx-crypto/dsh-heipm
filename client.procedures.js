window.__ModuleLoader__.load({
  id: 'dsh-heipm',
  chunk: 'client.procedures.js',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React
    let reactCreatePortal = null
    try {
      const reactDom = require('react-dom')
      reactCreatePortal = reactDom && (reactDom.createPortal || (reactDom.default && reactDom.default.createPortal)) || null
    } catch {}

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
        box-sizing: border-box;
        padding: 4px 10px 4px 26px; border: 0; border-top: 1px solid var(--dsw-alias-border-l1);
        background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
      }
      .pm-proc-row:hover { background: var(--pm-accent-soft); }
      .pm-proc-row:active { background: var(--pm-accent); }
      .pm-proc-row:active .pm-proc-row-title,
      .pm-proc-row:active .pm-proc-tag,
      .pm-proc-row:active .pm-proc-row-size { color: var(--pm-accent-ink); }
      .pm-proc-row:focus-visible { outline: 2px solid var(--pm-accent-ring); outline-offset: -2px; }
      .pm-proc-row.active { background: var(--pm-accent-soft); box-shadow: inset 2px 0 0 var(--pm-accent); }
      .pm-proc-row.active .pm-proc-row-title { color: var(--pm-accent-strong); }
      .pm-proc-row-title {
        flex: 1 1 auto; min-width: 0; font-size: 12.5px; line-height: 1.4;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .pm-proc-row-size { flex: 0 0 auto; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .pm-proc-tag { max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        padding: 1px 5px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 5px; font-size: 11px; }
      .pm-proc-conditions { font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }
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
        .pm-proc-list-wrap { flex: 0 1 auto; min-height: 96px; max-height: 34vh; overflow: auto; padding: 8px; }
        .pm-proc-preview {
          flex: 1 1 auto; width: auto; min-width: 0; max-height: 46vh;
          border-left: 0; border-top: 1px solid var(--dsw-alias-border-l1);
        }
        .pm-proc-split > .pm-resizer { display: none; }
      }

      /* ----- card detail dialog ----- */
      .pm-card-overlay,
      .pm-card-confirm {
        --pm-accent: var(--hm-accent, #d9730d);
        --pm-accent-strong: color-mix(in srgb, var(--hm-accent, #d9730d) 78%, #000);
        --pm-accent-soft: color-mix(in srgb, var(--hm-accent, #d9730d) 12%, transparent);
        --pm-accent-ring: color-mix(in srgb, var(--hm-accent, #d9730d) 45%, transparent);
        --pm-accent-ink: #ffffff;
        color: var(--dsw-alias-label-primary, #1b1b1c);
        font-family: inherit;
      }
      body[data-ds-dark-theme] .pm-card-overlay,
      body[data-ds-dark-theme] .pm-card-confirm {
        --pm-accent: var(--hm-accent, #ff9f43);
        --pm-accent-strong: color-mix(in srgb, var(--hm-accent, #ff9f43) 78%, #fff);
        --pm-accent-soft: color-mix(in srgb, var(--hm-accent, #ff9f43) 18%, transparent);
        --pm-accent-ring: color-mix(in srgb, var(--hm-accent, #ff9f43) 50%, transparent);
        --pm-accent-ink: #241503;
        color: var(--dsw-alias-label-primary, #eceef2);
      }
      .pm-card-overlay,
      .pm-card-overlay * { box-sizing: border-box; }
      .pm-card-overlay {
        position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center;
        padding: 24px; background: rgba(0, 0, 0, .48); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px);
      }
      .pm-card-dialog {
        width: min(1080px, 100%); height: min(860px, 88vh); max-height: 100%; min-height: 0;
        display: flex; flex-direction: column; overflow: hidden; outline: none;
        border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .1)); border-radius: 16px;
        background: var(--dsw-alias-bg-base, #ffffff); color: var(--dsw-alias-label-primary, #1b1b1c);
        box-shadow: 0 28px 90px rgba(0, 0, 0, .48), 0 4px 14px rgba(0, 0, 0, .16);
      }
      .pm-card-head {
        flex: 0 0 auto; display: flex; align-items: center; gap: 16px; min-height: 64px;
        padding: 12px 20px; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .1));
        background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, #ffffff));
      }
      .pm-card-heading { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
      .pm-card-title-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .pm-card-title {
        min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        font-size: 15px; font-weight: 650; line-height: 1.35; color: var(--dsw-alias-label-primary, #1b1b1c);
      }
      .pm-card-meta {
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        font-size: 11.5px; line-height: 1.4; color: var(--dsw-alias-label-secondary, #61666b);
      }
      .pm-card-dirty {
        flex: 0 0 auto; padding: 1px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 600;
        color: var(--pm-accent-strong); background: var(--pm-accent-soft);
      }
      .pm-card-actions { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
      .pm-card-error {
        flex: 0 0 auto; padding: 8px 20px; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .1));
        color: var(--dsw-alias-state-error-primary, #c62828); background: rgba(236, 19, 19, .08);
        font-size: 12px; line-height: 1.55; overflow-wrap: anywhere;
      }
      .pm-card-scroll {
        flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable;
        padding: 28px clamp(20px, 4vw, 44px) 40px;
      }
      .pm-card-reader { max-width: 860px; margin: 0 auto; }
      .pm-card-reader .pm-md { font-size: 13.5px; line-height: 1.8; }
      .pm-card-scope { margin-bottom: 16px; }
      .pm-card-scroll > .pm-proc-editor { max-width: 900px; margin: 0 auto; }
      .pm-card-scroll > .pm-proc-editor textarea { min-height: 46vh; }
      .pm-card-confirm {
        position: fixed; inset: 0; z-index: 10002; display: flex; align-items: center; justify-content: center;
        padding: 24px; background: rgba(0, 0, 0, .52);
      }
      .pm-card-confirm-box {
        width: min(440px, 100%); padding: 22px 22px 18px; outline: none;
        border: 1px solid var(--dsw-alias-border-l1, rgba(0, 0, 0, .1)); border-radius: 14px;
        background: var(--dsw-alias-bg-layer-1, #ffffff); color: var(--dsw-alias-label-primary, #1b1b1c);
        box-shadow: 0 24px 70px rgba(0, 0, 0, .5);
      }
      .pm-card-confirm-box h3 { margin: 0 0 8px; font-size: 15px; font-weight: 650; }
      .pm-card-confirm-box p { margin: 0 0 18px; font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary, #61666b); }
      .pm-card-confirm-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
      .pm-proc-row { cursor: default; padding-top: 6px; padding-bottom: 6px; }
      .pm-proc-row:hover { background: var(--pm-accent-softer); }
      .pm-proc-row:active { background: var(--pm-accent-softer); }
      .pm-proc-row:active .pm-proc-row-title { color: inherit; }
      .pm-proc-row:active .pm-proc-tag { color: inherit; }
      .pm-proc-row:active .pm-proc-row-size { color: var(--dsw-alias-label-secondary); }
      .pm-proc-row-open { flex: 0 0 auto; white-space: nowrap; }
      @media (max-width: 640px) {
        .pm-card-overlay { padding: 0; }
        .pm-card-dialog { width: 100%; height: 100%; max-height: none; border-radius: 0; border: 0; }
        .pm-card-head { flex-wrap: wrap; gap: 10px; padding: 12px 14px; }
        .pm-card-heading { flex-basis: 100%; }
        .pm-card-actions { width: 100%; }
        .pm-card-scroll { padding: 20px 16px 32px; }
        .pm-card-error { padding: 8px 14px; }
      }
      /* ----- feedback center ----- */
      .pm-proc-views {
        flex: 0 0 auto; display: flex; align-items: center; gap: 4px; padding: 10px 24px 0;
        border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1);
      }
      .pm-proc-view-tab {
        appearance: none; margin-bottom: -1px; padding: 8px 12px 10px; border: 0;
        border-bottom: 2px solid transparent; border-radius: 8px 8px 0 0; background: transparent;
        color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; font-weight: 600;
        display: inline-flex; align-items: center; gap: 7px; cursor: pointer;
      }
      .pm-proc-view-tab:hover { color: var(--pm-accent-strong); background: var(--pm-accent-softer); }
      .pm-proc-view-tab[aria-selected='true'] { color: var(--pm-accent-strong); border-bottom-color: var(--pm-accent); }
      .pm-proc-view-badge {
        min-width: 18px; padding: 1px 6px; border-radius: 999px; text-align: center;
        font-size: 10.5px; font-weight: 700; line-height: 1.5; font-variant-numeric: tabular-nums;
        background: var(--pm-accent-soft); color: var(--pm-accent-strong);
      }
      .pm-proc-card-view, .pm-fb-host { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
      .pm-proc-card-view[hidden], .pm-fb-host[hidden] { display: none !important; }
      .pm-proc-feedback {
        --pm-fb-line: var(--dsw-alias-border-l1, rgba(0, 0, 0, .1));
        --pm-fb-surface: var(--dsw-alias-bg-base, #ffffff);
        --pm-fb-panel: var(--dsw-alias-bg-layer-1, #ffffff);
        --pm-fb-soft: var(--dsw-alias-bg-layer-2, #f6f7f8);
        flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column;
        background: var(--pm-fb-surface); color: var(--dsw-alias-label-primary);
      }
      .pm-fb-queues { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 6px; padding: 14px 24px 0; }
      .pm-fb-queue {
        display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px;
        border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary);
        font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
      }
      .pm-fb-queue:hover { background: var(--pm-accent-softer); color: var(--pm-accent-strong); }
      .pm-fb-queue[aria-selected='true'] {
        background: var(--pm-accent-soft); color: var(--pm-accent-strong);
        border-color: color-mix(in srgb, var(--pm-accent) 35%, transparent);
      }
      .pm-fb-queue-count {
        padding: 1px 6px; border-radius: 999px; font-size: 10.5px; line-height: 1.5; font-variant-numeric: tabular-nums;
        background: color-mix(in srgb, var(--dsw-alias-label-secondary, #666) 13%, transparent);
      }
      .pm-fb-queue[aria-selected='true'] .pm-fb-queue-count { background: color-mix(in srgb, var(--pm-accent) 18%, transparent); }
      .pm-fb-toolbar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 24px 12px; }
      .pm-fb-agent {
        flex: 0 0 auto; display: flex; align-items: flex-start; gap: 12px; flex-wrap: wrap;
        margin: 0 24px 8px; padding: 10px 12px; border: 1px solid var(--pm-fb-line); border-radius: 10px;
        background: var(--pm-accent-softer);
      }
      .pm-fb-agent-copy { flex: 1 1 320px; min-width: 0; }
      .pm-fb-agent-title { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }
      .pm-fb-agent-lead { margin: 3px 0 0; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
      .pm-fb-agent-quote { margin-top: 5px; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
      .pm-fb-agent > .pm-btn { flex: 0 0 auto; align-self: center; }
      .pm-fb-search { flex: 1 1 220px; min-width: 160px; max-width: 360px; }
      .pm-fb-select { width: auto; min-width: 112px; max-width: 190px; }
      .pm-fb-result-count { margin-left: auto; color: var(--dsw-alias-label-secondary); font-size: 11.5px; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .pm-fb-loaderror {
        margin: 0 24px 10px; padding: 9px 12px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #c62828) 28%, transparent);
        border-radius: 10px; background: rgba(236, 19, 19, .08); color: var(--dsw-alias-state-error-primary, #c62828); font-size: 12px;
      }
      .pm-fb-layout { flex: 1 1 auto; min-height: 0; display: flex; position: relative; border-top: 1px solid var(--pm-fb-line); }
      .pm-fb-main { flex: 1 1 auto; min-width: 0; overflow: auto; background: var(--pm-fb-surface); }
      .pm-fb-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12.5px; }
      .pm-fb-table thead th {
        position: sticky; top: 0; z-index: 2; padding: 11px 12px; text-align: left; white-space: nowrap;
        font-size: 10.5px; font-weight: 650; letter-spacing: .035em; text-transform: uppercase;
        color: var(--dsw-alias-label-secondary); background: var(--pm-fb-surface); border-bottom: 1px solid var(--pm-fb-line);
      }
      .pm-fb-table thead th:first-child, .pm-fb-table tbody td:first-child { padding-left: 24px; }
      .pm-fb-table thead th:last-child, .pm-fb-table tbody td:last-child { padding-right: 24px; text-align: right; }
      .pm-fb-table tbody td { padding: 11px 12px; border-bottom: 1px solid var(--pm-fb-line); vertical-align: middle; }
      .pm-fb-table tbody tr { cursor: pointer; transition: background-color .12s ease; outline: none; }
      .pm-fb-table tbody tr:hover { background: var(--pm-accent-softer); }
      .pm-fb-table tbody tr:focus-visible { background: var(--pm-accent-softer); box-shadow: inset 0 0 0 2px var(--pm-accent-ring); }
      .pm-fb-table tbody tr.selected { background: var(--pm-accent-soft); box-shadow: inset 3px 0 0 var(--pm-accent); }
      .pm-fb-table tbody tr:last-child td { border-bottom: 0; }
      .pm-fb-summary { color: var(--dsw-alias-label-primary); font-weight: 550; line-height: 1.5; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .pm-fb-id { margin-top: 3px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; font-variant-numeric: tabular-nums; }
      .pm-fb-related { font-weight: 550; overflow-wrap: anywhere; }
      .pm-fb-project { display: block; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .pm-fb-time { white-space: nowrap; font-variant-numeric: tabular-nums; }
      .pm-fb-age { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; }
      .pm-fb-kind, .pm-fb-status {
        display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; border: 1px solid transparent;
        font-size: 11px; font-weight: 600; line-height: 1.5; white-space: nowrap;
      }
      .pm-fb-kind.pit { color: #a16207; background: rgba(234, 179, 8, .14); }
      .pm-fb-kind.cardfix { color: #1d4ed8; background: rgba(59, 130, 246, .14); }
      .pm-fb-kind.toolbug { color: #be123c; background: rgba(244, 63, 94, .13); }
      .pm-fb-status.open { color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-label-secondary, #666) 12%, transparent); }
      .pm-fb-status.in_progress { color: #0369a1; background: rgba(14, 165, 233, .14); }
      .pm-fb-status.resolved { color: #15803d; background: rgba(34, 197, 94, .15); }
      .pm-fb-status.dismissed { color: var(--dsw-alias-label-secondary); background: transparent; border-color: var(--pm-fb-line); }
      body[data-ds-dark-theme] .pm-fb-kind.pit { color: #fbbf24; }
      body[data-ds-dark-theme] .pm-fb-kind.cardfix { color: #93c5fd; }
      body[data-ds-dark-theme] .pm-fb-kind.toolbug { color: #fda4af; }
      body[data-ds-dark-theme] .pm-fb-status.in_progress { color: #7dd3fc; }
      body[data-ds-dark-theme] .pm-fb-status.resolved { color: #86efac; }
      .pm-fb-empty { max-width: 430px; margin: 56px auto; padding: 28px 24px; text-align: center; color: var(--dsw-alias-label-secondary); }
      .pm-fb-empty strong { display: block; margin-bottom: 6px; color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 650; }
      .pm-fb-empty .pm-spinner { display: inline-block; margin-bottom: 8px; }
      .pm-fb-detail {
        flex: 0 0 380px; width: 380px; max-width: 42%; min-width: 320px; min-height: 0; display: flex; flex-direction: column;
        border-left: 1px solid var(--pm-fb-line); background: var(--pm-fb-panel); box-shadow: -8px 0 24px rgba(0, 0, 0, .05);
      }
      .pm-fb-detail-head { flex: 0 0 auto; display: flex; align-items: flex-start; gap: 10px; padding: 16px 18px 14px; border-bottom: 1px solid var(--pm-fb-line); }
      .pm-fb-detail-heading { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 7px; }
      .pm-fb-detail-kicker { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
      .pm-fb-detail-title { margin: 0; font-size: 14px; line-height: 1.6; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
      .pm-fb-detail-close { flex: 0 0 auto; border: 0; border-radius: 6px; padding: 2px 7px; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 18px; line-height: 1.2; cursor: pointer; }
      .pm-fb-detail-close:hover { background: var(--pm-accent-soft); color: var(--pm-accent-strong); }
      .pm-fb-detail-close:focus-visible { outline: 2px solid var(--pm-accent-ring); outline-offset: 1px; }
      .pm-fb-detail-body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 14px 18px 24px; }
      .pm-fb-meta { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin: 0 0 16px; font-size: 12px; line-height: 1.55; }
      .pm-fb-meta dt { color: var(--dsw-alias-label-secondary); white-space: nowrap; }
      .pm-fb-meta dd { margin: 0; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
      .pm-fb-resolution { margin: 0 0 16px; padding: 10px 12px; border: 1px solid var(--pm-fb-line); border-radius: 10px; background: var(--pm-fb-soft); font-size: 12.5px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
      .pm-fb-section-title { margin: 16px 0 8px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; font-weight: 650; letter-spacing: .035em; text-transform: uppercase; }
      .pm-fb-actions-box { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--pm-fb-line); display: flex; flex-direction: column; gap: 9px; }
      .pm-fb-actions-box textarea { width: 100%; min-height: 76px; resize: vertical; line-height: 1.55; }
      .pm-fb-action-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
      .pm-fb-action-error { color: var(--dsw-alias-state-error-primary, #c62828); font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }
      .pm-fb-hint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.55; }
      .pm-fb-timeline { list-style: none; margin: 0; padding: 0; }
      .pm-fb-timeline li { position: relative; padding: 0 0 14px 18px; font-size: 12px; line-height: 1.5; }
      .pm-fb-timeline li::before { content: ''; position: absolute; left: 2px; top: 5px; width: 7px; height: 7px; border-radius: 50%; background: var(--pm-accent); box-shadow: 0 0 0 2px var(--pm-accent-soft); }
      .pm-fb-timeline li::after { content: ''; position: absolute; left: 5px; top: 15px; bottom: 0; width: 1px; background: var(--pm-fb-line); }
      .pm-fb-timeline li:last-child { padding-bottom: 0; }
      .pm-fb-timeline li:last-child::after { display: none; }
      .pm-fb-event-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
      .pm-fb-event-action { font-weight: 600; color: var(--dsw-alias-label-primary); }
      .pm-fb-event-time { color: var(--dsw-alias-label-secondary); font-size: 10.5px; white-space: nowrap; font-variant-numeric: tabular-nums; }
      .pm-fb-event-actor { margin-top: 1px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
      .pm-fb-event-detail { margin-top: 2px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; white-space: pre-wrap; }
      @media (max-width: 1400px) {
        .pm-fb-detail { position: absolute; top: 0; right: 0; bottom: 0; z-index: 6; width: min(420px, 100%); max-width: 100%; min-width: 0; box-shadow: -16px 0 40px rgba(0, 0, 0, .28); }
      }
      @media (max-width: 900px) {
        .pm-proc-views { padding-left: 14px; }
        .pm-fb-queues { padding: 12px 14px 0; }
        .pm-fb-toolbar { padding: 10px 14px 12px; }
        .pm-fb-result-count { margin-left: 0; }
        .pm-fb-loaderror { margin: 0 14px 10px; }
        .pm-fb-table thead th:first-child, .pm-fb-table tbody td:first-child { padding-left: 14px; }
        .pm-fb-table thead th:last-child, .pm-fb-table tbody td:last-child { padding-right: 14px; }
      }
`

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
      'type.label':'Primary type', 'type.all':'All types', 'type.groups':'All groups', 'type.none':'Unclassified',
      'type.workflow':'Workflow', 'type.operation':'Operation', 'type.trouble':'Troubleshooting', 'type.verify':'Verification', 'type.policy':'Policy', 'type.reference':'Reference',
      'type.execute':'Execution', 'type.ensure':'Assurance', 'type.guide':'Guidance', 'type.preview':'Preview',
      'scope.general':'General', 'scope.project':'Project', 'scope.stack':'Stack', 'scope.tool':'Tool',
      'scope.unknown':'Unconfirmed', 'scope.review':'Review needed', 'scope.declared':'Declared',
      'scope.verdict.applicable':'Applicable', 'scope.verdict.unknown':'Unknown', 'scope.verdict.incompatible':'Incompatible',
      'scope.engines':'Engine', 'scope.platforms':'Platform', 'scope.requiredTools':'Requires', 'scope.excludes':'Excludes',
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
      'global.open':'Open', 'global.close':'Close', 'global.saving':'Saving…', 'global.unsaved':'Unsaved',
      'global.editing':'Editing', 'global.reviewing':'Reviewing imported draft',
      'global.unsavedTitle':'Save changes?', 'global.unsavedBody':'This card has unsaved edits. Save before closing?',
      'global.keepEditing':'Keep editing', 'global.discard':'Discard changes', 'global.saveAndClose':'Save and close',
      'form.title':'Title', 'form.summary':'When it applies', 'form.triggers':'Triggers', 'form.anchors':'Anchors',
      'form.steps':'Steps', 'form.checks':'Checks', 'form.anti':'Dead ends', 'form.notes':'Notes',
      'form.add':'+ Add', 'form.wrong':'Dead end', 'form.why':'Why it fails', 'form.meta':'Extra fields',
      'step.step':'Step', 'step.preferred':'Preferred', 'step.blocked':'Blocked',
      'col.preview': 'Preview',
      'empty.procedures.title': 'No procedures yet',
      'empty.procedures.body': 'Create procedures/ in this project to collect cards. Record one line in procedures/_inbox.md the moment a pitfall costs a retry.',
      'doc.exists': 'present',
      'card.meta': 'Index / support file',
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
      'type.label':'主类型', 'type.all':'全部类型', 'type.groups':'全部分组', 'type.none':'未分类',
      'type.workflow':'流程', 'type.operation':'操作', 'type.trouble':'排障', 'type.verify':'验证', 'type.policy':'约束', 'type.reference':'说明',
      'type.execute':'执行', 'type.ensure':'保障', 'type.guide':'指导', 'type.preview':'预览',
      'scope.general':'通用', 'scope.project':'项目', 'scope.stack':'技术栈', 'scope.tool':'工具',
      'scope.unknown':'未确认', 'scope.review':'待复核', 'scope.declared':'已声明',
      'scope.verdict.applicable':'适用', 'scope.verdict.unknown':'未知', 'scope.verdict.incompatible':'不兼容',
      'scope.engines':'引擎', 'scope.platforms':'平台', 'scope.requiredTools':'依赖', 'scope.excludes':'排除',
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
      'global.open':'打开', 'global.close':'关闭', 'global.saving':'保存中…', 'global.unsaved':'未保存',
      'global.editing':'正在编辑', 'global.reviewing':'审阅导入草稿',
      'global.unsavedTitle':'保存修改？', 'global.unsavedBody':'这张卡片有未保存的修改，关闭前要保存吗？',
      'global.keepEditing':'继续编辑', 'global.discard':'不保存', 'global.saveAndClose':'保存并关闭',
      'form.title':'标题', 'form.summary':'适用范围', 'form.triggers':'触发', 'form.anchors':'锚点',
      'form.steps':'流程步骤', 'form.checks':'验券', 'form.anti':'别再来', 'form.notes':'注意',
      'form.add':'+ 添加', 'form.wrong':'弯路', 'form.why':'为什么不通', 'form.meta':'其他字段',
      'step.step':'步骤', 'step.preferred':'首选', 'step.blocked':'被挡时',
      'col.preview': '预览',
      'empty.procedures.title': '还没有经验流程',
      'empty.procedures.body': '在本项目创建 procedures/ 以收集卡片。每当一次踩坑多花了重试，就立刻在 procedures/_inbox.md 记一行。',
      'doc.exists': '已存在',
      'card.meta': '索引 / 附属文件',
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

    Object.assign(EN, {
      'views.cards':'Cards', 'views.feedback':'Feedback center',
      'feedback.queue.active':'Open', 'feedback.queue.pit':'Triage', 'feedback.queue.cardfix':'Card fixes', 'feedback.queue.toolbugHeipm':'dsh-heipm issues', 'feedback.queue.toolbugOther':'Other plugin issues', 'feedback.queue.archived':'Archived',
      'feedback.search.placeholder':'Search feedback, cards, projects…',
      'feedback.filter.project':'Project', 'feedback.filter.allProjects':'All projects', 'feedback.filter.status':'Status', 'feedback.filter.allStatuses':'All statuses',
      'feedback.filter.time':'Created', 'feedback.filter.anyTime':'Any time', 'feedback.filter.days7':'Last 7 days', 'feedback.filter.days30':'Last 30 days', 'feedback.filter.days90':'Last 90 days',
      'feedback.sort':'Sort', 'feedback.sort.oldest':'Oldest first', 'feedback.sort.newest':'Newest first', 'feedback.sort.updated':'Recently updated',
      'feedback.clear':'Clear filters', 'feedback.refresh':'Refresh', 'feedback.retry':'Retry', 'feedback.loading':'Loading feedback…', 'feedback.loadFailed':'Could not load feedback: ',
      'feedback.empty.title':'No feedback yet', 'feedback.empty.body':'New pitfalls, card fixes and tool issues reported by agents will appear here.',
      'feedback.nomatch.title':'No matching feedback', 'feedback.nomatch.body':'Try another queue or clear some filters.',
      'feedback.col.type':'Type', 'feedback.col.summary':'Summary', 'feedback.col.related':'Related', 'feedback.col.project':'Project', 'feedback.col.status':'Status', 'feedback.col.created':'Created', 'feedback.col.action':'Action', 'feedback.view':'View',
      'feedback.kind.pit':'Triage', 'feedback.kind.cardfix':'Card fix', 'feedback.kind.toolbug':'Tool issue', 'feedback.kind.toolbugHeipm':'dsh-heipm issue', 'feedback.kind.toolbugOther':'Other plugin issue',
      'feedback.status.open':'Open', 'feedback.status.in_progress':'In progress', 'feedback.status.resolved':'Resolved', 'feedback.status.dismissed':'Dismissed',
      'feedback.related.none':'—', 'feedback.related.cardMissing':'Card missing', 'feedback.related.toolGeneric':'Plugin tool',
      'feedback.detail.title':'Feedback details', 'feedback.detail.id':'Feedback', 'feedback.detail.project':'Source project', 'feedback.detail.session':'Session', 'feedback.detail.step':'Session step', 'feedback.detail.notRecorded':'Not recorded', 'feedback.detail.created':'Created', 'feedback.detail.updated':'Updated', 'feedback.detail.resolvedAt':'Closed', 'feedback.detail.card':'Related card', 'feedback.detail.tool':'Related tool', 'feedback.detail.resolution':'Resolution', 'feedback.detail.history':'Activity', 'feedback.detail.note':'Resolution / reason',
      'feedback.detail.placeholder':'Describe the fix, version, or why this is dismissed…', 'feedback.detail.noteHint':'Required when resolving or dismissing.', 'feedback.detail.requiredResolve':'Add a resolution note before marking as resolved.', 'feedback.detail.requiredDismiss':'Add a reason before dismissing.', 'feedback.detail.close':'Close details',
      'feedback.action.start':'Start', 'feedback.action.resolve':'Mark resolved', 'feedback.action.dismiss':'Dismiss', 'feedback.action.reopen':'Reopen', 'feedback.action.fixCard':'Fix card', 'feedback.action.working':'Working…', 'feedback.action.openCardFailed':'Could not open the target card. It may have been deleted.',
      'feedback.history.created':'Feedback recorded', 'feedback.history.start':'Started', 'feedback.history.resolve':'Resolved', 'feedback.history.dismiss':'Dismissed', 'feedback.history.reopen':'Reopened',
      'feedback.actor.agent':'Agent', 'feedback.actor.user':'User', 'feedback.actor.card':'Card save', 'feedback.actor.system':'System', 'feedback.days':'d', 'feedback.fromCardfix':'Resolving card fix', 'feedback.hint.cardfix':'Saving the card will automatically resolve this feedback.',
      'feedback.agent.title':'Let an agent handle it', 'feedback.agent.lead':'Send this in any session:',
      'feedback.agent.chooseLead':'This is the combined open view and does not show a specific task prompt.',
      'feedback.agent.chooseText':'Open a type tab first: Triage, Card fixes, dsh-heipm issues, or Other plugin issues. Each tab has its own prompt and copy button.',
      'feedback.agent.pit':'Please handle the open Triage (pit) feedback in the procedures feedback center. Start with proc_feedback_list({projectPath:"all", kind:"pit"}); use each item\'s sessionId / turn / step to check the original session, and for old items without session fields locate the session by source project and createdAt. Triage each item: if it recurs, cost a lot, or is a reusable correct flow, create or update the formal card with proc_card and archive the feedback with feedbackSeqs in the same save; otherwise keep it open and explain why. Report the result when done.',
      'feedback.agent.cardfix':'Please handle the open Card fixes (cardfix) in the procedures feedback center. Start with proc_feedback_list({projectPath:"all", kind:"cardfix"}); use each item\'s sessionId / turn / step to check the original session, and for old items without session fields locate the session by source project and createdAt. Confirm the card defect, revise the matching card with proc_card, archive the feedback with feedbackSeqs in the same save, and report the result when done.',
      'feedback.agent.toolbugHeipm':'Please handle the open dsh-heipm issues (toolbug) in the procedures feedback center. Start with proc_feedback_list({projectPath:"all", kind:"toolbug", plugin:"dsh-heipm"}); use each item\'s sessionId / turn / step to check the original session, and for old items without session fields locate the session by source project and createdAt. Reproduce the issue, then locate the root cause in the local dsh-heipm plugin source workspace and fix it with regression tests. After confirming the fix, mark those toolbugs resolved in the feedback center with a resolution note (toolbug cannot be archived with feedbackSeqs). If you cannot reproduce or fix one, keep it open and explain why. Report the result when done.',
      'feedback.agent.toolbugOther':'Please handle the open Other plugin issues (toolbug) in the procedures feedback center. Start with proc_feedback_list({projectPath:"all", kind:"toolbug", plugin:"other"}); use each item\'s sessionId / turn / step to check the original session, and for old items without session fields locate the session by source project and createdAt. The recorded tool identifies the failing plugin tool: confirm the plugin from the original error and locate its source or installed files; no dedicated workspace is required. If it can be handled, fix it with regression tests; otherwise report the root cause, suggested fix, and what the user needs to provide. Do not guess or modify unknown code. After confirming a fix, mark the toolbug resolved in the feedback center with a resolution note (toolbug cannot be archived with feedbackSeqs). Report the result when done.',
      'feedback.agent.scopeLead':'Only handle these {count} item(s) matching the current filters.',
      'feedback.agent.scopeFilters':'Filters: {filters}.',
      'feedback.agent.scopeSeqs':'Feedback seqs: {seqs}.',
      'feedback.agent.copy':'Copy message', 'feedback.agent.copied':'Copied',
    })
    Object.assign(ZH, {
      'views.cards':'知识卡', 'views.feedback':'反馈中心',
      'feedback.queue.active':'待处理', 'feedback.queue.pit':'待整理', 'feedback.queue.cardfix':'卡片待修', 'feedback.queue.toolbugHeipm':'dsh-heipm 问题', 'feedback.queue.toolbugOther':'其他插件问题', 'feedback.queue.archived':'已归档',
      'feedback.search.placeholder':'搜索反馈、卡片、项目…',
      'feedback.filter.project':'项目', 'feedback.filter.allProjects':'全部项目', 'feedback.filter.status':'状态', 'feedback.filter.allStatuses':'全部状态',
      'feedback.filter.time':'创建时间', 'feedback.filter.anyTime':'不限时间', 'feedback.filter.days7':'近 7 天', 'feedback.filter.days30':'近 30 天', 'feedback.filter.days90':'近 90 天',
      'feedback.sort':'排序', 'feedback.sort.oldest':'最早优先', 'feedback.sort.newest':'最新优先', 'feedback.sort.updated':'最近更新',
      'feedback.clear':'清除筛选', 'feedback.refresh':'刷新', 'feedback.retry':'重试', 'feedback.loading':'正在加载反馈…', 'feedback.loadFailed':'反馈加载失败：',
      'feedback.empty.title':'还没有反馈', 'feedback.empty.body':'agent 记录的新坑、卡片待修与工具问题会出现在这里。',
      'feedback.nomatch.title':'没有符合条件的反馈', 'feedback.nomatch.body':'换一个队列，或减少一些筛选条件。',
      'feedback.col.type':'类型', 'feedback.col.summary':'摘要', 'feedback.col.related':'关联对象', 'feedback.col.project':'来源项目', 'feedback.col.status':'状态', 'feedback.col.created':'创建时间', 'feedback.col.action':'操作', 'feedback.view':'查看',
      'feedback.kind.pit':'待整理', 'feedback.kind.cardfix':'卡片待修', 'feedback.kind.toolbug':'工具问题', 'feedback.kind.toolbugHeipm':'dsh-heipm 工具问题', 'feedback.kind.toolbugOther':'其他插件问题',
      'feedback.status.open':'待处理', 'feedback.status.in_progress':'处理中', 'feedback.status.resolved':'已解决', 'feedback.status.dismissed':'已忽略',
      'feedback.related.none':'—', 'feedback.related.cardMissing':'卡片已删除', 'feedback.related.toolGeneric':'插件工具',
      'feedback.detail.title':'反馈详情', 'feedback.detail.id':'反馈', 'feedback.detail.project':'来源项目', 'feedback.detail.session':'会话 session_id', 'feedback.detail.step':'会话步骤', 'feedback.detail.notRecorded':'未记录', 'feedback.detail.created':'创建时间', 'feedback.detail.updated':'更新时间', 'feedback.detail.resolvedAt':'关闭时间', 'feedback.detail.card':'关联卡片', 'feedback.detail.tool':'关联工具', 'feedback.detail.resolution':'处理结果', 'feedback.detail.history':'处理记录', 'feedback.detail.note':'处理结果 / 忽略原因',
      'feedback.detail.placeholder':'填写修复说明、版本，或忽略原因…', 'feedback.detail.noteHint':'标记已解决或忽略时必填。', 'feedback.detail.requiredResolve':'请先填写处理说明，再标记已解决。', 'feedback.detail.requiredDismiss':'请先填写忽略原因。', 'feedback.detail.close':'关闭详情',
      'feedback.action.start':'开始处理', 'feedback.action.resolve':'标记已解决', 'feedback.action.dismiss':'忽略', 'feedback.action.reopen':'重新打开', 'feedback.action.fixCard':'去修卡', 'feedback.action.working':'处理中…', 'feedback.action.openCardFailed':'无法打开目标卡片，它可能已被删除。',
      'feedback.history.created':'反馈已记录', 'feedback.history.start':'开始处理', 'feedback.history.resolve':'已解决', 'feedback.history.dismiss':'已忽略', 'feedback.history.reopen':'重新打开',
      'feedback.actor.agent':'agent', 'feedback.actor.user':'用户', 'feedback.actor.card':'保存卡片', 'feedback.actor.system':'系统', 'feedback.days':'天', 'feedback.fromCardfix':'来自待修反馈', 'feedback.hint.cardfix':'保存这张卡片后，这条待修反馈会自动归档。',
      'feedback.agent.title':'让 agent 自行处理', 'feedback.agent.lead':'在任意会话中对 agent 发送：',
      'feedback.agent.chooseLead':'这里是全部待处理的汇总视图，不显示具体处理提示词。',
      'feedback.agent.chooseText':'请先切换到具体类型子页：待整理、卡片待修、dsh-heipm 问题、其他插件问题。每个类型子页都有各自的提示词和复制按钮。',
      'feedback.agent.pit':'请帮我处理经验流程反馈中心里【待整理（pit）】的未办结反馈。先用 proc_feedback_list({projectPath:"all", kind:"pit"}) 盘点；按每条反馈的 sessionId / turn / step 回到原会话核对，旧反馈缺会话字段时按来源项目 + 创建时间查会话日志。逐条判断是否够格入卡：复发、代价大或可复用流程，用 proc_card 新建或补充正式卡，并在保存时用 feedbackSeqs 归档；不够格的保留并说明原因。处理完汇报结果。',
      'feedback.agent.cardfix':'请帮我处理经验流程反馈中心里【卡片待修（cardfix）】的未办结反馈。先用 proc_feedback_list({projectPath:"all", kind:"cardfix"}) 盘点；按每条反馈的 sessionId / turn / step 回到原会话核对，旧反馈缺会话字段时按来源项目 + 创建时间查会话日志。确认卡片缺陷后修订对应卡片，保存时用 feedbackSeqs 归档；处理完汇报结果。',
      'feedback.agent.toolbugHeipm':'请帮我处理经验流程反馈中心里【工具问题 · dsh-heipm】的未办结反馈。先用 proc_feedback_list({projectPath:"all", kind:"toolbug", plugin:"dsh-heipm"}) 盘点；按每条反馈的 sessionId / turn / step 回到原会话核对并复现，旧反馈缺会话字段时按来源项目 + 创建时间查会话日志。到本地 dsh-heipm 插件工作区定位根因并修复源码，补回归测试并跑通相关测试。确认修复后，在反馈中心把这些 toolbug 标记为已解决并写明修复说明（toolbug 不能通过 feedbackSeqs 归档）。处理完汇报结果；无法复现或不能修复的保留待处理并说明原因。',
      'feedback.agent.toolbugOther':'请帮我处理经验流程反馈中心里【工具问题 · 其他插件】的未办结反馈。先用 proc_feedback_list({projectPath:"all", kind:"toolbug", plugin:"other"}) 盘点；按每条反馈的 sessionId / turn / step 回到原会话核对，旧反馈缺会话字段时按来源项目 + 创建时间查会话日志。记录里的 tool 指出出错插件工具：结合原会话报错确认归属，定位该插件源码或已安装位置，不要求专门的工作区。能处理就修复并补回归测试；不能处理就给出根因、修复建议和需要用户提供的信息，不要凭猜测修改。确认修复后，在反馈中心把这些 toolbug 标记为已解决并写明修复说明（toolbug 不能通过 feedbackSeqs 归档）。处理完汇报结果。',
      'feedback.agent.scopeLead':'本次只处理当前筛选出的 {count} 条反馈。',
      'feedback.agent.scopeFilters':'筛选条件：{filters}。',
      'feedback.agent.scopeSeqs':'对应反馈 seq：{seqs}。',
      'feedback.agent.copy':'复制这段话', 'feedback.agent.copied':'已复制',
    })

    const reasons = {
      '范围冲突':'Conflicting scopes', '尾注待复核':'Check footer', '范围未识别':'Unknown scope',
      '缺少明确范围':'No explicit scope', '缺少技术栈':'Missing stack', '缺少工具':'Missing tool',
      '项目身份未确认':'Project not identified', '旧版条件待核对':'Check legacy conditions',
      '部分条件未展示':'Some conditions omitted', '项目标识过长':'Project ID too long',
      '引擎或版本格式未确认':'Check engine or version', '平台或工具标识未确认':'Check platform or tool',
      '适用条件与排除项冲突':'Conflicting exclusion', '通用声明带有限定条件':'General scope with restrictions',
      '卡头含代码示例，需核对字段来源':'Check fields in header examples',
    }
    for (const [key, label] of Object.entries({引擎:'engine',平台:'platform',工具依赖:'tool',排除项:'exclusion',通用原理:'principle'})) {
      reasons[key+'重复声明'] = `Duplicate ${label}`
      reasons[key+'含空项'] = `Empty ${label}`
    }
    for (const [key, value] of Object.entries(reasons)) {
      EN['reason.'+key] = value
      ZH['reason.'+key] = key
    }

    function createProceduresUi(deps) {
      const { Badge, api, ResizeHandle, formatBytes, loadStoredWidth, saveStoredWidth, previewSpec, locale, registerLocale } = deps
      registerLocale(locale.register(NS, { en: EN, zh: ZH }))
      const t = locale.bind(NS)

      const typeGroups = { 流程:'执行', 操作:'执行', 排障:'保障', 验证:'保障', 约束:'指导', 说明:'指导' }
      const typeLabels = { 流程:'workflow', 操作:'operation', 排障:'trouble', 验证:'verify', 约束:'policy', 说明:'reference', 执行:'execute', 保障:'ensure', 指导:'guide' }
      const types = Object.keys(typeGroups)
      const groupsForTypes = [...new Set(Object.values(typeGroups))]
      const typeName = value => t('type.' + (typeLabels[value] || 'none'))
      const typeOption = value => h('option', { key:value, value }, typeName(value))
      const primary = item => types.includes(item.primaryType) ? item.primaryType : ''
      const groupOf = item => typeGroups[primary(item)] || ''
      const typeCaption = (value, group = typeGroups[value]) => group ? typeName(group) + ' · ' + typeName(value) : t('type.none')
      function typeTag(item) {
        const caption = typeCaption(primary(item), groupOf(item))
        return h('span', {className:'pm-proc-tag pm-proc-type', title:caption}, caption)
      }

      function scopeVerdict(a) {
        return a.verdict || (a.status === 'declared' ? 'applicable' : 'unknown')
      }
      function scopeTag(a) {
        const label = t('scope.verdict.' + scopeVerdict(a))
        const value = a.projectKey || a.engines?.[0] || a.requiredTools?.[0] || a.platforms?.[0]
        return value ? `${label} · ${value}` : label
      }
      function scopeDetails(a) {
        const fields = ['engines','platforms','requiredTools','excludes'].filter(k => a[k]?.length)
        return h('div',{className:'pm-proc-conditions'},
          h('strong',null, t('scope.verdict.' + scopeVerdict(a)), ' · ',
            t('scope.' + a.scope), a.projectKey ? ` · ${a.projectKey}` : ''),
          fields.length ? h('div',null,fields.map(k => `${t('scope.' + k)}: ${a[k].join(', ')}`).join(' · ')) : null,
          a.reasons?.length ? h('div',null,a.reasons.map(r => Object.hasOwn(reasons,r) ? t('reason.'+r) : r).join(' · ')) : null)
      }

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
      const procedures = inventory && inventory.procedures ? inventory.procedures : { items: [] }
      const items = Array.isArray(procedures.items) ? procedures.items : []
      const legacy = Array.isArray(procedures.legacy) ? procedures.legacy : []
      const legacyKeys = new Set(legacy.map(entry => entry.path))
      const extras = items.filter(item => item.role === 'meta' && !legacyKeys.has(item.path))
      const [busy, setBusy] = useState(null)
      const [notice, setNotice] = useState(null)

      useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(null), 3600)
        return () => clearTimeout(timer)
      }, [notice])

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

      return h('div', { className: 'pm-proc-setup' },
        legacy.length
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

    function groupProcedures(items) {
      const groups = new Map([...groupsForTypes, ''].map(group => [group, { group, procedures: [] }]))
      for (const item of items) {
        const group = groupOf(item)
        groups.get(group).procedures.push({ item, label: item.slug || item.name })
      }
      return [...groups.values()].filter(row => row.procedures.length)
    }

    function formatFeedbackTime(value) {
      if (!value) return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value).slice(0, 16)
      const pad = n => String(n).padStart(2, '0')
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
    }

    function formatFeedbackStep(item, t) {
      const parts = []
      if (item.turn != null) parts.push('turn ' + item.turn)
      if (item.step != null) parts.push('step ' + item.step)
      if (item.sessionSeq != null) parts.push('seq ' + item.sessionSeq)
      return parts.length ? parts.join(' / ') : t('feedback.detail.notRecorded')
    }

    function feedbackAgeDays(value) {
      const t = new Date(value).getTime()
      if (!Number.isFinite(t)) return 0
      return Math.max(0, Math.floor((Date.now() - t) / 86400000))
    }

    function feedbackProjectName(value) {
      const parts = String(value || '').split(/[\\/]/).filter(Boolean)
      return parts.length ? parts[parts.length - 1] : String(value || '—')
    }

    function feedbackToolbugPlugin(item) {
      if (!item || item.kind !== 'toolbug') return ''
      if (item.plugin === 'dsh-heipm' || item.plugin === 'other') return item.plugin
      const tool = String(item.tool || '').trim()
      return /^(proc_|quest_)/.test(tool) || tool === 'dsh-heipm' ? 'dsh-heipm' : 'other'
    }

    function feedbackKindLabel(item, t) {
      if (item && item.kind === 'toolbug') return t(feedbackToolbugPlugin(item) === 'dsh-heipm' ? 'feedback.kind.toolbugHeipm' : 'feedback.kind.toolbugOther')
      return t('feedback.kind.' + (item ? item.kind : ''))
    }

    function fillFeedbackTemplate(template, values) {
      const text = String(template || '')
      let filled = false
      const out = text.replace(/\{(\w+)\}/g, (match, key) => {
        if (values[key] == null) return match
        filled = true
        return String(values[key])
      })
      // 缺翻译（只剩 key）时也保留参数，界面和测试都能看出当前筛选范围。
      return filled ? out : text + (Object.keys(values).length ? ' ' + Object.values(values).join(' ') : '')
    }

    function FeedbackCenter({ t, onCounts, onOpenCard, refreshToken }) {
      const [items, setItems] = useState([])
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState('')
      const [reload, setReload] = useState(0)
      const [queue, setQueue] = useState('active')
      const [query, setQuery] = useState('')
      const [project, setProject] = useState('all')
      const [status, setStatus] = useState('all')
      const [range, setRange] = useState('all')
      const [sort, setSort] = useState('oldest')
      const [selectedId, setSelectedId] = useState(null)
      const [note, setNote] = useState('')
      const [busyId, setBusyId] = useState(null)
      const [actionError, setActionError] = useState('')
      const [agentCopied, setAgentCopied] = useState(false)

      const isActive = item => item.status !== 'resolved' && item.status !== 'dismissed'
      const counts = useMemo(() => {
        const active = items.filter(isActive)
        return {
          active: active.length,
          pit: active.filter(item => item.kind === 'pit').length,
          cardfix: active.filter(item => item.kind === 'cardfix').length,
          toolbugHeipm: active.filter(item => item.kind === 'toolbug' && feedbackToolbugPlugin(item) === 'dsh-heipm').length,
          toolbugOther: active.filter(item => item.kind === 'toolbug' && feedbackToolbugPlugin(item) === 'other').length,
          archived: items.filter(item => !isActive(item)).length,
        }
      }, [items])

      const projects = useMemo(() => {
        const map = new Map()
        for (const item of items) if (item.project && !map.has(item.project)) map.set(item.project, feedbackProjectName(item.project))
        return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]))
      }, [items])

      useEffect(() => {
        let alive = true
        setLoading(true)
        setLoadError('')
        api({ action: 'procedure.feedback', op: 'list' }).then(reply => {
          if (!alive) return
          const next = Array.isArray(reply && reply.result && reply.result.items) ? reply.result.items : []
          setItems(next)
          setLoading(false)
        }, error => {
          if (!alive) return
          setLoadError(error && error.message ? error.message : String(error))
          setLoading(false)
        })
        return () => { alive = false }
      }, [refreshToken, reload])

      useEffect(() => {
        if (onCounts) onCounts(items.filter(isActive).length)
      }, [items])

      const statusOptions = queue === 'archived' ? ['resolved', 'dismissed'] : ['open', 'in_progress']
      const filtered = useMemo(() => {
        const term = query.trim().toLowerCase()
        const days = range === '7' ? 7 : range === '30' ? 30 : range === '90' ? 90 : 0
        const now = Date.now()
        const rows = items.filter(item => {
          const active = isActive(item)
          if (queue === 'archived') { if (active) return false }
          else if (!active) return false
          if (queue === 'pit' && item.kind !== 'pit') return false
          if (queue === 'cardfix' && item.kind !== 'cardfix') return false
          if (queue === 'toolbug-heipm' && !(item.kind === 'toolbug' && feedbackToolbugPlugin(item) === 'dsh-heipm')) return false
          if (queue === 'toolbug-other' && !(item.kind === 'toolbug' && feedbackToolbugPlugin(item) === 'other')) return false
          if (status !== 'all' && item.status !== status) return false
          if (project !== 'all' && item.project !== project) return false
          if (days) {
            const created = Date.parse(item.createdAt)
            if (!Number.isFinite(created) || now - created > days * 86400000) return false
          }
          if (term) {
            const haystack = [item.note, item.text, item.cardName, item.tool, item.project, item.sessionId, item.callId, item.turn, item.step, item.sessionSeq, item.resolution, item.kind === 'toolbug' ? feedbackKindLabel(item, t) : '', t('feedback.kind.' + item.kind), t('feedback.status.' + item.status)].join(' ').toLowerCase()
            if (!haystack.includes(term)) return false
          }
          return true
        })
        const stamp = value => { const n = Date.parse(value); return Number.isFinite(n) ? n : 0 }
        if (sort === 'newest') return rows.sort((a, b) => stamp(b.createdAt) - stamp(a.createdAt) || (b.seq || 0) - (a.seq || 0))
        if (sort === 'updated') return rows.sort((a, b) => stamp(b.updatedAt) - stamp(a.updatedAt) || (b.seq || 0) - (a.seq || 0))
        return rows.sort((a, b) => stamp(a.createdAt) - stamp(b.createdAt) || (a.seq == null ? Number.MAX_SAFE_INTEGER : a.seq) - (b.seq == null ? Number.MAX_SAFE_INTEGER : b.seq))
      }, [items, queue, query, project, status, range, sort, t])

      const selected = items.find(item => item.id === selectedId) || null
      const hasFilters = Boolean(query.trim()) || project !== 'all' || status !== 'all' || range !== 'all' || sort !== 'oldest'
      const queueDefs = [
        ['active', 'feedback.queue.active', counts.active],
        ['pit', 'feedback.queue.pit', counts.pit],
        ['cardfix', 'feedback.queue.cardfix', counts.cardfix],
        ['toolbug-heipm', 'feedback.queue.toolbugHeipm', counts.toolbugHeipm],
        ['toolbug-other', 'feedback.queue.toolbugOther', counts.toolbugOther],
        ['archived', 'feedback.queue.archived', counts.archived],
      ]

      const promptKeys = {
        pit: 'feedback.agent.pit',
        cardfix: 'feedback.agent.cardfix',
        'toolbug-heipm': 'feedback.agent.toolbugHeipm',
        'toolbug-other': 'feedback.agent.toolbugOther',
      }
      const agentPrompt = (() => {
        const key = promptKeys[queue]
        if (!key || !filtered.length || !counts.active) return ''
        const filters = []
        if (project !== 'all') filters.push('projectPath=' + JSON.stringify(project))
        if (status !== 'all') filters.push('status=' + status)
        if (range !== 'all') filters.push('createdWithinDays=' + range)
        if (query.trim()) filters.push('search=' + JSON.stringify(query.trim()))
        const seqs = filtered.map(item => item.seq).filter(seq => seq != null).sort((a, b) => a - b).join(', ')
        let scope = fillFeedbackTemplate(t('feedback.agent.scopeLead'), { count: filtered.length })
        if (filters.length) scope += ' ' + fillFeedbackTemplate(t('feedback.agent.scopeFilters'), { filters: filters.join(', ') })
        if (seqs) scope += ' ' + fillFeedbackTemplate(t('feedback.agent.scopeSeqs'), { seqs })
        return t(key) + '\n' + scope
      })()

      useEffect(() => {
        setAgentCopied(false)
      }, [agentPrompt])

      function chooseQueue(next) {
        setQueue(next)
        setStatus('all')
      }

      function chooseFeedback(id) {
        setSelectedId(id)
        setNote('')
        setActionError('')
      }

      async function copyAgentPrompt() {
        const text = agentPrompt
        if (!text) return
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text)
            setAgentCopied(true)
            return
          }
        } catch {}
        try {
          if (typeof document === 'undefined') return
          const area = document.createElement('textarea')
          area.value = text
          area.setAttribute('readonly', '')
          area.style.position = 'fixed'
          area.style.opacity = '0'
          document.body.appendChild(area)
          area.select()
          document.execCommand('copy')
          document.body.removeChild(area)
          setAgentCopied(true)
        } catch {}
      }

      function clearFilters() {
        setQuery('')
        setProject('all')
        setStatus('all')
        setRange('all')
        setSort('oldest')
      }

      async function runAction(verb, detail) {
        if (!selected || selected.seq == null || busyId) return
        if ((verb === 'resolve' || verb === 'dismiss') && !String(detail || '').trim()) {
          setActionError(t(verb === 'resolve' ? 'feedback.detail.requiredResolve' : 'feedback.detail.requiredDismiss'))
          return
        }
        setBusyId(selected.id)
        setActionError('')
        try {
          const reply = await api({ action: 'procedure.feedback', op: 'update', id: selected.seq, verb, detail: String(detail || '') })
          const updated = reply && reply.result
          if (updated && updated.id) setItems(current => current.map(item => item.id === updated.id ? updated : item))
          else setReload(n => n + 1)
          setNote('')
        } catch (error) {
          setActionError(error && error.message ? error.message : String(error))
        } finally {
          setBusyId(null)
        }
      }

      async function fixCard() {
        if (!selected || busyId || !onOpenCard) return
        setBusyId(selected.id)
        setActionError('')
        try {
          const ok = await onOpenCard(selected)
          if (!ok) setActionError(t('feedback.action.openCardFailed'))
        } catch (error) {
          setActionError(error && error.message ? error.message : String(error))
        } finally {
          setBusyId(null)
        }
      }

      const drawer = selected ? (() => {
        const active = isActive(selected)
        const busy = busyId === selected.id || loading
        const needsFix = selected.kind === 'cardfix' && Boolean(selected.cardName)
        const rawHistory = Array.isArray(selected.history) ? selected.history : []
        const timeline = rawHistory.slice()
        if (!timeline.some(event => event.action === 'create')) timeline.unshift({ action: 'create', actor: 'system', createdAt: selected.createdAt, detail: '' })
        const resolutionText = selected.resolution || (selected.resolvedBy === 'card' && selected.linkedRev != null ? t('feedback.actor.card') + ' v' + selected.linkedRev : '')
        const actionLabel = action => ['created', 'start', 'resolve', 'dismiss', 'reopen'].includes(action) ? t('feedback.history.' + action) : action
        const actorLabel = actor => ['agent', 'user', 'card', 'system'].includes(actor) ? t('feedback.actor.' + actor) : (actor || '')
        const relatedLabel = selected.kind === 'cardfix' ? t('feedback.detail.card') : selected.kind === 'toolbug' ? t('feedback.detail.tool') : t('feedback.detail.card')
        const relatedValue = selected.kind === 'cardfix' ? (selected.cardName || t('feedback.related.cardMissing')) : selected.kind === 'toolbug' ? (selected.tool || t('feedback.related.toolGeneric')) : (selected.cardName || t('feedback.related.none'))
        let controls = null
        if (active && selected.seq != null) {
          controls = h('div', { className: 'pm-fb-actions-box' },
            h('div', { className: 'pm-fb-section-title' }, t('feedback.detail.note')),
            h('textarea', { className: 'pm-proc-field', rows: 3, value: note, placeholder: t('feedback.detail.placeholder'), disabled: busy, onChange: e => setNote(e.target.value) }),
            h('p', { className: 'pm-fb-hint' }, t('feedback.detail.noteHint')),
            actionError ? h('div', { className: 'pm-fb-action-error', role: 'alert' }, actionError) : null,
            h('div', { className: 'pm-fb-action-buttons' },
              needsFix ? h('button', { type: 'button', className: 'pm-btn primary', disabled: busy, onClick: fixCard }, busy ? t('feedback.action.working') : t('feedback.action.fixCard')) : null,
              selected.status === 'open' && selected.kind !== 'pit' && !needsFix ? h('button', { type: 'button', className: 'pm-btn', disabled: busy, onClick: () => runAction('start', '') }, t('feedback.action.start')) : null,
              !needsFix ? h('button', { type: 'button', className: 'pm-btn primary', disabled: busy, onClick: () => runAction('resolve', note) }, t('feedback.action.resolve')) : null,
              h('button', { type: 'button', className: 'pm-btn danger', disabled: busy, onClick: () => runAction('dismiss', note) }, t('feedback.action.dismiss'))
            ),
            needsFix ? h('p', { className: 'pm-fb-hint' }, t('feedback.hint.cardfix')) : null
          )
        } else if (!active && selected.seq != null) {
          controls = h('div', { className: 'pm-fb-actions-box' },
            actionError ? h('div', { className: 'pm-fb-action-error', role: 'alert' }, actionError) : null,
            h('div', { className: 'pm-fb-action-buttons' },
              h('button', { type: 'button', className: 'pm-btn primary', disabled: busy, onClick: () => runAction('reopen', '') }, t('feedback.action.reopen'))
            )
          )
        }
        return h('aside', { className: 'pm-fb-detail', 'aria-label': t('feedback.detail.title') },
          h('div', { className: 'pm-fb-detail-head' },
            h('div', { className: 'pm-fb-detail-heading' },
              h('div', { className: 'pm-fb-detail-kicker' },
                h('span', { className: 'pm-fb-kind ' + selected.kind }, feedbackKindLabel(selected, t)),
                h('span', { className: 'pm-fb-status ' + selected.status }, t('feedback.status.' + selected.status)),
                h('span', null, t('feedback.detail.id') + (selected.seq != null ? ' #' + selected.seq : ''))
              ),
              h('h3', { className: 'pm-fb-detail-title' }, selected.note)
            ),
            h('button', { type: 'button', className: 'pm-fb-detail-close', title: t('feedback.detail.close'), 'aria-label': t('feedback.detail.close'), onClick: () => chooseFeedback(null) }, '×')
          ),
          h('div', { className: 'pm-fb-detail-body' },
            h('dl', { className: 'pm-fb-meta' },
              h('dt', null, t('feedback.detail.project')), h('dd', null, selected.project || t('feedback.related.none')),
              h('dt', null, t('feedback.detail.session')), h('dd', null, selected.sessionId || t('feedback.detail.notRecorded')),
              h('dt', null, t('feedback.detail.step')), h('dd', { title: selected.callId || undefined }, formatFeedbackStep(selected, t)),
              h('dt', null, relatedLabel), h('dd', null, relatedValue),
              h('dt', null, t('feedback.detail.created')), h('dd', null, formatFeedbackTime(selected.createdAt)),
              h('dt', null, t('feedback.detail.updated')), h('dd', null, formatFeedbackTime(selected.updatedAt)),
              selected.resolvedAt ? h('dt', null, t('feedback.detail.resolvedAt')) : null,
              selected.resolvedAt ? h('dd', null, formatFeedbackTime(selected.resolvedAt)) : null
            ),
            resolutionText ? h(React.Fragment, null,
              h('div', { className: 'pm-fb-section-title' }, t('feedback.detail.resolution')),
              h('div', { className: 'pm-fb-resolution' }, resolutionText)
            ) : null,
            controls,
            h('div', { className: 'pm-fb-section-title' }, t('feedback.detail.history')),
            h('ol', { className: 'pm-fb-timeline' }, timeline.map((event, index) => h('li', { key: index },
              h('div', { className: 'pm-fb-event-top' },
                h('span', { className: 'pm-fb-event-action' }, actionLabel(event.action)),
                h('span', { className: 'pm-fb-event-time' }, formatFeedbackTime(event.createdAt))
              ),
              h('div', { className: 'pm-fb-event-actor' }, actorLabel(event.actor)),
              event.detail ? h('div', { className: 'pm-fb-event-detail' }, event.detail) : null
            )))
          )
        )
      })() : null

      const agentBox = queue === 'archived' || !counts.active ? null : queue === 'active'
        ? h('div', { className: 'pm-fb-agent', role: 'note' },
          h('div', { className: 'pm-fb-agent-copy' },
            h('div', { className: 'pm-fb-agent-title' }, t('feedback.agent.title')),
            h('p', { className: 'pm-fb-agent-lead' }, t('feedback.agent.chooseLead')),
            h('div', { className: 'pm-fb-agent-quote' }, t('feedback.agent.chooseText'))
          )
        )
        : agentPrompt ? h('div', { className: 'pm-fb-agent', role: 'note' },
          h('div', { className: 'pm-fb-agent-copy' },
            h('div', { className: 'pm-fb-agent-title' }, t('feedback.agent.title')),
            h('p', { className: 'pm-fb-agent-lead' }, t('feedback.agent.lead')),
            h('div', { className: 'pm-fb-agent-quote' }, agentPrompt)
          ),
          h('button', { type: 'button', className: 'pm-btn sm', onClick: copyAgentPrompt }, agentCopied ? t('feedback.agent.copied') : t('feedback.agent.copy'))
        ) : null

      return h('div', { className: 'pm-proc-feedback' },
        h('div', { className: 'pm-fb-queues', role: 'tablist' }, queueDefs.map(([key, label, count]) => h('button', {
          key, type: 'button', role: 'tab', 'aria-selected': queue === key ? 'true' : 'false', className: 'pm-fb-queue', onClick: () => chooseQueue(key),
        }, t(label), h('span', { className: 'pm-fb-queue-count' }, String(count))))),
        agentBox,
        h('div', { className: 'pm-fb-toolbar' },
          h('input', { className: 'pm-proc-field pm-fb-search', type: 'search', 'aria-label': t('feedback.search.placeholder'), placeholder: t('feedback.search.placeholder'), value: query, onChange: e => setQuery(e.target.value) }),
          h('select', { className: 'pm-proc-field pm-fb-select', 'aria-label': t('feedback.filter.project'), value: project, onChange: e => setProject(e.target.value) },
            h('option', { value: 'all' }, t('feedback.filter.allProjects')),
            projects.map(([value, label]) => h('option', { key: value, value }, label))
          ),
          h('select', { className: 'pm-proc-field pm-fb-select', 'aria-label': t('feedback.filter.status'), value: status, onChange: e => setStatus(e.target.value) },
            h('option', { value: 'all' }, t('feedback.filter.allStatuses')),
            statusOptions.map(value => h('option', { key: value, value }, t('feedback.status.' + value)))
          ),
          h('select', { className: 'pm-proc-field pm-fb-select', 'aria-label': t('feedback.filter.time'), value: range, onChange: e => setRange(e.target.value) },
            h('option', { value: 'all' }, t('feedback.filter.anyTime')),
            h('option', { value: '7' }, t('feedback.filter.days7')),
            h('option', { value: '30' }, t('feedback.filter.days30')),
            h('option', { value: '90' }, t('feedback.filter.days90'))
          ),
          h('select', { className: 'pm-proc-field pm-fb-select', 'aria-label': t('feedback.sort'), value: sort, onChange: e => setSort(e.target.value) },
            h('option', { value: 'oldest' }, t('feedback.sort.oldest')),
            h('option', { value: 'newest' }, t('feedback.sort.newest')),
            h('option', { value: 'updated' }, t('feedback.sort.updated'))
          ),
          hasFilters ? h('button', { type: 'button', className: 'pm-btn sm', onClick: clearFilters }, t('feedback.clear')) : null,
          h('span', { className: 'pm-fb-result-count' }, String(filtered.length) + ' / ' + String(items.length)),
          h('button', { type: 'button', className: 'pm-btn sm', disabled: loading, onClick: () => setReload(n => n + 1) }, t('feedback.refresh'))
        ),
        loadError ? h('div', { className: 'pm-fb-loaderror', role: 'alert' },
          h('span', null, t('feedback.loadFailed') + loadError),
          h('button', { type: 'button', className: 'pm-btn sm', onClick: () => setReload(n => n + 1) }, t('feedback.retry'))
        ) : null,
        h('div', { className: 'pm-fb-layout' },
          h('div', { className: 'pm-fb-main' },
            loading && !items.length
              ? h('div', { className: 'pm-fb-empty' }, h('span', { className: 'pm-spinner' }), h('div', null, t('feedback.loading')))
              : filtered.length
                ? h('table', { className: 'pm-fb-table' },
                    h('thead', null, h('tr', null,
                      h('th', null, t('feedback.col.type')),
                      h('th', null, t('feedback.col.summary')),
                      h('th', null, t('feedback.col.related')),
                      h('th', null, t('feedback.col.project')),
                      h('th', null, t('feedback.col.status')),
                      h('th', null, t('feedback.col.created')),
                      h('th', null, t('feedback.col.action'))
                    )),
                    h('tbody', null, filtered.map(item => {
                      const age = feedbackAgeDays(item.createdAt)
                      const related = item.kind === 'cardfix' ? (item.cardName || t('feedback.related.cardMissing')) : item.kind === 'toolbug' ? (item.tool || t('feedback.related.toolGeneric')) : t('feedback.related.none')
                      return h('tr', {
                        key: item.id, tabIndex: 0, className: selected && selected.id === item.id ? 'selected' : '',
                        onClick: () => chooseFeedback(item.id),
                        onKeyDown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); chooseFeedback(item.id) } },
                      },
                        h('td', null, h('span', { className: 'pm-fb-kind ' + item.kind }, feedbackKindLabel(item, t))),
                        h('td', null, h('div', { className: 'pm-fb-summary', title: item.note }, item.note), h('div', { className: 'pm-fb-id' }, item.seq != null ? '#' + item.seq : '—')),
                        h('td', null, h('span', { className: 'pm-fb-related' }, related)),
                        h('td', null, h('span', { className: 'pm-fb-project', title: item.project }, feedbackProjectName(item.project))),
                        h('td', null, h('span', { className: 'pm-fb-status ' + item.status }, t('feedback.status.' + item.status))),
                        h('td', null, h('span', { className: 'pm-fb-time' }, formatFeedbackTime(item.createdAt)), isActive(item) ? h('span', { className: 'pm-fb-age' }, age + ' ' + t('feedback.days')) : null),
                        h('td', null, h('button', { type: 'button', className: 'pm-btn sm', onClick: event => { if (event && event.stopPropagation) event.stopPropagation(); chooseFeedback(item.id) } }, t('feedback.view')))
                      )
                    }))
                  )
                : h('div', { className: 'pm-fb-empty' },
                    h('strong', null, t(items.length ? 'feedback.nomatch.title' : 'feedback.empty.title')),
                    h('div', null, t(items.length ? 'feedback.nomatch.body' : 'feedback.empty.body'))
                  )
          ),
          drawer
        )
      )
    }

    function draftSignature(draft) {
      if (!draft) return ''
      if (draft.fields) return JSON.stringify({ name: draft.name || '', fields: draft.fields })
      return JSON.stringify({ name: draft.name || '', body: draft.body || '' })
    }

    function ProceduresSection({ t, project, onReload }) {
      const inventory = project && project.inventory ? project.inventory : null
      const procedures = inventory && inventory.procedures ? inventory.procedures : { roots: [], items: [] }
      const items = Array.isArray(procedures.items) ? procedures.items : []
      const legacyPaths = new Set((Array.isArray(procedures.legacy) ? procedures.legacy : []).map(entry => entry.path))
      const visible = legacyPaths.size ? items.filter(item => !legacyPaths.has(item.path)) : items
      const [query,setQuery] = useState('')
      const [typeFilter,setTypeFilter] = useState('*')
      const [groupFilter,setGroupFilter] = useState('')
      const [viewItem,setViewItem] = useState(null)
      const [draft,setDraft] = useState(null)
      const [draftBaseline,setDraftBaseline] = useState('')
      const [confirmLeave,setConfirmLeave] = useState(false)
      const [pending,setPending] = useState(null)
      const [chipText,setChipText] = useState({})
      const [saving,setSaving] = useState(false)
      const [error,setError] = useState('')
      const [collapsed, setCollapsed] = useState(() => loadCollapsedGroups())
      const [tab, setTab] = useState('cards')
      const [feedbackCount, setFeedbackCount] = useState(null)
      const [feedbackRefresh, setFeedbackRefresh] = useState(0)
      const dialogRef = useRef(null)
      const confirmRef = useRef(null)
      const openerRef = useRef(null)
      const term = procedures.global ? query.trim().toLowerCase() : ''
      const filtering = term || typeFilter !== '*' || groupFilter
      const list = visible.filter(item => (item.role === 'card' || (!item.role && item.kind === 'card')) &&
        (typeFilter === '*' || primary(item) === typeFilter) && (!groupFilter || groupOf(item) === groupFilter) &&
        (!term || (item.slug + ' ' + (item.content || '')).toLowerCase().includes(term)))
      const groups = groupProcedures(list)
      const collapsedSet = new Set(collapsed)
      const dirty = Boolean(draft && draftSignature(draft) !== draftBaseline)
      const modalOpen = Boolean(draft || viewItem)
      const detailKey = draft
        ? String(draft.op || 'edit') + ':' + String(draft.id || '') + ':' + String(draft.rev == null ? '' : draft.rev) + ':' + (draft.fields ? 'form' : 'raw')
        : viewItem ? 'view:' + String(viewItem.path || '') : ''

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
        if (!detailKey) return undefined
        const timer = setTimeout(() => {
          const dialog = dialogRef.current
          if (!dialog) return
          try { dialog.focus({ preventScroll: true }) } catch {}
        }, 0)
        return () => clearTimeout(timer)
      }, [detailKey])

      useEffect(() => {
        if (!confirmLeave) return undefined
        const timer = setTimeout(() => {
          const box = confirmRef.current
          if (!box) return
          const target = box.querySelector('[data-confirm-default]') || box
          try { target.focus() } catch {}
        }, 0)
        return () => clearTimeout(timer)
      }, [confirmLeave])

      useEffect(() => {
        if (!modalOpen || typeof document === 'undefined') return undefined
        const onPointerDown = event => {
          if (confirmLeave) {
            if (confirmRef.current && confirmRef.current.contains(event.target)) return
            if (event.preventDefault) event.preventDefault()
            if (event.stopPropagation) event.stopPropagation()
            setConfirmLeave(false)
            return
          }
          if (dialogRef.current && dialogRef.current.contains(event.target)) return
          if (event.preventDefault) event.preventDefault()
          if (event.stopPropagation) event.stopPropagation()
          requestClose()
        }
        const onKeyDown = event => {
          if (event.key !== 'Escape') return
          if (event.preventDefault) event.preventDefault()
          if (event.stopPropagation) event.stopPropagation()
          if (event.stopImmediatePropagation) event.stopImmediatePropagation()
          if (confirmLeave) { setConfirmLeave(false); return }
          requestClose()
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
        }
      }, [modalOpen, confirmLeave, saving, dirty, draft, viewItem])

      useEffect(() => {
        if (!dirty || typeof window === 'undefined') return undefined
        const onBeforeUnload = event => {
          event.preventDefault()
          event.returnValue = ''
          return ''
        }
        window.addEventListener('beforeunload', onBeforeUnload)
        return () => window.removeEventListener('beforeunload', onBeforeUnload)
      }, [dirty])

      function rememberFocus() {
        if (typeof document !== 'undefined' && document.activeElement) openerRef.current = document.activeElement
      }

      function restoreFocus() {
        const previous = openerRef.current
        openerRef.current = null
        if (!previous || typeof previous.focus !== 'function') return
        try { previous.focus({ preventScroll: true }) } catch { try { previous.focus() } catch {} }
      }

      function resetDetailState() {
        setError('')
        setChipText({})
        setConfirmLeave(false)
      }

      function openDetail(item) {
        if (saving) return
        resetDetailState()
        rememberFocus()
        setViewItem(item)
      }

      function openCreate() {
        if (saving) return
        resetDetailState()
        rememberFocus()
        setViewItem(null)
        const next = { op: 'save', name: '', rev: null, fields: blankFields() }
        setDraftBaseline(draftSignature(next))
        setDraft(next)
      }

      function openReview(row) {
        if (saving) return
        resetDetailState()
        rememberFocus()
        setViewItem(null)
        const next = { ...row, op: 'publish' }
        setDraftBaseline(draftSignature(next))
        setDraft(next)
      }

      function closeDetail() {
        setDraft(null)
        setDraftBaseline('')
        setViewItem(null)
        setConfirmLeave(false)
        setError('')
        setChipText({})
        restoreFocus()
      }

      function requestClose() {
        if (saving || !(draft || viewItem)) return
        if (dirty) {
          setConfirmLeave(true)
          return
        }
        closeDetail()
      }

      async function migration(importing) {
        const request = async op=>(await api({action:'procedure.migration',projectPath:project.path,op})).result
        setSaving(true)
        setError('')
        try {
          if (importing) {
            const {counts,duplicates,conflicts,issues,empty} = await request('preview')
            const info = [counts.cards,duplicates.length,conflicts.length,issues.length].join(' / ')
            const text = t('global.counts') + ': ' + info + '\n' + issues.slice(0,5).map(i=>i.reason).join('\n')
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
        if (saving || !window.confirm(t(ask)+'\n'+card.name)) return false
        setSaving(true)
        setError('')
        try {
          const payload = card.op === 'reject'
            ? {op:'reject', id:card.id, rev:card.rev, scope:'global', reason:card.reason ?? ''}
            : card.op === 'save'
            ? {op:'save', name:card.name, rev:card.rev ?? undefined, reviewed:true, scope:'global', card:card.fields, ...(card.feedbackSeq != null ? {feedbackSeq:card.feedbackSeq} : {})}
            : {...card, reviewed:true, scope:'global'}
          await api({action:'procedure.card',projectPath:project.path,card:payload})
          setDraft(null)
          setDraftBaseline('')
          setViewItem(null)
          setConfirmLeave(false)
          setChipText({})
          setPending(null)
          setQuery('')
          setTypeFilter('*')
          setGroupFilter('')
          setFeedbackRefresh(value => value + 1)
          if (onReload) await onReload()
          restoreFocus()
          return true
        } catch (e) { setError(e.message || String(e)); return false }
        finally { setSaving(false) }
      }

      const blankFields = () => ({title:'',summary:'',meta:{},triggers:[],anchors:[],steps:[],checks:[],antipatterns:[],notes:[]})

      function setFields(patch) {
        setDraft(current => current ? {...current, fields:{...current.fields, ...patch}} : current)
      }

      async function openEdit(item, feedback) {
        if (saving) return false
        if (!draft && !viewItem) rememberFocus()
        setSaving(true)
        setError('')
        try {
          const reply = await api({action:'procedure.fields',projectPath:project.path,name:item.slug})
          const fields = reply?.result?.card ?? blankFields()
          const next = {op:'save',id:reply?.result?.id ?? item.id,rev:reply?.result?.rev,name:item.slug,fields:{...blankFields(),...fields},...(feedback && feedback.seq != null ? {feedbackSeq:feedback.seq} : {})}
          setDraftBaseline(draftSignature(next))
          setDraft(next)
          setViewItem(item)
          setChipText({})
          setConfirmLeave(false)
          return true
        } catch (e) { setError(e.message || String(e)); return false }
        finally { setSaving(false) }
      }

      async function openFeedbackCardfix(feedback) {
        if (!feedback || !feedback.cardName) return false
        return await openEdit({ slug: feedback.cardName, id: feedback.cardId, version: feedback.linkedRev ?? undefined }, feedback)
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
        const selected = f.meta?.主类型 || ''
        const steps = f.steps || []
        const anti = f.antipatterns || []
        return h('div',{className:'pm-proc-editor'},
          h('div',{className:'pm-form'},
            draft.rev == null ? h('div',{className:'pm-form-block'},
              h('div',{className:'pm-form-label'},t('global.name')),
              h('input',{className:'pm-proc-field','aria-label':t('global.name'),value:draft.name,disabled:saving,
                onChange:e=>setDraft({...draft,name:e.target.value})})) : null,
            h('div',{className:'pm-form-block'},
              h('div',{className:'pm-form-label'},t('form.title')),
              h('input',{className:'pm-proc-field',value:f.title,disabled:saving,
                onChange:e=>setFields({title:e.target.value})})),
            h('div',{className:'pm-form-block'},
              h('div',{className:'pm-form-label'},t('form.summary')),
              h('input',{className:'pm-proc-field',value:f.summary||'',disabled:saving,
                onChange:e=>setFields({summary:e.target.value})})),
            h('label',{className:'pm-form-block'},
              h('span',{className:'pm-form-label'},t('type.label')),
              h('select',{className:'pm-proc-field','aria-label':t('type.label'),value:selected,disabled:saving,
                onChange:e=>{
                  const meta = {...f.meta}
                  // Missing keys preserve old metadata on save; null explicitly clears it.
                  meta.主类型 = e.target.value || null
                  setFields({meta})
                }}, ['', ...types].map(typeOption)),
              h('span',{className:'pm-proc-conditions','aria-live':'polite'},t('type.preview') + ': ' + typeCaption(selected))),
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
          ))
      }

      function rawEditor() {
        return h('div',{className:'pm-proc-editor'},
          h('input',{className:'pm-proc-field','aria-label':t('global.name'),placeholder:t('global.name'),value:draft.name,disabled:saving || draft.op!=='create',onChange:e=>setDraft({...draft,name:e.target.value})}),
          h('textarea',{className:'pm-proc-field','aria-label':t('global.edit'),value:draft.body || '',disabled:saving,onChange:e=>setDraft({...draft,body:e.target.value})}))
      }

      function cardDialog() {
        if (!draft && !viewItem) return null
        const editing = Boolean(draft)
        const structured = Boolean(draft && draft.fields)
        const f = structured ? draft.fields : null
        const canSave = structured
          ? Boolean(String(draft.name || '').trim() && String((f.title) || '').trim())
          : Boolean(draft && String(draft.name || '').trim() && /^# +\S/m.test(String(draft.body || '')))
        const title = editing ? (draft.name || t('global.new')) : viewItem.slug
        const meta = editing
          ? (draft.op === 'publish' ? t('global.reviewing') : (draft.feedbackSeq != null ? t('feedback.fromCardfix') + ' #' + draft.feedbackSeq : t('global.editing')))
          : viewItem.displayPath
        const actions = editing
          ? [
              draft.op === 'publish' ? h('button',{key:'reject',type:'button',className:'pm-btn danger',disabled:saving,onClick:()=>changeCard({op:'reject',id:draft.id,rev:draft.rev,name:draft.name})},t('global.reject')) : null,
              h('button',{key:'cancel',type:'button',className:'pm-btn',disabled:saving,onClick:requestClose},t('global.cancel')),
              h('button',{key:'save',type:'button',className:'pm-btn primary',disabled:saving || !canSave,onClick:()=>changeCard(draft)},saving ? t('global.saving') : t('global.save')),
            ]
          : [
              procedures.global ? h('button',{key:'edit',type:'button',className:'pm-btn primary',disabled:saving,onClick:()=>openEdit(viewItem)},t('global.edit')) : null,
              procedures.global ? h('button',{key:'delete',type:'button',className:'pm-btn danger',disabled:saving,onClick:()=>changeCard({op:'delete',id:viewItem.id,rev:viewItem.version,name:viewItem.slug})},t('global.delete')) : null,
              h('button',{key:'close',type:'button',className:'pm-btn',disabled:saving,onClick:requestClose},t('global.close')),
            ]
        const body = editing
          ? h('div',{className:'pm-card-scroll'}, structured ? form() : rawEditor())
          : h('div',{className:'pm-card-scroll'},
              h('div',{className:'pm-card-reader'},
                typeTag(viewItem),
                viewItem.applicability ? h('div',{className:'pm-card-scope'}, scopeDetails(viewItem.applicability)) : null,
                viewItem.tooLarge
                  ? h('div',{className:'pm-preview-empty'}, t('procedures.preview.tooLarge'))
                  : typeof viewItem.content !== 'string'
                    ? h('div',{className:'pm-preview-empty'}, t('procedures.preview.error'))
                    : h(MarkdownView,{content:viewItem.content})))
        const node = h(React.Fragment, null,
          h('div',{className:'pm-card-overlay'},
            h('div',{className:'pm-card-dialog',ref:dialogRef,role:'dialog','aria-modal':'true','aria-labelledby':'pm-card-dialog-title',tabIndex:-1},
              h('header',{className:'pm-card-head'},
                h('div',{className:'pm-card-heading'},
                  h('div',{className:'pm-card-title-row'},
                    h('strong',{id:'pm-card-dialog-title',className:'pm-card-title',title:title},title),
                    dirty ? h('span',{className:'pm-card-dirty'},t('global.unsaved')) : null),
                  h('span',{className:'pm-card-meta'},meta)),
                h('div',{className:'pm-card-actions'},actions)),
              error ? h('div',{className:'pm-card-error',role:'alert'},error) : null,
              body)),
          confirmLeave ? h('div',{className:'pm-card-confirm'},
            h('div',{className:'pm-card-confirm-box',ref:confirmRef,role:'alertdialog','aria-modal':'true','aria-labelledby':'pm-confirm-title',tabIndex:-1},
              h('h3',{id:'pm-confirm-title'},t('global.unsavedTitle')),
              h('p',null,t('global.unsavedBody')),
              h('div',{className:'pm-card-confirm-actions'},
                h('button',{type:'button',className:'pm-btn','data-confirm-default':'true',disabled:saving,onClick:()=>setConfirmLeave(false)},t('global.keepEditing')),
                h('button',{type:'button',className:'pm-btn danger',disabled:saving,onClick:closeDetail},t('global.discard')),
                h('button',{type:'button',className:'pm-btn primary',disabled:saving,onClick:()=>{setConfirmLeave(false);changeCard(draft)}},t('global.saveAndClose'))))) : null)
        return typeof reactCreatePortal === 'function' && typeof document !== 'undefined' && document.body
          ? reactCreatePortal(node, document.body)
          : node
      }

      const canFeedback = Boolean(procedures.global)
      return h('div', { className: 'pm-section-body' },
        canFeedback ? h('div', { className: 'pm-proc-views', role: 'tablist' },
          h('button', { type: 'button', role: 'tab', className: 'pm-proc-view-tab', 'aria-selected': tab === 'cards' ? 'true' : 'false', onClick: () => setTab('cards') }, t('views.cards')),
          h('button', { type: 'button', role: 'tab', className: 'pm-proc-view-tab', 'aria-selected': tab === 'feedback' ? 'true' : 'false', onClick: () => { setTab('feedback'); setFeedbackRefresh(value => value + 1) } }, t('views.feedback'), feedbackCount ? h('span', { className: 'pm-proc-view-badge' }, String(feedbackCount)) : null)
        ) : null,
        h('div', { className: 'pm-proc-card-view', hidden: tab !== 'cards' },
        procedures.global ? h('div',{className:'pm-proc-bar'},
          h('strong',null,t('global.scope'),h('span',{className:'pm-proc-count'},filtering ? list.length + ' / ' + items.length : items.length)),
          h('input',{className:'pm-proc-field',type:'search','aria-label':t('global.search'),placeholder:t('global.search'),value:query,disabled:modalOpen,onChange:e=>setQuery(e.target.value)}),
          h('select',{className:'pm-proc-field','aria-label':t('type.groups'),value:groupFilter,disabled:modalOpen,
            onChange:e=>{setGroupFilter(e.target.value);setTypeFilter('*')}},
            h('option',{value:''},t('type.groups')),groupsForTypes.map(typeOption)),
          h('select',{className:'pm-proc-field','aria-label':t('type.all'),value:typeFilter,disabled:modalOpen,
            onChange:e=>setTypeFilter(e.target.value)},
            h('option',{value:'*'},t('type.all')),
            ['', ...types].filter(value=>!groupFilter || typeGroups[value]===groupFilter).map(typeOption)),
          h('div',{className:'pm-proc-actions'},
            project.path ? h('button',{className:'pm-btn',disabled:saving || modalOpen,onClick:()=>migration(true)},t('global.import')) : null,
            project.path ? h('button',{className:'pm-btn',disabled:saving || modalOpen,'aria-expanded':!!pending,onClick:()=>pending ? setPending(null) : migration(false)},t('global.review'),pending ? ' (' + pending.length + ')' : '') : null,
            h('button',{className:'pm-btn primary',disabled:saving || modalOpen,onClick:openCreate},'+ ',t('global.new'))),
          pending && !modalOpen ? h('div',{className:'pm-proc-pending'},pending.length ? pending.map(row=>h('span',{key:row.id,className:'pm-form-chip'},'',
            h('button',{type:'button',className:'pm-btn sm',disabled:saving,'aria-label':row.name,
              onClick:()=>openReview(row)},row.name),
            h('button',{type:'button',disabled:saving,title:t('global.reject'),'aria-label':t('global.reject'),
              onClick:()=>changeCard({op:'reject',id:row.id,rev:row.rev,name:row.name})},'×'))) : t('global.none')) : null,
          error && !modalOpen ? h('div',{role:'alert'},error) : null) : h(ProceduresSetup, { t, project, onReload }),
        h('div', { className: 'pm-proc-list-wrap' },
          list.length
            ? h('div', { className: 'pm-proc-groups' }, groups.map(group => {
                const open = !collapsedSet.has(group.group)
                const name = group.group ? typeName(group.group) : t('procedures.group.other')
                return h('div', { key: group.group || '__other__', className: 'pm-proc-group' },
                  h('button', {
                    type: 'button',
                    className: 'pm-proc-group-head',
                    'aria-expanded': open,
                    onClick: () => toggleGroup(group.group),
                  },
                    h('span', { className: 'pm-proc-group-caret', 'aria-hidden': 'true' }, open ? '▾' : '▸'),
                    h('span', { className: 'pm-proc-group-name' }, name),
                    h('span', { className: 'pm-proc-group-count' }, group.procedures.length + ' ' + t('procedures.group.count')),
                  ),
                  open
                    ? h('div', { className: 'pm-proc-group-body' }, group.procedures.map(({ item, label }) => h('div', {
                        key: item.path,
                        className: 'pm-proc-row',
                        title: item.displayPath,
                      },
                        h('span', { className: 'pm-proc-row-title' }, label || item.slug),
                        typeTag(item),
                        item.applicability ? h('span',{className:'pm-proc-tag',title:scopeTag(item.applicability)},scopeTag(item.applicability)) : null,
                        h('span', { className: 'pm-proc-row-size' }, formatBytes(item.size || 0)),
                        h('button', {
                          type: 'button',
                          className: 'pm-btn sm pm-proc-row-open',
                          disabled: saving,
                          onClick: () => openDetail(item),
                        }, t('global.open')),
                      )))
                    : null,
                )
              }))
            : h('div', { className: 'pm-preview-empty' },
                h('strong', null, t('empty.procedures.title')),
                h('div', null, t(procedures.global ? 'global.empty' : 'empty.procedures.body')),
              ),
        )),
        canFeedback ? h('div', { className: 'pm-fb-host', hidden: tab !== 'feedback' }, h(FeedbackCenter, { t, onCounts: setFeedbackCount, onOpenCard: openFeedbackCardfix, refreshToken: feedbackRefresh })) : null,
        cardDialog(),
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
