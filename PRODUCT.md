# Domainry Console 产品边界

## 第一阶段目标

`domainry-console` 提供跨职业共享的身份与平台能力。它不承载编码 Runtime、客服流程、销售流程或经营驾驶舱。

## 真实参与者与权限边界

| 参与者 | 范围 | 目标 | 权限来源 |
| --- | --- | --- | --- |
| 平台管理员 | 当前租户全部数据 | 管理账号、组织、角色、设备、客户端策略、角色模块和通知治理 | Identity 有效权限 + Runtime `all` 数据范围 |
| 工程师 | 当前租户内自己的设备；租户共享模块与策略 | 进入工程师模块、维护自己的设备、使用个人通知收件箱 | Identity 角色分配 + Runtime `owner`/`all` 数据范围 |
| Runtime/队列工作进程 | 非业务参与者 | 执行存储、通知同步和后台任务 | 保留发起人的 Principal，不创建额外业务角色 |

## 能力归属

| 需求 | 唯一所有者 | 产品入口 |
| --- | --- | --- |
| 登录、用户、组织、角色定义、角色分配、Capability、Data Scope | Domainry Identity | 产品登录/改密/会话；公开管理 Feature 挂载到产品 Shell |
| 设备 | Runtime Object `device_registration` | `/devices` |
| 客户端配置 | Runtime Object `client_policy` | `/client-policies` |
| Role Module 注册 | Runtime Object `role_module_release` | `/role-modules` |
| 工程师角色入口 | `RoleModuleRelease` + Domainry Client | 当前阶段由模块 Release 注册，不在 Console 内执行 Agent |
| 通知收件箱、偏好和通知治理 | Domainry Notification | `/notifications` 与 `/notification-governance` |

## 主要旅程

1. 用户登录；若会话要求修改密码，只能进入改密门禁；否则进入受保护 Shell。
2. 平台管理员通过 Identity 公开页面管理用户、组织、角色、Capability 和 Data Scope。
3. 平台管理员分页管理 Role Module Release、设备、客户端策略、企业设置与资产绑定；每次提交都经过 Runtime 权限、Data Scope、幂等和审计边界。
4. 工程师查看可用角色模块，进入工程师入口，并分页管理自己名下的设备。
5. 用户通过 Notification 公开客户端查看、读取、归档通知并维护个人偏好；管理员通过公开治理页面管理通知策略。

## 明确不做

- 不在本仓库实现编码 Workspace、Node、Runtime、Run 或 Event Log。
- 不复制 Identity/Notification 的表、HTTP 状态机或私有管理前端。
- 不根据角色名做前端鉴权；导航与路由只使用会话的有效 permission。
- 不使用第二套租户模型、前端 mock 后端、Builder CLI、Blueprint、Manifest、`go.work` 或 vendored Go 源码。
