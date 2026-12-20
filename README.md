# WorkBuddy MCP Bridge for Orca

让 Orca 里的 agent（Claude Code / Codex / …）直接调用 WorkBuddy 的工具：知识库搜索、腾讯文档、会议、邮箱、技能/插件管理、应用发布等。

WorkBuddy 是 Electron 桌面应用，没有独立 CLI，但它内置一个本地 Streamable-HTTP MCP 网关。本插件把该网关暴露成一个 Orca 的 MCP server，任何 agent 都能在对话中调用这些工具。

## 原理

- WorkBuddy 网关的地址和鉴权 token **每次会话动态分配**，只能通过 WorkBuddy 启动的 shell 里的 `CODEBUDDY_MCP_CONFIG` 环境变量拿到，不能写死。
- 插件 manifest 是公开的，Orca 明确禁止在 manifest 里放密钥，也不接受 `headers`。
- 因此本插件贡献一个 `command` 型 MCP server：一个 stdio↔HTTP 桥接器，在**运行时**读取 `CODEBUDDY_MCP_CONFIG`，把 Orca 的 JSON-RPC 请求转发到网关，再把响应写回。**manifest 里不含任何 URL 或 token**。

## 安装

从 Orca 的插件市场安装（本插件带 `orca-plugin` topic，会自动进入社区目录），或手动添加仓库：

Orca → Settings → Plugins → Add plugin → 填入：

```
https://github.com/yunloong-Y/orca-workbuddy-mcp
```

启用插件后，Orca 会要求审批一次（因为它贡献了一个 MCP server）。审批后，在 Settings → MCP servers → **From plugins** 下会看到 `workbuddy`，可按需选择它作用在哪些 agent / workspace 上。

在新会话里即可调用 WorkBuddy 工具；结构化 chat 用 `/mcp` 查看已接入的 server。

## 使用前提

- **必须从 WorkBuddy 启动的终端里启动 Orca**（例如 `open -a Orca` 从 WorkBuddy 的终端运行），这样 `CODEBUDDY_MCP_CONFIG` 才会被 Orca 及其子进程继承。从 Finder 双击启动 Orca 通常拿不到这个变量。
- 网关端口与 token 每次 WorkBuddy 会话都不同。会话切换后桥接器会在下次启动时自动读取新配置；若 Orca 正在运行，重启对应 agent 会话即可。
- 网关监听 `127.0.0.1`，只对运行 WorkBuddy 的这台机器可用。远程 / SSH host 需要在那台机器上单独配置。
- 桥接器只暴露 WorkBuddy 已经暴露的工具，不会放大权限；工具调用仍走 WorkBuddy 自己的鉴权。

## 安全说明

- manifest 是公开的，本插件**不含任何密钥、token 或固定网关地址**。
- 桥接器仅在本地进程内转发 JSON-RPC，不落盘、不写日志、不联网到外部主机（只连 `127.0.0.1` 的 WorkBuddy 网关）。
- 插件声明为 `declarative` 执行级别，不申请任何 host API capability。

## 验证

本地已验证：

- `orca plugin validate .` → `valid: true`
- 用 manifest 中确切的 command 启动桥接器 → `initialize` 成功，`tools/list` 返回 24 个 WorkBuddy 工具

## 文件

- `orca-plugin.json` — 插件 manifest（v2），内联了压缩后的桥接器
- `bridge.mjs` — 可读的桥接器源码（维护用）
- `bridge.min.mjs` — 压缩版（生成 manifest 内联脚本用）

## License

MIT
