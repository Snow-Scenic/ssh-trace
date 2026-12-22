// A reply can select a fixed finding, never contribute text or an identifier to the UI.
// Every sentence shown to the user comes from this vocabulary; the model only chooses rows/keys.
export const findings = {
  // Every stored rule has at least one fixed semantic option; every reviewed step must receive exactly one.
  pwd_show: { label:'查看当前目录', rules:['pwd'],
    purpose:'查看当前工作目录路径', scope:'只读；不列出目录内容',
    risk:'不改变远端；输出可能包含目录名等路径信息', verify:'核对当前目录是否符合任务预期，分享前移除敏感路径' },
  ls_metadata: { label:'查看对象属性', rules:['metadata'],
    purpose:'查看目标本身的属性信息', scope:'只读；不展开目标下级内容',
    risk:'不改变远端；输出可能包含属主、权限或时间等元数据', verify:'核对目标属性是否符合预期，分享前移除敏感元数据' },
  ls_listing: { label:'列出目录条目', rules:['listing'],
    purpose:'查看目录中的条目', scope:'只读；结果受访问权限影响，未识别到递归',
    risk:'不改变远端；输出可能包含文件名、大小或时间等信息', verify:'核对列出的条目是否符合预期，分享前移除敏感名称' },
  ls_recursive: { label:'递归列出目录条目', rules:['listingTree'],
    purpose:'递归查看目录及其子目录中的条目', scope:'只读遍历下级目录；范围比普通列表更大',
    risk:'不改变远端；大量文件名和目录结构可能出现在输出中', verify:'核对遍历范围与输出是否截断，分享前移除敏感名称' },
  ssh_version: { label:'查看本机 SSH 客户端版本', rules:['sshVersion'],
    purpose:'查询本机 OpenSSH 客户端版本', scope:'只读；不建立连接，不执行远端命令',
    risk:'不改变远端；只返回本地客户端版本信息', verify:'如需判断兼容性，结合服务端版本政策核对' },
  ssh_algorithms: { label:'查看本机 SSH 客户端算法', rules:['sshQuery'],
    purpose:'查询本机 SSH 客户端支持的算法', scope:'只读；不建立连接，不执行远端命令',
    risk:'不改变远端；只返回本地客户端支持的算法名称', verify:'核对算法列表是否符合连接兼容性与安全策略' },
  ssh_effective_config: { label:'检查本机生效的 SSH 配置', rules:['sshConfig'],
    purpose:'检查本机 SSH 客户端对目标生效的配置', scope:'只读；不建立连接，不执行远端命令',
    risk:'不改变远端；输出可能含主机名、用户名、代理命令等连接参数', verify:'核对匹配的主机与生效选项，分享前移除敏感连接信息' },
  ls_hidden: { label:'列出隐藏项', rules:['hidden','hiddenTree'],
    purpose:'连同隐藏项一起列出目录', scope:'只读；结果可能包含以点开头的配置和凭据文件',
    risk:'不改变远端；隐藏项常含密钥或环境配置', verify:'核对是否需要隐藏项，分享前移除敏感条目' },
  mkdir_create: { label:'新建目录', rules:['mkdir'],
    purpose:'新建一个目录', scope:'只影响目标路径；目标已存在时普通创建通常失败',
    risk:'可能在已有路径上失败；不会删除已有内容', verify:'核对目标路径是否已存在及父目录状态' },
  mkdir_parents: { label:'创建多级目录', rules:['parents'],
    purpose:'按需创建目标及其缺失的父目录', scope:'可能新增目标之外的多级父目录',
    risk:'父目录可能在预期范围之外被创建', verify:'核对哪些层级原本已存在' },
  rmdir_empty: { label:'移除空目录', rules:['rmdir'],
    purpose:'移除目标空目录', scope:'仅目标空目录，不递归',
    risk:'目录非空时通常失败；不会删除其中的文件', verify:'核对目录是否为空及删除后的目录状态' },
  rm_files: { label:'移除文件', rules:['remove'],
    purpose:'移除指定的文件或链接', scope:'仅列出的目标，未识别递归选项',
    risk:'目标可能包含重要文件，删除后可能无法恢复', verify:'核对目标清单和最近可恢复副本' },
  rm_tree: { label:'递归删除', rules:['tree'],
    purpose:'递归移除目标及其下级内容', scope:'覆盖目标所在的整棵子树',
    risk:'目标下的全部内容都可能被删除，且难以恢复', verify:'核对递归范围、例外项和可恢复备份' },
  chmod_mode: { label:'修改权限', rules:['chmod'],
    purpose:'修改目标权限模式', scope:'仅目标本身',
    risk:'没有原始权限对照，无法判断访问范围扩大还是收紧', verify:'核对新权限、原权限与实际访问者' },
  chmod_subtree: { label:'递归修改权限', rules:['subtree'],
    purpose:'递归修改目标及后代的权限模式', scope:'覆盖整棵子树',
    risk:'子树中依赖原权限的服务或用户可能受影响', verify:'核对子树内例外项和权限基线' },
  chmod_owner_tree: { label:'递归设置所有者权限', rules:['ownerTree'],
    purpose:'递归设置所有者权限，且不赋予同组或其他用户普通权限位', scope:'覆盖整棵子树',
    risk:'仍可能收紧既有权限，影响依赖原权限的访问者', verify:'核对权限变化前基线及现有服务账号' },
  chmod_write: { label:'授予写权限', rules:['writable'],
    purpose:'修改权限并授予同组或其他用户写位', scope:'仅目标本身',
    risk:'同组或其他用户可能改写目标内容', verify:'核对同组和其他用户是否确实需要写权限' },
  chmod_write_tree: { label:'递归授予写权限', rules:['writableTree'],
    purpose:'递归授权，使同组或其他用户获得写权限', scope:'覆盖目标及其全部后代',
    risk:'原本受限的同组或其他用户可能改写整棵子树中的文件', verify:'核对子树范围以及是否必须开放写权限' },
  restart_service: { label:'重启服务', rules:['restart'],
    purpose:'重启系统服务', scope:'目标服务；操作期间可能短暂不可用',
    risk:'命令返回不代表服务已经恢复健康', verify:'优先核对服务健康状态和近期错误日志' },
  service_start: { label:'启动服务', rules:['serviceStart'],
    purpose:'启动目标服务', scope:'目标服务；启动过程可能改变其运行状态',
    risk:'命令返回不代表服务已开始正常监听', verify:'核对服务健康状态和近期错误日志' },
  service_stop: { label:'停止服务', rules:['serviceStop'],
    purpose:'停止目标服务', scope:'目标服务；会中断依赖它的访问',
    risk:'停止后服务不可用，且不确认是否会被自动拉起', verify:'确认停服是否影响其他依赖服务以及恢复方式' },
  service_reload: { label:'重新加载服务', rules:['serviceReload'],
    purpose:'重新加载目标服务配置', scope:'目标服务；操作期间可能短暂中断',
    risk:'命令返回不代表新配置已生效或正确', verify:'核对服务健康状态和近期错误日志' },
  service_boot: { label:'调整开机自启设置', rules:['serviceBoot'],
    purpose:'调整服务的开机自启设置；旧记录未区分是否同时尝试启动或停止', scope:'只反映开机自启设置相关操作；当前运行状态是否改变未经确认',
    risk:'无法仅凭该记录判断当前服务是否被尝试启动或停止', verify:'核对当前自启状态与实际运行状态' },
  service_enable_boot: { label:'仅启用开机自启', rules:['serviceEnableBoot'],
    purpose:'设置服务开机自启，不包含立即启动', scope:'只影响开机行为；不直接启动当前服务',
    risk:'当前运行状态是否改变未经确认；开机行为可能与预期不符', verify:'核对当前自启设置与实际运行状态' },
  service_disable_boot: { label:'仅取消开机自启', rules:['serviceDisableBoot'],
    purpose:'取消服务开机自启，不包含立即停止', scope:'只影响开机行为；不直接停止当前服务',
    risk:'当前运行状态是否改变未经确认；开机行为可能与预期不符', verify:'核对当前自启设置与实际运行状态' },
  service_enable_now: { label:'启用自启并尝试启动服务', rules:['serviceEnableNow'],
    purpose:'设置开机自启，并尝试立即启动服务', scope:'影响开机行为，并可能改变当前运行状态',
    risk:'命令返回不代表服务已启动成功或已进入健康状态', verify:'核对自启状态、运行状态和近期服务日志' },
  service_disable_now: { label:'取消自启并尝试停止服务', rules:['serviceDisableNow'],
    purpose:'取消开机自启，并尝试立即停止服务', scope:'影响开机行为，并可能中断当前运行中的服务',
    risk:'命令返回不代表服务已停止，且可能影响依赖它的访问', verify:'确认停服影响、当前运行状态和恢复方式' },
  daemon_reload: { label:'重载服务管理器配置', rules:['daemonReload'],
    purpose:'让 systemd 重新读取单元文件', scope:'不直接重启任何服务',
    risk:'新的单元配置在后续启动或重启时才生效', verify:'核对哪些服务需要随之重启或重新加载' },
  service_status: { label:'查看服务状态', rules:['serviceStatus'],
    purpose:'查询服务运行或启用状态', scope:'只读，不改变服务',
    risk:'结果仅代表查询时刻，不保证持续可用', verify:'如需决策，结合近期日志和再次查询确认' },
  chmod_owner_exec: { label:'为所有者增加执行位', rules:['ownerExec','ownerExecTree'],
    purpose:'用符号模式为所有者增加执行位', scope:'目标对象；带递归选项时覆盖整棵子树',
    risk:'同组和其他用户不因此获得执行位；最终权限仍取决于原有模式', verify:'核对原权限以及是否确实需要执行位' },
  chmod_group_unwrite: { label:'移除同组和其他用户写位', rules:['groupUnwrite','groupUnwriteTree'],
    purpose:'用符号模式移除同组和其他用户的写位', scope:'目标对象；带递归选项时覆盖整棵子树',
    risk:'不推断读、执行位或最终完整权限', verify:'核对原权限与仍需访问该对象的用户' },
  chmod_symbolic: { label:'符号模式修改权限', rules:['symbolicMode','symbolicTree'],
    purpose:'用符号模式修改目标权限', scope:'目标对象；带递归选项时覆盖整棵子树',
    risk:'没有原始权限对照，无法判断访问范围是扩大还是收紧', verify:'核对原权限、符号模式含义与目标范围' },
  chmod_reference: { label:'参照其他对象设置权限', rules:['referenceMode','referenceTree'],
    purpose:'把目标权限设置为与参考对象一致', scope:'参考对象只读；目标对象可能改变，递归时覆盖子树',
    risk:'具体模式未知，无法判断访问范围变化方向', verify:'核对参考对象的实际权限与目标是否符合预期' },
  touch_file: { label:'创建或更新时间戳', rules:['touch'],
    purpose:'创建空文件或更新目标时间戳', scope:'仅目标路径',
    risk:'目标不存在时会新建空文件；已存在时只更新时间，不改内容', verify:'核对目标路径是否原本存在以及时间变化是否符合预期' },
  copy_files: { label:'复制文件或目录', rules:['copy'],
    purpose:'复制来源到目标路径', scope:'未识别到递归选项，通常只处理文件或直接子项',
    risk:'目标路径可能被覆盖', verify:'核对来源、目标以及目标是否已存在' },
  copy_tree: { label:'递归复制目录', rules:['copyTree'],
    purpose:'递归复制来源目录及其内容', scope:'来源目录及其下级内容',
    risk:'目标目录中的同名内容可能被覆盖', verify:'核对来源范围、目标位置和覆盖情况' },
  truncate_file: { label:'调整文件大小', rules:['truncate'],
    purpose:'设置目标文件长度，可能缩短、清空或扩展原有内容', scope:'仅调整目标文件内容长度；文件不存在时默认可能新建，使用 no-create 选项时不创建',
    risk:'原有内容可能被截断而丢失；扩展文件不等于恢复原有数据', verify:'核对目标文件原本大小与用途、是否可恢复，以及操作后的实际大小和内容' },
  move_data: { label:'移动或重命名', rules:['move'],
    purpose:'移动或重命名文件或目录', scope:'来源路径消失，目标路径出现',
    risk:'目标已存在时可能被覆盖；跨设备移动可能失败', verify:'核对来源、目标路径以及目标是否已存在' },
  chown_owner: { label:'修改所有者或所属组', rules:['chown'],
    purpose:'修改目标的所有者或所属组', scope:'仅目标对象',
    risk:'访问权限可能随之改变，影响原所有者或新所有者的访问', verify:'核对原所有者、新所有者及目标范围' },
  chown_tree: { label:'递归修改所有者或所属组', rules:['chownTree'],
    purpose:'递归修改子树的所有者或所属组', scope:'覆盖目标及其全部后代',
    risk:'整棵子树的访问权限都可能改变', verify:'核对原所有者、新所有者及子树中的例外项' },
  transfer_candidate: { label:'文件传输', rules:['transfer'],
    purpose:'通过 scp 或 sftp 传输文件', scope:'传输方向、完成情况和远端变化无法单独确认',
    risk:'可能覆盖远端文件或遗漏文件', verify:'核对传输方向、目标路径和远端文件清单' },
  connect_candidate: { label:'建立连接', rules:['connect'],
    purpose:'建立交互式 SSH 连接', scope:'连接内部执行的命令不可见',
    risk:'后续操作没有被逐步观察', verify:'如需留痕，改用可解析的远程命令形式' },
  generic_query: { label:'查询类命令（未细分）', rules:['other'],
    purpose:'记录了查询类迹象；具体命令、参数和查询对象未细分',
    scope:'已记录为查询类步骤，访问范围与输出内容以实际命令为准',
    risk:'通常用于只读查看，但未展开的选项仍可能影响状态，不能仅凭分类保证无改动',
    verify:'核对脱敏命令、实际参数与输出，分享前移除敏感信息' },
  generic_create: { label:'新建类命令（未细分）', rules:['other'],
    purpose:'记录了新建类迹象；具体新建目录、链接或其他对象未细分',
    scope:'已记录为新建类步骤，目标范围与后续用途未展开',
    risk:'可能在远端新增文件、链接或其他对象；实际结果未确认',
    verify:'核对脱敏命令、目标路径、原有内容及执行回执' },
  generic_modify: { label:'修改类命令（未细分）', rules:['other'],
    purpose:'记录了修改类迹象；具体命令和修改方式未细分',
    scope:'已记录为可能写入或改变远端状态的步骤，具体目标与范围未细分',
    risk:'可能改变、覆盖、移动或截断数据；实际影响与结果需核对命令和回执',
    verify:'核对脱敏命令、目标、选项、备份情况与执行回执' },
  generic_delete: { label:'删除类命令（未细分）', rules:['other'],
    purpose:'记录了删除类迹象；具体删除对象和范围未细分',
    scope:'已记录为可能移除或破坏目标的步骤，具体对象与递归范围未展开',
    risk:'目标可能被永久移除、覆盖或破坏；是否可恢复未确认',
    verify:'核对脱敏命令、目标、递归范围与可恢复备份，再决定是否清理' },
  generic_system: { label:'系统变更类命令（未细分）', rules:['other'],
    purpose:'记录了系统设置、服务或环境变更迹象；具体命令和对象未细分',
    scope:'可能影响权限、服务、账号、配置或设备状态，具体范围未展开',
    risk:'系统状态可能改变并影响正在运行的服务或访问；实际结果未确认',
    verify:'核对脱敏命令、影响对象、当前状态、回滚条件与恢复方式' },
  generic_device: { label:'设备相关命令（未细分）', rules:['other'],
    purpose:'记录了设备相关操作迹象；具体命令和交互对象未细分',
    scope:'可能影响设备、网络或消息状态，实际目标与范围未展开',
    risk:'设备或依赖它的运行状态可能受影响；实际结果未确认',
    verify:'核对脱敏命令、设备目标、当前状态及必要的人工复核' },
  generic_run: { label:'运行类命令（未细分）', rules:['other'],
    purpose:'已记录为运行类或尚未细分的可见步骤；程序内部行为未展开',
    scope:'仅确认存在并记录该步骤，具体进程、目标与影响未知',
    risk:'可能执行未知程序或脚本，可能读取、写入或改变状态，不能仅凭命令名判断',
    verify:'核对脱敏命令、参数、执行回执与远端实际状态，再判断是否需要授权或回滚' },
  unknown_operation: { label:'其他可见操作（未细分）', rules:['other'],
    purpose:'已记录该远端步骤，但动作类别与具体语义未细分',
    scope:'仅确认存在这个可见步骤；参数、目标和执行结果未展开',
    risk:'实际影响范围未知', verify:'核对脱敏命令、执行回执及远端实际状态' },
  conditional_step: { label:'条件执行', when:'conditional',
    purpose:'作为条件链中的一步执行', scope:'只有前序命令成功时才可能执行',
    risk:'前序失败时本步骤可能没有执行', verify:'先核对前一步的退出状态，再判断本步骤是否有机会执行' },
  call_failed: { label:'调用失败', when:'failed',
    purpose:'位于工具报告失败的调用中', scope:'调用可能在中途中断',
    risk:'中断前可能已发生部分变更，单步结果未确认', verify:'核对失败位置及中断前已发生的变更' },
}

const GENERIC_FINDINGS = {
  query:'generic_query', create:'generic_create', modify:'generic_modify', delete:'generic_delete',
  system:'generic_system', device:'generic_device', run:'generic_run',
}
function optionKeys(row) {
  if (row.rule === 'other') {
    const options = [GENERIC_FINDINGS[row.action] || 'unknown_operation']
    if (row.conditional === true) options.push('conditional_step')
    if (row.failed === true) options.push('call_failed')
    return options
  }
  return Object.keys(findings).filter(key => {
    const finding = findings[key]
    if (finding.when === 'conditional') return row.conditional === true
    if (finding.when === 'failed') return row.failed === true
    return finding.rules.includes(row.rule)
  })
}

// Batch-level hypotheses selected only when the local rules cannot settle relationship or verification priority.
// The model chooses fixed keys; all wording below is local and never model-authored.
export const relations = {
  multi_step_order: { label:'按原序逐步核对',
    summary:'本轮包含多个步骤，应按发生顺序核对每步的前置条件与影响；整体返回不代表每一步都已执行或成功。' },
  conditional_chain: { label:'条件步骤可能未执行',
    summary:'存在条件执行步骤；前序失败时后续步骤可能没有运行，应先核对前置步骤状态再判断本步影响。' },
  failed_partial_check: { label:'失败前步骤仍需核查',
    summary:'所在调用报告失败；失败前已经执行的步骤仍可能改变状态，不能只检查失败位置。' },
  verification_present: { label:'已包含后续只读核查',
    summary:'高风险步骤后包含只读查询，可作为部分核查依据；仍需确认查询对象与变更对象一致且结果没有被截断。' },
  verification_missing: { label:'缺少后续只读核查',
    summary:'本轮存在高影响步骤，但未看到其后的只读查询；建议补充针对性只读核查，避免仅依赖命令返回。' },
  lifecycle_cleanup: { label:'创建与清理流程',
    summary:'本轮包含新建后移除的步骤，可能是在验证对象创建与清理；应确认移除对象就是本轮新建对象，且没有额外遗留。' },
  mixed_operations: { label:'混合影响需分别核对',
    summary:'本轮包含多种类型的高影响操作，需要分别确认变更范围、执行条件与结果，不能合并推断。' },
  priority_delete: { label:'优先核查删除范围',
    summary:'若只能优先核查一项，先确认删除目标、范围及可恢复性，再处理其他步骤。' },
  priority_permission: { label:'优先核查权限变化',
    summary:'若只能优先核查一项，先确认权限模式、递归范围与受影响用户，判断是否符合预期。' },
  priority_service: { label:'优先核查服务状态',
    summary:'若只能优先核查一项，先核对服务当前运行与健康状态以及是否出现中断，再检查其他步骤。' },
  priority_system: { label:'优先核查系统配置',
    summary:'若只能优先核查一项，先确认系统配置变更的实际对象、范围与当前状态，再处理其他步骤。' },
  priority_data: { label:'优先核查数据变更',
    summary:'若只能优先核查一项，先确认复制、移动或覆盖目标及备份情况，再处理其他步骤。' },
  priority_failed: { label:'优先核查失败位置',
    summary:'若只能优先核查一处，先确认失败调用中断的位置及此前已发生的变更。' },
}

const PERMISSION_RULES = new Set(['chmod','subtree','writable','writableTree','ownerTree','ownerExec','ownerExecTree','groupUnwrite','groupUnwriteTree','symbolicMode','symbolicTree','referenceMode','referenceTree','chown','chownTree'])
const SERVICE_RULES = new Set(['restart','serviceStart','serviceStop','serviceReload','serviceBoot','serviceEnableBoot','serviceDisableBoot','serviceEnableNow','serviceDisableNow','daemonReload'])
const DATA_RULES = new Set(['touch','copy','copyTree','move','transfer'])
function riskKind(row) {
  if (row.action === 'delete' || row.rule === 'tree' || row.rule === 'remove' || row.rule === 'rmdir') return 'delete'
  if (PERMISSION_RULES.has(row.rule)) return 'permission'
  if (SERVICE_RULES.has(row.rule)) return 'service'
  if (DATA_RULES.has(row.rule) || row.action === 'modify' || row.action === 'transfer') return 'data'
  if (row.action === 'system' || row.action === 'device') return 'system'
  return null
}
function relationKeys(batch) {
  const rows = Array.isArray(batch.context) && batch.context.length ? batch.context : batch.map(x => x.row)
  const keys = []
  if (rows.length >= 2) keys.push('multi_step_order')
  if (rows.some(r => r.conditional === true)) keys.push('conditional_chain')
  if (rows.some(r => r.failed === true)) keys.push('failed_partial_check')
  const risky = rows.map((r, i) => riskKind(r) || (r.failed === true) ? i : -1).filter(i => i >= 0)
  const lastRisk = risky.at(-1)
  if (lastRisk !== undefined) keys.push(rows.slice(lastRisk + 1).some(r => r.action === 'query') ? 'verification_present' : 'verification_missing')
  const createAt = rows.findIndex(r => r.action === 'create' || ['mkdir','parents','touch'].includes(r.rule))
  if (createAt >= 0 && rows.slice(createAt + 1).some(r => r.action === 'delete')) keys.push('lifecycle_cleanup')
  const kinds = new Set(rows.map(riskKind).filter(Boolean))
  if (rows.length >= 2 && kinds.size >= 2) keys.push('mixed_operations')
  if (kinds.has('delete')) keys.push('priority_delete')
  if (kinds.has('permission')) keys.push('priority_permission')
  if (kinds.has('service')) keys.push('priority_service')
  if (kinds.has('system')) keys.push('priority_system')
  if (kinds.has('data')) keys.push('priority_data')
  if (rows.some(r => r.failed === true)) keys.push('priority_failed')
  return keys
}
export function relationOptionsFor(batch) {
  return relationKeys(batch).filter(k => Object.hasOwn(relations, k))
}
export function candidates(rows, offset = 0) {
  const batch = []
  for (const [order, row] of rows.entries()) {
    const options = optionKeys(row)
    if (options.length) batch.push({row,options,order})
  }
  // Prefer destructive, permission and failed steps to routine conditional queries; never mix up the selected refs.
  const rank = x => x.row.action === 'delete' || x.row.failed || ['writable','writableTree','tree','restart','serviceStop','serviceReload','serviceEnableNow','serviceDisableNow','serviceEnableBoot','serviceDisableBoot'].includes(x.row.rule) ? 0 :
    x.options.some(o => o !== 'conditional_step') ? 1 : 2
  const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0
  const selected = batch.sort((a,b) => rank(a) - rank(b) || a.order - b.order).slice(start, start + 12)
  Object.defineProperty(selected, 'context', { value: rows.map(r => ({ action:r.action, rule:r.rule, conditional:Boolean(r.conditional), failed:Boolean(r.failed) })), enumerable:false })
  return selected
}

export const MAX_OVERALL_REVIEWS = 3

export function requestFor(batch) {
  const overallOptions = relationOptionsFor(batch)
  return {
    maxTokens:1200, timeoutMs:60000,
    system:'Review every SSH step in this batch. For every step ref 1..N choose exactly one option key from that ref\'s own options. Every option key stands for a fixed interpretation of purpose, scope, risk, verification or cross-step relationships. Do not restate command names or local rule text. You may additionally choose up to three distinct overall conclusions for ref 0 from overallOptions. Use only exact option keys listed for that ref. Do not return a step key for ref 0 or an overall key for a step. Return a single JSON array of [ref,"option"] pairs and nothing else: exactly one pair for every ref 1..N, plus zero to three ref 0 pairs when overall conclusions add value. Do not omit or repeat any step, even when its only option appears obvious. No reasoning, prose or code fences. Example: [[1,"chmod_write_tree"],[2,"conditional_step"],[3,"rm_files"],[0,"verification_missing"]].',
    prompt:JSON.stringify({
      overallOptions,
      steps:batch.map(({row,options},i) => ({
        ref:i+1, action:row.action, rule:row.rule, conditional:row.conditional,
        callFailed:row.failed, options,
      })),
    }),
  }
}

function normalizePairs(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value)
    let wrapped
    for (const name of ['pairs','selections','results','findings','choices','items']) {
      if (Array.isArray(value[name])) { wrapped = value[name]; break }
    }
    if (!wrapped && entries.length === 1 && Array.isArray(entries[0][1])) wrapped = entries[0][1]
    if (!wrapped && entries.length > 0 && entries.length <= 12 + MAX_OVERALL_REVIEWS && entries.every(([k,v]) => /^\d+$/.test(k) && typeof v === 'string')) {
      wrapped = entries.map(([k,v]) => [Number(k),v])
    }
    if (!wrapped) return
    value = wrapped
  }
  if (!Array.isArray(value)) return
  let list = value
  if (list.length === 2 && Number.isSafeInteger(list[0]) && typeof list[1] === 'string') list = [list]
  if (list.length > 12 + MAX_OVERALL_REVIEWS) return
  const pairs = []
  for (const entry of list) {
    if (Array.isArray(entry) && entry.length === 2) pairs.push(entry)
    else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const ref = entry.ref ?? entry.step
      const key = entry.option ?? entry.key ?? entry.finding
      if (ref === undefined || typeof key !== 'string') return
      pairs.push([ref, key])
    } else return
  }
  return pairs
}

function replyPairs(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) return
  const text = raw.trim().replace(/^(?:\s*<(?:think|thinking)>[\s\S]*?<\/(?:think|thinking)>\s*)+/i, '').trim()
  const fenced = []
  for (const match of text.matchAll(/```(?:json)?\s*([\s\S]*?)\s*```/gi)) fenced.push(match[1].trim())
  for (const candidate of [...fenced.reverse(), text]) {
    let value
    try { value = JSON.parse(candidate) } catch { continue }
    if (typeof value === 'string') { try { value = JSON.parse(value) } catch { continue } }
    const pairs = normalizePairs(value)
    if (pairs) return pairs
  }
}

export function verify(batch, answer) {
  if (answer?.isAnswered !== true || !Array.isArray(batch) || !batch.length) return
  const pairs = replyPairs(answer.text)
  if (!pairs || pairs.length < batch.length || pairs.length > batch.length + MAX_OVERALL_REVIEWS) return
  const overallOptions = relationOptionsFor(batch)
  const selected = new Map(), chosenRelations = new Set()
  for (const [ref, key] of pairs) {
    if (ref === 0) {
      if (typeof key !== 'string' || chosenRelations.size >= MAX_OVERALL_REVIEWS) return
      const option = overallOptions.find(o => o === key || relations[o].label === key)
      if (!option || chosenRelations.has(option)) return
      chosenRelations.add(option)
      continue
    }
    const item = Number.isSafeInteger(ref) && batch[ref-1]
    if (!item || typeof key !== 'string' || selected.has(item.row)) return
    const option = item.options.find(o => o === key || findings[o].label === key)
    if (!option) return
    selected.set(item.row,findings[option])
  }
  if (selected.size !== batch.length) return
  Object.defineProperty(selected, 'relations', { value:[...chosenRelations].map(o => relations[o]), enumerable:false })
  return selected
}

export function findingLines(finding) {
  return ['用途：' + finding.purpose, '范围：' + finding.scope, '风险：' + finding.risk, '核查：' + finding.verify]
}
export function relationLine(relation) {
  return relation.label + ' · ' + relation.summary
}
