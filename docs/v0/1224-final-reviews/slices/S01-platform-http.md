# S01 平台：HTTP、配置、共享内核

## 1. 范围与读法

- **源码**：清单的 59 个文件、5876 行全读（`cmd/nerve` 4、`configs` 4、`platform/apidoc`、`buildinfo`、`clock`、`config` 9、`gate`、`httpserver` 14（含 `bodyshape` 4）、`logging`、`ratelimit`、`webui` 4、`shared` 18）。
- **测试**：86 个文件、11445 行，先看了全部清单与测试名，读了约 4000 行（约 35%）：
  - `httpserver`：`middleware_test.go`、`apierrors_test.go`、`contract_test.go`、`path_redirect_test.go` 全读；`api_test.go` 的夹具（1–200）、`api_auth_test.go` 的并发一格、`clientip_test.go` 1–130、`server_test.go` 60–205；`bodyshape` 的 `bodyshape_test.go` 60–155、`cost_test.go` 60–163。
  - `apitest`（测试支撑包）：`apitest.go`、`problems.go`、`issue_shapes_test.go`、`issue_link_shapes_test.go` 全读；`operations.go` 1–80、`operations_test.go` 60–146、`main_callers_test.go` 1–100、`rules_test.go` 1–120 与 `closedObject` 一段。
  - `config`：`config_test.go`、`auto_archive_test.go`、`freeze_test.go`、`duration_budget_test.go` 全读；`validate_test.go` 1–80、180–230；`load_fixture_test.go` 1–60；`configs/reference_test.go` 全读、`embed_test.go` 1–60、`config.test.yaml` 全读。
  - 其余：`gate_test.go` 约 250 行、`keys_test.go` 一格、`ratelimit_test.go` 约 110 行、`webui/handler_test.go` 1–80、`cmd/nerve/main_test.go` 全读、`shared` 的 `email_test.go`、`link_test.go`、`each_project_test.go` 各前 50–60 行。
  - 没读：`cmd/nerve` 的 `users_test.go`、`workspaces_test.go`；`config` 的 `load_test.go`、`files*_test.go`、`webhook_test.go`、`outbound_test.go`、`purge_test.go`、`instance_test.go`、`jobs_test.go`、`clock_test.go`；`apitest` 的 `rules_cases_test.go`、`bodycases*.go`；`shared` 其余测试；`webui` 的 CSP 测试。这些只看了测试名。
- **走出切片看的**：`bootstrap/app.go`、`app_serve.go`、`gate.go`、`settings.go`（接线与谁在调）；`asset` 的 `module.go`、`adapter/http/transfer.go`、`adapter/s3/config.go`、`adapter/local/store.go`、`app/complete_storage.go`（S01-01、S01-02 的另一半）；`platform/postgres/migrator.go` 与 goose v3.28.0 的 `Provider.initialize`、`hasPending`（`/readyz`）；`tools/go-test-shard.sh`、`Makefile` 的 `test`。
- **静态扫描**：`findings.tsv` 里本片约 110 条，多是 `noctx`、`prealloc`、`gocognit`、`funlen`，逐条看过，没有一条单独成为发现；`clones.txt` 里没有本片的路径（14 行以上的拷贝为零）。
- **跑过的**：一次探针，`go test -short -p 2 -overlay … -run TestProbe ./internal/platform/httpserver`，文件在 `.superpowers/sdd/final-reviews-1224/tmp/S01/`（两格：先 `Flush` 再 panic；超过上限的请求体经包了一层的 writer 之后连接是否关闭）。结果见 S01-03 与第 6 节。没有跑别的测试。

## 2. 结论

这一片是全仓最成熟的部分：`httpserver`、`ratelimit`、`gate`、`bodyshape`、`config` 的加载都经过几轮对抗式评审，中间件次序、恐慌恢复、超时、请求体上限、可信代理、限流的全有或全无与退回、秘密不进日志，逐项都有测试守着，我没有找到阻塞或重要级的问题。最值得处理的两件事都是“一般”：一是文件存储的配置规则散在 `platform/config`、`webui` 与 `asset` 三处并互相借用（S01-01），改一个上限要动五六处；二是错误到 problem 的那“一条路”对 5xx 的 `ProblemError` 不记日志（S01-02），写闸门排满、等锁超时、存储不可用在日志里只剩访问日志的一个 `503`。`shared` 仍然是共享内核而不是杂物间：18 个文件每一个都被两个以上模块用到、只依赖标准库且有 archtest 守着，只是包注释没有跟上内容。在这一片上可以放心继续迭代。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S01-01 | 一般 | 架构 | 高 | 文件存储配置的规则与上限散在 `platform/config`、`webui`、`asset` 三处并互相借用，改一个上限要动五六处 |
| S01-02 | 一般 | 缺陷 | 高 | `APIErrors.Write` 对状态 ≥500 的 `ProblemError` 不记日志，503 的原因在日志里查不到 |
| S01-03 | 轻微 | 缺陷 | 高 | `statusRecorder` 看不到经 `http.ResponseController` 的 `Flush`：先 flush 再 panic 或出错，会得到 200 加一段 problem 体（今天没有触发者） |
| S01-04 | 轻微 | 清理 | 高 | `shared` 的包注释只列了早期的几样，半数文件没有提到，也没有写明什么能放进来 |
| S01-05 | 轻微 | 测试 | 高 | 测试的几处小问题：平台的测试支撑包里放着 issue 的契约形状断言；`config` 的测试按阶段同形拷贝；两处靠墙钟或先占后放端口 |
| S01-06 | 轻微 | 清理 | 高 | `config` 校验里四段逐字重复、五处“292 年溢出”检查、`purge_after` 没有下限，以及几处过密的单行条件 |
| S01-07 | 轻微 | 缺陷 | 中 | `nerve migrate down` 在 prod 档没有任何护栏，一条命令连数据删掉最近一个迁移建的表（已有裁定：开发用，README 点名） |
| S01-08 | 轻微 | 性能 | 低 | 两处运维硬化：`/readyz` 不限流且每次两趟数据库；`idleTimeout` 2 分钟恰等于 Caddy 上游 keepalive 的默认值 |

### S01-01 文件存储配置的规则与上限散在三处并互相借用

- **位置**：
  - `server/internal/platform/config/files.go:34`（`maxFileSize`）、`:38-65`（`TransferBudget`、`fileTransferBudget`）、`:67-117`（`validate`）
  - `server/internal/platform/config/files_s3.go:53-71`（导出的 `ValidateCredentials`、`Validate`）、`:99-131`（`validS3Endpoint`）
  - `server/internal/platform/webui/options.go:17-58`（存储 origin 的第二份校验）
  - 切片之外：`server/internal/modules/asset/domain/storage.go:16`、`asset/module.go:18,52`、`asset/adapter/http/transfer.go:43,65-68`、`asset/adapter/s3/config.go:19-25`、`asset/adapter/local/store.go:42`、`asset/app/prepare.go:13`
- **现状与证据**：
  - 别的模块拿到的都是 bootstrap 收窄之后的值（例如 `bootstrap/app_serve.go:69-76` 给 instance 的 `FileSizeLimit`）；只有 asset 直接把 `config.FilesConfig` 当 `Deps`（`asset/module.go:18`），是唯一导入 `platform/config` 的模块（三个文件）。
  - 运行期的业务规则放在配置包里：每次传输的预算 `grace + ceil(size / rate)` 是 `FilesConfig.TransferBudget`（`files.go:38-54`），asset 的 `app` 声明一个端口 `TransferBudget(int64)`，由配置结构体自己满足。
  - 反方向也借：S3 适配器把自己的 `Config` 再装回 `config.S3FilesConfig` 去调它的 `Validate()`（`s3/config.go:24-25`），于是桶名、端点、前缀的规则住在平台的配置包里，适配器靠它。
  - 同一条上限各写一遍：单文件 100 MiB 在 `files.go:34`、`files.go:85` 的消息里的字面量 `104857600`、`asset/domain/storage.go:16`；传输空闲 ≤ 1 分钟与并发 1–256 在 `files.go:104,113` 与 `transfer.go:68`；`operation_timeout` 1–10 秒在 `files.go:73` 与 `s3/config.go:19`；本地根目录非空、无 NUL 在 `files.go:89` 与 `local/store.go:42`；速率与宽限的范围在 `files.go:57` 与 `files.go:98-103`。
  - 存储 origin 的形状有两份近似的实现：`files_s3.go:99-131` 与 `webui/options.go:17-58`，而且已经走散了三处：前者拒绝最后一段全是数字或 `0x…` 的主机名、后者不拒；前者先去尾点再量 253、后者先量再去；前者容许路径 `/`、后者要求与 `scheme://host` 全等。
- **代价**：下一次要把单文件上限调到 1 GiB，或允许 IPv6 字面量的 S3 端点，要改 5–6 处（两个包加一个模块），漏一处的结果是启动时在第二道校验上以另一句话失败（例如 `web storage origin must be one exact HTTP(S) DNS or IPv4 origin`），或者上限在某一层静默不生效。配置包也因此要随 asset 的业务规则而改。
- **建议**（中）：定一个方向并只留一份。较小的改法：范围常量只在 `platform/config` 导出一份（模块导入平台是允许的），asset 的构造函数不再重写范围，只调一次导出的校验；`TransferBudget` 的算式搬到 `asset/domain`（参数是三个数），bootstrap 把 `SizeLimit`、速率、宽限、上限收窄之后交进去；`webui.Options.validate` 与 `validS3Endpoint` 合成一个函数（放 `config` 导出，或让 webui 只收已经校验过的 origin 类型）。
- **裁定核对**：查了 `docs/v0/M5-files/`（设计与 `handoffs/M2-closeout.md`、`M0-hardening-http-timeouts.md`）、M8 设计 §8.3，没有关于“配置规则放哪一层”的裁定；`files_s3.go:63-64` 的注释说明了让适配器复用校验是有意的，但没有涉及重复的上限。

### S01-02 `APIErrors.Write` 对状态 ≥500 的 `ProblemError` 不记日志

- **位置**：`server/internal/platform/httpserver/apierrors.go:167-178`（`ProblemError` 一支）、`:200-216`（`problemOf`）；`server/internal/shared/error.go:70-90`（零值 `Kind` 的状态是 500）、`:150-152`（`ServerBusy`）。原因被丢掉的地方在切片之外：`server/internal/bootstrap/gate.go:44-46,64-66`、`server/internal/modules/asset/app/complete_storage.go:91-92`。
- **现状与证据**：`Write` 是“从错误到 problem 的唯一一条路”。它的四支里只有最后一支（不是 `ProblemError`）记 ERROR；`ProblemError` 一支不论状态都只写回答。于是：
  - 写闸门排满或等到 `max_wait`、事务等锁到 `write_lock_timeout`（55P03），在 `bootstrap/gate.go` 里换成 `shared.ServerBusy`，原来的错误（`ErrFull`、`ErrTimeout`、PostgreSQL 的错误）不包进去也不记；`platform/postgres` 没有任何日志。
  - `asset.storage_unavailable`、`asset.busy`（`asset/domain/asset.go:109,112`）同样是 503 的 `shared.Error`，`complete_storage.go:91-92` 的 `default` 一支把存储的原始错误直接换掉。
  - 只有 argon2 的名额等待自己记了一条 INFO（`identity/adapter/argon2/hasher.go:158`）。
  - 另外，一个忘了填 `Kind` 的 `*shared.Error`（`Kind.status()` 落到 500）会以 `code: ""`、带着自己的 `Detail` 回给客户端，同样没有日志；今天的代码里没有这样的构造，是这条路没有兜底。
- **触发条件与后果**：一个热的项目上写被 503 `server_busy` 拒掉，或 S3 不可用。日志里只有访问日志的一行 `status=503` 加路径：分不清是闸门排满、闸门等待超时还是等锁超时，也看不到存储报的是什么错。`issue.write_gate.per_project`、`max_queue`、`max_wait` 与 `write_lock_timeout` 四个可调项因此没有任何依据可调；存储故障要到对象存储那一侧去找原因。对比：平台自己的 429 记了是哪个桶（`limit.go:40-44`）。
- **建议**（小）：`Write` 在 `p.Status >= 500` 时记一条 WARN（`request_id`、方法、路径、`code`、整条错误链 `err`），并且 500 不回 `Detail`；产生处把原因包进去而不是丢掉（`fmt.Errorf("%w: %w", shared.ServerBusy(…), cause)`，`errors.As` 仍然找得到 `*shared.Error`），这一半属于 S03 与 S12。
- **裁定核对**：M2 设计 3.11（“一条路”）、8.4（限流的日志）、`docs/v0/M8-open-release/handoffs/M4-closeout.md:106-108`（闸门与锁超时答 503、耗尽请求期限答 500）都没有说 503 记不记；M2 P2 spec `:180` 只写了“哈希器忙原样返回”。没有相关裁定。

### S01-03 `statusRecorder` 看不到经 `http.ResponseController` 的 `Flush`

- **位置**：`server/internal/platform/httpserver/middleware.go:121-135`（恐慌恢复靠 `rec.status` 判断是否已开始）、`:183-206`（`statusRecorder` 只有 `WriteHeader`、`Write`、`Unwrap`）；`server/internal/platform/httpserver/apierrors.go:163-166,222-233`（`responseStarted`）。
- **现状与证据**：`ResponseController.Flush` 经 `Unwrap` 直接到底层的 writer，底层这时已经把 200 的头发出去，而记录器的 `status` 还是 0。探针（第 1 节）里 handler 先 `Flush` 再 panic，客户端收到的是 `status=200`、没有 `Content-Type`、体是 `{"status":500,"code":"internal_error",…}`，服务端日志多一条 `superfluous response.WriteHeader`。`APIErrors.Write` 的“已开始就中断连接”同样靠这个记录器。
- **触发条件与后果**：handler 在写任何字节之前经 `ResponseController` flush，之后 panic 或把错误交给 `Write`。今天没有这样的 handler（全仓 `grep` 不到 HTTP 路径上的 `Flush`，asset 的传输只用控制器设期限），访问日志与调用日志此时也会把这次请求记成 500 而线上是 200。下一次有人加流式的回答（导出、SSE）就会踩到。
- **建议**（小）：给 `statusRecorder` 加 `FlushError() error`：`status` 为 0 时记成 200，再经 `http.NewResponseController(s.ResponseWriter).Flush()` 往下；加一格“先 flush 再 panic 是中断连接”的测试。
- **裁定核对**：M0 P2 spec `:273`（已开始写出则 `panic(http.ErrAbortHandler)`）、M2 设计 3.11；没有关于 flush 的说法。

### S01-04 `shared` 的包注释与内容脱节，没有写明收纳规则

- **位置**：`server/internal/shared/error.go:1-12`（包注释）；注释没有提到的：`cursor.go`、`page.go`、`date.go`、`events.go`、`each_project.go`、`list_settings.go`、`logo.go`、`rendering.go`、`text.go`。
- **现状与证据**：包注释说它是“the few values that cross module boundaries”，列了 `Error`、`Actor`、`TxManager`、`Authorizer`、邮箱、名字里的网址、时区与链接。实际 18 个文件里有 9 个它没提。逐个核过谁在用（非测试代码）：`EachProject` 是 issue 与 planning；`ListFilters` 等是 issue、project、planning、navigation；`Rendering` 是 issue、planning、project、webhook 加 bootstrap；`LogoProps` 是 project 与 navigation；游标与页大小是六个模块。所以没有只有一个模块用的东西，也没有依赖标准库之外的东西（archtest 守着）。但里面已经有三类：内核的契约、各模块必须一致的取值规则、以及某一个特性在模块之间传的形状（`list_settings.go`、`rendering.go`）与一个带流程的函数（`each_project.go`）。
- **代价**：下一个“两个模块都要用”的类型没有写明的标准可对照，默认就是放进来；每放一样，全部模块重新编译，评审也难判断该不该放。今天还不重，所以只是清理项。
- **建议**（小）：把包注释改成按文件的索引，并写下三条准入：两个以上模块使用、只依赖标准库、是值或纯规则（`EachProject` 作为唯一的例外点名，或搬到用它的任务一侧）。特性形状的两个文件在注释里点明“属于哪个特性、由谁定义”。
- **裁定核对**：M2 设计 3.3、M3 设计 3.4 与 3.13、M6 设计 3.2 各自批准了当时放进来的东西；没有总的准入规则。

### S01-05 测试的几处小问题

- **位置**：
  - `server/internal/platform/httpserver/apitest/issue_shapes_test.go:14-107`、`issue_link_shapes_test.go:5-26`
  - `server/internal/platform/config/auto_archive_test.go:10-27` 与 `freeze_test.go:11-28`；`load_fixture_test.go:14` 起的 `testBase`
  - `server/internal/platform/gate/keys_test.go:101-116`；`server/cmd/nerve/main_test.go:100-105,172-177`
- **现状与证据**：
  - `apitest` 是平台的契约测试支撑包，里面却有两份针对 issue 模块 schema 的断言（`IssueDetail` 等于 `Issue` 加三个字段、`IntakeIssue`、`LinkMetadata.error` 的枚举）；它们放在这里只因为要读没有导出的 `c.doc`。
  - `config` 的测试按“哪个阶段加的键”各建一份：`auto_archive_test.go` 与 `freeze_test.go` 除了键名逐行相同；`testBase` 是 `config.yaml` 的手抄副本。加一个键要动结构体、`LogValue`、`validate`、`config.yaml`、`testBase`、`validConfig()` 六处（前四处有 `configs/reference_test.go` 守着，后两处漏了也会红）。
  - `TestACallerWaitsMaxWaitInAll` 用真实的 1 秒等待并要求结果落在 375 毫秒的窗里；`TestServeUntilCancelled` 与 `TestHealthcheckNotReady` 先监听 `:0` 取端口、关掉、再让 nerve 去占，而 `server.addr_file` 正是为免这种竞争加的。
- **代价**：改 Issue 的 schema 时红在平台包而不是 issue 或契约一侧；每加一个周期键多一份拷贝的测试文件；两处在慢的 runner 上有偶发失败的余地（没有见到实际失败的记录）。
- **建议**（小）：`apitest` 导出一个按名字取 schema 的只读访问器，把三格挪到 issue 的 `adapter/http` 测试或契约规则里；周期键的校验改成一张表（键、下限、环境变量）；闸门那一格用 `testing/synctest`（Go 1.27 可用）；`main_test.go` 改用 `NERVE_SERVER__ADDR=127.0.0.1:0` 加 `addr_file`。
- **裁定核对**：`docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md` 与各阶段记录的“遗留”里没有这几处。

### S01-06 `config` 校验的重复、不一致与过密的条件行

- **位置**：`server/internal/platform/config/validate.go:169-231`（`cleanup`、`planning`、`notification`、`navigation`、`issue` 五段），其中 `:186,195,207,216,228` 的 `> math.MaxInt64-5*time.Second`，`:170` 的 `purge_after`；`files_s3.go:90,93,101-102`；`load.go:275`；`server/internal/platform/webui/options.go:23`。
- **现状与证据**：`delete_batch` 与 `delete_budget` 的两条检查在四个模块的段里逐字重复，只差键名；预算的上限写成“留出 5 秒不溢出”，等于接受 292 年的预算，而 `files.*` 的同类键都有具体的上下限；`audit.retention` 与 `webhook.log_retention` 有 1 小时的下限，`cleanup.purge_after`（软删除的数据留多久）却只要求大于 0。`files_s3.go:101-102`、`options.go:23` 这样的条件一行有十个左右的子句（扫描报圈复杂度 21 与认知复杂度 25）。
- **代价**：加第五个按批删除的模块又是一段拷贝；`NERVE_CLEANUP__PURGE_AFTER=1s` 会被接受，下一次清理即物理删除全部软删除的行。
- **建议**（小）：抽一个 `validateBatchAndBudget(prefix, batch, budget, fail)`，预算给一个具体的上限（例如 1 小时）；`purge_after` 照两个日志保留期给下限；长条件拆成几个带名字的判断。
- **裁定核对**：M8 P2c spec §2.7（任务期限是预算加 5 秒）解释了溢出检查的来历；`purge_after` 的下限在 `docs/v0` 里没有查到裁定。

### S01-07 `nerve migrate down` 在 prod 档没有护栏

- **位置**：`server/cmd/nerve/commands.go:95-99`。
- **现状与证据**：`migrate down` 与 `up`、`status` 是同一个构造，任何档都能跑，不问一句。最近一个迁移的回退是 `DROP TABLE api_activity_logs`（`server/migrations/sql/00059_audit_api_activity_logs.sql:45-46`），59 个迁移里 45 个的回退含 `DROP TABLE`。
- **触发条件与后果**：升级出问题时运维照字面敲 `nerve migrate down` 想“回退”，最近一个迁移建的表连数据一起没了；再敲一次再少一个。
- **建议**（小）：`NERVE_ENV=prod` 时拒绝，除非带一个明说后果的开关（例如 `--destroy-data`）；帮助里的一句话写明它删数据。
- **裁定核对**：已有裁定。P7b spec `:91,289`（预检 re-121 m11、m14）与 `README.md:256` 定的是“它在，是开发用的，不是回退的路，README 点名”。我报的不是这条裁定错，而是文档不构成护栏、加一道的成本在一小时之内；负责人可以维持原判。

### S01-08 两处运维硬化

- **位置**：`server/internal/platform/httpserver/routes.go:47-67`（`/readyz`）；`server/internal/platform/httpserver/server.go:18`（`idleTimeout`）。
- **现状与证据**：
  - `/readyz` 不要令牌、不经任何限流桶，每次请求做一次 `pool.Ping` 与一次 goose 的 `HasPending`（读整张 `goose_db_version`）；goose v3.28.0 的 `Provider.initialize` 先拿一把不认 `context` 的互斥锁，所以并发的探测在这把锁上排队，排到时自己的 2 秒预算可能已经用完而答 503。
  - 空闲的 keep-alive 连接 2 分钟后由 nerve 关掉，是包内常量；Caddy 的 `reverse_proxy` 上游 keepalive 默认也是 2 分钟（凭记忆，未联网核对）。两边相等时，代理可能在 nerve 正关连接的那几毫秒里复用它，带请求体的 POST 不会被 Go 的 transport 重试，代理答 502。
- **触发条件与后果**：前者要有人故意对着 `/readyz` 压，后果是 `nerve healthcheck` 与编排器的探测读到 503；后者是恰好在空闲满 2 分钟的那一刻来一个写请求，极少见。两者都没有复现，把握低。
- **建议**（小）：`/readyz` 的结果缓存一秒，或在部署说明里写不对外暴露；`idleTimeout` 取一个比常见代理长的值（例如 3 分钟）。
- **裁定核对**：M0 P2 spec `:314`（2 分钟、包内常量）、M0 设计 `:179`（`/readyz` 共用 2 秒预算）；没有谈到这两个场景。

## 4. 架构与 SOLID

- **依赖方向是对的，而且有守卫。** 平台不导入 `shared`，而是声明小接口（`ProblemError`、`Authenticator`、`Limiter`、`CallRecorder`、`Check`），`shared.Error` 等按结构满足；`shared` 只用标准库。两条都由 archtest 守着。代价是少量有意的重复，各有测试把两边钉住：`bodyshape.checkDate` 对 `shared.ParseDate`（`TestDatesPassTheBodyCheckAsTheyDecode`），`parameterOf` 靠反射读生成代码的绑定错误（bootstrap 的整程序测试逐个操作绑一遍）。这是值得保留的做法。
- **`httpserver` 的职责清楚。** 固定链（请求 ID → 恢复 → 访问日志 → 安全头）封在 `NewServer` 里，调不乱；按路由的链由 `API.Middlewares` 一次给出，次序写在一处（`api.go:128-140`）；错误的出口只有 `APIErrors` 三个方法。`API` 这个值握着认证、三只桶、客户端地址、调用日志，但都只是转交，267 行，不算胖。
- **`ratelimit` 与 `gate` 各只做一件事**，都是百余行、只用标准库、一把锁，内存随活跃的键回落（限流每分钟清一次已回满的键；闸门在没人持有也没人等的时候删键）。`gate.Keyed[K]` 是泛型而只有一个使用者（项目 id），测试用字符串键，泛型在这里没有多出成本。
- **`config` 是有意的集中。** 一个 `Config` 结构体认识每个模块的段，加一个键要动结构体、`LogValue`、`validate`、`config.yaml`；这违反开闭，但三处都有守卫在漏改时报红（`ErrorUnused`、`TestConfigYAMLListsEveryKey`、`TestStartupLogNamesEveryKey`），日志只出白名单里的键也正是靠这种集中。加载一侧的几个钩子（空值、时长、数的范围、列表、null）各自挡的是“写错了却静默生效”的一种，复杂度值得。不值得的部分见 S01-06；越界的部分（配置包里装了 asset 的业务规则）见 S01-01。
- **`shared` 是不是杂物间：还不是。** 见 S01-04。要留意的是 `Target.CreatorID` 与 `Grant.OwnOnly`：工作项“访客只看自己建的”这条规则已经写进了全模块共用的授权契约，下一个有类似规则的资源会再往这两个结构体里加字段。
- **`webui`** 只做三件事（文件、回落到 `index.html`、CSP 由内联脚本的哈希算出），前端重建之后不用改它。

## 5. 测试

- **总体很好。** 测试名是行为的句子（`TestFailureGateKeepsTheUnitOfAFailedCredentialOnly`、`TestAWaiterGivesUp`），断言的是对外的结果（状态、头、体、日志里的字段），替身小而明确（`fakeAuth`、`fakeLimiter`、手拨的钟）。并发的性质有专门的格：失败闸门 50 个并发只放过额度内的 3 个、闸门在随机取消下从不超过 `PerKey` 且事后不留键。
- **有价值的守卫**：`contract_test.go` 让平台写出的每种 problem 过契约的 schema；`configs/reference_test.go` 把结构体、`config.yaml`、启动日志三处的键钉成一致；`bodyshape/cost_test.go` 用分配量守住“检查的代价与请求体同阶”；`apitest.Main` 要求每个模块声明的 problem code 都有测试答过，`main_callers_test.go` 再守住每个模块确实经它跑（CI 的分路只对 bootstrap 用 `-run`，别的包整包跑，所以这道检查在 CI 上是生效的）。
- **`apitest` 身兼三职**：响应校验的支撑、契约的编写规则（`rules_*_test.go` 约 790 行，规则的实现本身在 `_test.go` 里）、个别模块的形状断言。前两样放在一起说得通，第三样见 S01-05。
- **重复与脆的地方**：见 S01-05。除此之外没有看到空转的断言或看不懂的夹具；`time.Sleep` 在本片的测试里有 9 处，都是“等对方进入等待”或“制造一次真实的超时”，有上限、有说明。
- **缺的**：先 flush 再出错的一格（S01-03）；5xx 的 `ProblemError` 记不记日志没有测试，因为今天就是不记（S01-02）。

## 6. 核过、没有问题的

- **中间件次序与恐慌恢复**：访问日志在恢复之内，panic 时先记成 500 再由恢复作答；恢复删掉 handler 设的头（`Set-Cookie`、`Content-Length`）只留请求 ID，再补安全头与 `no-store`；已开始写出则中断连接；`http.ErrAbortHandler` 原样放过。都有测试。
- **请求体上限经过包了一层的 writer**：`http.MaxBytesReader` 拿到的是 `statusRecorder`，摸不到底层的 `requestTooLarge()`。探针里超限的请求得到 413 且 `resp.Close == true`：`net/http` 在收尾时因为请求体没读完自己关了连接。没有问题。
- **请求期限到了答 500**：`context.DeadlineExceeded` 走 `Write` 的最后一支，记 ERROR、答 500。这是裁定（`M4-closeout.md:108`：“耗尽请求期限的写是 500，不能写成全部过载都答 503”）。
- **`X-Forwarded-For`**：只在对端可信时才读，从右往左取第一个不可信的地址，多行合并成一张表，带端口或主机名的一项在转发它的那一跳停下并只告警一次、不把头里的内容写进日志；`/0` 与 IPv4 映射的前缀在加载时拒绝；映射地址与 zone 归一。
- **失败闸门按 IP 锁住同一出口的所有人、以及并发时误伤有效令牌**：前者是 M2 设计 3.10 的选择；后者已登记为 v0 之后（P7c 记录 §7：“60 个以内没有 429、90 起有，设计如此”），不重复报。
- **限流的键会不会无限长**：键只在“还没回满”时留着，每分钟清一次；一个被拒的请求不扣任何桶，所以为它建的键下一次清理就没了。同一 IP 能造出的键受 `anonymous` 桶约束。限流读的是 `time.Now`（`bootstrap/app.go:221-224`），不是截掉单调读数的业务钟，墙钟回拨不会让桶停止回填。
- **闸门的交接**：等待者放弃的同时被递到钥匙，会把钥匙转交下一个（`gate.go:129-134`）；“有人等则持有数必等于 `PerKey`”这条不变式由压力测试里的 `idle()` 核对；被拒或超时的路径不会留下空队列。
- **秘密进不进日志**：`database.url` 整个遮掉；每个 `*_file` 只记是否设置；S3 的三样凭据只记是否设置，且写在 YAML 里即拒绝；校验的报错只带键名与非秘密的值；`addr_file` 与签名密钥文件读失败时报错里去掉了路径（`server.go:76-85`、`bootstrap/settings.go:26-39`）。
- **环境变量覆盖**：不带 `__` 的 `NERVE_*` 不当作键；带 `__` 而结构体里没有的键使启动失败；数值、布尔、时长的空值报错而不是变成零值；`clock.offset` 与 `outbound.allow_cidrs` 在 test 之外拒绝。
- **`NERVE_ENV` 缺省是 dev**：镜像里写死了 `NERVE_ENV=prod`，非 prod 而监听在本机之外时 `warnIfExposed` 告警（M2 设计 6.1）。
- **访问日志没有客户端 IP**：裁定（M2 设计 `:1582`：“访问日志不变：方法、路径、状态码、耗时、请求 ID”）；被限流时的那条日志带 IP。
- **nerve 不压缩任何回答**：裁定是交给反向代理（M8 设计 `:321`）。README 有没有照写，见交给 S36 的线索。
- **路径重定向的策略**（`routes.go:101-140`）：与 `ServeMux` 的清理规则逐格对过，受保护的前缀在解码后的每一级都查；别的路径照常重定向。
- **`bodyshape`**：先查“只能读成一种样子”（重名、非法 Unicode、落单的代理对），再按 schema 走；对象全部要求 `additionalProperties: false` 由契约规则守着，挡住了解码器对字段名不分大小写的匹配；问题至多 16 条、路径至多 256 字节，截断点落在字符边界上。
- **`shared.DecodeCursor`** 的“再编码必须逐字节相等”、`ParseDate` 的两位月日与四位年、`CheckLinkURL` 对 `javascript:`、`mailto:`、带用户名的地址的拒绝：各自推过一遍，没有找到绕过。

## 7. 复核

复核者没有看过审查过程，只拿到本记录与发现清单。这一片没有“阻塞”与“重要”；“一般”只有两条（S01-01、S01-02），两条都核了。为凑足三条，另核了缺陷类的 S01-03（轻微）；核 S01-01 时读到了 S01-06 的全部位置，顺带给出结论。其余“轻微”（S01-04、05、07、08）按准则不核。

跑过的：一次探针，`go test -short -p 2 -overlay … -run TestVerifyS010 -v ./internal/platform/httpserver`，文件在 `.superpowers/sdd/final-reviews-1224/tmp/S01/verify/`（两格：四种错误经固定链与 `APIErrors.Write` 之后，回答与 DEBUG 级的日志各是什么；先 `Flush` 再 panic、先 `Flush` 再把错误交给 `Write`）。没有跑别的测试。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S01-01 | 成立，代价的数字与建议要改 | 一般 | 读 | 事实逐项对得上，“改一个上限要动五六处”数不出来，详见下文 |
| S01-02 | 成立 | 一般 | 跑 | 探针里 503 `server_busy` 只留下访问日志一行；没有裁定说 503 不记，详见下文 |
| S01-03 | 成立 | 轻微 | 跑 | 两种写法都得到 200 加 500 的 problem 体，访问日志记 500；今天没有触发者，详见下文 |
| S01-06 | 成立，裁定核对有一处要改 | 轻微 | 读 | 位置都对；`purge_after` 只要求大于 0 是 M5 规格写明的，详见下文 |

### S01-01 成立（一般），数字与建议要改

**事实都对。** 非测试代码里导入 `platform/config` 的模块文件只有 asset 的三个（`asset/module.go:9`、`asset/adapter/http/transfer.go`、`asset/adapter/s3/config.go:8`）。预算的算式在 `config/files.go:38-65`，由 `asset/app/prepare.go:11-13` 的端口取用。S3 适配器把自己的 `Config` 装回 `config.S3FilesConfig` 调 `Validate()`（`s3/config.go:24-25`）。各条上限确实各写两遍，位置与原文一致。

**“五六处”数不出来。** 照原文的两个场景各数一遍：

- 单文件上限调到 1 GiB：Go 的非测试代码要改 3 处，在两个包里：`config/files.go:34` 的常量、`:85` 消息里的字面量、`asset/domain/storage.go:16` 的常量。`transfer.go:65`、`s3/config.go:19`、`local/store.go:42` 等引用的都是 `domain.MaxObjectSize`，不用动。
- 允许 IPv6 字面量的端点：两个校验各 1 处（`config/files_s3.go:118`、`webui/options.go:37`）。但 `files_s3.go:116-117` 的注释写明 CSP 的 host-source 写不出 IPv6 字面量，这件事不是改校验就能做的，不宜当例子。
- 其余几条上限（传输空闲、并发、`operation_timeout`、本地根目录）每条 2 处。

所以每改一条是 2–3 处；“5–6 处”是两个不相干的改动加起来的数。漏改的后果原文说对了一半：Go 这一侧漏一处，是运维用到新放宽的范围时启动失败，报的是第二道校验的那句含糊的话（例如 `invalid local file configuration`），不是静默。

**单文件上限真正的散处比原文多，且在 Go 之外。** 原文没有列的还有 5 处：`server/migrations/sql/00034_asset_file_assets.sql:13` 的 `CHECK (size BETWEEN 1 AND 104857600)`、`api/modules/asset.yaml:336` 的 `maximum`、`web/apps/web/core/lib/asset-download.ts:33`、`server/configs/config.yaml:191` 的注释、`server/tools/s3fixture/operations.go:84`。全仓共 8 处，没有守卫把它们钉成一致。真正静默的是前端那一处：漏掉它时，超过 100 MiB 的文件传得上去，在界面上却下不了（`invalid-size`）。漏掉 `CHECK` 时，prepare 在运行期插入行时违反约束（没有追它最后答什么）。契约的 `maximum` 在回答的 `Asset.size` 上（请求的 `size` 没有 `maximum`，超限由领域规则答 413），漏掉它是回答不合契约。这几处是 S12、S14 与前端的范围，原文建议的改法也消不掉它们。

**建议里有两处照字面做不成。**

- “范围常量只在 `platform/config` 导出一份”：archtest 的规则不许 `domain`、`app` 导入 `platform/config`（`archtest/rules_cases_test.go:51`），而 `MaxObjectSize` 正用在 `asset/domain`（`asset.go:62,65`、`metadata.go:88`、`storage.go:120`）与 `asset/app/complete_storage.go:47`；平台也不能导入模块。两份常量是规则逼出来的。可行的是加一格把两者钉成相等的测试（asset 的测试已经导入 config），并把 `files.go:85` 的字面量换成 `%d`。
- “算式搬到 `asset/domain`”：`config/files.go:110` 在加载时用同一个算式核 `files.max_transfer_duration` 盖得住最大文件的预算，报错带键名。算式搬走之后，这一条要么退成 `asset.New` 里那句不带键名的 `invalid file transfer budget`（`asset/module.go:52`），要么在 config 里再抄一份。这是取舍，不是单纯放错了地方。

**存储 origin 的两份校验今天没有可见的后果。** `webui` 收到的不是配置的端点，而是适配器解析出的 origin（`bootstrap/app_serve.go:117`、`bootstrap/assets_s3.go:28`、`s3/store.go:42,64`）：先经 `canonicalEndpoint` 去掉 `/` 与默认端口（`s3/transport.go:32-51`），虚拟主机式再在前面加桶名。原文说的三处走散里，“路径 `/`”一处因此是有意的；“末段全是数字”一处到不了，因为桶名只加在前头，末段与已过 config 校验的端点相同；只有 253 的量法在边界上有差，而加了桶名之后超过 253 被 `webui` 拒掉是对的。两个函数查的是两个不同的字符串，“合成一个函数”要保留这点差别。

**级别维持“一般”。** 剩下站得住的是：asset 的模块根与两个适配器拿整个 `config.FilesConfig`（连同用不到的 S3 凭据字段）当依赖，别的模块拿到的都是 bootstrap 收窄之后的值；五条范围各写两遍而没有守卫。这是局部的结构问题，不是清理项。

### S01-02 成立（一般）

**跑出来的。** 探针让 handler 把错误交给 `Write`，日志开到 DEBUG：

- `shared.ServerBusy(time.Second)`（`bootstrap/gate.go:45,65` 的造法）：回答 503、`Retry-After: 1`；日志只有访问日志一行 `status=503`。
- 不填 `Kind` 的 `*shared.Error`：回答 `{"status":500,"code":"","detail":"internal detail leaks"}`；日志同样只有访问日志一行。今天没有这样的构造（全仓非测试代码里的 `NewError` 调用与 `shared.Error{…}` 字面量都带 `Kind`）。
- 普通错误：500 `internal_error`，多一条 ERROR。
- 原文建议的包法 `fmt.Errorf("%w: %w", shared.ServerBusy(…), cause)`：回答不变，`detail` 仍是固定的那句，原因不外泄。可行。

**上游没有别处在记。** `platform/gate` 与 `platform/postgres` 的非测试代码里没有日志；`issue/app`、`planning/app` 没有 `slog`；asset 整个模块没有日志；全仓没有指标（`server/internal` 与 `server/cmd` 里搜 `prometheus`、`expvar`、`otel`、`metrics`，只命中 archtest 的一个测试文件）。调用日志的 `Call`（`httpserver/calls.go:14-31`）也不带 `code`。

**没有裁定说不记，倒有先例说该记。** M2 设计 8.4（`M2-design.md:1577`）把“密码哈希名额等待超时：当时排队的数量”列为必记的 INFO，`argon2/hasher.go:158` 照做了；M4 的写闸门答的是同一个 `server_busy`，没有对应的一条。`M8-open-release/handoffs/M4-closeout.md:105-108` 只定了状态码。

**两点补充，不改结论。**

- 范围比原文写的宽：闸门是全进程共用的一个（`bootstrap/app_ports.go:94`），除了工作项的写，`project/app/get_project.go:41`、`list_projects.go:40`、`update_project.go:55`、`planning/app/lock.go:94`、`asset/app/access.go:71` 也进它，这些路由上的 503 同样分不清原因。
- asset 的那一半是有意丢的：`asset/app/complete_storage.go:74-76` 的注释写明后端的消息可能带路径或签名 URL，所以不进公开的错误与日志（规格 `M5-files/specs/P2-recovery.md:64`）。但两个适配器的 `storageError` 已经把原因收成固定的类别加 HTTP 状态（`s3/errors.go:14-30`、`local/store.go:100-112`），记这个收过的形状不违反那条规格。修 asset 一侧时只许记它，不能记 SDK 的原始错误。

**级别维持“一般”。** 客户端得到的回答是对的、可重试的，访问日志也有路径与 503；缺的是原因，不到“重要”。类别写“缺陷”偏重，实质是可观测性的缺口。

### S01-03 成立（轻微）

探针在真实连接上两种写法都复现：先经 `http.ResponseController` flush 再 panic，与先 flush 再把错误交给 `Write`，客户端都收到 `status=200`、没有 `Content-Type`、体是 500 的 problem JSON，服务端多一条 `superfluous response.WriteHeader`，访问日志记 `status=500`。今天没有触发者：非测试代码里用到 `ResponseController` 的只有 `asset/adapter/http/budget.go:49`，它只设读写期限（`:63-97`），不 flush。级别合适。

### S01-06 成立（轻微），裁定核对有一处要改

位置都对：`delete_batch` 与 `delete_budget` 的两条在 `config/validate.go:192-197`（planning）、`:204-209`（notification）、`:213-218`（navigation）、`:225-230`（issue）四段里只差键名；`> math.MaxInt64-5*time.Second` 在 `:186,195,207,216,228` 五处；`audit.retention` 与 `webhook.log_retention` 有 1 小时的下限（`config/audit.go:18`、`config/webhook.go:81`），`cleanup.purge_after` 只要求大于 0（`validate.go:170`）。

要改的是裁定核对。原文说 `cleanup.purge_after` 的下限“在 `docs/v0` 里没有查到裁定”。`docs/v0/M5-files/specs/P2-recovery.md:44` 写的是“1440h / 正时长，沿用既有配置校验”，M5 的评审还用 1 天的配置实测过（`M5-files/reviews/P2-assets-review.md:188`）。“只要求大于 0”是规格写明的，不是漏掉的；该条仍是“轻微”，要加下限得先改这条规格。

### 补充发现

没有。复核中没有撞见审查者漏掉的“阻塞”或“重要”级缺陷。
