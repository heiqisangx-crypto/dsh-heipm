#!/usr/bin/env node
// 检索回归评测：每张卡拿自己的「触发」首句当查询，必须能找回自己。
// 这是下限守卫 —— 改动检索算法后若这张卡都找不回，说明退化。
// 用法：node test/eval-retrieval.mjs --dir <卡库> [--limit 5] [--verbose]
import fs from 'node:fs';
import path from 'node:path';
import { findCards } from '../procedures/tools.js';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const DIR = path.resolve(arg('--dir', path.join(process.cwd(), '.dsh/dsh-heipm/procedures')));
const LIMIT = Number(arg('--limit', 5));
const VERBOSE = argv.includes('--verbose');

const SKIP = new Set(['_inbox.md', 'INDEX.template.md', 'card-template.md', 'CLASSIFY.md']);
const stems = fs.readdirSync(DIR).filter(f => f.endsWith('.md') && !SKIP.has(f) && !/-template\.md$/.test(f)).map(f => f.replace(/\.md$/, ''));

const cases = [];
for (const stem of stems) {
  const text = fs.readFileSync(path.join(DIR, stem + '.md'), 'utf8');
  const line = (/^>\s*\*\*触发\*\*[:：]\s*(.+)$/m.exec(text) || [])[1] || '';
  const first = line.split(/[；;/／]|别称[:：]/)[0].trim();
  if (first.length < 4) continue;
  cases.push({ stem, query: first.slice(0, 40) });
}

let hits = 0;
const misses = [];
for (const c of cases) {
  const got = findCards(DIR, c.query, LIMIT);
  const names = (got.cards || []).map(x => x.card);
  if (names.includes(c.stem)) hits++;
  else misses.push({ ...c, top: names.slice(0, 3).join(' | ') || '(空)' });
}

const rate = cases.length ? (hits / cases.length * 100).toFixed(1) : '-';
console.log('用例 ' + cases.length + ' ｜ top' + LIMIT + ' 命中 ' + hits + ' ｜ 自检召回 ' + rate + '%');
for (const m of misses.slice(0, VERBOSE ? 40 : 10)) {
  console.log('  · [' + m.stem + '] 查询<' + m.query + '> → 实得[' + m.top + ']');
}
process.exit(0);
