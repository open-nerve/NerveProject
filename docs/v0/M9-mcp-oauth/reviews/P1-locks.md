# P1-A5 提交顺序、授权主体与并发证据

[规格](../specs/P1-contracts-ports.md) · [计划 T6](../plans/P1-contracts-ports.md) · [顺序端口](../../../../server/internal/modules/mcp/app/fence.go) · [并发屏障与负对照](../../../../server/internal/modules/mcp/app/fence_test.go)

## 端口约束

P1 在 MCP 应用层用事务端口替身验证，未动原业务锁、路由、凭证或数据库。以下“原生”列描述现有代码，“接入”列给出后续不可越过的顺序。P2 负责真实资格行、交互、授权锁和数据库回滚夹具，P4 起负责操作、租约、步骤回执和业务接入。仅通过本页测试不能开放分支。

[事务装配](../../../../server/internal/bootstrap/transactions.go)将写请求、后台作业、外发及清理、只读快照分开。内层事务加入外层，最外层决定等待边界。请求锁等超时为 server_busy，提交结果不明需查回执。不得先开事务再调会等写闸的 Execute。读请求在受限只读快照内先判可见范围再查、聚合和分页，出站前用独立新读复核有效性。读快照不持写保护，不能用于提交判定。

[StepFence.Protect](../../../../server/internal/modules/mcp/app/fence.go) 适用于已有工作区的一次委托步骤。调用者必须取自原命令上下文，委托主体与其相同，仅携带服务端核准的绑定。原生最后一项必要资源锁已经到手后，同一写事务按以下顺序执行。

1. workspace 提供稳定资格行，键为工作区 ID、用户 ID，关系结束与恢复都留存。调用者和所有依赖人取共享，任何入口改角色、终止或恢复关系对该目标取排他。两键升序，同键合并至最强模式一次取得，禁止先共享再升级。缺行必须安全创建或拒绝，不能视为“无需保护”。
2. 涉及本人决定或消费批准时，对浏览器定位摘要取共享并校验代次。换号对同一定位取排他。授权按 grant ID 共享，撤销或替换取排他。执行按 operation ID 保护租约，接管取排他。按 operation ID 和步骤序号互斥保护回执，首写没有行也须受保护。若不需本人审批，可省略浏览器保护，是否需要审批由服务端锁内规则独立检查。仅撤销、登录、原生变更等路径只取相关子集。
3. 全部取齐后才以同一写事务的新语句重读凭证、原生角色、成员代次、实际目标和影响范围、批准、grant 版本、租约代次及回执。预检、早期查询和缓存均无证明力。任何错误整步回滚，禁止按猜测重做。持有至业务效果、原有同步事件和唯一回执一起提交或回滚。曾改过资格再恢复时，检查关系代次和当前角色两项。
4. 人工确认、等写闸、外部存储和 HTTP 外发一律在事务外。不得在持有后序保护时回头取得前序原生资源锁。新增隐式行锁、事件订阅者或级联也要审查等待顺序。不能预锁或证明同序的路径保持关闭。操作租约由独立短事务认领，恢复任务只可排他隔离旧执行者和核对回执，不能代人批准或执行。

## 逐路径核对

表中 S 为共享，N 为 FOR NO KEY UPDATE，U 为 FOR UPDATE，X 为排他。表中“步骤”均包含资格行之后所需的浏览器 S、grant S、租约保护、步骤回执 X、新读复判和同提交。批准消费所需浏览器绑定不得缺失。通常只有原资产或账号路径先取账号凭证锁，不能假设所有工作项命令已经取得该锁。

| 分支与依据 | 原生预检、闸、事务及最后资源 | 接入及等待边界 |
|---|---|---|
| [普通更新](../../../../server/internal/modules/issue/app/lock.go#L111)、[更新核心](../../../../server/internal/modules/issue/app/update_core.go#L82)、[评论](../../../../server/internal/modules/issue/app/comments.go#L42) | 原生身份、输入、项目和对象预检 → 一次按 ID 升序进入项目闸 → 写事务 → 项目 N → 重读工作项、权限和归档条件。正文涉及图片时另经 LockContent 锁定内容 | 项目锁不覆盖工作区资格。待实际文件、受影响人及原生资源确定后取操作者与依赖人 S，再取步骤。变化、无变化均只记录实际结果，禁止再发事件。更新与留言分原命令、分别取闸与回执 |
| [收集箱受理](../../../../server/internal/modules/issue/app/triage_intake.go#L80) | 预检 intake、写闸、事务、项目 N、复查归档和开关、按时刻判迁移和默认状态。受理先记 intake 和活动，随后在同一事务调用 updateLocked | 受理与状态移动是同一步。先完成实际影响和资源核对，操作者 S 加步骤，等待后需重新判时效条件。复用原时刻规则，按原顺序发事件。不能在 updateLocked 二次申请写闸 |
| [工作项删除](../../../../server/internal/modules/issue/app/delete_issue.go#L66)、[子树](../../../../server/internal/modules/issue/app/delete_core.go#L44) | 原先按创建者、项目管理、收集箱状态预检。项目闸、事务、项目 N、重读和复判后按子树逐表软删，每项一个原事件 | P4 先证明跨项目关系和文件可完整判定，并冻结子树和文件集合，预取可能冲突的原生资源。操作者及相关账号 S 加批准步骤，锁内复算文件类 X 和宿主权限。不能从现有项目 N 推断工作区角色不变 |
| [草稿发布](../../../../server/internal/modules/issue/app/lock_draft_publish.go#L20)、[资产转移](../../../../server/internal/modules/issue/app/publish_draft.go#L31) | 草稿和项目预检 → 一次项目闸 → 写事务 → 工作区 S → 项目 N → 草稿 U → 按存储内容准备创建 → LockDraftAssets | 在实际内容、引用与文件均锁定后，对操作者、依赖人 S 加步骤。先复核发布、建单、字段和转移，再同事务建单、迁移、消费草稿与步骤回执。禁止提前锁 grant 后补资产锁 |
| [项目成员](../../../../server/internal/modules/project/app/lock.go#L181)、[改角色](../../../../server/internal/modules/project/app/update_member.go#L46)、[移除](../../../../server/internal/modules/project/app/remove_member.go#L42)、[添加](../../../../server/internal/modules/project/app/add_members.go#L55) | 无项目闸。写事务中先定位，工作区 S、必要时目标工作区成员 S、项目 N，重读目标关系与原生限制。移除不传 targets，不能假定已锁目标工作区成员 | 操作者 S、受影响账号 X 合并排序，委托再取步骤。原生入口同样对实际改变人取 X。恢复旧行要重读旧角色、关系代次和变角限制。禁止按反向用户顺序逐人执行 |
| [工作区变角](../../../../server/internal/modules/workspace/app/update_member.go#L64)、[退出](../../../../server/internal/modules/workspace/app/leave_workspace.go#L42)、[结束关系](../../../../server/internal/modules/workspace/app/end_membership.go#L31)、[项目级联](../../../../server/internal/modules/project/app/cascade.go#L46) | 变角事务内先 [LockCaller](../../../../server/internal/modules/identity/app/credential_lock.go#L49)，再定位、工作区 N、重读和更新。普通管理员降为成员可以不碰项目。降访客要再锁项目。本人退出先锁工作区并查唯一管理员，结束时依次清邀请、终止成员、锁定项目并级联，失败可回滚 | 普通降权对目标 X，即使未终止关系。若为退出或降访客，必须先锁齐级联资源或在原事务末次取保护并能整体回滚，禁止先取资格 X 再等项目。本人既是操作者又是目标只取 X。撤销已做旧委托不能靠恢复同一成员行逆转 |
| [资产复制](../../../../server/internal/modules/asset/app/duplicate.go#L45)、[Access.Within](../../../../server/internal/modules/asset/app/access.go#L71) | 源、目标预检 → 项目闸 → 写事务 → 调用人凭证锁 → 依次按序锁工作区、项目、草稿 → 按源目标语义复判宿主 → 锁资产。预留只锁源文件，提交后执行 sealContent。finish 再独立进闸，锁源和目标。失败另行 withdraw | 每个可能产生效果的阶段分别核对两端账号资格 S、授权与租约，记录预留或最终回执。外部复制不持锁。中间失权时不得发布，外存已执行不能假定数据库回滚能撤销，需核实候选和原清理流程。接管者不能仅按超时重复复制 |
| [本人订阅](../../../../server/internal/modules/issue/app/lock_share.go#L33) | 无项目闸。预检后写事务内只取工作项 S、重读可见资格 | 订阅资格仍需操作者 S 加步骤。不得在持有工作项锁后补项目闸，也不得把此特例复用为项目写入 |
| [登录](../../../../server/internal/modules/identity/app/login.go#L98)、[注册](../../../../server/internal/modules/identity/app/register.go#L75)、同意与撤销 | 登录先比较密码再在事务锁账号、重核并建会话。注册在事务创建账号和会话。原流程没有 M9 浏览器代次 | P2 在原事务按需推进浏览器 X，旧交互和批准失效。本人同意与批准只准绑定会话，消费取同一浏览器 S。签发和撤销不得持 grant 后逆向等业务锁。已发持续授权按自身规则处理，不能把单纯换号当作撤销全部连接 |

工作区尚未创建的引导操作不能伪造资格键。P6 另核无区本人交接和建区原生命令，禁止绕过本页检查强套已有工作区步骤。

## 三类主体

| 执行点 | 取谁的资格 | 核对方式 |
|---|---|---|
| 直接命令与显式级联 | 认证的请求账号。原生角色、委托范围、界面可达性和批准共同生效 | StepFence 对照上下文中的调用人，主体不同或缺失在取保护前失败。事务内 RecheckCurrent 仍须核对真实凭证、目标和授权 |
| [同步发布](../../../../server/internal/bootstrap/events.go#L85)与[通知](../../../../server/internal/modules/notification/app/fanout.go#L87) | 事件 ActorID 记录触发者。按接收者逐人 DecideMany 和 Visible，过滤可见性及访客规则 | 原总线沿用事务上下文，不能在 context 注入全局授权过滤。事件按原订阅顺序推进，禁止重复发布或给接收者套执行者的范围 |
| [Webhook](../../../../server/internal/modules/webhook/app/drain_attempt.go#L91) | 出队时按当前配置的 OwnerID 复核 webhook.write，失权停止。用该所有者在独立读快照中渲染 | 发送在事务外，日志沿用此次读取的所有者。后台账号无需 OAuth，请求凭据、批准内容与令牌均不得进入队列 |

## 实测与负对照

```bash
go -C server test -race ./internal/modules/mcp/app -run Fence -count=20
go -C server test ./internal/modules/notification/app ./internal/modules/webhook/app \
  -run 'TestFanoutSendsToTheRecipientsTheRecheckAllows|TestRowsEndedWithoutARequest|TestTheLogRowIsTheOwnersTheDrainRenderedFor' -count=1
(cd server && ../bin/golangci-lint run internal/modules/mcp/app/fence*.go)
```

以上通过。先固定测试，缺少端口时失败。补充主体检查前，匿名命令负例曾失败，已修复。屏障用共享和排他互斥锁、通道和 TryLock 判断提交先后，不依赖 sleep。被测人是项目普通成员兼工作区管理员，删除他人项。分别在原生锁之后、资格保护之前，以及末次复核后、业务提交前暂停。仅工作区降权、关系终止、同一成员行恢复、授权撤销、授权替换、浏览器换号、租约接管、同一步竞争均验证两个方向。先失权则模拟业务写、事件、回执均为零。业务先取得保护则另一方不能抢先提交，业务只记一次。复制在预留和发布之间放开所有保护，再失权即拒绝发布。

`TestFenceMutationControls` 分别让替身跳过资格行、沿用预检旧快照，两种变异均被同一屏障判为不合格。变异仅在测试替身开启。主体检查用同一发布人和独立后台身份验证命令绑定，配合原生通知和 Webhook 回归。尚未验证真实 PostgreSQL 锁等待、回执插入失败回滚、事件事务故障或真实外存补偿，分别交付 P2、P4、P5。
