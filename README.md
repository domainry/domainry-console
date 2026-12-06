# domainry-console

Domainry Console 是跨职业、跨客户端的企业共享控制面。它把 Identity、Audit、Notification、Monitoring 等 Source Owner 组合进一个 Runtime 进程，并只拥有 `EnterpriseSettings`、`DeviceRegistration`、`RoleModuleRelease`、`ClientPolicy`、`AssetBinding` 与 `CodeMessageBinding` 六类控制面事实。

## 本地运行

```bash
./scripts/run-local.sh
```

浏览器打开 `http://127.0.0.1:31800`。本地开发固定使用：

- 账号：`admin@example.com`
- 密码：`Domainry!123`
- 数据库：`data/console.db`
- Knowledge 原件：`data/knowledge-storage/documents`
- 端口：`31800`
- `must_change_password=false`
- Identity 浏览器回调：`http://127.0.0.1:31800/auth/callback`（`localhost` 同样登记）

Runtime 从同一个进程提供 Enterprise Console、Identity、各 Source Owner API 和 Console API，不需要 nginx 或第二个静态服务。

Console 登录页直接使用 Identity Browser Gateway：密码登录、MFA 验证、已启用的飞书/OIDC/SAML 等企业 Provider、授权码交换、HttpOnly Refresh Cookie 和退出登录都由同一 `/api/auth/*` 边界完成。生产环境必须通过 `IDENTITY_BROWSER_RETURN_URLS` 显式登记 Console 的 HTTPS `/auth/callback`，Console 不保存 Provider Token 或 Refresh Token。

通用容器镜像默认以 `APP_ENV=production` 启动，不内置管理员密码、JWT、Identity 数据加密密钥、Audit 导出密钥或本地 Knowledge 存储配置；这些值必须由部署系统注入。只在明确的本地开发环境设置 `APP_ENV=development`，此时仍使用上面的固定账号、单一 SQLite 和本地 Knowledge 原件目录。

Knowledge Module 默认启用本地原件存储和内置文档安全扫描，因此本地开发可以在同一个 Console 进程中保存、下载和预览原件。真实索引与检索由 `domainry-knowledge` 的 Provider 契约接入；完整配置后，管理员在资料库中绑定 `primary` 数据源，文档 Worker 才会把已通过安全扫描的版本送入索引：

```bash
export KNOWLEDGE_PROVIDER_BASE_URL='https://knowledge-provider.example.com'
export KNOWLEDGE_PROVIDER_API_KEY='replace-with-a-secret'
export KNOWLEDGE_PROVIDER_TEAM_ID='domainry'
export KNOWLEDGE_PROVIDER_KB_ID='enterprise'
export KNOWLEDGE_PROVIDER_DOCUMENT_MANAGEMENT=true
export KNOWLEDGE_PROVIDER_DOCUMENT_PERMISSION_IDS='["space:enterprise"]'
export KNOWLEDGE_PROVIDER_READ_PERMISSION_IDS='["space:enterprise"]'
```

`KNOWLEDGE_PROVIDER_WORKSPACE_ID` 未设置时使用 Runtime 解析出的当前 Tenant ID，浏览器不能覆盖。Provider 配置不完整时启动直接失败，不会把本地原件存储冒充为已具备远程索引能力。

生产环境强制 `KNOWLEDGE_FILE_STORAGE_DRIVER=s3`，并使用 AWS SDK 标准凭据链配置 `KNOWLEDGE_S3_REGION`、`KNOWLEDGE_S3_BUCKET`、可选 `KNOWLEDGE_S3_PREFIX`、`KNOWLEDGE_S3_ENDPOINT` 和 `KNOWLEDGE_S3_FORCE_PATH_STYLE`。本地开发固定使用 `local`，不会再建立第二个数据库。

初始 Tenant 会在同一事务中注册 `engineer@0.1.0` 的工程师 `RoleModuleRelease`，本地入口默认是 `http://127.0.0.1:4173/`。部署环境通过 Runtime 已有的启动参数覆盖真实发布地址和版本，不在前端硬编码发布记录：

```bash
export INITIAL_TENANT_APPLICATION_BOOTSTRAP_JSON='{"engineer_module_entry_path":"https://code.example.com/","engineer_module_version":"0.1.0"}'
```

这个参数只参与新 Tenant 的原子初始化；已有 Release 的升级继续使用 Enterprise Console 的版本化 Role Module 管理入口。

## 架构边界

- `backend/model.json` 只声明 Console 自有对象和角色授权。
- Identity 唯一拥有账号、组织、角色、Capability 与 Data Scope。
- Notification 唯一拥有收件箱和通知治理，Audit 唯一拥有不可变审计事件。
- Integration 唯一拥有 Web Push 订阅、VAPID 加密凭据和 Provider 调用；Console 只组合管理界面与权限。
- Console 不创建 Runtime、不读取代码与 Conversation 正文、不保存 Secret 明文。
- 浏览器、Desktop 和 Mobile 只调用 Console 的 `/api/code/*`；Console 依据 Identity Capability、Data Scope 和 DeviceRegistration 签发两分钟请求绑定上下文，Control 不接受浏览器长期管理 Token。
- Guard、Models、Budgets、Usage 和 Secrets 页面由 Console 服务端代理到各自 Source Owner；浏览器不持有服务间 Token、AdmissionToken，也没有 Secret Lease 兑换路由。
- 仓库只使用发布的 Go 模块与 HTTP 契约；不使用 builder、`go.work` 或源码 vendor。

## 外部 Source Owner

Console 默认连接：

- `domainry-guard`：`http://127.0.0.1:31930`
- `domainry-model`：`http://127.0.0.1:31940`
- `domainry-usage`：`http://127.0.0.1:31941`
- `domainry-secret`：`http://127.0.0.1:31942`

分别通过 `DOMAINRY_GUARD_ENDPOINT`、`DOMAINRY_MODEL_ENDPOINT`、`DOMAINRY_USAGE_ENDPOINT`、`DOMAINRY_SECRET_ENDPOINT` 覆盖地址。Console 的调用凭据必须使用四个不同、权限收紧的 Token 文件：

- `DOMAINRY_GUARD_TOKEN_FILE`
- `DOMAINRY_MODEL_TOKEN_FILE`
- `DOMAINRY_USAGE_TOKEN_FILE`
- `DOMAINRY_SECRET_TOKEN_FILE`

Token 文件至少 32 字符；本地使用 `0400/0600`，Kubernetes Secret 只允许 Console Pod 的专用 `fsGroup` 读取（`0440/0640`），不得向其他用户开放。Console 只向这些服务转发经过服务端身份确认的 tenant；浏览器提交的 `tenant_id` 会被覆盖。当前控制面读取要求 `enterprise_setting.read;all`，写入要求 `enterprise_setting.update;all`，不按角色名称猜权限；后续由各 Source Owner 发布正式 Capability 后再替换为细粒度授权。

编码控制代理还要求：

- `DOMAINRY_CODE_CONTROL_ENDPOINT`：默认部署指向 `http://domainry-code-control:31900`。
- `DOMAINRY_CODE_CONTEXT_KEY_FILE`：32 字节 base64url、无 padding 的 Console→Control 身份 HMAC，只挂载给 Console 和 Control；Runtime Conversation 使用独立 Ed25519 密钥对，私钥只属于 Control，Node/Runtime 只有公钥。

设备登记必须提交 Ed25519 私钥持有证明，服务端强制初始状态为 `registered`。Enterprise Console 会为当前租户与用户在浏览器 IndexedDB 中生成并保存 Ed25519 设备密钥，自动登记 Web 安装，并只把 Console 记录 ID 作为 `/api/code/*` 的设备上下文；私钥不会发给 Console。Desktop 与 Mobile 遵守同一登记协议。

只有拥有 `device_registration.update;all` 的管理员可以提升为 `trusted`、限制或撤销；普通用户不能把自己的设备直接设为可信。代码库与会话等低风险读取允许 `registered` 设备，高风险的 Environment 创建、Workspace 管理、快照变更和可信审批必须使用 `trusted` 设备。

Enterprise Console 已直接提供 RepositoryBinding、EnvironmentBlueprint、Environment 和 SessionIndex 页面。这些页面只通过 Console 的签名 BFF 访问 `domainry-code-control`，不会让浏览器接触共享签名密钥或 Control 管理凭据。

`Service Users` 页面直接使用 Identity 的服务账号与受管凭据契约。服务账号可分配 Service Role；
凭据按账号固定 Application Key，并显式声明 audience、grant 和到期时间。创建/轮换时 Token 只显示一次，
列表只展示 Credential ID、状态、到期和最后使用时间；停用账号、轮换或吊销都会使 Identity 的
credential-active 校验拒绝后续短期服务 Token。Console 不保存 Token 副本，也不实现第二套服务身份表。

AI 安全策略页通过 Console 的 Guard BFF 管理不可变策略版本、检测器版本和脱敏 Finding 队列。Console 强制写入当前 Identity tenant 与 actor；启停版本和复核 Finding 需要可信设备。批准与拒绝都只提交复核结论，AdmissionToken 不经过 Console 或浏览器；原客户端以相同 `message_id` 和消息事实精确重试后，Guard 才向 Runtime 签发绑定 Review ID 的一次性 Admission。

企业总览的安全风险数字由 Console 服务端使用独立 Guard 凭据查询当前租户的待复核 Finding `total`。Guard 不可达、凭据不可用或响应不符合契约时，指标状态为 `unavailable`，不会用 0 冒充权威事实。

运行告警数字通过 `DOMAINRY_MONITORING_ENDPOINT` 指向的 Monitoring 用户态 API 读取；Console 只转发当前请求的 Identity 凭据，Monitoring 继续执行 `monitoring.alert.read` 授权。默认开发地址为 `http://127.0.0.1:8090`，未授权、不可达或契约错误同样显示为 `unavailable`。

编码生命周期事件由 Runtime 发布，Control 和客户端不发布。Runtime 先用 `domainry-runtime` 应用凭据向当前 Console 的 Identity 交换短期服务 Token，再调用 `/console-code-events/v1/events`；Identity 策略必须把该应用限制为 audience `domainry-console` 和唯一 grant `console.code_events.publish`。`run.created/completed/failed` 与待审批事件先由 Console 以方法、target 和 owner 绑定的服务端签名上下文投影到 Control 的 SessionIndex，完成/失败和待审批事件再交给 Notification/Integration。浏览器不写 SessionIndex。Console 从认证 Principal 读取 Tenant，不接受事件正文覆盖租户；事件不携带 Prompt、代码、工具输出或原始错误。

客服/销售 Agent、Automation 和 Integration/Webhook 向编码 Runtime 转交消息时，先用各自 Identity 应用凭据交换 audience `domainry-console` 的短期服务 Token，再调用对应的 `/console-code-messages/v1/{agent|automation|integration}/workspaces/{workspaceID}/access`。三条路由分别要求 `console.code_messages.agent`、`console.code_messages.automation` 或 `console.code_messages.integration` grant；来源由已验签路由固定派生，正文不能覆盖。企业管理员还必须先在“服务投递授权”中启用精确的 `服务主体 + 来源 + Workspace` 绑定；租户级 grant 不能横向访问其他 Workspace。Console 返回一次性的 Runtime 连接票据与 Conversation Context，不返回 Guard 服务 Token；Control 再把服务主体、来源和 Workspace 绑定进 Ed25519 上下文，Runtime 仍通过同一 pending Envelope 与 Guard admission 链路处理消息。

同一服务 Token 还可调用 `/console-code-messages/v1/{agent|automation|integration}/workspaces/{workspaceID}/sessions/{sessionID}` 查询脱敏 Session Index。该路由复用来源 grant，但再次校验精确的服务主体、来源与 Workspace 绑定，并校验 Control 返回的 Session 确实属于路径中的 Workspace；响应只包含状态、最近 Run 和时间，不暴露租户、组织或用户归属字段。它供 Source Owner 在同步连接中断后确认原 Run 是否终态，不能作为 PR、部署或测试完成证明。

Go Source Owner 统一通过 `github.com/domainry/domainry-code-sdk` 完成上述 Token exchange、access 获取以及直连/Relay HTTP Prompt/Steer。Console 不接收消息正文；Source Owner 必须持久化 Workspace、Session、稳定 `message_id` 与内容指纹，失败后只能精确重试原消息。ACP 只用于 Goose 在 Runtime 内委派外部 Coding Agent Provider，不用于服务通信。

`DOMAINRY_CODE_SESSION_PUBLIC_URL` 配置通知点击后的工程师入口根地址，必须是绝对 HTTP(S) URL。Notification 将事件写入收件箱并路由到 Integration Web Push。企业管理员在通知页配置 VAPID 公钥、私钥和 Subject；私钥只写入 Integration 加密 Secret，不进入 Console 自有表或前端存储。每个浏览器/PWA 安装必须由当前用户显式启用通知，Service Worker 才会登记该设备订阅。

角色权限页直接使用 Identity 的版本化角色契约：租户角色定义、Capability、逐 Permission Data Scope 和字段权限都以 `X-Resource-Hash` / `Expected-Schema-Hash` 做并发控制，并要求幂等键和业务原因。用户角色分配仍在用户管理页完成；Console 不缓存 RoleSchema，也不实现第二套权限求值器。

用户管理页区分邮件邀请和管理员直接创建：邀请使用 Identity 一次性设密投递回执，Console 不接触明文密码；直接创建只在响应当次展示初始密码。账号停启、解锁、强制退出、MFA 撤销、角色分配和最终生效 Capability/Data Scope/字段权限都直接调用 Identity 权威 API。

组织管理页按 Identity 的 `path` 和 `depth` 展示真实层级，并使用权威组织 ID 选择父节点。OrganizationUnit 不承载“负责人”或业务属性：人员归属与经理关系属于 Identity User，额外组织业务事实属于对应 Source Owner Profile；`org`、`org_child`、`target_org` 策略在角色权限页按 Capability 配置。

## 打包

`./scripts/build.sh` 生成 `.build/product`：一个 `domainry-console` 可执行文件、`backend/model.json` 和 Runtime 原生 `frontend/source-owned-app.tar`。容器入口见 `Containerfile`，仍只启动一个 Console 进程。

