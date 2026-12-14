import assert from 'node:assert/strict'
import { parseCardMarkdown, renderCardMarkdown, searchableText } from '../procedures/model.js'

const sample = `# 工具-gitea容器反复重启

> **触发**：Gitea 容器刚启动能访问 / 十几秒后打不开
> **锚点**：gitea / docker / restart
> **首发步数**：5
> **验证**：\`docker inspect\` 稳定 healthy

## 首选

两个配置点一起查：

1. healthcheck 必须用镜像里真实存在的命令

\`\`\`yaml
healthcheck:
  test: ["CMD", "curl", "-fsS", "http://127.0.0.1:3000/"]
\`\`\`

2. INSTALL_LOCK 必须为 true

## 被挡时

- 直接查失败原因：\`docker events\`

## 别再来

| 弯路 | 为什么不通 |
| --- | --- |
| 只看 restart 次数 | 看不出发动机 |

## 注意

- 判据：连续 60 秒访问 200。

## 附录

自定义段落保留。
`

const card = parseCardMarkdown(sample)
assert.equal(card.title, '工具-gitea容器反复重启')
assert.deepEqual(card.triggers, ['Gitea 容器刚启动能访问', '十几秒后打不开'])
assert.deepEqual(card.anchors, ['gitea', 'docker', 'restart'])
assert.equal(card.meta['首发步数'], '5')
assert.equal(card.steps.length, 3)
assert.deepEqual(card.steps.map(step => step.kind), ['preferred', 'preferred', 'blocked'])
assert.match(card.steps[0].body.join('\n'), /```yaml/)
assert.deepEqual(card.antipatterns, [{ wrong: '只看 restart 次数', why: '看不出发动机' }])
assert.deepEqual(card.notes, ['判据：连续 60 秒访问 200。'])
assert.equal(card.extra.length, 1)

const again = parseCardMarkdown(renderCardMarkdown(card))
assert.deepEqual(again, card, 'render → parse must be lossless')
assert.deepEqual(parseCardMarkdown(renderCardMarkdown(again)), again, 'and stable')

const text = searchableText(card)
assert.match(text, /gitea/)
assert.match(text, /发动机/)

assert.deepEqual(parseCardMarkdown('# bare\n'), {
  title: 'bare', summary: '', meta: {}, triggers: [], anchors: [],
  steps: [], checks: [], antipatterns: [], notes: [], preamble: {}, extra: [],
})
console.log('card model: OK')
