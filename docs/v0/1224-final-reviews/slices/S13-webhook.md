# S13 Webhook

## 1. 范围与读法

被审的树是 `6aa1afaa`，范围是 `server/internal/modules/webhook/`。

- **源码全读**：清单里的 52 个文件、4936 行，逐行读过。`domain` 10 个、`app` 18 个、`adapter/http` 4 个、`adapter/postgres` 7 个 Go 文件与 6 个 SQL 文件、`adapter/river` 4 个、`adapter/idna` 1 个、模块根 2 个。
- **测试**：45 个文件、8634 行。全读 8 个文件 2062 行，另读 9 个文件的一部分约 880 行，合计约 2940 行，刚过三分之一。
  - 全读：`app` 的 `drain_fakes_test.go`、`drain_test.go`、`fakes_test.go`、`limiter_test.go`、`enqueue_deliveries_test.go`；`adapter/postgres/chain_fence_test.go`；`adapter/river/relink_test.go`；`adapter/http/bodyshape_bench_test.go`。
  - 读了一部分：`app/drain_progress_test.go`（1–130 行）、`app/relink_test.go`（20–203 行）、`app/ping_test.go`（20–125 行）、`app/ping_fakes_test.go`（28–60 行）、`adapter/http/handler_test.go`（1–135 行）、`adapter/postgres/chain_session_test.go`（1–110 行）、`adapter/postgres/chains_test.go`（1–100 行）、`adapter/river/drain_worker_test.go`（60–116 行）、`domain/webhook_test.go`（166–190 行）。
  - 其余测试文件只看了文件名、测试名与辅助函数的签名。
- **跟出切片读过的**（只为确认本片的路径，不在这里评价）：`platform/postgres/tx.go` 的 `WithinTx` 与提交前钩子（60–240 行）；`bootstrap` 的 `webhook_ports.go`、`webhook_renderer.go`、`webhook_rules_complete_test.go`（1–150 行）、`app_modules.go` 与 `app_ports.go` 里接线的几行；`platform/config/webhook.go`；`access/app/authorizer.go`；迁移 `00055`–`00058` 的 Up 段；River v0.47.0 的 `internal/jobexecutor/job_executor.go` 里 snooze 的一段（373–419 行）与 `attempted_by` 的上限。
- **文档**：M8 设计 §3.3 讲链的一段（`M8-design.md:127`）、§3.5 与 §3.7 的有关行；P2d spec §3 的 R1–R18、§5、§7；P2d 阶段记录 §7；P2c 阶段记录 §7 第 9 条；P2b spec 里五个开关与 `Store` 的几行。另按关键词在 `docs/v0`、`docs/reviews` 里查了 租约、没有规则、接口隔离、五类开关、回答体。
- **跑过的**：没有跑任何测试，也没有写探针；本片的结论都从代码与已有的测试读出。`adapter/postgres` 的测试要 Docker，没有跑。
- **一处违规，照实记**：查 River 源码时，有一条命令在 River 的模块目录里执行了 `go env`，Go 按那个目录 `go.mod` 的 `toolchain go1.26.6` 自动下载了这个工具链（约 70 MB，2026-12-24 16:04，落在 `~/go/pkg/mod/golang.org/toolchain@v0.0.1-go1.26.6.darwin-arm64` 与 `~/go/pkg/mod/cache/download/golang.org/toolchain/@v/`）。这违反了准则“不联网，不装依赖”。它不在仓库里，没有改动任何源码或配置；我没有去删它（那在工作区之外）。之后的命令都用绝对路径、不在别的模块目录里跑 `go`。
- **静态扫描**：源码的线索是 `chain_ports.go:15` 的 `interfacebloat`（成立，见 S13-01）；`drain.go:167` 的 `nilerr`（读不出的行结束并记 ERROR，有意，P2d spec R12）；`drain.go:94` 与 `changes.go:98` 的 `exhaustive`（缺的是“未拒绝”“不给”两个不需要分支的值）；`logs.go`、`webhooks.go` 的 `int → int32`（值是第几次尝试、毫秒数、页长、连续失败数，都远小于上限）；两处 `math/rand` 用在抖动上；`enqueue_deliveries.go:28` 与 `locks.go:69` 的复杂度（见第 4 节）。测试里的 `bodyclose`（`httptest` 的记录器）、`errorlint`、`prealloc`、复杂度没有真实的代价。`clones.txt` 里与本片有关的一条是 `adapter/http/handler_test.go:52` 与 navigation 的同名文件 45 行相同，属横切，交 S33。

## 2. 结论

这一片的质量是高的，没有找到阻塞或重要的问题。调度的不变式（有待投行的 Webhook 要么有链、要么有不晚于最早一行的 `wake_at`）由行锁的栅栏、令牌与租约三样守着，我把开链、收尾、补链、接管、崩溃恢复、总开关关着的各条时序逐条推过（第 6 节），没有推出丢行、孤行或一条链两个任务同时投的情形；签名、封存、SSRF、投递那一刻的复核与投递记录的可见范围也都没有找到漏洞。这一片经过多轮预检与整审（代码注释与文档里引到的有 re-101、re-105 至 re-108），我怀疑过的几处行为（租约不算排队时间、ping 的行上的错不退避、一步错 10 次即放弃而不留记录、没有规则的字段让写失败）都已有裁定或登记，不重复报。

值得做的是结构上的几件小事。最要紧的是 `Chains` 端口过宽（S13-01）：一个 15 个方法的接口被四个用例各取一小块，测试替身只好内嵌 nil 接口。其次是同一个开关与同一只钟从两个入口各接一次（S13-03），以及一批清理项（S13-04）。都不挡发布。

在这一片上继续迭代是放心的；要留意的是它与别的模块之间靠字符串对上的约定（事件类型、变化的字段名、关联的类型），这些都有守卫，改之前先看第 4 节列的那几个测试。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S13-01 | 一般 | SOLID | 高 | `app.Chains` 一个端口 15 个方法，四个用例各用其中 2、2、3、9 个；四个测试替身只好内嵌 nil 接口 |
| S13-02 | 轻微 | 架构 | 中 | 五类开关逐字段穿过 12 个源文件；加一类时 `Subscribes`、适配器的映射漏改不在本模块里报红 |
| S13-03 | 轻微 | 架构 | 高 | 总开关、运行时钟与 `Store` 从两个入口各接一次，`module.go` 里另写死 4 处 `time.Now` |
| S13-04 | 轻微 | 清理 | 高 | 清理项合并：吞掉的记录错误、未知结果当作完成、靠“按 slug 命名”认创建、重复的转换与校验、注释里的数与评审编号等 |
| S13-05 | 轻微 | 测试 | 中 | 替身里手写了一遍存储的语义；适配器测试两套夹具与四个“把行读成字符串”的辅助；几个只钉常量的测试 |

### S13-01 `app.Chains` 一个端口 15 个方法，四个用例各取一小块

- **位置**：`server/internal/modules/webhook/app/chain_ports.go:15-68`（`Chains`）、`:134-137`（`DrainStore`）；`app/ports.go:179-208`（`DeliveryStore`，其中 `:193` 的 `Disable`）；`chain_ports.go:67`（`DisableForBacklog`）。使用方：`app/enqueue_deliveries.go:28`、`app/ping.go:15`、`app/relink.go:23`、`app/drain.go:43`。替身：`app/drain_fakes_test.go:64`、`app/enqueue_deliveries_test.go:38`、`app/ping_fakes_test.go:35`、`app/relink_test.go:29`。
- **现状与证据**：`Chains` 有 15 个方法。逐个数过调用：订阅者只用 `InsertDeliveries`、`StartChains`；ping 只用 `EnqueuePing`、`StartChains`；补链只用 `ReclaimChains`、`WakeChains`、`DropDeliveries`；排干用其余 9 个（`Beat`、`HoldsChain`、`Head`、`Finish`、`Reschedule`、`RecordStepError`、`EndDeliveries`、`EndIfIdle`、`DisableForBacklog`）。四组互不相交（只有 `StartChains` 被两家用）。四个测试替身都写成“内嵌一个 nil 的 `app.Chains`，只实现用到的几个，别的调到就 panic”，注释里也照实写了（`drain_fakes_test.go:59-60`、`ping_fakes_test.go:32-33`）。另有两处放得不齐：因落后而停用的 `DisableForBacklog` 是对 `webhooks` 的写，却放在 `Chains` 里，而另两种停用在 `DeliveryStore.Disable` 里；`Disable(ctx, id, reason, owner, keyID)` 靠 `reason` 决定用 `owner` 还是 `keyID`，另一个参数被忽略，别的 `reason` 在运行时报错（`adapter/postgres/deliveries.go:69-76`）。
- **代价**：类型上说不出“补链不许结束行”“订阅者不许收尾”，只能靠读代码。下一次给某个用例加一个对链的操作时，替身照样编得过，漏实现的在测试里表现为 nil 接口上的空指针 panic，而不是编译错误或一句能读懂的失败。加第五种停用原因时要先想它该进 `Disable` 的 `switch` 还是另起一个方法，两种先例都有。
- **建议**：照使用方拆成三个小端口，`Store` 不动、照旧全部实现：开链用的（`InsertDeliveries`、`StartChains`、`EnqueuePing`）、补链用的（`ReclaimChains`、`WakeChains`、`DropDeliveries`）、排干用的（其余 8 个）。`DisableForBacklog` 挪进 `DeliveryStore`；`Disable` 拆成 `DisableForOwner(id, owner)` 与 `DisableForSecret(id, keyID)`，与 SQL 的两条语句一一对应。替身去掉内嵌，各实现自己的小接口。纯接口层面的改动，行为不变。工作量：中（半天之内，主要在测试替身）。
- **裁定核对**：查了 P2d 的 spec、plan、阶段记录与 re-107、re-108，只有“`DrainStore` 是 `DeliveryStore` 与 `Chains`，放 `chain_ports.go`”的落位说明，没有关于端口宽度的裁定。P2b 阶段记录 `:123` 反而有一条先例：`ForgetStore` 特意留成订阅者自己的小端口，理由就是接口隔离。

### S13-02 五类开关逐字段穿过 12 个源文件

- **位置**：`domain/webhook.go:40-44`、`:62`、`:77-81`、`:108-122`（`Subscribes`）；`domain/payload.go:47-68`（`GoneData`）；`domain/changes.go:46-69`（`rules`）；`app/ports.go:90`、`app/create_webhook.go:16`、`:49`、`app/update_webhook.go:56`；`adapter/postgres/queries/webhooks.sql`（6 条语句）、`queries/deliveries.sql:5`、`:12`；`adapter/postgres/webhooks.go:71-72`、`:85-86`、`:142-143`、`deliveries.go:35-36`、`:53`；`adapter/http/convert.go:17-18`、`:24`、`:32-33`、`:42-43`。切片之外还有 `bootstrap/webhook_renderer.go:27-38`、迁移 `00055` 与 `00058` 的 CHECK、契约的四个 schema、前端的两个表单。
- **现状与证据**：`project`、`issue`、`cycle`、`module`、`issue_comment` 五个布尔在领域类型、写模型、SQL、行的转换、HTTP 的转换里各写一遍。按 `IssueComment` 与 `issue_comment` 出现的行数过：本模块非生成、非测试的源码里有 12 个文件、34 行（其中 `catalog.go` 的 6 行是事件类型名，其余是逐个开关的抄写）。`Subscribes` 的 `switch` 对不认得的类答 false；`GoneData` 对不认得的类走默认分支；适配器的 `webhookOf` 少抄一个字段时那一类恒为 false。领域的测试 `domain/webhook_test.go:170-189` 用手写的五项名单，不从目录推。
- **代价**：下一次加第六类（比如收集箱或页面）时，要改本模块约 12 个文件，再加迁移、契约、渲染分派与前端；其中 `Subscribes` 漏一个分支、或 `webhookOf` 漏一个字段，本模块的测试不会红，结果是那一类事件静悄悄地一个也不投。别的漏改是响的：`rules` 缺一项让写失败，`resource_kind` 的 CHECK 让插入失败，渲染分派缺一项在行上报错。组合测试 `bootstrap/webhook_external_types_test.go` 对每个外部类型各投一次，补上新类型的那一格之后能抓住，但那一格也是手写的。
- **建议**：不必改存储与契约的形状。两步里取便宜的一步即可：给领域加一条守卫测试，遍历目录里出现的每个 `Kind`，断言存在恰好一个开关使 `Subscribes` 为真（把 `webhook_test.go:171` 的手写名单换成从 `ExternalTypes()` 推出的）。若以后真要加类，再考虑领域里用一个“类的集合”的值类型，由适配器在一处与五列互转。工作量：小（守卫测试）。
- **裁定核对**：五类开关是定过的：M8 设计 §3.1（`M8-design.md:56`，“订阅照 Plane 按五类开关”）与 P2b spec（`:97`，把五个开关列为 `domain.Webhook` 的字段）。所以形状本身不当问题报；这里只报扩展时没有守卫的那两处，级别取轻微。

### S13-03 总开关、运行时钟与 `Store` 从两个入口各接一次

- **位置**：`server/internal/modules/webhook/module.go:101-108`（`Provide` 建一个 `Store`）、`:185`（`New` 再建一个）、`:190`、`:193`、`:199`（4 处写死的 `time.Now`）；`module_events.go:15-18`、`:25-29`（`Enqueueing` 带着 `Enabled` 与 `RuntimeNow`）；切片之外的接线在 `bootstrap/app_ports.go:84` 与 `bootstrap/app_modules.go:129`。
- **现状与证据**：`webhook.delivery_enabled` 有四个读者：订阅者从 `Enqueueing.Enabled` 拿，ping、排干、补链从 `Deps.DeliveryEnabled` 拿，两者在 bootstrap 的两个文件里各从配置抄一次。运行时钟同样：订阅者的由 bootstrap 注入（`time.Now`），排干、补链、ping 与限流器的在 `module.go` 里写死成 `time.Now`。`Store` 无状态，建两个没有害处，但 `Deps.Pool` 与 `Provided.store` 是同一件东西的两条路。
- **代价**：收尾的栅栏有一个写在注释里的前提：写者给行定的 `Due` 与收尾在拿到锁之后读的“现在”出自同一只不倒退的钟（`chain_ports.go:45-51`）。今天两处都是 `time.Now`，前提成立；但这靠的是两处接线恰好相同，没有任何东西守着。下一次有人为组合测试给订阅者注入一只可拨的钟，排干仍用墙钟，栅栏就可能把刚写进来的行判成“未到期”而收尾，那一行要等下一次补链，测试表现为偶发的慢。总开关若以后做成可以重载，要找齐四个读者与两个入口。
- **建议**：让模块只收一次：`Deps` 加 `RuntimeNow`，`New` 与 `Subscribers` 都从同一个值取开关与钟（例如 `Provide` 时就把 `Enqueueing` 收进 `Provided`，`New` 接 `Provided`），`module.go` 里不再出现 `time.Now`，`New` 也用 `Provided` 的 `Store`。工作量：小。
- **裁定核对**：P2d spec R13 定了哪些时刻用运行时钟、哪些用业务时钟，§5“v0 之后”一条写了多进程时两只钟不一致的后果；没有关于“由谁注入、注入几次”的裁定。

### S13-04 清理项（合并）

- **位置与现状**：
  1. `app/drain.go:199-208`：`stepFailed` 里记错误的那个短事务自己失败时，只把原来那一步的错还给 River，记录失败的原因（`recorded`）没有进日志也没有包进返回值。两个错不同因时（比如渲染报错之后恰好连不上库），排查只看得到前一个。
  2. `adapter/river/drain_worker.go:48-58`：`switch` 没有兜底，认不得的 `DrainOutcome` 落到 `return nil`，任务算完成；链的令牌留着，要等租约过期由补链重开，每两分钟空转一次。`app/drain.go:93-101` 同理：以后加一种 `Refusal` 而漏了分支，会拿着 nil 的 `release` 走到 `defer` 里 panic。各加一个报错的 `default` 即可。
  3. `app/locks.go:86-90`、`:104-108`、`:162`：`run` 用“这次调用按 slug 命名（`w.id == nil`）”来认“这是创建”，于是数上限、取工作区的 `FOR NO KEY UPDATE` 都挂在这个推断上。下一个按 slug 命名而不是创建的写（比如批量停用）会在工作区满额时被答 `webhook.limit_reached`。给 `write` 加一个明说的字段。另外 `Deps` 这个名字下面挂了 `run`、`read`、`find`、`lock`、`belowLimit`、`view`、`newSecret` 七个方法，它实际是用例共用的一个协作者，不只是依赖的袋子。
  4. `app/enqueue_deliveries.go:72-75`：先 `InsertDeliveries`、后登记提交前的开链。发布若不在写事务里，行已经在连接池上自己提交了，登记才报 `ErrNoCommitHooks`，留下没有链也没有 `wake_at` 的行。组合测试对 23 种外部类型各写一次都通过，说明这些路都在写事务里，今天没有看到触发得了的路（别的发布点我没有逐个核，交 S15）；把登记放到插行之前，没有事务时就什么也不写（开链仍在提交前才跑，栅栏要的先后不变）。
  5. `adapter/http/convert.go:40-46`：`withSecretOf` 把 `gen.Webhook` 的 16 个字段再抄一遍；契约给 Webhook 加字段时这里漏抄不会编译失败，创建与换密钥的回答里那个字段是零值。
  6. `adapter/postgres/chains.go:88-92`、`:271-275`、`:289-293` 三段相同的“行转 `app.Chain`”；批量上限的校验写了三遍（`chains.go:318-323`、`logs.go:79-81`、`purge.go:16-18`）。
  7. 注释里手写的数：`domain/catalog.go:42-44`（“30 of the 33”）、`:78-81`（“23”）、`:92`、`app/enqueue_deliveries.go:14`。目录加一行要同时改这几处文字。
  8. `app/ping.go:49`、`:51` 与 `app/create_webhook.go:46` 直接调 `uuid.NewV7()`，订阅者与排干的 id 却是注入的 `newID`，两种写法并存。
  9. 注释大量引用评审编号与任务号（“re-107 I6”“re-108 m5 ③”“T8's lock sweep”“the whole-branch review's minor 1”，如 `app/chain_ports.go:16-18`、`:45-54`，`app/drain.go:78`、`:129-133`）。规则本身多数写在了注释里，但“为什么”要去 `docs/reviews` 里按编号找；`chain_ports.go` 163 行里注释占 80 行。
- **代价**：都是局部的：排查时少一条线索、漏一个分支时静默、改一处要记得改另一处。
- **建议**：第 1、2、4、5 条各是几行的改动，顺手修；第 3 条随下一个新的写操作一起做；第 6–9 条不急。工作量：小。
- **裁定核对**：第 1 条的行为（“它自己也失败才把原来的错还给 River”）是 P2d spec §2.7 第 5 步写定的，这里只说另一个错没有留痕。第 4 条的先后是 re-107 I6 定的“先插行、后开链”，指的是开链那条语句要在插行之后；登记钩子不是开链，挪它不违反这一条。其余没有相关裁定。

### S13-05 测试的几处可改进

- **位置**：`app/drain_fakes_test.go:178-301`；`adapter/postgres/chain_session_test.go:37-107` 与 `adapter/postgres/webhooks_test.go:26-41`；`adapter/postgres/chains_test.go:69`、`deliveries_test.go:70`、`failures_test.go:24`、`chain_session_test.go:95-107`；`adapter/river/relink_test.go:25-46`、`adapter/river/drain_worker_test.go:109-116`；`domain/catalog_test.go:78`、`:106`。
- **现状与证据**：
  1. `drainWorld` 用约 120 行 Go 把存储的语义又写了一遍：选头的次序、收尾时算 `wake_at`、`Disable` 在什么条件下才写、`EndDeliveries` 留不留 ping，注释里写着“as the store does”。排干的 26 个测试函数（`drain_test.go`、`drain_progress_test.go`、`drain_slice_test.go`）都建在它上面。
  2. `adapter/postgres` 的测试分在内外两个包里，各有一套造 Webhook 的夹具（`fence.hook` 是 13 列的裸 SQL，另一套是 `hook()` 加 `insertHooks` 走 `Store`），另有四个各自拼 SQL、把一行读成字符串来比的辅助函数（`state`、`chainOf`、`row`、`failing`），拼法大同小异。
  3. 有几个测试只是把常量再写一遍：超时 30 秒、队列名 `periodic`、间隔、目录的 30 与 23。
- **代价**：第 1 条：SQL 的语义改了（比如选头的次序、`Disable` 的条件），替身要跟着手改，两者之间没有测试守着相等，只有 bootstrap 的组合测试间接盖住；替身落后时用例测试照绿。第 2 条：给 `webhooks` 加一个 NOT NULL 的列时，本片有 4 处裸 `INSERT INTO webhooks` 要改（bootstrap 另有 3 处，属 S32）。第 3 条：改一个常量要改两处，测试不提供别的信息。
- **建议**：第 1 条不建议推倒，价值在于它让“请求不在事务里发”“三段各自提交”这些次序能被钉住；只建议在替身上方列一张“它照抄的存储规则与对应的适配器测试”的对照，改 SQL 的人知道要来这里。第 2 条把四个读行的辅助并成一个、两套夹具各留一个入口。第 3 条可留可删。工作量：小。
- **裁定核对**：调用序列的断言是 P2d spec 的验收项（A7“调用序列”、A8“订阅者先插行后开链”），有意为之，不作问题报；这里报的是替身与存储之间没有对照、以及夹具的重复。

## 4. 架构与 SOLID

**分层是清楚的。** `domain` 只有规则：地址的规范化、目录与变化的规则、信封、签名、重试的间隔、Webhook 的状态迁移，不碰库也不碰时钟（抖动与 id 都由调用方给）。`app` 是用例与端口；`adapter` 四个各管一样；模块根只做组装。依赖方向没有反过来的：IDNA 的库留在 `adapter/idna`，River 的类型留在 `adapter/river`，`app` 里见不到。

**值得保留的做法：**

- 写模型把“不许写的列”做成了类型上写不出来：`app.Change` 没有密文与指纹，`app.NewSecret` 没有地址与开关（`app/ports.go:83-115`），读的类型里没有密钥，所以没有哪条读能答出密钥。
- 投递的一次尝试分三段，各自提交：复核与选头在一个短的写事务里，渲染在只读快照里，请求不占任何连接，记录与改期又是一个短事务（`app/drain_attempt.go:17-20`）。信封只序列化一次，签的、发的、记的是同一份字节。
- 链的不变式写在一处（`chain_ports.go:11-14`），开链只有三条路，收尾只有一条路；令牌在报到、选头、记录三处各核一次。
- 跨模块靠字符串对上的约定都有守卫：`bootstrap/webhook_rules_complete_test.go` 用反射核导出的生产者给出的每个变化字段都有规则；`bootstrap/webhook_relation_readings_test.go` 核关联类型的另一端读法与 issue 模块一致；契约的 `webhooks:` 根与 `ExternalTypes()` 相等。

**单一职责。** `Drain` 一个类型、两个文件 509 行、`DrainDeps` 19 个字段，管着取位、时间片、复核、渲染、发送、记录、改期与行上的错。它们是一条链的一步里连着的几段，拆开要跨段传 `verdict` 与 `posting`，不建议为拆而拆；真要减负，可以把“这一行该怎么了结”（`judge`、`settle`）与“怎么跑”（`slice`、`turn`、`stepFailed`）分成两个类型。`Deps.run`（`locks.go:69-112`）把查找、授权、拒绝、规范化、数上限、解析地址、取锁、再授权、再数串在一起，用 `write` 里的三个字段调分支，见 S13-04 第 3 条。`NewEnqueueDeliveries` 一个 50 行的闭包（复杂度 33），可以把“外部事件 × 开着的 Webhook → 待投行”抽成一个纯函数。

**开闭。** 加一种内部事件映射到已有的外部类型，只在 `domain/catalog.go` 加一行（至多加一个读法），`InternalTypes()` 与订阅的类型由目录推出，守卫是 `catalog_test.go` 的计数与 bootstrap 的契约测试，这一头是好的。给已有的“更新”事件加一个变化字段，在 `domain/changes.go` 的 `rules` 加一项；漏了的后果是那一类写在整个实例上失败（映射在查 Webhook 之前），导出的生产者有反射守卫，未导出的（排序、提及、评论、关联、链接、附件）只靠组合测试，这一条已登记在 P2c 阶段记录 §7 第 9 条，不重复报。加一类开关见 S13-02。

**接口隔离。** `Chains` 见 S13-01。`app.Deps` 十个字段给八个用例共用，读的用例拿到了用不着的 `HostNames`、`Addresses`，这是全仓库的写法，交横切的 S16 一并看。

**依赖倒置。** `Renderer`、`Poster`、`Addresses`、`Sealer`、`Workspaces` 都由本模块声明、bootstrap 转换，方向是对的。隐性的耦合有两处，都有守卫：`domain/changes.go` 的 `relation`、`link`、`attachment` 按字段名（`relation_type`、`issue`、`related_issue`、`url`）去读 issue 与 asset 模块发布的事件；`otherEndReads` 抄了一份 issue 的关联反向表。

**过度设计。** 没有找到只转发的层或为将来留的钩子。`HostNames` 是为一个纯函数设的端口（`module.go:235-239` 再用一个空结构把函数包成方法），可以直接是 `Deps` 里的一个函数字段；这是因为 archtest 不许 `app` 引第三方库，代价很小，不报。

## 5. 测试

**总体是好的，且覆盖到了难测的地方。**

- `adapter/postgres` 的两连接测试（`chain_fence_test.go`、`chain_takeover_test.go`，夹具在 `chain_session_test.go`）不靠睡眠：次序是强制的，“它在等锁”从 `pg_stat_activity` 与 `pg_blocking_pids` 读出，“它不等”用 `lock_timeout` 证。栅栏的三个方向、开链只开一次、写与写、提交前一次按 id 开链、回滚不开链都各有一格。这是这一片最有价值的测试。
- `app` 的排干测试除了逐条的行为，还有性质式的一条：`TestEveryStepMakesProgress` 对 14 种状态反复走步，断言不会连着三步没有进展。
- 用例测试对拒绝的次序逐格核（404、403、422、409 各在哪一步之前），对“什么也没写”有统一的 `wroteNothing`。
- `adapter/http` 的 `TestMain` 经 `apitest.Main` 要求契约里声明的每个问题码都有测试答到。

**风格上的取舍，知道即可。** 用例测试靠两个大替身（`world`、`drainWorld`）把每次端口调用记成一行字符串，再与期望的整个序列全等比较（`wantCalls`、`wantDrainCalls` 在 `app` 下二十多处）。这是在测调用次序，重排两个互不相干的读会让测试红。不过期望序列是由几个共用的片段（`drainRecheck`、`drainIdle`、`drainDelivered`）拼出来的，我数过把“先读 Webhook、后选头”对调要改的地方约 6 处，改动面是收住的；而“请求不在事务里发”“三段各自提交”本身就是要守的行为。所以不作问题报，只在 S13-05 提了替身与存储语义之间缺一张对照。

**可改进的**见 S13-05。另有两点小的：断言常把四五个条件并在一个 `if` 里、只给一句话的失败信息（如 `drain_test.go:113`、`:188-189`），红的时候要对着打印的值自己找是哪一个；`map[bool]error{true: errDrainFailed}[r == bad]` 这类写法（`drain_progress_test.go:88`、`:122`）省了三行，但要想一下才读得懂。

**没有发现**空转的断言、睡眠等待（唯一一处 `time.Sleep` 是 `chain_session_test.go:222` 轮询 `pg_stat_activity` 的 5 毫秒间隔）或互相依赖的测试。关键路径上没有发现缺口；模块根的接线由 bootstrap 的组合测试盖，属 S32。

## 6. 核过、没有问题的

重点怀疑过而排除的，写明理由，免得以后重复查。

1. **收尾与写之间会不会留下孤行。** 推了三种先后：写先插行（外键的检查持着 Webhook 行的 `FOR KEY SHARE`），收尾的 `FOR UPDATE` 等它提交，之后那条语句看得见行，链留着；收尾先拿到锁，写的插入等它提交，写在提交前开链时看到没有链而开；补链刚开了链、写还没提交，新任务选不到头就去收尾，同样等写提交。写回滚时行与开链一起没有。都不留没有链也没有 `wake_at` 的行。`chain_fence_test.go` 各有一格。
2. **写在提交前把自己的 `KEY SHARE` 升成 `NO KEY UPDATE` 时，前面排着一个等 `FOR UPDATE` 的（管理写或收尾），会不会死锁。** 不会：PostgreSQL 的 `heap_lock_tuple` 对“当前事务是唯一持锁者”与“只有 `KEY SHARE` 的持有者”都不睡眠、不取元组的重量级锁。开链只锁 `chain_id IS NULL` 的行，收尾只锁带着自己令牌的行，两者碰不到同一行的同一状态。
3. **长寿的排干任务会不会把 River 的计数撑爆。** 不会：River 0.47 的 snooze 把 `attempt` 减回去、把次数记在 `metadata.snoozes`（`job_executor.go:394-419`），`attempted_by` 有上限。累计出错 25 次被丢弃之后由租约接上。
4. **管理员的写与投递的系统写会不会互相盖掉。** 不会：管理写从读到写一直持着这一行的 `FOR UPDATE`，系统写（计失败、清失败、三种停用、报到）都是单条 UPDATE，要么等它、要么被它等。逐条对过 `webhooks_failing_since_check`、`webhooks_active_reason_check`、`webhooks_chain_check`、`webhooks_wake_at_check`，没有哪条路写得出违约的组合。
5. **排干会不会原地打转。** `judge` 的每个分支要么结束至少一行、要么停用成功、要么是“停用没写上且 Webhook 开着”（事实刚被别人改了，下一轮重读）；最后这一种不会连着发生，因为条件就是同一事务里刚读到的值。`TestEveryStepMakesProgress` 也守着。
6. **接收端的回答会不会让记录写不进去。** 回答体先取前 4096 字节，NUL 与非法序列换成 U+FFFD，再按字符边界截回 4096 字节以内；请求体是自己序列化的 JSON，截到 65536 字节；与 `webhook_logs` 的 CHECK 逐条对得上。
7. **地址规范化能不能被绕过。** 存下的地址是由校验过的几段重新拼的，不是原文：带用户信息、片段、区域、主机里的百分号转义的都被拒；写成十进制或简写的“像 IP 的主机名”会按主机名存下，但放行与拨号都按解析出的地址判，由 `platform/outbound` 挡。路径与查询只许 RFC 3986 的字符与完整的转义，`net/http` 发出去时不会改写。
8. **密钥会不会漏。** 密钥只在创建与换密钥的回答里出现一次；库里只有封存的密文，附加数据是 Webhook 的 id；排干把解开的密钥只放在内存里的 `addressee`，不进日志；投递记录里只有签名（HMAC 的结果），由它推不回密钥。
9. **投递那一刻的复核够不够。** 每次尝试都在事务里以所有者的身份重判 `webhook.write`，不可见与被拒都停用；账户被停用时它的成员关系随之结束（`workspace/deactivator.go`），下一次尝试即被判为不可见。渲染以复核时读到的所有者为读者，`shared.Rendering` 的零值是“看不见”，看不见的不发也不记。记录的归属是渲染所用的那位，之后不再重读。
10. **投递记录谁能读。** 先判 `webhook.read`（工作区管理员），再只取 `owner_id` 是调用者的行；已删的 Webhook 是 404；被接管之后新所有者读不到旧所有者的行。
11. **换地址时即使没变也要重新解析，会不会让“关掉一个已经解析不了的 Webhook”做不成。** 不会：前端只在地址变了时才带 `url`（`web/apps/web/core/components/web-hooks/detail/webhook-edit-form.tsx:45`）。
12. **已有裁定、不重复报的**：到期的链多到一轮超过租约时活着的任务也被收回（P2d spec R12 的已知限制，re-108 m2）；ping 的行上的错不退避、错出在 POST 之后时接收端至多收到 10 次同一个投递（R12）；一行错 10 次即放弃、页面上没有记录（R12，re-108 m6）；没有规则的变化字段让写失败（P2c 阶段记录 §7 第 9 条）；`changes` 严格解码、旧版本读不了新字段（P2d 阶段记录 §7 第 7、8 条）；渲染之后以池上的一条 `Finish` 结束、不核令牌（同上第 7 条）；`url_unresolvable` 与 `url_not_allowed` 分开答，管理员能由此分辨一个内网名字存不存在（M8 设计 §3.5，为了让拼错的名字看得出来）；换了实例的签名密钥之后所有 Webhook 的密钥不可用、待投行随停用结束（M8 设计 §3.4）。

## 7. 复核

复核者没有看过审查过程，只拿到上面的记录与发现清单。本片没有“阻塞”与“重要”；“一般”只有 S13-01 一条，核了。准则要抽核至少三条“一般”，本片只有这一条，照实记。四条“轻微”（S13-02 至 S13-05）按规矩不核。

**读过的**：为核 S13-01 要数 `Chains` 的每个方法由谁调、由谁实现，读了 `app` 的 `chain_ports.go`、`ports.go:165-208`、`drain.go`、`drain_attempt.go`、`relink.go`、`enqueue_deliveries.go`、`ping.go`、`locks.go`、`limiter.go`、`views.go`、`forget_deleted_workspace.go`、`list_deliveries.go` 与建、改、删、换密钥四个用例，`adapter/postgres` 的 `chains.go`、`deliveries.go`、`store.go` 与六个 SQL 文件，`adapter/river` 四个文件，`adapter/http` 四个文件，`domain` 的 `webhook.go:30-144`、`url.go`、`signature.go`、`secret.go`，模块根的 `module.go:60-239` 与 `module_events.go`，四个替身的定义与方法清单；切片之外读了 `platform/postgres/tx.go:55-228`、`bootstrap/events.go:1-140`、迁移 `00055`–`00058` 的 Up 段。源码里没有读的：`domain` 的 `catalog.go`、`changes.go`、`payload.go`、`retry.go`、`errors.go`、`actions.go`，`app` 的 `get_webhook.go`、`list_webhooks.go` 与 `ports.go` 的其余部分，`adapter/postgres` 的 `webhooks.go`、`logs.go`、`purge.go`、`forget.go`，`adapter/idna`。

**跑过的**（不要数据库；探针在 `.superpowers/sdd/final-reviews-1224/tmp/S13/`，以 `verify_` 开头，经 `-overlay` 进包，没有落进源码树）：

- `GOPROXY=off go test -short -p 2 -overlay …/tmp/S13/overlay.json -run TestVerifyS1301NilEmbeddedChains -v ./internal/modules/webhook/app`：通过。探针把 `relinkWorld`、`drainWorld`、`chained`、`pings` 各赋给一个 `app.Chains` 变量（编得过），再各调一个它的用例不用的方法，四个都 panic，信息都是 `runtime error: invalid memory address or nil pointer dereference`。
- 没跑：`adapter/postgres` 与 `bootstrap` 的测试（要数据库）。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S13-01 | 成立 | 一般 | 跑 | 15 个方法与 2、2、3、9 的分法逐个数过，都对；四个替身内嵌 nil 接口、漏实现时是空指针 panic，探针重现了；没有免去它的裁定，总体设计 §6.1 反而要求端口小、由使用方定义。代价是真的，但小：不多改一处，只是漏改时从编译错误变成测试里的 panic |
| S13-02 | 未核 | 轻微 | — | 轻微不核 |
| S13-03 | 未核 | 轻微 | — | 轻微不核 |
| S13-04 | 未核 | 轻微 | — | 轻微不核 |
| S13-05 | 未核 | 轻微 | — | 轻微不核 |

### S13-01 成立，一般

- **事实都对上了。**
  - `Chains` 是 15 个方法（`app/chain_ports.go:15-68`）；`DrainStore` 是它加 `DeliveryStore` 的 5 个，共 20 个（`:134-137`、`app/ports.go:179-208`）。
  - 逐个方法 grep 了非测试的调用点：订阅者只调 `InsertDeliveries`、`StartChains`（`app/enqueue_deliveries.go:72`、`:31`）；ping 只调 `EnqueuePing`、`StartChains`（`app/ping.go:51`、`:55`）；补链只调 `ReclaimChains`、`WakeChains`、`DropDeliveries`（`app/relink.go:51`、`:56`、`:80`）；排干调其余 9 个（`app/drain.go:84`、`:108`、`:118`、`:176`、`:200`，`app/drain_attempt.go:65`、`:73`、`:113`、`:233`、`:271`）。只有 `StartChains` 被两家用。
  - 四个替身的第一个字段都是 `app.Chains`（`app/drain_fakes_test.go:64`、`app/enqueue_deliveries_test.go:38`、`app/ping_fakes_test.go:35`、`app/relink_test.go:29`），各自实现的恰好是它的用例调的那几个，一个不多。
  - `Store.Disable` 按 `reason` 分到两条语句，别的 `reason` 走 `default` 报错（`adapter/postgres/deliveries.go:69-76`）；`DisableForBacklog` 写的是 `webhooks`（`queries/chains.sql:172-178`），却在 `Chains` 里。
- **试着推翻的三处，都没推翻。**
  - 有没有裁定：P2d 的 plan（`docs/v0/M8-open-release/plans/P2d-webhook-scheduling.md:168`）把这 15 个方法列为 T5 的产出，spec（`docs/v0/M8-open-release/specs/P2d-webhook-scheduling.md:120`）写 `DrainStore` 是 `DeliveryStore` 与 `Chains`。这两处是落位，没有讲为什么放在一个端口里，也没有人就宽度做过取舍。`docs/v0/v0-design.md:364` 的要求正相反（“接口要小，由使用方定义，只包含使用方真正需要的方法”），P2b 阶段记录（`docs/v0/M8-open-release/reviews/P2b-webhook-management-review.md:123`）有照它拆小的先例。在 `docs/v0/M8-open-release` 与 `docs/reviews` 的 re-105 至 re-109 里搜“内嵌”“过宽”“拆端口”，没有相关的话。
  - 代价是不是真的：照“给排干加一个对链的操作”数了一遍。今天要动 5 处：`chain_ports.go`、`chains.sql`（连同生成的代码）、`chains.go`、排干的调用点、`drainWorld`。拆开之后还是这 5 处。所以它**不让人多改一处**；差别只在最后一处漏了的时候：今天编得过，测试里 panic；拆开之后编不过。panic 带着调用栈，是响的，不会静悄悄地过。审查者写的后果没有夸大，但分量就是这么多。
  - 内嵌是不是不得已：不是。四个替身各自已经实现了自己那一组的全部方法，拆开之后删掉四行内嵌即可，不用补任何方法。
- **一处补正，不影响结论。** “加第五种停用原因时两种先例都有”，实际是三种：`Disable` 里按 `reason` 分的两种、单独的 `DisableForBacklog`、以及 `RecordFailure` 在同一条语句里顺带停用的 `failures`（`queries/deliveries.sql:40-46`）。
- **改法的工作量**：数了要动的文件。源码 8 个（`chain_ports.go`、`ports.go`、`enqueue_deliveries.go`、`ping.go`、`relink.go`、`drain_attempt.go` 的两个调用点、`adapter/postgres` 的 `store.go` 与 `deliveries.go`），测试是四个替身加 `deliveries_test.go` 里两处 `Disable` 的调用。“中、半天之内”是合适的；只拆端口、不动 `Disable` 的话是小。
- **级别**：一般，照旧。没有行为上的风险，不到“重要”。不压成“轻微”的理由有两条：它字面上违反总体设计 §6.1 的接口隔离；类型上分不出哪个用例能对链做什么。它是局部的结构问题，改动小、行为不变，正合“一般”的定义。

### 顺带看过的，不作结论

- S13-04 第 4 条（先插行、后登记提交前的开链）是“轻微”，没有核。只记一个读到的事实，供接手的人用：事务只由 `WithinTx` 放进 context（`platform/postgres/tx.go:137`），凡不是只读快照的事务都带着提交前钩子的表（`:139-142`）。所以孤行只可能出在“发布时根本没有事务”的路上；各模块的发布点我没有逐个查。

### 补充发现

没有。为核 S13-01 读上面那些文件时，没有撞见审查者漏掉的“重要”或“阻塞”。这不是又一轮审查：没读的文件与没跑的测试见上。
