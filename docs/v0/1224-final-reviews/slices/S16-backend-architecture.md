# S16 后端架构与 SOLID（横切）

## 1. 范围与读法

这一片没有自己的文件清单，按主题看整个后端（`server/internal` 非测试、非生成的源码 931 个文件、79438 行）。一个上下文读不完八万行，实际的读法如下，没读的照实写。

- **全读**（逐行）：
  - `server/internal/bootstrap` 的 20 个文件：`app.go`、`app_ports.go`、`app_modules.go`、`app_serve.go`、`ports.go`、`events.go`、`gate.go`、`job_inserter.go`、`purge.go`、`access_ports.go`、`navigation_ports.go`、`notification_ports.go`、`webhook_ports.go`（`:40` 起）、`webhook_renderer.go`、`asset_access.go`、`asset_parent_reader.go`、`asset_ports.go`、`asset_references.go`、`asset_deletions.go`、`asset_images.go`（约 2500 行；包里其余 19 个源码文件只经探针量过，它们归 S03）。
  - 模块入口：`issue/module.go`、`navigation/module.go`、`asset/module.go` 全文，`planning/module.go:95-215`，全部 8 个 `module_events.go`，三份 `image_references.go`、`workspace/module_assets.go`。
  - `shared/events.go`、`shared/list_settings.go`、`shared/each_project.go`、`shared/authorize.go:25-75`；`archtest/rules_test.go` 全文、`repo_test.go`、`composition_test.go:1-80`；`platform/jobs/jobs.go:60-100`。
  - 重复机制的样本：四份 `delete_rows_on_deletion.go` / `deletion_events.go`（读一份、其余 `diff`），`issue` 与 `notification` 的 `app/delete_rows.go`，`navigation/adapter/river/delete_rows.go`，`planning/adapter/http/preferences.go`，`asset/app/access.go:1-133`、`access_ports.go`，两份 HTTP 测试夹具（`planning`、`navigation` 的 `handler_test.go`）。
- **用脚本量、没有逐行读**：12 个模块的 `app`、`domain`、`adapter` 其余文件。量法是两个经 `-overlay` 编进 `internal/archtest` 的探针（文件在 `.superpowers/sdd/final-reviews-1224/tmp/S16/`，源码树没有落文件）：
  - `TestS16ProbeGraph`：用 `go/packages` 带类型加载 `./internal/bootstrap` 与 `./internal/modules/...`，列出每个模块根的 `Deps`、`Provided` 的字段与各接口的方法数，各包声明的接口数与宽度分布，`bootstrap` 里每个带方法的类型的字段来自哪个模块、方法答哪个模块的类型、每个方法是纯转发、只做转换还是带逻辑。输出 `tmp/S16/graph.txt`（515 行）。
  - `TestS16ProbeDeps`：列出生产代码里每一个 `*Deps` 结构体字面量漏赋的字段。输出 `tmp/S16/deps.txt`。
  - 命令：`go test -short -p 2 -count=1 -overlay …/overlay_graph.json -run TestS16ProbeGraph ./internal/archtest`（1.3 秒），另一个同形。其余是 `grep` 计数（事件类型字面量、错误码、River worker 的 `Timeout`/`MaxAttempts`/日志、角色字面量）。
- **靠已有记录**：S01–S13 的第 2、3、4 节与第 7 节的复核表（S01–S03 连发现正文全读），`hints1.md` 里点名 S16 的 17 条。S14、S15 与我同批，写这份记录时还没有。
- **没读**：各模块的测试（归 S32、S33）；`platform` 各包的正文（归 S01、S02，只读了 `jobs.go` 一段）。
- **裁定**：读了总体设计 §6.1–§6.3，M5 `specs/P2-access.md:45-62`，M6 `handoffs/M5-closeout.md:13-26`，M8 设计附录 A 的 M7-M8-05、-09，P2a spec `:16、:90-98`，P3b spec R11。

## 2. 结论

后端的架构是成立的，可以放心在上面继续迭代：模块之间的 Go 导入为零，跨模块的 41 条依赖全部经端口，`bootstrap` 里 47 个跨模块适配器的 106 个方法有 94 个（89%）是纯搬运，带逻辑的 12 个各有裁定；627 个接口里 443 个只有一个方法，多于 8 个方法的只有 9 个。模块的边界没有切错：最宽的一条边（issue 向 project 要 20 个方法）反映的是 project 作为租户根的地位，不是放错了表。

横着看才显出来的是三件事，都是“一般”。其一，后台任务的超时、重试上限与失败日志没有平台默认，17 个 worker 各写各的，S03-01、S09-01、S12-02 三条缺陷是同一个根因（S16-01）。其二，“与具体业务无关、却要说 `shared` 的话”的机制没有写明的归处，于是删除连带这一条线上的五样东西在各模块各拷 3 到 37 份（S16-02）。其三，五种常见的扩展里有 14 处漏改不报红，而补上它们的守卫大多在一小时之内（S16-03）。

下一个版本最值得先做的是 S16-01 与 S16-03 的守卫（便宜、立刻见效），再是 project 的对外端口重组（S06-02）与删除连带一条线的收拢（S16-02），排序见第 4 节末尾。看着不漂亮而不该动的也列在那里。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S16-01 | 一般 | 架构 | 高 | 后台任务的超时、重试上限与失败日志没有平台默认：17 个 worker 里 7 个没有自己的超时、13 个用 River 的 25 次、10 个文件不记失败；三个切片各报的一条缺陷是同一个根因 |
| S16-02 | 一般 | 架构 | 中 | “与业务无关、却要说 `shared` 的话”的机制没有写明的归处：删除连带一条线上的五样东西各拷 3–37 份，下一个有表的模块要再抄约 300 行、配置 4 处 |
| S16-03 | 一般 | SOLID | 高 | 五种常见扩展（模块、工作项字段、事件、角色或动作、资产宿主）里有 14 处漏改不报红；其中模块 `Deps` 漏给字段、新事件有没有被 Webhook 与通知有意处理，今天没有任何守卫 |
| S16-04 | 轻微 | SOLID | 中 | 跨模块端口有三处可省：12 个只为改方法名的转发、被两次转手的 `Grant` 值声明四份、四个事务管理器只靠 `Deps` 的字段名区分 |
| S16-05 | 轻微 | 清理 | 高 | 清理项合并：队列名 `"periodic"` 字面量 9 处、同一个错误码的文字六份而无守卫、显示属性 6 处逐字段手抄、模块入口的签名不齐与两处设计文字 |

### S16-01 后台任务的超时、重试上限与失败日志没有平台默认

- **位置**：
  - 平台：`server/internal/platform/jobs/jobs.go:78-86`（`river.Config` 只给了 `Logger`、`Queues`、`Workers`、`PeriodicJobs`、`SoftStopTimeout`）。
  - 没有 `Timeout()` 的 7 个 worker：`server/internal/bootstrap/purge_worker.go:23`，`modules/identity/adapter/river/cleanup.go:41`，`modules/planning/adapter/river/freeze_cycles.go:41`、`crawl_link.go`，`modules/issue/adapter/river/trim_versions.go:39`、`auto_archive.go:41`、`crawl_link.go`。
  - 有 `Timeout()` 的 10 个：`bootstrap/expire_logs.go:154`，`webhook/adapter/river/drain_worker.go:73`、`relink.go:47`，`asset/adapter/river/workers.go:48、76`，`notification/adapter/river/delete_rows.go:76`、`fanout.go:148`，`planning/adapter/river/delete_rows.go:66`，`navigation/adapter/river/delete_rows.go:69`，`issue/adapter/river/delete_rows.go:63`。
  - 自己给了 `MaxAttempts` 的 4 个：`bootstrap/expire_logs.go:171`（1）、`notification/adapter/river/fanout.go:77`（5）、`planning/adapter/river/crawl_link.go:31` 与 `issue/adapter/river/crawl_link.go:28`（3）。
- **现状与证据**：全仓 17 个 River worker（16 个文件，`grep 'river.WorkerDefaults\['`）。River v0.47.0 的默认是 1 分钟超时、25 次尝试（退避合计约 20 天）、任务的错与最终丢弃都只记 INFO（S03、S09、S12 的复核各自对着 River 的源码核过）。平台的 `jobs.New` 一样也没改，于是每个 worker 的作者要自己记得三件事：
  - 超时：7 个没有写。两个外链抓取受出站客户端的 5 秒约束，清理自带预算，会话清理是一条语句；另外三个（自动归档、版本保留、冻结）是经 `shared.EachProject` 逐项目跑的循环，没有上限。
  - 重试上限：13 个落在 25 次上；四个 `delete_rows` 的注释写明是有意的（`navigation/adapter/river/delete_rows.go:31`），其余没有说明。
  - 失败日志：只有 6 个文件的 worker 自己记（四个 `delete_rows`、`fanout`、`expire_logs`）。其余 10 个文件的 worker 不记；Webhook 的投递与 identity 的会话清理在用例里另有日志，issue、planning、asset 的 `app` 里一处 `slog` 也没有，它们的任务失败时进程日志里只有 River 的 INFO。
  - 同一个根因已经在三个切片各显出一条“一般”的缺陷：清理任务失败只有 INFO、游标不兼容时约 20 天后才重来（S03-01）；自动归档与描述版本保留落在 1 分钟上、每次重试从第一个项目重来（S09-01）；文件清理出持久错误后约三周才开下一轮（S12-02）。M8/P3b 为 `cleanup.expire_logs` 修过同一件事（`MaxAttempts: 1` 加 ERROR），只修了那一个。
- **代价**：下一次加第 18 个 worker（任何新的周期任务或删除任务）时，默认得到的是“1 分钟、25 次、失败不响”，三件事漏任何一件都编译通过、测试不红；已有的三条缺陷要在三个模块各修一遍，修法还会各不相同。
- **建议**：策略放到平台一处，worker 只在有理由时偏离。
  1. `jobs.New` 给 River 配 `ErrorHandler`：任务出错与 panic 一律记 ERROR（kind、任务 id、第几次、上限、错误），最后一次另标明“已放弃”。十几行，立刻盖住全部 17 个。工作量 小。
  2. `jobs.Register` 在登记时要求 worker 自己答出超时（没有覆盖 `Timeout()` 的拒绝启动，与“队列没配置”同一类启动期错误），`MaxAttempts` 作为 `jobs.Job` 的必填项。漏写变成启动失败。工作量 小到中（7 个 worker 各补一个数）。
  3. 给“带预算、未完成就 `JobSnooze(0)`、超时是预算加 5 秒”的那一类提供一个泛型 worker（四个 `delete_rows`、`purge_deleted`、`expire_logs`、文件的两个 worker 都是这个形状），S11-02 的 worker 一半随之收掉。工作量 中。
- **裁定核对**：M8 P3b spec R11（`specs/P3b-api-docs.md:332`）只裁了 `expire_logs`；M5 `specs/P2-assets.md:101` 写清理“保留真实 PostgreSQL 重试”，本条不反对重试，只要求上限与日志是有意的；`docs/v0` 里搜 `ErrorHandler`、`JobTimeout` 没有关于平台默认的裁定。任务的幂等与停机属于 S15，本条只报结构上的根因。

### S16-02 “与业务无关、却要说 `shared` 的话”的机制没有写明的归处

- **位置**（同一条线：父对象删除之后的连带）：
  - 事件载荷的校验 `deletedProjects` 四份：`server/internal/modules/issue/app/delete_rows_on_deletion.go:38`、`planning/app/delete_rows_on_deletion.go:41`、`navigation/app/delete_rows_on_deletion.go:39`、`notification/app/deletion_events.go:47`；`asset/app/deletion_events.go` 另有一种对同一载荷的解码。事件名 `"project.deleted"`、`"workspace.deleted"` 在 7 个模块里是字面量（发布方自己也是：`project/module_events.go:10`、`workspace/module_events.go:4`）。
  - 分批软删的循环四份 454 行、worker 四份 300 行（S11-02 数过）；四组配置 `platform/config/config.go:185、206、217、227` 与 `validate.go:192-230` 的四段校验（S01-06）。
  - 物理清理的胶水：37 个同形的 `Purge<表>`、两份 `purgePage`（`planning/adapter/postgres/purge.go:16`、`navigation/adapter/postgres/purge.go:16`）、三份 `purge_queries.go`（S02-05）。
  - 机制本身落在组装根的：`bootstrap/events.go:32-159`（分发器）、`purge.go`、`purge_worker.go`、`expire_logs.go`、`gate.go`、`job_inserter.go`，共 671 行（S03 第 4 节的表）。
- **现状与证据**：依赖规则有三条同时成立——模块互不导入、`platform` 不导入 `shared`、`shared` 只用标准库。一段“不认识任何表、但要用 `shared.Event` 或 `shared.TxManager`”的代码因此只有两个去处：组装根，或者每个模块一份。项目里两种都发生了，而且没有一处写着该选哪种：
  - 进了组装根的 671 行各有裁定（M4 设计 `:1285`、M8 P2c spec R16），没有问题。
  - 还有第三个去处：三个周期任务共用的“逐项目各开一个事务”放在 `shared/each_project.go`（M8 P5 spec §2.5），是 `shared` 里唯一带流程的函数（S01-04）。
  - 各模块一份的，上面三组加起来一千行出头近于逐句的重复，副本之间已有一处行为分歧（到预算时查不查剩余，S11-02）。
  - 事件的载荷是无类型的信封（`shared/events.go:24-33`：`Type string`、`Entity.Kind string`、`Changes[].Field string`）。发布方内联拼装，订阅方各自整体校验，不合就让发布方的写回滚（M7 P3c spec §2.6 的裁定）。消费方模块里事件类型的字面量约 100 处（issue 的事件 39、project 的 23、`workspace.deleted` 14、planning 的 18、asset 的 9；`grep` 计数，不含发布方自己，Webhook 的目录里内外同名的算了两次）。
  - 其实平台包可以放其中两样而不违反任何规则：循环只需要一个按结构满足的 `WithinTx(ctx, fn) error`，worker 只需要 River。M8/P2a 抽 `platform/purge` 时走的就是这条路，只是没有把它写成规则，也只抽了分页器一样。
- **代价**：v0 之后加一个有自己的表、挂在项目之下的模块（页面、估算、自定义字段都是），要照抄：载荷校验约 30 行、订阅者与入队适配约 20 行、`delete_rows` 用例 100–125 行、worker 70–80 行、每张表一个约 10 行的 `Purge<表>`，再加两项配置的结构、校验、`config.yaml`、启动日志 4 处，合计约 300 行拷贝、分在 8 个文件。容易错成两种：照哪一份抄决定了到预算时的行为；给 `project.deleted` 加一条变化（Webhook 想带上名字就会这样做）时，四到五个订阅方的严格校验会在运行期让“删除项目”整体回滚，编译不报错。
- **建议**：先把归处写成三句话，放进总体设计 §6.3 与 `shared` 的包注释（S01-04 要的准入规则正好一起写）：
  1. 只用标准库、pgx 或 River 就能写出来的机制放 `platform/<包>`，要事务时自己声明一个方法的小接口。
  2. 跨模块的约定（事件的名字与载荷的形状、被转手的值）放 `shared`，给出构造函数与解码函数各一个，发布方与订阅方用同一对。
  3. 消费方声明的端口与它的值照旧各模块一份，由 `bootstrap` 用类型转换对上（见第 4 节“不该动的”）。

  照此，这条线分四件事，互不依赖，可以分次做：
  - `shared.DeletedProjects(e) ([]uuid.UUID, error)` 加发布一侧的构造函数与两个事件名常量，五处订阅者（含 asset）换用。这是已登记的 M7-M8-09.1 后一半，本条只补两点：把 asset 的那一份与发布方一侧（S05-02）写进验收条件。工作量 中。
  - 循环进平台（放在 `platform/purge` 旁或同包，都是“分批清行”），步骤的返回值照 S11-02 复核的订正用 `{After, Candidates, Written}`；到预算时的行为统一成一种。工作量 中。
  - worker 见 S16-01 的第 3 条。
  - 清理的胶水照 S02-05；四组 `delete_batch`、`delete_budget` 收成一个配置类型与一个校验函数（S01-06）。工作量 中。
- **裁定核对**：M8 设计 §11.3 `:437`、附录 A `:750` 与 `handoffs/M7-closeout.md:196-197`（`deletedProjects` 进 v0 之后）；P2a spec `:16、:90-98`（只抽分页器，asset 另是一种，不并）；总体设计 §6.1、§6.3（不要过度设计，`shared` 尽量小）。没有“这类机制各模块自留一份”的裁定，也没有“什么能进 `shared` 或 `platform`”的成文规则。把握写“中”：S11-02 的复核查过，这几份建成之后没有一次要几份同时改，代价都是将来的；维持重复到下一个这样的模块出现再做，也说得通。

### S16-03 五种常见扩展里有 14 处漏改不报红

- **位置**（只列没有守卫的；各项的总数见第 4 节的表）：
  - 加一个模块：
    1. `bootstrap/app_serve.go:36` 与 `:39-40`：`Jobs()` 与 `EnqueuedKinds()` 一起漏时，任务投得进去、没有 worker（S03-03 的复核实证）。
    2. `bootstrap/events.go:176-181`：订阅者漏接；对照的清单是手抄的（`bootstrap/event_subscribers_test.go:40-58`）。
    3. `bootstrap/app_ports.go:40-71`：`provide`、`share` 里 `wiring` 字段先填后读的次序（S03-03 的复核实证：把 `planning.Provide` 挪到 `project.Provide` 之前，不要库的测试全过）。
    4. 模块的 `New` 不校验依赖：12 个模块里只有 `asset/module.go:46` 判空（`instance/module.go:40` 只查接口文档一项）；`issue/module.go:236` 收 28 个字段、`planning/module.go:214` 收 19 个，漏给一个要到第一次用到才空指针。
  - 加一个工作项字段（S08-01 实证的三处，加一处）：
    5. `issue/domain/patch.go:189-193` 的 `Changes.None()`。
    6. `issue/domain/description.go:35-41` 的 `checkSkipActivity`。
    7. `issue/domain/intake_update.go:37-39` 的 `ContentOnly()`（缺省放行）。
    8. `notification/domain/changes.go:170` 的 `updatedFields`（缺省不通知）。
  - 加一种事件：
    9. 新的类型有没有被 Webhook 有意处理或有意略过：`webhook/domain/catalog.go:47-78` 是 33 种内部类型里的 30 种，另外 3 种靠注释说明；没有测试把“已声明的类型”与“目录加略过名单”对账。
    10. 通知同理：`EventTypes()` 与 `notifiedBy` 两份手写（S11-04）。
    11. 给已有的事件加一条变化：订阅方的整体校验在运行期让发布方的写回滚（`navigation/app/delete_rows_on_deletion.go:41-66`、`favorite_cascades.go:68-84` 等），只有走到那条路的组合测试能发现。
  - 加一种资产宿主（S12-06 实证的三处）：
    12. `asset/app/cleanup_rows.go:83` 的父种类列表。
    13. `asset/domain/content.go:28` 的 `IsBoundContent`。
    14. `asset/domain/scope.go:94-104` 的 `parents` 五个位置参数。
  - 加一种角色或动作：没有。动作的三处都有守卫，角色按集合比较、缺省拒绝（S04 第 4 节）。
- **现状与证据**：这个仓库的习惯是“扩展点写成并行的表，再用一条测试把表与表钉住”，大多数地方做到了（路由对契约、动作对规则表、队列与种类、事件类型的声明、清理目录、Webhook 的变化规则对 `domain.Update` 的字段）。上面 14 处是没有钉住的。其中第 4、9 两处我用探针核了今天的状态：
  - 第 4 处：`TestS16ProbeDeps` 扫出生产代码里 166 个 `*Deps` 字面量，162 个给全了字段；4 个不全的里 3 个是有意的（`bootstrap/app_modules.go:204` 的 `AccessDeps.Assets` 由 `asset/module.go:63` 补；`workspace/admin.go:40` 的 `Enabled` 对命令行就该是假），1 个是 S04-02 说的 `Deactivate`（`identity/admin.go:59`、`identity/module.go:130` 各漏一半）。所以今天是齐的，而这个探针本身就是守卫的雏形。
  - 第 9 处：`eventTypes()` 的 33 种里不在目录的正是注释说的 3 种（两个表情回应与 `workspace.deleted`）。今天是对的，靠的是人。
- **代价**：下一次做这五种扩展之一时，漏掉上面任何一处都能编译、现有测试不红；后果从“任务永远没人跑”“改了不生效却答 200”到“访客多一个能改的字段”不等（各条的后果见出处）。
- **建议**：不动结构，补守卫，每条在一小时上下：
  - (a) 把 `TestS16ProbeDeps` 的做法做成 `archtest` 的一条规则：生产代码里的 `*Deps` 字面量必须给全字段，例外写进白名单并注明理由。它同时盖住 S04-02 与 S08 提的“`New` 不查空依赖”，不必给每个 `New` 加判空。
  - (b) 在 `bootstrap` 加一条不要库的测试：`eventTypes()` 的每一种，要么在 `webhook.InternalTypes()` 里，要么在一份写明理由的略过名单里；通知照做。
  - (c) S03-03 建议的模块表（`schedule` 与 `route` 遍历它），盖住第 1、2 处；各步改成入参与返回值，盖住第 3 处。
  - (d) S08-01 的反射测试（逐个只设一个字段），盖住第 5–7 处。
  - (e) S12-06 的“每个 `ScopeKind` 在表里恰有一行”，盖住第 12–14 处。
- **裁定核对**：总体设计 §6.3 第 4 条（手写构造、不引入框架；守卫不是框架）；各条出处的裁定核对见 S03-03、S08-01、S11-04、S12-06。本条不新增缺陷，只把散在四个切片里的同一类问题合成一张表并补上横切才看得见的第 4、9、10 处。

### S16-04 跨模块端口有三处可省

- **位置**：
  - 只为改方法名的转发 12 个：`bootstrap/ports.go:177-179`（`Find`→`ProjectWorkspace`）、`:198-200`、`:226-228`、`:351-353`、`:355-357`、`:365-367`、`:369-371`（`issueProjects` 7 个），`:97-99`（`planningProjects.Roles`），`:258-260`（`issueMembers`），`asset_ports.go:17-19`、`:23-25`，`notification_ports.go:63-65`。
  - 同一个值四份：`access/app/readable.go:35`、`notification/app/ports.go:178`、`navigation/app/favorite_ports.go:15`、`issue/app/issue_refs.go:13`（都是 `{ProjectID uuid.UUID; OwnOnly bool}`），转换四处：`bootstrap/notification_ports.go:86-96`、`:115-118`，`navigation_ports.go:61-71`、`:118-121`。
  - 事务管理器：`bootstrap/app_modules.go:64、79、102、204` 四次内联构造 `busyTx{tx: w.issueTx}`；`Deps.Tx` 在 `:64`、`:79`、`:102` 是它，在 `:108`、`:125`、`:139`、`:152`、`:168` 是不带锁期限的 `w.tx`；`Deps.JobTx` 在 `:64`、`:79`、`:96`、`:108` 是带锁期限的 `w.issueTx`，在 `:200` 是 `w.tx`。
- **现状与证据**：
  - 探针把 `bootstrap` 的 106 个跨模块适配器方法分成纯转发 34、只转换 60、带逻辑 12。34 个转发里 12 个连参数与返回值都不变，只是两边给同一个方法起了不同的名字；另有 8 个连名字也相同，只因同一个适配器里别的方法要转换而被带着写出来（`notificationIssues` 4 个、`issuePlanning` 2 个、`webhookWorkspaces` 与 `webhookSealer` 各 1 个）。名字与类型都对得上的端口今天已经是直接赋值、不写适配器（`app_modules.go:64` 的 `ArchivePolicies`、`:85` 的 `ListSettings`、`:136` 的 `Caller`、`:141-143`、`:155-157`、`:172` 等十余处）。
  - `Grant` 这个值从 access 出来，经 `bootstrap` 转给 notification（或 navigation），再由它们原样交给 issue 的 `IssueRefs`、`NavigationIssues`：一个两字段的结构转手两次、声明四份。授权的词汇（`Role`、`Action`、`Target`、`Grant`）本来就在 `shared/authorize.go`。
  - 三种事务策略（普通、带锁期限、带锁期限并把超时答成 503）加只读快照，是同一个接口 `shared.TxManager` 的四个实例；哪个模块的哪个字段拿哪一个，只在 `app_modules.go` 的字面量里决定，字段名在模块之间含义不同（上面的行号）。接错能编译；S11 已指出 notification 的四个字段接错时模块自己的测试看不出来。
- **代价**：每个不需要转换的跨模块读，仍要多写一个三行的转发方法并在提供方的宽接口上多挂一个名字；给按项目的授权加一个事实（S01 第 4 节预言的“下一个有类似规则的资源”），要改四个结构体与四处转换；加一个模块时要自己从别的模块的注释里推断该拿哪个事务管理器。
- **建议**（都小）：
  - 做 S06-02 的端口重组时，提供方的方法名用消费方已有的词（或消费方改用提供方的词），能直接赋值的不再写适配器。
  - 把 `{ProjectID, OwnOnly}` 放进 `shared`（挨着 `Grant`），四份声明与四处转换删掉。规则：一个值被原样转手两次以上，就属于 `shared`。
  - `wiring` 里把四个事务管理器收成一个有名字的小结构（例如 `plain`、`locking`、`busy`、`snapshot`），在 `share()` 里各建一次并各写一句“谁该用”；接线处写 `Tx: w.txs.busy`。这不是类型上的守卫，但选择只在一处、读得出来。
- **裁定核对**：M3 设计 6.5（各模块各自声明值、`bootstrap` 逐字段转换）——本条不反对镜像，只指出不需要转换的 12 处与被转手的一处；M7 P1c spec 2.7、R5（notification 的四个事务各自的理由）。事务嵌套时内层管理器的选项不生效（S02 的提示）属 S15。

### S16-05 清理项（合并）

- **位置与现状**：
  1. 队列名 `"periodic"` 是字面量，9 处：`bootstrap/app_serve.go:59`、`purge_worker.go:64`、`expire_logs.go:171`，`webhook/adapter/river/relink.go:57`，`identity/adapter/river/cleanup.go:52`，`asset/adapter/river/jobs.go:13`，`planning/adapter/river/freeze_cycles.go:52`，`issue/adapter/river/trim_versions.go:50`、`auto_archive.go:52`。写错会在启动时被 `registerJobs` 拒掉，所以只是清理项；各模块的 River 适配器本来就导入 `platform/jobs`，给它一个常量即可。
  2. 同一个错误码的值各模块各声明一份，文字逐字相同而没有守卫：`workspace.not_found` 6 份（`webhook/domain/errors.go:12`、`notification/domain/errors.go:18`、`workspace/domain/errors.go:13`、`navigation/domain/errors.go:32`、`project/domain/errors.go:11`、`issue/domain/errors.go:33`），`project.not_found` 4 份，`project.archived` 3 份，`issue.not_found`、`workspace.member_not_found` 各 2 份。今天全部一致（`grep` 核过）。改一处文字而漏掉别处，同一个码会答出两种 `detail`。
  3. 显示属性的 14 个布尔在三个 HTTP 适配器里逐字段手抄 6 遍：`planning/adapter/http/preferences.go:128-130`、`:141-143`，`navigation/adapter/http/convert.go:136-138`、`:149-151`，`project/adapter/http/issue_preferences.go:45`、`:59`。具名字段的字面量漏一个不报错。
  4. 模块入口的签名不齐：`Provide` 有三种（只收连接池 7 个；加 `protected` 3 个；`planning/module.go:127` 收 project 的端口），`Subscribers` 三种，`Register` 两种，`Jobs()` 是方法而 `EnqueuedKinds()` 是包函数。`bootstrap` 因此只能逐个点名（S03-03）。
  5. 两处设计文字与代码不齐：总体设计 §6.3 第 4 条写 `Provide` “只依赖连接池”，而 `planning.Provide` 还要 project 在同一步交出的端口（合理：它给 issue 的 `IssueTargets` 要读项目的事实）；§6.3 第 6 条写 “`platform` 的各个包之间也不互相依赖”，没有提 `config` 的例外（`archtest/rules_test.go:253`）。
- **代价**：都不影响行为；第 2、3 条是“改一处要记得另外几处”，第 4、5 条让照着文档或照着别的模块加东西的人多走一步。
- **建议**（小，可顺手做）：
  1. `platform/jobs` 导出队列名常量。
  2. 不搬进 `shared`（见第 4 节的理由），在 `archtest` 加一条：扫全部 `shared.NewError(shared.KindNotFound, code, detail)`，同码必须同文。只管 `KindNotFound`，因为 `planning.cycle_completed`、`planning.archived` 是有意按场合给不同的文字。
  3. 把 `shared.ListDisplayProperties` 的字段次序排成与生成类型 `apigen.IssueListDisplayProperties`（`platform/httpserver/apigen/components.gen.go:149-170`，按字母）一致，6 处手抄改成结构体类型转换；以后契约加一个属性而 `shared` 没跟上就是编译错误。`ListDisplayFilters` 两边的可空类型不同，保持手写。
  4. 随 S03-03 的模块表一起对齐。
  5. 改两句文字：`Provide` “只依赖连接池与别的模块在同一步交出的端口”，并把这一条次序写进 `bootstrap/app.go:157-166` 的注释；`platform` 一句补上 `config` 的例外。
- **裁定核对**：M2 设计 3.13（JSON 列用 CHECK 保证键集，四张表的 CHECK 是它的价，不在本条）；M3 设计 6.6（两段构造）；M0 设计 3.1（`config` 的例外）。

## 4. 架构与 SOLID

### 4.1 依赖图的实数

| 项 | 数 | 怎么量的 |
|---|---|---|
| 模块 | 12 个，源码 65844 行（issue 18686、project 7944、planning 7046、asset 6925、workspace 5367、identity 4983、navigation 4794、webhook 4558、notification 3134、audit 978、access 808、instance 621） | `find` 去掉测试与生成代码 |
| 模块之间的 Go 导入 | 0 | `archtest` 的规则，今天是绿的 |
| 模块之间经端口的依赖（消费方 → 提供方） | 41 条有向边：issue 6、webhook 6、navigation 5、project 5、notification 4、workspace 4、asset 4、planning 3、identity 2、access 2、audit 0、instance 0 | 各模块 `Deps` 的字段对 `bootstrap/app_modules.go` 的接线 |
| 双向的模块对 | 10 对：issue↔project、issue↔planning、issue↔asset、project↔workspace、project↔asset、project↔access、workspace↔identity、workspace↔asset、workspace↔access、identity↔asset | 同上 |
| 互相可达的一组 | 7 个模块（identity、asset、workspace、project、issue、planning、access）；navigation、notification、webhook 是纯下游，audit、instance 孤立 | 同上 |
| 消费方端口上的方法 | 约 124 个 | 探针 A 段 |
| 最宽的边 | issue←project 20，issue←asset 8，planning←issue 7，notification←issue 7，workspace←identity 6，planning←project 5，issue←planning 5 | 探针 A 段 |
| 提供方一侧 | `project.Provided` 12 个端口 36 个方法（另有 `New` 之后的三个访问方法），`issue.Provided` 10 个端口 27 个方法，workspace 7/10，planning 3/7，identity 3/4 | 探针 A 段 |
| `bootstrap` 的跨模块适配器 | 47 个类型、106 个方法：纯转发 34、只做类型转换 60、带逻辑 12；方法体合计 802 行（按文件算是 S03 的 1472 行） | 探针 C 段，按方法体的语句形状分类 |
| 接口 | 627 个（非生成）：一个方法的 443 个（71%），2–3 个方法 129，4–8 个 46，多于 8 个的 9 个（`issue.ProjectPorts` 19、`project.IssueProjects` 19、`issue/app.IssueUpdater` 26、`ProjectRowsDeleter` 16、`IssueCreator` 15、`IssueRowsDeleter` 15、`RelationCreator` 9、`webhook/app.Chains` 15、`DrainStore` 20） | 探针 B 段，按方法集（含嵌入）数 |
| `Deps` | 模块级最大的是 `issue.Deps` 28 个字段（21 个接口、46 个方法）；生产代码里 166 个 `*Deps` 字面量，162 个给全 | 探针 A 段与 `TestS16ProbeDeps` |

### 4.2 模块边界切得对不对

**对。** 判断的依据不是端口少，而是越界的东西少：一个模块的 SQL 只碰自己的表（`sqlc.yaml` 按模块限定，各纵切都核过零命中），三个下游模块不发布事件、没有人依赖它们，`bootstrap` 里带逻辑的适配器方法只有 12 个。逐个看最可疑的三处：

- **issue ← project（20 个方法，全图最宽）。** 宽是因为 project 是租户根：闸与锁、取号、状态与标签的目录、成员与可见、保留用的目录，都是工作项每次写要问的事实。把状态与标签搬进 issue 只换掉 4 个读与 2 个连带，却要新开 planning←issue、notification←issue 的状态读与“建项目时建默认状态”的反向调用，不值。真正可减的是提供方一侧按消费方逐条长出来的投影与 12 条锁语句，S06-02 已报，改法我同意（按能力拆接口；一份“项目事实”读模型加锁型参数，由 `bootstrap` 各取所需）。
- **asset ↔ 宿主（代价最高的边界）。** `bootstrap` 里 `asset*.go`、`assets*.go`、`project_images.go` 共 829 行，占 21%；12 个带逻辑的适配器方法里 9 个属于它（按范围种类路由、意图的换算、父事实的完整性检查、图片字段到用途的对应）。这是“文件从属于别的模块的资源”固有的双向性，M5 `specs/P2-access.md:53` 明确裁定路由放在 `bootstrap`、各 owner 定义自己的值，各分支的缺省都是拒绝。现在不动；到给迭代或模块加附件（M7-M8-04）的那一次再改，见 4.3 第 5 行。
- **7 个模块互相可达。** 导入上没有环，运行时的依赖有：两段构造（`Provide` 再 `New`）正是为它设的。能成立靠一条没有写下来的不变式：**每一对双向依赖里，至少有一个方向只靠 `Provide` 这一步就能给出。** 今天 10 对都满足；`New` 之间剩下的 6 条次序排错是启动时 panic（S03-03 的复核实证），所以不会静默。以后新增一条“要对方用例级能力”的反向端口之前先对这条不变式，否则只能拆模块或改成事件。建议把这句话写进总体设计 §6.3 第 4 条。

`bootstrap` 的转换层里**纯搬运占 89%**（94/106），其中 12 个连类型都不换、只换名字（S16-04）。这一层是“模块互不导入”的固定成本，靠结构体类型转换在编译期对齐两边，是值得保留的做法；它不是上帝包的征兆。带逻辑的 12 个方法是：`assetHostAccess` 2、`assetParentReader` 2、四个图片读取器各 1、`assetImageReferences` 1、`notificationIssueRefs` 1、`signupPolicy` 1、`webhookRenderer` 1。

### 4.3 各模块重复的机制：逐个结论

| 机制 | 现在几份 | 结论 | 理由 |
|---|---|---|---|
| 删除事件的载荷校验 `deletedProjects` 与事件名字面量 | 校验 4 份，asset 另一种；事件名在 7 个模块 | **抽，进 `shared`**（不是 `platform`） | 它解的是发布方的约定，要用 `shared.Event`；给构造与解码各一个函数。已登记 M7-M8-09.1，见 S16-02 |
| 分批软删的循环与 worker | 各 4 份，约 750 行 | **抽，进 `platform`** | 不认识表，只要一个 `WithinTx` 与 River；步骤表、前置条件（通知要等工作项删完）留在模块。见 S16-01、S16-02 |
| 物理清理的胶水 | 37 个方法、2 份助手、3 份结构体 | **抽，进 `platform/purge`** | S02-05 的做法 |
| 图片引用（`ImageReferences` 与 `DetachAssetReferences`） | 包装 3 份各 22 行，`bootstrap` 第 4 份结构；store 方法 3 份各 14 行 | **保持** | 摘引用的 SQL 逐表不同，必须留在各模块；能省的只有 22 行的包装。到出现第四个带图片的模块时，把声明的值（`Schema, Table, Constraint, Column, Parent`）放进 `shared`、删掉包装即可 |
| 资产宿主协议（`AssetIntent`、`AssetRequest`、`AssetHost`、`module_assets.go` 与 `bootstrap/asset_access.go` 的路由） | 类型 3 份，路由 126 行 | **现在保持；加第四个宿主模块时改** | 有裁定（M5 P2-access §2），缺省分支都失败关闭。第四个宿主到来时是第四份拷贝加 `bootstrap` 4 个文件 11 处；那时改成 `shared` 里一份宿主协议、`bootstrap` 按种类登记一张表，先例是 `shared.Authorizer` |
| 处置草稿（我的理解：删草稿时经 `DraftAssets.DeleteDraftAssets` 同步删文件、转正时经 `DraftAssetTransfer` 移文件，值是 `issue/app.DraftDeletion`） | 1 个消费方、1 个提供方 | **保持** | 它不是重复，而是宿主告诉 asset “父没了”的第三条路（工作项、评论、项目、工作区走事件；草稿不发事件，走直接端口；另有周期兜底读父事实）。草稿只有一个消费方，为它造事件是过度设计。顺手的一件：`bootstrap/asset_deletions.go:8、15` 为这个值导入了 `issue/app`，在模块根补一个别名（S03-04 第 6 条）。任务里这个词没有出处可对，如果指的是别的机制，这一行作废 |
| HTTP 测试夹具（`newServer`、`do`、`request`、`sameJSON`） | 9 个模块各一份，各约 45–70 行 | **抽，进 `platform/httpserver/apitest`** | 它与 `httpserver` 同属一个平台包树，规则允许；不能导入 `shared` 与 `ratelimit`，所以认证器由调用方传入、限流用它自己的替身。`fakeAuth` 要用 `shared.WithActor`，8 行，留在各模块。归 S33 |
| `*.not_found` 等同码的错误值 | 6、4、3、2、2 份 | **保持重复，加一条守卫** | 码属于资源所在的模块，却由每个替它回答的模块给出；各模块的测试按值的同一性比较（`err != want`），搬进 `shared` 等于让共享内核认识每个模块的资源（总体设计 §6.2：“操作名常量不在这里”同理）。守卫见 S16-05 第 2 条 |
| 显示设置与生成类型的互转 | 3 个适配器，属性 6 处、筛选 6 处 | **保持各写一份，属性改成类型转换** | 公共的转换函数没有地方放：`platform` 不能导入 `shared`，`shared` 不能导入生成代码。见 S16-05 第 3 条 |
| 外链抓取的用例与 worker（issue、planning） | 各 1 份，合计 192 行 | **保持** | 抓取器本身已经共用（M6 P2 R12）；两份写的是各自的表 |
| `Clock` 等一两个方法的小端口 | 每个模块一份 | **保持** | 这就是“端口由使用方声明” |

### 4.4 端口的宽窄与 `Deps`：一条可执行的规则

现状先说清：接口隔离总体做得好（71% 是单方法），9 个宽接口里真正有代价的已各自成条（S06-02、S09-02、S13-01）。规则四句：

1. **端口按“拿它的那个类型”切。** 一个接口的每个方法都要被持有它的那个用例调用；检验的办法是看替身——替身需要内嵌 nil 接口或留空实现（S13-01 的四个替身、S10-04）就该拆。
2. **宽不等于错。** 一个用例确实写十张表时，端口就该有那么多方法（`IssueUpdater` 26 个）；不为数字拆。
3. **给别的模块的端口按能力命名，不按消费方命名。** 第二个消费方出现而只用其中一部分时就拆（asset 为一个 `LockIssueProjects` 拿着 19 个方法的 `IssueProjects`，`bootstrap/asset_ports.go:27`）。
4. **`Deps` 分两级。** 模块级的 `Deps` 是组装根的参数包，字段数不设上限，但每个字段必须被赋值（S16-03 的守卫 (a)）。用例级的 `Deps` 一个构造函数一份；出现“两个入口各用一半”（S04-02）或“读的用例拿到写才用的依赖”（S13 的 `app.Deps`）就拆成两份。同一类型的几个依赖（四个 `TxManager`）要在组装根有名字（S16-04）。

### 4.5 “加一个 X 要动几处”

| X | 要动的（后端，不含测试与生成代码） | 有守卫的 | 没有守卫的 |
|---|---|---|---|
| 一个模块（有表、接口、任务、订阅，读三个别的模块） | `bootstrap` 6 个文件 13 处加一个 `<模块>_ports.go`（S03-03 的复核以 navigation 数过）；`sqlc.yaml` 一段；`api/openapi.yaml` 一个 tag 加每条路径一行；`access/domain/rules.go` 每个动作一行；有配置时 4 处；每向一个提供方要一个端口约 6 处 90 行（S06-02）；照 S16-02 抄约 300 行 | 路由对契约、动作对规则表、队列与种类、事件类型的声明、清理目录与次序 | S16-03 第 1–4 处 |
| 一个工作项字段 | 29 个文件约 49 处（S08-01）；另有 webhook 与 notification 各一处 | 四个读形状在契约上互相钉住、三组 SQL 的行类型、webhook 的规则 | S16-03 第 5–8 处 |
| 一种事件 | 必改 3 处（常量、`EventTypes()`、发布处）；按需再改 webhook 的目录与契约、通知的两份清单、导航或文件的连带，至多 5 处 | 发布未声明的类型报错、订阅未声明的类型启动失败、外部类型对契约、变化规则对 `domain.Update` | S16-03 第 9–11 处 |
| 一个动作 | 3 处（S04） | 全部 | 无 |
| 一种角色 | `shared.Role`、`access/domain/decide.go` 的三个集合、规则表每一行、三张表的 `CHECK (role IN (5, 15, 20))`、project 与 workspace 的角色集合、契约的枚举 | 按集合比较，漏改的结果是不允许 | 无（SQL 里 11 处角色字面量都是“等于管理员”或“等于访客”，新角色不受影响） |
| 一种资产宿主（新模块作宿主） | asset 模块内不少于 12 处（S12-06）；`bootstrap` 4 个文件 11 处（`asset_access.go` 5、`asset_parent_reader.go` 3、`asset_ports.go` 1、`app_modules.go` 2）；宿主模块 4 个文件（第四份协议类型）；迁移与契约的枚举 | 各 `switch` 的缺省分支失败关闭、宿主矩阵与清理目录的组合测试 | S16-03 第 12–14 处 |

另有一条跨四个模块的规则值得记一笔（不是新发现，S07-05 报了 issue 的那一半）：“访客只看自己建的”的“谁是这种访客”有 4 处定义（`access/domain/decide.go:89` 与 project 的三条 SQL），“看不到什么”在 issue 的 `HiddenFrom` 加 9 个 SQL 文件 21 处谓词、notification 的三条 SQL 里。规则要是改成“也看分配给自己的”，是四个模块约 29 处加一条迁移的改动。

### 4.6 下一个版本最值得先做的，与不该动的

按收益与代价排：

1. **任务的统一策略**（S16-01 第 1、2 条）。小。一次盖住 S03-01、S09-01、S12-02 的根因，以后的 worker 默认就是对的。
2. **补守卫**（S16-03 的 (a)、(b)、(d)，再加 S03-02 把手写 SQL 的规则扩到 `bootstrap`）。每条一小时上下。加字段、加事件、加模块之前做。
3. **project 的对外端口重组**（S06-02，连同 S16-04 的改名与 `Grant`）。中。下一个要读项目事实的消费方出现之前做，否则又是 6 处 90 行。
4. **模块表与接线的次序交回编译器**（S03-03）。中。加第 13 个模块之前做。
5. **删除连带一条线收拢**（S16-02 的四件）。每件中。等下一个“挂在项目下、有自己的表”的模块立项时一起做，不必提前。

看着不漂亮但不该动的：

- **`bootstrap` 的镜像结构体与逐值转换。** 这是模块互不导入的价，结构体类型转换让两边不一致时编译失败。不要为省这几百行引入共享的 DTO 包或依赖注入框架。
- **一个 `Store` 实现全部端口**（issue 159 个方法）。仓储是 sqlc 上的薄封装，没有使用方依赖它的全部。
- **迭代与模块、工作区成员与项目成员两套平行代码**（S10、S05 的判断）。相同的是骨架，不同的正是规则。
- **access 的一张规则表**与各模块动作常量的分离。加动作要动 access，但三处都有守卫，一处就能核对整张权限矩阵。
- **`config.Config` 的集中**与每个 HTTP 适配器一用例一接口（约 170 个单方法接口）。前者有三条守卫，后者是处理器测试的替身。
- **事件同步分发、没有 outbox**，订阅者在发布方的事务里失败即回滚。有裁定，而且让“删除与连带”原子。
- **asset 的宿主路由放在 `bootstrap`**，直到第四个宿主模块出现。

## 5. 测试

测试设计归 S32、S33，这里只写与结构有关的四点。

- **守卫的质量取决于它对照的清单从哪来。** 好的守卫从生产的表推出期望（路由对契约、`cascades` 的订阅类型由表的键推出、Webhook 的规则用反射对 `domain.Update`）。弱的守卫对照一份手抄的清单：`event_subscribers_test.go:40-58` 的 15 个订阅者与类型、`purge_catalog_test.go` 与 `issue_retention_sets_test.go` 各抄一份模块清单（S03 的提示，后者少 webhook）。手抄的清单能发现“改了生产忘了改测试”，发现不了“两边都忘了加”。
- **类型级的守卫很便宜。** 本片的两个探针各 100 行上下、1.3 秒跑完，不要库；`archtest` 已有 `go/packages` 的加载。`*Deps` 给全字段、同码同文、事件类型的对账都可以照这个写法进 `archtest` 或 `bootstrap` 的不要库的测试。
- **HTTP 夹具九份**见 4.3。
- **七个纵切都报了“`app` 层测试逐字断言整条调用序列”**（S05-03、S06-03、S07-07、S08-03、S09-04、S10-02、S11-03）。从结构上看它有一个共同的来历：用例是“锁、读、判定、写”的事务脚本，锁的次序就是合同，而替身验证不了锁，于是只能验调用的次序。这解释了它为什么到处都是，也说明换写法时要保住的只是“锁在读之前、判定在锁之后”这几条次序，而不是整条序列。交 S33 定改法。

## 6. 核过、没有问题的

- **模块之间有没有绕过端口的耦合。** 各纵切在 `internal/modules` 下检索别的模块的表名都是零命中；`bootstrap` 里今天也没有手写 SQL（S03-02 的探针）。靠字符串对上的约定（事件类型、变化的字段名、关联类型）都列在 S13 第 4 节与 S11 第 4 节，各有组合测试；没有守卫的三处已进 S16-03。
- **`bootstrap` 是不是上帝包。** 不是。47 个适配器里 89% 的方法是纯搬运，带逻辑的 12 个各有裁定；671 行机制放在这里是规则的直接后果（S03 第 4 节），到第三个带预算的用例时再拆子包。
- **627 个接口是不是过度设计。** 不是。`app` 的 381 个是用例的端口，各有替身；HTTP 适配器的约 170 个单方法接口让处理器测试能逐个替换用例。没有找到只有一个实现又没有替身价值的接口，也没有只转发的层。
- **7 个模块互相可达会不会造成构造的环。** 不会。10 对双向依赖都有一个方向只靠 `Provide` 给出；`New` 之间排错是启动时 panic（S03-03 的复核）。
- **模块的 `New` 不查空依赖，今天有没有漏给的。** 没有。166 个 `*Deps` 字面量里不全的 4 个，3 个有意、1 个是 S04-02。
- **同码的错误值今天有没有走样。** 没有。`KindNotFound` 的五个重复的码各份的种类与文字逐字相同；`planning.cycle_completed` 三份、`planning.archived` 两份文字不同，是按场合有意写的。
- **显示属性在 `shared` 与生成类型之间有没有走样。** 没有。两边都是同样的 14 个名字、全是布尔，只是字段次序不同。
- **角色字面量散在 SQL 里会不会挡住加角色。** 不会。11 处都是 `role = 20` 或 `role = 5` 的相等比较，没有按大小比。
- **宽接口是不是普遍。** 不是。多于 8 个方法的 9 个里，`DrainStore` 是 `Chains` 加 `DeliveryStore` 的拼合、`ProjectPorts` 与 `IssueProjects` 是同一条边的两端，实际是 6 件事，都已在 S06-02、S08 第 4 节、S09-02、S13-01 里。
- **`planning.Provide` 收 project 的端口是不是越界。** 不是。它交给 issue 的 `IssueTargets` 要读项目的事实，而那个端口也是 `Provide` 这一步的产物；只是设计的文字没有跟上（S16-05 第 5 条）。

## 7. 复核

复核者没有看过审查过程，只拿到本记录与发现的清单。本片没有“阻塞”与“重要”；“一般”三条（S16-01、S16-02、S16-03）全核了，“轻微”两条（S16-04、S16-05）照准则不核。每条先只看位置、自己从代码推一遍，再对照原文；架构类照原文说的场景把要动的地方数了一遍，能不要库跑出来的跑了。

- **跑过的**（都经 `-overlay`，文件在 `.superpowers/sdd/final-reviews-1224/tmp/S16/verify/`，源码树没有落文件）：
  1. 重跑审查者的 `TestS16ProbeDeps`（输出另存 `verify/deps.txt`，没有盖掉原来的）：`literals=166 withMissing=4`，四行与原文相同。
  2. 探针 `TestS16VerifyProjectDeletedWithAChange`（`verify/probe_events_test.go`，`go test -short -p 2 -count=1 -overlay verify/overlay_probe.json -run TestS16VerifyProjectDeletedWithAChange -v ./internal/bootstrap`）：用 `eventSubscribers(…Provide(nil)…)` 取出真实的订阅者，把今天形状的 `project.deleted` 与多带一条变化的同一个事件各交给收它的六个订阅者。
  3. 三处变异一起跑（`verify/overlay_mut.json`，`go test -short -p 2 -count=1 ./internal/bootstrap`，输出 `verify/mut.txt`）：`issue.EventTypes()` 多一种 `issue.s16_probe`；`app_serve.go` 里把 navigation 的 `Jobs()` 与 `EnqueuedKinds()` 一起拿掉；`app_modules.go` 里 `issue.Deps` 不给 `Members`。基线（不带变异，`verify/base.txt`）先跑了一遍作对照。
- **没有跑的**：要 Docker 的组合测试。所以下面凡说“不红”，指的都是不要库的那一半；CI 上带库的那一半会不会红，是读出来的，不是跑出来的。
- **裁定**另查了 `docs/v0/M8-open-release/handoffs/M6-closeout.md`、`M7-closeout.md`、`M8-design.md` 附录 A、`M7-collaboration/M7-design.md`、`M4-issue-core/M4-design.md`。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S16-01 | 成立，裁定核对漏两处、一处说法偏重 | 一般 | 读（对着 River v0.47.0 的源码） | 数字都对：`platform/jobs/jobs.go:78-86` 没有 `ErrorHandler`、`JobTimeout`、`MaxAttempts`；17 个 worker、10 个有 `Timeout()`、4 个自己给 `MaxAttempts`、6 个文件自己记失败。冻结任务的 1 分钟是已登记到 v0 之后的遗留，M7 设计已有“各自显式 `Timeout`”的约定，原文都没查到；panic 其实 River 自己记 ERROR。与 S15-03 是同一件。详见下 |
| S16-02 | 成立，三个数与一处后果要订正；不另算一条 | 一般 | 读、跑（探针 2）、`diff` | 四份 `deletedProjects` 逐字相同（`diff` 为空），循环 454 行、worker 300 行、四组配置都数得出来；但“近于逐句的一千行”说过了头，字面量在 8 个模块不是 7 个，拒收多带变化的 `project.deleted` 的订阅者是 4 个不是“四到五个”，而且这件事不会带到运行期。主体是别的切片的发现加一条已登记的遗留。详见下 |
| S16-03 | 成立，后果的轻重要分开看 | 一般 | 跑（探针 1、变异 3）、读 | 14 处逐个看过代码，都没有把它钉住的测试；变异跑出来与原文一致。但 14 处里有失败关闭的、有新功能的第一条测试就会撞上的，真正静默的是其中五六处。`*Deps` 的四行原文算错了一个数。详见下 |

### S16-01 成立（一般）

自己推的结果与原文一致：

- River 的默认值：`client.go:53`（`JobTimeoutDefault = 1 * time.Minute`）、`internal/rivercommon/river_common.go:16`（`MaxAttemptsDefault = 25`）、`internal/jobexecutor/job_executor.go:469-473`（出错与用尽都是 `InfoContext`）。`jobs.New` 一项也没改。
- 17 个 worker（`grep 'river.WorkerDefaults\['`，16 个文件）；覆盖 `Timeout()` 的 10 个、没有的 7 个，逐个对得上；`MaxAttempts` 只在 `expire_logs.go:171`、`fanout.go:77` 与两份 `crawl_link.go` 出现。自己记失败的是四份 `delete_rows.go`、`fanout.go`、`expire_logs.go`；issue、planning、asset 的 `app` 里 `slog` 是 0 处。
- 没有找到挡住它的东西：`jobs.Register`（`platform/jobs/registration.go:33-52`）只查种类与队列，不问超时与上限；`archtest` 与 `bootstrap` 的测试里没有一条要求 worker 自带这三样。

要订正的三处，都不影响结论：

1. **裁定核对漏了两处。** 冻结任务没有自己的 `Timeout`、落在 River 的 1 分钟上，是已登记的遗留：`docs/v0/M8-open-release/handoffs/M6-closeout.md:419`（M6-M8-20 末段，“M8 的规模评估一并决定是否给它设”），`M8-design.md:729` 把 M6-20 归到 v0 之后（S09-01 的复核已经指出过）。另一处反而是支持本条的：`docs/v0/M7-collaboration/M7-design.md:253` 写着 M7 的三个新任务“各自显式 `Timeout`（River 默认 1 分钟不作依据）”——项目里已经有这条约定，只是写在一个里程碑的设计里、靠人记得，没有落到平台上。原文说“没有关于平台默认的裁定”是对的，但应当引这两处。
2. **“失败只记 INFO”对 panic 不成立。** `job_executor.go:192` 在 recover 里已经记 ERROR（`panic recovery; possible bug with Worker`），之后 `:475` 再补一条 INFO。建议第 1 条里“panic 一律记 ERROR”那一半是已有的；要补的是出错与用尽。
3. **“13 个落在 25 次上”的后果分两种。** 带去重的周期任务（`purge_worker.go:64`、asset 的清理）出错后，重试中的那一份挡住下一轮，这是 S03-01、S12-02 说的三周。不带去重的五个（会话清理、冻结、自动归档、版本保留、Webhook 的 relink，`InsertOpts` 只有队列名）每个间隔照常再排一份，25 次的后果是重试叠在一起，不是停摆。原文没有说错，只是没有分开。

级别维持一般：三条已成立的缺陷出自这里，修法小。它与同批的 S15-03 报的是同一件事（S15 数的是“11 种只有 INFO”，与本条“10 个文件”是同一批：asset 的一个文件里有两个 worker），主报告里与 S03-01、S09-01、S12-02、S15-03 归成一条根因。

### S16-02 成立（一般），不另算一条

数出来的：

- `deletedProjects` 四份，从函数头到文件尾两两 `diff` 为空；asset 的 `assetDeletionEvent`（`asset/app/deletion_events.go:34-58`）是另一种，不查 `Changes`。
- 循环四份 121 + 127 + 105 + 101 = 454 行，worker 四份 68 + 73 + 76 + 83 = 300 行；`delete_batch`、`delete_budget` 在 `config.go:185、206、217、227`，校验 `validate.go:192-230` 四段，启动日志 `config.go:330-351` 四处。
- 照 navigation 这一份数“下一个挂在项目下、有自己的表的模块”：`delete_rows_on_deletion.go` 67 行、`app/delete_rows.go` 105 行、`adapter/river/delete_rows.go` 76 行，加 `purge.go` 里的助手与每表一个方法、配置 4 处。约 300 行、8 个文件，对得上。
- 到预算时的两种行为属实：`issue/app/delete_rows.go:66-78` 到预算先查剩余再定 `Complete`，`navigation/app/delete_rows.go:84-86` 与 `notification/app/delete_rows.go:82-84` 直接返回未完成。

要订正的：

1. **“一千行出头近于逐句的重复”说过了头。** 逐字相同的只有 `deletedProjects`（静态扫描 `clones.txt` 在这条线上也只报了它，每份 23–29 行）。四份循环是同一个形状而不是同一段文字：issue 的那份经 `deleteRowBatches` 与步骤名走，带剩余查询；notification 的那份前面有“等工作项删完”的前置；真正相同的是每份约 20 行的“看期限、开事务、删一批、推游标”。454 与 300 是文件的行数，不是重复的行数。能收掉的量比原文读起来的要小，这不改变“该有一处”的结论，但影响“值不值得现在做”的判断。
2. **事件名的字面量在 8 个模块，不是 7 个**：订阅方 6 个（issue、planning、navigation、notification、asset、webhook），发布方 2 个（project、workspace）。
3. **拒收的订阅者是 4 个，不是“四到五个”。** 探针 2 的输出：

   | 订阅者 | 今天的事件 | 多带一条变化 |
   |---|---|---|
   | `delete_rows_on_deletion`（issue） | 走到入队（`job insert requires a transaction`） | `invalid deletion event shape` |
   | `planning_delete_rows_on_deletion` | 走到入队 | `invalid deletion event shape` |
   | `notification_delete_rows_on_deletion` | 走到入队 | `invalid deletion event shape` |
   | `navigation_delete_rows_on_deletion` | 走到入队 | `invalid deletion event shape` |
   | `asset_scope_on_deletion` | 走到入队 | 走到入队（不查变化） |
   | `webhook_enqueue_deliveries` | 无错 | 无错 |

4. **这件事带不到运行期。** 原文的写法（“在运行期让删除项目整体回滚，编译不报错”）读起来像会上线的事故。实际上发布方一改，`project/app/delete_project_test.go:46`（不要库，断言 `len(e.Changes) != 0` 为假）先红；改掉它之后，`bootstrap` 里经 HTTP 删项目的组合测试有 32 处（`grep 'http.MethodDelete, "/api/v0/projects/"'`），其中等着删除成功的在 CI 上都会拿到失败的回答（这一半要库，是读出来的，没有跑）。所以它是“合入之前要多走一圈才知道该改四个模块”，不是静默的错。

**归并**：本条自己新增的只有“归处没有成文”这一句与三句话的规则，其余都是别处的东西——四份 `deletedProjects` 是已登记到 v0 之后的遗留 M7-M8-09.1（S05-02 因此在复核里降成了轻微；原文引了这条登记，没有漏）；循环与 worker 是 S11-02，清理的胶水是 S02-05，配置是 S01-06，`shared` 的准入规则是 S01-04。作为这几条的根因，级别随其中最高的（S11-02、S02-05 都是成立的一般）定为一般是合适的；主报告里不要把它在那几条之外再算一条。原文自己写的“维持重复到下一个这样的模块出现再做，也说得通”我同意。

### S16-03 成立（一般）

14 处逐个看了代码，位置与现状都对；没有找到把其中任何一处钉住的测试。跑出来的：

- **第 4 处**（探针 1）：166 个字面量、4 个不全，与原文相同。**原文的数算错了一个**：四行是 `AccessDeps.Assets`（有意，`asset/module.go:63` 补）、`CreateWorkspaceDeps.Enabled`（有意）、`DeactivateDeps` 两行（`identity/admin.go:59` 缺 `Lock`、`identity/module.go:130` 缺 `Accounts`，是 S04-02 一件事的两个字面量）。所以是“2 个有意、2 个属 S04-02”，不是“3 个有意、1 个”。另外，这个探针只看字面量里有没有写这个键；键写了、值来自一个还没填的 `wiring` 字段时它看不出来（那是第 3 处）。建议 (a) 的守卫盖不住这一种，写规则时要说明。
- **第 1、4、9 处**（变异 3）：三处变异一起，`bootstrap` 不要库的测试里新红的只有一条 `TestIssueEventDirectory`（`events_test.go:205`，它对着一份手抄的工作项事件清单）。基线本来就红的 `TestIssueListAllOrders` 是 S32-02，与此无关。也就是说：
  - 任务的 `Jobs()` 与 `EnqueuedKinds()` 一起拿掉，不红。
  - `issue.Deps` 少给一个字段，不红。
  - 多一种事件类型，红的是“清单变了”，没有任何一条测试问它进不进 Webhook 的目录、通知发不发。`webhook/domain/catalog_test.go:106-118` 与 `events_test.go:202` 各自对着手抄的 30 种与 15 种，两份之间没有对账；`eventTypes()` 今天是 33 种（探针 2 的输出）。
- **第 11 处**：见 S16-02 的表（4 个订阅者拒收）。

后果要分开看，原文把 14 处写成一样重了：

| 性质 | 哪几处 | 说明 |
|---|---|---|
| 失败关闭，新功能的第一条测试就撞上 | 13、14；5 也接近 | `IsBoundContent` 缺省 `false`（`asset/domain/content.go:32-35`）、`Placement.Validate` 缺省不匹配即 `ErrInvalidAsset`（`scope.go:93-106`）：新宿主的文件一个也读不到、建不了。`Changes.None()` 漏字段时只改新字段的 PATCH 在 `issue/app/update_core.go:102` 提前返回、不落库，给新字段写的任何一条“改了再读”的测试都会红 |
| 有响声，但不在测试里 | 1 | River 取到没有 worker 的任务时每次尝试都记 ERROR（`job_executor.go:214-219`，`Unhandled job kind`），25 次之后丢弃。“任务永远没人跑”是对的，“不响”不对（S03-03 的复核已指出）。这是任务落在三个在跑的队列之一时的情形，今天的种类全是；新任务若另起一个没配置的队列名，才是真的静默：启动期的队列检查（`platform/jobs/registration.go:105-107`）只查登记了的 worker，漏登记的正好不在内 |
| 带库的组合测试会发现（CI），不要库的不会 | 2、3、4、11 | 第 3、4 处都是到第一次用到才空指针（第 3 处 S03-03 的复核实证过；启动时就 panic 的是 `New` 之间的次序，那不在这 14 处里）：漏的是已有字段时，走到那条路的组合测试会撞上；漏的是新字段时，要看新功能的测试是不是经整个应用跑。第 11 处见 S16-02 的订正第 4 点 |
| 真正静默 | 6、7、8、9、10、12 | 其中第 7 处（`ContentOnly()` 缺省放行，`issue/domain/intake_update.go:37-39`）是唯一朝“多放行”方向错的，要有一条专门的反向测试才看得见；第 12 处（`cleanup_rows.go:83` 的父种类列表）漏了是新宿主的文件在父被删后周期兜底不收 |

级别维持一般。它是 S03-03、S08-01、S11-04、S12-06 的合表，那四条的级别都是一般或轻微并各自复核过；横切新增的是第 4、9、10 三处，都属实，都是“加守卫一小时上下”的量。主报告里按原条目各算一次，本条只作索引与守卫清单用。建议里最值得先做的我同意是 (a) 与 (d)：(d) 盖住唯一朝放行方向错的第 7 处。

### 补充发现

核的过程中没有撞见审查者漏掉的重要或阻塞级缺陷。顺带记两件不另编号的事：

- `go test -short ./internal/bootstrap` 在没有任何改动的树上是红的（`TestIssueListAllOrders`：`executed 0 orders, want 25`）。S32-02 已经报了，这里只是说明变异 3 的基线。
- 两个删除事件的发布方都带操作者（`project/app/delete_project.go:43-46`、`workspace/app/delete_workspace.go:80`），今天没有不带操作者的删除路径会撞上四份 `deletedProjects` 里 `ActorID == nil` 即拒收的那一条；以后加“系统删除项目”（例如清理无主工作区）时它会成为第 11 处的又一个例子。
