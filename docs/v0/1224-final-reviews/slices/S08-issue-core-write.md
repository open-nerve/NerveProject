# S08 工作项：核心写入与装配

## 1. 范围与读法

- **源码全读**：清单里的 62 个文件、6255 行，逐个读完，没有略过的。分布：`issue/app` 29 个（`create_core`、`update_core`、`lock*` 六个、`ports`、草稿、收集箱、迭代归属与转移、关联与链接的创建、事件），`adapter/http` 9 个，`adapter/postgres` 8 个 Go 加 6 个 SQL，`adapter/river/inserter.go`，模块根的 `module*.go` 10 个。
- **为弄清数据流跟出切片读的**（不算本片的发现，问题记在各自的切片或交叉线索里）：`issue/domain` 的 `patch.go`、`description.go`、`issue.go`、`draft.go`、`identifier.go`、`intake_update.go`、`actions.go`、`activity.go` 的后半；`issue/app` 的 `parents.go`、`membership.go`、`seen.go`、`rows.go`、`description.go`、`link_target.go`、`membership_events.go`、`list_intake.go` 的一段；`queries/memberships.sql`、`parents.sql`、`store.go`；project 模块的 `queries/issue_ports.sql`（锁与编号）；`bootstrap/gate.go`；迁移 00015、00028、00043、00050；`shared/authorize.go`；webhook 与 notification 的 `domain/changes.go`；`bootstrap/webhook_rules_complete_test.go`、`webhook_contract_test.go`、`apitest/issue_shapes_test.go`（看守卫有没有）。
- **测试**：清单 75 个文件、11405 行。先看了全部文件名与 `Test*` 名，读了约 3800 行（约三分之一）：`fakes_test.go`、`create_issue_test.go`、`update_issue_test.go`、`create_core_test.go`、`lock_test.go`、`lock_draft_test.go`、`publish_draft_test.go`、`cycle_transfer_test.go`（app）整份；`submit_intake_test.go`、`update_intake_test.go` 大半；`triage_intake_test.go`、`issue_events_test.go`、`draft_writes_test.go`、`module_membership_test.go` 各前四到六成；HTTP 的 `create_payload_test.go`、`update_test.go` 整份与 `handler_test.go` 的夹具；postgres 的 `issues_test.go` 大半、`update_test.go` 与 `intake_test.go` 的主体。其余 55 个文件只看了名字与 `Test*` 名，没有读。
- **跑过的**（都用 `go test -short -p 2 -overlay`，探针放在 `.superpowers/sdd/final-reviews-1224/tmp/S08/`，不进源码树；没有跑要 Docker 的测试）：
  - `ports_count_test.go`：用反射数端口的方法集——`IssueReader` 5、`IssueCreator` 15、`IssueUpdater` 26、`RelationCreator` 9、`SubIssueAdder` 8、`IssueTriager` 6、`ProjectGate` 4。
  - `module_count_test.go`：`ProjectPorts` 19 个方法、`PlanningPorts` 5、`*postgresadapter.Store` 158 个方法、`Deps` 28 个字段、`httpadapter.UseCases` 49 个字段。
  - `clean_bench_test.go`：`content.Sanitizer.Clean` 在 1 万、10 万、50 万字符上各约 0.7 ms、4.5 ms、21 ms（本机，五次平均）。
- 静态扫描里属于本片的线索逐条看过：`gosec G115` 三处（见第 6 节，不成立）、`interfacebloat` 三处（见第 4 节）、`gocognit`（`lock_draft.go:97` 的 73 最高，见 S08-06）、`exhaustive`（`triage_intake.go:146`，有意只管两种状态，不成立）。

## 2. 结论

这一片被设计与复审打磨得很细：锁的次序、闸门、锁下重判、一个请求一个时刻、写动态即发事件，逐条都有代码里的说明与对应的测试，我带着“它会怎么坏”追了创建、修改、草稿转正、分诊、跨项目关联、迭代转移六条路，**没有找到会丢数据、越权或在常见路径上出错的缺陷，没有阻塞与重要级的发现**。最要紧的是结构上的三件事：其一，加一个工作项字段在后端要手改约 49 处、29 个文件，其中几处手写的穷举（`Changes.None()`、`checkSkipActivity`、`IntakeIssueUpdate.ContentOnly()`）没有守卫，漏了是静默的（S08-01）；其二，`Locks` 既管取锁与授权、又管回答的组装，更新核心与三十多个用例握着整个 `Locks`，草稿那一半伸手进它的私有字段并另写了一份“项目锁加创建判定”（S08-02）；其三，应用层测试把整条端口调用序列当断言，加一步要动很多处（S08-03）。在这上面继续迭代是放心的，但加字段之前建议先把 S08-01 里那几处便宜的守卫补上。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S08-01 | 一般 | 架构 | 高 | 加一个工作项字段后端要手改约 49 处、29 个文件；其中几处手写的穷举没有守卫，漏了是静默的 |
| S08-02 | 一般 | SOLID | 中 | `Locks` 兼管取锁、授权与回答的组装；草稿的锁伸手进它的私有字段，并把“项目锁加创建判定”又写了一遍 |
| S08-03 | 一般 | 测试 | 中 | 应用层测试以整条端口调用序列为断言（87 处、38 个文件），预期用下标和“第几个调用”来写 |
| S08-04 | 一般 | 性能 | 低 | `InsertActivities` 一行一条语句；迭代转移与迭代、模块删除时行数没有上限，全在项目锁下 |
| S08-05 | 一般 | 架构 | 低 | 草稿存的是创建接口的线上形状、没有版本；契约做不兼容的改动时，旧草稿的列表与转正会坏 |
| S08-06 | 轻微 | 清理 | 高 | 清理项合并：跨模块的动作名字面量、事件变化的魔法下标、不可达分支、重复构造、超长行、草稿文件没有说明等 |

### S08-01 加一个工作项字段后端要手改约 49 处、29 个文件；其中几处手写的穷举没有守卫，漏了是静默的

- **位置**（以“一个创建与修改都能给、各种读都显示、写动态也发事件的标量字段”计，不含生成代码、测试、替身与前端）：
  - 契约 7 处：`api/modules/issue.yaml` 的 `Issue`（`:2779`）、`IssueDetail`（`:2250`）、`IntakeIssue`（`:2581`）、`WebhookIssue`（`:2378`）、`IssueCreate`（`:3039`）、`IssueUpdate`（`:3101`）、`IssueDraftPayload`（`:2193`），九个形状各自把工作项的字段写一遍，这里用得到的是七个。
  - 迁移 1 处。
  - SQL 10 条、8 个文件：`queries/issues.sql:14`（`InsertIssue`）、`:69`（`GetIssue`）、`:87`（`GetIssues`），`update.sql:6`，`sub_issues.sql:16`，`list_issues.sql:115`，`list_issue_groups.sql:128`，`list_issue_subgroups.sql:152`，`intake_list.sql:52`，`search_issues.sql:52`。
  - postgres 映射 6 处：`issues.go:36`、`:165`（`issueOf`），`update.go:16`，`list_issues.go:42`，`intake_list.go:47`，`search_issues.go:43`。
  - app 6 处：`rows.go:13`（`IssueRow`）、`:49`（`IssueFields`），`create_core.go:164`，`update_core.go:289` 与其后的 `if c.X != nil` 一支，`issue_events.go:24`（`createdChanges`）。
  - domain 11 处：`issue.go:60`、`:140`、`:183`，`patch.go:20`、`:50`、`:110`、`:134`、`:189`（`None`），`description.go:35`（`checkSkipActivity`），`activity.go:146`（`Update`）、`:173`（`UpdateActivity`）。
  - HTTP 映射 6 处：`create_payload.go:27`，`issues.go:51`、`:94`（`issueDetail`）、`:104`（`issueRow`），`intake_list.go:44`（`intakeIssueRow`），`webhook_render.go:62`。
  - 别的模块 2 处：`webhook/domain/changes.go:47` 的 `rules`，`notification/domain/changes.go:170` 的 `updatedFields`。
  - 字段若收集箱也能给，再加约 8 处（两个 `IntakeIssue*` 请求形状、`domain/intake.go`、`intake_update.go:15`、`:28`、`:37`，`adapter/http/intake.go:18`、`intake_edit.go:16`）。
- **现状与证据**：
  - 已有的守卫（好的）：四个读形状在契约上互相钉住（`apitest/issue_shapes_test.go:14`、`:80`，`bootstrap/webhook_contract_test.go:36`）；`GetIssue`、`GetIssues`、`SubIssues` 三条经 `gen.GetIssueRow(r)` 的类型转换在编译期同列，平铺、分组、泳道三条经 `gen.FlatIssuesRow(r)` 同理；webhook 的 `rules` 由 `bootstrap/webhook_rules_complete_test.go:37` 用反射对 `domain.Update` 的每个字段核；迭代与模块两列另有 `TestEveryReadAnswersTheMemberships`。
  - 没有守卫的手写穷举：
    1. `domain/patch.go:189-193` 的 `Changes.None()` 把十几个字段逐个 `&&` 起来。新字段进了 `Changes` 而漏在这里，只改这个字段的 PATCH 走 `update_core.go:102` 的“什么都没改”，200、什么都不写。
    2. `domain/description.go:35-41` 的 `checkSkipActivity` 逐个列出“别的字段”。`update_core.go:276-287` 在 `Description.Write && !Description.Changed` 时写完描述就返回，不看 `c` 里其余的变化——今天安全，只因为 `checkSkipActivity` 把别的字段全挡在了前面（两处相隔一个包）。新字段漏在这份清单里，`skip_activity: true` 带它一起来时，它被静默丢掉，没有动态、没有事件。现有的测试 `domain/description_test.go:36-53` 也是手列字段，迭代是另一个测试补的（`cycle_membership_test.go:82`）。
    3. `domain/intake_update.go:37-39` 的 `ContentOnly()` 列的是“不算内容的字段”，`update_intake.go:94` 靠它挡访客。这是缺省放行的写法：`IntakeIssueUpdate` 加一个字段而漏在这里，访客就能改它。
    4. 四个 HTTP 读映射里三个是各写一遍的二十几个字段（`issues.go:94-112`、`intake_list.go:44-52`；只有 `webhookIssue` 从 `issueDetail` 派生），postgres 的四个行映射、四组 SELECT 之间也不互相钉住。Go 的具名字段字面量漏一个不报错，那一条路上这个字段就是零值；HTTP 测试比对整段 JSON 能抓到一部分，前提是写测试的人记得把夹具改成非零值。
- **代价**：下一次加字段（估算、类型、自定义属性都是这一类），后端 29 个文件里约 49 处要改；第 1、2、3 处漏了不红，分别错成“改了不生效却答 200”“随迁移保存一起来的改动被丢”“访客多了一个能改的字段”。M6 加迭代与模块两列时已经走过一遍，并为此专门写了一个只管这两列的守卫。
- **建议**：先补便宜的守卫，不动结构。（a）给 `Changes`、`IssuePatch`、`IntakeIssueUpdate` 各加一个反射测试：逐个只设一个字段，断言 `None()` 为假、`checkSkipActivity` 拒绝、`ContentOnly()` 只对名字、描述、`skip_activity` 为真——照 `webhook_rules_complete_test.go` 的 `eachFieldAlone` 写；（b）`update_core.go:276` 的早退改成自己判断“除描述外没有别的变化”，不靠远处的校验；（c）`intakeIssueRow` 从 `issueRow` 派生，像 `webhookIssue` 那样；（d）给 `gen.Issue`、`gen.IssueDetail`、`gen.IntakeIssue` 的映射加一个“每个字段都被赋了非零值”的反射测试。工作量 小到中（a、b、c 各一小时内，d 半天）。把字段清单收成单一来源（代码生成）是大改动，现在不值。
- **裁定核对**：`docs/v0/M4-issue-core/M4-design.md:1218` 定了“不用 `allOf`（生成器不支持），字段写两遍，`apitest` 的一个检查核对”，所以契约一侧的重复是有意的、且有守卫，不算问题；Go 与 SQL 一侧的平行与上面三处穷举没有查到裁定。`skip_activity` 只能与描述同来是 M4 P4 的规则，本条不质疑规则，只指出写入核心对它的隐性依赖。

### S08-02 `Locks` 兼管取锁、授权与回答的组装；草稿的锁伸手进它的私有字段，并把“项目锁加创建判定”又写了一遍

- **位置**：`app/lock.go:38-54`（结构与 `NewLocks` 的 7 个参数）；`app/update_core.go:20`、`:114`、`:153`；`app/lock_draft.go:16`、`:53`、`:80`、`:110`、`:130`；`app/lock_draft_publish.go:29-45`、`:63-74`，对照 `app/lock.go:157-165`、`:180-205`；`module.go:238-318`。相关而不在本片的：`app/seen.go:24-148`（S09）、`app/list_intake.go` 里的 `u.d.Locks.issues`（S07）。
- **现状与证据**：
  - `Locks` 的 7 个字段里，`attachments` 与 `clock` 只为组装回答而在（`seen`、`seenOne`、`seenAt`、`intakeSeen`：子工作项数、隐藏父项、附件数、收集箱的生效状态、是否关注）。于是一个类型有三种改的理由：锁与闸门的次序、授权的判定、回答长什么样。
  - `module.go` 里 38 个用例拿到整个 `Locks`（36 处 `Locks: locks` 加 `NewGetIssue`、`NewListSubIssues`），其中只读的用例只用 `see*` 与 `seen*`。`IssueUpdate` 的说明写着“owns no authorization, gate or transaction boundary”（`update_core.go:30-32`），它的 `Deps` 却为了两次 `seenOne`/`seenAt` 握着能开事务、进闸门的整个 `Locks`——“不拥有”只是说明，类型上不成立。
  - `DraftLocks` 以 `base Locks` 持有它，并直接用它的私有字段与方法：`l.base.projects`、`l.base.auth`、`l.base.tx`、`l.base.gate`、`l.base.decide`，共 11 处（`lock_draft.go` 5、`lock_draft_publish.go` 6）。`publish` 因为要在项目锁前后各夹一把锁（工作区的 S、草稿的 U），没法用 `Locks.run`，于是自己写了预检（`Find` 加 `decide(ActionCreate)`）、进闸门、`projects.Lock`、手造 `held{project: p}`、再 `decide`——与 `lock.go` 里“写在项目上”的那一支是两份。
  - `write` 结构用一组可选字段表达四种形态（项目、工作项、工作项加 `reach`、工作项加 `instead`），不合法的组合写得出来：`instead` 形态下 `check` 不被调用（`lock.go:136-139`、`:184-186`；`triage_guard.go:22-24` 的说明里承认了这一点），`instead` 与 `reach` 同给时后者被忽略。
- **代价**：下一次“在项目里建工作项”的锁下判定要加一步（比如配额、冻结）时，要改 `lock.go` 与 `lock_draft_publish.go` 两处，漏了后者就是草稿转正绕过新规则；下一次给工作项的回答加一个按调用者算的量时，要改的是名叫 `Locks` 的类型，而它被 38 个用例按值持有；给 `Locks.run` 加第五种形态要同时动 `precheck`、`lockAndDecide`、`lockProjects` 三处的分支。
- **建议**：（a）把回答的组装拆成一个小类型（持 `IssueReader`、`AttachmentCounter`、`Clock`），`Locks` 不再持后两者，更新核心、提交、分诊与只读用例依赖它而不是 `Locks`；（b）在 `Locks` 上给出一个导出给同包用的“取项目锁并判定”的方法（预检一个、锁下一个），`DraftLocks.publish` 与 `lockAndDecide` 共用，草稿不再碰私有字段；（c）`write` 的四种形态各给一个构造函数，在构造时拒绝不合法的组合。工作量 中（一天内，主要是改测试的构造）。
- **裁定核对**：`M4-design.md` 3.5（决策点 1：B）与 `lock.go:12-37` 的说明定了“每个写经 `Locks` 这一条路，用例不自己持 Authorizer、闸门、事务”，本条不质疑这一条；`docs/v0/M4-issue-core/specs/P8-drafts-search.md:140`、`:170` 定了草稿转正的锁序与共用创建核心。回答的组装挂在 `Locks` 上、草稿复用 `Locks` 的方式，没有查到裁定。

### S08-03 应用层测试以整条端口调用序列为断言（87 处、38 个文件），预期用下标和“第几个调用”来写

- **位置**：`app/create_issue_test.go:80-103`（`created` 拼出整条序列）、`app/update_issue_test.go:69-72`（`lockedAs`）、`:102-108`、`:208`、`:222`、`:254-258`；`app/submit_intake_test.go:36-41`（`calls[1] = …`、`calls[4] = …`）；`app/lock_test.go:49-52`；`app/fakes_test.go:239-265`（`fakeIssues` 二十多个字段）。全包的量：`slices.Equal(…log.calls…)` 87 处、分在 38 个测试文件；用 `[:tt.calls]` 这类数字前缀写预期的有 12 个文件以上。
- **现状与证据**：替身把每次端口调用按次序记成字符串，测试断言整条序列相等。对设计 3.5 的不变式（预检在事务外、闸门在事务前、项目锁是第一把、时钟在最后一把锁之后读）这是对的、也是必要的；但同一个断言把无关紧要的次序也钉住了（`InsertAssignees` 在 `InsertLabels` 之前、`DisplayNames` 在 `InsertActivities` 之前）。拒绝类的用例用“标准前缀的前几个调用”表达停在哪一步（`calls int // of locked's`，值是 0、1、2、4、5），`submitted` 靠改 `created` 结果的第 1、第 4 个元素来换动作名。
- **代价**：下一次在预检或锁下加一次读（或调换两步无关的写），实现没有错，却要改几十处预期，且那些数字前缀要逐个重算；读测试的人要先背下 `locked(id)` 的六个元素才看得懂 `[:5]` 是“锁下重读之后”。M8 P2a 的 spec 自己记了这类连带（`docs/v0/M8-open-release/specs/P2a-events.md:119`：“断言整条调用序列的……多一行发布”）。夹具是层层叠出来的（`newTriage` → `newUpdate` → `newCreate`），底层世界动一下，上面的序列都跟着变。
- **建议**：不变式留着按序断言，但改成只断言相对次序的小帮手（例如“`Lock` 先于 `Now`，`Now` 先于第一个写”）；写了什么，改看替身里存下的行（多数测试已经同时这样做了，序列断言是重复的那一半）；拒绝停在哪一步用名字（“预检的判定之后”“锁下重读之后”）而不是数字。不必一次改完，新写的测试先照新写法，旧的在被连带改动时顺手换。工作量 中。
- **裁定核对**：`M4-design.md:1788` 要求交错与取锁形状有确定性的测试，本条不动它们；没有查到要求“断言整条调用序列”的裁定。

### S08-04 `InsertActivities` 一行一条语句；迭代转移与迭代、模块删除时行数没有上限，全在项目锁下

- **位置**：`adapter/postgres/issues.go:105-118`；调用处 `app/cycle_transfer.go:96-103`（本片）、`app/membership_events.go:54-61`（S09）。
- **现状与证据**：`InsertActivities` 对每一行发一条 `InsertActivity`。创建、修改、加子项、加关联的行数有上限（各种列表至多 100 或 20），不成问题。迭代转移对每个被移的工作项写一行，迭代或模块删除对其中每个工作项写一行，行数就是那个迭代里的工作项数，没有上限；两者都在持有项目行锁的事务里，同一项目上别的写在等（`issue.write_lock_timeout` 5 秒后 503）。同文件里别的多行插入（`InsertAssignees` 等）都是一条语句加 `unnest`。
- **触发条件与后果**：一个迭代里有上千个未完成的工作项时做转移，或删一个有上千个工作项的模块：上千次往返，本机每次零点几毫秒不显眼，数据库不在本机时可能到秒级，这期间这个项目的写排队或超时。没有对着真库量过，所以把握低。
- **建议**：`InsertActivity` 换成一条 `INSERT … SELECT unnest(…)` 的多行写（id 是应用给的，次序就是给的次序）；或只给转移与删除这两处加批量的那一条。工作量 小。
- **裁定核对**：`docs/v0/M6-cycles-modules/specs/P4-progress-transfer.md` 的 2.6 与 R8 定了转移写什么、锁序如何，没有定条数的上限或写法；`docs/v0` 里没有查到关于逐行插入动态的裁定或性能实测。

### S08-05 草稿存的是创建接口的线上形状、没有版本；契约做不兼容的改动时，旧草稿的列表与转正会坏

- **位置**：`adapter/http/create_payload.go:15-24`；`adapter/http/drafts.go:56`、`:72`、`:91-97`；`app/publish_draft.go:35-42`；`app/draft_writes.go:116-124`；`migrations/sql/00028_issue_draft_issues.sql`。
- **现状与证据**：草稿的 `payload` 是请求体里那个对象原样进 JSONB。读的时候 `draftResponse` 把它解进 `gen.IssueDraftPayload`，转正的时候 `DecodeCreatePayload` 拿当前的 `POST /projects/{id}/issues` 的 body 形状去核、再解进 `gen.IssueCreate`。库里的行没有形状的版本，也没有测试钉住 `IssueDraftPayload` 与 `IssueCreate` 的字段与类型一致（读形状之间有这种守卫，见 S08-01）。
- **触发条件与后果**：以后 `IssueCreate` 删一个字段或改名（它不许多余的键）：还带着旧键的草稿转正答 400，而用户没改过它。某个字段换类型：`draftResponse` 的 `json.Unmarshal` 失败，`GET /workspaces/{slug}/drafts` 整页 500，一条坏行挡住全部。只加字段是安全的（M6 加 `cycle_id`、`module_ids` 就是这样过来的），所以今天没有问题。
- **建议**：不加版本列也行，但把这条约束写成守卫与流程：（a）加一个契约测试，核 `IssueDraftPayload` 的每个属性都在 `IssueCreate` 里、类型相同；（b）在 `api/` 的改动须知里写一句“`IssueCreate` 的不兼容改动要带 `draft_issues.payload` 的数据迁移”；（c）`draftResponse` 遇到解不开的行时不要让整页失败（单行降级成空 payload 并记日志）。工作量 小。
- **裁定核对**：`docs/v0/M4-issue-core/specs/P8-drafts-search.md:55` 明确“不新增冗余 title、sequence 或版本列”，`:243` 的 D8 定了“adapter 解码 stored payload”，`:244` 的 D9 讲了存下来的坏 JSON 与直接 POST 同样拒绝。这些裁定管的是当时的形状；契约以后演进时旧行怎么办，裁定里没有，这是本条新的理由。

### S08-06 清理项合并

- **位置与现状**（各自都小，合成一条）：
  1. `app/lock_draft.go:80`：`shared.Action("project.read")` 是 project 模块的动作名，以字面量写在 issue 里。project 改名时，`bootstrap` 那个“动作的并集等于规则表”的测试看不到这一处（issue 的 `Actions()` 没有列它），运行时变成“没有规则的动作”的内部错误。建议由 project 的端口给出这个判定，或至少用一个具名常量并让守卫看得到。
  2. `app/issue_events.go:38`、`:41`：`changes[6]`、`changes[9]` 靠下标回填父项与完成时刻；在前面插一个字段就写错位置。建议先算出这两个值再写字面量。
  3. `app/create_core.go:254-257`：`if err != nil && len(problems) == 0` 进不去（`labelNames` 出错必然意味着上面的循环已经记了 `UnknownLabel`），读的人会以为这里有一条真的错误路径。
  4. `module.go:253`、`:255` 两次 `NewRelationDeletions`，`:100`、`:294` 两次 `NewIssueRefs`；`Provide`（`:81`）与 `New`（`:237`）各造一个 `Store`，前一个带 `protected`、后一个不带：`Purge*` 若在后一个上调用，遇到受保护的外键会当成错误而不是跳过（`platform/postgres/protected_purge.go:71`）。今天清理只用前一个，没有出错，但同一个类型两种造法、方法集相同，容易接错。
  5. 超长行：7 个文件里 16 行超过 200 列，`module.go` 最长 345 列（`:257`，一行里造两个用例）；`module_jobs.go:15`、`adapter/http/issues.go:51`、`:95`、`create_payload.go:28` 同类。
  6. 草稿这一组与包里其余文件是两种写法：`lock_draft.go`、`lock_draft_publish.go`、`draft_reads.go`、`draft_writes.go` 四个文件 35 个声明只有 7 行说明，`DraftLocks.run` 的认知复杂度 73（`lock_draft.go:97-191`，一个函数里是预检、五把锁与四次重判）；对应的测试夹具字段叫 `w.w`、`w.p`、`w.s`（`fakes_drafts_test.go:127-133`），`TestDraftCRUD` 一个函数的认知复杂度 66。
  7. 测试里常见一个 `if` 里用 `||` 连六到十个条件、失败时只打一行（`create_core_test.go:87`、`:115`，`draft_writes_test.go:22`，`lock_draft_test.go:54`）：红的时候看不出是哪一个条件。
  8. `app/triage_intake.go:92` 与 `update_core.go:187`：接受时项目的状态在同一把锁下读两次（`acceptance` 一次、更新核心的 `check` 一次），多一次往返，无害。
- **代价**：都不出错；第 1、2、4 项是“改别处时这里悄悄坏”的小坑，其余是读起来费劲。
- **建议**：顺手改；第 6 项在下次动草稿时把 `DraftLocks.run` 拆成“预检”“取锁并重判”两段并补说明。工作量 小。
- **裁定核对**：没有相关裁定。

## 4. 架构与 SOLID

**职责划分是清楚的。** 用例只做编排（`create_issue.go`、`update_issue.go`、`update_intake.go` 各五六十行），两个核心（`IssueCreation`、`IssueUpdate`）在“调用者已持锁”的前提下干活、不碰授权与事务，创建、草稿转正、收集箱提交共用一个创建核心，修改、收集箱编辑、分诊的接受共用一个更新核心——三条路各自的守卫（`refuseTriage`、`intakeEditor`、`hasIntakeRow`）留在各自的写上，不塞进核心，这一点做得对，新加一种入口不用动核心。`placement`、`moment` 这类小类型把“状态放哪儿”“这次请求的那一刻”显式化了，没有用布尔参数。

**端口的宽度**（任务要的实数）：`IssueCreator` 的方法集是 15 个（自己 10 个加 `IssueReader` 的 5 个），`IssueUpdater` 是 26 个（自己 12 个，加 `IssueReader`、`MentionStore`、`DescriptionVersions`、`DescriptionActivityStore`），`ProjectPorts` 是 13 个小接口拼成的 19 个方法。我的判断是**不算接口隔离的问题**：端口是按用例在消费方声明的，每个用例只看见自己要的那一份（`d.Projects` 这一个对象在 `module.go` 里以十几种窄接口分别交出去）；`IssueUpdater` 宽，是因为修改这一个用例确实要写十来张表，宽度如实反映了用例。真正的代价在两头：一头是提供方——`*postgresadapter.Store` 一个结构 158 个方法实现全部端口（按文件分了主题，但类型上是一个，属 S16）；另一头是测试——`fakeIssues` 得跟着长成二十多个字段的大替身（S08-03）。`relink` 已经把负责人、标签、迭代、模块四种“加减一批行”统一成一个形状，如果将来再加第五种集合型的归属，可以考虑把这四对 `Insert*`/`Remove*` 收成一个按种类取的小接口；现在不必。

**开闭**：加一个标量字段见 S08-01。加一种集合型归属（照模块那样）约要动 12 处：`IssueUpdater` 两个方法、`IssueCreator` 一个、`Changes` 的一个 `Diff`、`None()`、`check` 里一段、`named`、`write` 里一次 `relink`、`Update` 两个字段与 `UpdateActivity` 两段、`createdChanges` 一段，再加 SQL 与替身。加一种事件类型在本片只动 `module_events.go:11` 的清单与发布处，订阅方有目录守卫（`bootstrap`）。

**依赖方向**：`app` 不认识 HTTP 与 SQL。草稿转正要用创建接口的结构校验，做成了 `app.IssueCreatePayloadDecoder` 这个小端口、由 HTTP 适配器实现（`module.go:266`），方向是对的。隐性耦合有两处，都记在发现里：`lock_draft.go:80` 的动作名字面量（S08-06），以及工作项动态的字段名（`"name"`、`"labels"`、`"cycles"`、`"intake"` 等）作为字符串同时活在 issue 的 `domain/activity.go`、`app/issue_events.go`、webhook 的 `rules`、notification 的 `updatedFields` 里——webhook 那份有反射守卫，notification 那份没有，但它是缺省不通知，漏了不出错。

**装配**：`module.go` 的 `New` 一个函数造 49 个用例，`Deps` 28 个字段，没有对空依赖的检查（漏给一个，第一次请求时才空指针）。这是各模块共同的写法，归 S16 评；本片只提一句：`New` 里的行太长（S08-06 第 5 项），按主题拆成几个小构造函数（草稿、收集箱、评论与反应、读）会好读很多，不改变结构。

**值得保留的做法**：
- “先在锁外预检、再进闸门、再开事务取锁、锁下重判”这一条路只有 `Locks.run` 一处实现，三种形态（单项目、跨项目、二选一）共用，升序取闸门与升序取锁写在一起；拒绝的人不占闸门、不拿锁。
- 一个请求只读一次时钟、且在最后一把锁之后（`createLocked` 把那一刻交还给调用者，草稿转正拿它删草稿；分诊用 `moment` 把自己的时刻传给更新核心）。
- 写动态与发事件在同一处、同一个事务里，事件的时刻与执行者取自同一个 `stamp`。
- 不可能的状态当内部错误而不是 4xx（项目没有默认状态、读回不到刚写的行、离开的迭代不存在），不把坏数据悄悄答成“没有”。
- SQL 文件里每条语句都写明了它依赖哪把锁、为什么不再按 id 加锁（`issues.sql:36-45` 关于关注者的锁序尤其有用）。

## 5. 测试

**有价值的**：
- `lock_test.go`：闸门在预检与事务之间进、事务结束后出，三条退出路（锁下被拒、端口失败、panic）都出闸门；跨项目与二选一的写按升序一次取齐、没够到的项目不占位。这些断言的是设计的不变式，变异能杀死。
- 每个用例一张“某个端口失败就停在那里、错误原样返回”的表（`TestCreateIssueStopsAtAFailingPort`、`TestUpdateIssueStopsAtAFailingPort` 等）：系统地证明没有吞错误；端口名写错时 `errors.Is(err, errDisk)` 不成立，不是空转的。
- postgres 的测试断言整张表“别的行、别的列都没变”（`update_test.go` 的 `rowsAsText` 前后比对），还带已删除的行、别的工作项的行做反例，质量高。
- HTTP 的测试每个响应都对着契约核（`apitest.Load(t).CheckResponse`），`apitest.Main` 还要求契约声明的每个错误码都有测试答出来；`create_payload_test.go` 让“存下来的草稿”与“直接 POST”对同一段字节给出同样的结构拒绝。
- 事件的测试在发布的那一刻回看事务里已经写了什么（`recordedEvents.before`），钉住“先写后发”。
- `create_core_test.go` 用“嵌一个空接口、没实现的方法一调就 panic”的办法，证明核心没有偷偷用到授权、闸门或别的端口，这个手法省事又有效。

**脆或难读的**：见 S08-03（整条序列的断言、数字前缀、大替身、层层叠的夹具）与 S08-06 第 6、7 项（草稿测试的命名与一个 `if` 十个条件）。辅助函数散在各个主题的测试文件里被全包使用（`world`、`as`、`line`、`wantActivity`、`wantRefusal` 在 `create_issue_test.go`，`locked`、`name`、`set` 在 `update_issue_test.go`），找定义要靠搜；集中到一两个 `helpers_test.go` 会好一些。

**没看到空转的断言**。抽读范围内每个测试的断言都对着被测行为；`lock_test.go:178` 丢掉 `Execute` 的返回值是有意的（只看取锁的形状）。

**关键路径上缺的**（都不大）：
- S08-01 建议的三处穷举守卫。
- 更新核心在 `Write && !Changed`（只带 `skip_activity` 的迁移保存）这一支没有“同时还有别的变化”的测试——今天构造不出来（校验挡着），正因为构造不出来，才建议把早退的条件写在核心自己身上（S08-01 的 b）。
- 并发与交错的测试在 `bootstrap`（S32），本片的单测用 `waited` 钩子模拟“等锁期间别人提交了”，覆盖了删除、换项目、降权几种；没有发现缺口。

## 6. 核过、没有问题的

1. **`skip_activity` 早退会不会丢改动**（`update_core.go:276-287`）：今天不会。`CheckIssuePatch`（经 `checkSkipActivity`）保证 `skip_activity` 只与 `description_html` 同来，三个调用者（修改、收集箱编辑、接受）都先过它或自己造补丁。隐患记在 S08-01。
2. **编号**：`NextIssueSequence` 是在同一事务里对项目行的 `UPDATE … RETURNING`，写的事务已持有这一行的 `FOR NO KEY UPDATE`；之后任何拒绝（迭代已结束 409、图片绑定失败）都让整个事务回滚，计数器跟着退回，测试里的“takes no number”成立。`issues_project_id_sequence_id_key` 兜底。
3. **锁外判定被拒时先答访客规则**（`lock.go:300-307`）：`Authorize` 在 403 时也带回 `Grant`（`shared/authorize.go:58-61` 的约定），所以“只看自己的访客看别人的工作项”答 404 而不是 403；`Authorize` 出内部错误时 `Grant` 为零值，不会误判成隐藏。
4. **跨项目的写会不会死锁**：闸门在事务外按项目 id 升序逐个进，数据库里 `LockMany` 一条语句按 id 升序取，二选一的写两端项目都取；预检没够到的工作项不占闸门、不拿锁。草稿的三条路都是“工作区 S → 项目（S 或 N）→ 草稿 U”，普通的工作项写只拿项目的 N、不碰工作区行（外键的 `KEY SHARE` 与软删的 `NO KEY UPDATE` 不冲突），次序上没有环。
5. **草稿转正点两次会不会建两个工作项**：不会。第二个请求在项目锁上等第一个提交，之后 `LockDraft`（`FOR UPDATE`、`deleted_at IS NULL`）读不到行，答 `issue.draft_not_found`。
6. **PATCH 的 null 与缺省**：能清空的四个字段（两个日期、父项、迭代）用 `nullable.Nullable` 加 `given()` 区分三态；其余字段给 null 在结构校验就是 400（`adapter/http/update_test.go:59-74` 逐个核了 `name`、`state_id`、`assignee_ids`、`description_html`、`sort_order`）。空数组与没给也分得开（`create_payload_test.go:98`）。
7. **`gosec G115` 的三处 `int → int32`**（`issues.go:38`、`:124`，`drafts.go:50`）：编号来自库里的 `integer` 或 `ParseIdentifier` 的 `ParseInt(…, 10, 32)`，页大小有 `shared.PageSize` 的上限，都不会溢出。
8. **在两个完成组的状态之间移动会重置 `completed_at`**（`update_core.go:311-313`）：有意的，与 Plane 相同，`TestUpdateIssueCompletesTheWorkItemByItsState` 的 “from Done into Shipped” 一格钉着。
9. **写动态即发事件有没有漏**：本片的写逐个对过——创建（动态与 `issue.created`）、修改（动态与 `issue.updated`，只改 `sort_order` 没有动态但有事件）、分诊（`intake` 一行动态与 `issue.updated`，接受时它排在状态之前）、迭代转移（每个工作项一行动态、一次 `PublishAll`）、加关联（两端各一行动态、每条关联一个 `issue.relation_added`）、建链接与改链接（只改标题没有动态但有事件）、草稿转正（同创建）、收集箱提交（同创建）。迭代或模块删除时摘归属只写动态不发事件，是 `docs/v0/M8-open-release/specs/P2a-events.md:22` 明定的例外；`skip_activity` 的迁移保存两样都不写，一致。
10. **提交到收集箱时 `issue.created` 发在收集箱那一行写入之前**（`submit_intake.go:40-48`）：M7 P2a spec 2.4 已论证安全（事务内的订阅者不读那一行，排出去的任务在提交之后才跑）。
11. **创建事件里“没有值”是 nil、修改事件里是空串**（`issue_events.go:30-31` 对 `domain/activity.go` 的 `dayText`）：对外的 webhook 在 `webhook/domain/changes.go` 的 `some()` 里把两者都当成没有，外部看到的是一致的；M8 P2a spec 2.2 也写明工作项的事件照动态的写法。
12. **锁下做清洗的开销**：修改带描述时在项目锁下清洗新旧两份 HTML。实测 50 万字符（上限）一次约 21 ms，两次约 43 ms；常见的一万字符约 1.4 ms。可以接受，不报。
13. **分诊的并发**：两个分诊在项目锁上排队，后一个在锁下重读收集箱那一行、按那一刻的生效状态重判迁移，终态之后 409；时钟在锁之后读一次，暂缓的截止与动态、事件用同一刻。
14. **`UpdateIssue`、`SetArchivedAt` 的 SQL 不带 `deleted_at IS NULL`**：工作项是在项目锁下读到未删除的，删除它的每条路都先拿同一把项目锁，所以锁下不会变。
15. **访客改父项**（`asAnswered`）：隐藏的父项按“没有”比较，给同一个隐藏父项的 id 是 422、给 null 是不变，照负责人 2026-10-24 的裁定 A。
16. **收集箱列表翻到最后一页之后的总数**、**计数里的访客规则**（`intake_list.sql`、`intake_counts.sql`）：空页时 `list_intake.go` 不带游标再读一次总数；两条 SQL 都带 `NOT own_only OR created_by_id = actor`。
17. **`draftPublishBody` 的次序**（`handler.go:238-241`）：oapi-codegen 后加的中间件在外层，它排第一所以在认证与限流之内，与注释一致；有 `draft_publish_body_test.go` 走真实路由钉着。

## 7. 复核

复核者没有看审查过程，只看了第 3 节各条的位置，从代码重新推了一遍，再对照审查者的说法。本片没有“阻塞”与“重要”；“一般”五条都核了（要求至少三条），“轻微”一条（S08-06）没有核。要 Docker 的测试（`adapter/postgres` 的库测试、`bootstrap`）按准则没有跑，所以 S08-04 没有量出数。跑过的都是不要库的单测，变异件与探针在 `.superpowers/sdd/final-reviews-1224/tmp/S08/verify/`，经 `go test -short -p 2 -overlay` 进包，没有落进源码树。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S08-01 | 成立 | 一般 | 跑 | 见下面“S08-01” |
| S08-02 | 成立 | 一般 | 读 | 见下面“S08-02”；它的“裁定核对”漏了一条，结论不变 |
| S08-03 | 成立 | 一般 | 读（`grep` 计数） | 见下面“S08-03” |
| S08-04 | 成立 | 一般 | 读 | 见下面“S08-04”；没有对着库量，把握仍是低 |
| S08-05 | 成立 | 一般 | 跑 | 见下面“S08-05” |
| S08-06 | 未核 | 轻微 | — | 轻微不核 |

### S08-01

- **数量**：拿一个已有的、正好是它说的那一类的字段 `target_date` 反过来数。`grep` 它在契约、迁移与 `server/` 非测试、非生成代码里出现的文件，去掉只在收集箱用到的四个（`adapter/http/intake.go`、`intake_edit.go`、`domain/intake.go`、`intake_update.go`）、只在字段进排序、筛选、搜索、日期先后规则时才动的八个（`list_cursor.go`、`list_cursor_key.go`、`listvocab.go`、`list_filters.go`、`list_query.go`、`search.go`、`dates.go`、`app/list_settings.go`）和别的模块自己的同名列，剩下正好 29 个文件：契约 1、迁移 1、HTTP 4、postgres 的 Go 5、SQL 8、`app` 4、`domain` 4、webhook 与 notification 各 1。与它说的一致，“约 49 处”没有说多。
- **三处穷举今天是全的**：`IssuePatch` 的每个字段都在 `domain/description.go:36-37` 里，`Changes` 的 12 个字段都在 `domain/patch.go:190-192` 里，`IntakeIssueUpdate` 的字段都在 `domain/intake_update.go:38` 或属于内容。逐个对过。
- **漏了红不红（变异，跑的）**：给 `IssuePatch`、`Changes`、`IntakeIssueUpdate` 各加一个字段 `Estimate`，接进 `ChangesOf` 与 `CheckIntakeIssueUpdate`，三处清单不动。`go test ./internal/modules/issue/domain/` 的全部已有测试照样通过；探针的输出是：只改它的 `Changes.None()` 为真，`CheckIssuePatch`（描述加 `skip_activity` 加它）不拒绝，`IntakeIssueUpdate{Estimate}.ContentOnly()` 为真。已有的三个测试（`patch_test.go:182`、`description_test.go:36`、`intake_update_test.go:68`）都是手列字段，所以不会红。
- **早退会不会丢改动（变异，跑的）**：把 `checkSkipActivity` 里的 `p.Name != nil` 去掉（用已有的名字代替“漏掉的新字段”），经真的 `UpdateIssue` 用例发“同一内容的描述、`skip_activity: true`、新名字”：答 200，名字仍是原来的，没有 `UpdateIssue` 调用，动态 0 行，只有一次 `WriteDescription`。没有变异的树上同一个请求是 422。所以 `app/update_core.go:276-287` 的早退今天安全，确实只靠另一个包里那份清单。
- **上游有没有挡**：没有别的挡。第 3 处的后果比它写的窄一点：访客要先过 `refuseNonSubmitter`（`update_intake.go:109`）与 `CheckOpen`，多出来能改的只是他自己提交的、还没处理的那一条上的字段。
- **级别**：维持“一般”。今天没有错的行为，是下一次加字段时的坑；它建议的守卫（a、b）各在一小时内。

### S08-02

- **数过**：`Locks` 七个字段（`lock.go:38-46`）；`attachments` 与 `clock` 在 `Locks` 的方法里只出现在 `seen.go:54`、`:97`，另有 `list_intake.go:140`、`:143` 从外面直接取 `u.d.Locks.issues`、`u.d.Locks.attachments`；`module.go` 里 `Locks: locks` 36 处，加 `NewGetIssue`、`NewListSubIssues` 共 38 个用例；`l.base.` 取私有成员 11 处（`lock_draft.go` 5、`lock_draft_publish.go` 6）。都与它说的一致。
- **“两份”是真的**：`lock_draft_publish.go:29-45` 是 `Find`、`decide(ActionCreate)`、`gate.Enter`，`:63-74` 是 `projects.Lock`、手造 `held{project: p}`、再 `decide`；对应 `lock.go:157-165` 与 `:187-205`。以后在 `lockAndDecide` 的“写在项目上”这一支加一步，转正不会跟着有；取锁形状的测试看的是锁的次序，抓不到少一步判定。要改的是 2 处。
- **裁定核对的更正**：它写“草稿复用 `Locks` 的方式没有查到裁定”，不准确。`docs/v0/M4-issue-core/specs/P8-drafts-search.md:237` 的 D2 明定“`DraftLocks` 组合 base……不扩大普通 `Locks` 构造，不另接 auth/gate/tx”，控制条件是“拒绝变第二条写链”。所以“草稿伸手进私有字段”这一半是当时有意的选择（同一个包，Go 里也不算越界），不该单独当问题；但 D2 自己要防的正是“第二条写链”，转正里另写的那一份与它的本意相左，而回答的组装挂在 `Locks` 上、`write` 能写出不合法的组合，D2 都没有管到。
- **级别**：维持“一般”，把握中。建议里的（b）最值得做，（a）、（c）可以等下次动这里时顺手。

### S08-03

- **数过**：`issue/app` 的测试里 `slices.Equal(…log.calls…)` 是 88 处、39 个文件（它写 87 处、38 个，差一个，不影响）；用字面下标切或改序列的 20 处，连同 `[:tt.calls]` 这种表格共 17 个文件。
- **代价要分两种说**：序列的公共前缀收在帮手里（`locked`、`lockedAs`、`created`、`reaching`、`unrelating` 等），所以在预检或取锁那一段加一步，改的是这几个帮手加那些数字（`[:4]`、`[:5]`、`calls[1]`、`calls[4]` 要逐个重算），不是每个测试都动；在写的那一段加一步就没有帮手挡着了：预期里写着 `line("InsertActivities"` 的有 27 行、15 个文件，写着 `"Now"` 的有 58 行、32 个文件。“要改几十处”对后一种成立，对前一种是“十几处加一批数字”。
- **一处更正**：它引的 `M8-open-release/specs/P2a-events.md:119` 说的是 planning 模块的测试，不是本片的；作为同一种写法的旁证成立。
- **裁定**：在 M4 设计与各 spec 里没有找到要求“断言整条调用序列”的裁定；设计 3.5 要的是锁序与交错的确定性测试，它没有动这些。
- **级别**：维持“一般”。

### S08-04

- **代码如它所说**：`adapter/postgres/issues.go:105-118` 每行一条 `InsertActivity`；同文件别的多行插入与转移自己的归属行（`queries/memberships.sql:87-89`）都是一条语句加 `unnest`。转移取多少行没有上限（`memberships.sql:67-79` 没有 `LIMIT`，`planning/app/transfer_cycle_issues.go` 也不设上限），迭代、模块删除同理（`app/membership_events.go:50-61`）；两处都在持项目行锁的事务里。
- **改它是对症的**：同一次转移里事件那一半已经是批量的——`PublishAll` 把事件一次交给 webhook 与通知的订阅者（`bootstrap/events.go:85-109`，两个订阅者都是 `HandleAll`），逐行往返的只剩动态这一处。
- **补一个边界**：`server.request_timeout` 是 15 秒（`server/configs/config.yaml:15`），一次转移的事务超过它会整体回滚。按每次往返零点几到一毫秒估，要上万行才碰得到；v0 设计的项目规模上限约 2 万个工作项（`M4-design.md:2025`），所以是边界情况，不是常见路径。
- **没有做的**：没有对着库量（要 Docker）。裁定与已登记的遗留里没有找到这一条。
- **级别**：维持“一般”，把握低。

### S08-05

- **跑出来的**：探针经真实路由请求草稿列表，替身的用例交回两行，其中一行的 `payload` 是 `{"name":"old","priority":{"level":"high"}}`：只有好的那一行时 200，加上这一行整页 500（`adapter/http/drafts.go:38-42` 遇到第一行解不开就返回）。对存下来的 `{"name":"A","removed_field":"x"}` 调转正用的解码器，得到结构 400；已有的 `create_payload_test.go:26` 也钉着“多余的键是 400”。
- **今天走不到**：存进去的 `payload` 都先解进 `gen.IssueDraftPayload` 再 `Marshal`（`drafts.go:56`、`:72`），所以今天库里不会有它自己解不开的行；`IssueDraftPayload` 与 `IssueCreate` 今天是同样的 11 个属性（`api/modules/issue.yaml:2193-2214`、`:3039-3100`）。它没有把这一条当成现在的缺陷，是对的。
- **裁定**：它引的三处（P8 spec `:55`、D8、D9）核过，管的确实是当时的形状。再补一条支持它的：`docs/v0/v0-design.md:142` 写“v0 期间允许不兼容的修改，修改时同步更新 `openapi.yaml` 和前端”，要同步的东西里没有列存下来的草稿。
- **级别**：维持“一般”，把握低：要等到对 `IssueCreate` 做不兼容的改动才会遇到。建议里的（a）契约守卫与（c）单行降级都很小。

### 补充发现

核的过程中没有撞见审查者漏掉的“重要”或“阻塞”缺陷。顺带看过、没有问题的两处：创建核心解引用 `in.DescriptionHTML` 与 `in.Priority`（`app/create_core.go:150`、`:165`），三个调用者（创建、收集箱提交、草稿转正）都先经 `CheckNewIssue` 补上缺省值（`domain/issue.go:185-190`、`domain/intake.go:43`、`app/publish_draft.go:39`）；草稿按 `id` 读写的四条 SQL（`GetDraft`、`LockDraft`、`UpdateDraft`、`DeleteDraft`，`queries/drafts.sql:1-8`、`:29-45`）不带作者条件，作者与工作区的核对在用例一侧的 `lock_draft.go:74`、`:170` 与 `lock_draft_publish.go:79`，锁前锁后各一次，没有漏。
