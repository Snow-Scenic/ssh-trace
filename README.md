# SSH Trace

SSH Trace 为 DeepSeek Harness Desktop 与 Claude Desktop 本地 Code 会话提供本地 SSH 调用观察、规则说明和可选 AI 解读。插件被动读取宿主提供的工具事件，把一次 SSH 调用拆成可见步骤，展示脱敏命令、操作类型、重点与失败线索，并支持筛选、搜索、复制和导出。它不提供 SSH 执行器，不连接主机，也不重放命令。

当前版本 **0.2.0**，当前为预览版。DeepSeek Harness 兼容范围 `>=0.3.0-rc.1 <1.0.0-0`，已在 `0.3.0-rc.3` 验证；Claude Desktop 本地 Code 版已在 Claude Code 2.1.354 与 2.1.355 上通过官方组件测试。

## 界面预览

### Claude Desktop · 本地 Code

| AI 复核关闭：本地规则 | AI 复核开启：逐步骤固定词表结论 |
|:---:|:---:|
| [![Claude AI 复核关闭](docs/images/05-claude-ai-off.png)](docs/images/05-claude-ai-off.png) | [![Claude AI 复核开启](docs/images/06-claude-ai-on.png)](docs/images/06-claude-ai-on.png) |

两图使用合成记录制作界面布局预览，开启图中的 AI 字段取自固定词表。图中的示例包含最近 7 天本地历史、按调用分组的步骤、脱敏命令、单步 `AI 语义结论` 和跨步 `AI 整体结论`：每个送审步骤得到一条属于自己的解读，整体结论列在步骤之外。

### DeepSeek Harness

#### 一次调用拆成四条操作

下面这条调用只作为示例数据，不会执行：

```text
ssh demo@host.example "ls -ld demo; mkdir 'demo/Trial A'; ls -ld 'demo/Trial A'; rmdir 'demo/Trial A'"
```

| 拆开前 | 在 SSH Trace 中查看 |
|:---:|:---:|
| [![四段命令挤在一次调用里](docs/images/01-before.png)](docs/images/01-before.png) | [![同一调用拆成四条操作](docs/images/02-after.png)](docs/images/02-after.png) |
| 静态示意 | 生产组件渲染，AI 摘要为模拟回填 |

界面把这条调用拆成四条操作：查询 `demo`、尝试创建 `demo/Trial A`、查询该目录、尝试移除它。操作类型来自可见命令迹象，执行结果由回执单独说明；外层调用成功时，其中每一步仍可能尚未确认，因此图中各步保持“待确认”。四条操作保留原顺序与同一来源，默认按轮次分组，也可展开、折叠或切换为连续列表。

#### AI 关闭与开启

下面以 `chmod -R 777 project` 为例。两图使用相同的数据、主题、宽度和滚动位置。

| 关闭 AI：仅显示本地规则 | 开启 AI：按需解读 |
|:---:|:---:|
| [![关闭AI时仅显示本地规则](docs/images/03-ai-off.png)](docs/images/03-ai-off.png) | [![开启AI时显示范围与风险说明](docs/images/04-ai-on.png)](docs/images/04-ai-on.png) |

关闭时，右侧仍显示脱敏命令、执行回执线索和本地规则说明。开启后，当前会话模型可以按需读取冻结证据并写回简短解读，指出递归范围、权限位含义和同组或其他用户可写带来的风险；实际效果仍以独立回执为准。

## 功能

- **可见步骤完整记录**：外层 `ssh`、`scp`、`sftp` 调用被识别后，宿主事件中可见的远端步骤逐条写入记录。命令词表决定说明精度：`truncate` 有专门的文件大小说明，未细分命令按查询、新建、修改、删除、系统、设备或运行等动作类别获得保守解读。
- **共用命令模型**：DeepSeek Harness 与 Claude 使用同一套解析、分类和脱敏逻辑。共享模型支持 `truncate` 的 `-s/--size`、`-r/--reference`、`-c/--no-create`、多目标及常见单位；修正 `systemctl --version`/`--help`/`get-default`、`service --status-all` 与 `sed -Ei`/`sed -ni` 的误分类；带输出重定向的语句不再被套用单一已知命令语义。
- **筛选、搜索与导出**：DeepSeek Harness 支持按全部、重点、删除、修改、失败和操作类型筛选，并导出 TXT、CSV、JSON。Claude 原生 Pane 支持 7 天／30 天范围、统计卡筛选、类型标签、页内搜索、步骤展开、紧凑复制与本地历史清理。
- **脱敏命令**：展开步骤或复制结果时显示脱敏后的实际命令。密码、私钥块、Cookie、令牌、API key、认证头、URL 凭据以及常见命令的凭据参数替换为 `[REDACTED]`；主机、账号、路径和普通参数保留。脱敏命令只保存在本地面板历史或会话内存中，不写入离线 HTML 或 AI 请求。
- **DSH 侧栏能力**：保留原有侧栏、历史查询、重点筛选、离线导出和只读历史查询；来源、设备、操作类型和失败状态在各视图中保持一致。

## AI 解读

### Claude Desktop

在面板中点击「AI 复核 · 关闭」，确认后启用。开启时自动复核最近 7 天保留的可复核记录，包括开启前保存的记录，随后继续处理本会话的新操作；批次最多 12 步，循环送审全部可复核步骤。

- 每次请求通过宿主 `$.model.complete` 使用当前对话选择的模型（`$.session.model()`），不固定 `haiku`，也不另配模型或 API key。
- 每个送审步骤必须从自己的固定词表选项中选择恰好一条解读，覆盖用途、范围、风险与核查；另可从整体选项中选择 0–3 条不重复的跨步结论，例如权限优先级、验证缺失、条件链和失败影响。单批输出上限 1200 tokens，超时 60 秒。
- 遗漏步骤、重复步骤或整体结论、跨引用、使用词表外选项或超出数量时整批拒绝，保留本地规则；不部分写入，不自动重试或更换模型。回复格式不符、宿主拒绝或超时后停止后续批次并保留本地规则。
- 关闭复核会停止尚未发送的批次并丢弃迟到回复。AI 结论仅保存在当前会话内存，不写入插件本地历史或离线报告；确认文案会提示分批请求可能增加 token 用量与费用。

Claude 本地历史保存在插件自己的键值存储中，默认展示最近 7 天，可按需切换到 30 天，每页 7 次调用且只读取当前页正文。每次调用保存脱敏命令（最多 1024 字符）、每步的序号、动作、规则键、条件标记和省略数。超过 30 天的记录自动清理；「清空本地历史」经二次确认后只删除 `ssh-trace:h1:` 前缀的键。

### DeepSeek Harness

侧栏顶部的「AI 解读」控制按需解读，使用当前会话模型，不另配提供方或 API Key。开启后，下一次已准入的真实模型步骤会在原输入后收到一次通用提醒：当本任务、当前工作区保留有开启前最近 7 天内且已结算的记录时，模型可按提示调用 `ssh_trace_search` 读取脱敏证据，再用 `ssh_trace_annotate` 将短结论写回当前会话内存。同一开启状态只提醒一次；关闭后重新开启，下一次满足条件的模型步骤会再次提醒。

单操作调用的按需解读显示在对应步骤卡片；多步骤调用保留整次调用范围，工具回执通过 `displayed` 与 `hiddenMultiStep` 说明显示位置，避免把整次说明归到某个兄弟步骤。结论不写入长期历史或离线报告；提醒和模型行为取决于当前会话模型是否调用工具，以及何时安排该轮模型请求。

### 本地数据与隐私

- **被动观察**：SSH Trace 不提供 SSH 执行器，不读取远端文件系统，也不执行界面中的示例。宿主未上报的工具事件、后台进程、二次跳转和脚本内部内容不在可见范围内。
- **持久化前脱敏**：认证信息、私钥、常见令牌、Cookie、写入正文和过长内容会先脱敏、省略或标记截断。Claude 面板历史只保存脱敏命令与固定规则步骤；原始工具回显不保存。
- **本地存储**：DeepSeek Harness 数据保存在本机 DSH 存储域，默认保留 90 天，可选 30、90 或 180 天，并支持只读历史查询和手动清理。Claude 历史保存在插件私有存储。记录不上传，也不附带遥测或云同步。
- **子代理标签脱敏**：宿主事件带有子代理字段时，只显示固定已知角色名或会话内 HMAC 短标识；未知角色匿名化，主代理类型不会误标为子代理。

## 安装与更新

### DeepSeek Harness Desktop

推荐使用 DSH Desktop `0.3.0-rc.3`。两种安装方式任选一种，同一个插件只保留一份安装。

1. **GitHub 安装**：在插件管理器选择「添加插件」，输入 `https://github.com/Snow-Scenic/ssh-trace`。宿主会安装自己的副本，修改本地开发目录不会更新这份安装。
2. **本地安装**：从 [Releases](https://github.com/Snow-Scenic/ssh-trace/releases/latest) 下载 `ssh-trace-dsh-0.2.0.zip`，解压到固定目录，以其中的 `ssh-trace/` 作为本地插件目录；也可克隆源码后在根目录执行 `npm ci --omit=dev --ignore-scripts` 再添加本地目录。运行依赖为 `zod` 4.6.6。
3. 确认包名 `@local/dsh-ssh-trace`、版本 **0.2.0**、已启用，并显示应用成功。
4. 打开会话右侧「开始」，点击 **SSH Trace**，或点击对话标题栏的 **SSH Trace** 按钮。无需先建立 SSH 连接。

升级前等待正在运行的会话结束，再通过插件管理器更新或重新启用。右侧面板「覆盖与设置 → 宿主接口兼容性」会显示实际运行的插件版本与宿主版本。卸载由宿主插件管理器完成；已有插件记录可在插件仍可用时到「覆盖与设置」清理。

### Claude Desktop · 本地 Code

1. 从 [Releases](https://github.com/Snow-Scenic/ssh-trace/releases/latest) 下载 `ssh-trace-claude-0.2.0-preview.zip`，解压到固定目录。目录顶层包含 `.claude-plugin/marketplace.json` 与 `ssh-trace/`。
2. 在 Claude Desktop 的本地 Code 会话中打开 **+ → Add plugins** 或插件管理页，将解压目录添加为本地插件市场，选择 `ssh-trace@ssh-trace-preview`，检查来源与权限后安装。
3. 支持本地市场命令的会话也可执行：

```text
/plugin install ssh-trace --marketplace D:/Plugins/ssh-trace-claude
```

4. 新开本地 Code 会话，输入 `/ssh-trace` 打开原生面板。已有会话空闲时可用 `/reload-plugins` 加载新版本。停用或卸载在 **Plugins → Manage plugins** 中完成。

Claude 适配范围是本地 Code 会话中通过 Bash 或 PowerShell 发起的直接 SSH 调用。Chat、Cowork、WSL 以及仅本机安装插件时的远程 SSH 工作区不在当前适配范围内。更完整的入口、限制与隔离复测命令见 [适配说明](adapters/README.md)。

## 已知限制

- 命令解析基于保守的静态文本模型，不解释任意 shell 方言、动态变量、通配符展开或真实符号链接；未知选项、未知目录切换、外部脚本以及脚本中嵌套的远程命令会回退为动作级记录或遗漏。普通 `cat`、`grep`、`awk`、`tar`、`gzip`、`rsync`、`dd` 等命令可能只有动作级保守解读。
- 每次调用最多保留 256 条操作。超出时界面和导出结果会列出识别数、保留数、遗漏数及遗漏的风险操作数；证据不完整时，不推断整轮只读或无风险。
- 规则说明与 AI 结论用于复核线索，实际执行效果以独立回执和主机状态为准。模型回复质量和工具调用时机取决于当前会话模型、提供方与组织策略。
- AI 提醒、检索或写回会增加当前会话的 token 用量，可能产生额外费用；实际用量以模型提供方计量为准。

## 兼容性与验证

| 客户端 | 范围 | 验证情况 |
|---|---|---|
| Claude Desktop 本地 Code | Claude Code 2.1.354、2.1.355，Bash、PowerShell 直接 SSH 调用 | 最终预览包通过官方 `plugin validate` 与 `plugin test` **30/30**；组件测试使用工具替身与模拟模型回复 |
| DeepSeek Harness Desktop | `>=0.3.0-rc.1 <1.0.0-0`，推荐 `0.3.0-rc.3` | 在真实 Web 宿主的无窗口隔离环境中验证安装、面板挂载、RPC、窄屏暗色、存储与重启；兼容性报告为 `ok` |

自动化回归覆盖观察与拆分、命令模型、分类审计、脱敏、固定词表校验、本地历史分页与清理、批量复核边界、打包白名单和界面文案。测试使用合成事件、隔离存储与模型回复替身，不连接远程主机，也不产生付费模型调用。

## 开发与测试

```bash
npm run check
npm test
npm run package:previews
```

`npm run check` 检查宿主、客户端、适配器和共享模块的语法。`npm test` 使用 Node 内置测试运行器。`npm run package:previews` 在 `dist/` 生成预览目录、发布 ZIP 与 `checksums-<版本>.txt`；目标目录已存在时拒绝覆盖，可用 `-- <输出目录> [预览目录名]` 指定新位置。

浏览器用例会自动查找本机 Chrome 或 Edge，以及 DSH 的共享 React。可通过 `SSH_TRACE_CHROME`、`SSH_TRACE_DSH_REACT_DIR`、`DSH_INSTALL_DIR` 或 `DSH_NODE_EXECUTABLE` 指定资源。README 配图在 `SSH_TRACE_GENERATE_README=1` 时由专用用例重新生成；普通测试只核对图片哈希。

## 许可证

本项目采用 [MIT License](LICENSE)，版权署名为 **Snow-Scenic**（2026）。唯一直接运行依赖为 `zod` 4.6.6（MIT），由 npm 按锁文件安装。仓库不包含 DSH 宿主本体、专有源码或 React 运行时副本。
