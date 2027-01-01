# M9 / P5 规划、结转、视图与个人导航

## 范围与验收口径

覆盖 T4、T5、T7、T8、T11 的 L18、L20。定向验收通过本机临时 PostgreSQL 和受控 HTTP 客户端运行生产链路。L18、L20 再各由独立浏览器页面、PAT、隔离 OAuth 客户端执行相同行为，直接核对数据库。没有接入真实外部 Agent。P5 全项门禁及阶段签收另见阶段记录。

## 统一执行路径

- `bootstrap/mcp_planning.go` 的 `preparePlanning` 接受已裁剪的 `mcp.Query`，以本次权利对应的项目和每项目 OwnOnly 为上限，在同一读快照内调用原生读端口。使用 `q.Resolve` 绑定主体、连接、工作区、资源种类及目标项目。`PersonalStep` 记录本项目和被波及项目的资格，工作区写再要求整区授权。
- 原生命令先按自身规约取项目、工作区或用户资源锁，再调用 `shared.ProtectDelegatedChange`。此时在同一事务读一次当前影响，将摘要与计划比较，按 P4 顺序核对批准、主体、授权和租约，再用新语句读一次。两次读都必须与确认过的计划相符。等待授权锁跨过项目当地日界等变化也会中止。
- 原生用例继续决定写入、事件和业务副作用，外层请求事务只在保护成功且唯一回执已写时提交。缺少保护、重复保护、回执故障均回滚。REST 沿原用例进入，不安装委托回调。回放只核对已提交的回执，并按当前权限重新投影引用和修订。
- 偏好有额外并发条件。工作区、项目、迭代、模块的委托合并在原事务中取工作区或所属项目的写锁，与原 REST 的共享锁互斥，覆盖本人尚未创建设置行的情况。`revision` 摘要包含目标、账户及原有完整显示配置。显示设置和列表过滤条件分列，更新显示偏好不会清空筛选。

## T4、T5 规划与迭代结转

| 行为 | 代码边界及实际验证 |
|---|---|
| 列出或查单项 | `planning/delegated.go` 调原生列表、详情、进度和模块链接。项目关闭功能时拒绝活动列表，已知引用继续按界面详情权限验证。归档项目不可进规划页。列表按内容和授权绑定分页。同名片段返回候选，避免误选。简报的 cycle 分支共用详情投影 |
| 身份与进度 | `access/app/authorizer.go` 叠加连接 OwnOnly，原生 `held.viewer` 传进工作项统计。两位作者各一项的冻结轮次中，普通访客只见本人实时 1 项，管理员见 2 项及冻结快照。工作区管理员兼项目访客不能修改规划。模块没有冻结值 |
| 迭代、模块、链接 | `planning/app/commands.go` 复用原生检查、成员角色、日期重叠和状态规则。归档迭代日期仍参与冲突判定。模块全员替换须同时满足 X、当前版本及本人批准，清空成员不会隐式清空负责人。模块链接复用原生增改删及预览机制 |
| 单项与整轮 | 选定工作项仍走 P4 的 W 排期写。整轮才调用 `TransferCycleIssues.Transfer`，先按 `CycleItems` 与 `PendingStates` 检查完整候选，再在项目锁内复核目标、分组、候选、快照及日期。保留原生 `Execute` 的 REST 签名，新增返回值使用原生 `freeze` 的实际布尔结果。无需复制工作项转移 SQL |
| 原子性 | 30 个待办加 1 个已完成项，一条原生命令实际移动 30 个，剩余 1 个，活动正好 30 条。重复继续、原键重试均未重复修改。首次 0 项冻结返回 ok，已有冻结再办 0 项返回 unchanged。临时测试库中拒绝目标关联写，快照一起回滚，操作可再检查。另一路先完成转移会使旧批准失效 |

## T7、T8 视图、收藏、访问及偏好

| 行为 | 代码边界及实际验证 |
|---|---|
| `use_view` | `navigation` 先按原生规则读取持久视图，再交 P3 `issueFinder` 按 R.list、项目与 OwnOnly 查列表。保留已保存的优先级、是否包含子工作项及排序。失效标签、状态、模块或越域项目会终止查询。续页绑定视图版本及有效权限 |
| `save_view` | 同时实测项目、工作区两套创建、修改和批准删除。项目管理员不能编辑另一成员的视图。工作区访客和限定授权不能借默认视图或项目能力新建整区共享视图 |
| `organize_shortcuts` | 只读不落访问。限定授权看不到工作区文件夹和父引用。整区主动记录前说明最近 20 条限制。旧项目访问排第 20 条时，限定连接无法将其挤掉，完整连接显式记录才会裁剪。删除文件夹在 X 和本人批准后连带删除其中收藏。锁内对原始行再核对项目覆盖，即使用户离开过某项目、原生列表隐藏其旧记录也不能借级联清理 |
| `display_preferences` | 读取本人四种目标后按完整版本合并补丁，整份替换必须有 X 并重新验证本人。回归包含分组指针切换、他人账号重用旧版本、批准后另一 REST 请求先改可见列。过期计划没有覆盖新设置，其他账户仍保留原值 |

## 红绿、变异和复验

1. 先建 `TestDelegatedChange`、`TestMCPPlanningLifecycle`、`TestMCPTransferEmpty` 和导航 HTTP 用例，接线前分别命中缺少端口与 HTTP 400。接通后检查正例，把模块网址样例改成统一入口 `action=add`，由模块父引用选路。
2. 自审补测发现两处缺陷。限定授权的收藏列表错误附带工作区文件夹。对已有分组字段就地反序列化还会改变修订基准，第二次改分组错误返回 target_changed。现按整区授权过滤文件夹及父引用，合并前复制分组指针。补测还固定了已保存子项过滤、失效游标、旧项目不可见行、批准后并发改偏好和整轮事务回滚。
3. 通过临时 `go test -overlay` 同时注入四个独立变异，未改工作树。去掉等待后的第二次复核、将冻结误判为仅移动数量大于零、取消文件夹过滤、恢复原位分组修改，分别被 `TestMCPTransferGuard`、`TestMCPTransferEmpty`、`TestMCPShortcutsLimited`、`TestMCPPreferencesKeepBaseRevision` 捕获。去掉覆盖后再跑定向竞态集通过。
4. 本次定向实测含 17 组 bootstrap 测试，以及下列原生锁、状态、视图分页与作用域测试。测试名按前缀匹配，日志仅保存在本机。可在仓库根目录复测。

```sh
go -C server test -count=1 -race ./internal/bootstrap ./internal/shared ./internal/modules/navigation/app ./internal/modules/mcp/app \
  -run '^(TestMCPViews|TestMCPPreferences|TestMCPPlanning|TestMCPTransfer|TestMCPShortcuts|TestControlledShortcuts|TestSavedViewNarrowing|TestPlanningPaginationAndScope|TestDelegatedChange|TestTransferCycleIssuesRefusalsThroughTheApp|TestATransferReadsItsClockAfterItsLock|TestATransferAndACompletion|TestTheFreezeJobAndATransferSerialize)'
```

## L18、L20 三端对比

- `e2e/fixtures/mcp-planning.ts` 只创建各自的初始场景。`e2e/fixtures/assert/mcp-planning.ts` 的两组断言由 `assert/mcp-personal` 重导出。浏览器、PAT 和隔离 MCP 各有独立的主体、授权和操作步骤，检查同一组业务事实。
- L18 的 `expectPlanningEffects` 检查迭代起止日期、模块成员与网址、冻结快照、旧关联删除、新关联唯一及工作项活动。L20 的 `expectPersonalNavigation` 检查只读条件仅命中紧急项、保存的过滤条件、项目收藏、访问记录和工作区、项目、迭代、模块的各自布局。
- 两轮合并浏览器验证中，`l18-planning-effects-{api,page}` 和 `l20-personal-navigation-{api,page}` 的六条用例均通过。阶段整体验收统一登记浏览器矩阵、其他故事和质量检查。
