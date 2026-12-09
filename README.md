# praxis-console

Praxis Console 是跨职业、跨客户端的企业共享控制面。它把 Identity、Audit、Notification、Monitoring 等 Source Owner 组合进一个 Runtime 进程，并只拥有 `EnterpriseSettings`、`DeviceRegistration`、`RoleModuleRelease`、`ClientPolicy`、`AssetBinding` 与 `CodeMessageBinding` 六类控制面事实。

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

Knowledge 后端 Module 默认启用本地原件存储和内置文档安全扫描。真实索引与检索由 `domainry-knowledge` 的 Provider 契约接入；完整配置后，文档 Worker 才会把已通过安全扫描的版本送入索引。Console Shell 不再编译 `@domainry/knowledge-ui`、Knowledge Transport、菜单或搜索 DTO；管理界面只有在部署目录包含 `domainry-knowledge` 自己发布并签名的 Source Owner Module 后才出现，空目录时不会提供一个绕过目录合同的内置 Knowledge 页面：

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
- Domainry Knowledge 管理前端只能由受签名 Source Owner Catalog 注入；Console 不静态依赖其 UI Package，也不拥有其 Transport、菜单或搜索 DTO。
- Code 管理界面和业务 DTO 由 `praxis-control` Source Owner 模块提供。浏览器只通过 Console 的 Audience/Path/Method/Header 收窄 Fetch Broker 调用 Control 管理 API；Console 不再提供 `/api/code/*` BFF，也不签发可替用户调用 Control 的浏览器上下文。
- Source Owner 管理页按签名模块逐步下沉；Usage 与 Identity 已发布自己的模块。Guard、Model 和 Secret 的旧页面、业务 DTO、BFF、静态 Token 文件和 Console Action 定义已经物理删除；它们在各自服务发布签名模块前安全不可用，不能恢复为 Console 代理。浏览器不得持有服务间 Token、Admission Token 或 Secret Lease 兑换能力。
- 仓库只使用发布的 Go 模块与 HTTP 契约；不使用 builder、`go.work` 或源码 vendor。

## 外部 Source Owner

### 可信前端模块目录

Console Shell 不再通过源码依赖复制 Source Owner 页面。部署系统把每个 Source Owner 发布的完整 `praxis-console-source-module-v1` 描述和对应 ES Module 交给离线签名工具；工具重新计算 Bundle SHA-256、核对描述中的 SRI、验证签名私钥确实属于固定公钥，然后在一个全新的 `0700` Staging Directory 中写出 `catalog.json` 和 `catalog.sig`。签名私钥必须是仅 Owner 可读的 `0600` 文件，不进入 Console 镜像、环境变量、浏览器或运行中 Console 进程。

```bash
go run ./backend/cmd/module-catalog-sign \
  -revision release-2026-12-08 \
  -descriptor /release/praxis-identity/module.json \
  -module /release/praxis-identity/praxis-identity-module.v0.1.0.js \
  -descriptor /release/praxis-llm-usage/module.json \
  -module /release/praxis-llm-usage/praxis-llm-usage-module.v0.1.0.js \
	-descriptor /release/praxis-secret/module.json \
	-module /release/praxis-secret/praxis-secret-module.v0.1.0.js \
  -descriptor /release/praxis-control/module.json \
  -module /release/praxis-control/praxis-control-module.v0.1.0.js \
  -private-key /run/deployment-secrets/module-catalog.key \
  -trusted-public-key /etc/praxis-console/module-catalog.pub \
  -out-directory /release/catalog-2026-12-08
```

部署只把验证完成的新目录挂载给 Console，再原子切换 Release；工具拒绝复用既有输出目录，避免原地改写 live Catalog 时出现 JSON/Signature 半更新。Console 启动读取以下三项配置：

- `PRAXIS_CONSOLE_MODULE_CATALOG_FILE`
- `PRAXIS_CONSOLE_MODULE_CATALOG_SIGNATURE_FILE`
- `PRAXIS_CONSOLE_MODULE_CATALOG_PUBLIC_KEY_FILE`

三项全部缺失时 Console 使用空目录，不执行 Source Owner JavaScript；缺少任意一项、文件为符号链接或组/其他用户可写、Ed25519 签名错误、合同含未知字段、Entry 非同源固定版本路径、Digest/SRI 不一致时启动失败。浏览器只读取经过 Human Bearer 保护的 `/api/console/modules`，按当前 Identity Capability 生成菜单，再以原生 SRI Script 加载同源 `/praxis/modules/{module}/{version}/...js`。Shell 只向模块注入 Locale、Capability Predicate 和 Audience/Path/Method/Header 收窄的 Fetch Broker，不传 Session、Tenant 对象或 Token；Source Owner API 仍必须独立执行 Tenant、Capability 和 Data Scope 校验。

本地多服务开发按 Source Owner 设置 `VITE_PRAXIS_IDENTITY_PROXY_TARGET`、`VITE_PRAXIS_LLM_USAGE_PROXY_TARGET`、`VITE_PRAXIS_SECRET_PROXY_TARGET` 和 `VITE_PRAXIS_CONTROL_PROXY_TARGET`。Vite 将 `/praxis/modules/praxis-identity`、`/praxis/management` 分别转到 Identity，将 `/praxis/modules/praxis-llm-usage`、`/api/usage-management` 分别转到 Usage，将 `/praxis/modules/praxis-secret`、`/api/secret-management` 分别转到 Secret，将 `/praxis/modules/praxis-control`、`/api/control-management` 分别转到 Control；浏览器始终看到 Console 同源路径，每个 Owner 仍只启动自己的唯一服务端口。生产统一 Edge 必须提供相同不可变路径，同时为 HTML 响应补充 `frame-ancestors 'none'`、`X-Content-Type-Options: nosniff` 和同源资源策略；Console 自带 Meta CSP 已限制 Script、API 和 Worker 来源，但 Meta CSP 不能实现 `frame-ancestors`。

Console 不连接 Guard、Model 或 Secret 的管理 API，也不读取它们的服务凭据。三个 Source Owner 必须在自己的唯一端口发布签名 `praxis-console-source-module-v1` 前端和 Human Principal 管理 API；统一 Edge 暴露同源路径，Console Fetch Broker 只注入当前用户 Bearer，各服务继续独立校验 Tenant、精确 Capability、Data Scope、Origin 和写入确认。未发布模块时菜单不存在，不能用静态 Token BFF 临时补回。

`praxis-llm-usage` 不再通过 Console 的静态 Token BFF 接入。它在自己的唯一服务端口发布版本化前端模块和 Human Principal 管理 API，统一 Edge 将 `/praxis/modules/praxis-llm-usage/...` 与 `/api/usage-management/v1/...` 暴露为 Console 同源路径；Console 的受限 Fetch Broker 只注入当前用户 Bearer，Usage 服务仍独立校验精确 Capability 和 Data Scope。

设备登记必须提交 Ed25519 私钥持有证明，服务端强制初始状态为 `registered`。Enterprise Console 会为当前租户与用户在浏览器 IndexedDB 中生成并保存 Ed25519 设备密钥，自动登记 Web 安装；私钥不会发给 Console。设备事实不得再被 Console 包装成 Control 浏览器凭据，Desktop 与 Mobile 也必须直接遵守对应 Source Owner 的身份合同。

只有拥有 `device_registration.update;all` 的管理员可以提升为 `trusted`、限制或撤销；普通用户不能把自己的设备直接设为可信。代码库与会话等低风险读取允许 `registered` 设备，高风险的 Environment 创建、Workspace 管理、快照变更和可信审批必须使用 `trusted` 设备。

Enterprise Console 已物理删除 RepositoryBinding、EnvironmentBlueprint、Environment、SessionIndex、服务投递授权页面、Code Client、静态导航、总览快捷入口、`/api/code/*` 与 `/console-code-messages/*` 路由及对应 Action Definition。Control 资源只能由签名 Source Owner 模块进入 Shell；Console 不连接 Control，不持有 Control Endpoint/HMAC，不替 Human、Runtime 或其他服务生成可跨租户的调用上下文。

`Service Users` 页面直接使用 Identity 的服务账号与受管凭据契约。服务账号可分配 Service Role；
凭据按账号固定 Application Key，并显式声明 audience、grant 和到期时间。创建/轮换时 Token 只显示一次，
列表只展示 Credential ID、状态、到期和最后使用时间；停用账号、轮换或吊销都会使 Identity 的
credential-active 校验拒绝后续短期服务 Token。Console 不保存 Token 副本，也不实现第二套服务身份表。

AI 安全策略页与安全风险指标必须由 `praxis-llm-guard` Source Owner 模块发布并使用当前 Human Principal 查询。Console 总览在 Guard 尚未发布该合同前只报告 `not_connected`，不持有 Guard 凭据，也不会用 0 冒充权威事实。

运行告警数字通过统一 Edge 上的 Monitoring 用户态 API 读取；Console 只转发当前请求的 Identity 凭据，Monitoring 继续执行 `monitoring.alert.read` 授权。服务端回环地址由 `PRAXIS_CONSOLE_INTERNAL_ENDPOINT` 指向，默认开发地址为 `http://127.0.0.1:31800`；未授权、不可达或契约错误同样显示为 `unavailable`。

编码生命周期事实只由 Runtime Event Log 产生，Runtime 不持有 Console、Notification 或 Control 凭据，也不向 Console 同步投影。Runtime 外 Enterprise Adapter 按 Cursor 消费低敏事实并调用对应 Source Owner；当前 `/console-code-events/v1/events` 只接受 Identity 验证的 `praxis-console` Audience 与精确 `console.code_events.publish` Grant，用于把已脱敏的完成、取消、失败和待审批事实交给 Notification/Integration，不处理 `run.created`，不写 Control SessionIndex，也不接收 Prompt、代码、工具输出或原始错误。

Agent、Automation 和 Integration/Webhook 向编码 Runtime 投递消息时必须由它们自己的 Source Owner 通过 Identity、Control 和 Runtime 的正式短期合同完成。Console 不签发连接票据或 Conversation Context、不保存 Workspace 投递授权、不查询 SessionIndex，也不接收消息正文。ACP 只用于 Goose 在 Runtime 内委派外部 Coding Agent Provider，不用于服务通信。

`PRAXIS_CODE_SESSION_PUBLIC_URL` 配置通知点击后的工程师入口根地址，必须是绝对 HTTP(S) URL。Notification 将事件写入收件箱并路由到 Integration Web Push。企业管理员在通知页配置 VAPID 公钥、私钥和 Subject；私钥只写入 Integration 加密 Secret，不进入 Console 自有表或前端存储。每个浏览器/PWA 安装必须由当前用户显式启用通知，Service Worker 才会登记该设备订阅。

角色权限页直接使用 Identity 的版本化角色契约：租户角色定义、Capability、逐 Permission Data Scope 和字段权限都以 `X-Resource-Hash` / `Expected-Schema-Hash` 做并发控制，并要求幂等键和业务原因。用户角色分配仍在用户管理页完成；Console 不缓存 RoleSchema，也不实现第二套权限求值器。

用户管理页区分邮件邀请和管理员直接创建：邀请使用 Identity 一次性设密投递回执，Console 不接触明文密码；直接创建只在响应当次展示初始密码。账号停启、解锁、强制退出、MFA 撤销、角色分配和最终生效 Capability/Data Scope/字段权限都直接调用 Identity 权威 API。

组织管理页按 Identity 的 `path` 和 `depth` 展示真实层级，并使用权威组织 ID 选择父节点。OrganizationUnit 不承载“负责人”或业务属性：人员归属与经理关系属于 Identity User，额外组织业务事实属于对应 Source Owner Profile；`org`、`org_child`、`target_org` 策略在角色权限页按 Capability 配置。

## 打包

`./scripts/build.sh` 生成 `.build/product`：一个 `praxis-console` 可执行文件、`backend/model.json` 和 Runtime 原生 `frontend/source-owned-app.tar`。容器入口见 `Containerfile`，仍只启动一个 Console 进程。

