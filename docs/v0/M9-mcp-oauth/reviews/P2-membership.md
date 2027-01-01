# P2-A4 成员资格、目标上限与真实事务复核

[实施计划 T2、T4、T6、T8](../plans/P2-oauth-connections.md) · [P2-A4](../specs/P2-oauth-connections.md) · [P1 锁序约定](P1-locks.md) · [R06](../acceptance.md)

## 1. 一次同意约束哪一段关系

工作区、项目各自维护成员行的 `membership_epoch`，新增及存量行初始为 1。终止一个有效关系在原修改语句加 1。角色改变、恢复、重复停用、对已离开的行再软删都不增加代次。工作区退出或移除会在同一事务终止该人的项目成员资格。唯一管理员保护或提交失败可使整个事务回滚，原代次随之保留。[工作区迁移](../../../../server/migrations/sql/00071_workspace_permission_guards.sql) 和[项目迁移](../../../../server/migrations/sql/00072_project_membership_epoch.sql)只提供内部字段，原 REST 成员响应保持不变。

| 来源 | 交给上层的事实 | 可复核边界 |
|---|---|---|
| [工作区目录](../../../../server/internal/modules/workspace/oauth.go) | 账号在未删除工作区中有效的角色、代次、名称、稳定 ID | 账号取自服务端身份。退出、移除和整区停用使旧委托在该区不再有效，回到同一行也需重新同意 |
| [项目成员及可见目录](../../../../server/internal/modules/project/oauth.go) | 有效关系带项目角色、关系代次、项目创建时间、归档和功能开关。未加入的可见项目仅有独立的元数据类型 | [成员与目录查询](../../../../server/internal/modules/project/adapter/postgres/queries/oauth_memberships.sql)在同一工作区限定。目录采用原生 VisibilityOf 规则。管理员看到未加入的项目不会得到该项目工作项权限 |
| [授权投影](../../../../server/internal/bootstrap/oauth_targets.go)及[消费交集](../../../../server/internal/modules/identity/app/exchange.go) | 先比工作区代次，再按项目 ID 与项目代次匹配。当前和原授权同时具备的权利才保留，任一侧限本人就维持 OwnOnly | 只结束一个项目对应的关系不影响同一委托内其余合格项目。恢复原项目成员行不恢复旧授权。角色上调不能突破原上限，角色下调立即收窄 |
| [持久化范围](../../../../server/migrations/sql/00073_identity_delegation.sql) | 每个授权版本、项目只有一行上限 | 仅明确选择整区和未来只读才追加全新项目。要求创建时刻严格晚于授权、成员代次仍为 1、首次上限只含已选普通读权。原来存在但后来加入、已经离开后重入或只有写权的目标均不能借此纳入 |

P2 的 L4 用独立构建的 [mcpfixture 探针](../../../../server/internal/bootstrap/oauth_fixture.go)读取经过授权的项目 ID 集合、可更新集合及限本人集合。它不返回会话、令牌、授权原文或真实工作项。具体业务分支仍须在 P4 以后按目标调用原生资格判定，核对页面可达性、字段投影和实际影响。此处的代次判定不替代对象级授权。

## 2. 原生写入与保护行的先后次序

以下 S 表示共享，N 表示 FOR NO KEY UPDATE，X 表示排他保护。保护行的键是工作区 ID 和账号 ID，与项目 ID、成员行 ID 及客户端无关。所有成员变动均复用原请求事务。已有的日志、提交后处理和响应构造继续在各自原位置执行。

| 调用点 | 先取的资源和原生处理 | 资格保护与事务结果 |
|---|---|---|
| [创建工作区](../../../../server/internal/modules/workspace/app/create_workspace.go)、[接受邀请](../../../../server/internal/modules/workspace/app/accept_invitation.go)、[恢复成员](../../../../server/internal/modules/workspace/app/reactivate_member.go) | 原账号、工作区、邀请和成员行写入完成，恢复沿用终止后的代次 | 新增或恢复的账号 X。已经是有效成员且关系不变时不重复推进代次 |
| [工作区改角色](../../../../server/internal/modules/workspace/app/update_member.go) | 调用凭证、工作区 N、成员行及角色校验。降访客再按项目 ID 取 N，级联更新项目角色 | 受影响用户 X。只从工作区管理员降为普通成员也必须取锁，该路径原先可完全不碰项目 |
| [工作区退出和移除](../../../../server/internal/modules/workspace/app/end_membership.go) | 工作区 N、待处理邀请、该人的工作区关系、按项目 ID 排序的项目 N、唯一管理员检查及项目关系 | 同一人在该区只取一次 X。原检查失败时，成员、邀请和项目代次一起回滚 |
| [账号停用](../../../../server/internal/modules/identity/app/deactivate.go)和[跨区级联](../../../../server/internal/modules/workspace/app/deactivate_memberships.go) | 原账号、资料与会话变更，工作区按 ID 取 N，邀请按 ID 取 N，工作区成员变更，再在所有工作区内统一按项目 ID 取 N 并检查保底管理员 | 全部相关工作区的该用户 X 取齐后，再按定位摘要、授权 ID 各自升序推进浏览器和撤销授权，记录事件。会话撤销与 OAuth 撤销分开安排，均在原事务内 |
| [删除工作区](../../../../server/internal/modules/workspace/app/delete_workspace.go)和[项目级联](../../../../server/internal/modules/project/app/cascade.go) | 工作区 N、区内邀请 N、项目 N 各按 ID 升序，保留受影响的账号集合，原删除级联与事件入事务 | 受影响账号按键 X。仍有效的关系终止一次。保护行留至物理清理时随工作区外键级联删除 |
| [建项目](../../../../server/internal/modules/project/app/create_project.go)、[批量加人](../../../../server/internal/modules/project/app/add_members.go)、[加入](../../../../server/internal/modules/project/app/join_project.go) | 原业务按需先持工作区、目标工作区成员、项目锁，处理图片、排序、关联和同步事件 | 创建时的所有管理员、批量目标或真实加入者 X。恢复旧成员仍执行原生角色和目标限制 |
| [项目改角色](../../../../server/internal/modules/project/app/update_member.go)、[移除](../../../../server/internal/modules/project/app/remove_member.go)、[离开](../../../../server/internal/modules/project/app/leave_project.go) | [锁住工作区和项目并复判](../../../../server/internal/modules/project/app/lock.go)，按原生要求处理成员行和保底管理员 | 目标账号 X。改角色不改代次。移除或离开在原 UPDATE 推进一次，不改其他项目 |
| [项目设置](../../../../server/internal/modules/project/app/update_project.go)、[归档与恢复](../../../../server/internal/modules/project/app/archive_project.go)、[删除项目](../../../../server/internal/modules/project/app/delete_project.go) | 原工作区、项目、关联资源及事件的必要操作结束后，才取资格锁 | 影响访客视野、功能开关或归档状态时，按项目有效成员集合取 X。删除在锁内先收集账号。删除已离开成员不二次推进代次 |

跨项目级联在 [project 的 SQL](../../../../server/internal/modules/project/adapter/postgres/queries/cascade.sql)中一次按项目 ID 排序。账号停用读取的[工作区、邀请顺序](../../../../server/internal/modules/workspace/adapter/postgres/queries/deactivation.sql)分别按各自稳定 ID。不能在第一项目结束后先拿资格锁，再回到后续项目。若同一工作区的项目 A、B 同时依赖某人，只产生一个资格键。两个工作区即使是同一账号，也分别保护。

## 3. 三个容易遗漏的等待关系

1. [排序与合并](../../../../server/internal/modules/workspace/app/oauth_membership.go)复制输入，按工作区、用户两个 UUID 升序，同键中 X 优先。空 UUID 报错。[PG 适配器](../../../../server/internal/modules/workspace/adapter/postgres/permission_guards.go)拒绝脱离事务调用。只合并相邻且模式相同的组。先对所有 S 分组再取所有 X 会打乱顺序。
2. [缺行处理](../../../../server/internal/modules/workspace/adapter/postgres/queries/permission_guards.sql)也要遵守键顺序。A 已存在、B 缺行且 A 小于 B 时，若另一事务持有 A，而本事务批量先插入 B 再等 A，就可能令双方互等。已有单键直接取锁，一次 SQL。多键只在无锁预查确认整组已存在时批量按键加锁。否则每个键按顺序先锁，缺行再插入，另发一条语句取得确切锁并核对返回 ID。预查不能作为授权依据。
3. 停用原先若在撤销会话时同时先更新浏览器和授权，再到资格行等待，正在消费的请求可能反向等待该授权。账号写事务在所有原生关系与保护行之后才执行 [RevokeDelegations](../../../../server/internal/modules/identity/adapter/postgres/sessions.go)。经资格 S 后的复判使用新语句，不能依赖旧角色快照。P4 以后接入托管写操作时，还要把操作者、依赖者和受影响者一次性合并取所需最强模式，之后才是浏览器、授权、租约和回执。不能在调用原生命令前预占这些后序对象。

## 4. 验证与未开放边界

- [真实角色交错](../../../../server/internal/bootstrap/oauth_membership_order_test.go)以工作区管理员兼项目普通成员删除他人工作项为例。在取资格 S 前降权已提交，末次原生复判拒绝，事务标记为零。持 S 后发起降权，观测请求 PID 与 PostgreSQL 锁等待，直到原步骤提交或回滚。另以提交时拒绝的触发器验证失败降权不误撤。去掉保护时，工作区普通降权和访客开关变更都能提前完成，等待断言失败。P2 使用同事务标记代替真实删除及回执，P4 复验实际业务效果、事务事件和回执。
- [成员资格测试](../../../../server/internal/bootstrap/oauth_membership_test.go)覆盖同 ID 重入、项目保留与工作区独立、访客改角色或放宽开关、管理员仅见未加入的元数据、保底管理员回滚、应用运行角色和稳定保护行。去掉项目代次比较后，旧授权错误地重新包含恢复的项目，目标集合断言失败。恢复比较后通过。
- [运行角色](../../../../server/internal/bootstrap/runtime_role_test.go)逐表验证实际授权，保护行允许 SELECT、INSERT 和行锁所需 UPDATE，禁止 DELETE。测试构造缺失外键、取消级联、增加数据列及删除主键，[目录校验](../../../../server/internal/bootstrap/catalog_fixture_test.go)必须拒绝。[真实清理](../../../../server/internal/bootstrap/issue_delete_late_purge_test.go)证明项目清理不影响资格键，工作区物理清理才移除相应键。
- L4 的[页面](../../../../e2e/stories/mcp/l4-membership-page.spec.ts)和[API](../../../../e2e/stories/mcp/l4-membership-api.spec.ts)复用 [expectTargetEpoch](../../../../e2e/fixtures/assert/mcp-membership.ts)，在每次角色或关系变化后同时核对原访问令牌可见范围和数据库中原成员 ID、角色、代次。API 另验 PAT、两种项目选择、未来项目只读、旧项目后加入、失败退出、重新同意及重新加入工作区。页面以第二浏览器操作管理员界面，原浏览器走真实同意与模拟客户端回调。
- 历史授权保存当时的工作区或项目 ID，所有权沿用户和授权外键。[E2E 目录](../../../../e2e/fixtures/assert/catalog.ts)先核对确切所有者与级联，继续拒绝未知的同名列。[I21](../../../../e2e/stories/issue/i21-purge.spec.ts)用旧工作区和近期工作区对照验证保护行物理清理。[目录反例](../../../../e2e/selftests/foreign-key-catalog.spec.ts)和 I21、W2、W3、W11、P4 的 API 定向回归共 16 项通过。

## 5. 锁序修订后的正反对照

以同一组 [bootstrap 交错测试](../../../../server/internal/bootstrap/oauth_membership_order_test.go)分别编译修订前的实现和修订后的实现，使用各自临时 PostgreSQL 18.6 数据库。无睡眠猜测等待先后。先用数据库的阻塞 PID、目标语句或锁表证明请求已到指定位置，再检查第二项资源是否仍可获得。

| 用例 | 修订前的失败 | 修订后 |
|---|---|---|
| TestOAuthMembershipBatchKeepsFirstUseInKeyOrder | 持有 A，等待另一批请求在 A 上阻塞。此时持有者申请尚缺的 B，因另一批请求曾提前插入 B 而触发锁超时 55P03 | 持有者取得 B 后提交，批量请求随后正常完成。首次并发的 8 个请求最终只有一个稳定键 |
| TestOAuthMembershipDeactivateLockOrder | 持第二工作区的资格 S，让真实停用请求取得第一工作区 X 后在第二工作区等待。持锁方再以 FOR SHARE NOWAIT 取浏览器时触发 55P03，提交与回滚两个样本都复现 | 停用等待期间，第一资格键已排他，浏览器和两份授权仍可依次共享。释放第二资格键后，提交推进一次浏览器代次、结束两份工作区关系、撤销两份授权、写两条事件。提交失败时四项均保持原状 |
| TestOAuthMembershipCommitOrder、TestOAuthMembershipRoleRollback | 移除普通降权的保护时，请求可越过本应等待的资格 S | 降权先提交时零标记，步骤先提交时一个标记，步骤自身回滚时零标记。降权提交失败时原生角色、代次和后续删除资格不变 |

复核命令为 `cd server && go test ./internal/bootstrap -run '^TestOAuthMembership' -count=1`。修订后的 11 项测试全部通过，工作区、项目和 bootstrap 静态检查通过。L4 的 API 与 Chromium 页面在默认 E2E 全量运行中均通过。三浏览器和全量结果按阶段总表单独登记。P2 没有进行真实外部 Agent 注册或模型体验。
