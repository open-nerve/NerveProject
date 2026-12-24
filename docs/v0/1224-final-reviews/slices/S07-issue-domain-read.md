# S07 工作项：领域与读

被审的树：`6aa1afaa`。本记录只读代码，没有改任何文件。

## 1. 范围与读法

- **源码：全读。** 清单里的 98 个文件、7,870 行都读了：`domain` 34 个、`app` 27 个、`adapter/postgres` 的 Go 15 个与 SQL 12 个、`adapter/http` 7 个、`adapter/content` 2 个、`adapter/river` 1 个。`list_issue_subgroups.sql` 的第 1–89 行是用 `diff` 核过与 `list_issue_groups.sql` 逐字相同（只差第 1 行的查询名）之后只读了第 88–177 行。
- **跟出切片读的**（为了弄清调用，不算本片的发现）：`app/seen.go`、`app/lock.go` 的 `see`、`seeProject`、`decide`、`app/attachment_projection.go`、`app/issue_refs.go` 的 `seenByGrants`、`adapter/content/sanitize.go`、`adapter/postgres/queries/issues.sql` 的 `GetIssues`、`adapter/http/issues.go` 的 `issueRow`、`issueDetail`、`shared/cursor.go`、`shared/page.go`、`shared/date.go`、`access/domain/rules.go:144-146`、迁移里 `issues`、`issue_assignees` 的索引。
- **测试：抽读。** 100 个文件、12,908 行里读了 27 个文件、约 3,300 行（约 26%，没有到三分之一）：
  - `domain`：`list_query_test.go`（全）、`list_cursor_test.go`（前 110 行）、`search_test.go`（前 120 行）、`patch_test.go`、`description_test.go` 的相关段。
  - `app`：`listing_test.go`（前 200 行）、`listing_groups_test.go`（全）、`search_issues_test.go`（全）、`list_workspace_issues_test.go`（全）、`list_relations_test.go`（前 120 行）、`webhook_render_test.go`、`membership_events_test.go`（各前 70–80 行）。
  - `adapter/postgres`：`list_parameters_test.go`、`list_subgroup_arrays_test.go`、`search_issues_test.go`、`list_issue_subgroups_test.go`（全）、`list_issues_test.go`、`list_issue_groups_test.go`、`list_order_test.go`、`planning_stats_test.go`（各前 100–150 行）、`list_precision_test.go:170-237`、`activities_test.go:40-75`、三个 `search_performance_*_test.go`（各看了入口与取证段）。
  - `adapter/http`：`list_issues_test.go`、`list_query_test.go`（全）；`adapter/content/policy_test.go`（全）。
  - 其余 73 个测试文件只看了文件名、测试函数名、用到的夹具，以及用 `grep` 数了“断言调用序列”的出现处（S07-07）。
- **静态扫描**：`findings.tsv` 里本片 168 条：复杂度 77 条（`gocognit` 65、`gocyclo` 12），其余多在测试里（`bodyclose` 20、`containedctx` 10、`prealloc` 13、`usestdlibvars` 10 等）。源码里非复杂度的 13 条逐条看过，没有真实代价：`gosec` G115 的三处 int→int32 转的是至多 101 的页大小与已按 32 位解析的序号（`adapter/postgres/activities.go:14`、`search_issues.go:21`、`:54`）；`exhaustive` 的四处是有意落到默认分支的 `switch`。复杂度最高的几个测试函数记在 S07-09。`clones.txt` 里本片 12 条，都指向三条列表 SQL 与两个参数映射（S07-02）。
- **跑过的**：`go test -short -p 2 -run 'TestParseListQuery|TestListCursor|TestIssueOrderSamples|TestParseSearch|TestChangesNone' ./internal/modules/issue/domain`，通过。`adapter/postgres` 的测试要 Docker，按准则没有跑；SQL 的结论都是读出来的，没有在库上验证。

## 2. 结论

这一片的正确性做得很扎实：列表的全序、游标的规范拼写、数值键的精度、各级总数、可见性的每一条过滤，我带着“它会怎么坏”逐条推过，没有找到会漏行、重行或越权的缺陷（见第 6 节）。最要紧的两件事不在算法里。一是动态列表把每条“改描述”的新旧全文交给所有能读这个工作项的人，访客也在内，绕开了“描述的历史只给管理员与成员”的设计，同一处也让一页动态可以大到几十 MB（S07-01）。二是列表引擎的三条 SQL 与三份参数映射靠手工保持一致，已经出现了只改一条的优化，M8 登记的几项性能工作每项都要改三遍，映射漏一个字段时筛选会静默失效（S07-02）。其余是结构上的债：列表的词表与 `ListQuery` 的不变式散在四层，`domain.Issue` 一个结构兼作几种投影，访客规则在 SQL 里抄了 21 处，`app` 的测试普遍钉死调用序列。可以放心在上面继续迭代，但下一次给列表加筛选、排序或范围之前，值得先把 S07-02、S07-03 收一收。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S07-01 | 重要 | 安全 | 中 | 动态列表把描述动态的新旧全文交给所有能读工作项的人（访客在内），绕开描述历史的权限，单页也可以很大 |
| S07-02 | 重要 | 架构 | 中 | 三条列表 SQL 与三份参数映射手工保持一致：已经漂移，映射漏字段时筛选静默失效 |
| S07-03 | 一般 | SOLID | 高 | 列表的词表与 `ListQuery`、`ListCursor` 的不变式散在 domain、app、adapter、SQL 四层，各自重复校验 |
| S07-04 | 一般 | 架构 | 中 | `domain.Issue` 一个结构兼作详情、列表行、搜索行与父项探查：字段有效性靠注释，搜索等路径白读描述全文 |
| S07-05 | 一般 | SOLID | 中 | 可见性规则没有单一出处：访客规则 1 个 Go 方法加 9 个 SQL 文件里的 21 处谓词，分诊的排除有两种写法 |
| S07-06 | 一般 | 架构 | 中 | 列表的原始查询经 context 旁路传给用例，按 operationID 的字符串表登记；漏登记时筛选被静默忽略 |
| S07-07 | 一般 | 测试 | 高 | `app` 的测试普遍断言完整的端口调用序列与次数（21 个文件里 17 个），引擎的失败矩阵在四个文件里各抄一遍 |
| S07-08 | 轻微 | 性能 | 高 | 标签、负责人、显示名三份目录每个列表请求都读，只有两个排序码用得上 |
| S07-09 | 轻微 | 清理 | 高 | 一组清理项：三种游标约定、重复的游标类型、魔法数、一次性取证的测试等 |

### S07-01 动态列表把描述动态的新旧全文交给所有能读工作项的人，绕开描述历史的权限

- **位置**：`server/internal/modules/issue/adapter/http/activities.go:18`；`server/internal/modules/issue/app/activities.go:49`；`server/internal/modules/issue/adapter/postgres/queries/activities.sql:2`；写入处 `server/internal/modules/issue/domain/activity.go:179-181`、`server/internal/modules/issue/app/update_core.go:297`（属 S08）；规则表 `server/internal/modules/access/domain/rules.go:144`、`:146`（属访问控制的切片）。
- **现状与证据**：
  - 改描述时写一行动态，`old_value` 是改之前的整份 `description_html`，`new_value` 是改之后的（`update_core.go:297` 把 `i.DescriptionHTML` 与 `clean.HTML` 放进 `domain.Changed[string]`，`activity.go:180` 原样写入）。描述上限 500,000 个字符（`domain/description.go:10`）。
  - `GET /issues/{issue_id}/activities` 以 `issue.read` 判定（`activities.go:49` 的 `Locks.see(..., domain.ActionRead)`），SQL 是 `SELECT a.*`，只按“引用了看不到的工作项”过滤 `parent` 与四种关联的行（`activities.sql:5`），HTTP 层对每一行原样返回 `old_value`、`new_value`（`http/activities.go:18`），没有按字段或角色处理。`adapter/postgres/activities_test.go:54` 把 `description` 列在“照常返回”的字段里，`bootstrap/issue_activity_pages_test.go:133` 断言接口返回描述动态的 `new_value`。
  - 规则表：`issue.read` 给管理员、成员、访客（`rules.go:144`）；`issue_description_version.read` 只给管理员、成员（`rules.go:146`）。
- **触发条件与后果**：
  1. **绕开权限。** 访客（`guest_view_all_features` 打开时能读全部工作项，否则能读自己建的）调 `GET /issues/{id}/activities`，在每条 `field = "description"` 的行里拿到这次修改之前与之后的整份描述，也就是描述的历史；同一个人调 `GET /issues/{id}/description-versions` 是 403。被删掉的内容（比如误贴进描述又删去的东西）对访客一直可读，而且动态不像描述版本那样只留 20 条。
  2. **载荷。** 只有“最新一行就是本人的描述行”才合并（`app/description_activity.go:15`），两个人交替改，或同一个人在两次改描述之间改了别的字段，就各写一行。一个 50 KB 的描述被这样改 50 次，这个工作项的一页动态（`limit` 默认 50）约 5 MB；按上限算，一页 100 行可以到 100 MB 量级。页面打开详情时读完动态的全部页（M4 设计 3.13“增量读取”），而这两列页面并不显示（M4 设计 `:1681`）。经接口频繁改描述的调用方（脚本、agent）最容易走到。
- **建议**：接口对 `field = "description"` 的行把 `old_value`、`new_value` 返回 `null`（页面不读它们；`issue_activity_pages_test.go:133` 的断言与契约里这两列的说明随之改）。要保留给有权的人时，改成只对有 `issue_description_version.read` 的调用者返回。更彻底的做法是动态里不再存描述全文（历史已经在 `issue_description_versions` 里），那一步涉及写入与已有数据，属 S08，另议。工作量：小（只改读的一侧）。
- **裁定核对**：M4 设计 3.4 的规则表（`M4-design.md:234`：“页面只给管理员、成员显示历史……Plane 服务端允许访客，登记差异”）与差异表（`:1134`：“描述的历史 | 访客能读 | 管理员、成员”）明确把描述历史收给管理员与成员；3.13 的第 4 行（`:508`）定了动态里存新旧描述、如何合并；`:1681` 只说“描述的那两列不显示”。没有找到哪一处裁定“接口把这两列交给访客”或讨论过这两列的大小；`plane-diff.md:572` 只登记了合并的差异。P7c 记录 §7 与 M8 各段的遗留里没有这一项。把握写“中”：事实是读代码确认的，定级取决于负责人是否把 3.4 那条当成服务端的保密要求。

### S07-02 三条列表 SQL 与三份参数映射手工保持一致：已经漂移，映射漏字段时筛选静默失效

- **位置**：`server/internal/modules/issue/adapter/postgres/queries/list_issues.sql:1-129`、`list_issue_groups.sql:1-148`、`list_issue_subgroups.sql:1-177`；`server/internal/modules/issue/adapter/postgres/list_issue_groups.go:41-56`、`list_issue_subgroups.go:43-58`、`list_parameters.go:23-99`；测试 `list_parameters_test.go:69-74`、`:101-108`。
- **现状与证据**：
  - 三条查询共 454 行。`list_issue_groups.sql` 与 `list_issue_subgroups.sql` 的第 2–89 行逐字相同（`diff` 只报第 1 行的查询名）；`list_issues.sql` 与它们在目录 CTE、`filtered` 的 30 行筛选、`numeric_keys`、游标谓词、最终投影上相同。`clones.txt:9-11`、`:22-26` 是同一件事。
  - **已经漂移**：T12b 的性能修正（“默认完整回表从优化前 102000 次降为 51 次”，`M4-issue-core/specs/P5-issue-list.md:142`；M4 设计 `M4-design.md:642` 同）只落在不分组的一条上：`list_issues.sql:19-20` 让 `filtered` 带出排序要的列，`source_keys` 直接 `FROM counted f`（`:70`）；另两条仍是 `FROM counted f JOIN issues i ON i.id=f.id`（`list_issue_groups.sql:69`），`expanded` 再连一次 `issues` 与 `states`（`:92`），最终投影第三次。
  - Go 一侧：`listParameters` 只产出 `gen.FlatIssuesParams`，`groupParameters`、`subgroupParameters` 把约 50 个字段逐个抄进另两个 sqlc 生成的类型。漏抄一个标量（如 `Archived`、`LabelsNone`）得到零值；漏抄一个数组得到 `nil`，而 SQL 里的 `coalesce(cardinality(x),0)=0` 正好把 `NULL` 当成“不筛选”（`list_subgroup_arrays_test.go` 证明 `NULL` 与空数组结果相同）。两种情况都不报错。
  - 守卫只有一半：分组的测试用反射查“数组字段不为 nil”（`list_parameters_test.go:69-74`），标量不查；泳道的测试是手写的字段名单（`:101-108`），新加的数组字段不在名单里就没有人查。行的形状有编译期守卫（`gen.FlatIssuesRow(r)` 的类型转换，`list_issue_groups.go:25`），这一点是好的。
- **代价**：
  - 下一次给列表加一个筛选（或改一条筛选的写法）时，要改三条 SQL 各 1–3 行、`listParameters`、两份逐字段的映射，共 6 处；映射漏一处时，看板或泳道上这个筛选静默不生效、列表视图却是对的。
  - M8 交接登记的性能项里，B5 明写“`list_issue_subgroups.sql:30-51` 与另两条列表 SQL 的同一段”，B4（`label_name` 的相关子查询）涉及的段落三条里各有一份，B1（第二次连 `states`）在分组与泳道两条里各有一份（`M7-closeout.md:201` 起）：每一项要改两到三遍、测两到三遍。
  - 适配器测试因此也是三份（`list_issues_test.go`、`list_group_arrays_test.go`、`list_subgroup_arrays_test.go`，`TestIssueListNumericExpressions` 逐个文件读同一个 `CASE`）。
- **建议**：不是合成一条查询。泳道那条在 `group_by`、`sub_group_by` 都为空时确实退化成不分组（`CASE` 落空、`unnest(NULL)` 无行、`LEFT JOIN` 补出 `none`），但 100k 上实测默认页 105 ms、泳道 622 ms（`M4-design.md:641`），合并会让默认页多付三个窗口的代价。可行的两步：
  1. 小：加两个守卫。一个测试从三份 `.sql` 里切出 `filtered` 的 `WHERE`、`numeric_keys` 的 `CASE`、游标谓词，断言逐字相同（`list_precision_test.go:177-192` 已有切 SQL 的写法）；一个测试用反射把一份填满的 `FlatIssuesParams` 与另两份映射的结果按字段名逐个比，标量也比。
  2. 中：三份 `.sql` 由一份片段在 `make gen-go` 里生成（公共的 CTE 一份，三个尾部各一份），`make gen-check` 已经会在生成物与源不一致时报红；两份映射改成按字段名的一次拷贝。
- **裁定核对**：P5 spec §2.6（`P5-issue-list.md:117`）与 M4 设计 3.16“SQL 的写法”定了“静态的 sqlc 查询……三条查询”，并写着“`ORDER BY` 与游标谓词每条 SQL 各一份”，所以三条查询本身是裁定，不当缺陷报；没有找到关于“三份文本如何保持一致”的裁定或守卫。全量排序、相关子查询等性能代价已登记在 M7-M8-10（`M8-open-release/handoffs/M7-closeout.md:201` 起），本条不重复报性能，只报维护的结构。

### S07-03 列表的词表与 `ListQuery`、`ListCursor` 的不变式散在四层，各自重复校验

- **位置**：`server/internal/modules/issue/domain/list_query.go:89`、`:128-145`；`domain/listvocab.go:31-90`、`:147`；`domain/list_cursor_key.go:20`、`:27-69`；`server/internal/modules/issue/app/listing.go:68-77`、`:79`、`:93-100`、`:130`；`app/listing_subgroups.go:71-80`；`server/internal/modules/issue/adapter/postgres/list_parameters.go:15-17`、`:25-31`；`list_issue_groups.go:34`；`list_issue_subgroups.go:34-37`；`list_cursor.go:32-40`、`:46-84`、`:91-129`、`:135-140`；`server/internal/modules/issue/adapter/http/list_issues.go:18-19`、`list_member_issues.go:14`。
- **现状与证据**：`ListQuery`、`ListCursor` 是字段全部公开的结构，不经 `ParseListQuery` 也能构造（测试就这样做），所以每一层都不信上一层：
  - “子分组要有分组、组键要有分组、游标要有组键、`limit` 在 1–100、`relation` 与目标成员成对”这组不变式写了三遍：domain（`list_query.go:128-145`）、app（`listing.go:68-77`）、adapter（`list_parameters.go:25-31` 与两个 `*Parameters` 的开头）。adapter 里的上限是字面量 `100`（`list_parameters.go:29`），app 里是 `shared.MaxPageSize`。
  - 游标在 adapter 里再编码、再解码一遍来“复用 domain 的校验”（`list_cursor.go:32-40`）；每一行返回的位置也各编码、解码一遍（`:135-140`），而每页每组只有一行的位置用得上。
  - “这次回答是不分组还是分组的形状”算了三处：domain 的校验、`listing.go:79` 与 `:130`、HTTP 层从绑定后的参数再推一遍（`list_issues.go:18-19`）。
  - 词表是并行的 `switch` 与字面量：排序码在 `ListOrderAllowed`、`canonicalListKey`（可空名单加类型分支）、`cursorParameters`、`listPosition`、三条 SQL 的两个 `CASE`，要目录的还有 `listing.go:93-100`；`relation` 的三个词以字面量出现在 `list_query.go:89`、`listing.go:68`、`list_parameters.go:25` 与三条 SQL；优先级的等级在三条 SQL、`list_cursor.go:113-124`、分组次序的 `CASE`、`listing_subgroups.go:74` 各有一份；`list_issue_groups.go:34` 把“分组码合法”写死成“项目列表或个人列表允许”。
- **代价**：下一次加一个排序码要改服务端约 8 处（M6/P3b 加 `cycle_name`、`module_name` 时就是这样做的）；加一个 `relation` 词或一个能分组的新范围要改 6 处。漏改 domain 以外的重复校验时不是编译错，而是这个排序或范围的每个请求都答 500（“invalid cursor”“list relation and target member do not match”“invalid grouped list query”）。失败是响的，不是静默的，所以定“一般”。
- **建议**：
  1. `ListQuery`、`ListCursor` 只能由 domain 构造（字段不公开，或给一个 `Validate()`，app 与 adapter 只调它），删掉 `listing.go:68-77`、`list_parameters.go:25-31`、`list_cursor.go:32-40` 与 `:135-140` 的重复；游标只在要发出的那一行上编码。
  2. 排序码收成 domain 里一张表（码、键的种类：数值、时间、日期、名字；可否为空；要哪份目录），`ListOrderAllowed`、`canonicalListKey`、`cursorParameters`、`listing.go` 的目录选择都从它推；`relation` 用具名常量。
  3. `IssueListPage` 带一个形状的判别值，HTTP 层读它，不再从请求参数推。
  工作量：中。
- **裁定核对**：M4 设计 3.16 定了词表的内容与“校验在 domain、不看 HTTP 绑定”；没有找到要求各层重复校验的裁定。P5 spec §2.5 要求“游标的规范拼写”由 domain 把关，这与只在 domain 校验一次不冲突。

### S07-04 `domain.Issue` 一个结构兼作详情、列表行、搜索行与父项探查

- **位置**：`server/internal/modules/issue/domain/issue.go:60-106`、`:113-115`；`server/internal/modules/issue/adapter/postgres/queries/search_issues.sql:51`、`search_issues.go:40-46`；`server/internal/modules/issue/app/seen.go:76`；`app/list_relations.go:49`；`app/navigation_issues.go:103`；`app/webhook_render.go:160`；`app/issue_refs.go:30`；`server/internal/modules/issue/module_notification_issues.go:48`。
- **现状与证据**：
  - `Issue` 的若干字段只在某些读路径上有意义，约定写在注释里：`Intake` “只有 GetIssue、GetIssues、SubIssues 的行带它……列表与搜索的行一律为 nil，**不得对它们问 InTriage**”（`issue.go:99-105`）；`Subscribed` 只有详情读；`SubIssuesCount` 列表由 SQL 填、其余由 `Locks.seen` 填；`DescriptionHTML` 列表行为空。
  - 规则挂在这个大结构上，而它们各只用一个字段，手里只有窄行的调用方就造一个残缺的 `Issue` 来调：`domain.Issue{CreatedByID: creator}.HiddenFrom(...)`（`issue_refs.go:30`、`webhook_render.go:160`、`module_notification_issues.go:48`），`domain.Issue{Intake: row.Intake}.InTriage()`（`navigation_issues.go:103`）。
  - 因为只有一种“整行”的读法，只要一两个字段的路径也读全部：搜索的 SQL 为每一行取 `description_html`、`description_stripped`（`search_issues.sql:51`），而搜索的回答是 `gen.Issue`，没有描述（`adapter/http/issues.go:104-112`）；`hideParents` 为了看父项的 `created_by_id` 调 `GetIssues`（`seen.go:76`），连描述、四个数组子查询、链接计数一起读；关联列表同样（`list_relations.go:49`）。
- **代价**：
  - 性能：搜索每次请求从库里取回至多 `limit`（默认 50、至多 100）行的描述全文再丢掉，描述常见几 KB、上限 500,000 个字符；`OwnOnly` 的访客每读一页列表就按父项数再读一批整行。
  - 易错：下一次在列表行或搜索行上复用需要 `InTriage()` 的规则（比如 `inReach`，`app/parents.go:24-26`）时，它对这些行恒为 `false`，分诊的守卫静默放行，编译与现有测试都不会提醒。
- **建议**：
  1. 小：搜索的 SQL 去掉两个描述列；`hideParents` 改用已有的窄读法（`IssueRefRows`，`queries/notification_issues.sql:36-45`，正好有 `id`、`project_id`、`created_by_id`）。
  2. 中：把读模型分开：列表、搜索、关联用一个没有描述与收集箱的行类型，详情用全量的；`HiddenFrom` 改成对“创建者”的函数或小值的方法，`InTriage` 挂到 `IntakeFacts` 上，四处“造一个残缺的 Issue”随之消失。
- **裁定核对**：`issue.go:99-105` 的注释引 M7/P2a spec 2.3 说明列表与搜索的行“没有它也安全”，所以现状不是缺陷，是有意的取舍；没有找到关于搜索读描述或 `hideParents` 读整行的裁定。搜索的 100k 性能证据（M4/P8）量的是这条 SQL 的现状，没有单独评估这两列。

### S07-05 可见性规则没有单一出处

- **位置**：访客规则：`server/internal/modules/issue/domain/issue.go:130-132`（`HiddenFrom`）；SQL 里的同一条谓词在 `adapter/postgres/queries/` 的 `list_issues.sql:24`、`:60`、`:121`，`list_issue_groups.sql:23`、`:59`、`:134`，`list_issue_subgroups.sql` 的对应三处，`search_issues.sql:27`，`planning_stats.sql:19`、`:33`、`:45`、`:57`、`:70`，`activities.sql:9`、`:14`，以及本片之外的 `intake_list.sql`（2 处）、`intake_counts.sql`（1 处）、`sub_issues.sql`（1 处）。分诊的排除：列表靠状态目录不含分诊状态的内连接（`list_issues.sql:21`，说明在 `adapter/postgres/list_issues.go:33-36`），搜索靠收集箱行（`search_issues.sql:26`），导航与父项靠 `InTriage()`。
- **现状与证据**：M4 设计 3.4 写的是“一条访客规则，用在每个地方”。落到代码是 1 个 Go 方法（非测试代码约 20 处调用）加 9 个 SQL 文件里的 21 处 `(NOT own_only OR created_by_id = 调用者)`，写法有三种变体（`own_only` 列、`viewer IS NULL OR`、两个项目数组）。`planning_stats.sql:7-8` 的注释自己写着“list_issues.sql 的谓词，domain.HiddenFrom”。“这个工作项在不在分诊里”有两种等价的表达，`search_issues.sql:4-6` 说收集箱行才是权威标记，列表用的是由它推出的“状态是分诊状态”。
- **代价**：下一次访客规则加一个条件（例如“被指派给他的也可见”）时，要改 1 个 Go 方法和 21 处 SQL；漏一处，那一条读路径对访客多显或少显，只有那条路径自己的权限测试能发现。分诊的两种写法今天等价（提交进收集箱即进分诊状态，接受时两者同一事务里一起变，状态在用时删不掉），但没有测试把“有未接受的收集箱行”与“在分诊状态”这条等价本身钉住。
- **建议**：先做便宜的：一个守卫测试扫 `queries/*.sql`，凡读 `issues` 且带调用者参数的语句必须含访客谓词的三种规范写法之一，并把这 21 处登记成清单；再加一个库上的不变式测试（各种分诊转移之后，两种表达选出的集合相同）。要真正收成一处，可以用一个可内联的 SQL 函数，但仓库里至今没有自己的 SQL 函数，是新做法，要负责人点头。工作量：小（守卫）；中（收成一处）。
- **裁定核对**：M4 设计 3.3、3.16 定了“`issue` 的查询不读别的模块的表”“分诊状态不在目录里，连接时自然排除”，M7/P2a spec 2.3、2.6 定了搜索按收集箱行排除，所以两种写法各有出处，不是缺陷；没有找到关于访客谓词如何避免逐处抄写的裁定。

### S07-06 列表的原始查询经 context 旁路传给用例，按 operationID 的字符串表登记

- **位置**：`server/internal/modules/issue/adapter/http/list_query.go:17-41`、`:43-80`、`:82-95`、`:103-106`；使用处 `list_issues.go:14`、`list_member_issues.go:10`、`list_workspace_issues.go:12`、`search_issues.go:11`、`intake_list.go:16`、`drafts.go:30`；测试 `list_query_test.go:24`、`:44-79`。
- **现状与证据**：生成的严格处理器丢掉了参数的重复与未声明的键，所以 `withListQuery` 中间件把 `url.ParseQuery` 的结果塞进 context，六个处理器用 `rawListQuery(ctx)` 取出交给用例。中间件按一张 operationID 的字符串表决定给谁塞（`list_query.go:83`）；`rawListQuery` 取不到时返回 `nil`（`:103-106`），而 `domain.ParseListQuery(nil, ...)` 是合法的“全部默认”（`domain/list_query_test.go` 的 `defaults`）。另外，“哪些参数只许出现一次”的词表在这里又有一份（`intakeListQuery`、`workspaceListQuery` 与 `listSingleQuery` 的 `switch`），路由以字面量字符串比较（`:46`、`:53`、`:66-67`）；测试用的是同样的手写字符串与名单，不从路由或契约推。
- **代价**：下一次加第七个用原始查询的列表端点，漏在 `:83` 的表里登记时，处理器拿到 `nil`，用例按默认查询执行：调用方写的每一个筛选都被静默忽略，返回更宽的结果。这正是中间件的注释说它要防的事（“a list must never lose a filter or cursor and execute the remaining, broader query instead”）。给已有列表加一个筛选时，漏改 `listSingleQuery` 的后果小一些：这个参数重复出现时答 400 而不是 422。
- **建议**：`rawListQuery` 返回 `(map, ok)`，处理器在 `!ok` 时答内部错误，让漏登记在第一次请求就响；`listSingleQuery` 的名单由 `domain.ListFilterAllowed` 加控制参数推出，不再手抄。工作量：小。
- **裁定核对**：M4 设计 3.16“筛选参数”一节定了“绑定成功后的 strict 列表边界显式 ParseQuery……不丢字段后继续查询”，旁路本身是裁定；没有找到关于登记表与漏登记时行为的裁定。

### S07-07 `app` 的测试普遍断言完整的端口调用序列与次数

- **位置**：`server/internal/modules/issue/app/listing_test.go:113`、`:215`、`:223`；`listing_groups_test.go:55`；`search_issues_test.go:27-28`、`:44`、`:62-71`、`:89`；`list_workspace_issues_test.go:55`、`:75`、`:101-105`、`:116`、`:121`；`list_member_issues_test.go:47`、`:70-77`、`:93`、`:105`；`list_issues_test.go:47`、`:68-72`、`:80`、`:85`；`list_relations_test.go` 的 `listed`；`activities_test.go:55`、`:74`、`:112-115`。
- **现状与证据**：本片 `app` 的 21 个测试文件里有 17 个断言记录下来的调用日志（`grep` 数的是对 `calls` 的相等、长度与计数断言；`navigation_issues_test.go`、`list_settings_test.go`、`list_intake_answer_test.go`、`list_attachment_counts_test.go` 没有）。写法有三种：整段序列相等（`slices.Equal(f.calls, []string{"states", "labels", "assignees", "profiles", "flat", "parents"})`）；失败用例按“出错之前调了几次端口”定位（`calls: 7`、`len(w.log.calls) != 5`）；按内部步骤名注入失败。列表引擎的内部步骤名单 `{"states","labels","assignees","profiles","flat","parents","total"}` 在四个文件里各有一份（引擎自己的 `listing_test.go:223`，加上三个只是把引擎包一层的用例的测试：`list_issues_test.go:85`、`list_member_issues_test.go:105`、`list_workspace_issues_test.go:121`）；引擎的调用序列另在 `listing_groups_test.go:55`、`listing_subgroups_test.go:64`、`list_planning_names_test.go:55` 各钉一次。每个文件各有一个手写的记录式替身（`listingPorts`、`world`、`renderWorld`、`membershipRemovalRows`、`relationProjects`……），`listingPorts` 的方法分散在三个测试文件里；`activityReadFailureTx` 名字是动态的，被另外五个用例的测试借用。
- **代价**：这些测试里有一部分顺序确实是行为（“先判定再读数据”“所有读都在同一个快照里”），值得保留；但整段序列与次数把实现的步骤也钉住了。下一次做 S07-08 的改动（标签、负责人目录按需读），对外行为不变，却要改 `listing_test.go`、`listing_groups_test.go`、`listing_subgroups_test.go`、`list_planning_names_test.go`、`list_issues_test.go`、`list_member_issues_test.go`、`list_workspace_issues_test.go` 七个文件里的序列与失败名单；把两次读合成一次、调换两次目录读的先后，同样会红一片。测试 12,908 行对源码 7,870 行，替身与序列占了相当一部分。
- **建议**：把“顺序”的断言收成具名的性质（例如“`Authorize` 先于第一次数据读”“每次调用都在事务的 ctx 里”），其余只断言回答与传给端口的输入；引擎的失败矩阵只在 `listing_test.go` 里跑，三个包装用例各留一条“引擎的错误原样传出”。不必一次改完，下一次动到哪个文件改哪个。工作量：中。
- **裁定核对**：没有找到要求断言完整调用序列的约定；M4/P5 的计划里有“`TestP5ReadBoundary` 证实读无 FOR 锁、同一个 ctx”这类对边界的要求，用性质断言同样满足。

### S07-08 标签、负责人、显示名三份目录每个列表请求都读

- **位置**：`server/internal/modules/issue/app/listing.go:88`、`:227-258`；`server/internal/modules/issue/adapter/postgres/queries/list_directories.sql:1-6`；用处 `list_issues.sql:65-66`（另两条 SQL 的同一处）。
- **现状与证据**：`Listing.Read` 每次都读状态、标签、负责人三份目录，再按负责人的 id 读显示名（四次往返）；迭代名、模块名、附件数则只在按它们排序时才读（`listing.go:92-100`，注释也这样说）。三条 SQL 里 `labels`、`assignees` 两个 CTE 只在 `label_name`、`assignee_name` 两个排序的子查询里用到；只有状态目录每次都要（内连接排除分诊、`state_group` 的筛选与分组）。负责人目录是 `SELECT DISTINCT assignee_id FROM issue_assignees WHERE project_id = ANY(...)`，扫范围内全部负责人行。
- **触发条件与后果**：每个列表请求（默认按 `-created_at`）多三次往返，其中一次与范围内的负责人行数成正比。M4/P5 在 100k 工作项、0–2 个负责人的种子上测得默认页“模块时间”117.02 ms 对列表 SQL 105.53 ms，所以这三次读加上映射合计不到 12 ms；工作区列表跨很多项目、负责人行多时会更高。不影响正确性。
- **建议**：照 `listing.go:92-100` 的写法，标签目录只在 `label_name`、负责人与显示名只在 `assignee_name` 时读。受 S07-07 影响，要同时改七个测试文件里的调用序列。工作量：小。
- **裁定核对**：M4 设计 3.16“目录作为参数”定了目录由用例经端口读出、与列表同一个快照，没有说每次都读全部；M6/P3b spec R2 定了迭代、模块名只为排序读。没有相关的遗留登记。

### S07-09 一组清理项

- **位置与现状**（同类合并，逐条都小）：
  - 游标有三种约定：列表与收集箱用固定六位小数的 UTC 并拒绝亚微秒（`domain/list_cursor_key.go:13`、`:76-97`）；评论、动态、描述版本、草稿用 `time.RFC3339Nano`、不查精度（`domain/collaboration_cursor.go:72-99`）；附件不用 `shared.EncodeCursor` 的封套，自带一个 `{v,kind,id,after}`（`domain/attachment_cursor.go:11-45`）。
  - `CommentCursor`、`ActivityCursor`、`DescriptionVersionCursor`、`DraftCursor` 四个类型的编解码逐字相同（`collaboration_cursor.go:10-68`、`draft_cursor.go:10-28`），线上的载荷也同形，类型不同并不能挡住互相冒用。
  - 字面量：时间格式 `"2006-01-02T15:04:05.000000Z"` 在 `adapter/postgres/list_cursor.go:95`、`:97` 又写了两遍（domain 里有常量）；`list_parameters.go:29` 的 `100`；`domain/comment.go:38`、`:43` 的 `100`、`500000`；`domain/description.go:30` 的报错文字里手写 `500000`（旁边就有 `maxDescription`）；`listvocab.go:147` 三个状态组是字面量、两个是常量。
  - `domain` 的测试按交付阶段分文件：`patch.go` 的规则分在 `patch_test.go`、`cycle_membership_test.go`、`module_membership_test.go`、`sort_order_test.go`、`description_test.go` 五处，`TestChangesNone` 的表里没有后来加的 `Cycle`、`Modules`、`SortOrder`（它们在各自的文件里测了，没有漏，只是不好找）。
  - `adapter/postgres` 的三个 `search_performance_*_test.go` 共 662 行，是 M4/P8 的一次性取证（`NERVE_SEARCH_PERF=1` 才跑，CI 不跑）：会 `git rev-parse`、给自己的源文件算 SHA-256。它在文档里有出处，但放在日常的测试包里，只被编译、不被执行。
  - 适配器测试里有几处难读：`TestFlatIssueList`、`TestFlatIssueListOrders`、`TestIssueListPlanningGroups` 的认知复杂度 79、106、105（`findings.tsv:1697`、`:1701`、`:1705`），单字母的夹具名（`a`、`b`、`l`、`m`、`p`、`w`），`"NULL/empty rows %d/%d want11"` 这样的报错。
- **代价**：各自很小；合起来是新来的人读这一片时要多记的约定。
- **建议**：顺手收：四个游标类型并成一个；字面量换成已有常量；附件游标并进共享封套时要兼顾已发出的游标，放到动附件时再做；取证的测试加构建标签或移到单独的目录。工作量：小。
- **裁定核对**：收集箱游标“自成一类”有裁定（`intake_cursor.go:15-16` 引 DP-13），不在此列；`NERVE_SEARCH_PERF` 的做法在 `M4-issue-core/plans/P8-drafts-search.md:221` 有出处。其余没有找到裁定。

## 4. 架构与 SOLID

**职责与边界。** 分层是清楚的：`domain` 只依赖 `shared` 与标准库；`app` 经端口读别的模块（状态、标签、显示名、迭代与模块名、附件数），`issue` 的 SQL 不读别的模块的表，目录以并列数组传进查询；适配器不含业务判断。读用例的形状一致：先解析（422 先于任何读），再在一个只读快照里判定、取范围、读行、按调用者投影。这套骨架可以继续用。

**领域对象有没有自己的不变式。** `domain` 是“值加纯函数”的写法（包注释自己这样说），不是带不变式的聚合：`Issue` 没有构造函数，任何代码都能造出起止日期倒置或“已完成却没有 `CompletedAt`”的值；这些不变式由用例的步骤次序和数据库的约束守着。规则本身大多在 domain 里（`CheckNewIssue`、`ChangesOf`、`DatesOutOfOrder`、`Archivable`、`IntakeFacts.Transition`、`Loops`），没有散进适配器，所以说不上“贫血”；按这个项目“锁、读、判定、写”的事务脚本风格，再造一层聚合是过度设计，不建议。真正有代价的是三处：

- `ListQuery`、`ListCursor` 这两个值的不变式没有被类型守住，于是三层各验一遍（S07-03）。
- `Issue` 被当成四种读模型用，规则方法挂在大结构上（S07-04）。
- 同一条可见性规则在 Go 与 SQL 两边各有出处（S07-05）。

**开闭。** 列表引擎是这一片扩展最频繁的地方（M4 定 19 个排序码，M5、M6 各加了一批，M7 加了工作区范围），而它的扩展点是并行的 `switch`、字面量与三份 SQL（S07-02、S07-03）。有两处守卫值得肯定：三条查询的行类型靠 `gen.FlatIssuesRow(r)` 的转换在编译期对齐；排序的期望次序放在 `api/testdata/issue-order.json`，Go 与前端的测试读同一份。

**接口隔离与依赖倒置。** 端口都窄（`ListRows` 三个方法，目录端口各一个方法），`ListingDeps` 九项依赖偏多，但每项都是一种目录，拆开没有收益。`domain.ParseListQuery`、`ParseSearchQuery`、`ParseIntakeQuery` 吃的是 `map[string][]string`、认的是线上的参数名、答的是 400 与 422 的错误，严格说是协议解析放在了 domain；这是 M4 设计 3.16 的裁定（校验不看 HTTP 绑定、视图的已存筛选复用同一份词表，`app/list_settings.go` 确实在复用），我认为可以接受，只记一句：三个解析器对同一类错误的约定不一样（列表遇到第一个错就返回、重复参数是 `not_allowed`；搜索把全部错误汇总、重复参数是 `invalid_format`、日期错带下标），各有规格，不是缺陷，但对照着接口写客户端的人会碰到。

**值得保留的做法。** 游标只有一种规范拼写、解码后必须逐字节编码回原文；数值键全程不经 `float64`；数组参数从不为 `nil`、SQL 再防一层；空页时同条件去掉游标再取总数；搜索在缩小到可见范围之后才匹配项目标识；SQL 文件里每条语句都写明它依赖哪个索引、在什么锁之下。

## 5. 测试

- **有价值的**：`domain` 的解析与游标测试是按行为写的，子测试名读得懂，边界齐（时区、亚微秒、`-0`、`1e0`、2^53、U+FF5E 与 U+1F600 的次序、土耳其语的 I）。`adapter/postgres` 的测试跑在真实的 PostgreSQL 上，筛选经 `ParseListQuery` 进入，搜索的转义（`100%`、`under_`、`a\b`）、同分时的次序、“范围与访客规则先于 LIMIT”都有固定的期望；`planning_stats_test.go` 的夹具注释把每一行为什么存在写清楚了。`adapter/http` 的测试经真实的路由，验证了重复参数、未知参数、损坏的转义各自的状态码。
- **脆的**：`app` 的测试钉死调用序列与次数（S07-07），是这一片测试里最需要改的。
- **重复的**：三条 SQL 各有一套同样的测试（S07-02）；列表引擎的失败矩阵在四个文件里（S07-07）。
- **看不懂的**：几个适配器测试一个函数里装了整张矩阵，夹具用原始 SQL 就地搭（适配器测试绕不开这一点，但可以抽成具名的小函数），报错信息过短（S07-09）。
- **关键路径上缺的**：
  - 动态列表没有“访客读到描述动态的什么”的测试；现有测试反而断言了返回全文（S07-01）。
  - 分组与泳道两份参数映射没有“每个字段都从不分组的那份带过来”的测试（S07-02）。
  - “有未接受的收集箱行”与“在分诊状态”等价这条不变式没有测试（S07-05）。
  - 没有测试把“用原始查询的处理器”与中间件的登记表对上（S07-06）。
- **没有读到的**：`app` 的 `parents_test.go`、`list_intake_test.go`、`count_intake_test.go`、`get_issue_by_identifier_test.go`，`domain` 的收集箱、关联、标识符各测试，`adapter/postgres` 的 `list_planning_*`、`list_link_count_test.go`、`navigation_*`、`notification_issues_test.go`、`membership_*`、`webhook_render_test.go` 等只看了名字；它们的质量本记录没有结论。

## 6. 核过、没有问题的

1. **游标谓词与全序**（`list_issues.sql:91-108`，另两条相同）：按“行与游标各自是否为空值 × 升降序”逐格推过。空值两个方向都在最后；同键时按 `id`、方向与键相同；`row_number` 在游标过滤之后算；`id` 唯一所以次序确定。没有漏行或重行。按名字、计数排序时两页之间键变了行会移动，是 M4 设计 3.16 写明的已知代价。
2. **游标的规范拼写**（`domain/list_cursor.go`、`list_cursor_key.go`、`shared/cursor.go:41-63`）：`-0`、`1.0`、`1e0`、带时区的时间、亚微秒、大写的名字、非法代理对都会因“再编码不等于原文”被拒；排序码与请求不符被拒；不可空的键给 `null` 被拒。
3. **数值键的一致**：`sort_order` 的“符号加 63 位量值”在 SQL（`numeric_keys`）与 Go（`sortOrderNumericKey`，`list_cursor.go:16-26`）是同一个映射，正负零都是 0；时间用微秒整数、日期用天数（1970 年之前也整除）、计数用 `int64`，全程不经 `float64`。
4. **各级总数**：总数在 `filtered`（每个工作项一行）上、先于游标；组总数在展开之后按组键分区；泳道里组与子组的总数只数另一方向上的第一行；多值分组不重复计数；带游标的空页去掉游标、`limit 1` 再取总数，组与格的续页取的是组与格的总数（`listing.go:149-157`）。
5. **可见性**：已删除、已归档（`archived` 参数取反）、项目范围（工作区与个人列表只含有效成员的未归档项目）、访客规则（行、子项计数、父项的隐藏三处都有）在三条 SQL 里一致。分诊的工作项靠状态目录的内连接排除，而在用的状态删不掉（项目模块有 `state_in_use` 的守卫），所以不会有工作项因状态被删而从列表里消失。草稿在另一张表里，进不了列表。搜索另按收集箱行排除、排除已归档。
6. **`archived=true` 的列表要 `issue.archive`**（`app/list_issues.go:32-35`）：访客因此读不到归档列表。是 M4 设计 3.16“接口”一节的裁定。
7. **关联列表不显示已归档的对方**（`app/list_relations.go:67`）：M4 设计 3.10（`M4-design.md:455`）的裁定，恢复后重新出现。
8. **动态里引用了看不到的工作项的行按历史成员关系过滤、不看 `deleted_at`**（`activities.sql:5-16`）：M4 设计 3.13 的裁定。
9. **搜索的转义与索引**：`%`、`_`、`\` 都转义，`ESCAPE E'\\'` 是一个反斜杠；`q` 至多 100 个字符、拒绝 NUL 与非法 UTF-8；`issues_name_trgm_idx`（迁移 00029）支持 `ILIKE`；选择器的三种排除（后代、祖先、已有关联）都在 `LIMIT` 之前。
10. **`cycle_name` 的标量子查询与最终投影里对 `cycle_issues` 的左连接**不会因多行出错或把行翻倍：部分唯一键 `cycle_issues_issue_id_key` 保证一个工作项至多一条未删除的行。
11. **`nil` 数组**：适配器把每个数组规整成非 `nil`，SQL 再用 `coalesce(cardinality(...),0)=0` 防一层，两样都有测试。（这层防御正是 S07-02 里“漏抄数组不报错”的原因，防御本身没有错。）
12. **列表的性能代价**（每个请求对全部匹配行排序、`label_name` 的相关子查询、多项目的连接、附件目录的数组、100k 空页写临时文件）：都已登记在 M7-M8-10 的 B1–B5，有实测与验收条件，本记录不重复报。
13. **`MatchIdentifier` 与 `foldIdentifier`**：`i`、`ı`、`I`、`İ` 折成一个字母，有两个候选时只认逐字大写相等的那个；搜索先把目录缩到可见范围再匹配，看不到的项目影响不了结果。
14. **`ParseListQuery(nil)` 得到默认查询**是有意的行为（没有参数的请求）；它成为风险只在 S07-06 的旁路漏登记时。
15. **`membership_events.go` 里对 `*e.ActorID` 的解引用**：前面的 `deletedTarget` 已经拒绝了 `ActorID == nil` 的事件。

## 7. 复核

复核者没有看审查过程，只看了第 3 节各条的位置，从代码重新推了一遍，再对照审查者的说法。“重要”两条逐条核，“一般”五条都核了，“轻微”两条（S07-08、S07-09）没有核。要 Docker 的测试（`adapter/postgres` 的库测试、`bootstrap`）按准则没有跑；跑过的都是不要库的单测，临时文件在 `.superpowers/sdd/final-reviews-1224/tmp/S07/`，经 `go test -overlay` 进包，没有落进源码树。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S07-01 | 成立 | 重要 | 跑 | 见下面“S07-01” |
| S07-02 | 成立 | 重要 | 跑 | 见下面“S07-02” |
| S07-03 | 成立 | 一般 | 读 | 同一组不变式确在三层各写一遍：`domain/list_query.go:128-145`、`app/listing.go:68-77`、`adapter/postgres/list_parameters.go:25-31`（`:29` 是字面量 `100`，`listing.go:72` 是 `shared.MaxPageSize`）。代价数过：M6/P3b 加 `cycle_name`、`module_name` 的提交 `e1ce8ea24` 在服务端动了 11 个非测试文件（三条 SQL、三份映射、`list_cursor.go`、`list_cursor_key.go`、`listvocab.go`、`listing.go`、`list_ports.go`），“约 8 处”没有说多。漏改时是 `fmt.Errorf` 走到 500，是响的，定“一般”合适 |
| S07-04 | 成立 | 一般 | 读 | `queries/search_issues.sql:51` 取 `description_html`、`description_stripped`，`app/search_issues.go` 全文不读 `Description*`，回答经 `issueCollection` → `issueRow`（`adapter/http/sub_issues.go:31`、`issues.go:104`）没有描述。“造一个残缺的 `Issue`”用 `grep` 找到的正好是它列的四处。`domain/issue.go:99-105` 的注释与它引的一致；不是缺陷，它也没有当缺陷报 |
| S07-05 | 成立 | 一般 | 跑（`grep` 计数） | 在 `adapter/postgres/queries/` 里数访客谓词：`activities.sql` 2、`intake_counts.sql` 1、`intake_list.sql` 2、三条列表各 3、`planning_stats.sql` 5、`search_issues.sql` 1、`sub_issues.sql` 1，共 9 个文件 21 处，与它说的一致。写法我数到四种（`p.own_only` 列、`sqlc.arg(own_only)`、`… IS NULL OR`、两个项目数组），它写三种，不影响结论 |
| S07-06 | 成立 | 一般 | 读 | `adapter/http/list_query.go:83` 的表是六个 operationID，`rawListQuery(ctx)` 的使用处正好六个；取不到时是 `nil`（`:103-106`），`ParseListQuery(nil, …)` 是合法的默认（`domain/list_query_test.go:15-16`）。要补一句：新端点只要有一条经真实路由、带一个筛选的测试，漏登记就会红，所以走到线上的可能性低；`TestListQueryCopy`（`list_query_test.go:24`）的名单里今天就少 `ListIntakeIssues`。失败方式是放宽而不是拒绝、改法很小，维持“一般” |
| S07-07 | 成立 | 一般 | 跑（`grep` 计数） | 本片 `app` 的测试文件 21 个，断言调用日志的 17 个；它排除的四个里 `list_attachment_counts_test.go` 数的是翻页替身被调的次数，不是端口序列，排除得对。`"states","labels","assignees","profiles"` 这段序列出现在正好七个文件里（`listing_test.go`、`listing_groups_test.go`、`listing_subgroups_test.go`、`list_planning_names_test.go`、`list_issues_test.go`、`list_member_issues_test.go`、`list_workspace_issues_test.go`），做 S07-08 的改动要改这七个，与它说的一致 |
| S07-08 | 未核 | 轻微 | — | 轻微不核 |
| S07-09 | 未核 | 轻微 | — | 轻微不核 |

### S07-01

- **怎么跑的**：`tmp/S07/zz_s07_verify_probe_test.go`，放进 `issue/app` 的测试包。授权用真的规则表与真的判定（`access/domain` 的 `RuleFor` 加 `Decide`），调用者是项目访客、项目开着 `guest_view_all_features`；用例是真的 `ListIssueActivities` 与 `ListDescriptionVersions`，存储是替身。`go test -short -p 2 -overlay … -run TestS07VerifyGuestReadsDescriptionHistoryThroughActivities ./internal/modules/issue/app` 通过，输出：访客拿到描述动态，`old_value` 50,022 字节原样；同一个访客读描述版本得 `forbidden`，存储没有被读到。
- **上游有没有挡**：没有。`app/activities.go:49` 把 `see` 返回的授权丢掉了，之后没有按角色处理；SQL 是 `SELECT a.*`（`queries/activities.sql:2`），只按引用的工作项过滤五种字段；`adapter/http/activities.go:18` 原样映射两列。HTTP 这一层没有跑，是读的。`bootstrap/permission_matrix_collaboration_test.go:57`、`:63` 的权限矩阵也是这样定的：动态对访客是 200，描述版本对访客是 403；矩阵对访客只核了“一行 `created`”，没有核描述行。
- **裁定**：M4 设计 3.4 把“动态”列在 `issue.read`（含访客）之下，3.13 第 4 行定了描述动态存新旧全文，两条各自有出处，但没有哪一处把它们放在一起、裁定“访客经动态读到描述的历史”。旁证：M7 的交接写着“通知内容不得引用接收者看不到的另一端或旧描述”（`M7-collaboration/handoffs/M4-closeout.md:38`），旧描述在别处是被当成要收住的东西。
- **对审查者的一处更正**：它写“没有找到……讨论过这两列的大小”。M4 设计第 16 节的风险表登记过（`M4-design.md:2629`：“`issue_activities` 的增长（……描述的动态存完整的 HTML）……列表的动态读得慢”，应对是分页读，并写“M8 的性能测量量它的大小”）。所以载荷那一半是已登记、当时接受的风险，不算新发现；不过那一行的应对只管行数、不管一页的字节数，M8 的文档里也没有找到那次测量。权限那一半没有登记。
- **级别**：维持“重要”。没有升到“阻塞”：访客本来就读得到当前的描述，漏出去的是它的旧值，Plane 对访客两样都开放，3.4 收紧的理由写的是“页面只给管理员、成员显示”。负责人如果把 3.4 那一条当成保密要求，这就是发布前该修的越权，改法（读的一侧对没有 `issue_description_version.read` 的调用者把这两列置空）很小。

### S07-02

- **文本**：`diff` 核过，`list_issue_groups.sql` 与 `list_issue_subgroups.sql` 的第 2–89 行逐字相同，三条共 129 + 148 + 177 = 454 行。
- **只改了一条**：`list_issues.sql:19-20` 让 `filtered` 带出排序列，`:70` 是 `FROM counted f`；`list_issue_groups.sql:19` 没有这些列，`:69` 仍连 `issues`，`:92` 再连一次 `issues` 与 `states`。要补一句：P5 spec 把 T12b 写成“最终 Flat……”的修正（`P5-issue-list.md:142`），它本来就只针对不分组的一条，所以“漂移”更准确的说法是“优化只落在测过的那一条上”，不是无意的走样。作为“三份文本各走各的”的证据仍然成立。
- **映射漏字段，单测抓不抓得住（变异，跑的）**：用 overlay 换掉映射文件，只跑映射自己的四个单测（`TestListParameterMapping|TestListParameterTargetAndCursor|TestIssueGroupParameters|TestIssueSubgroupsParameters`）：
  - 泳道的映射去掉 `Archived`、`SubIssues`、`LabelsNone`、`CyclesNone`：通过。
  - 泳道的映射去掉 `CycleIds`、`CycleKeys`、`ModuleIds`、`ModuleKeys`、`AttachmentIds`、`AttachmentCounts`：通过。`list_parameters_test.go:101-108` 的手写名单里本来就没有 M5、M6 加的这六个数组，名单已经落后了。
  - 分组的映射去掉 `Archived`、`SubIssues`、`LabelsNone`：通过。
  没有验证的：这三个变异在 CI 里会不会被要库的测试抓住。读到的是有些筛选确实三种形状都测（`bootstrap/issue_list_planning_filters_test.go:64` 对迭代、模块筛选跑三种形状，`issue_link_counts_test.go:68` 对 `sub_issue` 跑三种形状），但这是各功能自己的做法，不是守卫；`archived=true` 与分组一起的请求，在 `grep` 过的范围里（`bootstrap` 与 `adapter/postgres` 的列表测试）没有找到，没有穷尽。
- **代价数过**：M6/P3b 加迭代、模块筛选的提交 `89436a29d` 在适配器里动的正好是三条 SQL（各 6 行，逐字相同）加三个映射文件，共 6 处，与它说的一致。
- **级别**：维持“重要”。三条查询本身是 P5 spec §2.6 的裁定，它报的是没有生成也没有守卫，这一点没有找到相反的裁定；它建议的第一步（两个守卫测试）是小改动。

### 补充发现

核的过程中没有撞见审查者漏掉的“重要”或“阻塞”缺陷。顺带看过、没有问题的一处：`queries/activities.sql:5` 只对 `parent` 与四种关联的行按引用过滤，其余会写动态的字段（`domain` 里另有 14 个固定的字段名：标题、描述、状态、标签、负责人、迭代、模块、链接、附件、归档、收集箱等）的 `old_identifier`、`new_identifier` 指向的都不是别的工作项；收集箱的分诊动态明确不写被重复的那一项（`domain/intake.go:198-206`）。
