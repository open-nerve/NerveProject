# M8 / P2c：Webhook 的投递

> 状态：已完成（2026-12-07）：合并 `40e67537`（`--no-ff`），main CI 47775870642 attempt 1 全绿；15 个 Task，照 plan，不拆；§4 的 A1–A15 已勾、各带出处；整审、修复轮、负责人的裁定（重要 1 由 P2d 重做调度，本段记为已知限制）、限定复审、终检与集成见[阶段记录](../reviews/P2c-webhook-delivery-review.md) §9（第 4–8 条由 P2d 的 T1 回填）；实施中照实改过本 spec 几处（T15、修复轮与 F7，见阶段记录 §8 与 §9 第 3 条），限定复审次要 1 的 `:202`、`:300` 两处由 P2d 的 T1 改。起草（2026-12-06）；预检 [re-106](../../../reviews/re-106-M8P2c预检.md)（2026-12-06，修正后可执行）的重要 4 条、次要 18 条照主控的裁定改入，观察择廉者改（2026-12-06，逐条见 re-106 §6）。基线 main `d1db1682`（P2b 的合并，`d1db1682562b394c450ca0e2e7dc41d7aecdad2a`，父 `43e2f6c1`、`d92d4d80`，树与分支头 `d92d4d80` 相同），main CI 47646342444 attempt 1 全绿。设计见 [M8 设计](../M8-design.md) §2 的 K2–K9（`:33-40`）、§3.1–§3.7（`:54-183`）、§3.9 的 `webhooks:` 根（`:200`）、§4.2–§4.3（`:225-239`）、§5（`:241-256`）、§6.2–§6.4（`:267-287`）、§8.8（`:359`）、§9（`:361-377`）、§12 的 P2c 一行（`:451`）、§15 A（`:568-571`）；交来的是 [P2b 阶段记录](../reviews/P2b-webhook-management-review.md) §7 与 §9、P2b 限定复审与主控的 Ruling（`PB/progress.md:515`）。

缩写：`D` = M8 设计；`HO8` = `docs/v0/M8-open-release/handoffs`；`BS` = `server/internal/bootstrap`；`MOD` = `server/internal/modules`；`WH` = `MOD/webhook`；`PF` = `server/internal/platform`；`MIG` = `server/migrations`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P2c-webhook-delivery/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P2c-webhook-delivery-review.md`（T1 建）；`SRb` = P2b 阶段记录；`PB` = P2b 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2b-integration-20261206/payload/worktree/.superpowers/sdd/M8-P2b-webhook-management/`；`PA` = P2a 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2a-integration-20261206/payload/worktree/.superpowers/sdd/M8-P2a-events/`；`SRa` = P2a 阶段记录。

## 1. 目标与边界

P2c 是 M8 的第五个实现段、P2 的第三段（`D:451`）：把 P2b 管理着的 Webhook 接上投递——外部事件的目录与合并、在写的事务里排任务的订阅者、三个模块不带凭据的渲染端口、投递时的判定表、签名、重试与停用、在途限流、总开关、投递记录与 ping、30 天保留；并以第一个 Task 做完 P2b 交来的一件安全修复（出站的主机长度）与文档回填。

| 设计的条目（`D:451`） | 本段的做法 | 节 / Task | 验证（`D:451`） |
|---|---|---|---|
| （P2b 交来，必做）出站主机的上界、回答头的上界 | `parseTarget` 拒原样超过 1024 字节的主机；传输设 `MaxResponseHeaderBytes` 32 KiB | §2.1 / T1 | 重定向与图标的格、变异 |
| 队列由配置给出 | `jobs.Config.Queues`；任务的队列不在配置里则 `jobs.New` 失败；`jobs.webhook_workers` 与本段其余配置键 | §2.3 / T3 | 配置与注册的格、变异 |
| `outbound` 的 POST | 同一 `Client` 的 `Post`：不跟随重定向、10 秒、回答体留前 4 KiB、请求头由调用方给 | §2.4 / T4 | 拨号时再判（DNS 改指）、3xx、超时的格 |
| 外部目录与合并 | `WH/domain` 的纯函数：33 种内部事件里取 30 种，映射成 23 种外部类型，`changes` 照 P2a spec §2.2 的八条，一次发布之内按工作项合并 | §2.5 / T5 | 逐类型的单测与变异 |
| §3.2 的形状与契约 | `WebhookIssue`（`issue.yaml`）、`WebhookProject`（`project.yaml`）、六个信封与请求头（`webhook.yaml`）、`webhooks:` 根的 24 项（`api/openapi.yaml`）；`apitest` 为出站项立规则 | §2.6 / T6 | 五个形状钉住、根与目录一致、规则的反例 |
| `webhook_logs` 与 `cleanup.expire_logs` | 迁移 `00056`、存储、删除守卫的窄例外、周期任务 | §2.7 / T7 | 迁移与守卫、30 天的格 |
| 订阅者 | `webhook_enqueue_deliveries`（`HandleAll`，第 15 个），一次带索引的查询，`InsertManyFastTx` | §2.8 / T8 | 回滚不排、总开关关着不排、只一次索引探查、任务的次数照配置 |
| 三个不带凭据的渲染端口、判定表 | issue（工作项、评论）、planning（迭代、模块）、project（项目与删除前的可读） | §2.9 / T9 | 判定表各行的格；与读接口的对照（T13） |
| 签名、重试与停用、在途限流、总开关 | `webhook.deliver` 的 worker：三段（复核的短事务、只读快照里的渲染、记录的短事务，POST 在事务之外）、按 Webhook 与按工作区的在途上限、snooze 的退避、`NextRetry`、原子的计数与停用；记录归渲染时的所有者 | §2.10 / T10 | K4、K5 的组合与放大的两格（T12）；在途接管的一格（T13） |
| 投递记录（按所有者读）与 ping | `GET …/deliveries`、`POST …/ping`、`webhook.ping`；每个工作区的 Webhook 数上限（`webhook.max_per_workspace`，建时 409 `webhook.limit_reached`，R23）；矩阵 6 行 36 格 | §2.11 / T11 | K7；S2 的负例（T13）；上限与它的锁 |
| 组合与 e2e | 投递的全链；可见、记录与对照；`e2e/fixtures/webhook.ts` 的接收端与一个 API 故事 | §2.12–§2.14 / T12–T14 | K2–K9 的接口与库；§9 的负例；M4-02、M5-M8-04 的验收 |
| 写入基准 | 之前两次（T2）；之后与基线交替两对（T15）；投递 worker 全忙时量一次池的等待 | §2.2、§2.15 / T2、T15 | `SR` §4 的表 |

交接行（附录 A 去处为 P2c 的 4 行，`D:649`、`:681`、`:692`、`:697`）：M2-5（`HO8/M2-closeout.md` §5，`webhook.ts`）、M4-02（`HO8/M4-closeout.md#M8-02`，出站）、M5-04w（`HO8/M5-closeout.md#M5-M8-04`，附件事件）、M5-06d（`HO8/M5-closeout.md` M5-M8-06 的一条，`TestAllPeriodicJobsRun` 缺 `asset.cleanup`）；另接 P2a 交来的两条验收（P2a spec R11）：M4-01*（`HO8/M4-closeout.md#M8-01`）、M3-01*（`HO8/M3-closeout.md` §1 的“事件”）。

**P2c 之后 main 的样子**：每个映射得出外部事件、又有启用着且订阅了那一类的 Webhook 的写，在它的事务里多一次带索引的查询与一次批量插入；`webhook` 队列（默认 5 个 worker）逐个尝试：先占这个 Webhook 的在途位与它的工作区的在途位（至多 worker 数减一），取不到即按退避 snooze；一个短事务里复核（已删、停用、这一类关掉、所有者不再是管理员、解不开密钥），再在只读的快照里以所有者渲染（读不到即结束），事务之外签名并经 Webhook 的出站实例 POST，再一个短事务写一行记录（归渲染时的所有者）与计数；ping 与记录有接口、在矩阵里；每个工作区至多 `webhook.max_per_workspace`（默认 20）个未删的 Webhook；30 天前的记录每小时清；订阅者 15 个；表 `webhook_logs` 一张（迁移 56 个）；`TestAllPeriodicJobsRun` 7 行；默认 e2e 套件 608 条；6 行交接各有“处理结果（M8/P2c）”；P2b 的文档回填完。

**P2c 不做**：
- Webhook 的页面与 store（P4，`D:291`）；`L/pages.txt` 为空（R19）。
- README 的部署、恢复、验签与测试向量（P7b，`D:316-328`；本段给 P7b 的写进 §5）；恢复演练（P7b）。
- 接口调用日志（P3a）：`cleanup.expire_logs` 只接 `webhook_logs`，`audit` 的一半由 P3a 加进同一个任务（R16）；`audit.retention` 不在本段。
- 文档页与 `redocly lint` 的规则（P3b，`D:199`）；本段在 T6 记下 `webhooks:` 加入前后 `lint` 的命中，交 P3b。
- 重投、多进程的在途上限、经代理的出站、标签与成员的事件、项目级 Webhook（`D:436` 的 v0 之后清单）。
- 总体设计、差异清单之外的文档同步（P8）；CI 的预算、期限与作业结构（§7）。

## 2. 交付合同

### 2.1 P2b 的回填、出站主机的上界、阶段记录的骨架与台账（T1，可派实现代理）

- **安全（必做，P2b 限定复审范围外 1 与主控的 Ruling，`PB/progress.md:515`、`PB/review-limited.md` §2.5）**：
  1. `PF/outbound/client.go` 的 `parseTarget`：`target.Hostname()` 原样（`url.Parse` 解过百分号之后、IDNA 之前）超过 `maxHostBytes = 1024` 字节即 `ErrBlocked`（R1）。`parseTarget` 是 `Get` 每一跳与 `Admit` 共用的语法检查，所以一处封住链接、链接预览的重定向 `Location`（`client.go:111-123`）、图标地址（`linkpreview/crawler.go:75-83`）、`Admit` 与 T4 的 `Post`。说明写明与 `WH/domain/url.go` 的 `maxRawHostBytes` 同一个数、同一个理由（IDNA 之前封住 `net/http` 拨号前那次不看 `ctx` 的转换，`PB/review-limited.md` §2.5 的表），并互相指着。
  2. `PF/outbound/transport.go:61-66` 的 `http.Transport` 设 `MaxResponseHeaderBytes: 32 << 10`（仓库的先例 `MOD/asset/adapter/s3/transport.go:20`）；超出的回答是一次失败（`Get` 照 `classify` 归类，链接预览照旧记为抓取失败）。
  3. 格（新文件 `PF/outbound/host_limit_test.go`、`PF/outbound/linkpreview/long_host_test.go`）：`parseTarget` 1024 字节的多字节主机收、1025 拒（按字节，不按字符）；`Get` 的第一跳答 302、`Location` 的主机 1025 字节：答 `ErrBlocked`，拨号函数一次也没被叫到（注入的拨号计数为 0，不靠计时）；`Admit` 的长主机答 `ErrBlocked`、解析器没被叫到；回答头超过 32 KiB 的一格失败；链接预览的页面里图标 `href` 的主机 1025 字节，图标那一步归“被挡”、没有拨号，页面的元数据照常取回。各有变异（plan 的表）。
- **回填**（原件：`PB/review-limited.md` 的次要 1、观察 1、观察 2，`PB/progress.md:515` 的 Ruling；数都以 `PB` 的收据、`PB/ci-fin/`、`PB/ci-main/` 与 `archive.py verify` 重核，不照抄本 spec；bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读）：
  1. `WH/domain/url.go:16-23` 的说明：“超过约 1012 字节的只能是垫了可忽略码点或不合法”不成立——`validateAndMap` 在映射之后做 NFC，分解写法的几个码点合成一个再出字节，合法的主机原样可以过 1012 字节（`PB/review-limited.md` 次要 1 的探针 `review-ltd-host`）。上界 1024 不动，话改为：上界封的是转换的代价，合法的名字到得了这个数的极少，到了的答 `url_not_allowed`。只动注释（`t1-comment-only`）。`SRb:150`、`:430` 同改。
  2. 契约 `api/modules/webhook.yaml` 的 `WebhookURL`（`:385-391` 一带）“no hyphens in both its third and fourth positions”改为按 UTF-8 字节说（解码之后的标签的第 3、4 个字节；`golang.org/x/net/idna` 的 `validateLabel` 判的是字节，`PB/review-limited.md` 观察 1）；`make gen` 重生成，入库的生成物照实际改动（预计 `api/dist/openapi.yaml`、`WH/adapter/http/gen/server.gen.go`、`web/packages/api-client/src/schema.gen.ts`），`t1-gen-check` 过。
  3. `SRb` 里过时的数（观察 2）：§4.2 `:196` 的“五行注释”→ 六行；§4.5 `:234` 的“439 行”→ 445 行；§4.2 `:190` 的“60 格……各 19 个”加“（T3 时；修复轮之后每个实例拒 21 个、收 11 个，64 格）”；§4.2 的修复轮一条补半句（链接预览对解析器答的映射地址也照内嵌的 IPv4 判，加上第九项，是本轮对链接预览仅有的两处行为变化）；`PF/outbound/admit.go:12-18` 的说明重排（只动注释）。
  4. `SRb` §9 的第 3–8 条（`:418` 之后）与状态行、“谁写哪一节”：第 3 条限定复审（`fable`，只读，范围 `93f86398..d92d4d80`；可合并，修复轮之内严重 0、重要 0、次要 1、观察 2，另范围外的既有问题 1 条；主控的 Ruling：本分支不再加提交，次要 1、观察 1–2 与范围外 1 交 P2c 的 T1）；第 4 条 `final.sh fin` @ `d92d4d80` 全合（快核四张加门禁九张，13 张收据 exit 0、`inputs_unchanged`；bootstrap 三路 245.991 / 428.335 / 460.038 秒；`fin-build-e2e` 605 passed）；第 5 条最终分支 CI 47643325470 @ `d92d4d80` attempt 1 全绿（七个作业的秒数、三路 bootstrap、映像）；第 6 条合并 `d1db1682`（`--no-ff`，父 `43e2f6c1`、`d92d4d80`，树与分支头相同）；第 7 条 main CI 47646342444 @ `d1db1682` attempt 1 全绿；第 8 条归档 `.superpowers/sdd/M8-P2b-integration-20261206`（`archive.py verify`：3815 个文件、4735 个成员，manifest 的 `head`）。起草时核过的值在 `PR` 的“起草的核对”一节，与原件不符以原件为准、写台账。§5 的作业表加最终分支 CI 与 main CI 两行（`L/ci-summary.py` 从 `PB/ci-fin/`、`PB/ci-main/` 的 `jobs.json` 与作业日志算，或读两处已有的 `summary.txt`；P2b spec §2.1 第 4 项的先例）；§8 加“P2c 的 T1 回填”一条。
  5. `D:516`（§14 的 P2b 一行）改“已完成”（合并 `d1db1682`、main CI 47646342444、12 个 Task，链 `SRb`）；P2b spec 的状态行与 §4 的 A1–A11 勾上并各带出处，P2b plan 抬头写已完成（步骤不勾）。`D:451` 行末链本段的 spec、plan 与预检（编号以主控派的为准）；`D:517` 照进度改。都是行内改，`D` 仍 766 行。
- **phase**：不改（`tools/keywords.json:2` 是 `M8/P2`）；`t1-keywords` 照跑。
- **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 出站的上界与 POST、4.2 队列与配置、4.3 外部目录与契约、4.4 表、记录与保留、4.5 订阅者与渲染端口、4.6 投递、限流与停用、4.7 写入基准与池的等待、4.8 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI（`SRb` §5 的表与判别法）、§6 新测试的落路与余量、§7 交给 P3–P8 与收尾、§8 文档、§9 审查与集成。
- **台账**：`L/implementer-brief.md` 起草者已改写为 P2c 的；`L/final.sh` 的抬头、`L/cp1-quick.sh` 的范围已改为 P2c 的（§2.16）；`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2c-webhook-delivery/bin`）、`t1-default-list`（605）、`t1-pb-verify`（3815）。

### 2.2 基线与试验（T2，只出台账，检查点 0 在其后）

- **契约布局的试验**（R2；在 `L/probes/payload-layout/` 的 `api/` 副本上，入库的文件一个不碰，`t2-layout-clean`）：① `webhook.yaml` 的 components 加一个以跨文件 `$ref` 指向 `issue.yaml#/components/schemas/IssueComment` 的形状，以输出指向副本的配置跑 webhook 模块的 oapi-codegen 与 bodyshapegen，与仓库的生成物逐字节相同（起草时在草稿区试过：相同）；② issue、project、planning、webhook 四个配置各加 `output-options.skip-prune: true`，生成物与仓库的逐字节相同（起草时试过：四个都相同）；再在副本的 `issue.yaml` 加一个没有路径引用的 `WebhookIssue`，确认它生成为类型；③ 副本加 `webhooks:` 根（一项 `issue.created`，带三个 `in: header` 的请求头参数——仓库里的第一批；请求体 `$ref` 到 `modules/webhook.yaml` 的信封，信封的 `data` 跨文件引 `WebhookIssue` 与 `IssueComment`——后者同时被 issue 的路径引用，经两条路到打包器）：`redocly bundle` 的结果里根与形状都在、`$ref` 落在 `components`、`IssueComment` 只有一份、`api/dist/openapi.yaml` 里既有的部分与仓库的 diff 为空；webhook 模块的 oapi-codegen 与 bodyshapegen 在请求头参数的 components 加入之后输出仍不变（re-106 m15）；openapi-typescript 生成的 `webhooks` 不再是 `Record<string, never>`，`tsc --noEmit` 过；`apitest` 的 `load` 过 `Validate`、`Operations()` 个数不变、`loadModule` 载得进 `webhook.yaml`、`CheckSchema` 认得信封（探针 `L/probes/zz_probe_payload_layout_test.go`，跑完删）。任一项不过：停下报告主控，不自行换布局。
- **基线**（检查点 0 之前；容器套件逐个跑）：`t2-go-list`（bootstrap 顶层名，P2b 之后 807 = 203 + 280 + 324）；`t2-matrix`（格数与墙钟，数法同 P2b T2）；`t2-subscribers`（14）；`t2-periodic`（`-v -run '^TestAllPeriodicJobsRun$'`，5 行）；`t2-purge-guards`（P2a 的命令）；`t2-outbound`、`t2-config`、`t2-jobs`（`./internal/platform/outbound/...`、`./internal/platform/config/... ./configs/...`、`./internal/platform/jobs/...` 的 `-v` 测试名单）；`t2-apitest`（`./internal/platform/httpserver/apitest/...` 的名单）。
- **写入基准之前**（`D:359`，P2a spec §2.10 的先例与 `SRa` §7 第 7 条的建议）：`t2-bench-1`、`t2-bench-2`（`TestThePatchBenchmark`，`BS/issue_patch_benchmark_test.go:57`，`NERVE_MEASURE_SCALE=1`、`NERVE_SCALE_EVIDENCE=<L/t2-bench-n>`），记 (i) 安静、(ii) 连续两组的 p50 / p95 / 最大，进 `L/t2-bench.md`。本段的树在 T3 之前与 main 只差文档，不另建 worktree。
- **检查点 0**（主控，T2 之后、T3 之前）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数与 `cp0-build-e2e` 的 605 passed。

### 2.3 队列由配置给出与本段的配置键（`D:126`、`:283`、`:359`；T3）

- **`platform/jobs`**：`Config` 的 `DefaultWorkers`、`PeriodicWorkers` 换成 `Queues map[string]int`（队列名 → worker 数），`New` 拒空表、拒小于 1 的数（“queue %s workers must be positive”），以它建 River 的 `Queues`（`jobs.go:73` 不再写死两个）。`Register` 读 worker 的参数类型的 `InsertOpts().Queue`（没有的是 `default`）；`registerJobs` 拒队列不在 `Queues` 里的 worker 与周期任务（“kind %s works in queue %s, which the config does not give”）——忘了配 `webhook` 队列的程序起不来，而不是静静地不投（R22）。
- **配置键**（九个；`PF/config`；默认值写进 `server/configs/config.yaml`，带中文说明；test 的值写进 `config.test.yaml`；启动校验各有错的键名）：

| 键 | 默认（test） | 校验 |
|---|---|---|
| `jobs.webhook_workers` | 5 | ≥ 1 |
| `webhook.delivery_enabled` | true | — |
| `webhook.retry_delays` | `[1m, 5m, 30m, 2h, 6h]`（test 五个 `1s`） | 非空、至多 10 个、每个 ≥ 1s；`MaxAttempts` = 1 + 个数 |
| `webhook.disable_after` | 10（test 3） | ≥ 1 |
| `webhook.log_retention` | 720h | ≥ 1h |
| `webhook.max_per_workspace` | 20（test 5） | 1–1000（R23） |
| `cleanup.expire_logs_interval` | 1h（test 2s） | ≥ 1s |
| `cleanup.expire_logs_batch` | 1000 | 1–10000 |
| `cleanup.expire_logs_budget` | 30s | 为正、离 duration 溢出至少 5 秒（`PF/config/validate.go:206-240` 的先例；任务的 `Timeout` 是它加 5 秒，re-106 m18） |

  `LogValue` 照各组加上（`retry_delays` 打成逗号列表）。`NERVE_WEBHOOK__DELIVERY_ENABLED=false` 照通用的环境变量规则生效（K15 与 P7b 的演练用它）。
- **bootstrap**：`app_serve.go:28` 由配置给三个队列（一个帮手 `jobQueues(cfg.Jobs)`，`default`、`periodic`、`webhook`）；测试里直接调 `jobs.New` 的 11 处改用 `Queues`（它们不注册 `webhook` 队列的任务，照旧两个队列）；`testConfig`（`BS/app_test.go:92`）补上新键：`WebhookWorkers` 5、`DeliveryEnabled` true、`RetryDelays` 五个 1 秒、`DisableAfter` 3、`MaxPerWorkspace` 5、`LogRetention` 720h 照 test 的值，`ExpireLogsInterval` 却是 `time.Hour`——与 `testConfig` 里别的周期任务一样（`BS/app_test.go:77`、`:91`、`:95`），快的那一个由 `TestAllPeriodicJobsRun` 的各格自己设，任务本身以直接调用测（re-106 I4）；`notification_backlog_scale_test.go:26` 整组替换的 `JobsConfig` 补 `WebhookWorkers`（§2.16 的表）。
- **格**：`PF/jobs` 的队列表（空表、0、负数、未配的队列各拒；配了的建得起、`webhook` 队列的任务被取走）；`PF/config` 的每个键各有收与拒的格，`webhook.retry_delays` 另有一格以环境变量写（`NERVE_WEBHOOK__RETRY_DELAYS=1s,2s`，re-106 o9）；`TestBuiltInProfiles` 三个 profile 的新列。

### 2.4 `outbound` 的 POST（`D:145`、`:284`；T4）

- 同一 `Client` 加 `Post(ctx, rawURL string, header http.Header, body []byte) (PostResult, error)`，`PostResult{StatusCode int, Body []byte, Truncated bool}`（包里已有 `Get` 用的 `Response`，`PF/outbound/client.go:34-40`，不动它，re-106 m1）：语法、候选与策略、固定 IP 拨号、TLS、错误分类与 `Get` 同一条路（`parseTarget` → 拨号函数里 `resolve` 与 `checkAddr`，T1 的上界在内）；一次往返，不跟随重定向（3xx 原样作为回答交回）；整次调用 `postLimit = 10 * time.Second`（调用方的 `ctx` 更短则从它）；回答体只读前 4 KiB，超出不算错、`Truncated` 为真；回答头已到之后正文在 4 KiB 之内读失败或读到期限，以状态为准：答已读到的那一段、`Truncated` 为真、不算错（一个先答 200 再慢慢流正文的接收端不因此被重发，re-106 m12）；`StatusCode` 是 `net/http` 交回的三位数（0–999），不筛；请求头整组由调用方给（含 `User-Agent`；设 UA 的是 `request`，`client.go:138-145`，改为只在 `Get` 的路上设），`Content-Length` 由正文定。错误照 `classify`：超时 `ErrTimeout`、连不上与拨号时解析不出 `ErrUnreachable`、策略拒 `ErrBlocked`。
- **格**（`PF/outbound/post_test.go`，注入的解析器与拨号，不起真的 DNS）：2xx 与 500 的状态、正文与请求头原样到达（接收端以 `httptest` 起在 `127.0.0.1`，实例的白名单 `127.0.0.1/32`）；302 不跟随（第二个地址没有被请求）；超时；回答体 4 KiB 截断；200 之后正文不来（调用方的 `ctx` 给短的期限）：答 200、已读到的一段、`Truncated`；`Admit` 时解析器答公网、拨号时答 `10.0.0.1`（DNS 改指）答 `ErrBlocked`、没有连到；固定拒绝表的地址字面量 `ErrBlocked`；调用方给的 UA 到达接收端、不是链接预览的。

### 2.5 领域：外部目录、合并、变化、负载、签名与重试（`D:56-95`、`:97-120`、`:129-131`、`:137-138`；T5）

全部在 `WH/domain`，只用标准库与 `shared`（archtest）。

- **目录**：`ExternalTypes()`（23 种，次序：issue 5、issue_comment 3、cycle 5、module 5、project 5）与 `InternalTypes()`（订阅者收的 30 种内部类型：33 种之中除 `issue.reaction_added`、`issue.reaction_removed`、`workspace.deleted`）；`KindOf(externalType)` 是五类开关之一。内部到外部：`issue.*` 同名五种；`issue.comment_*` → `issue_comment.*`；`issue.relation_*`、`issue.link_*`、`asset.attachment_*` → `issue.updated`；`planning.cycle_*` → `cycle.*`；`planning.module_*` → `module.*`；`project.*` 同名五种。
- **`changes`**（P2a spec §2.2 的“外部 `changes`”八条，逐条落到每个内部类型）：标量给 `old_value`、`new_value`；指向别的资源的只给 `old_id`、`new_id`；长文本与对象只给字段名；`sort_order`、`mention` 去掉；created、deleted、archived、unarchived 不带变化；关联在两端各一个外部事件，字段名是这一端读到的类型（R5），`new_id`/`old_id` 是另一端；链接是 `link`（值是地址）；附件是 `attachment`（id）；过了规则没有剩下的变化就不投（`issue.updated`、`cycle.updated`、`module.updated`、`project.updated`）。
- **合并**（`D:79`）：一次发布之内，同一个工作项的 `issue.updated` 合成一个，变化按事件的次序接起来，`occurred_at`、`actor_id` 取第一个；别的类型不合并。每个外部事件在映射时取一个新的 UUIDv7 作 `id`（`D:81`）。
- **负载**：信封 `{id, type, occurred_at, workspace_id, actor_id, data, changes}`（ping 没有 `changes`，`D:183`），`data` 由调用方给（渲染端口的 JSON，或下面的“已删”）；已删的 `data`：工作项、迭代、模块 `{id, project_id}`，评论 `{id, project_id, issue_id}`，项目 `{id}`；ping 的 `data` 是 `{webhook_id}`。序列化一次，正文即签名的字节。
- **签名**（`D:137-138`）：`Sign(secret string, t time.Time, body []byte) string` 答 `t=<unix 秒>,v1=<小写十六进制>`，`v1` = HMAC-SHA256（密钥是整个密钥字符串的 ASCII 字节，含 `nrv_whs_`；消息是 `"<t>.<正文>"`）。固定的测试向量（契约、Go 单测与 `e2e/fixtures/webhook.ts` 共用，T5 以独立的算法再核一次写进台账）：密钥 `nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8`（字节 0–31 的 base64url，不带填充），`t=1767225600`，正文 `{"id":"0193e4c2-7a00-7000-8000-000000000001","type":"webhook.ping","occurred_at":"2026-01-01T00:00:00Z","workspace_id":"0193e4c2-7a00-7000-8000-000000000002","actor_id":"0193e4c2-7a00-7000-8000-000000000003","data":{"webhook_id":"0193e4c2-7a00-7000-8000-000000000004"}}`（269 字节），`v1=4cd58b56a5ccfcaba0c30b715649c881283e6f4f09fb62571889df81b6b5ed09`。
- **重试**：`RetryDelay(delays []time.Duration, attempt int, jitter func() float64) time.Duration` 答第 `attempt` 次失败之后的间隔，加减 10%（`jitter` 由调用方给 [−1, 1]，测试注入两端）；`attempt` 越界（配置在排与投之间改短，任务行上的 `MaxAttempts` 还是旧的）取末项、小于 1 取首项，不 panic（River 在 recover 之外调 `NextRetry`，`river@v0.47.0/internal/jobexecutor/job_executor.go:147-178`、`:522`，re-106 m3）；`MaxAttempts(delays) = 1 + len(delays)`。
- **snooze 的退避**（re-106 I2 (b)）：`SnoozeDelay(snoozes int, jitter float64) time.Duration` = min(3 秒 × 2^`snoozes`, 60 秒) × (1 + 0.2 × `jitter`)，`jitter` ∈ [0, 1) 由调用方给；`snoozes` 是任务行元数据里 River 记的这个任务已 snooze 的次数（`job_executor.go:394-402`）；大数先比再乘，不溢出。
- **记录的规整**（re-106 I3）：`LogResponseBody(raw []byte) string`：取前 4096 字节，先把 `\x00` 换成 U+FFFD，再 `strings.ToValidUTF8(…, "\uFFFD")`（它不换 NUL：NUL 是合法的 UTF-8，PostgreSQL 的 `text` 却拒它），再按 UTF-8 边界截回 4096 字节之内；`LogRequestBody(body []byte) (string, bool)` 按边界截到 65536 字节、答是否截断；`Succeeded(status int) bool` 只认 200–299，0–99、600–999 与别的一样是非 2xx 的失败。
- **计数与停用的规则**（写成存储的一条 UPDATE，§2.7；领域只给判定）：成功清零（不为零时）；用尽重试或被挡加一，达到 `disable_after` 且仍启用即停用、原因 `failures`；已停用的不改原因（R9）。`Webhook.Subscribes(kind)` 判五类开关。
- **码**：`domain.ErrDeliveryDisabled`（409 `webhook.delivery_disabled`）、`domain.ErrLimitReached`（409 `webhook.limit_reached`，R23）。

### 2.6 负载的契约与 `webhooks:` 根（`D:107-116`、`:200`、`:256`；T6）

- **形状**（R2）：`api/modules/issue.yaml` 加 `WebhookIssue`（`IssueDetail` 的属性与 `required` 去掉 `is_subscribed`、`sub_issues_count`，其余逐个相同；明写的对象，不用 `allOf`），`api/modules/project.yaml` 加 `WebhookProject`（`Project` 去掉 `member_role`、`sort_order`、`cover_image_url`、`cover_image_url_expires_at`）；两个模块的 oapi-codegen 配置加 `output-options.skip-prune: true`（T2 证明今天的输出不变），于是 `gen.WebhookIssue`、`gen.WebhookProject` 生成为类型、供 T9 的映射用。`api/modules/webhook.yaml` 的 components 加：`WebhookChange`（`field` 必有，`old_value`、`new_value` 可空的串，`old_id`、`new_id` 可空的 uuid，四者可省，闭合）；`WebhookGone`（`{id, project_id}`）、`WebhookCommentGone`（`{id, project_id, issue_id}`）、`WebhookProjectGone`（`{id}`）；六个信封 `WebhookIssueEvent`、`WebhookIssueCommentEvent`、`WebhookCycleEvent`、`WebhookModuleEvent`、`WebhookProjectEvent`（`type` 是那一类的外部类型的枚举，`data` 是 `oneOf` 渲染的形状与已删的形状——渲染的形状以跨文件 `$ref` 指 `issue.yaml` 的 `WebhookIssue`、`IssueComment`，`planning.yaml` 的 `Cycle`、`Module`，`project.yaml` 的 `WebhookProject`）与 `WebhookPingEvent`；三个请求头参数 `X-Nerve-Event`、`X-Nerve-Delivery`、`X-Nerve-Signature`（签名的说明写算法与 §2.5 的测试向量）。
- **根**：`api/openapi.yaml` 加 OpenAPI 3.1 的 `webhooks:`，24 项（23 种外部类型与 `webhook.ping`），每项一个 `post`：`tags: [webhook]`、`summary`、三个请求头参数、必有的 `application/json` 请求体 `$ref` 到它那一类的信封、`responses` 只一个 `'2XX'`（P2b 的 Ruling：根只写在这里，形状在模块的 components）。
- **`apitest`**（P2b 交来，R3）：`rules_test.go` 的 `authoringViolations` 加走 `doc.Webhooks`，出站项的规则：只一个 `post`；`security` 不带或恰是空表（带任何方案即拒：P3b 加顶层默认的 `security` 之后出站项要写的正是空表，`D:199`，re-106 m8），不带 `x-problem-codes`、`operationId`（它们是给接收端的请求，不是 nerve 的操作）；`tags` 恰是 `[webhook]`；三个请求头参数都在、都必有；请求体必有、只 `application/json`、是 `$ref`；回答只 `'2XX'`；信封走既有的 `closedObject`。`rules_cases_test.go` 每条一个反例（`security` 带 `bearer` 是反例，`security: []` 是正例）。`apitest.Main` 与 `Operations()` 只管 `paths`，不改（出站项没有问题码可答，规则已拒它们带码）。
- **钉住**（新文件 `BS/webhook_contract_test.go`）：`WebhookIssue` 与 `IssueDetail`、`WebhookProject` 与 `Project` 的属性、`required`、每个属性的形状，差恰是 §3.2 表上去掉的字段；根的 24 个键恰是 `webhook.ExternalTypes()` 加 `webhook.ping`，每项信封的 `type` 枚举含它的键；`IssueComment`、`Cycle`、`Module` 作为 `data` 的形状在 §3.2 核过、不另立（`D:113-114`）。`redocly lint` 在根加入前后各跑一次，命中的差记台账交 P3b（`t6-lint-before`、`-after`，不进门禁）。
- `WH/module.go` 导出 `ExternalTypes()`（读 `domain`，同 `issue.EventTypes()` 的写法）。web 的 `schema.gen.ts` 随之重生成；`web/packages/api-client/test/client.test.mjs` 与 `tsc` 照跑。

### 2.7 `webhook_logs`、存储、删除守卫与 30 天保留（`D:181`、`:230`、`:233`、`:237-239`；T7）

- **迁移** `MIG/sql/00056_webhook_webhook_logs.sql`（R15）：`id uuid PK`；`webhook_id uuid NOT NULL REFERENCES webhooks ON DELETE CASCADE`；`owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE`（渲染时的所有者）；`delivery_id uuid NOT NULL`、`event_id uuid NOT NULL`、`event_type text NOT NULL`、`attempt integer NOT NULL CHECK (attempt >= 1)`；`request_url varchar(1024) NOT NULL`、`request_headers jsonb NOT NULL`、`request_body text NOT NULL CHECK (octet_length <= 65536)`、`request_truncated boolean NOT NULL`；`response_status integer`（0–999：`net/http` 交回的任何三位数照实记，越出 100–599 的照非 2xx 的失败算，re-106 I3）、`error_kind text`（`timeout`、`unreachable`、`blocked`）、两者恰有一个（`webhook_logs_outcome_check`）；`response_body text`（`octet_length <= 4096`，只在有状态时）；`duration_ms integer NOT NULL CHECK (>= 0)`；`created_at timestamptz NOT NULL`。索引：`(webhook_id, owner_id, created_at DESC, id DESC)`（按所有者的列表，也是 `webhook_id` 这条连带外键的不带条件的索引）、`(owner_id)`（`owner_id` 连带外键的惯例，`D:229`）、`(created_at)`（保留期）。没有 `workspace_id`、没有 `deleted_at`（`D:230`）。名字照 `<表>_<列>_idx`、`<表>_<列>_check` 的惯例，T7 定下写进 `webhookLogNames`。
- **授权**：`deploy/runtime-grants.sql` 加 `GRANT SELECT, INSERT, UPDATE, DELETE ON webhook_logs TO nerve_runtime;`（`TestTheGrantsFileCoversEveryRelationAndFunction` 对普通表要四项，`BS/runtime_role_test.go:214-216`）。`sqlc.yaml` 的 webhook 一段加迁移。
- **存储**（`WH/adapter/postgres`，查询都经 sqlc）：
  - `ActiveHooks(ctx, workspaceID)`：这个工作区启用着、未删的 Webhook 的 id 与五个开关，一条查询，走 `webhooks_workspace_id_active_idx`（格：`EXPLAIN` 在 `SET LOCAL enable_seqscan = off` 下是这个索引上的扫描）；
  - `HookForDelivery(ctx, id)`：一行（含已删的，答 `deleted_at`）：工作区、地址、开关、启用、所有者、密文、指纹；行不在（已物理清理）答没有，尝试即结束（re-106 m18 ④）；
  - `Disable(ctx, id, reason, owner uuid.UUID, keyID []byte)`：只对未删、启用、且判定所依的事实没变的行——`owner_not_admin` 带 `AND owner_id = $owner`，`secret_unavailable` 带 `AND secret_key_id = $keyID`；不中即不写，下一次尝试重判（事务①是 READ COMMITTED、不加锁，判定与停用之间别人接管或换了密钥，不能错停，re-106 m5）；`RecordFailure(ctx, id, limit)` 与 `ClearFailures(ctx, id)` 照 §2.5 写成各一条 UPDATE（`ClearFailures` 带 `AND consecutive_failures <> 0`）；三者都不碰 `updated_at`、`updated_by_id`（R9）；
  - `InsertLog(ctx, row)`；`ListLogs(ctx, webhookID, ownerID, after *cursor, limit)`（`WHERE webhook_id = $1 AND owner_id = $2`，倒序，多读一行判下一页）；`ExpireLogs(ctx, before time.Time, batch int) (int, error)`：`WITH doomed AS MATERIALIZED (SELECT id FROM webhook_logs WHERE created_at < $1 ORDER BY created_at LIMIT $2 FOR UPDATE SKIP LOCKED) DELETE …`（M7-M8-05 的教训）。
  - 格（`deliveries_test.go`、`logs_test.go`）：索引的 `EXPLAIN`；`RecordFailure` 在上限的前一次、恰在上限、已停用（原因不变）三格；`ClearFailures` 为零时不写（`xmin` 不变）；`Disable` 在所有者或指纹已变时不写；`InsertLog` 收状态 0、99、600、999 与规整过的回答体；列表只出这个所有者的行、游标跨页不重不漏；`ExpireLogs` 只删早于界的、一批至多 `batch`、别的连接锁着的行跳过；各 CHECK 的反例。
- **删除守卫**（`D:237` 不成立，P2b 交来；R15）：`BS/workspace_deletion_catalog_test.go` 的 `keysTo` 对 `workspaces` 认一条窄的例外——`webhook_logs (through webhooks)`，只在端点恰是 `webhook_logs.webhook_id → webhooks.id`（`ON DELETE CASCADE`）与 `webhooks.workspace_id → workspaces.id` 时；它不加进 `keys`（没有 `deleted_at`，删工作区时不盖章：行随 Webhook 的 60 天清理连带删、或 30 天到期先删，记录接口经已删的 Webhook 答 404）。反例 `TestKeysRequireExactWebhookLogEndpoints`：改端点、改成 `SET NULL` 各一格，`keysTo` 都失败于 “unsupported FK endpoints”。别的未知路径照旧失败。
- **`cleanup.expire_logs`**（`D:239`，R16）：`BS/expire_logs.go` 一个周期任务（`periodic` 队列、`RunOnStart`、间隔 `cleanup.expire_logs_interval`；周期的 ID 即类型 `cleanup.expire_logs`，`publishSnapshot` 按此认周期任务；`Timeout` 是预算加 5 秒，先例 `MOD/planning/adapter/river/delete_rows.go:66`），组合各模块的到期器（本段只有 webhook 的，界 = 业务时钟的 now − `webhook.log_retention`），每模块分批删到没有或用完 `cleanup.expire_logs_budget`；`app_serve.go` 的 `definitions` 加它。格（`BS/expire_logs_test.go`，任务以直接调用测，不等周期）：29 天的留、31 天的删（相对业务时钟）；批量 2 时三批删完；预算用完即停、下一次接着删；61 天前已删的 Webhook 带两行记录，清理之后它的记录随连带没了、别的 Webhook 的还在（re-106 m17）；运行角色删得动（`runtime_role_test.go:276` 的等待加 `cleanup.expire_logs`）。
- **启动任务的两份名单**（re-106 I4）：`cleanup.expire_logs` 是第 7 个随启动跑一次的周期任务。`BS/issue_draft_publish_test.go:157-158` 的 `publishSnapshot`（只把列出的周期类型当噪声）与 `BS/issue_world_test.go:105-109` 的 `waitForStartupRuns`（34 处调用）各加它，记“改已有测试”；不加，前者在它的启动那一行落进两次快照之间时红。`BS/purge_scale_fixture_test.go:50-53` 的同类名单不加：它等的是会锁项目与工作项的启动任务，`cleanup.expire_logs` 只删 `webhook_logs`。
- **`TestAllPeriodicJobsRun`**（`D:239`，M5-06d）：5 行 → 7 行，加 `asset.cleanup`（`cfg.Files.CleanupInterval`）与 `cleanup.expire_logs`；表的每行是按位置排的间隔，加两行即加两列；`queue <> 'periodic'` 的查询与“只跑了启动那一次”的名单加这两个类型。

### 2.8 排投递的订阅者（`D:124-125`、`:269`；T8）

- `WH/app/enqueue_deliveries.go`：`NewEnqueueDeliveries(hooks ActiveHooks, deliveries Deliveries, enabled bool, newID func() uuid.UUID) shared.EventSubscriber`，名 `webhook_enqueue_deliveries`，`Types` 是 `domain.InternalTypes()`，`HandleAll`。总开关关着：什么都不做。否则 `domain` 映射与合并；没有外部事件：不查询；有：每个工作区一次 `ActiveHooks`，对每个外部事件、每个订阅了它那一类的 Webhook 一个投递（投递 id 新取 UUIDv7），一次 `Deliveries.Enqueue`。出错照既有做法回滚整个写。
- `WH/adapter/river`：`DeliverArgs`（`Kind() = "webhook.deliver"`，`InsertOpts` 的队列 `webhook`）只带投递 id、外部事件 id、外部类型、时刻、工作区、执行者（可空）、资源的类与 id、变化（不带 HTML，`D:124`；不带项目，R4）与 Webhook 的 id；`Enqueue` 以 `InsertManyTx`（`jobInserter`，`BS/job_inserter.go:43-49`，即 `InsertManyFastTx`）一次插入，`MaxAttempts` 取 `Enqueueing.MaxAttempts`（下一条），执行者为空的写优先级 4、否则默认（通知的先例，`MOD/notification/adapter/river/fanout.go:32-33`）；`BS/job_inserter.go:27-33` 的编译期断言照先例加 webhook 的一条。
- `WH/module_events.go`：`Subscribers(ports Provided, inserter riveradapter.Inserter, enqueueing Enqueueing)` 答 `[webhook_forget_deleted_workspace, webhook_enqueue_deliveries]`，`webhook.Enqueueing{Enabled bool; MaxAttempts int}`（R21；`Deps.RetryDelays` 到不了 `Provide` 阶段的订阅者，re-106 m2）；`BS/events.go` 的 `eventSubscribers` 加参数 `webhookEnqueueing webhook.Enqueueing`，`app_ports.go:63` 传 `{Enabled: cfg.Webhook.DeliveryEnabled, MaxAttempts: webhook.MaxAttempts(cfg.Webhook.RetryDelays)}`。
- **守卫**：`TestTheAppsEventSubscribers` 加第 15 行（`webhook_enqueue_deliveries`、`all`、30 种），第一格 fourteen → fifteen；第二格照 `SRa` §7 第 4 条改写为“P2a 的九个新类型只有 `webhook_enqueue_deliveries` 收”。单测：没有外部事件 0 次查询、一个工作区的 N 个事件 1 次查询；总开关关着 0 次；任务行的 `max_attempts` 是配置的个数加一；回滚由组合测试证。组合（新文件 `BS/webhook_enqueue_test.go`）：建一个订阅了 issue 的 Webhook（地址是 `127.0.0.1` 的字面量），一次 PATCH 之后 `river_job` 里恰一个 `webhook.deliver`、参数照上、队列 `webhook`、优先级 1；一个失败回滚的写之后没有任务；`webhook.delivery_enabled=false` 的世界没有任务；系统的写（自动归档）优先级 4、执行者为空。本 Task 之后任务还没有 worker（T10 才加，`EnqueuedKinds` 在 T10 登记）：`webhook` 队列取到 `webhook.deliver` 即记 “Unhandled job kind”、照 River 的默认曲线重排，只在分支的中间提交里，属预期（re-106 o8），组合测试只看行的类型与参数。夹具里启用着、订阅了 issue 的 Webhook（`BS/webhook_fixture_test.go:17-27` 的 `seedWebhook`、矩阵的种子）今天不会被排任务（种子之后的写走丢弃事件的路由）；`seedWebhook` 的说明记一句，T8、T10 的扫查带上删除与清理的测试（re-106 o7）。

### 2.9 三个模块的渲染端口（`D:107-117`、`:160-172`、`:274-276`；T9，逐模块一个提交）

- **共同的形状**（R6）：`shared/rendering.go` 定 `Rendering{Seen RenderSeen; JSON []byte; ProjectID, IssueID uuid.UUID}`，`RenderSeen` 是 `RenderVisible`、`RenderGone`、`RenderHidden`。每个端口的输入是读者的账户 id 与资源 id，在调用方给的事务里读（`postgres.DB(ctx, …)` 取 ctx 的事务；worker 给的是 webhook 的 `ReadTx`，REPEATABLE READ、READ ONLY，与读接口同一隔离，R6；端口自己不开事务、不取凭据锁、不签地址、不经读用例），以 `shared.Authorizer` 与 `shared.Actor{UserID: reader}` 判（`access/app/authorizer.go:32-56` 只读 `UserID`）；`ErrNotVisible` 与 `Forbidden` 都是 `RenderHidden`；行不在（已物理清理）也是 `RenderHidden`（判定表：不投）。已软删的行按它判可见，可见即 `RenderGone`（附判定用的 `ProjectID`、评论另附 `IssueID`），`JSON` 为空，由 webhook 的领域组 `data`。
- **issue**（`MOD/issue/app/webhook_render.go`；映射在 `adapter/http/webhook_render.go`）：
  - `RenderIssue`：新查询读这一行的工作区、项目、创建者、`deleted_at`（含已删）；判 `issue.read`（`Target` 带 `CreatorID`），授权给了 `OwnOnly` 而创建者不是读者即 `RenderHidden`（`domain.Issue.HiddenFrom`，`MOD/issue/domain/issue.go:130`）；未删的经 `GetIssue` 与附件的计数（`projectAttachments`）、收集箱的 `AsOf`（不按读者藏 `duplicate_to_id`）组成 `domain.Issue`，映射成 `gen.WebhookIssue`：`parent_id`、`intake.duplicate_to_id` 给存着的 id（`D:111`）。
  - `RenderComment`：新查询读评论的项目、所属工作项与它的创建者、评论与工作项的 `deleted_at`；按所属工作项的行判（同上）；评论与工作项都未删：照 `ListIssueComments` 给一行的同一读法映射成 `gen.IssueComment`；任一已删：`RenderGone`，附 `ProjectID`、`IssueID`。
- **planning**（`MOD/planning/app/webhook_render.go`）：`RenderCycle`、`RenderModule`：新查询读行的工作区、项目、`deleted_at`（含已删）；判 `cycle.read`、`module.read`；未删的照读接口的读法（`get_cycle.go:25-36` 的 `readCycle` 以业务时钟与项目的时区给状态；`get_module.go:25-36`）映射成 `gen.Cycle`、`gen.Module`。
- **project**（`MOD/project/app/webhook_render.go`）：`RenderProject`：未删的判 `project.read`，以 `Projects.GetProject(ctx, id, reader)` 读（读接口去掉凭据锁与写闸门的那一半，`get_project.go:26-76`），映射成 `gen.WebhookProject`（不经 `withProjectImages`，没有签名的封面地址）。已软删的（任何项目事件，R8）：判“删除前读得到”（R7），读得到即 `RenderGone`（`data` 由领域组成 `{id}`）；它的三项（工作区管理员、删除那一刻的有效成员、公开项目里工作区的成员或管理员）各有格，另一格：删除之前已被移出项目的成员读不到（移出是结束成员关系——`is_active` 为假、行留着；删项目时以同一刻软删全部成员行，所以他那一行的 `deleted_at` 与项目的相同，挡住他的是 `is_active`；另一时刻删的行由 `deleted_at` 挡，两个条件各有一格，re-106 m11，T9 核实）。
- **导出**：`issue`、`planning`、`project` 的 `Module` 各导出 `WebhookRenderer()`（`New` 之后才有，先例 `(*Module).PlanningTransfer()`，`MOD/issue/module.go:325-327`）。按资源的类分派的 `BS/webhook_renderer.go` 与 webhook 的 `app.Renderer` 一起在 T10 建（re-106 m9：在 T9 里它没有使用者，`unused` 会报）。
- **格**：各模块的用例单测（假的仓储与授权：判定表的五行、`OwnOnly`、`Forbidden`、未知的行）；仓储的格（含已删的读、项目已删时 `Authorizer` 答不可见）；映射的格以 `apitest.Load(t).CheckSchema` 核 `WebhookIssue`、`IssueComment`、`Cycle`、`Module`、`WebhookProject`，并核 JSON 里没有被去掉的键。与读接口的逐格对照、无会话照样渲染在 T13。

### 2.10 投递的 worker（`D:125-132`、`:137-140`；T10）

- `WH/app/deliver.go` 的 `Deliver`（一次尝试，R10–R12）：
  1. 总开关关着：结束（不读、不发、不写、不计）。
  2. 在途限流（`WH/app/limiter.go`，进程内，两层：按 Webhook id 至多 1 个；按工作区至多 `max(1, jobs.webhook_workers − 1)` 个，由 bootstrap 从配置推出、经 `Deps.WorkspaceInFlight` 给，不加配置键，re-106 I2 (a)）：两层都取到才算取到；取不到即答“稍后”（worker 以 `river.JobSnooze(domain.SnoozeDelay(任务元数据的 snoozes, 抖动))`：3 秒起、翻倍、封顶 60 秒；snooze 不算尝试，re-106 I2 (b)）；取到则以 `defer` 放开两层（出错、超时、panic 都放开：River 接住 worker 的 panic，`job_executor.go:190`，不放开这个 Webhook 就一直占着，re-106 m4）。
  3. 事务①（webhook 的 `Tx`，READ COMMITTED，短）：`HookForDelivery`；行不在、已删、停用（ping 除外）、这一类关掉：结束。所有者：`Authorizer.Authorize(ctx, shared.Actor{UserID: owner}, webhook.write, {WorkspaceID})` 不过即 `Disable(owner_not_admin, 读到的所有者)`、结束。`Sealer.Open(密文, id[:])` 出错即 `Disable(secret_unavailable, 读到的指纹)`、结束。提交。
  4. 渲染（webhook 的 `ReadTx`，REPEATABLE READ、READ ONLY；事务①提交之后才开，两者先后各用一条连接、不同时占两条，re-106 m6）：`Renderer.Render(ctx, 事务①读到的所有者, 资源)`：`RenderHidden` 结束（不写记录）；`RenderGone` 由领域组已删的 `data`；`RenderVisible` 用它的 JSON。
  5. 事务之外：领域组信封、序列化一次；`t` 取运行时钟；签名；请求头 `Content-Type: application/json`、`User-Agent: Nerve-Webhook/<版本>`、`X-Nerve-Event`、`X-Nerve-Delivery`（投递 id，重试不变）、`X-Nerve-Signature`；经 Webhook 的出站实例 `Post`。
  6. 事务③：`InsertLog`（`owner_id` 是事务①读到、渲染所用的那一位，事务③不再读 Webhook 行取它——POST 在途时被接管，这一行仍归渲染时的所有者、新所有者看不到，re-106 I1；第几次是任务行的 `Attempt`；地址、请求头；请求体与回答体照 §2.5 的规整；回答状态照实记 0–999，或错误类；耗时）；`Succeeded(status)`：`ClearFailures`；被挡（`ErrBlocked`）：`RecordFailure` 并答“终止”（worker 以 `river.JobCancel`）；别的失败（含 0–199 与 300–999 的状态）：最后一次尝试时 `RecordFailure`，答“重试”（worker 返回错误，River 照 `NextRetry` 排下一次）。“最后一次”以任务行的 `Attempt >= MaxAttempts` 判，不以现在的配置判（River 自己也这样判，`job_executor.go:513`，re-106 m3）。
  - 通则（re-106 I3）：记录里来自接收端的每一列先规整到列的约束之内，事务③不因接收端答了什么而失败。
- `WH/adapter/river/deliver_worker.go`：`Work` 调 `Deliver`，答“稍后”时以 `river.JobSnooze(domain.SnoozeDelay(snoozes, 抖动))`，`snoozes` 读任务行元数据里 River 记的数（re-106 I2 (b)）；`NextRetry` 照 `domain.RetryDelay`（抖动取 `math/rand/v2`），`Timeout()` 30 秒（10 秒的 POST 加复核、渲染、记录三段短事务）；`webhook.Jobs()` 注册它、`EnqueuedKinds()` 登记 `webhook.deliver`。
- **端口**：`app/ports.go` 的 `Sealer` 加 `Open`（`BS/webhook_ports.go` 的 `webhookSealer` 照办）；`Renderer`（`BS/webhook_renderer.go` 的 `webhookRenderer` 按资源的类分给 T9 的五个方法，自 T9 挪来，re-106 m9）；`Poster`（`BS/webhook_ports.go` 的 `webhookPoster` 包 Webhook 的出站实例，即 `w.webhookOutbound`）；`Deps` 加 `Renderer`、`Poster`、`DeliveryEnabled`、`RetryDelays`、`DisableAfter`、`WorkspaceInFlight`、`Version`。
- **接线**：`BS/app_modules.go` 把 `w.hooks = w.webhookModule()` 挪到 `w.proj = w.projectModule()` 之后（渲染端口要 issue、planning、project 的 `New`），说明改写，`Deps` 给 `ReadTx`（已传，`app_modules.go:111`）、`WorkspaceInFlight`；`app_serve.go` 的 `definitions` 加 `w.hooks.Jobs()`、`EnqueuedKinds` 加 `webhook.EnqueuedKinds()`。
- **格**：用例单测（假的端口）：七种结束各不发请求、不写记录（开关、已删、停用、类关掉、所有者降级、解不开、读不到），降级与解不开的停用各带对原因与所依的事实；限流两层：这个 Webhook 占着、这个工作区占满（别的工作区照取）各答稍后、不读，`Poster` 或 `Renderer` panic 之后两层都取得到；渲染在 `ReadTx` 里、事务①提交之后（假的 `Tx`、`ReadTx` 记调用序列：`Post` 在三段事务之外）；2xx 清零、3xx、500 与 999 重试、最后一次计数、被挡终止并计数；`Post` 期间所有者换成乙，`InsertLog` 收到的仍是甲（re-106 I1）；配置的间隔在排与投之间由 5 个改成 2 个，第 3 次失败不越界、按任务行的 `MaxAttempts` 判最后一次（re-106 m3）；回答体含 `\x00` 照样写一行、算成功。worker 单测：`NextRetry` 的上下界、`Timeout`、snooze 的间隔读任务元数据的 `snoozes`、三种答法映射成 River 的三种。组合（新文件 `BS/webhook_delivery_test.go` 的第一个测试与接收端帮手 `BS/webhook_receiver_test.go`）：建 Webhook、PATCH 一个工作项，接收端收到一次 `issue.updated`，签名以建时答的密钥验得过，`webhook_logs` 一行。

### 2.11 ping 与投递记录（`D:182-183`、`:250-251`；T11）

- **契约**（`webhook.yaml` 与 `api/openapi.yaml` 的两条路径）：`pingWebhook`（`POST /api/v0/webhooks/{webhook_id}/ping`，202，回答 `WebhookPingAccepted{delivery_id}`；`x-problem-codes: [webhook.not_found, forbidden, webhook.delivery_disabled]`）；`listWebhookDeliveries`（`GET /api/v0/webhooks/{webhook_id}/deliveries`，`Limit`、`Cursor`，200 `WebhookDeliveryPage{data, next_cursor}`；`x-problem-codes: [validation_failed, webhook.not_found, forbidden]`；游标照 `listApiTokens`，坏游标是结构错的 400）。`WebhookDelivery`：`id`、`delivery_id`、`event_id`、`event_type`、`attempt`、`request_url`、`request_headers`（五个属性 `Content-Type`、`User-Agent`、`X-Nerve-Event`、`X-Nerve-Delivery`、`X-Nerve-Signature` 的闭合对象，都必有；作者规则 `closedObject` 不收映射的形状，re-106 m7）、`request_body`、`request_truncated`、`response_status`（可空，0–999）、`error_kind`（可空的枚举）、`response_body`（可空）、`duration_ms`、`created_at`。
- **用例**：`Ping`：判定（`getWebhook` 的 404、403，`webhook.write`）→ 总开关关着 409 → 照 `locks.go` 的锁（工作区 `FOR SHARE`、Webhook `FOR UPDATE`、锁下再判定）在事务里 `InsertTx` 一个 `webhook.ping`（`MaxAttempts` 1），不改所有者（`D:155`）；答投递 id。`ListDeliveries`：判定（`webhook.read`）→ `ListLogs(webhook, 调用者, …)`；只出调用者是所有者的行（`D:182`）。
- **每个工作区的 Webhook 数上限**（re-106 I2 (c)，R23）：`createWebhook` 在判定与请求体之后、`Admit` 之前先数一次这个工作区未删的 Webhook（`CountWebhooks`，`WH/adapter/postgres/queries/webhooks.sql` 加一条），达到 `webhook.max_per_workspace` 即 409 `webhook.limit_reached`（不为超限的建解析地址）；事务里在工作区的行上取 `FOR NO KEY UPDATE`（与另一个建互斥；更新、删、换密钥、ping 照旧 `FOR SHARE`），锁下再数一次。契约 `createWebhook` 的 `x-problem-codes` 加它；`Deps` 加 `MaxPerWorkspace`（`BS/app_modules.go` 给）。P2b 的 `WH/app/create_webhook_test.go` 的调用序列多“数”两步，记“改已有测试”。
- **`webhook.ping` 的 worker**：同一个 `Deliver`，以 ping 的选项：停用着的照发（已删的不发）；所有者与密钥的复核照样（不过照样停用）；`data` 是 `{webhook_id}`、`actor_id` 是发起者；不计连续失败、不重试（`MaxAttempts` 1，失败也不 `RecordFailure`）；记录照写、`owner_id` 是这一刻的所有者；同样占在途位。
- **HTTP 与接线**：两个处理器、`Register` 的两条路由、`Jobs()` 加 ping 的 worker、`EnqueuedKinds()` 加 `webhook.ping`。
- **矩阵**（`BS/permission_matrix_webhook_test.go`，`write: true` 加 `prepare`，照 P2b spec R10）：6 行 36 格——`createWebhook` 的“到了上限”（`prepare` 以 SQL 把 acme 种到 5 个；管理员 409 `webhook.limit_reached`，成员与访客 403，别的 404）、`pingWebhook` 的“自己的”与“另一位管理员的，不接管”（202，`check` 核所有者不变）、`pingWebhook` 的“总开关关着”（`config` 关它；管理员 409 `webhook.delivery_disabled`，成员与访客 403，别的 404：判定先于开关）、`listWebhookDeliveries` 的“自己的”与“另一位管理员的”（`prepare` 以 SQL 种两位管理员各自为所有者的记录；`check` 核每个调用者只看到 `owner_id` 是自己的行，另一位管理员的那一行谁也看不到）。`cellAccepted`、`cellLimitReached` 定在这个文件里。格数比 T2 恰多 36。P2b 的矩阵种子每个工作区至多 2 个（`permission_matrix_webhook_test.go:40-43`），test 的上限 5 容得下“新地址”那一行的建。
- **文案**：`webhook.delivery_disabled`、`webhook.limit_reached` 进 `PROBLEM_MESSAGES` 与两份 `errors.json`（`errors.webhook_delivery_disabled`、`errors.webhook_limit_reached`）。
- **拒绝表**：`WH/adapter/http/refusals_test.go:54-66` 照现有写法加两个新操作与两个新码（`apitest.Main` 要每个声明的码被答到，re-106 m14 ④）。
- `BS/webhook_locks_test.go:36-46` 的写的清单加 ping（它取同样的锁）；另加一格：一个建在锁下时，另一个建等工作区的行（照该文件观察锁等待的写法）。

### 2.12 组合测试：投递的全链（K2–K5、K9 的投递时；T12）

`httptest` 的接收端起在 `127.0.0.1`（R18），test 配置的间隔 1 秒，不 sleep 等结果（轮询 `river_job` 与 `webhook_logs` 的状态，带时限）。

- **`webhook_delivery_test.go`（续写）**：第一个测试另核接收端收到的请求头集合：Go 自己加的 `Host`、`Content-Length`、`Connection`（出站的传输不保持连接）与那五个之外没有别的（`Post` 关了压缩，没有 `Accept-Encoding`；没有 `Cookie`、`Authorization`，re-106 o2）。接收端答带 `\x00` 的 200：只发一次、一行记录、算成功；答 999：记 999、算失败（re-106 I3）。K2：23 种外部类型逐个由一个写触发一次（订阅了的 Webhook 恰收一次，没订阅那一类的不收）；信封以 `CheckSchema` 核它的形状；执行者为空的写 `actor_id` 是 `null`；同一外部事件投到两个 Webhook 的 `id` 相同、投递 id 不同；回滚的写不投；请求头与签名（篡改正文或 `t` 验签失败）。
- **`webhook_cascades_test.go`**：K3：迭代转移、分诊（接受带 `intake`）、链接、附件各让工作项一个 `issue.updated`；一次加 N 条关联：请求所在的工作项一个（N 条变化）、另外 N 个各一个；迭代、模块删除只投父事件；删标签、移出项目成员、表情、模块链接不投。附件增删各一次、没有签名地址（M5-M8-04）。
- **`webhook_retry_test.go`**：K5：500、超时、连不上按间隔重试，同一个 `X-Nerve-Delivery`，`attempt` 1、2；3xx 不跟随、算失败；用尽重试计数加一，三次（test 的 `disable_after`）即停用为 `failures`；一次成功清零；停用或删除之后到点的尝试不发请求即结束；停用之后在下一次尝试之前又启用的照发；重新启用清零（P2b 的 PATCH）。
- **`webhook_blackhole_test.go`**（re-106 I2 (d)）：① 一个接收端收了连接不回答（黑洞），另一个 Webhook 的投递在它自己的时限之内送到；② 同一个工作区 5 个黑洞（test 的 worker 5 个、按工作区的上限 4），另一个工作区的 Webhook 在时限之内送到——量的是只有 5 个任务时工作区的位留出的那个 worker，不是大批新到期的积压排在前面时的等待（R12 的已知限制）；③ 一个黑洞的 Webhook 积压 200 个任务（以 `InsertManyTx` 直接排），各 snooze 两次之后每个等着的任务被推到它上一次被取之后至少 5 秒（读 `river_job` 的 `scheduled_at` 对 `attempted_at`，两边都是 River 写的时刻，不设墙钟的上限；去掉退避是 3 秒），另一个 Webhook 的投递照旧要送到、用时只记——证的是 snooze 的退避，不是别的投递不受到期积压的影响（修复轮照整审观察 1 改）；② 的时限由 T12 在台账里以有、无那一层各量三次定下（有的最慢值的两倍，且小于没有的最快值；Ruling）。请求期间不持事务与连接（`D:128`）：黑洞的那一次尝试期间多次采样，`pg_stat_activity` 里这个程序没有 `idle in transaction` 的连接，且池的已借出数出现过低于占满的读数（River 自己取任务与监听也借连接，不比“回到尝试之前”，re-106 m18 ②）。等满 `postLimit` 的只留①一格，各格在断言之后由接收端关掉连接（不让停机等满 `ShutdownTimeout`，re-106 m10）。
- **`webhook_outbound_wiring_test.go`**：投递走 Webhook 的出站实例（`outbound.allow_cidrs` 置空、`webhook.allow_cidrs` 是 `127.0.0.1/32`，照样送到）；库里把这个 Webhook 的地址直接改成固定拒绝表里的字面量（绕过 `Admit`，模拟 DNS 改指之后的拨号）：那一次尝试写一行 `error_kind = blocked`、没有请求到达任何接收端、任务被取消、计数加一；总开关关着：已排的任务不读、不发、不写即完成，新的写不排。
- **`webhook_ping_test.go`**：ping 投一次、不重试、不计数；停用着的也投；总开关关着 409；记录的 `owner_id` 是所有者而不是发起 ping 的另一位管理员。
- **`webhook_relation_readings_test.go`**：webhook 领域给关联的另一端读的类型，与 issue 的 `RelationType.Reversed()` 对四种类型逐个相同（R5 的接线一级守卫）。

### 2.13 组合测试：可见、记录与渲染的对照（K6、K7、§3.6 的判定表；T13）

- **`webhook_visibility_test.go`**（`D:172` 的三类负例）：① 所有者在项目 P 里是只看自己的访客：别人建的工作项被改了又删，两次都不投、不写记录；他自己建的照投，删后 `data` 是 `{id, project_id}`；② 父项、关联的另一端在所有者读不到的项目里：变化里只有 id（没有名字与编号），另一端的 `issue.updated` 不投；③ 项目删除时在途的事件（排着、还没尝试）不投、不写记录，`project.deleted` 对删除前读得到它的所有者照投（含不是成员的公开项目，`data` 是 `{id}`），所有者不是成员的私有项目也照投（工作区管理员一项，R7；`t13-mut-before-deletion` 的失败处，re-106 m11）。另：工作项在尝试之前被软删，照投、`data` 是 `{id, project_id}`；评论另带 `issue_id`。
- **`webhook_owner_test.go`**：所有者降为成员、离开工作区、被停用：下一次尝试停用为 `owner_not_admin`、不发请求；所有者的全部会话与 PAT 都撤销之后照样渲染、送到（`D:274`）；换了签名密钥（以另一把 `testKeyPEM` 起程序）：停用为 `secret_unavailable`、不发请求，换密钥之后恢复、照投（`D:140`、K15 的一半）。
- **`webhook_deliveries_owner_test.go`**（S2，`D:182`）：所有者甲是私有项目 P 的成员，乙是不是 P 成员的管理员：P 的事件投到甲的地址、记录里有 P 的工作项；乙经记录接口看不到这些行；乙改这个 Webhook 的地址即接管，之后 P 的事件不再投（乙读不到 P）、乙只看得到接管之后的行。在途的接管（re-106 I1）：接收端的处理函数里以乙的凭据 PATCH 这个 Webhook 的地址、再答 200——那一行记录归甲，乙经记录接口看不到，甲看得到。
- **`webhook_render_parity_test.go`**（`D:274`，R6）：以矩阵的读者逐格比对（re-106 m13）——工作项与评论用 `issueColumns`（`BS/permission_matrix_issue_columns_test.go:39-41`，17 位，含只看自己的访客），迭代与模块用 `cycleColumns`（`permission_matrix_cycles_test.go:40-42`），项目用 `projectColumns`（`permission_matrix_columns_test.go:45-46`，12 位）；资源里含收集箱里的工作项、已归档的工作项与归档的项目各一（读规则在这几处有分支）：渲染端口答 `RenderVisible` ⇔ 读接口 200，两者共有的字段相同；只看自己的读者在 `parent_id`、`intake.duplicate_to_id` 上的差（读接口按他的可见置空、渲染给存着的 id）是判定表的规定，测试里逐格写明。`project.deleted` 的“删除前读得到”直接调端口，以 `projectColumns` 的读者（含非管理员）与删除之前 `GET /projects/{id}` 的 200 逐格相同（R7 的接线一级守卫：`sees` 的成员、公开两项只有这里走得到，各有变异）；另一格：删除之前已被移出项目的成员读不到。
- **`webhook_payload_leaks_test.go`**（`D:116`、`:119`）：带附件、描述里有图片的工作项与带封面的项目：`data` 与 `webhook_logs.request_body` 里没有签名的查询参数、没有邮箱、没有 §3.2 去掉的字段。

### 2.14 e2e 的接收端与故事（M2-5，`D:363`；T14）

- `e2e/fixtures/webhook.ts`：在 `createWebhook` 之外加普通函数 `startWebhookReceiver()`（Node 的 `http` 起在 `127.0.0.1:0`，记下每个请求的头与原始正文，可设下一次的回答状态，`close()`）与 `verifyWebhookSignature(secret, header, body, now)`（`node:crypto`，同 §2.5 的算法；头按逗号分成 `键=值`，恰一个 `t`，`v1` 可有几个、任一个对即过，不认识的方案忽略，缺 `t` 或没有 `v1` 即不过；`|now − t|` 超过 300 秒即不过；比较先比长度再 `crypto.timingSafeEqual`——常量时间测不出来，整分支审查的清单加这一项，re-106 m16）；`e2e/fixtures/test.ts` 加一个测试级的 fixture `webhookReceiver`（M2 交接 §5 的写法：普通函数，再接成 fixture）。
- `e2e/stories/webhook/k2-webhook-delivery.spec.ts`（新目录，`playwright.config.ts` 的 `testDir` 是 `stories`）三条（API，chromium 项目里跑；页面在 P4）：① 测试向量验得过、篡改正文或 `t` 验不过、`t` 与 `now` 差 5 分钟以上验不过；ping 收到 `webhook.ping`、签名以建时答的密钥验得过、`GET …/deliveries` 有一行、库里 `webhook_logs` 那一行的所有者与状态；② 订阅 issue 的 Webhook：建、改、删一个工作项各收一次，`data` 没有 `is_subscribed`、`sub_issues_count`、邮箱，删除的 `data` 是 `{id, project_id}`；③ 接收端第一次答 500、第二次 200：两行记录、同一个投递 id、`attempt` 1 与 2。默认套件 605 → 608。

### 2.15 写入基准之后、阶段记录、文档与检查点 1（T15，主控）

- **写入基准之后**（`D:359`，R20）：主控在基线 `d1db1682` 上建一个临时 detached worktree（用完删），与分支交替各跑两次：`t15-bench-base-1`、`t15-bench-branch-1`、`t15-bench-base-2`、`t15-bench-branch-2`（同 T2 的命令，证据目录在 `L`）。判：分支的 (i) 或 (ii) 的 p95 在两对里都高过同一对基线的 1.3 倍，停下查、报告主控；否则记进 `SR` §4.7，与 `t2-bench` 并列。
- **池的等待**（`D:359`）：台账的探针 `L/probes/zz_probe_pool_wait_test.go`（拷进 `BS` 跑、跑完删）：同一个基准世界加 6 个订阅了 issue 的 Webhook、各指一个黑洞接收端（按工作区的上限之下 4 个 worker 被它们占着；顺带看这个上限的取值合不合适，re-106 o12），跑同样的 PATCH 对，记 p50 / p95 / 最大与 `pgxpool.Stat` 的 `EmptyAcquireCount`、`AcquireDuration` 前后；只记录、不设线，进 `SR` §4.7，交 P8。
- **处理结果（M8/P2c）**：`HO8/M2-closeout.md` §5（关闭：`webhook.ts` 照写法加入、T14 的故事用它核负载与签名）；`HO8/M3-closeout.md` §1 的“事件”（项目、工作项一半的事件有接口版本的故事：T14 与 T12；工作区、成员的事件在 v0 之后，`D:436`）；`HO8/M4-closeout.md` 的 M8-01（kind/args 登记、提交/回滚、批量删除入口只发父事件、系统 actor、泄漏边界、重试与重复投递，逐项指 T8、T10、T12、T13 的证据；关闭）与 M8-02（独立危险地址、全部 DNS、每跳、无危险 dial 的反例与运行配置：T1、T4、T12 与 P2b 的格；部署说明随 P7b 的 README，写“继续（P7b）”）；`HO8/M5-closeout.md` 的 M5-M8-04（增删各一次、回滚不投、重试同一投递 id、没有签名地址：T12、T13；关闭）与 M5-M8-06 的 `TestAllPeriodicJobsRun` 一条（T7；关闭）。
- **文档**：`docs/v0/plane-diff.md` 二·按表加 `webhook_logs` 一行；三·接口差异加 ping 与投递记录一行；四·行为差异的“Webhook 负载”一行（`:336`）改写为 Nerve 的做法（外部目录、按所有者的可见、签名、重试与停用、记录按所有者读、30 天）。`D:237` 的“`webhook_logs` 只指向 `webhooks`，不在守卫的范围”改为照 §2.7 的窄例外；`D:517` 照进度改（`D:124`、`:127` 已在 re-106 的修正轮改过）。`SR` §1–§8；§7 写已知限制（re-106 I2 (e)；T15 写的是轻的一句，整审之后改实，见 R12 与 `SR` §7 第 6 条）、每次写的扇出至多“外部事件数 × `webhook.max_per_workspace`”。
- **检查点 1 与分支 CI 2**：照 §2.16。

### 2.16 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（gen-check、lint-go 经台账的 `BIN_DIR`、三路 `test-shard`、lint-web、knip、test-web、build+e2e）。`L/pages.txt` 为空（R19）：页面不变；e2e 的新故事是 API 的，在 build+e2e 的默认套件里以 chromium 跑。
- **旧测试的扫查**：T3–T14 的 GREEN 各有按领域的一项（plan 给 `-run`）；T11 之后、T12 之前主控在本机跑一次三路（`mid-test-shard0`–`2`）。
- **检查点与 CI**：0（T2 之后）；本机三路（T11 之后）；分支 CI 1（T14 之后）；1（T15）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **快核**（`L/cp1-quick.sh`，基线 `d1db1682`）：`<p>-default-list` 608；`<p>-e2e-scope` 恰是 `e2e/fixtures/test.ts`、`e2e/fixtures/webhook.ts`、`e2e/stories/webhook/k2-webhook-delivery.spec.ts`，与分支 CI 1 之后主控改了期限的 `e2e/stories/collaboration/h5-notification-list-page.spec.ts`（`c20122e3`，阶段记录 §5）；`<p>-web-scope` 恰是四个文件（`error-messages.ts`、两份 `errors.json`、`schema.gen.ts`）；`<p>-ci-scope`（`.github`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/keywords.json` 不变）。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；30 天、59/61 天都相对业务时钟。测试向量的 `t=1767225600` 与正文里的时刻只是输入（验签的格不与当前时刻比；“相差 5 分钟以上拒”的建议是接收端的事，在 README，P7b），合乎规则。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN 让 DNS 不可信（R18）；别的红先查根因。
- **CI 的预估**（照 P1b 阶段记录的算法，`docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md:116`、`:352`：最快的样本乘 1.27–1.30，增量也乘 1.30；re-106 m10）：P2b 四次 CI 里第 1 路 bootstrap 最快的是 main CI 的 624.682 秒，乘 1.27–1.30 是 793–812 秒，一个新测试不加已是 66–68%。新的 bootstrap 顶层测试约 32 个，投递的那些不止 3–6 秒（等满 `postLimit` 的一格 10 秒、用尽重试的三个投递各 6 次、snooze、停机），按一倍算第 1 路增量约 +60–110 秒，再乘 1.30、加矩阵多的 36 格与 `TestAllPeriodicJobsRun` 多的两行，第 1 路约 **870–955 秒，go test 20 分钟的 73–80%**，贴着八成的线；第 2 路（0.40）约 +65–120 秒，自 492.930 起约 560–650 秒；第 0 路的作业 749 加新包与 lint 约 60 秒与它的那份 bootstrap，约 830 秒（25 分钟的 55%）；e2e 一片 1141 + 约 45 秒 → 约 1190 秒（35 分钟的 57%）；web 作业不变。照规矩过八成才是负责人的问题；先告知负责人“P2c 之后第 1 路可能到线”（§7），T12 量完新测试当场以 `t12-new-tests-json` 的墙钟与桶重算三路，过八成即停下报告（不等分支 CI 1），写成负责人的问题，不自行改切点、期限或作业结构。
- **受影响的旧测试与测试一侧的入口（总表）**：

| 处 | 改法 | Task |
|---|---|---|
| `PF/outbound` 的既有测试 | 不改；名单与 `t2-outbound` 比只多不少 | T1、T4 |
| `PF/jobs/jobs_test.go:139`、`:184`、`:224`、`:253`，`registration_test.go:35`、`:82-86`，`queues_test.go:35` | `DefaultWorkers`/`PeriodicWorkers` → `Queues`，断言不变；`registration_test.go:82-86` 的表照新的拒法改两格的字面 | T3 |
| `PF/config/jobs_test.go:23-25`、`:51-53` | 表加 `jobs.webhook_workers` | T3 |
| `PF/config/purge_test.go:27`、`:34`、`:42`（整组比 `CleanupConfig`） | 期望加 `ExpireLogs*` 三键 | T3 |
| `PF/config/webhook_test.go`（P2b 的） | 期望的 `WebhookConfig` 加新键；新键的格加在它里面 | T3 |
| `PF/config/load_test.go:196`（461 行） | 期望的配置加新键，只在已有的行里加，净 0 | T3 |
| `PF/config/validate_test.go:50` | 合法配置的字面量加新键 | T3 |
| `server/configs/embed_test.go:100` 的 `TestBuiltInProfiles` | 三个 profile 加新列 | T3 |
| `BS/app_test.go:92`（`testConfig`）、`:285` | 加新键（test 的值）；`jobs.New` 的 `Queues` | T3 |
| `BS/asset_image_purge_child_test.go:105`、`assets_cleanup_test.go:115`、`issue_delete_job_fixture_test.go:122`、`issue_lifecycle_events_test.go:254-255`、`navigation_fixture_test.go:204`、`notification_deletion_test.go:43`、`planning_deletion_fixture_test.go:168`、`purge_integration_test.go:88`、`purge_resume_test.go:73`、`MOD/asset/adapter/postgres/s3_recovery_process_test.go:42` | `jobs.Config` 的 `Queues`，断言不变 | T3 |
| `BS/notification_backlog_scale_test.go:26` | 整组的 `JobsConfig` 加 `WebhookWorkers` | T3 |
| `PF/httpserver/apitest/rules_test.go`、`rules_cases_test.go` | 加走 `doc.Webhooks` 与反例 | T6 |
| `MIG/schema_test.go:185`、`:97-106` 的说明 | 加 `webhookLogNames` | T7 |
| `MIG/trigram_schema_test.go:44-45`、`:51-54`、`:84`、`:106-107` | 55 → 56、表名单加 `webhook_logs`、`Down` 的起点 | T7 |
| `BS/workspace_deletion_catalog_test.go` 的 `keysTo` | `webhook_logs` 的窄例外（R15）与它的反例 | T7 |
| `BS/all_periodic_jobs_test.go` | 5 → 7 行 | T7 |
| `BS/runtime_role_test.go:276` | 等待加 `cleanup.expire_logs` | T7 |
| `BS/issue_draft_publish_test.go:157-158` 的 `publishSnapshot`、`BS/issue_world_test.go:105-109` 的 `waitForStartupRuns` | 名单加 `cleanup.expire_logs`（re-106 I4） | T7 |
| `BS/event_subscribers_test.go` | 第 15 行、调用加参数、fourteen → fifteen、第二格改写 | T8 |
| `BS/events.go` 的 `eventSubscribers`（生产）与它的两个调用者（`app_ports.go:63`、`event_subscribers_test.go:51`） | 加参数 | T8 |
| `BS/issue_project_deletion_jobs_test.go:257-259` 的 `projectDeletionPublisher` | 已有的语句里 `webhook.Subscribers` 加 inserter 与 `Enqueueing` | T8 |
| `BS/job_inserter.go:27-33` | 编译期断言加 webhook 的一条 | T8 |
| `BS/webhook_fixture_test.go:17-27` 的 `seedWebhook` | 说明加一句（启用、订阅 issue，经真的发布者的写会排任务，re-106 o7） | T8 |
| `BS/webhook_ports_test.go` | 封存器的 `Open` 一格 | T10 |
| `BS/app_modules.go` 的次序 | webhook 挪到 project 之后，说明改写 | T10 |
| `BS/permission_matrix_webhook_test.go`（265 行） | 加 6 行与 `cellAccepted`、`cellLimitReached`、记录与上限的种子 | T11 |
| `BS/webhook_locks_test.go:36-46` | 写的清单加 ping；建的互斥一格 | T11 |
| `WH/app/create_webhook_test.go` | 调用序列多“数”两步（R23） | T11 |
| `WH/adapter/http/refusals_test.go:54-66` | 两个新操作、两个新码 | T11 |
| `web/apps/web/core/lib/error-messages.ts`、两份 `errors.json` | 加两个码 | T11 |
| `e2e/fixtures/webhook.ts`、`e2e/fixtures/test.ts` | 接收端、验签与 fixture | T14 |
| 自动覆盖、不改的守卫 | `TestThePermissionMatrixCoversEveryOperation`、`BS/contract_test.go` 的路由即契约、401、400、问题头各守卫（新的两个操作自动进来）、`project_write_locks_test.go` 的 `writesOnAProject`（路径没有 `{project_id}`）、`main_callers_test.go`、`TestSQLCSchemaScope`、`TestTheGrantsFileCoversEveryRelationAndFunction`、`TestPurgeCatalogCoversTablesAndIncomingKeys`（表仍 38，入向多一条 `webhook_logs.webhook_id`，`CASCADE`）、`MIG/purge_indexes_test.go`（38）、`BS/webhook_purge_test.go`（不改；清理连带删记录的行为一格在 `BS/expire_logs_test.go`，re-106 m17）、`archtest`、`TestModulesRunSQLOnlyThroughSQLC`、`error-messages.test.ts`、`tools/i18n-keys.mjs`、`client.test.mjs`、e2e 的 `catalog.ts`（`webhook_logs` 不直接挂在 `workspaces` 下，`workspaceTables` 不收它） | 各在点名的 Task 的 GREEN 里跑 |

## 3. 局部裁定

- **R1** 出站主机的上界取 1024 字节，与 `WH/domain/url.go` 的 `maxRawHostBytes` 同数同理（都封 IDNA 之前的原样主机）：合法的 DNS 名经 IDNA 至多 253 个 ASCII 字节，1024 给分解写法与多字节的余地；`PB/review-limited.md` 的表里 1 MB 的主机 22.957 秒，修复轮之后 1024 处 2.46 毫秒（`PB/progress.md:486`、`:512`）。查在 `parseTarget`、拒答 `ErrBlocked`（链接与链接预览照旧记为被挡），不另设错误：长度是地址规则的一部分。两个常量不共用一份（`domain` 引不到 `platform`），说明互相指着。回答头 32 KiB 取 S3 的先例。
- **R2** 契约的布局：`WebhookIssue`、`WebhookProject` 是资源的形状，归资源的模块（`issue.yaml`、`project.yaml`），明写、不用 `allOf`（`IssueDetail` 是明写的闭合对象，`allOf` 加 `additionalProperties: false` 会互相拒；`unevaluatedProperties` 没有核过 kin-openapi 认不认）；重复的属性由 `BS/webhook_contract_test.go` 钉成“恰差那几个字段”，改一边不改另一边即红。两个模块的生成配置加 `skip-prune`，让没有路径引用的形状也生成为类型（T2 证明四个模块今天的输出都不变；只给要它的两个，说明写在配置里）。信封在 `webhook.yaml`，以跨文件 `$ref` 指资源的形状——仓库里第一次有模块文件之间的引用：webhook 的生成配置照旧修剪，信封不生成为 Go 类型（领域自己组 JSON），T2 证明 webhook 的生成物不变；`redocly bundle` 把它们落进 `components`，`CheckSchema` 读打包的结果。`webhooks:` 根只在 `api/openapi.yaml`（P2b T2 的 Ruling）。
- **R3** `apitest` 的出站规则：`webhooks:` 下的是 nerve 发给接收端的请求，`x-problem-codes`、`operationId` 对它们没有意义，规则拒它们带（不是放过）；`security` 只许不带或恰是空表（P3b 加顶层默认的 `security` 之后要写的正是空表，re-106 m8）；`tags`、请求头、闭合的信封照作者规则的精神立。`apitest.Main` 核“模块的每个问题码都在测试里答到”，出站项没有码，不改它。
- **R4** 任务参数不带项目：关联的另一端可在别的项目，排任务时不知道它的项目，查它就多一次查询（订阅者在每个写的路上，`D:124`）；渲染端口自己读资源的项目，已删的 `data` 用端口答的 `ProjectID`。这偏离设计原来的参数清单，只少不多；`D:124` 在 re-106 的修正轮行内改了（re-106 m18 ③）。
- **R5** 关联的另一端读到的类型：webhook 的领域自己有一张四项的表（`blocked_by` ↔ `blocking`，`relates_to`、`duplicate` 不变；未知的类型是错误，不映射成别的），因为领域引不到 issue；`BS/webhook_relation_readings_test.go` 与 issue 的 `RelationType.Reversed()` 逐个比，钉住两处不走散。
- **R6** 渲染端口：结果的形状放 `shared`（四个模块都要说同一件事，bootstrap 只按类分派，不转换）；`Forbidden` 与 `ErrNotVisible` 同为“读不到”（判定表只问读不读得到）；物理清理之后的行同为“读不到”（判定表：不投）。端口在调用方给的事务里读，worker 给的是 webhook 已有的 `ReadTx`（`BS/app_modules.go:111` 已传；REPEATABLE READ、READ ONLY，`PF/postgres/tx.go:80-87`，与读接口同一隔离）：端口的几次读（行、授权、全量）看同一个快照，T13 的“渲染与读接口逐格相同”因此成立；它在复核的短事务（READ COMMITTED，会写停用）提交之后才开，两者先后各用一条连接，不同时占两条（re-106 m6）。端口不经读用例（读用例取凭据锁与写闸门，`D:274`），只读而不写。
- **R7** `project.deleted` 的“删除前读得到”（`D:170` 交本 spec 定；三项各有变异，失败处见 plan 的表，re-106 m11）：工作区的角色取现在的（所有者在事务①里刚核过是有效管理员），项目的成员关系取删除那一刻的（`project_members` 里 `deleted_at` 等于项目的 `deleted_at` 且 `is_active` 的那一行，删项目时同一刻软删，`delete_project.go:29-48` → `deletion.go:11-20`），公开与否取项目行的 `network`；判法与 `access` 的 `sees`（`MOD/access/domain/decide.go:111-114`）同一条：工作区管理员、项目的有效成员、公开项目里工作区的成员或管理员。规则抄了一份，所以 `webhook_render_parity_test.go` 以删除之前的 `GET /projects/{id}` 逐格对照钉住。注意（交预检与负责人，§7）：照现在的规则，工作区管理员读得到每个项目的元数据（`sees` 的第一项），所以项目的五种事件对任何所有者都投，私有项目也是；工作项、评论、迭代、模块要项目的成员（`issue.read`、`cycle.read`、`module.read` 是 `LevelProject`，`decide.go:99`）。
- **R8** 项目行已软删时，任何项目事件（不只 `project.deleted`）照 R7 判、`data` 是 `{id}`：§3.2 的“尝试时已软删”对项目自己也成立；判定表的第一行（项目已删则不投）管的是项目之下的资源。
- **R9** 系统的写（停用、计数、清零）不碰 `updated_at`、`updated_by_id`：这两列记的是管理员最后一次写（`00055` 的列说明），页面的“最后修改”不该因一次投递失败而变。已停用的 Webhook 计数照加、原因不改（CHECK “有原因必停用”允许手动关着、原因为空的行一直为空）。
- **R10** 三段：事务①用 webhook 的 `Tx`（会写：停用），提交之后渲染在 `ReadTx` 里（R6），事务③另开；`D:128` 把渲染写在①里，这里分开，是为了让渲染看一个快照而复核仍能写停用（re-106 m6）。所有者只在事务①读一次：渲染按它、记录归它（re-106 I1）。中间的尝试失败在事务③提交之后返回错误，让 River 排下一次；最后一次（任务行的 `Attempt >= MaxAttempts`）失败计数之后同样返回错误（River 把它记为 discarded），不另吞。
- **R11** 被挡（`ErrBlocked`，拨号时的检查拒）记一行、`error_kind = blocked`（`D:181` 的错误类有“被挡”），计数加一，`river.JobCancel` 终止（`D:129`）。拨号时解析不出算“连不上”，照常重试。
- **R12** 在途限流在 app 层（`sync`，进程内），两层（re-106 I2 (a)）：按 Webhook id 至多 1 个（`D:127`）；按工作区至多 `max(1, jobs.webhook_workers − 1)` 个——一个工作区的几个黑洞（或一台丢包的接收主机上的几个 Webhook）至多占到 worker 数减一，至少留一个工位给别的工作区；这个工位只在到期的积压小时才轮得到别的工作区：取不到位的任务只能逐个取出、拒、snooze（River 按 `priority, scheduled_at, id` 取，两次取之间 `FetchCooldown` 100 毫秒），之后排入的投递约等“到期积压 × 0.1 秒 ÷ 空 worker 数”；数由 worker 数推出，不加配置键。取不到即 snooze，间隔按任务元数据的 `snoozes` 退避：3 秒起、翻倍、封顶 60 秒、加 0–20% 的抖动（re-106 I2 (b)：固定的几秒让积压每几秒整体翻一遍，River 每 100 毫秒至多取“worker 数减在途数”个，积压过一两百就把队列翻滚占满，`river@v0.47.0/producer.go:958-960`、`client.go:46`）。放开用 `defer`。ping 也占两层（同一个接收端）。仍挡不住的写进已知限制（§2.15、§5，阶段记录 §7 第 6 条）：一个工作区、甚至一个慢接收端的 Webhook 的到期积压就够（T15 的探针：270 个到期，另一工作区的投递 26.28 秒才到）；自动停用在投递繁忙时也封不住（修复轮的探针（test 配置、一个黑洞）：每 60 秒一次写 260.1 秒停用；每 10 秒、每 2 秒一次 660 秒内都没有停用，等着的任务随写入线性增长）；负责人 2026-12-07 定由 M8/P2d 改为每个 Webhook 一条串行的链（`D` §15 G）；单进程的前提由 P7b 写进 README（`D:127`）。
- **R13** ping 走同一个 `Deliver`（选项不同），不另写一份三段；它取管理写的锁，以免与删除交错时排进一个已删的 Webhook 的任务（排进了也只是在尝试时结束）。202 的回答带投递 id：发起者若不是所有者，记录里看不到这一行，回答是他唯一的回执。
- **R14** 记录接口只读 Webhook 未删时的记录：Webhook 已删即 404（`getWebhook` 的判定），行留到 30 天到期或 60 天清理连带。
- **R15** `webhook_logs` 的正文与状态（re-106 I3）：请求体是 nerve 自己的 JSON（`encoding/json` 把控制字符写成转义，没有 NUL），按 UTF-8 的边界截到 64 KiB；回答体是任意字节，先取前 4 KiB，先把 `\x00` 换成 U+FFFD（`strings.ToValidUTF8` 不换它：NUL 是合法的 UTF-8），再以 `strings.ToValidUTF8` 换不合法的序列，再按边界截回 4 KiB 之内——`text` 列收不了 NUL 与不合法的 UTF-8；回答状态照 `net/http` 交回的三位数记（0–999，库的约束同此），越出 100–599 的照非 2xx 的失败算。否则事务③会因接收端答了什么而失败：River 重排、同一个投递对接收端发 6 次、一行不写、计数不动，这个 Webhook 永不因此停用。删除守卫的例外只认恰好的两条外键：这张表不在删工作区的盖章里，是设计定的（`D:230` 删去了 `workspace_id` 与 `deleted_at`），守卫要知道，而不是放过一切经别的表挂在 `workspaces` 下的表。
- **R16** `cleanup.expire_logs` 放 bootstrap（它组合两个模块的到期器，P3a 再加 `audit` 的；单个模块的任务就是两个任务），界用业务时钟（行的 `created_at` 也是业务时钟），批与预算照配置（`D:239`）。
- **R17** 时钟：记录的 `created_at` 与外部事件的 `occurred_at` 是业务时钟（后者取自内部事件）；签名的 `t` 是运行时钟（`D:138`：接收端与真实时间比）；重试的间隔是 River 的运行时钟。
- **R18** 组合测试不经真的 DNS（P2b R16）：接收端以 `127.0.0.1` 的字面量，test 配置的 `webhook.allow_cidrs` 已是 `127.0.0.1/32`（`server/configs/config.test.yaml:60`）；主机名与解析的路由 T4 以注入的解析器证。
- **R19** 页面不变、`L/pages.txt` 为空；e2e 只加一个 API 故事文件（三条）与夹具两个文件，默认套件 605 → 608（分支 CI 1 之后主控另给 H5 (page) 一个既有的文件改了期限，不加条数，阶段记录 §5）。若 T14 写成的条数不同，主控以台账的 Ruling 改 `cp1-quick.sh` 的数。
- **R20** 写入基准照 P2a 的做法只测 PATCH（`TestThePatchBenchmark`，世界里没有 Webhook：测的是“绝大多数工作区为空”时多的那一次索引探查与映射，`D:359`）；之后与基线交替两对（`SRa` §7 第 7 条的建议）。有 Webhook 时的代价（批量插入与 worker 全忙）以池的等待探针记录，不设线。
- **R21** 总开关与任务的次数（`webhook.Enqueueing{Enabled, MaxAttempts}`）进 `Subscribers` 的参数，不进 `Provide`：只有排任务的订阅者在 `Provide` 阶段要它们，`Provide(pool)` 的六个调用者不动；`Deps.RetryDelays` 经 `New`，到不了订阅者（re-106 m2）。
- **R22** `jobs.Config.Queues` 是一张表，`platform/jobs` 不知道有哪些队列；“任务的队列要在表里”在 `registerJobs` 里查（worker 与周期任务的参数类型的 `InsertOpts`）。
- **R23** 每个工作区的 Webhook 数上限（主控照 re-106 I2 (c) 裁定）：配置 `webhook.max_per_workspace`，默认 20（GitHub 每个仓库每个事件 20 个的先例），test 5；建时超出 409 `webhook.limit_reached`。理由：`workspace.creation_enabled` 默认开，任何账户都能建工作区当管理员，不封则每次写在它的事务里排的“外部事件 × Webhook 数”没有界，`river_job` 的增长也没有界，属负责人 12-02 范围的安全项。数的是未删的（停用着的也算：开一下就投）；锁外先数一次免得为超限的建解析地址，锁下再数一次，建在工作区的行上取 `FOR NO KEY UPDATE` 让两个建排开（改角色、删工作区本来就取这一种，次序不变）。是配置、负责人可推翻（§7）。

## 4. 验收标准

- [x] A1 T1：出站主机的上界与回答头的上界照 §2.1，格与变异；P2b 的回填（`url.go` 与 `admit.go` 的说明、契约的话与生成物、`SRb` 的五处与 §9 第 3–8 条、§5 两行与 §8、P2b spec 与 plan 的抬头、`D:451`、`:516`、`:517`）；`SR` 骨架；`doc-links`、`keywords` 过。（出处：`11454828`、`b3df5c21`（T1）；`SR` §4.1、§3 与 §8 的 T1：RED `t1-red`（7 格），GREEN `t1-outbound`、`t1-outbound-2`（686 个名字，对比 `t1-outbound-compare`、`t1-outbound-compare-2` 缺 0）、`t1-scan`（21 个顶层），4 个变异都红；P2b 的数由 `t1-pb-numbers` 从 P2b 的归档原件重算，bootstrap 以 `/usr/bin/grep -H` 逐个文件读（`t1-pb-fin-boot`、`t1-pb-boot-ci-fin`、`t1-pb-boot-ci-main`），引的收据 `t1-pb-labels` 核过；`t1-doc-links` 0 断、`t1-keywords` 无命中，提交之后 `t1-gen-check`）
- [x] A2 T2：契约布局的三项试验各有收据与结论，入库的文件不变；基线（807、矩阵格数、14、5、清理三项、四份测试名单）与写入基准之前两次在台账；检查点 0 全 0。（出处：T2 无提交，台账 `L/t2-*`：布局三项 `t2-layout-codegen`、`t2-layout-prune`、`t2-layout-bundle` 与 `t2-layout-headers`、`t2-layout-ts`、`t2-layout-tsc`、`t2-layout-kin`、`t2-layout-dedupe-2`，结论在 `L/t2-payload-layout.md`（不用退路），入库的文件不变 `t2-layout-clean`（`SR` §4.3）；基线 `t2-go-list` 807 = 203 + 280 + 324、`t2-matrix` 3758、`t2-subscribers` 14、`t2-periodic` 5 行、清理三项 `t2-purge-guards`、`t2-purge-scale`、`t2-files-drill`，四份名单 `t2-outbound`、`t2-config`、`t2-jobs`、`t2-apitest`（`SR` §4.8 的 T2）；写入基准之前 `t2-bench-1`、`t2-bench-2`（`L/t2-bench.md`，`SR` §4.7）；检查点 0 `gates.sh cp0` @ `b3df5c21` 九张收据全 0（`SR` §5））
- [x] A3 T3：队列由配置给出、未配的队列 `jobs.New` 拒；九个配置键与它们的校验（`retry_delays` 的环境变量写法）、三个 profile、`testConfig` 的周期间隔是 `time.Hour`；旧的调用者照 §2.16 的表改、断言不变；变异各被抓住。（出处：`f71c133d`（T3）；`SR` §4.2、§3 与 §4.8 的 T3：RED `t3-red-jobs`、`t3-red-config`（编译），GREEN `t3-config`（525 名，T2 的 431 缺 0）、`t3-jobs`（48 名，38 缺 0）、`t3-build`、`t3-lint-go`，扫查 `t3-scan`（106 过 3 跳）、`t3-scan-extra`（8 过）；`TestValidateReportsEveryInvalidKey` 加 8 行期望、`load_test.go` 净 0 行（§2.16 的表）；`config.test.yaml` 与 `testConfig` 的值见 `SR` §4.2；15 个变异（plan 8、另 7）都红）
- [x] A4 T4：`Post` 照 §2.4，DNS 改指在拨号时拒、3xx 不跟随、10 秒、4 KiB、正文不来以状态为准；变异各被抓住。（出处：`bad2832c`（T4）；`SR` §4.1 的 T4 与 §3 的 T4：RED `t4-red`（编译），GREEN `t4-outbound`、`t4-outbound-2`（715 个名字，对 686 缺 0）、`t4-scan`（21 个顶层）、`t4-stress`（`-race` ×30），探针 `t4-probe-post-headers`（传输关压缩）；11 个变异（plan 6、另 5）都红）
- [x] A5 T5：目录、`changes` 的八条、合并、信封、签名与测试向量（独立核过）、重试的间隔（越界取末项）、snooze 的退避、记录的规整（NUL、不合法的 UTF-8、状态 0–999）；变异各被抓住。（出处：`98167a7e`（T5）；`SR` §4.3 与 §4.8 的 T5：RED `t5-red`（编译），GREEN `t5-domain`、`t5-domain-2`…`-4`（39 个顶层）、`t5-vector`（测试向量由 Python 的 `hmac` 独立算出、与 §2.5 相同）；39 个变异（plan 16、另 23）两轮都红；修复轮在定稿上另有 `fx-mut-retry-bound-lower`、`-upper`、`fx-mut-snooze-backoff`、`fx-mut-empty-side`、`fx-mut-values`（`SR` §4.8 的修复轮）；记录的规整（状态 0–999、NUL 与不合法的 UTF-8）见 `SR` §3 的 re-106 I3 与 §4.4）
- [x] A6 T6：两个形状与六个信封、根的 24 项、`apitest` 的出站规则与反例、形状与目录的钉住；`gen-check` 过、`lint` 的前后记录。（出处：`f024c81d`、`cea50152`（T6，后者是主控要的纯搬移拆分）；`SR` §4.3、§3 与 §4.8 的 T6：RED `t6-red`（bootstrap 4 个顶层、apitest 17 个反例），GREEN `t6-contract`、`t6-apitest`（125 名，少 0）、`t6-api-client`、`t6-scan`（18 个顶层）、`t6-gen-check`；`lint` 的前后 `t6-lint-before`、`t6-lint-after`（照配置没有规则，都 exit 1、相同）与 `t6-lint-before-recommended`、`t6-lint-after-recommended-2`（只多 24 条 `operation-operationId`，交 P3b）；8 个变异（plan 4、另 4）两轮都红，生成物逐字节同 `t6-regen-*`）
- [x] A7 T7：`webhook_logs` 的迁移（状态 0–999）、名字、授权、存储的格（含索引的 `EXPLAIN`、带事实的 `Disable`）、删除守卫的窄例外与反例、`cleanup.expire_logs`（直接调用测、清理连带删记录）、`TestAllPeriodicJobsRun` 7 行、启动任务的两份名单；变异各被抓住。（出处：`15ac3501`（T7）；`SR` §4.4、§3 与 §4.8 的 T7：RED `t7-red-schema`、`t7-red-adapter`、`t7-red-boot-2`，GREEN `t7-migrations`（203）、`t7-adapter-2`、`-3`（`t7-adapter` exit 1）、`t7-boot`（189）、`t7-purge-guards`、`t7-gen-check`；删除守卫的窄例外六格（`TestKeysRequireExactWebhookLogEndpoints`）、`TestAllPeriodicJobsRun` 5 → 7 行；25 个变异（plan 13、另 12）24 个红，`t7-mut-expire-plain-cte` 是等价变异（探针 `t7-probe-expire-plan`），`t7-mut-expire-in` 以 `-2` 为准）
- [x] A8 T8：订阅者第 15 个、只一次索引探查、回滚不排、开关关着不排、参数、次数与优先级；变异各被抓住。（出处：`97b6640a`、`0729cf67`（T8，后者是主控要的变化字段完备守卫）；`SR` §4.5、§3 与 §4.8 的 T8：RED `t8-red`（编译）、`t8-red-guard`，GREEN `t8-app`、`t8-boot`、`t8-guard`，扫查 `t8-scan`（123 过 2 跳）、`t8-scan-extra`（245 过 2 跳）；10 个变异（plan 7、另 3）与守卫的 8 个都红）
- [x] A9 T9：五个渲染方法照判定表、映射以 `CheckSchema` 核、没有凭据锁；三个模块各一个提交；变异各被抓住。（出处：`0258a840`、`813b47fd`、`87a5dc63`（T9，issue、planning、project 各一个提交）；`SR` §4.5、§3 与 §4.8 的 T9：RED `t9-red-issue`、`t9-red-planning`、`t9-red-project`（编译），GREEN `t9-issue`、`t9-planning`、`t9-project`（新顶层 22 个），扫查 `t9-scan-issue`、`t9-scan-planning`、`t9-scan-project`（137、70、103 过）；20 个变异（plan 9、另 11）都红；与本条的出入：“被移出的成员”由 `is_active` 挡（`SR` §3 的 T9，spec §2.9 由 T15 改实））
- [x] A10 T10：一次尝试的三段（渲染在 `ReadTx`）与七种结束、两层限流与退避、`defer` 放开、记录归渲染时的所有者、重试与停用（最后一次按任务行判）、签名的头、接线（分派的渲染器、模块的次序、`Jobs`、`EnqueuedKinds`）；第一个组合测试送到；变异各被抓住。（出处：`b4936eb1`（T10），T11 改写过 `deliver.go`；`SR` §4.6、§3 与 §4.8 的 T10：RED `t10-red`、`t10-red-2`（编译），GREEN `t10-boot`（21 个顶层，新 5 个，第一个组合测试 `TestWebhookDeliveryPostsAWritesEventSignedAndLogsIt` 送到）、`t10-app`、`t10-river`（`-race`）、`t10-scan`（153 过 1 跳）；24 个变异（plan 17、另 7）都红，其中六个在修复轮的定稿上重跑也红（`fx-mut-kind`、`-blocked`、`-switch`、`-last`、`-render-tx`、`-release`）；接线一级的渲染隔离由 T12 的 `t12-mut-render-readtx-wiring`、`-module` 钉）
- [x] A11 T11：两个操作、ping 的 worker、每个工作区的上限与建的互斥、矩阵 6 行 36 格（格数差恰是 36）、两个码的文案；`apitest.Main` 的码全答到、作者规则过（`t11-apitest`）。（出处：`66c20dad`（T11）；`SR` §4.6、§3 与 §4.8 的 T11：RED `t11-red`、`t11-red-2`（编译）、`t11-red-boot`（矩阵红 31 格等），GREEN `t11-app`、`t11-boot`、`t11-matrix`（`TestPermissionMatrix` 3794 格 = T2 的 3758 + 36，0 失败、0 跳过）、`t11-contract`、`t11-apitest`；15 个变异都红（`t11-mut-ping-count` 在 T12 跑）；与本条的出入：建时的互斥经 workspace 的窄端口 `WorkspaceLocks.LockWorkspaceBySlug`，`webhook_takeover_test.go` 的准备改为建后软删（`SR` §3 的 T11））
- [x] A12 T12–T13：§2.12、§2.13 的组合测试，K2–K7、K9 的投递时、放大的两格、接收端的怪回答、§3.6 的三类负例、S2 与在途的接管、对照、泄漏；T12 当场重算的余量；变异各被抓住。（出处：`9bc3f701`（T12）、`ae586dbf`（T13）；`SR` §4.6、§3 与 §6：T12 的 GREEN `L/t12-green.sh`（`t12-delivery`、`t12-cascades-2`、`t12-retry`、`t12-blackhole`、`t12-outbound-wiring`、`t12-ping`、`t12-relation-readings`），T13 的 `L/t13-green.sh`（`t13-visibility`、`t13-owner`、`t13-deliveries-owner`、`t13-parity`、`t13-leaks`）与 `t13-scan`（59 个顶层全过）；余量当场重算 `t12-margin-2`、`t13-margin`（三路都在八成之下）；17 个与 19 个变异都红；修复轮在定稿上另有 `fx-mut-owner-filter`（S2）、`fx-mut-email`、`fx-mut-snooze-backoff`、`fx-mut-snooze-meta`、`fx-mut-compression`；与本条的出入：③ 的 1 秒上限在修复轮改为以 `river_job` 的时刻判退避（`SR` §3 的修复轮））
- [x] A13 T14：接收端与验签、三条故事以 chromium 过，默认套件 608。（出处：`18a51444`（T14）；`SR` §4.6 与 §4.8 的 T14：`t14-story`（8 passed = 本故事 3 条 + chromium 依赖的 s3-fixture 5 条）、`t14-list`（608 条 / 200 个文件）、`t14-lint-web`、`t14-knip`、`t14-pages-scope`；10 个变异 9 个红，`t14-mut-plain-compare` 等价存活）
- [x] A14 T15：写入基准两对未过线（或已报告）、池的等待记录；6 行处理结果；plane-diff 三行、`D:237`；`SR` §1–§8。（出处：`215c07a3`（T15 的 Step 1–2）；`SR` §4.7 与 §8 的 T15：写入基准 `t15-bench-base-1`、`t15-bench-branch-1`、`t15-bench-base-2`、`t15-bench-branch-2`，`t15-bench-compare` 两对都没有过 1.3 倍；池的等待 `t15-pool-wait-2`（另一个工作区的投递 26.28 秒，记进 `SR` §7 第 6 条的已知限制）；6 行交接的处理结果、差异清单三行、`D:237`（`SR` §8）；`SR` §1–§8；`t15-doc-links`、`t15-keywords`）
- [x] A15 T11 之后本机三路全过；检查点 1、终检与之后的分支 CI 全绿；快核的四项；`SR` §9 写全。（出处：本机三路 `mid-test-shard0`–`2` @ `18a51444` 全过（plan 写在 T11 之后，漏了，补在 T14 之后，`SR` §5、§3 的“主控（T14 之后）”）；检查点 1 `final.sh cp1` 与 `cp1-quick.sh cp1` @ `c20122e3`、终检 `final.sh fin` 与 `cp1-quick.sh fin` @ `28f4d190` 全合；分支 CI 1 47719701388（H5 (page) 的期限红一条，`c20122e3` 修）、分支 CI 2 47726490582、最终分支 CI 47771573242 与 main CI 47775870642 全绿（`SR` §5、§9 第 5、7 条）；快核 `fin-default-list`（608）、`fin-e2e-scope`（四个文件：T14 的三个与 H5 的一个）、`fin-web-scope`、`fin-ci-scope`；`SR` §1–§9 写全，§9 的第 4–8 条由 P2d 的 T1 回填）

## 5. 交接与后续责任

- **给 P3a**：`cleanup.expire_logs` 已在 bootstrap（`BS/expire_logs.go`），`audit` 的到期器照 webhook 的一份接进去、用 `audit.retention`（R16）；`permission_matrix_test.go` 仍 452 行、`permission_matrix_seeded_test.go` 仍 430 行（本段只改 `permission_matrix_webhook_test.go`）。
- **给 P3b**：`webhooks:` 根 24 项与六个信封、出站项的 `apitest` 规则（R3）、跨文件 `$ref` 的布局（R2）；`redocly lint` 在根加入前后的命中（`L/t6-lint-*`）；文档页照它显示负载。
- **给 P4**：两个新操作与 `webhook.delivery_disabled`、`webhook.limit_reached`（建到上限时页面的话）；ping 的 202 带投递 id，非所有者发起的 ping 在记录里看不到（R13），页面要说明；记录只列调用者是所有者的行；停用原因与连续失败数由投递写，P2b 的 PATCH 开即清零；R7 的结果（管理员所有者收得到私有项目的项目事件）若负责人改规则，页面的说明随之改。
- **给 P7b（README）**：总开关与恢复的次序（`webhook.delivery_enabled=false` 起、核对、再开，`D:125`）；验签的做法、测试向量（§2.5）、拒绝 `t` 与当前相差 5 分钟以上的建议；`X-Nerve-Delivery` 去重、`changes` 与 `data.updated_at` 的次序规则（`D:120`、`:133`）；单进程的前提（R12）；至少一次与已知限制（`D:132`），到期的积压拖住别的投递（R12、`SR` §7 第 6 条；README 照 P2d 之后的样子写）、每次写的扇出至多“外部事件数 × `webhook.max_per_workspace`”；`webhook.allow_cidrs` 放行的段，等于让每个工作区管理员能向其中任何主机与端口 POST，并经记录接口读回状态、错误类与回答的前 4 KiB（M4 交接 M8-02 的“部署层约束”就是这件）；`webhook_logs` 的增长（每次尝试一行，至多 64 KiB 加 4 KiB，留 30 天）；`webhook.retry_delays` 以环境变量写的格式（re-106 o9）；e2e 的 `verifyWebhookSignature` 是接收端的参考写法（常量时间的比较、头的解析、5 分钟的容差，re-106 m16）；`webhook.retry_delays`、`disable_after`、`log_retention`、`max_per_workspace` 与 `cleanup.expire_logs_*` 的含义；M4 交接 M8-02 的“部署说明”一半在这里关（T15 写“继续（P7b）”）。
- **给 P8**：写入基准与池的等待的数（`SR` §4.7）进发布前清单；差异清单与总体设计的同步（`v0-design.md:515-519` 的 Webhook 一段，`D:116` 的偏离）。
- **v0 之后**（已在 `D:436` 的清单，本段不新增）：重投、多进程的在途上限、经代理的出站。每个工作区的 Webhook 数（P2b o10）本段以 `webhook.max_per_workspace` 定了（R23）。

## 6. 与 Plane 的差异

登记进 `docs/v0/plane-diff.md`（T15）：

- 表 `webhook_logs`：没有 `workspace_id`（经 Webhook 归属）、`request_method`（恒为 POST）、`response_headers`、`retry_count`（改为 `attempt`）、`deleted_at`；加 `owner_id`（渲染时的所有者）、`delivery_id`、`event_id`、`request_truncated`、`error_kind`、`duration_ms`；请求体与回答体有上限；30 天删（Plane 14 天）。
- 接口：`POST /webhooks/{id}/ping`（202）与 `GET /webhooks/{id}/deliveries`（游标分页，只列调用者是所有者的行）；Plane 没有测试投递，记录接口不分所有者。
- 行为（改写 `:336` 的“Webhook 负载”一行）：外部事件是 Webhook 自己的目录（23 种，五类开关），一个写对一个资源一次投递、带全部变化；`data` 与读者无关、没有签名地址与邮箱；只投所有者读得到的；`X-Nerve-Signature` 的 HMAC-SHA256 覆盖时刻与正文；每次尝试复核启用与所有者，3xx 不跟随，6 次尝试的间隔约 8.6 小时，连续 10 次用尽即停用（Plane 一次用尽即停、发邮件）；每个 Webhook 同时至多一个在途、每个工作区至多 worker 数减一个在途；每个工作区至多 20 个 Webhook（配置，Plane 不限）；总开关。

## 7. 给负责人

**须负责人决定**：无（开工之前）。本段不动 CI 的预算、期限与作业结构。

**告知负责人**（主控照 re-106 m10、I2 (c) 裁定，由主控在汇报里告知）：
- **CI 的余量**：照 P1b 的算法，P2c 之后 server (1) 的 bootstrap 预估是 go test 20 分钟的 73–80%，可能到线（§2.16）。T12 量完新测试当场重算，过八成即停下、写成负责人的问题；T15 以分支 CI 2 的实测再算，任一路过八成照 M7-M8-11.2、.4 报告。
- **每个工作区的 Webhook 数上限**（R23）：新加配置 `webhook.max_per_workspace`，默认 20，建到上限答 409 `webhook.limit_reached`。理由是安全：任何账户都能建工作区，不封则每次写的扇出没有界。是配置，负责人可推翻（改默认或要求去掉）；去掉则每个工作区的扇出没有上限，写进已知限制。

- **R7**——照现在的权限规则，工作区管理员读得到工作区里每个项目的元数据（不是成员也读得到私有项目的名字、成员等，`access` 的 `sees`），所以 Webhook 的项目事件（项目的建、改、删、归档、恢复）对任何所有者都投，私有项目也是；工作项、评论、迭代、模块的事件才要所有者是那个项目的成员。这与 §15 A (1) 的“只投所有者读得到的”一致，但与设计 §3.6、§15 A 的叙述（“管理员不是成员时看不到私有项目”）的字面不同：那句话对工作项一层成立，对项目元数据不成立。若负责人要项目事件也只投项目成员，要改的是 `access` 的 `project.read`（影响读接口与页面），不在本段。

**有条件才要负责人**：
- **写入基准**：之后的两对都过线（§2.15），停下查、报告。
- **e2e**：默认套件因本段红了，停下报告。
- **本段的 CI**：任一作业越过各自期限的八成，主控照 M7-M8-11.2、.4 报告。

**规模**：15 个 Task（设计估约 15，`D:451`），在 16 之内，不拆段。若实施中某个 Task 要拆（plan 的“超限时的拆法”），至多到 16；再多停下报告主控，届时照“P2c-1 投递核心（T1–T10）、P2c-2 记录、ping 与验收（T11–T15）”拆。
