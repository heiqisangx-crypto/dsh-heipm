/** 会话界面美化子插件（表格样式 + 过程收纳）：样式与行为在浏览器端入口 client.js；此处只登记一个服务名，供主插件判断本子插件是否在运行。 */
export const name = 'heipm-ui-beautify'

export const SERVICE_NAME = 'heipmUiBeautify'

/** 服务值只作为「已加载」标记，主插件读它来决定样式开或关。 */
export function apply(ctx) {
  ctx.provide(SERVICE_NAME, { enabled: true })
}
