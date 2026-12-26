# S05 工作区

被审的树：`6aa1afaa`。范围是 `server/internal/modules/workspace/`（清单 `.superpowers/sdd/final-reviews-1224/slices/S05.txt`）。

## 1. 范围与读法

- **源码：80 个文件、5874 行，全读。** `domain` 9 个、`app` 34 个、`adapter/postgres` 17 个 Go 文件与 9 个 `.sql`、`adapter/http` 5 个、模块根 7 个。生成的 `gen/` 不在清单里，没读。
- **跟出切片读过的**（只为核对调用，发现记在代码所在处或交给别的切片）：四张表的迁移 `00006`–`00009`、`00031`、`00036`；`access/domain/rules.go` 的工作区规则；`project/app/cascade.go`、`lock.go`、`image_read_locks.go`、`asset_access.go`；`bootstrap/asset_images.go`、`app_modules.go` 的 workspace 接线、`events.go`；`identity/provide.go` 的 `callerLock`；`platform/postgres/protected_purge.go`；六个订阅 `workspace.deleted` 的文件；`configs/config.yaml` 的限流与连接池；`api/modules/workspace.yaml` 的 `updateWorkspace`、`deleteWorkspace`。
- **测试：70 个文件、11410 行，先看了全部文件名与 `adapter/postgres` 的全部测试函数名，读了约 3850 行（34%）。**
  - `app`：`fakes_test.go`、`fakes_workspaces_test.go`、`fakes_invitations_test.go`、`fakes_members_test.go`、`fakes_images_test.go`（前 52 行）、`clock_test.go`、`accept_invitation_test.go`、`create_invitations_test.go`、`remove_member_test.go`、`delete_workspace_test.go`、`workspace_images_test.go`、`member_invitation_images_test.go` 全读；`list_members_test.go` 23–168 行、`update_member_test.go` 前 110 行。
  - `adapter/postgres`：`deactivation_test.go` 全读；`store_test.go` 前 140 行、`locks_test.go` 前 180 行、`delete_workspace_invitations_test.go` 前 180 行、`delete_workspace_test.go` 前 200 行。
  - `adapter/http`：`handler_test.go` 前 130 行、`invitations_test.go` 60–135 行、`workspaces_test.go` 30–160 行。
  - `domain`：`token_test.go` 全读、`workspace_test.go` 前 90 行。
  - 其余测试（约 7500 行）只看了文件名与函数名，没读正文。
- **跑过的**（都不要 Docker）：
  - `go test -short -p 2 -count=1 -cover` 于 `workspace/app`、`workspace/domain`、`workspace/adapter/http`：全过，语句覆盖 97.1%、97.4%、94.9%（准则说一次只跑一个包，这里三个单元测试包一起跑了一次，照实记）。
  - 上面 `app` 与 `adapter/http` 的 coverprofile，取没覆盖到的行。
  - 一个变异探针（`go test -overlay`，文件在 `.superpowers/sdd/final-reviews-1224/tmp/S05/`）：把 `app/image_reads.go`、`app/get_invitation.go` 里挂图片的三处赋值去掉，把 `adapter/http/workspaces.go` 的 `imageReply` 改成恒答 null，`app` 与 `adapter/http` 两个包的测试仍然全过（见 S05-04）。
  - 没跑：`adapter/postgres` 的测试（要 `pgtest` 的数据库）与 `bootstrap` 的组合测试。S05-01 里关于等锁与占连接的推断因此没有在数据库上复现。
- **静态扫描的线索**：`findings.tsv` 里本模块 50 条，47 条是测试里的 `bodyclose`、`noctx`、`gosec G101`，1 条 `prealloc`，2 条测试函数的 `gocognit`；`clones.txt` 里 7 段与 project、identity 的拷贝。逐条判断见第 6 节与 S05-05。

## 2. 结论

这一片的质量在仓库里属于高的：成员与邀请的状态机（重复接受、已忽略、恢复以前的成员、最后一个管理员、停用、并发的接受与移出）逐条对照 M3 设计 3.6–3.9 核过，没有找到缺陷，也没有阻塞或重要的问题；删除工作区的级联、slug 的复用与保留名单同样没有问题。最要紧的两件事都不在 M3 的原始设计里，而在后来加上去的部分：一是 M5 把带图片的读（工作区、工作区列表、成员列表、公开的邀请预览）改成了取行锁的事务，把 M3 17.4 记下的“工作区行上 S 与 N 不对称”的代价从少量的管理写扩大到最频繁的读，而没有补上 17.4 要求的论证（S05-01）；二是 `app` 层的 76 个测试几乎全部靠“整串调用日志逐字相等”来断言，M5 加一步时已经在靠下标插入与“次数加 2”打补丁（S05-03），同时 M5 加的图片路径在模块内没有一条测试走到（S05-04）。在这一片上继续迭代是放心的，前提是动用例的调用次序时预留改测试的时间，并在放大并发之前由 S15 把 S05-01 的读锁一并评估。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S05-01 | 一般 | 并发 | 中 | 带图片的读在取行锁的事务里做，把 17.4 的饥饿与占连接的代价扩大到最频繁的读，M5 没有论证；成员列表对非成员也先取锁 |
| S05-02 | 一般 | 架构 | 中 | `workspace.deleted` 的载荷是一份没有落在类型上的约定：发布处内联拼装，四个订阅方各拷一份严格的校验，扩一个字段就在运行期回滚删除 |
| S05-03 | 一般 | 测试 | 高 | `app` 层测试以整串调用日志的字符串相等与下标切片断言，加一步用例就要改几十处期望，M5 那次已在靠下标插入打补丁 |
| S05-04 | 一般 | 测试 | 高 | M5 加的图片路径（挂图、换 logo、`logo_asset_id` 的解码、三处凭证锁的拒绝）在模块内没有测试走到，变异不被发现 |
| S05-05 | 轻微 | 清理 | 高 | M5 之后没跟上的注释与文档、放错位置的注释、构造函数两种写法、三段相同的 purge 包装、SQL 里写死的 `role = 20` 等 |

### S05-01 带图片的读在取行锁的事务里做，放大了 17.4 的代价而没有论证

- **位置**：
  - `server/internal/modules/workspace/app/get_workspace.go:38,43-67`
  - `server/internal/modules/workspace/app/list_workspaces.go:36,41-65`
  - `server/internal/modules/workspace/app/list_members.go:45,53-74`
  - `server/internal/modules/workspace/app/get_invitation.go:39,44-67`
  - `server/internal/modules/workspace/adapter/postgres/queries/assets.sql:2`、`queries/invitations.sql:31-37`
  - 接线：`server/internal/bootstrap/app_modules.go:152`（`Tx: w.tx`，不带 `lock_timeout`）
- **现状与证据**：
  - M5 之前这四个读不开事务、不取锁（同包里没带图的读仍是这样，`list_invitations.go:27-28` 的注释写着“A read opens no transaction”）。现在每个都是：预读 → `WithinTx` → `LockCaller`（调用者账户行 `FOR NO KEY UPDATE`，外加核对会话或 PAT，`identity/provide.go:84`）→ `ShareImageWorkspaces`（候选工作区行 `FOR SHARE`，`assets.sql:2`）→ 重读 → 签发 → 提交。`ListWorkspaces` 锁的是调用者所在的**全部**工作区。公开的邀请预览没有账户锁，取工作区行 S 与邀请行 S（`invitations.sql:37`）。
  - 往返次数：`GET /workspaces` 从 1 次变成 7–8 次（预读、BEGIN、账户锁与凭证 2 次、S 锁、重读、读图、COMMIT），`GET /workspaces/{slug}` 约 9–10 次（判定也做两遍，`get_workspace.go:38,54`）。
  - 成员列表在事务之前不判定（`list_members.go:45` 只按 slug 读工作区），判定在取了两把锁之后（`:64`）。现有测试记着这一点：`list_members_test.go:132` 的“not visible”一格期望 4 次调用（`:148-150` 把 2 加成 4），即非成员也走完了 `LockCaller` 与 `ShareImageWorkspaces`。`GetWorkspace` 则在事务之前先判定一次。
  - workspace 模块的事务是普通的 `w.tx`，等锁没有上限，只有 15 秒的请求期限（`configs/config.yaml:15`）；连接池默认 10 个（`:27`）。工作项一侧的写另有 `issue.write_lock_timeout`（`:163`），这里没有。
- **触发条件与后果**（下面 1–3 是从代码与行锁的相容关系推出来的，没有在数据库上复现）：
  1. **写拖住读，读占住连接。** 持工作区行 N 的写（改角色并连带降为访客、移出、离开、停用、删除工作区、建 Webhook）在等项目行或别的锁的那段时间里，这个工作区每个成员的这三种 GET 都在 S 上排队，各占一个池里的连接。池只有 10 个，排满之后别的工作区的请求也取不到连接，上界是请求期限。M5 之前这些读走 MVCC，不受写的影响。
  2. **读饿住写。** M3 设计 17.4（`M3-design.md:2331`）实测过：只有共享锁持有一行时，新的 `FOR SHARE` 越过等待中的 `FOR NO KEY UPDATE`；首尾相连的 S 让工作区一级的写一直等到请求期限，管理命令没有期限、等到操作者中断。那里的风险评估以“项目管理类的写”为前提（“每个项目级的写持锁几毫秒……占用远不到一半”），并在 `:2332` 要求以后高频的取 S 者“说明工作区一级的写在那样的负载下怎样不被饿死”，M4 因此没有让工作项的写取这把 S。M5 把最频繁的读加了进来，而在 M5 的设计、spec 与 reviews 里搜不到这段论证。
  3. **同一账户的读互相串行。** `LockCaller` 是账户行的 N。管理员自己一个正在等工作区锁的写（改角色先 `LockCaller` 再等 N，`update_member.go:62-65`）会挡住他自己所有带图的读，每个各占一个连接。
  4. **非成员也能取别人工作区行的 S**：任何登录账户知道 slug 就能经成员列表取到（见上）；公开的邀请预览不要登录，持一份有效链接的人按匿名限流（每 IP 每分钟 600 次、突发 100，`config.yaml:63`）取工作区行 S 与邀请行 S，后者与管理员撤回这份邀请要的 `FOR UPDATE` 冲突。单个账户或 IP 受限流约束，占用很低；它们的作用是给第 2 条添持锁者。
  5. 每个这样的 GET 写两行的锁标记（进 WAL），不能放进只读事务或只读副本。
  - 按 v0 的规模（小团队、每个请求持锁几毫秒）第 1、2 条出现的机会很低，所以定“一般”；产品的方向是 agent 高频调用，负载上去之后它们会先在这里出现。
- **建议**（中）：
  - 小的两处：候选里没有要签的图片时直接回答预读的结果，不进事务（工作区没有 logo、成员都没有头像是常态）；成员列表像 `GetWorkspace` 一样在事务之前先判定，被拒绝的人不取锁。
  - 给 workspace 带锁的事务与两个管理命令一个 `lock_timeout`，到期答 503，像 `issue.write_lock_timeout` 那样，免得等锁的请求把池占满。
  - 把读的取锁补进 M3 设计 3.6 的取锁表与 17.4 的代价一段；是否改成“读不取父行锁、只在签发前重验”由 S15 连同 project 的读一起定。
- **裁定核对**：这是有裁定的做法，不当缺陷报，报的是裁定没有覆盖的代价。M5 `specs/P4-image-access.md:81,85,90,94` 规定“所有签发读取都使用短写事务（只行锁、无DML）”，成员列表“预读workspace → Tx内CallerLock → W(S) → 原member.list判定”也是它写的；M3 设计 17.4（`:2331-2332`）是上面第 2 条的出处。在 `docs/v0/M5-files/` 里以“饿”“越过等待”“17.4”检索，没有读路径的饥饿或占连接的讨论。

### S05-02 `workspace.deleted` 的载荷是一份没有落在类型上的约定

- **位置**：
  - 发布：`server/internal/modules/workspace/app/delete_workspace.go:76-80`、`server/internal/modules/workspace/module_events.go:4`
  - 订阅（跨切片，交 S16）：`issue/app/delete_rows_on_deletion.go:38-66`、`planning/app/delete_rows_on_deletion.go:41`、`navigation/app/delete_rows_on_deletion.go:39`、`notification/app/deletion_events.go:47`、`asset/app/deletion_events.go:52`、`webhook/app/forget_deleted_workspace.go:30-33`
- **现状与证据**：发布处在一行 280 个字符的字面量里拼出事件：类型 `"workspace.deleted"`（与 `module_events.go:4` 各写一遍）、`Entity.Kind: "workspace"`、每个被锁住的项目一条 `Change{Field: "project", OldID: &id}`。“`Changes` 里只放项目、放在 `OldID`”这条约定没有写在发布方的任何类型、构造函数或注释里。四个订阅方（issue、planning、navigation、notification）各有一份逐字相同的 `deletedProjects`，逐项严格校验（`c.Field != "project" || c.OldID == nil || c.NewID != nil || c.Old != nil || c.New != nil || 重复` 即 `invalid deletion event shape`）；asset 与 webhook 各有一份较松的。订阅方出错就回滚发布方的整个写（`webhook/app/forget_deleted_workspace.go:14-17` 的注释）。
- **代价**：下一次要让这个事件多带一种东西（比如工作区级的资源的 id，或给 `project` 的 Change 加上名字）时，要同时改 1 个发布处与 4–6 份手写的校验；漏改一份，删除工作区在运行期以 500 回滚，编译不报，只能靠 `bootstrap` 的组合测试发现。“模块之间不互相引用、类型是约定的字符串”是有意的，这条约定该落在 `shared` 里而不是散在六处。
- **建议**（发布方一侧小，连订阅方一起中）：在 `shared` 放这两种删除事件的构造函数与唯一的一份解码（例如 `shared.WorkspaceDeleted(id, actor, at, projects)` 与 `shared.DeletedProjects(e)`），发布方与订阅方都用它；`delete_workspace.go` 里只剩一次调用。
- **裁定核对**：M3 设计 3.6 的取锁表“删除工作区”一行写了“发布 `workspace.deleted`（Changes仅本次锁住项目……）”，没有规定校验放在哪里；`bootstrap/events.go:161-164` 只汇总类型名。没有反对集中的裁定。

### S05-03 `app` 层测试以整串调用日志断言，脆

- **位置**：`server/internal/modules/workspace/app/` 的测试，代表处：`fakes_test.go:75-85`（`callLog`）、`accept_invitation_test.go:243-249,261-263`、`clock_test.go:111,120`、`list_members_test.go:148-150`、`remove_member_test.go:64-83`、`create_invitations_test.go:240-246`、`fakes_workspaces_test.go:20-43`
- **现状与证据**：
  - 每个假实现把调用格式化成字符串记进共享的 `callLog`（含实参与时刻），测试用 `slices.Equal(f.log.calls, want)` 比整串。全包 76 个测试函数里对 `log.calls` 的引用 181 处，期望值靠下标切出来的 42 处（`decided[:3]`、`calls[:decided+2]`、`steps[:4]`）。
  - M5 给用例加了 `LockCaller` 一步之后，期望不是重写的，而是打补丁：`accept_invitation_test.go:247-249` 在“开了事务”时往下标 1 插一条，`clock_test.go:111,120` 再往下标 1 插一个 `"Now"`，`list_members_test.go:148-150` 写着 `if tt.calls > 1 { tt.calls += 2 }`。读表里的 `2` 已经看不出实际期望的是 4 次调用。
  - 76 个函数里只有 5 处 `t.Run`（都在 M5 加的两个文件里），其余在循环里用 `t.Errorf("%s: …", tt.name)`，不能用 `-run` 单跑一格。
  - 夹具是包级的变量，散在几个文件里（`alice` 在 `create_workspace_test.go`，`acme` 在 `read_test.go`，`dave`、`erin`、`frank` 在 `accept_invitation_test.go`，`carolToAcme`、`daveToAcme` 在 `list_invitations_test.go`，`profiles` 在 `list_members_test.go`），读一个测试要翻四五个文件；`fakeWorkspaces` 一个假实现 22 个配置字段、五个文件里共 32 个方法，被所有用例共用。
- **代价**：下一次在某个写用例里加一步（给移出成员发事件、给离开加凭证锁、把一次读挪到另一次之前）时，要改它的调用串辅助函数与所有按下标切它的地方，少则十处、多则几十处；次序本身没变的读也会因为多了一行而红。取锁次序确实是这一片的合同，值得测；但现在的写法把“次序”与“每一次调用的全部实参”绑在了一起。真正的并发行为由 `adapter/postgres` 与 `bootstrap` 的交错测试在真库上核，这一层不必再逐字钉死。
- **建议**（中；不必一次改完）：加一个只断言里程碑相对次序的辅助（例如 `assertOrder(calls, "LockWorkspace", "Authorize", "Now", "EndMember")`），结果用假实现的状态断言；新写的与被改到的测试用它，并改成 `t.Run`；`tt.calls += 2` 与下标插入这几处先改回明写的期望。
- **裁定核对**：M3 设计 9.1 只要求“手写的假实现”与一张表覆盖三种状态，没有规定逐字比调用串；`docs/v0` 里没有相关裁定。是否各模块通用交 S33。

### S05-04 M5 加的图片路径在模块内没有测试走到

- **位置**：
  - 没被走到的源码：`app/image_reads.go:23-27,55-59`、`app/get_invitation.go:59-64`、`app/update_workspace.go:42-43,50-51,54-55,58-59,65-66,70-71`、`app/accept_invitation.go:60-62`、`app/update_member.go:62-64`、`adapter/http/workspaces.go:108-128`
  - 夹具：`app/fakes_images_test.go:14-40`、`app/workspace_images_test.go:47-58`、`app/member_invitation_images_test.go:69-76`
- **现状与证据**：
  - `app` 包里所有的图片读取替身都返回 `nil` 的映射；`noWorkspaceImages` 的注释写明“never silently exercise a fake image success path”，见到 logo 或头像的引用就报错。`adapter/http` 的测试里所有 JSON 期望都是 `"logo_url":null`、`"avatar_url":null`、`"logo_asset_id":null`。
  - coverprofile：上面列的行执行次数都是 0，其中有 `UpdateWorkspace` 换 logo 的分支（`update_workspace.go:54-55`）、绑定的两处失败出口、接受邀请与改角色的 `LockCaller` 拒绝、`imageIDPatch` 的“给了值”与“给了 null”两个分支（`workspaces.go:112-115`）。
  - 变异探针：去掉三处挂图的赋值、让 `imageReply` 恒答 null，`go test -short ./internal/modules/workspace/app/` 与 `./…/adapter/http/` 仍然全过。
  - 这些路径由 `bootstrap` 的组合测试核（例如 `bootstrap/invitation_image_preview_test.go:28` 的 `checkSignedImageReply`），那些测试要数据库。
- **代价**：图片挂错对象（按资产 id 取映射，`image_reads.go:24`）、`logo_asset_id: null` 被当成“不改”、换 logo 时绑定失败却写了工作区行，这几种回归在不要数据库的那一层都不红，只能等十万行的组合测试；本机没有 Docker 时改这几处等于没有测试。
- **建议**（小）：`app` 加一个返回固定 `ImageURL` 的替身，各一格核“logo 挂在自己的工作区上、头像挂在自己的成员上、预览带 logo”，再各一格核 `UpdateWorkspace` 换 logo 的次序（锁绑定 → 写 → 应用）与两处失败；`adapter/http` 加一格非 null 的回答与 `logo_asset_id` 给值、给 null、不给三种请求体。
- **裁定核对**：M5 `specs/P4-image-access.md` §5 要求“每个表中列出的响应操作实际产生URL”，没有说在哪一层核；没有免去模块内测试的裁定。

### S05-05 清理项（合并）

- **位置与现状**：
  1. **M5 之后没跟上的注释**：`app/respond_invitation.go:15-17` 说账户行的 `FOR SHARE` 是“the first lock”，`app/ports.go:33-39` 说 `Accounts`“Call it as the transaction's first lock and never later”；接受邀请现在先 `LockCaller`（同一行的 N）再 `ShareAccount`（`accept_invitation.go:60-63`），同一行锁两次、多一次往返。`accept_invitation.go:42-49`、`update_member.go:40-51` 的次序说明里没有凭证锁。M3 设计 3.6 的取锁表没有这四个读，接受邀请、改角色、修改工作区几行也没有账户行的 N（只在 M5 的 spec 里）。
  2. **放错位置的注释**：`app/list_members.go:14-16` “ListWorkspaceMembers lists a workspace's members: GET …”现在挂在 `ListMemberRows` 接口上，`ListWorkspaceMembers` 类型（`:29`）没有注释。M5 加的导出类型与构造函数多数没有注释、几个类型挤在一起不空行（`get_workspace.go:13-31`、`list_workspaces.go:11-29`、`update_workspace.go:10-29`、`asset_access.go` 整个文件、`module_assets.go`、`image_references.go`），与同包 M3 的写法不一致；`asset_access.go` 的 `Inspect` 与 `Check` 的分工只能从调用方猜。
  3. **构造函数两种写法**：一半用 `Deps` 结构（创建、接受、读、列出、修改），一半是 5–7 个位置参数（`delete_workspace.go:25`、`leave_workspace.go:21`、`remove_member.go:22`、`reactivate_member.go:44`、`decline_invitation.go:20`、`update_invitation.go:22`）；`delete_workspace.go:80` 一行 280 个字符。
  4. **小的重复**：`get_preferences.go:38-44` 把 `decide`（`lock.go:70-80`）又写了一遍；`get_workspace.go:44-53` 与 `list_members.go:54-63` 的“`LockCaller` → `ShareImageWorkspaces` → 核对锁到了”相同，project 那边有 `ImageReadLocks` 收着，这里没有；`adapter/postgres/purge.go:18-53` 三个函数、`queries/purge.sql:1-35` 三条语句除表名外相同（SQL 是 sqlc 不能以表名为参数所致，Go 的三个包装可以收成一个）。
  5. **SQL 里写死的管理员取值**：`queries/members.sql:80`、`queries/deactivation.sql:21,24` 的 `role = 20`，没有从 `shared.RoleAdmin` 传入。
  6. **写法**：`queries/assets.sql`、`queries/images.sql` 是压成一行、没有说明的 SQL，同目录别的查询每条都有来由；`image_references.go:19` 用不带字段名的五个字符串构造 `ImageReferenceDeclaration`。
- **代价**：读代码的人会照注释以为接受邀请的第一把锁是 S；其余是一致性与查找成本。
- **建议**（小）：逐条照改；第 1 条的设计表随 S05-01 一起补。
- **裁定核对**：无相关裁定。

## 4. 架构与 SOLID

**职责与边界是清楚的。**

- `domain` 只有值与纯函数（slug、名称、保留名单、邀请批次、令牌格式），不知道存储与 HTTP。
- `app` 一个用例一个文件，端口按用例切得很细（`ports.go`、`invitation_ports.go` 里三十多个小接口，大的靠嵌入小的拼），接口隔离做得好；跨模块的协作全部经端口（`Accounts`、`MemberProfiles`、`CallerLock`、`InvitationMAC`、`ProjectCascade`、`ImageBindings`），由 `bootstrap` 转换，没有直接引用别的模块。
- 别的模块的 SQL 不碰这四张表（在 `internal/modules` 下除本模块外检索 `workspaces`、`workspace_members`、`workspace_member_invites`、`workspace_user_properties`，零命中），本模块的 SQL 也只碰自己的表：没有共享表的隐性耦合。
- 组合分三处（`New`、`NewAdmin`、`NewDeactivator`）是 M3 设计 6.6 定的，命令行不必建 HTTP 一侧。

**用例把授权、锁、写、事件放在一个函数里，这是加锁约定决定的，不是混乱。** “先锁父行、再判定、再查依赖行、再读时钟、再写”的次序是 3.6 约定二的合同，用例就是这条次序的事务脚本。重复的步骤已经抽出来了：`lockAndDecide`、`lockedMember`、`lockInvitation`、`responder`、`membershipEnd`、`decide`。授权只有一处调用点（`Authorizer`），规则表在 access 模块。

**几处要知道的取舍：**

- 端口的名字带着 Postgres 的锁型（`ShareWorkspaceBySlug`、`LockWorkspace`、`ShareImageWorkspaces`），`app` 因此知道行锁的语义。换存储不在路线上，这里不算问题；但替身验证不了锁，真正的保证在 `adapter/postgres` 的测试里。
- `Store` 一个类型实现了全部仓储端口、给别的模块的五个端口、purge 的四步与图片引用的解除，约六十个方法，另有 `Directory` 包着它换一套方法名。消费方各取所需，所以代价低；`New` 与 `NewPurgeStore` 两个构造函数造出的 `Store` 能力不同（前者没有受保护的引用表），purge 遇到外键错误时照错返回，是安全的一侧。
- M5 把图片的两段式协议（`LockImageBindings` → 写 → `ApplyImageBindings`）编进了 `UpdateWorkspace`，工作区行的 `updated_at` 取自 asset 一侧返回的时刻，改名也要锁住当前 logo 的资产行。这是 P4 spec §2 规定的，identity、project 同形，交 S12、S16 看。
- 开闭：加一张工作区下的表要动迁移、两条 SQL、两个包装、`WorkspaceDeleter`、`cascade`、`Provide` 的 purge 步骤与几处测试，`bootstrap` 有删除与 purge 目录的守卫会在漏改时报红（`workspace_deletion_test.go`、`purge_catalog_test.go`）。加一种事件载荷没有这样的守卫（S05-02）。
- 与 project 模块的重复都是小段的模板：`decide`（9 行）、`AssetIntent` 一组与 `module_assets.go`（14 行）、`image_references.go`（两处各 14 行）、purge 的包装、`handler.go` 的 `Register`。它们来自“端口由消费方声明、由 `bootstrap` 转换”，单看每处代价很低；是否值得收到 `shared` 或 `platform` 由 S16 统一判断。成员的改角色、移出、离开在两个模块里形状相似，但规则不同（工作区的唯一管理员规则、邀请的连带、项目的角色上限），不该合并。

**值得保留的做法：**

- 重读与取锁用同一个条件：锁父行的语句带 `deleted_at IS NULL`，等锁之后 Postgres 在最新版本上重判；按资源寻址的写“读 → 锁父行 → 重读并核对仍属于这个父行”。
- 结束成员关系的三条路（移出、离开、停用）共用 `membershipEnd` 与同一个 `ProjectCascade.EndMemberships`；只会写一行的语句核对受影响的行数（`EndMember`、`ReactivateMember`），不是 1 就当内部错误。
- 邀请的令牌不落库、先验令牌再读库、各种失效同一个 404。
- 保留名单只有一份，三段各有守卫（`bootstrap/reserved_test.go:66` 与 web 的 `navigation.test.ts`）。

## 5. 测试

**有价值的：**

- `adapter/postgres` 的测试是这一片最好的部分：真库、一格一个新库、用 `lock_timeout`、`pgtest.RowWaits`、`WaitForLockWaitBehind` 确定性地证明锁型、取锁的 `id` 次序、等锁之后跳过已删除的行；没有一处 `time.Sleep`。每格都带“对照组”（不该被锁的行、不该被改的列、另一个工作区）。两个 `gocognit` 超线的函数（三方的交错）复杂是题目本身决定的，注释把时序讲清楚了。
- `adapter/http` 的测试经真实路由、替身用例，逐字比 JSON 与问题码；`apitest.Main` 核契约声明的每个问题码都有测试答出。
- `domain` 的测试用 `t.Run`，边界齐全（令牌逐位翻转、21 种不是令牌的串、slug 的换行与非 ASCII）。
- `app` 的测试对拒绝与失败的覆盖很细：每个用例都有“每一步失败时原样返回、之后什么都不跑、不是 404 也不是 422”的表，状态机的每个分支都有格。

**有问题的：**

- `app` 层整串调用日志的写法与它已经出现的补丁，见 S05-03。
- 图片路径在模块内没有测试，见 S05-04。
- `adapter/postgres/delete_workspace_test.go:58-81` 的 `deleteRows` 在测试里把用例的级联次序又写了一遍（少了项目一步）；用例加一步时它不会跟着变。真正的级联由 `bootstrap` 的测试核，这里只证明四条语句各自的效果，所以没有单列发现。
- `clock_test.go` 一个函数里用 13 个闭包把所有写用例的调用串各钉一遍，与各用例自己的“LocksThenDecidesThen…”测试重叠，是 S05-03 里最先该收的一处。

**关键路径上没有缺口的**：重复接受、已忽略、恢复为访客的连带、唯一管理员的两条规则、停用的五步、删除的四步、邀请批次的排序与唯一键冲突的翻译、19 种交错里属于本模块的锁（3.6 的清单）都有测试。组合层的交错没有读（属 S32）。

## 6. 核过、没有问题的

- **最后一个管理员。** 离开：管理员先查 `HasOtherAdmin`（`leave_workspace.go:48-56`）。移出与改角色：不能动自己（`own_membership`），判定在工作区的 N 之下，互相降级时后到的一方读到已提交的角色而被拒绝（`lock.go:65-69`，3.7）。停用：`SoleAdmin` 在全部工作区的锁之下查，只他一人时允许并删掉那里的待接受邀请（3.7、3.9）。接受邀请不减少管理员：有效成员的角色不变（`accept_invitation.go:74-75`）。逐个并发组合推过（两位管理员一个离开一个停用、接受与唯一管理员的停用、改角色与改角色者的停用），都被账户行或工作区行串起来。
- **重复接受、并发接受与移出、接受与删除工作区。** 接受即软删邀请，第二次在 `LockInvitation` 读到 0 行答 404；同一账户的两个回应在账户行上串行；接受（工作区 N）与撤回、忽略（工作区 S）、删除工作区（N）在工作区行上互斥；移出在同一把 N 之下先删发给他的待接受邀请、再结束成员关系。取锁次序各路一致（账户 → 工作区 → 邀请 → 成员 → 项目），没有找到能成环的组合。
- **邀请没有有效期、已忽略的仍占着邮箱、邀请人被降级或停用之后邀请仍有效、邀请的角色不另查上限。** 都是裁定：3.8（`M3-design.md:406` “没有有效期”，`:398`，`:378` “链接属于邀请”，`:367` 只有管理员邀请所以角色自然不高于邀请人）。规则表里四个邀请操作确实只给管理员（`access/domain/rules.go:68-73`）。
- **停用的账户。** 接受、忽略、建工作区都最先锁账户行并在锁下读 `is_active`，停用的答 401；`reactivate-member` 允许停用的账户、不查有没有管理员，是已登记的限制（3.11，`:460-462`）。
- **`LockMemberWorkspaces` 等锁之后的子查询。** 等锁后的重判只对被锁的工作区行用最新版本，`EXISTS` 里的成员行仍是语句开始时的快照，所以返回的工作区可能含他刚被移出的那个。之后的 `SoleAdmin`、`LockInvitationsToDelete`、`EndWorkspaceMemberships` 都是新语句、各自带 `is_active`，对那个工作区什么都不写；“他之外没有有效成员”为真的工作区只可能是本来就该清邀请的。没有问题。
- **slug 的复用。** 部分唯一索引（`00006:23`）使软删之后立刻可用；本模块所有按 slug 的查询都带 `deleted_at IS NULL`（`AssetWorkspaceFacts` 按 id、有意含已删除的）；有测试（`store_test.go:124-137`、`delete_workspace_test.go` 末尾重建同名工作区）。3.10 的裁定。
- **保留名单。** 解析严格（未知的段头、段外的名字、不合 slug 写法、重复、空段都让进程起不来），三段各有守卫。`api-docs` 等后来加进名单的名字没有做“已有同名工作区”的启动检查，是 M8 设计 §15 I 的裁定（v0 之前没有已发布的实例）。
- **删除工作区的级联。** 次序与锁照 3.6 的表：工作区 N → 判定 → 邀请按 `id` 锁 → 项目按 `id` 锁 → 读时刻 → 五步 → 发布事件；六个模块订阅（issue、planning、asset、notification、navigation、webhook）。`Change{OldID: &project}` 取循环变量的地址在 Go 1.27 下每轮一个变量，不是别名。
- **降为访客不查项目的唯一管理员。** 3.7 的裁定（项目由工作区管理员管理，与 Plane 相同）。
- **注册时核对邀请与建账户不在一个事务里**（`signup_invitations.go:28-40`）：核对之后、建账户之前邀请被撤回，会多出一个没有成员关系的账户；之后的接受读不到邀请。窗口极窄、没有越权，不报。
- **令牌与日志。** 16 字节的 MAC、严格解码、不落库；接口调用日志不存请求体与查询串（迁移 `00059` 的说明），令牌不会进库。
- **`PurgeWorkspaces` 不查 `Limit`**：`postgres.PurgeProtected` 里查（`protected_purge.go:44`）。
- **静态扫描的线索。** 测试里的 `bodyclose`（`httptest` 的记录器，不是真的连接）、`noctx`、`gosec G101`（夹具里的令牌）、`handler.go:149` 的 `prealloc`：都没有真实的代价，不报。`clones.txt` 的 7 段见第 4 节与 S05-05。

## 7. 复核

复核者没有看过审查过程，只拿到上面的记录与发现清单。四条“一般”全部核了，“轻微”的 S05-05 按规矩不核。每条先只看位置、从代码推一遍，再对照审查者的说法与 `docs/v0` 里的裁定。

**跑过的**（都不要数据库；探针文件在 `.superpowers/sdd/final-reviews-1224/tmp/S05/`，以 `verify_` 开头，没有落进源码树）：

- 重跑审查者的变异探针 `overlay_images.json`：`go test -short -p 2 -count=1 -overlay … ./internal/modules/workspace/app/` 与 `./internal/modules/workspace/adapter/http/` 都是 `ok`。
- 两个包各取一次 coverprofile，查执行次数为 0 的行。
- 给 S05-03 数代价的三次探针（`workspace/app` 一个包）：
  1. `verify_overlay_step.json`：在 `RemoveWorkspaceMember` 的 `lockedMember` 之后多加一次无害的 `MemberByID`。4 个测试函数、19 格变红。
  2. `verify_overlay_step2.json`：在 1 之上只改 `removalCalls` 一个辅助函数（2 行）。全绿。
  3. `verify_overlay_first.json`：把多的这一步放到事务的最前面，同样只改 `removalCalls`。还剩 `TestRemoveWorkspaceMemberRefusals` 的 6 格红（按下标切的 5 处与 1 处明写的串）。
- 没跑：`adapter/postgres` 与 `bootstrap` 的测试（要数据库）。S05-01 的后果因此仍然只是从代码与行锁的相容关系推出来的。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S05-01 | 成立 | 一般 | 读 | 事实逐条对上，后果没能在数据库上复现；裁定确实没有覆盖读路径的代价 |
| S05-02 | 成立但降级 | 轻微 | 读 | 主体（四份 `deletedProjects`）是已登记进 v0 之后的遗留 M7-M8-09.1，审查者的裁定核对漏了它；剩下的只是发布方一侧的清理 |
| S05-03 | 成立但降级 | 轻微 | 跑 | 现状属实，但代价实测是每个用例 1–7 处，不是“十处到几十处”；断言调用次序与实参是 M3 spec 定的做法；剩下的是三处补丁、`t.Run` 与夹具的清理 |
| S05-04 | 成立 | 一般 | 跑 | 变异探针与覆盖都重现了；没有免去模块内测试的裁定。组合层有覆盖，后果是反馈慢，不是漏网 |
| S05-05 | 未核 | 轻微 | — | 轻微不核 |

### S05-01 成立，一般

- **事实都对上了。**
  - 四个读现在都在事务里取行锁：`app/get_workspace.go:43-47`、`app/list_workspaces.go:41-45`（锁的是全部候选，`imageWorkspaceIDs(candidates)`）、`app/list_members.go:53-57`、`app/get_invitation.go:44-48`。
  - 锁型：账户行是 `FOR NO KEY UPDATE`（`identity/adapter/postgres/queries/users.sql:24-33`，经 `identity/app/credential_lock.go:29-50` 再读一次会话或 PAT）；工作区行是 `FOR SHARE`（`queries/assets.sql:2`）；邀请行是 `FOR SHARE OF i`（`queries/invitations.sql:37`）。
  - M5 之前不开事务：`git show 7db590d83^:…/list_workspaces.go` 是一次 `ListWorkspaces`，`git show 2c54e0aad^:…/list_members.go` 的注释写着“A read opens no transaction and decides directly”。
  - 成员列表在取了两把锁之后才判定（`list_members.go:45` 只按 slug 读，`:64` 才 `decide`）；`list_members_test.go:132` 的“not visible”一格经 `:148-150` 期望 4 次调用。
  - workspace 的事务不带 `lock_timeout`：`bootstrap/app.go:226` 的 `NewTxManager(pool, CommitTimeout)` 经 `app_modules.go:152` 传入；带 `LockTimeout` 的只有工作项一侧（`bootstrap/gate.go:59`）。连接池默认 10（`configs/config.yaml:27`），请求期限 15 秒（`:15`）。
- **试着推翻的三处，都没推翻。**
  - 有没有裁定覆盖这份代价：做法本身是裁定（`M5-files/specs/P4-image-access.md:81,85,90,94`，M3 设计 `:160`、`:208`、`:1174` 也已回填）。在 `docs/v0/M5-files/` 里搜“饿”“越过等待”“17.4”“不对称”“连接池”，没有读路径的饥饿或占连接的讨论；`P4-image-access.md:96` 的“多锁批次代价明确记入1000引用实测”说的是批量取锁的耗时，不是这件事。
  - 有没有别的机制挡住占连接：M4 为工作项的写专门做了“不持连接排队”的写闸门与交错 20 的回归测试（`M4-design.md:348`），M5 的项目读也先进这道闸门（`P4-image-access.md:87`）。工作区这四个读没有闸门，也没有 `lock_timeout`，所以挡不住。
  - 非成员先取锁是不是新问题：不是。`P4-image-access.md:85` 明写了成员列表的次序，`M4-design.md:261` 也记着“M3 取的是工作区 S（共享）”，非成员从 M3 起就能经项目级的写取到这把 S。审查者第 4 条自己也只把它算作“添持锁者”。这一条里真正新增的是读、账户行上的串行与占连接。
- **两处要改正的说法，不影响结论。**
  - `M3-design.md:2332` 的原文只点名 M4 的工作项写要自己论证，不是泛指“以后高频的取 S 者”。引申是合理的：17.4 的风险评估以“项目管理类的写”为前提，`M4-design.md:259` 又写明留在工作区 S 上的应当是“较少的路径”。
  - “往返从 1 次变成 7–10 次”只对 `GET /workspaces` 成立；`GET /workspaces/{slug}` 原来是 2 次（读加判定），成员列表原来是 4 次。
- **级别**：一般、把握中，照旧。工作区 N 只在少见的情形下被长时间持有（写在等项目行，或没有期限的管理命令在等锁），所以不到“重要”；一旦出现，等锁的读各占一个连接，10 个连接排满之后影响整个实例，所以也不该压成“轻微”。

### S05-02 成立但降级为轻微

- **事实对**：`issue/app/delete_rows_on_deletion.go:38-66`、`planning/app/delete_rows_on_deletion.go:41-69`、`navigation/app/delete_rows_on_deletion.go:39-67`、`notification/app/deletion_events.go:47-75` 四份逐字相同；发布处 `workspace/app/delete_workspace.go:76-80` 内联拼装，类型名在 `module_events.go:4` 又写一遍。
- **降级的理由一：主体已经登记。** 四份 `deletedProjects` 是 M7 P3b 审查提出的（`M7-collaboration/reviews/P3b-views-review.md:91`），登记为 `M8-open-release/handoffs/M7-closeout.md:196` 的 M7-M8-09，验收条件就是“抽到 `shared`（或一个平台包）则四个订阅者…改用它；不抽则写明理由”。M8/P2a 做完了 `purge.go` 的一半，`deletedProjects` 的一半明确留给 v0 之后（`M7-closeout.md:197`，`M8-design.md:437`、`:750`）。准则第 6 节说已登记的遗留不重复报，除非级别该更高；审查者没有主张更高，他的裁定核对写“没有反对集中的裁定”，漏了这一条登记。
- **降级的理由二：代价数多了。** 让事件多带一种 `Change` 时要改的是发布处与四份严格的校验，共 5 处。asset（`asset/app/deletion_events.go:52-55`）与 webhook（`webhook/app/forget_deleted_workspace.go:30-33`）不看 `Changes`，不用动，所以不是“4–6 份”。漏改一份时每一次删除工作区都以 500 回滚，CI 里的组合测试必然变红，不会带到线上。
- **剩下的**是登记里没有的一小块：发布方没有构造函数、类型名写两遍。这是清理项，做 M7-M8-09.1 时一起收。

### S05-03 成立但降级为轻微

- **现状属实**：76 个测试函数；`log.calls` 的引用我数到 187 处（审查者 181）；按下标切片的约 43 行；`t.Run` 5 处，都在 M5 加的两个文件里。三处补丁在 `accept_invitation_test.go:247-249`、`clock_test.go:111,120`、`list_members_test.go:148-150`。
- **代价实测比说的小得多。** 期望值大多由每个用例的一个辅助函数拼出来（`removalCalls`、`endingCalls`、`lockedDecision` 等），所以：
  - 在锁之后加一步：19 格变红，改 1 个辅助函数（2 行）全绿（探针 1、2）。
  - 在事务最前面加一步，也就是 M5 加 `LockCaller` 那种最坏的位置：1 个辅助函数加 6 处期望，共 7 处（探针 3）。
  - 历史也对得上：M5 给六个用例加 `LockCaller` 的两次提交，在已有测试里一共只删改了 12 行与 24 行（`git show --stat 7db590d83`、`2c54e0aad`）。
  - 所以“少则十处、多则几十处”不成立，实际是每个用例 1–7 处。
- **“没有相关裁定”不准确。** 断言调用次序与实参是 M3 的 spec 定下的做法：`M3-workspace-project/specs/P1-platform.md:187` 写着“存储和锁的每次调用记下参数和是否在事务里”“调用顺序和参数；一个事务”。它有实绩：`specs/P7b-labels.md:334` 的变异 `s25-create-greatest-unlocked`（在锁之前读）就是在单元一层的调用次序上被发现的。`M6-cycles-modules/specs/P3a-issue-membership.md:84` 也把“加一步，断言随之改这一处”当作正常成本。
- **剩下成立的**是可读性：三处补丁让表里的数字与实际期望对不上，循环里不用 `t.Run`，包级夹具散在几个文件里，`fakeWorkspaces` 偏宽。这些是清理项。是否在各模块统一换成“只断言里程碑次序”的写法，仍交 S33 判断。

### S05-04 成立，一般

- **重现了。** 审查者的三处变异（`app/image_reads.go:25,57`、`app/get_invitation.go:62` 的赋值去掉，`adapter/http/workspaces.go:127` 恒答 null）在两个包里都不被发现。
- **覆盖也对上了。** 执行次数为 0 的有 `image_reads.go:24-26,56-58`、`get_invitation.go:61-63`、`update_workspace.go:42-43,50-51,54-55,58-59,65-66,70-71`、`accept_invitation.go:61-62`、`update_member.go:63-64`、`adapter/http/workspaces.go:112-115,121,127`。
- **替身确实不走成功路径。** `app/fakes_images_test.go:14-40` 的 `noWorkspaceImages` 见到引用就报错，`workspace_images_test.go:47-58` 的 `workspaceImageReader` 恒答 `nil`；`app` 的测试里没有一处构造 `ImageURL`。
- **试着推翻的两处。**
  - 有没有裁定说这些只在组合层测：`P4-image-access.md:100-109` 要求“实际产生URL，读取真实内容”，没有说模块内不测。`fakes_images_test.go:14-15` 的注释约束的是旧的无图用例不得悄悄走假的成功路径，不是禁止写带图的单元测试。
  - 上层有没有覆盖：有。`bootstrap/workspace_images_test.go:16,69`（含 `{"logo_asset_id":null}`）、`workspace_images_reads_test.go:11`、`member_avatar_images_test.go:10`、`invitation_image_preview_test.go:10`、`member_invitation_image_failures_test.go:12`。所以这些回归在 CI 里不会漏网。审查者写的后果（不要数据库的一层不红、本机没有 Docker 时等于没有测试）是准确的，没有夸大。
- **级别**：一般，照旧。这是局部的测试缺口，补法小；标题里的“变异不被发现”只对这两个包成立。

### 补充发现

没有。核的过程中沿着取锁次序看过读路径会不会与写路径、清理任务成环（账户行总是第一把，同一事务只锁一个账户行；多行的工作区锁都按 `id` 升序；读不把 S 升级成 N），没有找到“重要”或“阻塞”级别的缺陷。这不是一轮新的审查，只是核对时顺路看到的范围。
