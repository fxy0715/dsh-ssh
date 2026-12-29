# dsh-ssh

<img src="./icon.svg" width="64" alt="SSH 服务器插件图标">

为 **DeepSeek Harness（DSH）** 添加 SSH 服务器舰队：在侧边栏管理多台服务器，Agent 即可获得两个工具（列出服务器、在指定服务器执行命令），你直接用自然语言让它巡检和运维。

## 基本信息

| 项目 | 内容 |
| --- | --- |
| 包名 | `@local/dsh-ssh` |
| 当前版本 | `1.1.1` |
| 插件形态 | Harness 本地 Bundle，Host 端持有 SSH 连接，Client 端有状态条 |
| 依赖 | `ssh2`（纯 JS SSH2 实现）、`@deepseek-ai/dsh-tools`、`@deepseek-ai/schemastery` |
| Agent 工具 | `ssh_list_servers`、`ssh_exec` |
| 服务器配置 | 侧边栏面板，兼容插件配置和 `cordis.patch.yml` |
| 密码存储 | 当前 profile 的 Harness 凭据库，绝不写入配置文件 |

## 使用

1. 点击侧边栏底部的 **SSH 服务器**，再选择 **添加服务器**。可粘贴 `ssh -p 2222 user@host` 或 `ssh user@host -p 2222`，也可手动输入后按回车或移开焦点，自动填入名称、主机、端口和用户名。IPv6 地址可用 `dev@::1` 或 `dev@[::1]`。插件只解析字段，不会执行粘贴的命令。
2. 选择密码认证或私钥认证。私钥路径指向运行 DSH Host 的机器。使用已有加密私钥时，可在插件配置中通过 `passphraseKey` 指定口令引用。
3. 点击 **测试连接** 或 **保存**。首次连接会显示主机地址和 SHA256 指纹。通过可信渠道与管理员核实后，点击 **信任并继续**。确认前不会向 SSH 服务器发送密码。已保存的指纹发生变化时连接会被阻止，请先核实原因。
4. **测试连接** 使用独立连接进行认证，显示耗时，不执行命令，也不保存草稿。点击 **保存** 会重新验证连接，成功后写入凭据库。已保存的服务器立即可供 Agent 使用。
5. 在列表按名称、主机或用户名搜索。选择 **编辑** 可查看指纹、修改信息或更新密码。同一主机、端口、用户和指纹下，密码留空可沿用已保存的密码。选择 **删除** 需再次确认。

面板的服务器和密码存储在当前 profile 的 `dsh-ssh/servers` 凭据记录中。面板编辑或删除原配置条目后，会按原名称覆盖或隐藏它，重启后仍然生效，不写回 YAML。删除会移除面板中的对应密码，旧版独立凭据记录保留。已下发的命令可以继续执行。

## 可选的 YAML 配置

仍可在插件配置预先声明服务器。若暂不填写 `hostFingerprint`，请从面板编辑并核实指纹后保存。


```yaml
- id: dsh-ssh
  config:
    commandTimeoutMs: 30000
    idleTimeoutMs: 300000
    maxOutputChars: 65536
    servers:
      - name: web-1
        host: 203.0.113.10
        port: 22
        username: root
        hostFingerprint: "SHA256:<替换为已核实的主机指纹>"
        authType: password
      - name: db-1
        host: db.internal
        username: deploy
        hostFingerprint: "SHA256:<替换为已核实的主机指纹>"
        authType: privateKey
        privateKeyPath: C:\Users\me\.ssh\id_ed25519
```

## 使用示例

在会话里用自然语言指挥 Agent。

```text
列出可用的 SSH 服务器
在 web-1 上看一下磁盘占用和内存
在 db-1 上查看 postgres 容器状态，如果有异常就重启它
```

Agent 会调用 `ssh_list_servers` / `ssh_exec` 完成操作并汇报 stdout、stderr 和退出码。

## 工具说明

- `ssh_list_servers`：列出已配置服务器（名称、地址、认证方式、密码是否已存储）。
- `ssh_exec { server, command, timeoutMs? }`：在一台服务器上执行一条 shell 命令；每次调用独立（无跨调用的 `cd`/环境变量，链式步骤用 `&&`）；默认超时 30 秒（可到 300 秒），超时包含建连时间，到期返回已收到的输出并标记 `timedOut`；输出按 `maxOutputChars` 截断。

- 建连期间取消的命令不会下发。命令一旦交给 SSH，超时或取消会尝试关闭通道，远程进程仍可能继续运行。重试前请检查远端状态。
- `idleTimeoutMs` 默认为 300000 毫秒，范围为 1000 到 86400000 毫秒。最后一条命令结束后开始计时。修改密码后新命令使用新连接，已下发命令可继续执行。

## 安全边界（务必阅读）

- **升级提示** 旧版仅按名称保存的密码记录会保留，但不再自动读取。配置指纹后请在侧边栏重新录入一次。密码只会在同一认证目标下沿用。私钥文件只引用路径，私钥口令通过 `passphraseKey` 引用凭据库。
- **主机身份** 密码和私钥认证都校验主机指纹。主机密钥轮换后，先通过可信渠道核实新指纹，再删除旧条目并重新添加。
- **命令真实执行**：Agent 通过 `ssh_exec` 在服务器上运行真实命令；破坏性操作（重启/删除/覆盖）请依赖 Agent 的确认流程并在会话中把守。
- Agent 工具对当前 profile 的所有会话可用；不希望某些会话使用时，用 Agent 预设的 `tools.restrict` 屏蔽 `ssh_exec`。

## 本地开发

```powershell
node --test tests/*.test.js  # 本地模拟和回环 SSH 测试
pnpm check   # 等价于 node --check index.js && node --check client.js
```

| 文件 | 用途 |
| --- | --- |
| `index.js` | 配置校验、ssh2 连接池、两个 Agent 工具、凭据 RPC |
| `client.js` | 侧边栏服务器管理、测试连接与首次指纹确认 |
| `cordis.patch.yml` | Bundle patch（含各服务器配置） |
| `locale/` | 插件元信息与状态条文案 |

## 收藏与分组

点击星标收藏并置顶。在「更多」里输入或选择分组后点击「应用」，留空可移出分组。收藏和分组随服务器配置保存。列表支持分组、收藏和最近使用筛选。最近使用按本次运行中命令完成的时间排序，测试耗时单独展示，重启后清空。

「更多」可复制主机地址、用户名、SSH 命令或复制配置。复制配置需重新命名并核对指纹，不复制密码。
