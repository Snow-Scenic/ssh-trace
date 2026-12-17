/* SSH Trace prebuilt browser module. Plain JavaScript using the host shared React. P1.1 layout. */
window.__ModuleLoader__.load({
  id: '@local/dsh-ssh-trace',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo } = React
    const ID = '@local/dsh-ssh-trace', KIND = 'ssh-trace', NS = 'sshTrace', CHANNEL = '/ssh-trace'

    const zh = {
      title: 'SSH Trace', guide: '回看受管 SSH 调用、危险迹象与可选 AI 解读', scope: '查看范围', scopeTask: '本次任务', scopeDevice: '设备历史', allDevices: '全部设备', date: '日期', allDates: '全部日期',
      search: '搜索命令、路径或来源', searchLabel: '搜索记录', ai: 'AI 解读', aiOff: '仅显示本地规则 · 开启后将使用当前模型和额度', aiSim: '模拟开启后新增的记录 · 不调用真实付费模型', aiOn: '仅分析开启后新结算的脱敏记录 · 使用当前会话模型，额外消耗 token', aiUnavailable: 'AI 解读不可用', aiWorking: '正在切换…',
      filters: '快速筛选', all: '全部', focus: '重点', delete: '删除', modify: '修改', failure: '失败', includeUnknown: '包含内部影响未知的脚本', unconfirmed: '目标未确认',
      today: '今天', rulesOff: '仅显示本地规则', loading: '正在加载 SSH Trace…', loadingMore: '正在加载更多…', loadMore: '加载更多', retry: '重试', empty: '没有匹配的记录', emptyHint: '只有通过受管 ssh_exec 或观察器识别的调用才会出现。',
      readFailed: '历史记录读取失败。', refreshError: '刷新失败，仍显示上次成功的快照。', requestFailed: 'SSH Trace 请求失败', loadMoreFailed: '加载更多失败，请重试。', noMore: '已到末尾',
      expand: '展开记录', collapse: '收起记录', newRecords: '条新记录', newFocus: '条重点', sinceUnread: '上次查看后新增', amongFocus: '其中重点', seeNewFocus: '查看新增重点', exitDelta: '退出新增重点', markRead: '标为已读', viewingDelta: '正在查看上次查看后的新增重点', markReadDone: '已记录本次查看位置', markReadFailed: '查看位置保存失败。',
      statusRequested: '已请求', statusDispatching: '派发中', statusToolRunning: '工具执行中', statusAccepted: '执行中', statusWaitingExit: '等待退出状态', statusDispatched: '已派发', statusCompleted: '已返回', statusFailed: '失败', statusTimeout: '超时', statusCancelled: '已取消', statusCancelledUnknown: '已取消 · 远端未知', statusUndispatched: '未派发', statusUnknown: '结果未知', statusDispatchUnknown: '派发情况未知',
      tagQuery: '查询', tagRun: '运行', tagCreate: '疑似新增', tagModify: '疑似修改', tagDelete: '疑似删除', tagSystem: '疑似系统变更', tagDevice: '可能影响设备', internalUnknown: '内部影响未知',
      result: '执行结果', basis: '判断依据', source: '来源', purpose: '用途', risk: '风险', knownEffect: '已知效果', technical: '技术详情', aiBadge: 'AI 解读', simulated: '模拟结果', real: '当前会话模型',
      riskLow: '低风险', riskMedium: '中风险', riskHigh: '高风险', riskUnknown: '无法判断', aiQueued: '排队中', aiAnalyzing: '分析中', aiFailed: '解读未完成', aiSkipped: '未分析', aiBasedOnOld: '解读基于之前的回执', aiGeneratedAt: '生成于', aiWhy: '原因', aiUsageUnknown: '模型未返回 usage，仅显示调用次数',
      detailCommand: '脱敏命令', detailTarget: '目标', detailCwd: '工作目录', detailSource: '来源可信度', detailSession: '会话', detailCall: '调用标识', detailRule: '规则版本', detailExit: '退出码 / 信号', detailDuration: '耗时', detailSummary: '结果摘要', detailHost: '宿主结果', detailSsh: 'SSH 回执', detailPhase: '记录阶段', detailMissing: '缺失证据', notObtained: '未获取', none: '无', truncated: '过长已截断', redacted: '敏感片段已遮盖', copyCall: '复制调用标识', copied: '已复制', original: '查看原始对话', openSource: '打开来源会话', sourceUnavailable: '来源会话不可用', openFailed: '未能打开来源会话', sourceNote: '宿主仅支持打开来源会话；请用调用标识和时间定位。',
      localTime: '本地时间', channelDirect: 'SSH 直连', channelNative: '原生远程调用', channelExternal: '外部 SSH 候选', channelPtc: 'PTC 子调用', confidenceLikely: '疑似 · 启发式', confidenceHeuristic: '启发式', confidenceDirect: '插件执行回执', confidenceNative: '宿主执行主机', targetPending: '尚未观察到 SSH 操作', notSent: '命令未发送', unknownScript: '内部影响未知', trueWord: '是', falseWord: '否',
      settings: '覆盖与设置', close: '收起设置', coverageTitle: '覆盖详情', coverageDirect: '插件 ssh_exec', coverageNative: '原生远程执行工具', coverageSub: '本地子代理', coveragePtc: 'PTC 嵌套', coverageExt: '外部 SSH', covConfigured: '已配置', covNotConfigured: '未配置', covBest: '尽力观察', covHeuristic: '仅启发式', covGaps: '观察缺口', covNoGaps: '未报告监听缺口', covStorage: '本地记录库', covOpened: '已打开', covUnavailable: '不可用', covNativeUnavailable: '宿主未挂载官方远端执行主机', covDegraded: '记录不完整', covPending: '待补写', covLost: '已知丢失', covHalted: '已停止重试', retention: '本地留存', days: '天', maxRecords: '最多终态记录', stored: '已存', omitted: '保留期已清理', clearTitle: '清除历史', clearHistory: '清除 SSH Trace 历史…', clearHint: '只清除确认时已结束的 SSH Trace 插件记录；执行中的调用和其他 DSH 数据保留。', clearConfirm: '确认清除已结束的 SSH Trace 历史？DSH 对话和其他插件不会被修改。', clearYes: '确认清除', cancel: '取消', clearDone: '已清除 {n} 条 SSH Trace 历史', clearFailed: '清除 SSH Trace 历史失败。',
      devicesTitle: '设备配置（只读）', devicesHint: '设置页不回显秘密，也不直接改写配置。', devicesEmpty: '当前未配置 SSH 设备 profile。', deviceCredential: '连接凭据', credConfigured: '已配置', credNotConfigured: '未配置或引用尚未解析', deviceVerified: '最近连接校验', neverVerified: '尚无已验证连接', verifiedAt: '校验通过', fingerprint: '固定主机指纹', fingerprintFormat: '格式：SHA-256 十六进制（64 位 hex）。OpenSSH 常见的 SHA256:Base64 不是此格式，请勿直接粘贴。', devicePort: '端口', deviceUser: '用户名', deviceId: '设备 ID',
      configGuide: '设备配置指引', guide1: '在 DSH 的 @local/dsh-ssh-trace 插件配置中维护 profiles；每个设备需要唯一 id、label、host、port、username 和 hostKeySha256。', guide2: '把口令或私钥存进 DSH credentials，并用 passwordRef / privateKeyRef / passphraseRef 引用名称；不要把秘密写进 profiles、命令或本插件设置。', guide3: 'hostKeySha256 使用 64 位十六进制 SHA-256。首次校验请使用隔离测试端或已核实的主机公钥，本插件设置页不会主动连接设备。', guide4: '设备改名请保留同一 id；历史记录保存当时的别名快照。重复 id 会被拒绝，当前设置交互仅提供只读状态。',
      aiSettings: 'AI 解读状态', provider: '提供方', model: '模型', budget: '本任务调用预算', callsUsed: '已调用', maxPerTask: '每任务上限', tokensKnown: '真实用量', inputTokens: '输入 token', outputTokens: '输出 token', aiRouteReason: '不可用原因', aiScopeNote: '按根任务开启，覆盖可归属的子代理；设备历史共用当前任务的开关。默认关闭，只处理开启后发起且已结算的新记录，每条最多自动分析一次。', aiPrivacyNote: '只发送脱敏后的必要字段（命令、规则依据、状态、退出码与有界结果摘要）；不发送凭据或完整输出，不挂工具。', aiCostNote: '费用提示：每次最多 {n} 输出 token、超时 {ms} 毫秒；这不等同于总费用上限。真实计费以模型提供方为准。',
      shown: '显示', of: '/', recordsUnit: '条', recordedFooter: '仅观察宿主已提供事件，未观察或无法归属的操作留有缺口', unconfiguredFooter: '未配置 SSH 设备 · 仅观察识别到的调用', addedBanner: '新增', seeAdded: '查看新增',
      phaseRequested: 'requested', phaseDispatched: 'dispatched', phaseAccepted: 'accepted', phaseCompleted: 'completed', phaseFailed: 'failed', phaseUnknown: 'unknown', phaseTimeout: 'timeout', phaseCancelled: 'cancelled', phaseUndispatched: 'undispatched', noOutput: '无输出',
    }
    const en = {
      title: 'SSH Trace', guide: 'Review managed SSH calls, attention-worthy signs and optional AI interpretation', scope: 'Scope', scopeTask: 'This task', scopeDevice: 'Device history', allDevices: 'All devices', date: 'Date', allDates: 'All dates',
      search: 'Search commands, paths or sources', searchLabel: 'Search records', ai: 'AI analysis', aiOff: 'Local rules only · turning on uses the current model quota', aiSim: 'Simulated for new settled records · no real paid model call', aiOn: 'New settled redacted records only · current session model, extra tokens', aiUnavailable: 'AI analysis unavailable', aiWorking: 'Switching…',
      filters: 'Quick filters', all: 'All', focus: 'Focus', delete: 'Delete', modify: 'Modify', failure: 'Failure', includeUnknown: 'Include scripts with unknown internal impact', unconfirmed: 'Target unconfirmed',
      today: 'Today', rulesOff: 'Local rules only', loading: 'Loading SSH Trace…', loadingMore: 'Loading more…', loadMore: 'Load more', retry: 'Retry', empty: 'No matching records', emptyHint: 'Only managed ssh_exec calls or calls identified by observers appear here.',
      readFailed: 'History could not be read.', refreshError: 'Refresh failed; showing the last successful snapshot.', requestFailed: 'SSH Trace request failed', loadMoreFailed: 'Could not load more. Try again.', noMore: 'End of list',
      expand: 'Expand record', collapse: 'Collapse record', newRecords: 'new records', newFocus: 'focus', sinceUnread: 'Since last view:', amongFocus: 'of which focus', seeNewFocus: 'See new focus', exitDelta: 'Exit new focus', markRead: 'Mark read', viewingDelta: 'Showing newly attention-worthy items since your last view', markReadDone: 'View position saved', markReadFailed: 'Could not save view position.',
      statusRequested: 'Requested', statusDispatching: 'Dispatching', statusToolRunning: 'Tool running', statusAccepted: 'Running', statusWaitingExit: 'Awaiting exit status', statusDispatched: 'Dispatched', statusCompleted: 'Returned', statusFailed: 'Failed', statusTimeout: 'Timed out', statusCancelled: 'Cancelled', statusCancelledUnknown: 'Cancelled · remote unknown', statusUndispatched: 'Not dispatched', statusUnknown: 'Result unknown', statusDispatchUnknown: 'Dispatch unknown',
      tagQuery: 'Query', tagRun: 'Run', tagCreate: 'Possible create', tagModify: 'Suspected modify', tagDelete: 'Suspected delete', tagSystem: 'Possible system change', tagDevice: 'May affect device', internalUnknown: 'Internal impact unknown',
      result: 'Outcome', basis: 'Basis', source: 'Source', purpose: 'Purpose', risk: 'Risk', knownEffect: 'Known effect', technical: 'Technical details', aiBadge: 'AI analysis', simulated: 'Simulated result', real: 'Current session model',
      riskLow: 'Low risk', riskMedium: 'Medium risk', riskHigh: 'High risk', riskUnknown: 'Unknown', aiQueued: 'Queued', aiAnalyzing: 'Analysing', aiFailed: 'Analysis incomplete', aiSkipped: 'Not analysed', aiBasedOnOld: 'Based on an earlier receipt', aiGeneratedAt: 'Generated', aiWhy: 'Reason', aiUsageUnknown: 'No usage reported; showing call count only',
      detailCommand: 'Redacted command', detailTarget: 'Target', detailCwd: 'Working directory', detailSource: 'Source confidence', detailSession: 'Session', detailCall: 'Call identifier', detailRule: 'Rule version', detailExit: 'Exit / signal', detailDuration: 'Duration', detailSummary: 'Result summary', detailHost: 'Host result', detailSsh: 'SSH receipt', detailPhase: 'Record phase', detailMissing: 'Missing evidence', notObtained: 'Not obtained', none: 'None', truncated: 'truncated (too long)', redacted: 'sensitive fragment redacted', copyCall: 'Copy call identifier', copied: 'Copied', original: 'View original conversation', openSource: 'Open source session', sourceUnavailable: 'Source session unavailable', openFailed: 'Could not open source session', sourceNote: 'The host only supports opening the source session; use the call identifier and time to locate it.',
      localTime: 'Local time', channelDirect: 'SSH direct', channelNative: 'Native remote tool', channelExternal: 'External SSH candidate', channelPtc: 'PTC sub-call', confidenceLikely: 'likely · heuristic', confidenceHeuristic: 'heuristic', confidenceDirect: 'plugin executor receipt', confidenceNative: 'host exec-host', targetPending: 'Target unconfirmed', notSent: 'command not sent', unknownScript: 'unknown internal impact', trueWord: 'yes', falseWord: 'no',
      settings: 'Coverage & settings', close: 'Hide settings', coverageTitle: 'Coverage details', coverageDirect: 'Plugin ssh_exec', coverageNative: 'Native remote tools', coverageSub: 'Local subagents', coveragePtc: 'PTC nesting', coverageExt: 'External SSH', covConfigured: 'configured', covNotConfigured: 'not configured', covBest: 'best effort', covHeuristic: 'heuristic only', covGaps: 'Observer gaps', covNoGaps: 'No observer gaps reported', covStorage: 'Local store', covOpened: 'opened', covUnavailable: 'unavailable', covNativeUnavailable: 'Official remote exec-host is not mounted', covDegraded: 'Recording incomplete', covPending: 'pending writes', covLost: 'known lost', covHalted: 'Retries halted', retention: 'Local retention', days: 'days', maxRecords: 'terminal records max', stored: 'stored', omitted: 'omitted by retention', clearTitle: 'Clear history', clearHistory: 'Clear SSH Trace history…', clearHint: 'Only terminal SSH Trace plugin rows at confirmation time are cleared; active calls and other DSH data remain.', clearConfirm: 'Clear finished SSH Trace history? DSH conversations and other plugins stay unchanged.', clearYes: 'Clear now', cancel: 'Cancel', clearDone: 'Cleared {n} SSH Trace rows', clearFailed: 'Could not clear SSH Trace history.',
      devicesTitle: 'Device configuration (read-only)', devicesHint: 'Secrets are not displayed and configuration is not rewritten here.', devicesEmpty: 'No SSH device profiles are configured.', deviceCredential: 'Connection credential', credConfigured: 'configured', credNotConfigured: 'not configured or reference not resolved', deviceVerified: 'Last connection verification', neverVerified: 'No verified connection yet', verifiedAt: 'Verified at', fingerprint: 'Pinned host fingerprint', fingerprintFormat: 'Format: SHA-256 hexadecimal (64 hex digits). OpenSSH SHA256:Base64 is not this format.', devicePort: 'Port', deviceUser: 'Username', deviceId: 'Device ID',
      configGuide: 'Device configuration guidance', guide1: 'Maintain profiles in the DSH @local/dsh-ssh-trace plugin config. Each device needs a unique id, label, host, port, username and hostKeySha256.', guide2: 'Store passwords or keys in DSH credentials and reference names via passwordRef / privateKeyRef / passphraseRef. Do not put secrets in profiles, commands or this panel.', guide3: 'hostKeySha256 is a 64-digit hex SHA-256. Verify against an isolated fixture or an independently trusted host key; this panel never connects to devices.', guide4: 'Keep the same id when renaming a device. Existing records keep label snapshots. Duplicate ids are rejected. This settings UI is read-only.',
      aiSettings: 'AI analysis status', provider: 'Provider', model: 'Model', budget: 'Per-task call budget', callsUsed: 'calls used', maxPerTask: 'per-task cap', tokensKnown: 'Reported usage', inputTokens: 'input tokens', outputTokens: 'output tokens', aiRouteReason: 'Unavailable reason', aiScopeNote: 'Enabled per root task and inherited by attributable subagents; device history shares the current task switch. Off by default. Only new settled calls after enabling are eligible, at most once each.', aiPrivacyNote: 'Only necessary redacted fields are sent: command, rule basis, status, exit code and bounded result summary. No credentials or full output; no tools attached.', aiCostNote: 'Cost hint: at most {n} output tokens and {ms} ms per call. This is not a total spending cap. Real billing is determined by the model provider.',
      shown: 'Showing', of: '/', recordsUnit: 'records', recordedFooter: 'Host-provided events only; unobserved or unassignable operations remain gaps', unconfiguredFooter: 'no SSH device configured · observed calls only', addedBanner: 'new', seeAdded: 'See new',
      phaseRequested: 'requested', phaseDispatched: 'dispatched', phaseAccepted: 'accepted', phaseCompleted: 'completed', phaseFailed: 'failed', phaseUnknown: 'unknown', phaseTimeout: 'timeout', phaseCancelled: 'cancelled', phaseUndispatched: 'undispatched', noOutput: 'no output',
    }
    const dictionaries = { zh, en }
    function fill(s, vars) { return String(s).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) }

    function TraceIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'm4 5 7 7-7 7m9 0h7' }))
    }
    function SearchIcon() { return h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 2 }, h('circle', { cx: 10, cy: 10, r: 7 }), h('path', { d: 'm15 15 6 6' })) }

    const CSS = `
.ssh-tr-root{--tr-paper:var(--dsw-alias-bg-base);--tr-faint:var(--dsw-alias-bg-layer-1);--tr-thin:var(--dsw-alias-border-l1);--tr-ink:var(--dsw-alias-label-primary);--tr-hint:var(--dsw-alias-label-secondary);--tr-blue:var(--dsw-alias-brand-primary);--tr-red:var(--dsw-alias-state-error-primary);--tr-amber:var(--dsw-alias-state-warn-primary);container-type:inline-size;container-name:ssh-trace;height:100%;min-height:0;display:flex;flex-direction:column;background:var(--tr-paper);color:var(--tr-ink);font:13px/1.5 "Segoe UI","Microsoft YaHei",sans-serif;overflow:hidden}
.ssh-tr-root *{box-sizing:border-box}
.ssh-tr-root button,.ssh-tr-root select{cursor:pointer;font-family:inherit}
.ssh-tr-root button:disabled{cursor:default;opacity:.55}
.ssh-tr-root :is(button,select,input):focus-visible{outline:2px solid var(--tr-blue);outline-offset:1px}
.ssh-tr-tools{flex:none;padding:12px 14px 0;background:var(--tr-paper)}
.ssh-tr-top{display:flex;align-items:center;justify-content:space-between;gap:7px;flex-wrap:wrap}
.ssh-tr-brand{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:600;line-height:1.4}
.ssh-tr-root .ssh-tr-scope{font-family:inherit;font-size:13px;line-height:1.4;color:var(--tr-ink);background:var(--tr-faint);padding:5px 7px;border-radius:6px;border:0;max-width:100%;min-height:28px}
.ssh-tr-strip{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:12px;color:var(--tr-hint);margin:7px 0 10px;min-height:22px}
.ssh-tr-strip .date{margin-left:auto;font-variant-numeric:tabular-nums;white-space:nowrap}
.ssh-tr-strip select{font-family:inherit;font-size:12px;line-height:1.4;color:var(--tr-hint);background:var(--tr-faint);border-radius:6px;padding:3px 6px;border:0;max-width:100%}
.ssh-tr-strip .pending{border:0;background:transparent;color:var(--tr-amber);font-family:inherit;font-size:12px;line-height:1.4;padding:2px 4px;border-radius:5px}
.ssh-tr-strip .pending[aria-pressed=true]{background:var(--tr-faint);font-weight:600;outline:1px solid var(--tr-amber)}
.ssh-tr-searchrow{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.ssh-tr-find{display:flex;align-items:center;gap:8px;flex:1 1 130px;min-width:0;background:var(--tr-faint);padding:5px 9px;border-radius:7px;color:var(--tr-hint)}
.ssh-tr-find input{width:100%;border:0;background:transparent;color:var(--tr-ink);font-family:inherit;font-size:13px;line-height:1.5;min-width:0;padding:2px;outline-offset:2px}
.ssh-tr-find input::placeholder{color:var(--tr-hint);opacity:1}
.ssh-tr-ai{display:inline-flex;align-items:center;gap:6px;border:0;background:transparent;color:var(--tr-ink);font-size:12px;min-height:32px;padding:0 2px;white-space:nowrap}
.ssh-tr-track{pointer-events:none;display:inline-flex;align-items:center;width:32px;height:18px;border-radius:12px;background:var(--tr-hint);padding:3px;transition:background .15s ease;opacity:.62}
.ssh-tr-knob{display:block;width:12px;height:12px;border-radius:50%;background:var(--tr-paper);transition:transform .15s ease}
.ssh-tr-ai[aria-checked=true] .ssh-tr-track{background:var(--tr-blue);opacity:1}
.ssh-tr-ai[aria-checked=true] .ssh-tr-knob{transform:translateX(14px)}
.ssh-tr-ai[aria-disabled=true]{color:var(--tr-hint)}
.ssh-tr-hint{font-size:12px;line-height:1.5;padding:5px 0 2px;color:var(--tr-hint);overflow-wrap:anywhere}
.ssh-tr-hint.ai-on{color:var(--tr-blue)}
.ssh-tr-filters{display:flex;justify-content:space-between;align-items:stretch;gap:3px;padding-top:2px}
.ssh-tr-tab{appearance:none;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--tr-hint);font-size:12px;font-weight:500;padding:9px 3px;min-height:36px;white-space:nowrap;flex:0 1 auto;min-width:0}
.ssh-tr-tab[aria-pressed=true]{border-bottom-color:var(--tr-blue);color:var(--tr-blue);font-weight:600}
.ssh-tr-tab small{font-size:12px;font-variant-numeric:tabular-nums;margin-left:4px;font-weight:inherit}
.ssh-tr-tab:hover{color:var(--tr-ink)}
.ssh-tr-notice{margin:0;padding:7px 10px;border-top:1px solid var(--tr-thin);border-bottom:1px solid var(--tr-thin);background:var(--tr-faint);font-size:12px;color:var(--tr-ink);display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;flex:none}
.ssh-tr-notice .em{color:var(--tr-blue);font-weight:600}
.ssh-tr-notice button{border:0;background:transparent;color:var(--tr-blue);font-family:inherit;font-size:12px;line-height:1.5;padding:1px 2px;text-decoration:underline;text-underline-offset:2px}
.ssh-tr-notice .secondary{color:var(--tr-hint);margin-left:auto}
.ssh-tr-settings{flex:none;max-height:56%;overflow:auto;margin:0;padding:10px 14px 12px;border-top:1px solid var(--tr-thin);border-bottom:1px solid var(--tr-thin);background:var(--tr-faint);font-size:12px;color:var(--tr-hint);display:flex;flex-direction:column;gap:7px}
.ssh-tr-settings h3{margin:0;font-size:13px;color:var(--tr-ink);font-weight:600;display:flex;align-items:center;justify-content:space-between}
.ssh-tr-settings h4{margin:4px 0 0;font-size:12px;color:var(--tr-ink);font-weight:600}
.ssh-tr-settings p{margin:0;overflow-wrap:anywhere}
.ssh-tr-settings code{font-family:ui-monospace,Consolas,monospace;font-size:11px;overflow-wrap:anywhere}
.ssh-tr-kv{display:grid;grid-template-columns:minmax(90px,auto) minmax(0,1fr);gap:2px 10px;margin:0;font-size:12px}
.ssh-tr-kv dt{color:var(--tr-hint)}
.ssh-tr-kv dd{margin:0;overflow-wrap:anywhere;color:var(--tr-ink)}
.ssh-tr-close{border:0;background:transparent;color:var(--tr-hint);font-family:inherit;font-size:12px;padding:2px 4px;border-radius:4px}
.ssh-tr-close:hover{color:var(--tr-ink);background:var(--tr-paper)}
.ssh-tr-device-card{border:1px solid var(--tr-thin);border-radius:7px;padding:7px 8px;background:var(--tr-paper);display:flex;flex-direction:column;gap:4px;overflow-wrap:anywhere}
.ssh-tr-device-card strong{color:var(--tr-ink);font-weight:600}
.ssh-tr-btn{border:1px solid var(--tr-thin);background:var(--tr-paper);color:var(--tr-ink);border-radius:6px;padding:4px 9px;font-family:inherit;font-size:12px;line-height:1.45;min-height:26px}
.ssh-tr-btn:hover{filter:brightness(.97)}
.ssh-tr-btn.danger{color:var(--tr-red);border-color:var(--tr-red)}
.ssh-tr-btn.link{border:0;background:transparent;color:var(--tr-blue);padding:1px 2px;min-height:0;text-decoration:underline;text-underline-offset:2px}
.ssh-tr-row-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ssh-tr-confirm{border:1px solid var(--tr-red);border-radius:7px;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--tr-paper);color:var(--tr-ink)}
.ssh-tr-settings details{border-top:1px solid var(--tr-thin);padding-top:6px}
.ssh-tr-settings summary{cursor:pointer;color:var(--tr-ink);font-weight:600;padding:2px 0}
.ssh-tr-settings details p{padding-top:4px}
.ssh-tr-msg{color:var(--tr-ink);font-size:12px}
.ssh-tr-msg.err{color:var(--tr-red)}
.ssh-tr-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;background:var(--tr-paper)}
.ssh-tr-entry{border-top:1px solid var(--tr-thin);position:relative}
.ssh-tr-entry:first-child{border-top:0}
.ssh-tr-entry[data-kind=del]:before,.ssh-tr-entry[data-kind=bad]:before{content:"";position:absolute;left:0;top:10px;bottom:10px;width:3px;background:var(--tr-red);border-radius:2px;z-index:1}
.ssh-tr-line{display:block;width:100%;text-align:left;border:0;background:transparent;color:inherit;padding:var(--pad,10px) 14px;font:inherit}
.ssh-tr-line:hover,.ssh-tr-line[aria-expanded=true],.ssh-tr-entry[data-open=true]>.ssh-tr-line{background:var(--tr-faint)}
.ssh-tr-entry[data-open=true]{background:var(--tr-faint)}
.ssh-tr-meta{display:flex;align-items:center;flex-wrap:wrap;gap:3px 7px;font-size:12px;line-height:1.45;color:var(--tr-hint);font-variant-numeric:tabular-nums;min-width:0}
.ssh-tr-time{white-space:nowrap}
.ssh-tr-meta b{font-weight:600;color:var(--tr-hint)}
.ssh-tr-meta b.live{color:var(--tr-blue)}
.ssh-tr-meta b.mod{color:var(--tr-amber)}
.ssh-tr-meta b.bad{color:var(--tr-red)}
.ssh-tr-meta .ai-chip{color:var(--tr-blue);font-weight:600;white-space:nowrap}
.ssh-tr-meta .agent{color:var(--tr-hint);overflow-wrap:anywhere}
.ssh-tr-meta em{margin-left:auto;font-style:normal;white-space:nowrap;color:var(--tr-hint);padding-left:4px}
.ssh-tr-chev{display:inline-block;min-width:12px;text-align:center;color:var(--tr-hint);font-size:12px;line-height:1}
.ssh-tr-command{display:block;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font:var(--cmd,13px)/1.55 ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;color:var(--tr-ink);margin-top:3px;user-select:text}
.ssh-tr-info{padding:0 14px 12px;background:var(--tr-faint);font-size:13px;overflow-wrap:anywhere}
.ssh-tr-info-row{display:grid;grid-template-columns:64px minmax(0,1fr);gap:6px;padding:2px 0;line-height:1.55}
.ssh-tr-info-row>span:first-child{color:var(--tr-hint);font-size:12px}
.ssh-tr-info-row>span:last-child{color:var(--tr-ink);white-space:pre-wrap;user-select:text}
.ssh-tr-info-note{font-size:12px;color:var(--tr-hint);margin-top:4px}
.ssh-tr-info-actions{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:7px;align-items:center}
.ssh-tr-link{appearance:none;border:0;background:transparent;padding:1px 0;color:var(--tr-blue);font-family:inherit;font-size:12px;line-height:1.45;text-decoration:underline;text-underline-offset:2px}
.ssh-tr-link:disabled{color:var(--tr-hint);text-decoration:none}
.ssh-tr-copy-msg{font-size:12px;color:var(--tr-hint)}
.ssh-tr-ai-head{display:flex;align-items:center;flex-wrap:wrap;gap:4px 7px;color:var(--tr-blue);border-top:1px solid var(--tr-thin);padding-top:8px;margin:8px 0 4px;font-weight:600;font-size:13px}
.ssh-tr-ai-head .badge{font-weight:600}
.ssh-tr-ai-head .muted{font-weight:400;color:var(--tr-hint);font-size:12px}
.ssh-tr-ai-note{font-size:12px;color:var(--tr-hint);margin-top:4px;overflow-wrap:anywhere}
.ssh-tr-ai-footer{font-size:11px;color:var(--tr-hint);margin-top:5px;overflow-wrap:anywhere}
.ssh-tr-ai-message{font-size:12px;color:var(--tr-hint);padding:2px 0 1px}
.ssh-tr-tech{margin-top:7px;border-top:1px solid var(--tr-thin);padding-top:5px;font-size:12px}
.ssh-tr-tech summary{cursor:pointer;color:var(--tr-hint);font-weight:500}
.ssh-tr-tech-grid{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:2px 9px;margin:6px 0 0}
.ssh-tr-tech-grid dt{color:var(--tr-hint)}
.ssh-tr-tech-grid dd{margin:0;color:var(--tr-ink);overflow-wrap:anywhere;white-space:pre-wrap;user-select:text}
.ssh-tr-tech pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:11.5px/1.5 ui-monospace,Consolas,monospace;max-height:180px;overflow:auto;color:var(--tr-ink)}
.ssh-tr-empty{text-align:center;padding:32px 14px;color:var(--tr-hint);font-size:12px}
.ssh-tr-empty strong{display:block;color:var(--tr-ink);font-size:13px;font-weight:500;margin-bottom:4px}
.ssh-tr-empty.err strong{color:var(--tr-red)}
.ssh-tr-more{padding:10px 14px;display:flex;justify-content:center;color:var(--tr-hint);font-size:12px}
.ssh-tr-foot{border-top:1px solid var(--tr-thin);font-size:12px;line-height:1.5;padding:8px 14px;color:var(--tr-hint);display:flex;align-items:center;gap:4px 8px;flex:none;background:var(--tr-paper)}
.ssh-tr-foot .text{flex:1;min-width:0;overflow-wrap:anywhere}
.ssh-tr-foot .btn{border:0;background:transparent;padding:1px 2px;color:var(--tr-hint);font-family:inherit;font-size:12px;line-height:1.5;white-space:nowrap;text-decoration:underline;text-underline-offset:2px}
.ssh-tr-foot .btn:hover,.ssh-tr-foot .btn[aria-expanded=true]{color:var(--tr-blue)}
.ssh-tr-alert{font-size:12px;color:var(--tr-red);padding:4px 14px;overflow-wrap:anywhere;flex:none}
.ssh-tr-warn{color:var(--tr-amber)}
.ssh-tr-head-btn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 7px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--tr-hint);cursor:pointer;font-family:inherit;font-size:11px;line-height:1.4;white-space:nowrap}
.ssh-tr-pending{display:flex;justify-content:center;align-items:center;padding:5px 14px;background:var(--tr-faint);border-bottom:1px solid var(--tr-thin);color:var(--tr-blue);font-size:12px;flex:none}
.ssh-tr-pending button{border:1px solid var(--tr-blue);border-radius:999px;background:var(--tr-paper);color:var(--tr-blue);font-family:inherit;font-size:12px;line-height:1.4;padding:3px 12px}
.ssh-tr-head-btn:hover{background:var(--tr-faint);color:var(--tr-ink)}
@container ssh-trace (max-width:355px){.ssh-tr-tools{padding:10px 8px 0}.ssh-tr-tab{padding-left:1px;padding-right:1px;font-size:12px}.ssh-tr-tab small{margin-left:2px}.ssh-tr-line{padding-left:9px;padding-right:9px}.ssh-tr-info{padding-left:9px;padding-right:9px}.ssh-tr-meta{gap:3px 6px}.ssh-tr-foot{padding-left:9px;padding-right:9px}.ssh-tr-info-row{grid-template-columns:56px minmax(0,1fr);gap:4px}.ssh-tr-settings{padding-left:9px;padding-right:9px}}
@media(pointer:coarse){.ssh-tr-root .ssh-tr-scope,.ssh-tr-root .ssh-tr-btn,.ssh-tr-root .ssh-tr-tab,.ssh-tr-root .ssh-tr-line{min-height:44px}.ssh-tr-root input[type=search]{font-size:16px}}
@media(prefers-reduced-motion:reduce){.ssh-tr-root *,.ssh-tr-track,.ssh-tr-knob{transition:none!important;animation:none!important}}
`

    function fmtClock(iso) { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : [d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2, '0')).join(':') }
    function dateKey(iso) { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
    function formatDate(iso, t) {
      const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—'
      const m = d.getMonth()+1, da = d.getDate(); const now = new Date()
      const today = `${t('today')} · ${m} 月 ${da} 日`
      return d.getFullYear() === now.getFullYear() ? today : `${d.getFullYear()} 年 ${m} 月 ${da} 日`
    }
    function fmtMillis(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—'
      if (ms < 1000) return `${Math.round(ms)} ms`
      const s = ms / 1000
      return s < 60 ? `${s.toFixed(s < 10 ? 1 : 0).replace(/\.0$/, '')} s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`
    }
    function fmtDuration(r) {
      if (r.live?.active && typeof r.live.elapsedMs === 'number') return fmtMillis(r.live.elapsedMs)
      return typeof r.durationMs === 'number' ? fmtMillis(r.durationMs) : '—'
    }
    function joinClass(...a) { return a.filter(Boolean).join(' ') }

    const TAG_KEY = { query: 'tagQuery', run: 'tagRun', create: 'tagCreate', modify: 'tagModify', delete: 'tagDelete', system: 'tagSystem', device: 'tagDevice' }
    function tagText(r, t) { return t(TAG_KEY[r.primary] || 'tagRun') }
    function isCancelUnknown(r) { return r.phase === 'cancelled' && Boolean(r.acceptedAt || r.sshOutcome || r.startedAt) }

    /** Display state uses explicit phases and live executor ownership; stale `dispatched` never claims remote execution. */
    function statusView(r, t) {
      const active = Boolean(r.live?.active)
      const phase = r.phase
      if (phase === 'requested') return { text: t('statusRequested'), cls: '', key: 'requested', secondary: false }
      if (phase === 'dispatched') {
        if (r.origin === 'plugin-direct') {
          if (active && r.acceptedAt) return { text: t('statusAccepted'), cls: 'live', key: 'running', secondary: false }
          if (active) return { text: t('statusDispatching'), cls: 'live', key: 'dispatching', secondary: false }
          return { text: t('statusDispatched'), cls: '', key: 'dispatched', secondary: true }
        }
        if (active) return { text: t('statusToolRunning'), cls: 'live', key: 'tool-running', secondary: false }
        return { text: t('statusDispatched'), cls: '', key: 'dispatched', secondary: true }
      }
      if (phase === 'accepted') return { text: active ? t('statusAccepted') : t('statusWaitingExit'), cls: 'live', key: 'running', secondary: false }
      if (phase === 'failed') return { text: t('statusFailed'), cls: 'bad', key: 'failed', secondary: false }
      if (phase === 'timeout') return { text: t('statusTimeout'), cls: 'bad', key: 'timeout', secondary: false }
      if (phase === 'undispatched') return { text: t('statusUndispatched'), cls: '', key: 'undispatched', secondary: true }
      if (phase === 'cancelled') return isCancelUnknown(r) ? { text: t('statusCancelledUnknown'), cls: 'mod', key: 'cancelled-unknown', secondary: false } : { text: t('statusCancelled'), cls: '', key: 'cancelled', secondary: false }
      if (phase === 'unknown') return { text: r.errorCategory === 'dispatch-unknown' ? t('statusDispatchUnknown') : t('statusUnknown'), cls: 'mod', key: 'unknown', secondary: false }
      if (phase === 'completed') {
        const key = `tag_${r.primary || 'run'}`
        const cls = r.primary === 'delete' ? 'bad' : ['modify', 'system', 'device'].includes(r.primary) ? 'mod' : ''
        return { text: tagText(r, t), cls: r.origin === 'plugin-direct' ? cls : (cls === 'bad' ? 'bad' : cls || ''), key, secondary: false }
      }
      return { text: phase || '—', cls: '', key: 'other', secondary: false }
    }
    function sourceText(r, t) {
      const target = r.deviceLabel || (r.deviceId ? r.deviceId : t('targetPending'))
      if (r.origin === 'plugin-direct') return `${target} · ${t('channelDirect')} · ${t('confidenceDirect')}`
      if (r.origin === 'native-host') return `${target} · ${t('channelNative')} · ${t('confidenceNative')}`
      if (r.origin === 'ptc-observed') return `${t('channelPtc')} · ${r.toolName || 'tool'} · ${t('confidenceLikely')}`
      return `${t('channelExternal')} · ${r.toolName || 'tool'} · ${t('confidenceLikely')}`
    }
    function confidenceText(r, t) {
      if (r.confidence === 'direct') return t('confidenceDirect')
      if (r.confidence === 'native-host') return t('confidenceNative')
      if (r.confidence === 'heuristic') return t('confidenceHeuristic')
      return t('confidenceLikely')
    }
    function exitText(r, t) {
      const sig = typeof r.signal === 'string' && r.signal ? r.signal : ''
      if (typeof r.exitCode === 'number') return sig ? `${r.exitCode} / ${sig}` : String(r.exitCode)
      return sig ? `— / ${sig}` : t('notObtained')
    }
    function executionOutcome(r, t) {
      const rs = (r.resultSummary || '').trim()
      if (r.origin === 'plugin-direct' && r.phase === 'completed' && typeof r.exitCode === 'number') {
        if (!rs || new RegExp(`^exit\\s+${r.exitCode}$`).test(rs)) return r.exitCode === 0 ? `${t('statusCompleted')} 0 · ${t('noOutput')}` : `${t('statusCompleted')} ${r.exitCode}`
        const tail = rs.replace(/^exit\s+-?\d+\s*:\s*/, '')
        return `${t('statusCompleted')} ${r.exitCode} · ${tail}`
      }
      if (r.phase === 'failed') {
        if (rs) return rs.startsWith('exit') || rs.startsWith('SSH') || rs.startsWith('失败') ? rs : `${t('statusFailed')} · ${rs}`
        return typeof r.exitCode === 'number' ? `${t('statusFailed')} · exit ${r.exitCode}` : `${t('statusFailed')} · ${r.errorCategory || ''}`.trim()
      }
      if (rs) return rs
      if (r.phase === 'unknown') return r.errorCategory === 'dispatch-unknown' ? t('statusDispatchUnknown') : t('statusUnknown')
      if (r.phase === 'timeout') return t('statusTimeout')
      if (r.phase === 'cancelled') return isCancelUnknown(r) ? t('statusCancelledUnknown') : t('statusCancelled')
      if (r.phase === 'undispatched') return `${t('statusUndispatched')} · ${t('notSent')}`
      if (r.hostOutcome) return r.hostOutcome.isError ? `${t('statusFailed')} · ${r.hostOutcome.code || ''}` : t('statusCompleted')
      return stFallback(r, t)
    }
    function stFallback(r, t) { return statusView(r, t).text }
    function hostText(r, t) {
      const h = r.hostOutcome
      if (!h) return t('notObtained')
      return h.isError ? `${t('statusFailed')} · ${[h.code, h.message].filter(Boolean).join(' ')}` : t('statusCompleted')
    }
    function sshText(r, t) {
      const s = r.sshOutcome
      if (!s) return t('notObtained')
      return [s.state, typeof s.exitCode === 'number' ? `exit ${s.exitCode}` : null, s.signal || null].filter(x => x !== null).join(' · ')
    }
    function riskLabel(risk, t) { return risk === 'high' ? t('riskHigh') : risk === 'medium' ? t('riskMedium') : risk === 'low' ? t('riskLow') : t('riskUnknown') }
    function primaryGoodCoverage(v, t) { return v === 'available' ? t('covConfigured') : t('covNotConfigured') }

    const P12CSS = `
.p12-root{position:relative;--p12-blue:#2563eb}
.p12-root button:focus-visible,.p12-root select:focus-visible,.p12-root input:focus-visible,.p12-root summary:focus-visible{outline:2px solid var(--p12-blue);outline-offset:2px}
.p12-tools{flex:none;padding:12px 12px 0;background:var(--tr-paper)}
.p12-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.p12-brand{display:flex;align-items:center;gap:7px;font-size:16px;font-weight:650;letter-spacing:.1px}
.p12-scope{font-size:12px;color:var(--tr-ink);background:var(--tr-faint);border:1px solid var(--tr-thin);border-radius:7px;padding:4px 4px 4px 8px;max-width:150px}
.p12-searchrow{display:flex;align-items:center;gap:8px;margin-top:9px;min-width:0}
.p12-find{flex:1;min-width:0;height:34px;display:flex;align-items:center;gap:6px;padding:0 9px;border:1px solid var(--tr-thin);border-radius:8px;background:var(--tr-faint);color:var(--tr-hint)}
.p12-find input{flex:1;min-width:0;width:100%;border:0;outline:0;background:transparent;color:var(--tr-ink);font:inherit;font-size:13px;padding:0}
.p12-find input::placeholder{color:var(--tr-hint);opacity:.9}
.p12-ai{display:inline-flex;align-items:center;gap:6px;flex:none;border:0;background:transparent;color:var(--tr-ink);font-size:12px;font-weight:550;padding:3px 0 3px 2px;border-radius:7px}
.p12-track{display:inline-flex;align-items:center;width:34px;height:19px;border-radius:999px;background:color-mix(in srgb,var(--tr-hint) 45%,transparent);padding:2px;transition:background .16s}
.p12-knob{display:block;width:15px;height:15px;border-radius:50%;background:var(--tr-paper);box-shadow:0 1px 2px rgba(0,0,0,.2);transition:transform .16s}
.p12-ai[aria-checked=true] .p12-track{background:var(--p12-blue)}
.p12-ai[aria-checked=true] .p12-knob{transform:translateX(15px)}
.p12-ai[aria-disabled=true]{opacity:.55}
.p12-strip{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:5px;min-height:22px}
.p12-strip select{max-width:100%;border:1px solid var(--tr-thin);background:var(--tr-faint);color:var(--tr-ink);border-radius:6px;font-size:12px;padding:2px 6px}
.p12-target{font-size:12px;color:var(--tr-hint);overflow-wrap:anywhere}
.p12-unconf{border:1px solid color-mix(in srgb,var(--tr-amber) 40%,var(--tr-thin));background:transparent;color:var(--tr-amber);border-radius:999px;padding:1px 7px;font-size:11px}
.p12-unconf[aria-pressed=true]{background:color-mix(in srgb,var(--tr-amber) 15%,var(--tr-paper))}
.p12-hint{font-size:11.5px;line-height:1.55;color:var(--tr-hint);margin-top:4px;overflow-wrap:anywhere}
.p12-hint.ai-on{color:var(--p12-blue)}
.p12-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:9px}
.p12-card{min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border:1px solid var(--tr-thin);background:var(--tr-paper);color:var(--tr-ink);border-radius:10px;padding:7px 4px 6px;box-shadow:0 1px 2px rgba(0,0,0,.04);transition:background .12s,border-color .12s}
.p12-card[aria-pressed=true]{border-color:var(--p12-blue);background:color-mix(in srgb,var(--p12-blue) 10%,var(--tr-paper));box-shadow:0 0 0 1px color-mix(in srgb,var(--p12-blue) 35%,transparent)}
.p12-card-label{display:inline-flex;align-items:center;justify-content:center;gap:3px;font-size:12px;font-weight:500;white-space:nowrap;line-height:1.4}
.p12-card-icon{font-size:12px;line-height:1;opacity:.85}
.p12-card strong{font-size:22px;line-height:1.18;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.2px}
.p12-card[aria-pressed=true] strong,.p12-card[aria-pressed=true] .p12-card-label{color:var(--p12-blue)}
.p12-card[data-filter=delete] .p12-card-icon{color:var(--tr-red)}
.p12-card[data-filter=modify] .p12-card-icon{color:var(--p12-blue)}
.p12-card[data-filter=failure] .p12-card-icon{color:var(--tr-red)}
.p12-card[data-filter=focus] .p12-card-icon{color:var(--tr-amber)}
.p12-record-head{flex:none;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:7px 8px;padding:12px 12px 8px;background:var(--tr-paper)}
.p12-record-title{display:flex;align-items:center;gap:7px;min-width:0;font-size:13px}
.p12-record-title strong{font-weight:600}
.p12-count{color:var(--tr-hint);font-size:12px;white-space:nowrap}
.p12-more{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:7px;background:color-mix(in srgb,var(--p12-blue) 12%,var(--tr-paper));color:var(--p12-blue);font-size:18px;font-weight:700;letter-spacing:1px;line-height:1;width:30px;height:25px;padding:0 0 5px}
.p12-more[aria-expanded=true]{background:var(--p12-blue);color:var(--tr-paper)}
.p12-ranges{display:flex;align-items:center;flex-wrap:wrap;gap:2px;margin-left:auto}
.p12-range{border:0;background:transparent;color:var(--tr-hint);font-size:12px;border-radius:6px;padding:4px 7px;line-height:1.5;white-space:nowrap}
.p12-range:hover{background:var(--tr-faint);color:var(--tr-ink)}
.p12-range[aria-pressed=true]{background:var(--tr-ink);color:var(--tr-paper);font-weight:550}
.p12-export-menu{flex:none;margin:0 12px 9px;border:1px solid var(--tr-thin);background:var(--tr-paper);border-radius:11px;padding:6px 10px 8px;box-shadow:0 5px 16px rgba(0,0,0,.09)}
.p12-export-scope{display:flex;align-items:center;justify-content:space-between;gap:4px 8px;flex-wrap:wrap;padding:7px 2px 8px;border-bottom:1px solid var(--tr-thin);font-size:12px;color:var(--tr-hint);margin-bottom:4px}
.p12-export-scope span:first-child{font-weight:600;color:var(--tr-ink)}
.p12-export-scope span:last-child{font-size:11px}
.p12-export-item{display:flex;align-items:center;gap:8px;width:100%;border:0;border-radius:7px;background:transparent;color:var(--tr-ink);font-size:13px;line-height:1.45;padding:7px 6px;text-align:left}
.p12-export-item:hover:not(:disabled){background:var(--tr-faint)}
.p12-export-item span{display:inline-flex;justify-content:center;width:19px;font-size:14px;color:var(--tr-ink);flex:none}
.p12-export-item:disabled{opacity:.42}
.p12-caption{font-size:11.5px;line-height:1.65;color:var(--tr-hint);margin:4px 0;overflow-wrap:anywhere}
.p12-notice{flex:none;display:flex;align-items:center;flex-wrap:wrap;gap:5px 7px;margin:0 12px 7px;padding:7px 9px;border:1px solid color-mix(in srgb,var(--p12-blue) 28%,var(--tr-thin));border-radius:9px;background:color-mix(in srgb,var(--p12-blue) 7%,var(--tr-paper));font-size:12px;line-height:1.5;overflow-wrap:anywhere}
.p12-notice>span{flex:1;min-width:120px}
.p12-pending{flex:none;display:flex;justify-content:center;padding:4px 12px 6px;background:var(--tr-paper)}
.p12-pending button{border:1px solid color-mix(in srgb,var(--p12-blue) 45%,var(--tr-thin));border-radius:999px;background:color-mix(in srgb,var(--p12-blue) 9%,var(--tr-paper));color:var(--p12-blue);font-size:12px;padding:3px 12px}
.p12-alert{flex:none;margin:0 12px 7px;padding:6px 9px;border-radius:8px;font-size:12px;line-height:1.5;overflow-wrap:anywhere;color:var(--tr-red);background:color-mix(in srgb,var(--tr-red) 7%,var(--tr-paper));border:1px solid color-mix(in srgb,var(--tr-red) 22%,var(--tr-thin))}
.p12-alert.info{color:var(--tr-hint);background:var(--tr-faint);border-color:var(--tr-thin)}
.p12-alert.p12-overflow{color:var(--tr-amber);background:color-mix(in srgb,var(--tr-amber) 7%,var(--tr-paper));border-color:color-mix(in srgb,var(--tr-amber) 24%,var(--tr-thin))}
.p12-alert .p12-link{margin-left:6px}
.p12-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:0 12px 12px;overscroll-behavior:contain;scrollbar-gutter:stable}
.p12-entry{position:relative;margin:0 0 8px;border:1px solid var(--tr-thin);border-radius:11px;background:var(--tr-paper);box-shadow:0 1px 3px rgba(0,0,0,.045);overflow:hidden;scroll-margin-top:8px}
.p12-entry::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:#A9C8FB;pointer-events:none}
.p12-entry[data-kind=query]::before{background:#A9C8FB}.p12-entry[data-kind=modify]::before{background:#527FE2}.p12-entry[data-kind=device]::before{background:#EDB558}.p12-entry[data-kind=delete]::before{background:#F08D98}
.p12-purpose{display:block;margin-top:2px;font-size:11px;line-height:1.45;color:var(--tr-hint);overflow-wrap:anywhere}
.p12-entry[data-open=true]{background:var(--tr-faint);border-color:color-mix(in srgb,var(--p12-blue) 35%,var(--tr-thin))}
.p12-line{display:flex;flex-direction:column;gap:5px;width:100%;border:0;background:transparent;color:var(--tr-ink);text-align:left;padding:10px 11px 11px 13px;cursor:pointer}
.p12-line:hover{background:color-mix(in srgb,var(--tr-faint) 55%,transparent)}
.p12-meta{display:flex;align-items:center;gap:6px;min-width:0;width:100%;overflow:hidden;line-height:1.45;font-size:12px}
.p12-time{font-variant-numeric:tabular-nums;color:var(--tr-hint);font-size:11.5px;white-space:nowrap;flex:none;letter-spacing:-.1px}
.p12-cat{font-weight:550;white-space:nowrap;display:inline-flex;align-items:center;gap:2px;flex:none}
.p12-cat.cat-delete{color:#B4273B;font-weight:700}.p12-cat.cat-modify{color:#255CC5;font-weight:700}.p12-cat.cat-device{color:#95530A}.p12-cat.cat-query{color:#526984;font-weight:500}
.p12-state{white-space:nowrap;flex:none;color:var(--tr-hint);font-weight:500}.p12-state.ok{color:#23864A}.p12-state.fail{color:#C93745}.p12-state.unknown{color:#B56A00}.p12-state.neutral{color:var(--tr-hint)}
.p12-unread{display:inline-block;width:7px;height:7px;border-radius:50%;background:#2563EB;flex:none}
.p12-state.bad{color:var(--tr-red)}
.p12-state.live{color:var(--p12-blue)}
.p12-state.mod{color:var(--tr-amber)}
.p12-origin{color:var(--tr-hint);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
.p12-ai-chip{color:var(--p12-blue);background:color-mix(in srgb,var(--p12-blue) 10%,var(--tr-paper));border-radius:999px;padding:0 5px;font-size:10.5px;white-space:nowrap;flex:none}
.p12-spacer{flex:1;min-width:2px}
.p12-duration{color:var(--tr-hint);font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums;flex:none}
.p12-chev{font-size:12px;color:var(--tr-hint);width:10px;text-align:center;flex:none}
.p12-command{display:block;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font:12.5px/1.6 ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;color:var(--tr-ink);max-width:100%;user-select:text}
.p12-detail{min-width:0;border-top:1px solid var(--tr-thin);padding:9px 10px 11px 12px;background:var(--tr-paper)}
.p12-detail-grid{display:grid;grid-template-columns:minmax(0,47fr) minmax(0,53fr);gap:7px;align-items:stretch;min-width:0}
.p12-detail-grid.receipt-only{grid-template-columns:minmax(0,1fr)}
.p12-receipt{min-width:0;padding:9px 10px;border:1px solid var(--tr-thin);border-radius:9px;background:var(--tr-faint)}
.p12-receipt-kicker{display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600;color:var(--tr-hint);line-height:1.4}
.p12-receipt-result{margin:3px 0 6px;font-size:13px;font-weight:650;line-height:1.55;color:var(--tr-ink);overflow-wrap:anywhere}
.p12-fact-list{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:2px 8px;margin:0;font-size:11.5px;line-height:1.6}
.p12-fact-list dt{color:var(--tr-hint);white-space:nowrap}
.p12-fact-list dd{margin:0;min-width:0;color:var(--tr-ink);overflow-wrap:anywhere}
.p12-receipt-note{margin-top:5px;font-size:11px;line-height:1.55;color:var(--tr-amber);overflow-wrap:anywhere}
.p12-inline-actions{display:flex;align-items:center;flex-wrap:wrap;gap:3px 5px;margin-top:6px}
.p12-link{border:0;background:transparent;color:var(--p12-blue);font-size:11.5px;line-height:1.5;padding:2px 3px;border-radius:4px;text-align:left}
.p12-link:hover:not(:disabled){background:color-mix(in srgb,var(--p12-blue) 9%,transparent)}
.p12-link.strong{font-weight:600}
.p12-link:disabled{color:var(--tr-hint);opacity:.6}
.p12-msg{font-size:11px;color:var(--tr-hint)}
.p12-msg.bad{color:var(--tr-red)}
.p12-ai-card{min-width:0;display:flex;flex-direction:column;gap:4px;padding:9px 10px;border-radius:9px;border:1px solid color-mix(in srgb,var(--p12-blue) 28%,var(--tr-thin));background:color-mix(in srgb,var(--p12-blue) 7%,var(--tr-paper))}
.p12-ai-top{display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap}
.p12-ai-name{font-size:11.5px;font-weight:650;color:var(--p12-blue);letter-spacing:.15px}
.p12-risk{font-size:10.5px;line-height:1.3;border-radius:5px;padding:2px 5px;white-space:nowrap;font-weight:550}
.p12-risk.risk-medium{color:var(--tr-amber);background:color-mix(in srgb,var(--tr-amber) 14%,var(--tr-paper))}
.p12-risk.risk-high{color:var(--tr-red);background:color-mix(in srgb,var(--tr-red) 12%,var(--tr-paper))}
.p12-risk.risk-low{color:var(--p12-blue);background:color-mix(in srgb,var(--p12-blue) 11%,var(--tr-paper))}
.p12-risk.risk-unknown{color:var(--tr-hint);background:var(--tr-faint)}
.p12-ai-purpose{font-size:12.5px;font-weight:650;line-height:1.5;color:var(--tr-ink);overflow-wrap:anywhere}
.p12-ai-rationale{font-size:11.5px;line-height:1.55;color:var(--tr-ink);overflow-wrap:anywhere}
.p12-ai-effect{margin-top:1px;padding-top:5px;border-top:1px solid color-mix(in srgb,var(--p12-blue) 20%,var(--tr-thin));font-size:11.5px;line-height:1.5;color:var(--p12-blue);overflow-wrap:anywhere}
.p12-ai-foot{margin-top:auto;padding-top:3px;font-size:10.5px;line-height:1.55;color:var(--tr-hint);overflow-wrap:anywhere}
.p12-ai-note{margin-top:6px;padding:4px 7px;border-radius:6px;background:var(--tr-faint);color:var(--tr-hint);font-size:11px;line-height:1.5;overflow-wrap:anywhere}
.p12-history{margin-top:7px;border-top:1px solid var(--tr-thin);padding-top:6px}
.p12-history-btn{border:0;background:transparent;color:var(--tr-hint);font-size:11.5px;padding:2px 3px}
.p12-history-btn[aria-expanded=true]{color:var(--p12-blue)}
.p12-history-body{margin-top:5px}
.p12-tech{margin-top:9px;border-top:1px solid var(--tr-thin);padding-top:6px;font-size:11.5px}
.p12-tech summary{cursor:pointer;color:var(--tr-hint);font-weight:500;line-height:1.6}
.p12-tech-grid{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:2px 8px;margin:6px 0 0}
.p12-tech-grid dt{color:var(--tr-hint)}
.p12-tech-grid dd{margin:0;min-width:0;overflow-wrap:anywhere;white-space:pre-wrap;user-select:text}
.p12-tech pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:11.5px/1.55 ui-monospace,Consolas,monospace;max-height:180px;overflow:auto;color:var(--tr-ink)}
.p12-live-note{font-size:10.5px;line-height:1.55;color:var(--tr-hint);margin-top:6px;overflow-wrap:anywhere}
.p12-empty{text-align:center;padding:30px 12px;color:var(--tr-hint);font-size:12px;line-height:1.7}
.p13-op-content{display:flex;gap:7px;align-items:baseline;min-width:0;flex:1}.p13-op-action{flex:none;color:var(--tr-blue);font-size:12px}.p13-op-preview{color:var(--tr-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.p13-op-row .p12-meta{flex:none}.p13-op-row .p12-line{flex-wrap:wrap;align-items:center}.p13-step-command{margin:0 0 8px;padding:7px 9px;border:1px solid var(--tr-thin);border-radius:7px;background:var(--tr-faint);color:var(--tr-ink);font:12px/1.55 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.p12-tech[open] .p13-step-command,.p12-tech pre{display:block;-webkit-line-clamp:unset;overflow:visible}.p13-types{display:flex;gap:4px;flex-wrap:wrap;margin:5px 0}.p13-type{font:inherit;font-size:11px;border:1px solid var(--tr-thin);border-radius:6px;padding:2px 7px;background:transparent;color:var(--tr-hint)}.p13-type[aria-pressed=true]{color:var(--tr-blue);border-color:var(--tr-blue);background:var(--tr-faint)}
.p13-hosts{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px;align-items:center}.p13-host,.p13-follow{font:inherit;font-size:11px;line-height:1.35;border:1px solid var(--tr-thin);border-radius:99px;background:transparent;color:var(--tr-ink);padding:3px 8px;cursor:pointer;max-width:100%;overflow-wrap:anywhere}.p13-host[aria-pressed=true],.p13-follow[aria-pressed=true]{background:var(--tr-faint);border-color:var(--tr-blue,var(--tr-thin));color:var(--tr-blue,var(--tr-ink))}.p13-host.more{color:var(--tr-hint)}.p13-follow{margin-left:auto}.p13-turns{display:grid;gap:5px;margin:7px 0 3px}.p13-turn{display:flex;flex-wrap:wrap;gap:4px 10px;justify-content:space-between;text-align:left;width:100%;font:inherit;color:var(--tr-ink);background:var(--tr-faint);border:1px solid var(--tr-thin);border-radius:8px;padding:6px 8px;cursor:pointer}.p13-turn-main{display:flex;flex-wrap:wrap;gap:3px 8px;font-size:11px}.p13-turn-main strong{font-weight:600}.p13-turn-main span,.p13-turn-stat{font-size:11px;color:var(--tr-hint)}
.p12-empty strong{display:block;color:var(--tr-ink);font-size:13px;font-weight:550;margin-bottom:3px}
.p12-more-row{display:flex;justify-content:center;align-items:center;padding:8px 0 3px;color:var(--tr-hint);font-size:12px}
.p12-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;border:1px solid var(--tr-thin);border-radius:7px;background:var(--tr-paper);color:var(--tr-ink);font-size:12px;line-height:1.45;padding:5px 9px;min-height:29px}
.p12-btn:hover:not(:disabled){background:var(--tr-faint)}
.p12-btn.primary{background:var(--p12-blue);border-color:var(--p12-blue);color:var(--tr-paper);font-weight:550}
.p12-btn.danger{color:var(--tr-red);border-color:color-mix(in srgb,var(--tr-red) 35%,var(--tr-thin))}
.p12-btn:disabled{opacity:.5}
.p12-picker{border:1px solid var(--tr-thin);border-radius:12px;background:var(--tr-paper);padding:10px;box-shadow:0 1px 3px rgba(0,0,0,.04)}
.p12-pick-sides{display:flex;align-items:stretch;gap:7px}
.p12-side{flex:1;min-width:0;display:flex;align-items:center;justify-content:space-between;gap:3px;border:1px solid var(--tr-thin);border-radius:8px;background:var(--tr-paper);color:var(--tr-ink);padding:8px 8px;font-size:12px;line-height:1.45}
.p12-side span{color:var(--tr-hint);font-size:11px;white-space:nowrap}
.p12-side strong{font-size:12px;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
.p12-side[aria-pressed=true]{border-color:var(--p12-blue);background:color-mix(in srgb,var(--p12-blue) 7%,var(--tr-paper));box-shadow:0 0 0 1px var(--p12-blue)}
.p12-side[aria-pressed=true] span,.p12-side[aria-pressed=true] strong{color:var(--p12-blue)}
.p12-cal{margin-top:8px}
.p12-cal-head{display:flex;align-items:center;justify-content:space-between;padding:2px 2px 5px;font-size:13px}
.p12-cal-head strong{font-weight:600}
.p12-nav{width:29px;height:27px;border:0;border-radius:7px;background:var(--tr-faint);color:var(--tr-ink);font-size:19px;line-height:1;display:inline-flex;align-items:center;justify-content:center}
.p12-nav:disabled{opacity:.3}
.p12-week,.p12-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;text-align:center}
.p12-week{font-size:11px;color:var(--tr-hint);margin-bottom:4px}
.p12-day{height:32px;min-width:0;border:1px solid var(--tr-thin);border-radius:8px;background:var(--tr-paper);color:var(--tr-ink);font-size:12px;font-variant-numeric:tabular-nums;padding:0}
.p12-day:hover:not(:disabled):not([aria-pressed=true]){background:var(--tr-faint)}
.p12-day.blank{border-color:transparent;background:transparent;pointer-events:none}
.p12-day.range{background:color-mix(in srgb,var(--p12-blue) 10%,var(--tr-paper));border-color:color-mix(in srgb,var(--p12-blue) 20%,var(--tr-thin))}
.p12-day.sel{background:var(--p12-blue);border-color:var(--p12-blue);color:#fff;font-weight:650}
.p12-day:disabled{opacity:.28;background:var(--tr-faint);color:var(--tr-hint);cursor:default}
.p12-hours-head{display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;margin-top:9px;font-size:12px}
.p12-hours-head span{font-size:10.5px;color:var(--tr-hint)}
.p12-hours{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin-top:6px}
.p12-hour{height:29px;min-width:0;border:1px solid var(--tr-thin);border-radius:7px;background:var(--tr-paper);color:var(--tr-ink);font-size:12px;font-variant-numeric:tabular-nums;padding:0}
.p12-hour:hover:not(:disabled):not([aria-pressed=true]){background:var(--tr-faint)}
.p12-hour[aria-pressed=true]{background:var(--p12-blue);border-color:var(--p12-blue);color:#fff;font-weight:650}
.p12-hour:disabled{opacity:.28;background:var(--tr-faint);cursor:default}
.p12-draft-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:7px;margin-top:10px;padding-top:8px;border-top:1px solid var(--tr-thin)}
.p12-duration-note{font-size:11.5px;color:var(--tr-hint);flex:1;min-width:140px;overflow-wrap:anywhere}
.p12-draft-foot .p12-inline-actions{margin-top:0;flex-wrap:nowrap}
.p12-settings{padding:2px 0 12px;font-size:12px}
.p12-settings-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.p12-settings h3{margin:0;font-size:15px;font-weight:650}
.p12-settings h4{margin:15px 0 4px;font-size:12.5px;font-weight:650;color:var(--tr-ink)}
.p12-settings p{margin:4px 0}
.p12-settings-msg{padding:6px 8px;border-radius:7px;background:var(--tr-faint);color:var(--p12-blue);margin:5px 0;line-height:1.55;overflow-wrap:anywhere}
.p12-settings-msg.bad{color:var(--tr-red);background:color-mix(in srgb,var(--tr-red) 8%,var(--tr-paper))}
.p12-retention-opts{display:flex;gap:5px;flex-wrap:wrap;margin:6px 0}
.p12-seg{border:1px solid var(--tr-thin);border-radius:7px;background:var(--tr-paper);color:var(--tr-ink);font-size:12px;padding:5px 8px}
.p12-seg[aria-pressed=true]{border-color:var(--p12-blue);background:color-mix(in srgb,var(--p12-blue) 10%,var(--tr-paper));color:var(--p12-blue);font-weight:600}
.p12-ret-summary{font-size:12px;line-height:1.6;margin:4px 0;color:var(--tr-ink);overflow-wrap:anywhere}
.p12-ret-confirm{margin:7px 0;padding:8px 9px;border:1px solid color-mix(in srgb,var(--tr-amber) 40%,var(--tr-thin));border-radius:8px;background:color-mix(in srgb,var(--tr-amber) 7%,var(--tr-paper));font-size:12px;line-height:1.6;overflow-wrap:anywhere}
.p12-ret-confirm strong{display:block;color:var(--tr-ink)}
.p12-check{display:flex;align-items:flex-start;gap:6px;font-size:11.5px;line-height:1.55;margin:8px 0;color:var(--tr-ink)}
.p12-check input{margin-top:3px;flex:none}
.p12-hq-switch{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--tr-thin);border-radius:8px;background:var(--tr-paper);color:var(--tr-ink);font-size:12px;padding:5px 8px}
.p12-hq-track{display:inline-flex;align-items:center;width:30px;height:17px;border-radius:999px;background:color-mix(in srgb,var(--tr-hint) 45%,transparent);padding:2px}
.p12-hq-track span{display:block;width:13px;height:13px;border-radius:50%;background:var(--tr-paper);transition:transform .16s}
.p12-hq-switch[aria-checked=true] .p12-hq-track{background:var(--p12-blue)}
.p12-hq-switch[aria-checked=true] .p12-hq-track span{transform:translateX(13px)}
.p12-kv{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:3px 9px;margin:5px 0;font-size:11.5px;line-height:1.65}
.p12-kv dt{color:var(--tr-hint);white-space:nowrap}
.p12-kv dd{margin:0;min-width:0;overflow-wrap:anywhere;user-select:text}
.p12-device{padding:7px 8px;border:1px solid var(--tr-thin);border-radius:8px;margin:5px 0;background:var(--tr-faint);font-size:11.5px;line-height:1.65;overflow-wrap:anywhere}
.p12-device strong{display:block;color:var(--tr-ink);font-size:12px}
.p12-guide{font-size:11.5px;line-height:1.65;color:var(--tr-hint);margin-top:6px}
.p12-guide summary{cursor:pointer;color:var(--p12-blue)}
.p12-foot{flex:none;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:3px 8px;border-top:1px solid var(--tr-thin);padding:7px 12px 8px;font-size:11px;line-height:1.55;color:var(--tr-hint);background:var(--tr-paper)}
.p12-foot.warn{color:var(--tr-amber)}
.p12-foot-text{flex:1;min-width:150px;overflow-wrap:anywhere}
.p12-gap{font-weight:500}
.p12-foot-btn{flex:none;border:0;background:transparent;padding:1px 2px;color:var(--p12-blue);font-size:11px;line-height:1.6;border-radius:4px}
.p12-foot-btn:hover{background:var(--tr-faint)}
@container ssh-trace (max-width:439px){
  .p12-tools{padding:10px 9px 0}
  .p12-record-head{padding:10px 9px 7px}
  .p12-scroll{padding:0 9px 10px}
  .p12-export-menu,.p12-notice,.p12-alert{margin-left:9px;margin-right:9px}
  .p12-detail-grid{grid-template-columns:minmax(0,1fr)}
  .p12-detail{padding:9px 10px 10px 11px}
  .p12-origin{display:none}
  .p12-card{padding:6px 3px 5px;border-radius:9px}
  .p12-card-label{font-size:11px;gap:2px}
  .p12-card strong{font-size:21px}
  .p12-picker{padding:9px}
  .p12-side{padding:7px 7px}
  .p12-side strong{font-size:11.5px}
  .p12-foot{padding-left:9px;padding-right:9px}
}
@container ssh-trace (max-width:339px){
  .p12-searchrow{gap:5px}
  .p12-ai-label{font-size:11px}
  .p12-card-icon{display:none}
  .p12-card-label{font-size:10.5px}
  .p12-ai-chip{display:none}
  .p12-command{font-size:12px}
  .p12-meta{gap:4px}
  .p12-side{padding:6px 5px;gap:2px}
  .p12-side strong{font-size:11px}
  .p12-days,.p12-hours{gap:3px}
  .p12-day{height:30px;font-size:11.5px}
  .p12-hour{height:28px;font-size:11.5px}
}
@container ssh-trace (min-width:530px){
  .p12-tools{padding:16px 20px 0}
  .p12-brand{font-size:17px}
  .p12-record-head{padding:15px 20px 10px}
  .p12-scroll{padding:0 20px 16px}
  .p12-export-menu,.p12-notice,.p12-alert,.p12-pending{margin-left:20px;margin-right:20px}
  .p12-cards{gap:9px;margin-top:11px}
  .p12-card{padding:10px 8px 9px;border-radius:12px}
  .p12-card-label{font-size:13px;gap:4px}
  .p12-card strong{font-size:24px}
  .p12-line{padding:12px 14px 13px 16px}
  .p12-command{font-size:13.5px}
  .p12-detail{padding:12px 14px 14px 16px}
  .p12-receipt,.p12-ai-card{padding:11px 12px}
  .p12-foot{padding-left:20px;padding-right:20px}
}
@container ssh-trace (max-height:620px){
  .p12-tools{padding-top:8px}
  .p12-cards{margin-top:6px}
  .p12-card{padding-top:4px;padding-bottom:4px}
  .p12-card strong{font-size:19px}
  .p12-record-head{padding-top:7px;padding-bottom:5px}
}
@media(pointer:coarse){.p12-root .p12-btn,.p12-root .p12-range,.p12-root .p12-more,.p12-root .p12-link,.p12-root .p12-day,.p12-root .p12-hour,.p12-root .p12-nav,.p12-root .p12-side{min-height:44px}}
@media(prefers-color-scheme:dark){.p12-root{--p12-blue:#60a5fa}.p12-entry[data-kind=query]::before{background:#7FA9EE}.p12-entry[data-kind=modify]::before{background:#6F9EFF}.p12-entry[data-kind=device]::before{background:#F0B85E}.p12-entry[data-kind=delete]::before{background:#F28B96}.p12-cat.cat-query{color:#A7BDD7}.p12-cat.cat-modify{color:#82AEFF}.p12-cat.cat-device{color:#F0B85E}.p12-cat.cat-delete{color:#FF93A0}.p12-state.ok{color:#62D997}.p12-state.fail{color:#FF8793}.p12-state.unknown{color:#FFC56E}.p12-unread{background:#70A8FF}}
@media(prefers-reduced-motion:reduce){.p12-root *,.p12-track,.p12-knob,.p12-hq-track span{transition:none!important;animation:none!important}}
`

    const P121CSS = `
.p121-help-btn{display:inline-flex;align-items:center;justify-content:center;width:23px;height:23px;margin-left:7px;border:1px solid var(--tr-thin);border-radius:50%;background:var(--tr-faint);color:var(--tr-ink);font-size:13px;font-weight:650;line-height:1;padding:0}
.p121-help-btn:hover{background:color-mix(in srgb,var(--p12-blue) 12%,var(--tr-paper));color:var(--p12-blue)}
.p12-brand{justify-content:flex-start}
.p12-scope{margin-left:auto}
.p121-first{flex:none;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px 8px;margin:5px 12px 0;padding:6px 9px;border:1px solid color-mix(in srgb,var(--p12-blue) 28%,var(--tr-thin));border-radius:8px;background:color-mix(in srgb,var(--p12-blue) 7%,var(--tr-paper));font-size:12px;line-height:1.55}
.p121-first .acts{display:flex;gap:4px;flex:none}.p121-first button{border:0;background:transparent;color:var(--p12-blue);font-size:11.5px;border-radius:5px;padding:3px 6px}.p121-first button:hover{background:color-mix(in srgb,var(--p12-blue) 12%,transparent)}
.p121-overlay{position:absolute;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(20,27,42,.38)}
.p121-dialog{width:min(620px,100%);max-height:100%;display:flex;flex-direction:column;border:1px solid var(--tr-thin);border-radius:14px;background:var(--tr-paper);color:var(--tr-ink);box-shadow:0 12px 38px rgba(0,0,0,.25);overflow:hidden}
.p121-dialog-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-bottom:1px solid var(--tr-thin);background:var(--tr-paper);position:sticky;top:0;z-index:2}
.p121-dialog-head h2{margin:0;font-size:16px;font-weight:650}.p121-dialog-head button{width:30px;height:30px;border:1px solid var(--tr-thin);border-radius:8px;background:var(--tr-paper);color:var(--tr-ink);font-size:20px;line-height:1}
.p121-dialog-body{padding:4px 14px 16px;overflow-y:auto;font-size:12.5px;line-height:1.65;overscroll-behavior:contain}
.p121-dialog-body h3{font-size:12px;color:var(--p12-blue);letter-spacing:.35px;margin:14px 0 6px;padding-bottom:5px;border-bottom:1px solid var(--tr-thin)}
.p121-legend{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:7px 12px;align-items:center}.p121-legend i{display:inline-block;width:5px;height:26px;border-radius:3px;vertical-align:middle;margin-right:8px}.p121-legend b{font-weight:650}.p121-legend small{display:block;color:var(--tr-hint);margin-left:13px}
.p121-res{display:flex;flex-wrap:wrap;gap:7px 14px;margin-bottom:5px}.p121-res .ok{color:#23864A}.p121-res .fail{color:#C93745}.p121-res .unknown{color:#B56A00}.p121-inline-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#2563EB;margin-right:6px}
.p121-dialog details{border-top:1px solid var(--tr-thin);padding:7px 0}.p121-dialog summary{cursor:pointer;font-weight:600;color:var(--tr-ink)}.p121-dialog details p{margin:5px 0 2px;color:var(--tr-hint)}
.p121-cq{color:#526984}.p121-cm{color:#255CC5}.p121-cd{color:#95530A}.p121-cx{color:#B4273B}@media(prefers-color-scheme:dark){.p121-dialog .ok,.p121-res .ok{color:#62D997}.p121-res .fail{color:#FF8793}.p121-res .unknown{color:#FFC56E}.p121-legend i.q{background:#7FA9EE}.p121-legend i.m{background:#6F9EFF}.p121-legend i.d{background:#F0B85E}.p121-legend i.x{background:#E98794}.p121-cq{color:#B8CCE6}.p121-cm{color:#8CB6FF}.p121-cd{color:#F5C06A}.p121-cx{color:#FF9EAA}}
.p121-legend i.q{background:#A9C8FB}.p121-legend i.m{background:#527FE2}.p121-legend i.d{background:#EDB558}.p121-legend i.x{background:#F08D98}
`
    const P10CSS = `
.p13-round-head{display:flex;align-items:center;gap:6px;width:100%;min-width:0;box-sizing:border-box;border:1px solid var(--tr-thin);border-radius:9px;background:var(--tr-faint);color:var(--tr-ink);padding:7px 9px;margin:7px 0 5px;text-align:left;font:inherit;cursor:pointer}
.p13-round-head[aria-expanded="true"]{background:color-mix(in srgb,var(--p12-blue) 8%,var(--tr-paper))}
.p13-round-head:focus-visible{outline:2px solid var(--p12-blue);outline-offset:2px}
.p13-round-chev{flex:none;width:11px;text-align:center;color:var(--p12-blue);font-size:15px;line-height:1}
.p13-round-name{display:flex;align-items:center;gap:0;flex:1;min-width:0;white-space:nowrap;font-size:12px}
.p13-round-name b{flex:none}.p13-round-host{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.p13-round-live{flex:none;margin-left:6px;padding:1px 5px;border-radius:5px;background:rgba(37,99,235,.12);color:var(--p12-blue);font-style:normal;font-size:10px}
.p13-round-count{flex:none;white-space:nowrap;color:var(--tr-hint);font-size:11px}
.p13-round-body{border-left:2px solid color-mix(in srgb,var(--p12-blue) 35%,var(--tr-thin));padding-left:7px;margin:0 0 8px 5px;min-width:0}
.p13-round-ai{margin:0 0 6px;padding:5px 8px;border:1px solid var(--tr-thin);border-radius:7px;background:var(--tr-paper);font-size:11.5px;line-height:1.5;color:var(--tr-ink)}
.p13-round-ai summary{display:flex;align-items:flex-start;gap:7px;cursor:pointer;list-style:none;outline:none}
.p13-round-ai summary::-webkit-details-marker{display:none}
.p13-round-ai summary b{flex:none;color:var(--p12-blue);font-size:11px;line-height:1.6}
.p13-round-ai p,.p13-ai-multi p{margin:5px 0 2px;color:var(--tr-ink);font-size:11.5px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.p13-ai-clamp{flex:1;min-width:0;color:var(--tr-hint);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.p13-round-ai[open] .p13-ai-clamp{display:none}
.p13-ai-multi{margin:0 0 6px;padding:5px 8px;border:1px solid var(--tr-thin);border-radius:7px;font-size:11.5px;line-height:1.5;color:var(--tr-ink)}
.p13-ai-multi>b{display:block;color:var(--p12-blue);font-size:11px;margin-bottom:2px}
.p13-ai-multi details{border-top:1px solid var(--tr-thin);padding:3px 0}
.p13-ai-multi details:first-of-type{border-top:0}
.p13-ai-multi summary{display:flex;align-items:flex-start;gap:5px;cursor:pointer}
.p13-ai-multi details[open] .p13-ai-clamp{display:none}
@media(max-width:330px){.p13-round-head{gap:4px;padding:6px 6px}.p13-round-name{font-size:11px}.p13-round-count{font-size:10px}.p12-export-menu{max-width:calc(100% - 16px);box-sizing:border-box}}
`
    function createComponents(React, connection, tr, openSession) {
      const h = React.createElement
      const safeCall = async (method, payload, signal) => { const r = await connection.rpc.call(CHANNEL, method, payload, signal); if (!r?.ok) throw new Error(r?.error?.message || tr('requestFailed')); return r.value }
      const CAT = { all: '全部', focus: '重点', delete: '删除', modify: '修改', failure: '失败' }
      const FILE_CAT = { all: '全部', focus: '重点', delete: '删除', modify: '修改', failure: '失败' }
      const pad2 = n => String(n).padStart(2, '0')
      const dayStart = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime() }
      const addDays = (ms, n) => { const x = new Date(ms); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); return x.getTime() }
      const nextHour = ms => { const x = new Date(ms); x.setMinutes(0, 0, 0); x.setHours(x.getHours() + 1); return x.getTime() }
      const sameLocalDay = (a, b) => dayStart(a) === dayStart(b)
      function quickRange(mode, nowMs = Date.now()) {
        const today = dayStart(nowMs)
        if (mode === 'today') return { mode, startMs: today, endMs: addDays(today, 1), label: '今天' }
        if (mode === '7d') return { mode, startMs: addDays(today, -6), endMs: addDays(today, 1), label: '近 7 天' }
        return { mode: '30d', startMs: addDays(today, -29), endMs: addDays(today, 1), label: '近 30 天' }
      }
      const fmtPick = ms => { const d = new Date(ms); return `${pad2(d.getMonth() + 1)}月${pad2(d.getDate())}日 ${pad2(d.getHours())}:00` }
      const fmtMinute = (ms, withSeconds = false) => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}${withSeconds ? ':' + pad2(d.getSeconds()) : ''}` }
      const tzName = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '本地时区' } catch { return '本地时区' } })()
      const tzOffset = -new Date().getTimezoneOffset()
      const fmtTz = `UTC${tzOffset >= 0 ? '+' : '-'}${pad2(Math.floor(Math.abs(tzOffset) / 60))}:${pad2(Math.abs(tzOffset) % 60)}`

      function timeOf(r) { const t = Date.parse(r.requestedAt || r.observedAt || ''); return { ms: Number.isFinite(t) ? t : NaN, iso: r.requestedAt || r.observedAt || null, estimated: !r.requestedAt || Boolean(r.requestedAtEstimated) } }

      async function copyPlain(text) {
        if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return }
        const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); if (!ok) throw new Error('copy')
      }

      // Client formatter consumes only Host-projected whitelisted rows. Keep parity with lib/readout.js.
      function spreadsheetSafe(value) { const s = String(value ?? ''); return /^[\s\u0000-\u001F]*[=+\-@\t\r\n]/.test(s) ? `'${s}` : s }
      function csvCell(value) { return `"${spreadsheetSafe(value).replace(/"/g, '""')}"` }
      const flatHeaders = ['时间(带时区)','设备或目标','来源','可信度','脱敏命令','工作目录','主分类','标签','判断依据','真实状态','退出码','信号','耗时ms','脱敏结果摘要','traceId','已脱敏','命令截断','结果截断','AI状态','AI风险','AI用途','AI依据','AI已知效果','AI来源','AI模型','AI模拟','可信或模拟用量','工具用途']
      function flatRow(r) {
        const a = r.ai
        return [r.time || '', r.deviceText, r.source, r.confidence, r.command, r.cwd || '', r.primary, r.tags.join(', '), r.evidence.join(' | '), r.state, r.exitCode === null ? '' : r.exitCode, r.signal || '', r.durationMs === null ? '' : r.durationMs, r.resultSummary || '', r.traceId, 'yes', r.summaryTruncated ? 'yes' : 'no', r.resultTruncated ? 'yes' : 'no', a?.status || '', a?.risk || '', a?.purpose || '', a?.rationale || '', a?.knownEffect || '', a?.provider || '', a?.model || '', a ? (a.simulated ? 'yes' : 'no') : '', a?.usage ? `${a.usage.kind}: input=${a.usage.inputTokens ?? 'unknown'}, output=${a.usage.outputTokens ?? 'unknown'}, calls=${a.usage.calls ?? 'unknown'}` : '', r.purposeHint || ''].map(v => v === null || v === undefined ? '' : String(v))
      }
      function buildReadout(format, records, meta) {
        const generatedAt = meta.generatedAt || new Date().toISOString()
        if (format === 'json') return JSON.stringify({ formatVersion: 'ssh-trace-readout-v1', generatedAt, range: { label: meta.rangeLabel, start: new Date(meta.startMs).toISOString(), end: new Date(meta.endMs).toISOString(), timezone: tzName, timezoneOffsetMinutes: new Date().getTimezoneOffset() }, filter: { label: meta.filterLabel, category: meta.category, searchApplied: Boolean(meta.searchApplied), unconfirmedOnly: Boolean(meta.unconfirmedOnly), deltaOnly: Boolean(meta.deltaOnly), includeUnknownScripts: Boolean(meta.includeUnknownScripts) }, count: records.length, coverageGaps: meta.gaps, records }, null, 2)
        if (format === 'csv') return '\uFEFF' + [flatHeaders.map(csvCell).join(',')].concat(records.map(r => { const cells = flatRow(r); return cells.map((v, i) => [10, 12].includes(i) ? v : csvCell(v)).join(',') })).join('\r\n') + '\r\n'
        const off = new Date().getTimezoneOffset(), sign = off <= 0 ? '+' : '-', abs = Math.abs(off)
        const head = ['SSH Trace · 当前筛选结果', `范围：${meta.rangeLabel}`, `筛选：${meta.filterLabel}`, `条数：${records.length}`, `生成时间：${generatedAt}`, `时区：${tzName}（UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}）`, `覆盖缺口：${meta.gaps.length ? meta.gaps.join('；') : '无已知监听缺口；仅涵盖已持久观察到的插件调用'}`, '']
        const blocks = records.map((r, i) => { const a = r.ai; return [
          `──── ${i + 1} / ${records.length} ────`, `时间：${r.time || '未知'}${r.timeEstimated ? '（估计，观察时间）' : ''}`, `设备：${r.deviceText}`, `来源与可信度：${r.sourceText}`, `脱敏命令：${r.command.replace(/\r?\n/g, '\n  ')}`, ...(r.purposeHint ? [`工具用途：${r.purposeHint}`] : []), `工作目录：${r.cwd || '未知'}`, `分类：${r.primary}${r.tags.length ? ` [${r.tags.join(', ')}]` : ''}`, `判断依据：${r.evidence.join('；') || '未提供'}`, `真实状态：${r.state}；退出码：${r.exitCode ?? '未知'}；信号：${r.signal || '未知'}；耗时：${r.durationMs === null ? '未知' : `${r.durationMs} ms`}`, `脱敏结果摘要：${r.resultSummary || '无可用摘要'}`, `traceId：${r.traceId}`, `脱敏：是；命令截断：${r.summaryTruncated ? '是' : '否'}；结果截断：${r.resultTruncated ? '是' : '否'}`,
          ...(a ? [`AI 解读（独立、非事实，${a.simulated ? '模拟结果/不调用真实付费模型' : '提供方结果'}${a.usage ? `；${a.usage.kind === 'simulated' ? '模拟用量' : '报告用量'} input=${a.usage.inputTokens ?? '未知'} output=${a.usage.outputTokens ?? '未知'}` : '；用量未知'}）：${a.status}${a.risk ? ` / 风险 ${a.risk}` : ''}`, ...(a.status === 'done' ? [`  AI用途：${a.purpose}`, `  风险依据：${a.rationale}`, `  已确认效果：${a.knownEffect}`, `  模型：${a.provider || '未知'} / ${a.model || '未知'}`] : [`  说明：${a.reason || '尚无解读'}`])] : ['AI 解读：无']), '',
        ].join('\n') }).join('\n')
        return head.join('\n') + '\n' + blocks
      }

      function OutcomeAndAi({ r, t, aiOn, ai, sessionId, baseQuery, confirmedRevisionRef, onAction, copyPlainFn, roundOnlySummary }) {
        const [histOpen, setHistOpen] = useState(false)
        const [copyIdMsg, setCopyIdMsg] = useState('')
        const [navMsg, setNavMsg] = useState('')
        const ownDone = aiOn !== false && r.ai?.status === 'done' && (!r.operationId || r.ai.ephemeral === true)
        const reuseRound = Boolean(!ownDone && aiOn !== false && r.operationId && typeof roundOnlySummary === 'string' && roundOnlySummary)
        const executed = ownDone ? r.ai : reuseRound ? { status: 'done', risk: 'unknown', purpose: roundOnlySummary, rationale: '本轮仅此一个操作，沿用唯一组头摘要；不重复生成或展示两份。', knownEffect: '仅依据已回填摘要；实际结果以执行回执为准。', provider: 'turn-summary', recordRevision: r.revision, generatedAt: null } : r.ai
        const done = ownDone || reuseRound
        const primaryRisk = done ? executed.risk : null
        const openSource = () => { setNavMsg(''); if (!openSession || !r.sourceSessionId) { setNavMsg('来源会话不可用'); return } try { const m = openSession(r.sourceSessionId); if (m && typeof m.then === 'function') m.catch(() => setNavMsg('打开来源失败')) } catch { setNavMsg('打开来源失败') } }
        const copyCall = async () => { try { await copyPlainFn(String(r.callId || '')); setCopyIdMsg('调用标识已复制'); setTimeout(() => setCopyIdMsg(''), 1600) } catch { setCopyIdMsg('复制失败') } }
        const copyRecord = async () => { await onAction('copy-one', r) }
        const receipt = h('div', { className: 'p12-receipt' },
          h('div', { className: 'p12-receipt-kicker' }, h('span', { 'aria-hidden': true }, '⌘'), ' 执行回执'),
          h('div', { className: 'p12-receipt-result' }, r.phase === 'completed' && typeof r.exitCode === 'number' && r.exitCode === 0 && !r.external ? '命令已正常返回（仅执行回执）' : r.phase === 'failed' ? '命令失败，具体原因见技术详情' : r.phase === 'timeout' || r.phase === 'unknown' ? '结果未知，未获得完整远端回执' : r.phase === 'undispatched' ? '未派发，未发送到远端' : r.phase === 'cancelled' ? '调用已取消，实际影响以回执为准' : executionOutcome(r, t)),
          h('dl', { className: 'p12-fact-list' },
            h('dt', null, '规则依据'), h('dd', null, Array.isArray(r.evidence) && r.evidence.length ? r.evidence.join('；') : '尚未获得可信依据'),
            h('dt', null, '设备'), h('dd', null, r.deviceLabel || (r.deviceId ? r.deviceId : '目标未确认')),
            h('dt', null, '来源'), h('dd', null, `${r.agentLabel || '来源代理未知'} · ${sourceText(r, t)}`)),
          r.internalUnknown ? h('div', { className: 'p12-receipt-note' }, '内部未知：上述影响仅是文本线索，实际设备效果未确认。') : null,
          isCancelUnknown(r) ? h('div', { className: 'p12-receipt-note' }, '执行后取消：本地回执不等于远端已停止或未产生变化。') : null,
          h('div', { className: 'p12-inline-actions' },
            h('button', { type: 'button', className: 'p12-link', disabled: r.sourceAvailable === false || !openSession, title: r.sourceAvailable === false ? '来源会话已不可用' : '仅导航，不重放', onClick: openSource }, '打开来源会话'),
            h('button', { type: 'button', className: 'p12-link', onClick: copyCall }, '复制调用标识'),
            h('button', { type: 'button', className: 'p12-link strong', onClick: copyRecord }, '复制这条记录'),
            copyIdMsg ? h('span', { className: 'p12-msg', role: 'status' }, copyIdMsg) : null, navMsg ? h('span', { className: 'p12-msg bad', role: 'status' }, navMsg) : null))
        const aiCard = done ? h('div', { className: 'p12-ai-card' },
          h('div', { className: 'p12-ai-top' }, h('span', { className: 'p12-ai-name' }, h('span', { 'aria-hidden': true }, '✧ '), executed.provider === 'turn-summary' ? 'AI 摘要 · 本轮仅一步' : executed.provider === 'current-session-agent' ? 'AI 解读 · 按需（当前会话模型）' : 'AI 解读'), h('span', { className: 'p12-risk risk-' + (primaryRisk || 'unknown') }, riskLabel(primaryRisk, t))),
          h('div', { className: 'p12-ai-purpose' }, executed.purpose || '未提供用途'),
          h('div', { className: 'p12-ai-rationale' }, executed.rationale || '未提供风险依据'),
          h('div', { className: 'p12-ai-effect' }, h('span', { 'aria-hidden': true }, '⊙ '), executed.knownEffect || '设备响应未确认'),
          h('div', { className: 'p12-ai-foot' }, `${executed.provider === 'turn-summary' ? '沿用本轮唯一操作的组头 AI 摘要' : executed.provider === 'current-session-agent' ? '当前会话模型按需解读 · 仅本次会话内存 · 不写长期历史' : (executed.simulated ? '模拟解读 · 不调用真实付费模型' : '历史解读')}${executed.recordRevision && r.revision > executed.recordRevision ? ' · 基于旧回执' : ''}${executed.provider === 'turn-summary' ? '' : ' · 模型、时间与用量见技术详情'}`)
        ) : null
        const localCard = done ? null : h('div', { className: 'p12-ai-card p13-local-card' }, h('div', { className: 'p12-ai-top' }, h('span', { className: 'p12-ai-name' }, h('span', { 'aria-hidden': true }, '◇ '), '操作说明 · 本地规则')), h('div', { className: 'p12-ai-purpose' }, `按已保存的命令迹象归为「${r.primary === 'delete' ? '疑似删除' : r.primary === 'create' ? '新建' : r.primary === 'modify' ? '疑似修改' : r.primary === 'query' ? '查询' : '运行'}」。`), h('div', { className: 'p12-ai-rationale' }, '未取得该操作的独立模型解读；没有将规则说明当作 AI 分析。'), h('div', { className: 'p12-ai-foot' }, '只描述可见文本，不推断单步退出码或最终设备状态'))
        const showPair = Boolean(done || localCard)
        const statusNote = executed && !done && aiOn ? h('div', { className: 'p12-ai-note' }, `AI 解读：${executed.status === 'queued' ? '排队中，仅小型状态提示' : executed.status === 'analyzing' ? '分析中' : executed.status === 'skipped' ? `未分析${executed.reason ? ` · ${executed.reason}` : ''}` : `未完成${executed.reason ? ` · ${executed.reason}` : ''}`}`) : null
        return h(React.Fragment, null,
          h('div', { className: joinClass('p12-detail-grid', showPair ? 'paired' : 'receipt-only') }, receipt, showPair ? (done ? aiCard : localCard) : null),
          statusNote,
          done && !showPair ? h('div', { className: 'p12-history' }, h('button', { type: 'button', className: 'p12-history-btn', 'aria-expanded': histOpen, onClick: () => setHistOpen(v => !v) }, `历史解读${executed.simulated ? '（模拟）' : ''} · ${histOpen ? '收起' : '展开'}`), histOpen ? h('div', { className: 'p12-history-body' }, aiCard) : null) : null)
      }

      function P12Record({ r, t, aiOn, ai, sessionId, open, onToggle, baseQuery, confirmedRevisionRef, onAction, copyPlainFn, roundOnlySummary }) {
        const dur = fmtDuration(r), time = timeOf(r), tags = Array.isArray(r.tags) ? r.tags : []
        const op = tags.includes('delete') || r.primary === 'delete' ? ['delete', '疑似删除', '⊘'] : (tags.includes('device') || tags.includes('system') || r.primary === 'device' || r.primary === 'system' ? ['device', r.primary === 'system' ? '系统相关' : '可能影响设备', '◆'] : (tags.includes('modify') || tags.includes('create') || r.primary === 'modify' || r.primary === 'create' ? ['modify', r.primary === 'create' ? '疑似新建' : '疑似修改', '✎'] : ['query', r.primary === 'query' ? '查询' : '运行', '›']))
        const kind = op[0], tag = op[1]
        const failed = r.phase === 'failed' || (r.phase !== 'timeout' && typeof r.exitCode === 'number' && r.exitCode !== 0) || Boolean(r.phase !== 'timeout' && r.hostOutcome?.isError && !['ABORTED','ABORTED_BEFORE_DISPATCH'].includes(r.hostOutcome.code))
        const partialUnknown = Boolean(r.operationId) && r.phase === 'completed' && (typeof r.exitCode !== 'number' || r.external)
        const st = r.live?.active ? { text: r.acceptedAt ? '执行中' : '准备中', cls: 'live', icon: '●' } : failed ? { text: '命令失败', cls: 'fail', icon: '×' } : partialUnknown ? { text: '待确认', cls: 'neutral', icon: '·' } : r.phase === 'completed' && typeof r.exitCode === 'number' && r.exitCode === 0 && !r.external ? { text: '已返回', cls: 'ok', icon: '✓' } : (r.phase === 'unknown' || r.phase === 'timeout') ? { text: '结果未知', cls: 'unknown', icon: '?' } : r.phase === 'undispatched' ? { text: '未派发', cls: 'neutral', icon: '–' } : r.phase === 'cancelled' ? { text: '已取消', cls: 'neutral', icon: '–' } : { text: '未获得最终回执', cls: 'neutral', icon: '–' }
        const detailId = `ssh-p12-detail-${r.operationId || r.traceId}`
        const summary = r.summary || '—'
        const actionLabel = r.primary === 'delete' ? '疑似删除' : r.primary === 'create' ? '新建' : r.primary === 'modify' ? '疑似修改' : r.primary === 'query' ? '查询' : r.primary === 'system' ? '系统' : '运行'
        const preview = summary.split(/\r?\n/).map(x => x.trim()).find(Boolean)?.slice(0, 62) || '—'
        const host = r.hostOutcome ? (r.hostOutcome.isError ? `失败 · ${[r.hostOutcome.code, r.hostOutcome.message].filter(Boolean).join(' ')}` : '宿主报告成功') : '未获得'
        const missing = [...(r.missingFields || [])]; if (r.summaryTruncated) missing.push('summary-truncated')
        return h('article', { className: 'p12-entry p13-op-row', 'data-kind': kind, 'data-trace-id': r.traceId, 'data-operation-id': r.operationId || r.traceId, 'data-open': open ? 'true' : 'false', 'data-source-available': r.sourceAvailable === true ? 'true' : r.sourceAvailable === false ? 'false' : 'unknown' },
          h('button', { type: 'button', className: 'p12-line', 'aria-expanded': open, 'aria-controls': detailId, onClick: () => onToggle(r.operationId || r.traceId) },
            h('span', { className: 'p12-meta' },
              h('time', { dateTime: time.iso || undefined, className: 'p12-time', title: `${time.iso || ''} · ${tzName}${time.estimated ? ' · 估计时间（观察时间）' : ''}` }, fmtMinute(time.ms, true)),
              h('b', { className: 'p12-cat cat-' + kind }, `${op[2]} ${tag}`),
              h('span', { className: 'p12-state ' + st.cls }, `${st.icon} ${st.text}`),
            r.agentLabel ? h('span', { className: 'p12-origin' }, r.agentLabel) : null,
              h('span', { className: 'p12-spacer' }), h('span', { className: 'p12-duration' }, dur), r.unread ? h('span', { className: 'p12-unread', role: 'img', 'aria-label': '未读', title: '未读' }) : null, h('span', { className: 'p12-chev', 'aria-hidden': true }, open ? '⌃' : '⌄')),
            h('span', { className: 'p13-op-content' }, h('b', { className: 'p13-op-action' }, actionLabel), h('span', { className: 'p13-op-preview', title: preview }, preview))),
          open ? h('div', { className: 'p12-detail', id: detailId, role: 'region', 'aria-label': '记录详情' },
            h('pre', { className: 'p13-step-command', 'aria-label': '此操作的脱敏远端命令' }, summary),
            h(OutcomeAndAi, { r, t, aiOn, ai, sessionId, baseQuery, confirmedRevisionRef, onAction, copyPlainFn, roundOnlySummary }),
            h('details', { className: 'p12-tech' }, h('summary', null, '技术详情与查看脱敏调用'),
              h('dl', { className: 'p12-tech-grid', style: { display: 'grid', gridTemplateColumns: 'max-content minmax(0,1fr)', alignItems: 'start', gap: '2px 8px', margin: '6px 0 0', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' } },
                h('dt', null, '脱敏命令'), h('dd', { style: { margin: 0, minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' } }, h('pre', { style: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', maxHeight: '180px', overflow: 'auto', font: '11.5px/1.55 ui-monospace,Consolas,monospace', color: 'var(--tr-ink)' } }, summary)), h('dt', null, '设备'), h('dd', null, r.deviceLabel || (r.deviceId ? r.deviceId : '目标未确认')),
                h('dt', null, '来源与可信度'), h('dd', null, `${sourceText(r, t)} · ${confidenceText(r, t)}`), h('dt', null, '工作目录'), h('dd', null, r.cwd || '未获得'),
                h('dt', null, '退出码'), h('dd', null, exitText(r, t)), h('dt', null, '信号'), h('dd', null, r.signal || '未知'), h('dt', null, '真实状态'), h('dd', null, `${r.phase || '未知'}${r.errorCategory ? ` · ${r.errorCategory}` : ''}`),
                h('dt', null, '耗时'), h('dd', null, `${dur}${typeof r.durationMs === 'number' ? ` · ${r.timingScope || 'unknown'}` : ''}`), h('dt', null, '会话'), h('dd', null, r.sourceSessionId || '未获得'),
                r.rootSessionId && r.rootSessionId !== r.sourceSessionId ? h(React.Fragment, null, h('dt', null, '根任务'), h('dd', null, r.rootSessionId)) : null,
                h('dt', null, '调用'), h('dd', null, r.callId || '未获得'), r.parentCallId || r.rootCallId ? h(React.Fragment, null, h('dt', null, 'PTC 父子'), h('dd', null, [r.rootCallId && `root=${r.rootCallId}`, r.parentCallId && `parent=${r.parentCallId}`].filter(Boolean).join(' · '))) : null,
                h('dt', null, '规则版本'), h('dd', null, r.ruleVersion || '未获得'), h('dt', null, '脱敏结果摘要'), h('dd', null, r.resultSummary || '无可用摘要'),
                h('dt', null, '截断'), h('dd', null, `命令${r.summaryTruncated ? '已' : '未'}截断 · 结果${r.resultTruncated ? '已' : '未'}截断 · 已脱敏`), h('dt', null, '宿主回执'), h('dd', null, host), h('dt', null, 'SSH 回执'), h('dd', null, sshText(r, t)),
                h('dt', null, '缺失字段'), h('dd', null, missing.length ? missing.join(', ') : '无'), r.ai ? h(React.Fragment, null, h('dt', null, 'AI 模型'), h('dd', null, `${r.ai.provider || '未知'} / ${r.ai.model || '未知'}${r.ai.simulated ? ' · 模拟、不调用付费模型' : ''}`), h('dt', null, 'AI 用量'), h('dd', null, r.ai.usage ? `${r.ai.usage.kind === 'simulated' ? '模拟用量' : '报告用量'} · 输入 ${r.ai.usage.inputTokens ?? '未知'} · 输出 ${r.ai.usage.outputTokens ?? '未知'} · 调用 ${r.ai.usage.calls ?? '未知'}` : '未知')) : null)),
            h('div', { className: 'p12-live-note' }, `${time.iso || '—'}${time.estimated ? ' · 估计（请求时间缺失，采用观察时间）' : ''} · ${tzName} · ${r.sourceAvailable === false ? '来源会话已不可用，仅保留脱敏证据' : '打开来源只导航，不重放命令'}`)) : null)
      }

      function SettingsPanel({ data, ai, onClose, onCleared, query, setIncludeUnknown, onRefresh, onUpdateData, t }) {
        const [confirming, setConfirming] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
        const [retPreview, setRetPreview] = useState(null), [retBusy, setRetBusy] = useState(false), [retConfirm, setRetConfirm] = useState(false), [hqBusy, setHqBusy] = useState(false)
        const cov = data.coverage || {}, deg = cov.degraded || {}, ret = data.retention || {}, devices = (data.devices || []).filter(d => d.configured)
        const clear = async () => { if (busy) return; setBusy(true); setMsg(''); try { const res = await safeCall('clearHistory', { confirm: true }, new AbortController().signal); setConfirming(false); setMsg(fill(t('clearDone'), { n: res.cleared ?? 0 })); onCleared?.(res) } catch { setMsg(t('clearFailed')) } finally { setBusy(false) } }
        const chooseRet = async days => { if (retBusy || days === ret.days) return; setRetBusy(true); setRetConfirm(false); try { const p = await safeCall('previewRetention', { days }, new AbortController().signal); setRetPreview(p); if (p.willRemove > 0 && p.shrinks) setRetConfirm(true); else { const r = await safeCall('updateRetention', { days }, new AbortController().signal); setMsg(`保留期已更新为 ${r.info.days} 天，重启后保持生效`); onUpdateData?.({ retention: r.info }) } } catch (e) { setMsg(`保留设置未保存：${e?.message || '请求失败'}`) } finally { setRetBusy(false) } }
        const confirmRet = async () => { if (retBusy || !retPreview) return; setRetBusy(true); try { const r = await safeCall('updateRetention', { days: retPreview.days, confirm: true }, new AbortController().signal); setRetConfirm(false); setMsg(`保留期已更新为 ${r.info.days} 天；已清除 ${r.removed ?? 0} 条过期终态记录`); onUpdateData?.({ retention: r.info }) } catch (e) { setRetPreview(null); setMsg(`清理未落盘，缓存保持原状：${e?.message || '请求失败'}`) } finally { setRetBusy(false) } }
        const toggleHQ = async () => { if (hqBusy) return; setHqBusy(true); try { const v = await safeCall('setHistoryQuery', { enabled: !(data.historyQueryEnabled !== false) }, new AbortController().signal); onUpdateData?.({ historyQueryEnabled: v.enabled }); setMsg(v.enabled ? '已允许 AI 查询历史（仍仅授权工作区、只读）' : '已关闭 AI 查询历史；本地浏览、复制和导出不受影响') } catch (e) { setMsg(`保存失败：${e?.message || '请求失败'}`) } finally { setHqBusy(false) } }
        const aiActive = Boolean(ai?.available && ai?.enabled), sourceLabel = { default: 'P1.2 默认', user: '设置页保存', config: '当前配置显式值', 'legacy-config-migration': '旧配置迁移', runtime: '运行时' }
        return h('section', { className: 'p12-settings', 'aria-label': t('settings') },
          h('div', { className: 'p12-settings-head' }, h('h3', null, '覆盖与设置'), h('button', { type: 'button', className: 'p12-btn', onClick: onClose }, '返回记录')),
          msg ? h('div', { className: 'p12-settings-msg', role: 'status' }, msg) : null,
          h('h4', null, '历史保留'), h('p', { className: 'p12-caption' }, '按本地自然日保留（含今天）；长短更改都独立于清除历史，缩短前显示实际影响。'),
          h('div', { className: 'p12-retention-opts', role: 'group', 'aria-label': '保留期' }, [30, 90, 180].map(d => h('button', { key: d, type: 'button', className: 'p12-seg', 'aria-pressed': ret.days === d, disabled: retBusy, onClick: () => chooseRet(d) }, `${d} 天${d === 90 ? ' · 默认' : ''}`))),
          h('div', { className: 'p12-ret-summary' }, `当前生效：${ret.days || 90} 天 · 来源：${sourceLabel[ret.source] || ret.source || '未知'} · 实际留存 ${ret.stored ?? 0} 条`),
          ret.pendingMigration ? h('div', { className: 'p12-ret-confirm', role: 'alert' }, h('strong', null, `旧保留期 ${ret.pendingMigration.fromDays} 天超过新上限，待确认迁移到 ${ret.pendingMigration.toDays} 天`), h('div', null, `已暂停自动按日清理。实际影响 ${ret.pendingMigration.preview?.willRemove ?? 0} 条已有终态记录；确认前启动、重启和后台清理都不会删除它们。可先返回记录页导出，再点下方 90 天选项确认或取消。`), h('button', { type: 'button', className: 'p12-btn', onClick: onClose }, '先返回记录／导出')) : null,
          h('div', { className: 'p12-caption' }, `覆盖起点 ${ret.earliestStoredAt ? new Date(ret.earliestStoredAt).toLocaleString() : '暂无'} → 终点 ${ret.latestStoredAt ? new Date(ret.latestStoredAt).toLocaleString() : '暂无'}；容量模式：${ret.capacityMode === 'explicit' ? `显式 ${ret.maxRecords} 条（提前淘汰 ${ret.omittedByCapacity ?? 0} 条）` : '仅按自然日，不默认按 5000 条截断'}；按日清理累计 ${ret.omittedByDays ?? 0} 条；待补写 ${ret.pendingWrites ?? 0} 条（保留，不清理）。`),
          ret.note ? h('div', { className: 'p12-caption' }, `迁移/生效说明：${ret.note}`) : null,
          ret.retentionFailure ? h('div', { className: 'p12-settings-msg bad', role: 'alert' }, `保留清理故障：${ret.retentionFailure}。缓存保留未落盘记录，等待下次安全重试。`) : null,
          retConfirm && retPreview ? h('div', { className: 'p12-ret-confirm', role: 'alert' }, h('strong', null, `缩短到 ${retPreview.days} 天将清除 ${retPreview.willRemove} 条已有终态记录`), h('div', null, `影响范围：${retPreview.oldestAt ? new Date(retPreview.oldestAt).toLocaleString() : '—'} → ${retPreview.newestAt ? new Date(retPreview.newestAt).toLocaleString() : '—'}。在途调用、待补写数据不删；延长不能恢复已清除历史。`), h('div', { className: 'p12-inline-actions' }, h('button', { type: 'button', className: 'p12-btn primary', disabled: retBusy, onClick: confirmRet }, retBusy ? '正在确认落盘…' : '确认修改并清除'), h('button', { type: 'button', className: 'p12-btn', disabled: retBusy, onClick: () => { setRetConfirm(false); setRetPreview(null) } }, '取消（可先导出）'))) : null,
          h('label', { className: 'p12-check' }, h('input', { type: 'checkbox', checked: Boolean(query.includeUnknown), onChange: e => setIncludeUnknown(e.target.checked) }), '允许用「内部未知」线索纳入重点筛选（不会把它改成已确认影响）'),
          h('h4', null, '允许 AI 查询历史'), h('p', { className: 'p12-caption' }, '独立于自动解读，默认开启。仅 Host 按真实调用者和可信本地工作区授权的已保存脱敏记录；只读、不调用模型、不执行 SSH、不变更未读、不触发解读。工具说明和返回会占用当前会话上下文。'),
          h('button', { type: 'button', className: 'p12-hq-switch', role: 'switch', 'aria-checked': data.historyQueryEnabled !== false, 'aria-label': '允许 AI 查询历史', disabled: hqBusy, onClick: toggleHQ }, h('span', { className: 'p12-hq-track', 'aria-hidden': true }, h('span', null)), `允许 AI 查询历史：${data.historyQueryEnabled !== false ? '已开启' : '已关闭'}`),
          h('h4', null, '覆盖与缺口'), h('dl', { className: 'p12-kv' },
            h('dt', null, '观察模式'), h('dd', null, '只观察宿主已提供事件，不连接、不管理设备、不读取凭据'), h('dt', null, '原生执行主机'), h('dd', null, `仅明确标记 SSH 的主机才记录 · ${cov.nativeExecHost === 'observed-if-present' ? '未观察到的事件保持缺口' : cov.nativeExecHost}`),
            h('dt', null, '子代理 / PTC'), h('dd', null, '尽力观察本地存活代理与可见 PTC 事件；继承、嵌套或真实委派未覆盖处不保证完整'), h('dt', null, '外部 SSH'), h('dd', null, '仅启发式识别；后台进程、二次跳转和不透明脚本内部影响未知'),
            h('dt', null, '存储'), h('dd', null, `${cov.storageOpened ? '已打开' : '不可用'}${deg.active ? ` · 降级中 · 待补写 ${deg.pendingWrites ?? 0}${deg.lostWrites ? ` · 丢失 ${deg.lostWrites}` : ''}${deg.halted ? ' · 已暂停写入' : ''}` : ' · 当前正常'}`),
            h('dt', null, '监听缺口'), h('dd', null, cov.observerGaps?.length ? cov.observerGaps.join('、') : '无已知监听缺口；未观察到不等于未发生')),
          data.compatibility ? h('div', { className: 'p12-compat' }, h('h4', null, '宿主接口兼容性'), h('p', { className: 'p12-caption' }, `允许尝试加载范围：${data.compatibility.engineRange} · 宿主报告版本：${data.compatibility.hostVersion === 'unknown' ? '未由插件上下文暴露' : data.compatibility.hostVersion} · 接口状态：${data.compatibility.status === 'ok' ? '所需能力均可用' : '部分能力降级'}`), data.compatibility.gaps?.length ? h('ul', null, data.compatibility.gaps.map((g, i) => h('li', { key: g.feature + i }, `${g.feature}${g.reason ? `（${g.reason}）` : ''}：${g.impact}`))) : h('p', { className: 'p12-caption' }, '记录、查询、观察与本地规则所需接口已就绪；AI 仍需模型实际提交有效结论。')) : null,
          h('h4', null, '观察到的主机'), h('p', { className: 'p12-caption' }, '目标仅用于当前会话内筛选和说明，来源可能是宿主执行标识或可见命令参数；不维护设备、连接配置或凭据。'),
          h('h4', null, '当前会话 AI 摘要'), h('dl', { className: 'p12-kv' },
            h('dt', null, '摘要通道'), h('dd', null, ai?.manualAvailable ? '当前会话模型按需准备证据并写回；不另配提供方或 API Key' : '本地记录与统计可用'),
            h('dt', null, '当前状态'), h('dd', null, ai?.enabled ? '已开启：值得整理的操作可在原任务已有后续模型步骤时提醒一次；模型漏调或关闭时保留本地统计' : '已关闭：继续记录和回看，不安排摘要提醒，不追溯补算'),
            h('dt', null, '费用'), h('dd', null, '摘要由当前对话模型生成，可能额外消耗本轮 token；真实增量用量以宿主计量为准，未单独报告时保留未知'),
            h('dt', null, '长期保存'), h('dd', null, '仅真实批量写回成功后每台主机保存一条短摘要与必要关联；逐条详细解读仍只在本次会话内存')),
          h('p', { className: 'p12-caption' }, '新空会话默认开启；已有历史且无显式状态保持原状，主动关闭优先。关闭后旧批次失效，再次开启也不能复活。摘要只解释脱敏证据，不改变命令、分类、退出码或实际效果。'),
          h('h4', null, '清除历史'), h('p', { className: 'p12-caption' }, '只清除确认时已经终态且不在执行中的 SSH Trace 插件记录；在途与确认后新增保留，DSH 对话、设置和导出快照不受影响。'),
          confirming ? h('div', { className: 'p12-ret-confirm' }, h('span', null, '确认清除已结束的 SSH Trace 历史？其他插件数据不变。'), h('div', { className: 'p12-inline-actions' }, h('button', { type: 'button', className: 'p12-btn danger', disabled: busy, onClick: clear }, busy ? '正在清除…' : '确认清除'), h('button', { type: 'button', className: 'p12-btn', disabled: busy, onClick: () => setConfirming(false) }, '取消'))) : h('button', { type: 'button', className: 'p12-btn danger', onClick: () => setConfirming(true) }, '清除 SSH Trace 历史…'))
      }

      function HelpOverlay({ onClose }) {
        const dialogRef = useRef(null), closeRef = useRef(null)
        useEffect(() => { const prev = document.activeElement; try { closeRef.current?.focus() } catch {} const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } else if (e.key === 'Tab') { const list = [...dialogRef.current.querySelectorAll('button,summary,[href],[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled); if (!list.length) return; const i = list.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); list[list.length - 1].focus() } else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus() } } }; document.addEventListener('keydown', key); return () => { document.removeEventListener('keydown', key); try { prev?.focus?.() } catch {} } }, [])
        return h('div', { className: 'p121-overlay', onMouseDown: e => { if (e.target === e.currentTarget) onClose() } },
          h('div', { className: 'p121-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'p121-help-title', ref: dialogRef },
            h('div', { className: 'p121-dialog-head' }, h('h2', { id: 'p121-help-title' }, 'SSH Trace 使用说明'), h('button', { type: 'button', ref: closeRef, 'aria-label': '关闭使用说明', onClick: onClose }, '×')),
            h('div', { className: 'p121-dialog-body' },
              h('h3', null, '01　左边色条表示操作类型'),
              h('div', { className: 'p121-legend' },
                h('span', null, h('i', { className: 'q' }), h('b', { className: 'p121-cq' }, '查询／运行'), h('small', null, '淡浅蓝，常规操作；普通运行并不保证无影响')),
                h('span', null, h('i', { className: 'm' }), h('b', { className: 'p121-cm' }, '新建／修改'), h('small', null, '蓝色，可能写入文件或配置；创建、追加、覆盖、改名有各自依据')),
                h('span', null, h('i', { className: 'd' }), h('b', { className: 'p121-cd' }, '设备／系统'), h('small', null, '琥珀色，可能改变运行或系统状态，实际影响仍可能未知')),
                h('span', null, h('i', { className: 'x' }), h('b', { className: 'p121-cx' }, '疑似删除'), h('small', null, '浅红条深红字，只是命令迹象，不等于文件已经消失'))),
              h('h3', null, '02　状态文字说明执行结果'),
              h('div', { className: 'p121-res' }, h('span', { className: 'ok' }, '✓ 已返回'), h('span', { className: 'fail' }, '× 命令失败'), h('span', { className: 'unknown' }, '? 结果未知'), h('span', null, '– 未派发／已取消')),
              h('p', { className: 'p12-caption' }, '查询失败仍是浅蓝条，删除命令成功返回仍是浅红条；色条看操作类型，文字看执行回执。文件和设备是否实际改变，需要独立证据；未知、取消或未派发不加对勾。'),
              h('h3', null, '03　时间倒序，蓝点标记未读'),
              h('p', { className: 'p12-caption' }, h('span', { className: 'p121-inline-dot', 'aria-hidden': true }), '小蓝点只表示当前查看范围内的未读记录或新增重点，沿用已有读位置，与操作类型色条无关。标为已读只去掉圆点，色条保持不变。'),
              h('details', null, h('summary', null, '怎么查某个文件的操作历史？'), h('p', null, '在当前会话选择主机和时间，搜索文件名。先看「全部」，再查修改和删除，留意移动、改名和覆盖。需要跨会话时明确要求查询已授权工作区旧事。')),
              h('details', null, h('summary', null, '怎么只导出最近 30 天的删除记录？'), h('p', null, '选「近 30 天」和「删除」，核对命中数，再点 ··· 复制或导出 TXT、CSV、JSON。批量包含未加载页。')),
              h('details', null, h('summary', null, '结果未知、疑似删除分别是什么意思？'), h('p', null, '前者表示没有完整结果，后者来自命令迹象。展开看回执与依据，不能据此认定文件已消失，也不要自动重跑。')),
              h('details', null, h('summary', null, 'AI 能查什么？'), h('p', null, '按授权检索已保存的脱敏历史。顶部开关只控制 AI 摘要与可选单步解读；开启后由当前会话模型依据冻结语义证据判断用途、任务关系、影响范围和风险，并提交结构化结论；服务端核对事实后才生成受控短句（简洁中文）。没有模型回填时只显示本地规则；可能额外消耗模型 token。关闭后不触发模型。没有真实回填时显示本地规则或仅保留轮次标题。')),
              h('details', null, h('summary', null, '历史能保存多久？'), h('p', null, '默认 90 天，可选 30、90 或 180 天。外部调用仅尽力识别，命令记录不能恢复文件内容。')),
              h('p', { className: 'p12-caption' }, '以上帮助完全在本地显示，不连接 SSH、不请求模型，也不会改动筛选、日期草稿、展开行或未读状态。'))))
      }

      return function TracePanel(props) {
        const sessionId = props.sessionId || ''
        const liveProjection = typeof props.useProjection === 'function' ? props.useProjection('sshTrace') : undefined
        const [scope, setScope] = useState('task'), [deviceId, setDeviceId] = useState(''), [filter, setFilter] = useState('all'), [searchInput, setSearchInput] = useState(''), [search, setSearch] = useState('')
        const [includeUnknown, setIncludeUnknown] = useState(false), [unconfirmedOnly, setUnconfirmedOnly] = useState(false), [deltaMode, setDeltaMode] = useState(false)
        const [hostsExpanded, setHostsExpanded] = useState(false), [followRecent, setFollowRecent] = useState(false)
        const [groupedTurns, setGroupedTurns] = useState(() => { try { return localStorage.getItem('sshTrace.groupByTurn') !== '0' } catch { return true } })
        const [turnPrefs, setTurnPrefs] = useState({ sig: '', map: {} })
        const [applied, setApplied] = useState(() => quickRange('today'))
        const [draft, setDraft] = useState(null), [draftEditing, setDraftEditing] = useState('start'), [calMonth, setCalMonth] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() } }), [draftError, setDraftError] = useState('')
        const draftReturnRef = useRef({ scrollTop: 0 })
        const [data, setData] = useState(null), [loading, setLoading] = useState(true), [loadingMore, setLoadingMore] = useState(false), [error, setError] = useState(''), [pendingCount, setPendingCount] = useState(0), [showSettings, setShowSettings] = useState(false), [reloadTick, setReloadTick] = useState(0)
        const [aiBusy, setAiBusy] = useState(false), [actionMsg, setActionMsg] = useState(''), [expanded, setExpanded] = useState({}), [exportOpen, setExportOpen] = useState(false), [exportBusy, setExportBusy] = useState(false), [helpOpen, setHelpOpen] = useState(false), [helpHint, setHelpHint] = useState(false)
        const dataRef = useRef(null), confirmedRevisionRef = useRef(0), pendingHeadRef = useRef(new Map()), scrollerRef = useRef(null), generationRef = useRef(0), queryKeyRef = useRef(''), loadCtrlsRef = useRef(new Set()), aliveRef = useRef(true), loadingMoreRef = useRef(false), preserveScrollRef = useRef(null), helpShownRef = useRef(false), followRecentRef = useRef(false)
        useEffect(() => { const id = setTimeout(() => setSearch(searchInput.trim()), 240); return () => clearTimeout(id) }, [searchInput])
        useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false } }, [])
        useEffect(() => { if (!draft) return; const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); cancelDraft() } }; document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey) })
        // Only a mounted, visible pane with real layout may consume the profile-wide one-time hint. Hidden/preloaded panes do not call.
        useEffect(() => { let cancelled = false; const claim = async () => { if (helpShownRef.current || cancelled || document.visibilityState !== 'visible') return; const box = scrollerRef.current?.getBoundingClientRect(); if (!box || box.width <= 0 || box.height <= 0) return; helpShownRef.current = true; try { const res = await safeCall('claimHelpHint', {}, new AbortController().signal); if (!cancelled && aliveRef.current && res?.show === true) setHelpHint(true) } catch { helpShownRef.current = true } }; void claim(); const again = () => { void claim() }; document.addEventListener('visibilitychange', again); window.addEventListener('focus', again); return () => { cancelled = true; document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again) } }, [connection])
        const effectiveFilter = deltaMode ? 'all' : filter
        const turnViewSig = JSON.stringify([sessionId, scope, deviceId, applied.startMs, applied.endMs, effectiveFilter, search, includeUnknown, unconfirmedOnly, deltaMode])
        const baseQuery = useMemo(() => ({ scope: 'task', view: 'operations', rootSessionId: sessionId || null, taskRootId: sessionId || null, deviceId: (deviceId || null), startMs: applied.startMs, endMs: applied.endMs, filter: effectiveFilter, search, includeUnknownScripts: includeUnknown, unconfirmedOnly, deltaOnly: deltaMode }), [scope, sessionId, deviceId, applied.startMs, applied.endMs, effectiveFilter, search, includeUnknown, unconfirmedOnly, deltaMode])
        const queryKey = JSON.stringify(baseQuery) + `#${reloadTick}`
        queryKeyRef.current = queryKey

        useEffect(() => {
          let cancelled = false, timer = null, ctrl = null
          const gen = ++generationRef.current
          for (const c of loadCtrlsRef.current) { try { c.abort() } catch {} }; loadCtrlsRef.current.clear()
          const keepScroll = preserveScrollRef.current; preserveScrollRef.current = null
          dataRef.current = null; confirmedRevisionRef.current = 0; pendingHeadRef.current = new Map(); loadingMoreRef.current = false; setData(null); setPendingCount(0); setLoading(true); setLoadingMore(false); setError(''); setExportOpen(false)
          const knownIds = () => dataRef.current ? dataRef.current.items.map(r => r.operationId || r.traceId) : []
          const arm = ms => { if (!cancelled && gen === generationRef.current && document.visibilityState !== 'hidden') timer = setTimeout(poll, ms) }
          const commit = (next, confirmed) => { dataRef.current = next; if (Number.isFinite(confirmed)) confirmedRevisionRef.current = confirmed; if (aliveRef.current) { setData(next); if (Number.isFinite(keepScroll)) requestAnimationFrame(() => { if (scrollerRef.current) scrollerRef.current.scrollTop = keepScroll }) } }
          const applyRefresh = snap => {
            const old = dataRef.current; if (!old) { commit({ ...snap, items: snap.items || [] }, snap.asOfRevision ?? snap.revision ?? 0); return }
            const refreshed = new Map((snap.items || []).map(r => [r.operationId || r.traceId, r])), oldMap = new Map(old.items.map(r => [r.operationId || r.traceId, r]))
            if (followRecentRef.current) { const initiated = (snap.headItems || []).find(r => !oldMap.has(r.operationId || r.traceId) && r.deviceId && (r.origin === 'native-host' || r.origin === 'ptc-observed' || r.origin === 'observed-external')); if (initiated && initiated.deviceId !== deviceId) { setDeltaMode(false); setDeviceId(initiated.deviceId) } }
            const removed = new Set(Array.isArray(snap.removedIds) ? snap.removedIds : [])
            let merged = old.items.filter(r => !removed.has(r.operationId || r.traceId)).map(r => refreshed.get(r.operationId || r.traceId) || r)
            if (old.items.length > 0 && merged.length === 0) { setPendingCount(0); setReloadTick(v => v + 1); return }
            const head = Array.isArray(snap.headItems) ? snap.headItems : []
            // Host sends pending + unseen gap rows together in canonical sort order down to the oldest known row.
            // Rebuild rather than append: batched arrivals can put newer rows ahead of previously buffered ones.
            const nextPending = new Map()
            for (const r of head) if (!oldMap.has(r.operationId || r.traceId)) nextPending.set(r.operationId || r.traceId, r)
            pendingHeadRef.current = nextPending
            for (const r of head) { const idx = merged.findIndex(x => (x.operationId || x.traceId) === (r.operationId || r.traceId)); if (idx >= 0 && (r.revision || 0) > (merged[idx].revision || 0)) merged[idx] = r }
            const atTop = scrollerRef.current ? scrollerRef.current.scrollTop <= 8 : true
            if (atTop && pendingHeadRef.current.size > 0) { const pend = [...pendingHeadRef.current.values()].filter(r => !merged.some(x => (x.operationId || x.traceId) === (r.operationId || r.traceId))); merged = pend.concat(merged); pendingHeadRef.current = new Map(); if (aliveRef.current) setPendingCount(0) }
            if (aliveRef.current) setPendingCount(pendingHeadRef.current.size)
            const confirmed = pendingHeadRef.current.size === 0 ? (snap.asOfRevision ?? snap.revision ?? confirmedRevisionRef.current) : confirmedRevisionRef.current
            commit({ ...old, ...snap, items: merged, nextCursor: old.nextCursor || snap.nextCursor, hasMore: merged.length < (snap.total ?? 0) }, confirmed)
          }
          const poll = async () => {
            if (cancelled || gen !== generationRef.current || document.visibilityState === 'hidden') return
            clearTimeout(timer); timer = null; try { ctrl?.abort() } catch {}; ctrl = new AbortController()
            try { const cur = dataRef.current; const knownRevisions = cur ? Object.fromEntries(cur.items.map(r => [r.operationId || r.traceId, Number(r.revision) || 0])) : null; const knownAiRevisions = cur ? Object.fromEntries(cur.items.map(r => [r.operationId || r.traceId, Number(r.aiCacheRevision) || 0])) : null; const payload = cur ? { ...baseQuery, refreshIds: true, knownIds: knownIds(), pendingIds: [...pendingHeadRef.current.keys()], knownRevisions, knownAiRevisions, limit: 100 } : { ...baseQuery, limit: 100 }; const snap = await safeCall('getSnapshot', payload, ctrl.signal); if (cancelled || gen !== generationRef.current) return; if (aliveRef.current) { setError(''); setLoading(false) }; if (cur) applyRefresh(snap); else commit({ ...snap, items: snap.items || [] }, snap.asOfRevision ?? snap.revision ?? 0) }
            catch (e) { if (cancelled || gen !== generationRef.current) return; if (e?.name !== 'AbortError' && aliveRef.current) { setLoading(false); setError(dataRef.current ? tr('refreshError') : `${tr('readFailed')} ${e?.message || ''}`.trim()) } }
            finally { if (!cancelled && gen === generationRef.current) arm(1000) }
          }
          const onVisible = () => { if (!cancelled && gen === generationRef.current && document.visibilityState === 'visible') { clearTimeout(timer); void poll() } }
          document.addEventListener('visibilitychange', onVisible); void poll()
          return () => { cancelled = true; clearTimeout(timer); try { ctrl?.abort() } catch {}; document.removeEventListener('visibilitychange', onVisible) }
        }, [connection, queryKey, tr])
        // Quick ranges follow local calendar; fixed custom selections stay unchanged. Refresh without a manual click or losing reading position.
        useEffect(() => {
          const tick = () => { if (document.visibilityState === 'hidden') return; const now = Date.now(); setApplied(prev => { if (prev.mode === 'custom') return prev; const q = quickRange(prev.mode, now); if (q.startMs === prev.startMs && q.endMs === prev.endMs) return prev; preserveScrollRef.current = scrollerRef.current?.scrollTop ?? 0; return q }) }
          const id = setInterval(tick, 30000); document.addEventListener('visibilitychange', tick); window.addEventListener('focus', tick)
          return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); window.removeEventListener('focus', tick) }
        }, [])

        const toggleRow = useCallback(id => { setExpanded(prev => { const next = { ...prev }; if (next[id]) delete next[id]; else next[id] = true; return next }) }, [])
        const loadMore = () => {
          const cur = dataRef.current; if (!cur || !cur.hasMore || cur.total <= cur.items.length || loadingMoreRef.current) return; const cursor = cur.nextCursor; if (!cursor) return
          const myGen = generationRef.current, key = queryKeyRef.current, ctrl = new AbortController(); loadCtrlsRef.current.add(ctrl); loadingMoreRef.current = true; setLoadingMore(true)
          connection.rpc.call(CHANNEL, 'getSnapshot', { ...baseQuery, cursor, limit: 100 }, ctrl.signal).then(res => { if (myGen !== generationRef.current || key !== queryKeyRef.current) return; if (!res?.ok) throw new Error(res?.error?.message || tr('requestFailed')); const latest = dataRef.current; if (!latest) return; const seen = new Set(latest.items.map(r => r.operationId || r.traceId)), added = (res.value.items || []).filter(r => !seen.has(r.operationId || r.traceId)); const next = { ...latest, items: latest.items.concat(added), nextCursor: res.value.nextCursor || latest.nextCursor, hasMore: Boolean(res.value.hasMore), total: res.value.total }; dataRef.current = next; if (aliveRef.current) { setData(next); setError('') } }).catch(e => { if (e?.name !== 'AbortError' && myGen === generationRef.current && aliveRef.current) setError(tr('loadMoreFailed')) }).finally(() => { loadCtrlsRef.current.delete(ctrl); if (myGen === generationRef.current) loadingMoreRef.current = false; if (myGen === generationRef.current && aliveRef.current) setLoadingMore(false) })
        }
        // Fetch the next page only when the record viewport approaches its end. The ref lock prevents concurrent duplicates.
        useEffect(() => { const el = scrollerRef.current; if (!el || draft || showSettings || exportOpen || !data?.hasMore || loadingMore) return; if (el.scrollHeight - el.clientHeight - el.scrollTop <= 140) loadMore() }, [data?.items.length, data?.total, data?.hasMore, loadingMore, draft, showSettings, exportOpen])
        const seeNew = () => { const cur = dataRef.current; if (!cur || pendingHeadRef.current.size === 0) return; const pend = [...pendingHeadRef.current.values()].filter(r => !cur.items.some(x => (x.operationId || x.traceId) === (r.operationId || r.traceId))); const next = { ...cur, items: pend.concat(cur.items), hasMore: pend.length + cur.items.length < cur.total }; pendingHeadRef.current = new Map(); setPendingCount(0); confirmedRevisionRef.current = cur.asOfRevision ?? cur.revision ?? confirmedRevisionRef.current; dataRef.current = next; setData(next); if (scrollerRef.current) scrollerRef.current.scrollTop = 0 }
        const toggleAi = async () => { if (!(data?.ai?.available || data?.ai?.manualAvailable) || !sessionId || aiBusy) return; setAiBusy(true); setActionMsg(''); try { const value = await safeCall('setAi', { rootSessionId: sessionId, enabled: !data.ai.enabled }, new AbortController().signal); const cur = dataRef.current; const next = cur ? { ...cur, ai: value, items: cur.items.map(({ ai: oldAi, aiCacheRevision, ...rest }) => rest), turnGroups: cur.turnGroups.map(({ summary, ...rest }) => rest) } : null; if (next) { dataRef.current = next; setData(next) } } catch (e) { setActionMsg(`${tr('aiUnavailable')}：${e?.message || tr('requestFailed')}`) } finally { setAiBusy(false) } }
        const markRead = async () => { if (!data || !data.unread?.key) return; const upTo = Math.min(Number(data.revision) || 0, Number(confirmedRevisionRef.current) || 0); try { await safeCall('markRead', { key: data.unread.key, upToRevision: upTo }, new AbortController().signal); if (deltaMode) setDeltaMode(false); const cur = dataRef.current; if (cur) { const cleared = { ...cur, items: (cur.items || []).map(r => r.unread && (Number(r.createdOrdinal) || 0) <= upTo && (Number(r.focusOrdinal) || 0) <= upTo ? { ...r, unread: false } : r), unread: { ...cur.unread, newCount: Number(cur.revision) > upTo ? cur.unread.newCount : 0, newFocus: Number(cur.revision) > upTo ? cur.unread.newFocus : 0, boundary: upTo } }; dataRef.current = cleared; setData(cleared) }; if (aliveRef.current) { setActionMsg(tr('markReadDone')); setTimeout(() => setActionMsg(''), 2200) } } catch { if (aliveRef.current) setActionMsg(tr('markReadFailed')) } }
        const pickScope = next => { setScope(next); setDeltaMode(false); setUnconfirmedOnly(false); setExportOpen(false); setShowSettings(false) }
        const onCleared = useCallback(res => { setDeltaMode(false); setPendingCount(0); setReloadTick(v => v + 1); setActionMsg(fill(tr('clearDone'), { n: res?.cleared ?? 0 })) }, [tr])
        const retry = () => setReloadTick(v => v + 1)
        const updateData = patch => { const cur = dataRef.current; if (!cur) return; const next = { ...cur, ...patch }; dataRef.current = next; setData(next) }

        // Time selector draft. Nothing changes the applied query until Apply.
        const nowMs = Date.now(), maxEnd = nextHour(nowMs)
        const openDraft = () => { const cur = applied.mode === 'custom' ? applied : { ...applied, startMs: applied.startMs, endMs: applied.endMs }; draftReturnRef.current = { scrollTop: scrollerRef.current?.scrollTop || 0 }; setDraft({ startMs: cur.startMs, endMs: cur.endMs }); setDraftEditing('start'); const d = new Date(cur.startMs); setCalMonth({ y: d.getFullYear(), m: d.getMonth() }); setDraftError(''); setExportOpen(false); setActionMsg(''); setShowSettings(false) }
        const cancelDraft = () => { setDraft(null); setDraftError(''); const top = draftReturnRef.current.scrollTop; requestAnimationFrame(() => { if (scrollerRef.current) scrollerRef.current.scrollTop = top }) }
        const pickQuick = mode => { setDraft(null); setDraftError(''); setApplied(quickRange(mode)); setDeltaMode(false); setExportOpen(false) }
        function allowedHours(y, m, d, side, dr = draft) {
          if (!dr) return []
          const out = []
          for (let hr = 0; hr < 24; hr++) { const x = new Date(y, m, d, hr, 0, 0, 0); if (x.getHours() !== hr) continue; const t = x.getTime(); if (side === 'start') { if (t < maxEnd && nextHour(t) <= maxEnd && maxEnd - t <= 180 * 86400000) out.push(hr) } else if (t > dr.startMs && t <= maxEnd && t - dr.startMs <= 180 * 86400000) out.push(hr) }
          return out
        }
        function legalDaysOfMonth(y, m, side, dr = draft) { const days = []; const count = new Date(y, m + 1, 0).getDate(); for (let d = 1; d <= count; d++) if (allowedHours(y, m, d, side, dr).length) days.push(d); return days }
        const draftValue = (dr, side) => side === 'start' ? dr.startMs : dr.endMs
        const normalizeStart = (dr, t) => { let end = dr.endMs; if (t >= end) end = nextHour(t); return { ...dr, startMs: t, endMs: end } }
        const changeSideDate = dnum => { if (!draft) return; const side = draftEditing, old = new Date(draftValue(draft, side)); const hours = allowedHours(calMonth.y, calMonth.m, dnum, side); if (!hours.length) return; let hr = old.getHours(); if (!hours.includes(hr)) hr = side === 'start' ? hours[hours.length - 1] : hours[0]; let t = new Date(calMonth.y, calMonth.m, dnum, hr, 0, 0, 0).getTime(); if (side === 'start') { setDraft(normalizeStart(draft, t)); setDraftError('') } else { if (t > draft.startMs) { setDraft({ ...draft, endMs: t }); setDraftError('') } } }
        const changeSideHour = hr => { if (!draft) return; const old = new Date(draftValue(draft, draftEditing)); const t = new Date(old.getFullYear(), old.getMonth(), old.getDate(), hr, 0, 0, 0).getTime(); if (draftEditing === 'start') { const next = normalizeStart(draft, t); setDraft(next); setDraftEditing('end'); const e = new Date(next.endMs); setCalMonth({ y: e.getFullYear(), m: e.getMonth() }); setDraftError('') } else if (t > draft.startMs && t <= maxEnd) { setDraft({ ...draft, endMs: t }); setDraftError('') } }
        const chooseSide = side => { if (!draft) return; setDraftEditing(side); const d = new Date(draftValue(draft, side)); setCalMonth({ y: d.getFullYear(), m: d.getMonth() }) }
        const shiftMonth = delta => { if (!draft) return; const nd = new Date(calMonth.y, calMonth.m + delta, 1); if (legalDaysOfMonth(nd.getFullYear(), nd.getMonth(), draftEditing).length) setCalMonth({ y: nd.getFullYear(), m: nd.getMonth() }) }
        const applyDraft = () => { if (!draft) return; if (!(draft.startMs < draft.endMs) || draft.endMs > maxEnd || draft.endMs - draft.startMs > 180 * 86400000) { setDraftError('结束必须严格晚于开始、不晚于当前小时下一整点，范围最长180天'); return } setApplied({ mode: 'custom', startMs: draft.startMs, endMs: draft.endMs, label: '自选' }); setDraft(null); setDraftError(''); setDeltaMode(false) }

        const items = data?.items || [], devices = data?.devices || [], counts = data?.counts || null, ai = data?.ai || null, unread = data?.unread || { newCount: 0, newFocus: 0 }
        const selectedDevice = devices.find(d => d.id === deviceId), targets = [...new Set(items.filter(r => r.deviceLabel).map(r => r.deviceLabel))]
        const knownHosts = devices.filter(d => d.id), visibleHosts = hostsExpanded ? knownHosts : knownHosts.slice(0, 3), turnGroups = Array.isArray(data?.turnGroups) ? data.turnGroups : []
        const chooseHost = id => { followRecentRef.current = false; setFollowRecent(false); setDeviceId(id); setDeltaMode(false); setUnconfirmedOnly(false); if (scrollerRef.current) scrollerRef.current.scrollTop = 0 }
        const prefMap = turnPrefs.sig === turnViewSig ? turnPrefs.map : {}
        const turnRowKey = r => Number.isInteger(r.turn) ? `${r.rootSessionId || r.sourceSessionId || sessionId || ''}|${r.turn}` : null
        const loadedTurns = []
        if (groupedTurns) {
          const buckets = new Map()
          for (const r of items) { const key = turnRowKey(r); if (!key) continue; if (!buckets.has(key)) { buckets.set(key, []); loadedTurns.push(key) } buckets.get(key).push(r) }
        }
        const latestTurnKey = loadedTurns[0] || null
        const turnIsOpen = key => Object.prototype.hasOwnProperty.call(prefMap, key) ? Boolean(prefMap[key]) : key === latestTurnKey
        const toggleTurn = key => setTurnPrefs(prev => { const base = prev.sig === turnViewSig ? prev.map : {}; const current = Object.prototype.hasOwnProperty.call(base, key) ? Boolean(base[key]) : key === latestTurnKey; return { sig: turnViewSig, map: { ...base, [key]: !current } } })
        const toggleGrouping = () => { const next = !groupedTurns; try { localStorage.setItem('sshTrace.groupByTurn', next ? '1' : '0') } catch {} setGroupedTurns(next); setExportOpen(false) }
        const onlyRoundSummaryFor = key => {
          if (!aiOn) return null
          const rows = items.filter(r => turnRowKey(r) === key); if (rows.length !== 1 || !rows[0].operationId) return null
          const turn = rows[0].turn, stats = turnGroups.filter(g => g.turn === turn)
          const denomRow = (data?.turnTotals || []).find(g => g.turn === turn && String(g.rootSessionId) === String(rows[0].rootSessionId || rows[0].sourceSessionId || sessionId))
          if (stats.length !== 1 || stats[0].count !== 1 || !denomRow || denomRow.count !== 1) return null
          return stats[0].summary?.text || null
        }
        const renderRow = (r, roundOnlySummary = null) => h(P12Record, { key: r.operationId || r.traceId, r, t: tr, aiOn, ai, sessionId, open: Boolean(expanded[r.operationId || r.traceId]), onToggle: toggleRow, baseQuery, confirmedRevisionRef, onAction, copyPlainFn: copyPlain, roundOnlySummary })
        const renderTurnChildren = key => {
          const rows = items.filter(r => turnRowKey(r) === key); if (!rows.length) return []
          const turn = rows[0].turn, stats = turnGroups.filter(g => g.turn === turn)
          const matched = stats.reduce((n,g) => n + (Number(g.count) || 0), 0)
          const denomRow = (data?.turnTotals || []).find(g => g.turn === turn && String(g.rootSessionId) === String(rows[0].rootSessionId || rows[0].sourceSessionId || sessionId))
          const denom = denomRow ? denomRow.count : null, partial = denom !== null && matched < denom
          const summaries = (partial || !aiOn) ? [] : stats.filter(g => g.summary?.text)
          const only = onlyRoundSummaryFor(key)
          if (only && expanded[rows[0].operationId]) return []
          if (!summaries.length) return []
          if (summaries.length === 1 && !turnGroups.some(g => g.turn === turn && g.deviceId && g.deviceId !== summaries[0].deviceId)) return [h('details', { key: 'ai-' + key, className: 'p13-round-ai' }, h('summary', null, h('b', null, 'AI 摘要'), h('span', { className: 'p13-ai-clamp' }, summaries[0].summary.text)), h('p', null, summaries[0].summary.text))]
          return [h('div', { key: 'ai-' + key, className: 'p13-ai-multi' }, h('b', null, 'AI 摘要 · 多主机'), ...summaries.map(g => h('details', { key: g.deviceId || 'unknown' }, h('summary', null, h('span', null, g.deviceLabel || g.deviceId || '主机未识别'), ' · ', h('span', { className: 'p13-ai-clamp' }, g.summary.text)), h('p', null, g.summary.text))))]
        }
        const renderTurnHeader = key => {
          const rows = items.filter(r => turnRowKey(r) === key), turn = rows[0].turn, stats = turnGroups.filter(g => g.turn === turn)
          const matched = stats.length ? stats.reduce((n,g) => n + (Number(g.count) || 0), 0) : rows.length
          const denomRow = (data?.turnTotals || []).find(g => g.turn === turn && String(g.rootSessionId) === String(rows[0].rootSessionId || rows[0].sourceSessionId || sessionId))
          const denom = denomRow ? denomRow.count : null, partial = denom !== null && matched < denom
          const ids = new Set(stats.map(g => g.deviceId || null)); const label = ids.size > 1 ? '多主机' : (stats[0]?.deviceLabel || rows[0].deviceLabel || stats[0]?.deviceId || '主机未识别')
          const active = stats.some(g => g.turnState === 'active') || rows.some(r => r.live?.active)
          const open = turnIsOpen(key), panelId = 'ssh-p13-turn-' + encodeURIComponent(key).replace(/%/g, '')
          return h('button', { key: 'head-' + key, type: 'button', className: 'p13-round-head', 'aria-expanded': open, 'aria-controls': panelId, 'data-turn-key': key, onClick: () => toggleTurn(key) },
            h('span', { className: 'p13-round-chev', 'aria-hidden': true }, open ? '⌄' : '›'),
            h('span', { className: 'p13-round-name' }, h('b', null, `第 ${turn} 轮`), h('span', null, ' · '), h('span', { className: 'p13-round-host', title: label }, label), active ? h('em', { className: 'p13-round-live' }, '进行中') : null),
            h('span', { className: 'p13-round-count', title: partial ? `当前筛选命中 ${matched} 条，本轮共 ${denom} 条` : undefined }, partial ? `命中 ${matched} 条 / 本轮 ${denom} 条` : `${matched} 条`))
        }
        const renderGroupedRows = () => {
          if (!groupedTurns) return items.map(renderRow)
          const buckets = new Map(), emitted = new Set()
          for (const r of items) { const key = turnRowKey(r); if (key && !buckets.has(key)) buckets.set(key, []); if (key) buckets.get(key).push(r) }
          return items.flatMap(r => {
            const key = turnRowKey(r); if (!key) return [renderRow(r)]
            if (emitted.has(key)) return []
            emitted.add(key); const open = turnIsOpen(key), children = buckets.get(key) || [], panelId = 'ssh-p13-turn-' + encodeURIComponent(key).replace(/%/g, '')
            const onlyText = onlyRoundSummaryFor(key)
            return [renderTurnHeader(key), open ? h('div', { key: 'body-' + key, id: panelId, className: 'p13-round-body', role: 'group', 'aria-label': `第 ${r.turn} 轮操作` }, ...renderTurnChildren(key), ...children.map(row => renderRow(row, onlyText))) : h('span', { key: 'closed-' + key, id: panelId, hidden: true })]
          })
        }
        const headerTarget = scope === 'device' ? (selectedDevice?.label || tr('allDevices')) : (targets.length ? targets.slice(0, 2).join(' / ') + (targets.length > 2 ? ' …' : '') : (tr('targetPending')))
        const noProfiles = false, degraded = data?.coverage?.degraded, gaps = data?.coverage?.observerGaps || []
        let aiHint = tr('aiOff'), aiOn = false
        if (!ai) aiHint = tr('loading'); else if (!ai.available) { if (ai.enabled && ai.manualAvailable) { aiOn = true; aiHint = '按需解读已开启 · 当前会话模型' } else aiHint = '仅本地规则' } else if (ai.enabled) { aiOn = true; aiHint = ai.simulated ? tr('aiSim') : `${tr('aiOn')} · ${ai.provider}/${ai.model}`; if (ai.reason) aiHint += ` · ${ai.reason}` }
        if (ai && ai.available && scope === 'device') aiHint = `自动解读作用于当前根任务 ${sessionId ? sessionId.slice(0, 16) + (sessionId.length > 16 ? '…' : '') : '（无有效根任务）'} · ${aiHint}`
        const overflow = data?.operationOverflow
        const periodText = data?.retention?.omittedByRetention ? `${tr('omitted')} ${data.retention.omittedByRetention}` : ''
        const footerText = data ? `${data.total > items.length ? `${tr('shown')} ${items.length} ${tr('of')} ${data.total}` : `${tr('shown')} ${data.total}`} ${tr('recordsUnit')} · ${noProfiles ? tr('unconfiguredFooter') : tr('recordedFooter')}${periodText ? ` · ${periodText}` : ''}` : (loading ? tr('loading') : '')
        const showNotice = Boolean(data && (unread.newCount > 0 || unread.newFocus > 0)) && !deltaMode
        const rangeLabel = draft ? '自选（编辑中）' : applied.label, filterName = deltaMode ? '仅新增重点' : CAT[filter]
        const exportTitle = `${rangeLabel} · ${filterName}${unconfirmedOnly ? ' · 未确认' : ''} · ${data ? `${data.total} 条` : '…'}`
        const draftTotalHours = draft ? Math.round((draft.endMs - draft.startMs) / 3600000) : 0
        const fmtFileRange = () => { const a = new Date(applied.startMs), b = new Date(applied.endMs - 1); const f = d => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`; return `${f(a)}-${f(b)}` }

        const onAction = async (kind, singleRecord = null) => {
          if (exportBusy) return
          if (kind !== 'copy-one' && draft) { setDraftError('正在编辑时间范围；请先应用或取消后再导出'); return }
          const cur = dataRef.current; if (!cur) return
          setExportBusy(true); setExportOpen(false); setActionMsg(kind === 'copy-one' ? '正在生成单条记录副本…' : '正在冻结已确认筛选结果…'); let token = null
          try {
            const q = singleRecord ? { ...baseQuery, traceId: singleRecord.traceId, operationId: singleRecord.operationId || null } : { ...baseQuery, unreadBoundary: cur.unread?.boundary }
            const started = await safeCall('beginReadout', { query: q, upToOrdinal: confirmedRevisionRef.current, expectedRevision: cur.revision }, new AbortController().signal); token = started.token
            const records = []; let off = 0
            while (off !== null) { const page = await safeCall('readReadoutPage', { token, offset: off, limit: 100, timezoneOffsetMinutes: new Date().getTimezoneOffset() }, new AbortController().signal); records.push(...page.rows); off = page.nextOffset; if (kind !== 'copy-one' && records.length % 500 === 0) setActionMsg(`正在分页取得脱敏快照… ${records.length} / ${started.total}`) }
            if (kind === 'copy-one' && (started.total !== 1 || records.length !== 1 || !singleRecord?.traceId || records[0].traceId !== singleRecord.traceId || (singleRecord.operationId && records[0].operationId !== singleRecord.operationId))) throw new Error('单条记录不可用、已清理或结果不唯一；已中止，未改动剪贴板，不会回退为批量复制')
            if (records.length !== started.total) throw new Error('快照条数核对不一致，已中止，未输出部分文件')
            const meta = { startMs: applied.startMs, endMs: applied.endMs, rangeLabel: applied.label, filterLabel: `${filterName}${unconfirmedOnly ? ' · 未确认' : ''} · ${records.length} 条`, category: filter, searchApplied: Boolean(search), unconfirmedOnly, deltaOnly: deltaMode, includeUnknown: Boolean(includeUnknown), gaps, generatedAt: new Date().toISOString() }
            if (kind === 'copy-one') { const text = buildReadout('txt', records, meta); if (new TextEncoder().encode(text).byteLength > started.clipboardLimitBytes) { setActionMsg('单条记录超过剪贴板上限，已中止；剪贴板保持原值，请改用批量文件菜单'); return } await copyPlain(text); setActionMsg(`已复制此操作 · ${singleRecord.operationId || singleRecord.traceId}`); return }
            const fmt = kind === 'copy-batch' ? 'txt' : kind; const text = buildReadout(fmt, records, meta)
            if (kind === 'copy-batch') { const bytes = new TextEncoder().encode(text).byteLength; if (bytes > started.clipboardLimitBytes) { setActionMsg(`结果较大：${bytes} 字节，超过剪贴板 ${started.clipboardLimitBytes} 字节上限；未复制截断内容，请改用 TXT／CSV／JSON 文件导出`); return } await copyPlain(text); setActionMsg(`已复制 ${records.length} 条 · 顺序与当前已确认筛选一致`); return }
            const mime = fmt === 'csv' ? 'text/csv;charset=utf-8' : fmt === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8'
            const name = `SSH-Trace_${fmtFileRange()}_${FILE_CAT[filter] || '全部'}${deltaMode ? '_新增重点' : ''}${unconfirmedOnly ? '_未确认' : ''}_${records.length}条.${fmt}`
            const blob = new Blob([text], { type: mime }), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500)
            setActionMsg(`已发起下载：${name} · ${records.length} 条已写入待下载文件，最终保存由浏览器决定（本机不覆盖已有文件）`)
          } catch (e) { setActionMsg(`导出未完成：${e?.message || '请求失败'}；未输出截断或不完整结果`) }
          finally { if (token) { try { await safeCall('finishReadout', { token }, new AbortController().signal) } catch {} } setExportBusy(false) }
        }

        const body = items.map(r => h(P12Record, { key: r.operationId || r.traceId, r, t: tr, aiOn, ai, sessionId, open: Boolean(expanded[r.operationId || r.traceId]), onToggle: toggleRow, baseQuery, confirmedRevisionRef, onAction, copyPlainFn: copyPlain }))
        const renderCalendar = () => {
          if (!draft) return null
          const side = draftEditing, shown = new Date(draftValue(draft, side)), y = calMonth.y, m = calMonth.m
          const firstOffset = (new Date(y, m, 1).getDay() + 6) % 7, dayCount = new Date(y, m + 1, 0).getDate(), legal = new Set(legalDaysOfMonth(y, m, side)), hours = allowedHours(shown.getFullYear(), shown.getMonth(), shown.getDate(), side)
          const prev = new Date(y, m - 1, 1), nxt = new Date(y, m + 1, 1), prevOk = legalDaysOfMonth(prev.getFullYear(), prev.getMonth(), side).length > 0, nextOk = legalDaysOfMonth(nxt.getFullYear(), nxt.getMonth(), side).length > 0
          const cells = []; for (let i = 0; i < firstOffset; i++) cells.push(h('span', { key: 'blank' + i, className: 'p12-day blank', 'aria-hidden': true })); for (let d = 1; d <= dayCount; d++) { const ok = legal.has(d), sel = shown.getFullYear() === y && shown.getMonth() === m && shown.getDate() === d, tms = new Date(y, m, d).getTime(); let rangeCls = ''; if (ok && tms === dayStart(draft.startMs)) rangeCls = draft.startMs === draft.endMs ? '' : 'range'; if (ok && tms === dayStart(draft.endMs)) rangeCls = draft.startMs === draft.endMs ? '' : 'range end'; cells.push(h('button', { key: 'd' + d, type: 'button', className: joinClass('p12-day', sel ? 'sel' : '', rangeCls), disabled: !ok, 'aria-pressed': sel, 'aria-label': `${y}年${m + 1}月${d}日${ok ? '' : ' 不可选'}`, onClick: () => changeSideDate(d) }, String(d))) }
          return h('div', { className: 'p12-picker' },
            h('div', { className: 'p12-pick-sides', role: 'group', 'aria-label': '选择开始或结束' }, [['start', '开始'], ['end', '结束']].map(([sd, lab]) => h('button', { key: sd, type: 'button', className: 'p12-side', 'aria-pressed': side === sd, onClick: () => chooseSide(sd) }, h('span', null, lab), h('strong', null, fmtPick(draftValue(draft, sd)))))),
            h('div', { className: 'p12-cal' }, h('div', { className: 'p12-cal-head' }, h('button', { type: 'button', className: 'p12-nav', disabled: !prevOk, 'aria-label': '上个月', onClick: () => shiftMonth(-1) }, '‹'), h('strong', { 'aria-live': 'polite' }, `${y} 年 ${m + 1} 月`), h('button', { type: 'button', className: 'p12-nav', disabled: !nextOk, 'aria-label': '下个月', onClick: () => shiftMonth(1) }, '›')),
              h('div', { className: 'p12-week', 'aria-hidden': true }, ['一','二','三','四','五','六','日'].map(x => h('span', { key: x }, x))), h('div', { className: 'p12-days', role: 'group', 'aria-label': `${y}年${m + 1}月，${side === 'start' ? '开始' : '结束'}日期` }, ...cells)),
            h('div', { className: 'p12-hours-head' }, h('strong', null, `${side === 'start' ? '开始' : '结束'}小时`), h('span', null, `本地时间 · 24 小时制 · ${tzName}`)),
            h('div', { className: 'p12-hours', role: 'group', 'aria-label': `${side === 'start' ? '开始' : '结束'}小时，00至23` }, Array.from({ length: 24 }, (_, hr) => h('button', { key: hr, type: 'button', className: 'p12-hour', 'aria-pressed': shown.getHours() === hr && hours.includes(hr), 'aria-label': `${side === 'start' ? '开始' : '结束'}小时 ${pad2(hr)} 点${hours.includes(hr) ? '' : ' 不可选'}`, disabled: !hours.includes(hr), onClick: () => changeSideHour(hr) }, pad2(hr)))),
            h('div', { className: 'p12-draft-foot' }, h('span', { className: 'p12-duration-note' }, `共 ${draftTotalHours} 小时 · 不含结束整点${draftError ? ` · ${draftError}` : ''}`), h('div', { className: 'p12-inline-actions' }, h('button', { type: 'button', className: 'p12-btn', onClick: cancelDraft }, '取消'), h('button', { type: 'button', className: 'p12-btn primary', disabled: !(draft.startMs < draft.endMs && draft.endMs <= maxEnd && draft.endMs - draft.startMs <= 180 * 86400000), onClick: applyDraft }, '应用'))))
        }

        return h('section', { className: 'ssh-tr-root p12-root', 'aria-label': tr('title'), 'data-projection-seq': liveProjection?.lastSeq ?? '', 'data-ai-simulated': ai?.simulated ? 'true' : 'false', 'data-range-mode': draft ? 'draft' : applied.mode },
          h('style', null, CSS + P12CSS + P121CSS + P10CSS),
          h('div', { className: 'p12-tools' },
            h('div', { className: 'p12-top' }, h('div', { className: 'p12-brand' }, h(TraceIcon, { size: 17 }), tr('title'), h('button', { type: 'button', className: 'p121-help-btn', title: '使用说明', 'aria-label': '查看 SSH Trace 使用说明', 'aria-haspopup': 'dialog', 'aria-expanded': helpOpen, onClick: () => { setHelpHint(false); setHelpOpen(true) } }, '?')), h('select', { className: 'p12-scope', 'aria-label': tr('scope'), value: scope, onChange: e => pickScope(e.target.value) }, h('option', { value: 'task' }, '仅本次会话'), )),
            h('div', { className: 'p12-searchrow' }, h('label', { className: 'p12-find' }, h(SearchIcon), h('input', { type: 'search', placeholder: tr('search'), 'aria-label': tr('searchLabel'), value: searchInput, autoComplete: 'off', spellCheck: false, onChange: e => { setSearchInput(e.target.value); setDeltaMode(false) } })), h('button', { type: 'button', className: 'p12-ai', role: 'switch', 'aria-checked': ai ? Boolean(ai.enabled) : false, 'aria-disabled': !(ai?.available || ai?.manualAvailable) || !sessionId || aiBusy, 'aria-busy': aiBusy ? 'true' : 'false', 'aria-label': tr('ai'), title: ai?.manualAvailable && !ai?.available ? '按需解读：由当前会话 Agent 读取脱敏记录后写回，可能额外消耗 token；不另配 API Key' : !ai?.available ? (ai?.reason || tr('aiUnavailable')) : (ai?.simulated ? tr('aiSim') : tr('aiOn')), disabled: !(ai?.available || ai?.manualAvailable) || !sessionId, onClick: toggleAi }, h('span', { className: 'p12-ai-label' }, tr('ai')), h('span', { className: 'p12-track', 'aria-hidden': true }, h('span', { className: 'p12-knob' })))),
            h('div', { className: 'p12-strip' }, scope === 'task' ? h('span', { className: 'p12-target' }, headerTarget) : h('select', { 'aria-label': tr('allDevices'), value: deviceId, onChange: e => { setDeviceId(e.target.value); setDeltaMode(false) } }, h('option', { value: '' }, tr('allDevices')), devices.map(d => h('option', { key: d.id, value: d.id }, `${d.label || d.id} (${d.count})`))),
              data && counts?.unconfirmed > 0 ? h('button', { type: 'button', className: 'p12-unconf', 'aria-pressed': unconfirmedOnly, title: tr('unconfirmed'), onClick: () => { setUnconfirmedOnly(v => !v); setDeltaMode(false) } }, `${tr('unconfirmed')} ${counts.unconfirmed}`) : null),
            h('div', { className: 'p13-hosts', role: 'group', 'aria-label': '按当前会话的观察主机筛选' },
              h('button', { type: 'button', className: 'p13-host', 'aria-pressed': !deviceId, onClick: () => chooseHost('') }, '全部主机'),
              ...visibleHosts.map(d => h('button', { key: d.id, type: 'button', className: 'p13-host', 'aria-pressed': deviceId === d.id, title: d.deviceSource === 'unknown' ? '从可见命令推断，来源置信度有限' : '宿主提供的观察目标', onClick: () => chooseHost(d.id) }, d.label || d.id)),
              knownHosts.length > 3 ? h('button', { type: 'button', className: 'p13-host more', 'aria-expanded': hostsExpanded, onClick: () => setHostsExpanded(v => !v) }, hostsExpanded ? '收起主机' : '更多主机 · ' + (knownHosts.length - 3)) : null,
              items.some(r => !r.deviceId) ? h('button', { type: 'button', className: 'p13-host', 'aria-pressed': deviceId === '__unknown__', onClick: () => chooseHost('__unknown__') }, '主机未识别') : null,
              h('button', { type: 'button', className: 'p13-follow', 'aria-pressed': followRecent, title: '仅跟随本会话新发起且目标明确的操作；手动选主机即退出', onClick: () => { const v = !followRecentRef.current; followRecentRef.current = v; setFollowRecent(v) } }, followRecent ? '跟随最近 · 开' : '跟随最近 · 关')),
            h('div', { className: joinClass('p12-hint', aiOn ? 'ai-on' : ''), role: 'status' }, aiHint),
            helpHint ? h('div', { className: 'p121-first', role: 'status' }, h('span', null, '第一次使用？点『？』查看色条和操作说明。'), h('span', { className: 'acts' }, h('button', { type: 'button', onClick: () => { setHelpHint(false); setHelpOpen(true) } }, '查看说明'), h('button', { type: 'button', onClick: () => setHelpHint(false) }, '知道了'))) : null,
            h('div', { className: 'p12-cards', role: 'group', 'aria-label': '按影响与结果筛选，各类可重叠' }, [['all','全部','▤'],['focus','重点','☆'],['delete','删除','♲'],['modify','修改','✎'],['failure','失败','⊗']].map(([key, label, icon]) => h('button', { key, type: 'button', className: 'p12-card', 'data-filter': key, 'aria-pressed': effectiveFilter === key, onClick: () => { setFilter(key); setDeltaMode(false); setUnconfirmedOnly(false) } }, h('span', { className: 'p12-card-label' }, h('span', { className: 'p12-card-icon', 'aria-hidden': true }, icon), label), h('strong', null, counts ? counts[key] : '…'))))),
            h('div', { className: 'p13-types', role: 'group', 'aria-label': '按操作类型筛选' }, [['all','全部类型'],['query','查询'],['create','新建'],['modify','修改'],['delete','删除']].map(([key,label]) => h('button', { key, type: 'button', className: 'p13-type', 'aria-pressed': effectiveFilter === key, onClick: () => { setFilter(key); setDeltaMode(false); setUnconfirmedOnly(false) } }, label))),
            h('div', { className: 'p12-record-head' }, h('div', { className: 'p12-record-title' }, h('strong', null, '操作记录'), h('span', { className: 'p12-count' }, `${data ? data.total : '…'} 条`), h('button', { type: 'button', className: 'p12-more', 'aria-label': '复制或导出当前筛选结果', 'aria-haspopup': 'true', 'aria-expanded': exportOpen, 'aria-controls': 'ssh-p12-export-menu', disabled: Boolean(draft) || exportBusy, title: draft ? '编辑时间范围时不可导出，请先应用或取消' : '复制或导出当前筛选结果', onClick: () => setExportOpen(v => !v) }, exportBusy ? '…' : '···')), h('div', { className: 'p12-ranges', role: 'group', 'aria-label': '时间范围' }, [['today', '今天'], ['7d', '近 7 天'], ['30d', '近 30 天'], ['custom', '自选']].map(([mode, label]) => h('button', { key: mode, type: 'button', className: 'p12-range', 'aria-pressed': mode === 'custom' ? Boolean(draft) || applied.mode === 'custom' : !draft && applied.mode === mode, onClick: () => { if (mode === 'custom') { if (!draft) openDraft() } else pickQuick(mode) } }, label)))),
          exportOpen ? h('div', { className: 'p12-export-menu', id: 'ssh-p12-export-menu', role: 'region', 'aria-label': '复制与导出' },
            h('div', { className: 'p12-export-scope' }, exportTitle, h('span', null, '按已确认筛选固定结果，不含未合并新增')),
            h('button', { type: 'button', className: 'p12-export-item p13-group-toggle', role: 'menuitemcheckbox', 'aria-checked': groupedTurns, onClick: toggleGrouping }, h('span', { 'aria-hidden': true }, groupedTurns ? '☑' : '☐'), '按轮次分组'),
            [['copy-batch','复制当前筛选结果','⧉'],['txt','导出当前筛选结果为 TXT 文件','⇩'],['csv','导出当前筛选结果为 CSV 文件','▦'],['json','导出当前筛选结果为 JSON 文件','{ }']].map(([kind,label,ic]) => h('button', { key: kind, type: 'button', className: 'p12-export-item', role: 'menuitem', disabled: Boolean(draft || exportBusy || !data || data.total === 0), onClick: () => onAction(kind) }, h('span', { 'aria-hidden': true }, ic), label)),
            !data || data.total === 0 ? h('div', { className: 'p12-caption' }, '当前没有匹配记录，复制和导出已禁用；调整筛选后重试。') : h('div', { className: 'p12-caption' }, '复制为可读文本；CSV 防止公式注入；JSON 保留脱敏原文。文件使用浏览器下载，不覆盖已有文件。')) : null,
          draft ? null : showNotice ? h('div', { className: 'p12-notice', role: 'status' }, h('span', null, `新增 ${unread.newCount} 条，其中重点 ${unread.newFocus} 条`), unread.newFocus > 0 ? h('button', { type: 'button', className: 'p12-link strong', onClick: () => { setUnconfirmedOnly(false); setDeltaMode(true); if (scrollerRef.current) scrollerRef.current.scrollTop = 0 } }, tr('seeNewFocus')) : (pendingCount > 0 ? h('button', { type: 'button', className: 'p12-link strong', onClick: seeNew }, tr('shown') + ' ' + pendingCount) : null), h('button', { type: 'button', className: 'p12-btn', onClick: markRead }, tr('markRead'))) : null,
          deltaMode && !draft ? h('div', { className: 'p12-notice', role: 'status' }, h('span', null, tr('viewingDelta')), h('button', { type: 'button', className: 'p12-btn', onClick: () => setDeltaMode(false) }, tr('exitDelta')), unread.newFocus > 0 ? h('button', { type: 'button', className: 'p12-btn primary', onClick: markRead }, tr('markRead')) : null) : null,
          pendingCount > 0 && !draft && !showSettings ? h('div', { className: 'p12-pending', role: 'status' }, h('button', { type: 'button', onClick: seeNew }, `↑ 新增 ${pendingCount} 条 · 查看新增`)) : null,
          !draft && !showSettings && overflow?.omitted > 0
            ? h('div', { className: 'p12-alert p12-overflow', role: 'status' },
              `当前范围内 ${overflow.calls} 次调用超限，筛选前共识别 ${overflow.recognized} 条，保留 ${overflow.retained} 条，遗漏 ${overflow.omitted} 条（风险操作 ${overflow.omittedRisk ?? '未知'} 条）。`)
            : null,
          error ? h('div', { className: 'p12-alert', role: 'alert' }, error, h('button', { type: 'button', className: 'p12-link', onClick: retry }, tr('retry'))) : null,
          actionMsg ? h('div', { className: 'p12-alert info', role: 'status' }, actionMsg) : null,
          h('div', { className: 'p12-scroll', ref: scrollerRef, tabIndex: 0, 'aria-label': draft ? '选择本地时间范围' : showSettings && data ? '覆盖与设置' : '操作记录', onScroll: e => { const el = e.currentTarget; if (el.scrollHeight - el.clientHeight - el.scrollTop <= 140) loadMore() }},
            draft ? renderCalendar() : showSettings && data ? h(SettingsPanel, { data, ai, onClose: () => setShowSettings(false), onCleared, query: { includeUnknown }, setIncludeUnknown: v => { setIncludeUnknown(v); setDeltaMode(false) }, onRefresh: retry, onUpdateData: updateData, t: tr })
              : h(React.Fragment, null,
                !data && loading ? h('div', { className: 'p12-empty', role: 'status' }, tr('loading')) : null,
                data && !items.length && !loading ? h('div', { className: 'p12-empty' }, h('strong', null, tr('empty')), h('span', null, deltaMode ? tr('viewingDelta') : '当前范围与条件下没有匹配记录；空结果不代表事情没有发生，可调整日期或筛选。')) : null,
                ...renderGroupedRows(),
                data?.hasMore && items.length > 0 ? h('div', { className: 'p12-more-row' }, data.total > items.length ? h('button', { type: 'button', className: 'p12-btn', disabled: loadingMore, onClick: loadMore }, loadingMore ? tr('loadingMore') : `${tr('loadMore')} (${items.length} / ${data.total})`) : pendingCount > 0 ? h('button', { type: 'button', className: 'p12-btn', onClick: seeNew }, `${tr('shown')} ${pendingCount} ${tr('newRecords')}`) : h('span', null, tr('noMore'))) : null)),
          helpOpen ? h(HelpOverlay, { onClose: () => setHelpOpen(false) }) : null,
          h('footer', { className: joinClass('p12-foot', (degraded?.active || gaps.length) ? 'warn' : '') },
            h('div', { className: 'p12-foot-text' }, h('span', null, footerText),
              degraded?.active || gaps.length ? h('span', { className: 'p12-gap' }, ` · ${degraded?.active ? `持久化降级：待补写 ${degraded.pendingWrites ?? 0}${degraded.lostWrites ? `，丢失 ${degraded.lostWrites}` : ''}${degraded.lastError ? `（${degraded.lastError}）` : ''}` : ''}${gaps.length ? `监听缺口：${gaps.join('、')}` : ''}`) : null),
            data ? h('button', { type: 'button', className: 'p12-foot-btn', 'aria-expanded': showSettings, onClick: () => { setShowSettings(v => !v); setExportOpen(false); setDraft(null) } }, showSettings ? '返回操作记录' : '覆盖与设置') : null))
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const diagnose = (feature, reason) => { try { console.warn('[ssh-trace] optional host capability unavailable: ' + feature + ': ' + reason) } catch {} }
        if (typeof ctx.slots?.inject !== 'function' || typeof ctx.slots?.register !== 'function' || typeof ctx.locale?.register !== 'function') {
          diagnose('main-panel', 'required slots/locale registration interface is missing; sidebar panel not activated'); return
        }
        ctx.effect(() => ctx.locale.register(NS, dictionaries), 'ssh-trace: locale')
        const tr = ctx.locale.bind(NS)
        const connection = ctx.get?.('connection') ?? ctx.connection
        if (!connection || typeof connection.rpc?.call !== 'function') {
          diagnose('rpc', 'connection.rpc.call is missing; local host records remain available but this panel cannot query them')
          function ConnectionUnavailable() { return h('div', { className: 'p12-root', role: 'status' }, h('strong', null, tr('title')), h('p', null, '侧栏连接接口暂不可用；本地已保存记录不受影响。请查看宿主诊断或插件日志。')) }
          try { ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID, locale: NS }, ConnectionUnavailable)) } catch (error) { diagnose('main-panel', String(error?.message || error)) }
          return
        }
        const tabs = ctx.get?.('sidebarRightTabs') ?? ctx.sidebarRightTabs
        if (!tabs || typeof tabs.register !== 'function') { diagnose('main-panel', 'sidebarRightTabs.register is missing; right sidebar tab cannot be registered'); return }
        const sidebarRight = ctx.get?.('sidebarRight') ?? ctx.sidebarRight
        const workspace = ctx.get?.('uiWorkspace') ?? null
        const openSession = typeof workspace?.openSession === 'function' ? (sid) => workspace.openSession(sid) : null
        const Panel = createComponents(React, connection, tr, openSession)
        const openTab = typeof sidebarRight?.openTab === 'function' ? () => { try { sidebarRight.openTab(KIND) } catch (error) { diagnose('header-shortcut', String(error?.message || error)) } } : null
        function HeaderButton() { return h('button', { type: 'button', className: 'ssh-tr-head-btn', title: tr('guide'), 'aria-label': tr('title'), onClick: openTab }, h(TraceIcon, { size: 15 }), h('span', null, 'SSH Trace')) }
        let tabsRegistered = false
        try { ctx.effect(() => tabs.register({ id: ID, kind: KIND, priority: 'extension', title: () => tr('title'), guide: [{ id: 'ssh-trace', order: 60, title: () => tr('title'), description: () => tr('guide'), icon: TraceIcon }] }), 'ssh-trace: sidebar tab type'); tabsRegistered = true } catch (error) { diagnose('sidebar-tab-type', String(error?.message || error)) }
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID, locale: NS }, Panel))
        if (tabsRegistered && openTab) { try { ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({ name: 'conversation.session.header.utilities', id: 'ssh-trace', order: 60, locale: NS }, HeaderButton)) } catch (error) { diagnose('header-shortcut', String(error?.message || error)) } } else if (!openTab) diagnose('header-shortcut', 'sidebarRight.openTab is missing; entry hidden, main panel stays available')
      },
    }
  },
})
