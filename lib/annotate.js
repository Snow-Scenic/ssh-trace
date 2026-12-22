/** On-demand current-conversation Agent annotations. Memory-only; no credentials, model adapter, or event injection. */
import { canonicalWorkspace } from './history-search.js'
export const ANNOTATE_TOOL_NAME = 'ssh_trace_annotate'
export function createAnnotateDefinition(ctx, service, ai, logger) {
  const definition = {
    name: ANNOTATE_TOOL_NAME,
    description: '将由当前对话模型亲自分析的少量脱敏 SSH Trace 记录解读写回当前会话卡片，仅内存缓存、不写长期历史、不执行命令、不改变原始记录。调用前用户必须已打开当前任务或本工作区的解读开关；可标注本任务开启后新发起且已结算的记录，也可在开启后的下一轮复核中补写最近 7 天开启前已结算的记录。一次提交 1–10 条，每条必须带读取时 revision。按需解读以整次调用为范围：调用仅映射到一个操作时显示在对应卡片；多步骤调用保留在会话内存与整次调用回执，不归到任一分步或兄弟步骤。仅依据已读脱敏命令与回执区分作用、风险理由、实际效果和未知；命令正常返回不等于已核验设备效果。查询/写回可能额外消耗当前会话 token。',
    parameters: { type: 'object', additionalProperties: false, required: ['items'], properties: { items: { type: 'array', minItems: 1, maxItems: 10, items: { type: 'object', additionalProperties: false, required: ['traceId','revision','risk','purpose','rationale','knownEffect'], properties: { traceId: { type: 'string' }, revision: { type: 'integer', minimum: 0 }, risk: { type: 'string', enum: ['low','medium','high','unknown'] }, purpose: { type: 'string', maxLength: 500 }, rationale: { type: 'string', maxLength: 500 }, knownEffect: { type: 'string', maxLength: 600 } } } } } },
    output: { schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } }, render(_args, value) { return [{ type: 'text', text: String(value.text || '') }] } },
    async execute(args, exec) {
      try {
        const agent = exec?.agent, session = agent?.session
        if (!agent || !session) throw Object.assign(new Error('缺少真实会话调用者'), { code: 'annotate-no-caller' })
        const workspaceId = canonicalWorkspace(session.header?.cwd ?? agent.header?.cwd)
        let rootId = session.id || agent.id
        try { rootId = ctx.get?.('subagents')?.rootOf?.(agent)?.id || ctx.subagents?.rootOf?.(agent)?.id || rootId } catch {}
        if (!rootId || !workspaceId) throw Object.assign(new Error('无法确认当前根任务或可信工作区'), { code: 'annotate-no-caller' })
        const value = ai.annotate(rootId, workspaceId, args?.items)
        return { text: JSON.stringify({ ...value, message: value.message || '解读已写回当前会话缓存，不持久化；界面刷新后显示在本任务对应卡片。' }) }
      } catch (error) {
        const message = String(error?.message || error)
        try { logger?.warn?.(`[ssh-trace] annotate rejected: ${message}`) } catch {}
        return { text: JSON.stringify({ error: message, code: error?.code || 'annotate-error', written: 0, persisted: false }) }
      }
    },
  }
  return { definition }
}
