// Query intent decides which card purpose should be preferred after applicability filtering.
// It never changes applicability and never grants permissions.
const SIGNALS = [
  { key: 'troubleshoot', label: '故障排查', types: ['排障', '验证', '操作'],
    pattern: /报错|错误|失败|异常|故障|崩溃|闪退|黑屏|白屏|不生效|不显示|打不开|卡住|卡死|没反应|无法|error|fail(?:ed|ure)?|crash|bug|exception/gi },
  { key: 'verify', label: '验证验收', types: ['验证', '排障', '操作'],
    pattern: /验收|验证|回归|测试|检查|怎么测|如何测|是否通过|是否正常|test(?:ing)?|verify|check/gi },
  { key: 'policy', label: '规则约束', types: ['约束', '说明'],
    pattern: /规则|约束|禁止|不能|必须|权限|规范|边界|红线|policy|must|forbidden/gi },
  { key: 'reference', label: '说明问答', types: ['说明', '约束'],
    pattern: /是什么|为什么|区别|原理|模式|含义|怎么理解|如何理解|问答|说明|what|why|difference/gi },
  { key: 'howto', label: '操作流程', types: ['流程', '操作', '验证'],
    pattern: /怎么(?!办)|如何|步骤|流程|打包|构建|发布|导出|导入|运行|操作|执行|命令|build|package|export|run/gi },
]

const STAGES = {
  requirements: { key: 'requirements', label: '需求核对', types: ['说明', '约束', '流程'] },
  implementation: { key: 'howto', label: '操作流程', types: ['流程', '操作', '验证'] },
  test: { key: 'verify', label: '验证验收', types: ['验证', '排障', '操作'] },
  error: { key: 'troubleshoot', label: '故障排查', types: ['排障', '验证', '操作'] },
}

export const CLARIFY_QUESTION = '当前更像操作步骤、故障排查还是验证要求？'

export function inferIntent(keyword, { stage = null, maintenance = false } = {}) {
  if (maintenance) return { key: 'maintenance', label: '查重维护', preferredTypes: [], signals: ['maintenance'] }
  const text = String(keyword ?? '')
  const scored = []
  for (const signal of SIGNALS) {
    const hits = text.match(signal.pattern) ?? []
    if (hits.length) scored.push({ key: signal.key, label: signal.label, preferredTypes: signal.types, signals: [...new Set(hits.map(h => h.toLowerCase()))].slice(0, 4), score: hits.length })
  }
  if (scored.length) {
    scored.sort((a, b) => b.score - a.score)
    const best = scored[0]
    return { key: best.key, label: best.label, preferredTypes: best.preferredTypes, signals: best.signals }
  }
  const mapped = stage && STAGES[stage]
  if (mapped) return { key: mapped.key, label: mapped.label, preferredTypes: mapped.types, signals: [`阶段：${stage}`] }
  return { key: 'unknown', label: '未判定', preferredTypes: [], signals: [], clarify: CLARIFY_QUESTION }
}
