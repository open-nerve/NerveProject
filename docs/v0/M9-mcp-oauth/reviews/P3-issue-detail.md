# P3 · 工作项直接定位、读取范围、详情与最新评论复核

覆盖 T3、T5、T6，回归 P3-A2 至 A6 中的读取部分。这里只记录独立副本、真实 PostgreSQL 和测试 OAuth 客户端的观察。实际外部 Agent 的体验留在 P8。

## 边界与复用

- `mcp/app.Query.Scoped` 从有效项目构造 `shared.WithProjectScope`。按用户、工作区和项目求交，再将历史上限和当前资格的 OwnOnly 取或。嵌套不能扩权，换用户或工作区不继承权限。没有携带受限范围的原生入口保持原规则。工作区动作仍由各工具分支和原生角色规则分别判定。
- `access/app.Authorizer` 逐对象复判，`ReadableProjects` 保持原项目次序。issue 装配的 `ScopedProjects.Visible` 用在工作区列表、成员页、模糊检索和普通关联，`Historical` 用在活动。历史项目、仅本人项目和关系两端先于活动的 SQL 排序、LIMIT 和游标判断生效。历史保留资格不能扩大当前委托。
- `GetIssueByIdentifier.find` 仍在工作区的完整未删目录按原生 `MatchIdentifier` 定位。受限上下文和 P1 单项目端口还检查输入键的大写与存储键逐字一致。只有主动检索才查候选。编号、本站 `/{slug}/browse/{identifier}` 和两个项目详情路由共用定位，稳定 ID 再核对实际项目和工作区。未识别的路径不访问网络。项目键复用后旧 ref 仍指向原对象。
- bootstrap 将 `mcp.Detail` 接到与 REST 相同的 issue 实例。在同一只读快照内串行读取。仅按需返回去除 HTML 的正文、当前值、revision、父子、关系、活动、版本、链接和反应。版本独立要求 R.versions 并复用原生版本读权限。链接投影只给主机名和标题，活动只在安全的标量字段上给前后值，不放出历史外键、原始 HTML、预览元数据或资产签名。用户输入按非可信内容标注，不能据此主动解析其他项目。
- `LatestComments` 按 created_at 与 id 同向倒序，下一页使用排他的二元位置，复用原生 ListIssueComments 的可见性、分页、评论反应批量读取。显示名从 PublicProfiles 批量获取。默认 2 条，指定范围 1–10。REST 的最早优先未改。活动与版本同样走原生键集页。父子、关系、链接、反应原生接口返回完整可见列表，在授权完成后按原次序切片，不声称这些原生接口已有 SQL 分页。
- 分区游标绑定授权、目标、真实项目、分区、页长与末条位置。按实际交付末项签发，省略分区显式列出。文本默认最多 1,200 个 Unicode 字符，给未交付分区与下一步留出体积。授权、成员代次和工作区角色在快照外的出站复核由统一资源层负责。

## 红绿记录

| 反例 | 修复及观察 |
|---|---|
| 仅授一个项目，原生账号仍有两个项目，或授权时仅本人而当前角色已升 | 收窄前 `TestProjectScopeNarrowsAuthorizerAndReadable` 得到两个项目且丢失 OwnOnly，`TestProjectScopeOrdinaryAndHistorical` 两种目录都带出额外项目。修复后受限集合和原生集合的独立断言均通过 |
| R02 只有 İ-1 时，原入口以 I-1 折叠命中。再加入隐藏 I-1 | `TestProjectScopeIdentifierUsesFullDirectoryAndExactKey` 先复现受限折叠误命中。修复后 `TestMCPVisibilityTwinIdentifiers` 和 `TestMCPDetailProtocolTwinIdentifiers` 验证两种协议下 get_context 与 get_issue 的编号和链接。I-1 始终与未命中同答，文本、状态及下一步不变。İ-1 始终命中。原生 REST 对 I-1 分别为 200 和 404 |
| R03 键重用、跨域关系和活动 | `TestMCPVisibilityReferenceSurvivesRenameWithoutRetargeting` 验证旧引用、改名、同键新项目、父级冲突及归档直读。`TestMCPIssueDetailRestrictedHistory` 通过原生 HTTP 造出两条可见关系，持有限定授权时仅一条，另一端仅本人时仍不可见，双方均授权才呈现。删除外域目标后历史仍受限 |
| R06 工作区管理员兼项目访客 | `TestMCPVisibilityWorkspaceAdminStillProjectGuest` 只读本人创建的工作项 |
| 最新评论、权限、分区和截断 | 初次 PG 运行分别报缺少评论、关系与正文投影。`TestMCPIssueDetailNewestComments` 以三页评论且最后三条同一时间复核实际 ID，REST 仍最早优先。续页混用分区、工作项、页长及更换授权均拒绝。比较业务行、通知和最近访问全行，未发生隐式写入 |
| 读量和预算 | `TestMCPIssueDetailCommentQueryWindow` 使用单连接专用池，仅计语句名和返回行。12 条留言的第一页和第二页分别用 19、15 条语句（含事务开始和结束），各仅一次 LatestComments，各取 3 行，无升序回扫。`TestMCPIssueDetailProjectionAndSize` 让 10 条留言每条含 1,500 个中文字符，四页各约 12.7、12.7、12.7、4.2 千字节，逐页断言 UTF-8 及 16 KiB 上限，无重复或跳项 |

独立使用 Go 测试的 `-overlay` 临时替换文件做两次反向检验，不修改工作树。去掉 Historical 的范围交集，真实 PG 的 `TestMCPIssueDetailRestrictedHistory` 报可见历史变化。保留 P1 单项目检查但去掉多项目受限上下文的规范键检查，`TestMCPVisibilityTwinIdentifiers` 报可区分原本隐藏的目标。移除两份替换后，以下定向回归通过。

```sh
cd server
go test ./internal/modules/{access,issue}/app ./internal/shared
go test ./internal/bootstrap -run '^TestMCP(Visibility|IssueDetail|DetailProtocol)' -count=1 -timeout=90s -v
go test ./internal/archtest -count=1
```

## T3 收尾反证

合入 T5 和 T6 后，重新从当前工作树各复制一个源文件到独立临时目录。在目录内以 Go overlay 的 `Replace` 指定原文件绝对路径与临时副本绝对路径。每次只替换一处，均运行 `go test -overlay <临时文件> ./internal/bootstrap -run '^<用例名>$' -count=1 -timeout=70s`。两次都执行到真实数据库断言，未改动仓库源码。测试退出后清理临时目录。

| 单独移除的保护 | 失败断言 | 观察 |
|---|---|---|
| `issue/app/visible_projects.go` 中 `ScopedProjects.Historical` 改为直接返回原生 Historical 结果 | `TestMCPIssueDetailRestrictedHistory` 在 `mcp_issue_detail_test.go:134` 失败 | 只授权一个项目，另一个项目的关联改变可见历史数量。进程退出 1，耗时 2.298 秒 |
| `issue/app/get_issue_by_identifier.go` 中规范键条件仅保留 `scope != nil` | `TestMCPVisibilityTwinIdentifiers` 在 `mcp_visibility_test.go:84` 失败 | 只有可见的 İ-1 时，用 I-1 能观察到目标存在。进程退出 1，耗时 2.287 秒 |

恢复两处后，以下原生用户、PAT、项目访客、搜索权限矩阵及 OAuth 读取组联合复跑，退出 0，耗时 7.267 秒。出站撤销与工作区仅改角色的屏障用例也在该组内。

```sh
cd server
go test ./internal/bootstrap -run '^Test(MCP(Visibility|IssueDetail|DetailProtocol|Find)|AWorkItemIsFoundByItsIdentifier|APersonalAccessTokenAuthenticates|TheGuestRuleHoldsForRelations|PermissionMatrixSearch)' -count=1 -timeout=90s
```

## T5 联合验证

`cd server && go test ./internal/bootstrap -run '^TestMCPFind' -count=1 -timeout=90s` 通过。四个主测试与 15 组错误参数通过真实 OAuth 资源路由，未直接调用列表适配器。

独立核对调用链。`Query.Bind` 在续页恢复原查询并按项目重判分支与字段，`Find` 将获准项目和 OwnOnly 交给原生用例。存在 source 时，通过同一精确定位器解析，再传真实 issue ID。四种查询分别走 `SearchIssues`、`ListMemberIssues`、`ListIssues`、`ListWorkspaceIssues`。原生解析器最终裁决日期、项目条件和成员关系组合。授权在候选、总数和排序之前生效，响应仅从原生结果中投影可读字段。

- `TestMCPFindPagingAndHiddenProjects` 将另一个原生有权但未授权的项目穿插在列表中。本人、未完成、两个优先级以及两条截止日条件同时生效，子项默认保留。比对 REST 的项目原序，三页分别 2、2、1 条，总数保持 5。仅新增隐藏记录、同一连接切换协议、显式指定项目均不影响可见集合。跨连接游标和带新条件的续页被拒绝。
- `TestMCPFindWorkspaceGuestAndProfile` 比对成员页 assigned、created、subscribed。原生工作区降访客会联动项目降访客，工作区按 me 筛选仍可用。经 REST 核对，只看到本人创建且获指派的 1 条，不会多出他人创建但曾指派给本人的记录。成员页和降权前的游标均已不可用。
- `TestMCPFindAuthorizedSearchTwins` 验证请求主动检索时，I-1 在两份副本上都只命中 İ-1。额外覆盖裸序号、项目限定、正文不参与标题检索、排除关系源、候选 ref 回读及达上限不伪造下一页。
- `TestMCPFindArchiveAndInvalidFilters` 核实归档列表要求 `issue.archive`（项目 Admin 和 Member 均有此资格），降为仅本人可见的项目访客后，已知本人创建的归档项仍能精确直读。字段和类型错误通过协议拒绝，结构合法的冲突组合给出 unsupported_filter，禁止静默退化为更宽查询。

## T6 收尾复核

最终核查发现两处需要补强，均先以纯 Go 用例重现，修复后执行 `cd server && go test ./internal/modules/mcp/app -run '^TestDetail' -count=1` 通过。

- 原生显示名可以由用户填写邮箱或 URL。`TestDetailPublicNames` 在原实现中观察到这些字符串被原样投影。受限详情现对作者与负责人复用人员候选的过滤、空白归一和长度限制。过滤后无可用名称时只显示“未命名成员”。不改变原生资料，也不收集额外个人信息。
- 分区续页只传 issue 和 section_cursor。版本页的初始请求走 R.versions，续页的输入形状会先匹配 R.issue。`TestDetailSectionFieldCeiling` 重现旧授权缺某一分支的 section_cursor 时仍签发或接受续页。现在签发和消费两端都要求实际项目的 `R.issue:section_cursor`，版本分区额外要求 `R.versions:section_cursor`。测试覆盖五种组合。无续页资格仍可取已获授权的第一页，有剩余时明确标记截断，不给越权下一步。
