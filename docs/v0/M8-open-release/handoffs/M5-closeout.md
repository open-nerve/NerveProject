---
status: open
from: M5/closeout
to: M8
created: 2026-11-06
---

# M5 交给 M8：文件存储的部署、配置、备份与 CSP，附件事件的 Webhook，发布前的演练，仍开放的观察，首个投递任务的 CLI

这是接收方尚待完成的工作。转交只表示责任和验收条件已落实到此处，不表示本页功能已经实现或通过验收。
来源为 [M5 设计 §13](../../M5-files/M5-design.md#13-输入交接与后续交接)、[P8 阶段记录](../../M5-files/reviews/P8-final-acceptance-review.md)与其中的 T10–T12；M5 的最终集成与 main CI 由 M5 收尾记录，不以本页替代。资产用途与宿主接入见 [M5 → M6 交接](../../M6-cycles-modules/handoffs/M5-closeout.md#M5-M6-01)。

<a id="M5-M8-01"></a>
## M5-M8-01 真实支持的存储与部署条件

- **local（默认）**：`files.driver: local`，字节在 `files.local.root`（默认 `./data/files`，相对进程工作目录）。浏览器经同源 `/static/local/{key}` 的 HMAC 签名地址读写，签名与期限用运行时钟、不用业务时间偏移；CSP 只有 `'self'`。部署须把根目录放在持久卷上，并且为本实例独占。默认部署按 README“部署”节一步步运行，由 F18 演示在三浏览器证明（`test:m5-demo`）。
- **s3**：经 S3 兼容接口直传对象存储。真实验证过的提供方只有固定的 SeaweedFS 4.52（P3），AWS 与其他品牌未验收。约束（`platform/config/files_s3.go`）：endpoint 为 http(s)，不带凭据、路径、查询或片段，端口 1–65535；IPv4 字面量可用，IPv6 字面量被拒（浏览器 CSP 无法表达），末段为数字或十六进制的 DNS 名被拒；region 1–64 字符；bucket 为 DNS 名而非 IP；prefix 以 `/` 结尾且为实例独占；`path_style` 默认 true。凭据只经 `NERVE_FILES__S3__*` 环境变量或 `_file` 路径给出（YAML 内联秘密被拒），二者择一。启动时核对桶**从未开启过版本控制**（删除后旧版本仍存在会使清理失效）。最低 IAM、精确 CORS、迁移前提与故障排查见 [`deploy/s3/README.md`](../../../../deploy/s3/README.md)。s3 模式下 `/static` 回答 404。
- **CSP**：只有 s3 的实际来源（SDK 解析后的 scheme 与 host，含虚拟主机式桶名）加入 `img-src` 与 `connect-src`（`platform/webui/csp.go`）；其余指令与 local 相同。
- **传输限额**（2026-12-25 更正：上传与读取分开，四个键见 [P1 spec](../../M5-files/specs/P1-local-storage.md) §2.5）：同时进行的上传至多 `max_concurrent_uploads`（默认 16，满额 503，没有等待队列），读取至多 `max_concurrent_reads`（默认 64，满额时至多等 5 秒）；一个客户端至多占每种的一半（2026-12-26 起）；每 IP 的速率桶 `upload_rate`（每分钟 60、突发 20）与 `read_rate`（1200、200），独立于 JSON API 的速率桶；单次传输的总预算为 `transfer_grace + ceil(实际大小 / min_transfer_bytes_per_second)` 秒，默认最大文件 55 秒。业务 JSON 仍受 `/api/v0` 的 1 MiB/15 秒中间件约束，文件字节不经过它。

**何时验收：** M8 的部署文档与发布说明写入上述条件；若要宣布支持 AWS 或其他 S3 兼容服务，须先在该服务上跑通 P3 的双存储合同（`m5-s3` 与 `asset_s3_*` 测试）。

**处理结果（M8/P7b）：** 写进部署文档与发布说明（M8/P7b 的 T4、T12，`faa66520`、`160db074`）。README“部署”的引言写支持的存储：本地目录，或 S3 兼容的对象存储、只实测过 SeaweedFS 4.52；“运维”一节的“本地文件存储”“S3 存储”“CSP”三条（之前各段写的，P7b 逐行原样移进“运维”，台账的 `readme-moved.py` 核）照旧写根目录的持久与实例独占、S3 的约束与桶从未开过版本控制、CSP 与传输的限额，“配置参考”表的 `files` 一行列全部的键。发布说明 `docs/release-notes/v0.1.0.md` 的“支持的部署”写“只实测过 SeaweedFS 4.52；桶从未开过版本控制”，“本版没有运行过的”写 AWS S3 与别的 S3 兼容服务；没有宣布支持 AWS 或别的服务。默认部署照 README 一步步运行：示例 compose 一路由 K14 的两版照着执行（T6、T7），单个程序一路是 F18 与 M8 的演练。证据见 [P7b 阶段记录](../reviews/P7b-deploy-review.md) §4.4、§4.8。本条关闭。

<a id="M5-M8-02"></a>
## M5-M8-02 配置

`files.*` 的默认值在 `server/configs/config.yaml`，dev/prod/test 都不覆盖；校验在 `platform/config/files.go`。

| 键 | 默认 | 取值 |
|---|---|---|
| `upload_ttl` | 15m | 10s–15m，新上传授权的寿命 |
| `operation_timeout` | 10s | 1s–10s，确认/复制的外部 I/O 段 |
| `cleanup_interval` | 1h | 1m–24h，`asset.cleanup` 的周期 |
| `cleanup_batch` | 100 | 1–1000 |
| `cleanup_budget` | 10s | 1s–30s；`asset.cleanup` 与共享清理 `cleanup.purge_deleted` 每次运行都用这个预算 |
| `size_limit` | 5242880 | 1–104857600；实例配置以 `file_size_limit` 报告，超限 413 `asset.too_large` |
| `driver` | local | local 或 s3 |
| `local.root` | ./data/files | 非空 |
| `min_transfer_bytes_per_second` | 131072 | 1024–2^30 |
| `transfer_grace` / `transfer_idle_timeout` | 15s / 30s | 大于 0，至多 1m |
| `max_transfer_duration` | 15m | 至多 1h，且不短于 grace + ceil(size_limit / 最低速率) |
| `max_concurrent_uploads` / `max_concurrent_reads` | 16 / 64 | 各 1–256（2026-12-25 起取代 `max_concurrent_transfers`） |
| `upload_rate` / `read_rate` | {60, 20} / {1200, 200} | 各至少 1（2026-12-25 起取代 `transfer_rate`） |

命名提醒：共享清理的批量与周期在 `cleanup.*`，它的每次运行预算却在 `files.cleanup_budget`（M5/P2 复用）。M8 写配置说明时把这一点写清，或在有理由时改名并迁移配置。

**何时验收：** 发布的配置参考与样例逐项一致；`nerve serve` 启动时记录的有效配置（秘密已遮蔽）与文档一致。

**处理结果（M8/P7b）：** 两半都由机械检查守，都在 CI 上跑（M8/P7b 的 T3、T4，`7f344b59`、`faa66520`）。样例与参考：`server/configs/config.yaml` 是唯一的清单（随程序内嵌、带注释；包与镜像里没有它，README 给标签下的地址）；README“配置参考”是一张按节的键表（17 节、103 个键，不抄默认值），`tools/deploy-docs.mjs` 的 D1 在 `make lint-web` 里核它与 `config.yaml` 逐项相同（表里删一个键的变异红）。启动日志：`server/configs/reference_test.go` 的两格核 `config.Config` 的键 = `config.yaml` 的键 = 启动日志 `configuration loaded` 的键（秘密与路径记 `_set`），今天各 103 个（第 0 路）；`config.yaml` 少一个键、多一个键、日志漏一个键的三个变异各红。命名提醒照第一种做法写清：README“配置参考”写“`cleanup.*` 是共用清理的批量与周期，它每次运行的预算却是 `files.cleanup_budget`（M5/P2 复用，没有改名）”。证据见 [P7b 阶段记录](../reviews/P7b-deploy-review.md) §4.3、§4.4。本条关闭。

<a id="M5-M8-03"></a>
## M5-M8-03 备份、恢复与实例独占

- 文件由数据库中的 `file_assets` 行与存储中的对象共同构成；已确认的对象不可被旧上传地址改写（封存复制），对象键只由行决定。
- `asset.cleanup` 的对象阶段会删除存储中**比运行时钟早 24 小时以上、且没有行引用**的对象（`asset/app/cleanup_inventory.go`）。因此：把恢复出的数据库、预发或演练实例指向生产的根目录或 S3 前缀，会删掉生产中在该数据库之后上传的文件。根目录与前缀必须为每个实例独占；恢复演练使用独立的存储副本。
- 只恢复数据库而缺少对象时，引用这些对象的读取会失败；只恢复对象时，没有行的对象在 24 小时后被清理。S3 桶不能开版本控制（启动检查），备份不能依赖桶版本。删除 60 天后（`cleanup.purge_after`）行与对象被物理清理。

**何时验收：** M8 的备份/恢复手册给出数据库与存储的一致备份顺序，并以一次真实恢复演练核对：恢复后的读取、清理不删除仍被引用的对象、独占约束写入部署检查。

**处理结果（M8/P7b）：** 手册与演练都做完（M8/P7b 的 T9、T10，`ef4f5c00`、`a6bd7b89`）。README“备份与恢复”写三样（库 `pg_dump -Fc`，两个角色时另存 `pg_dumpall --globals-only`；文件根目录 `cp -a` 或 S3 前缀；签名密钥）与**先库后文件**的理由、S3 不能靠桶的版本；单个程序的命令在 `single-backup` 标记之间（演练的夹具核其中的六条库命令依次在），示例 compose 的命令（`--volumes-from`，不写卷名）在 `compose-backup` 标记之间、由 `test:release-compose` 的一条逐字执行。真实的恢复演练是 K15（`e2e/drills/k15-backup-restore.spec.ts`）：原服务器的容器删掉、原目录改名之后恢复到新的服务器与新目录，恢复出的对象的存入时刻拨回 25 小时（本地存储给清理的是每个对象 `meta.json` 的 `stored_at`）；nerve 起时的 `asset.cleanup` 删掉库的备份之后才上传的 X、第 1 步的每个对象都在（第 7 步），列出的附件恰是第 1 步的、字节相同、每个定稿的 `file_assets` 行的对象文件都在新目录里（第 8 步）；去掉清理的引用判断、不拨存入时刻、改成先文件后库的三个变异各红在自己那一句。独占的约束写进部署者照着做的步骤：README 的恢复一条（恢复到新库与新目录或前缀，**不能**指向生产的根目录或前缀：清理会删掉没有行引用、存入早于 24 小时的对象）与“运维”的“本地文件存储”“S3 存储”（实例独占的目录与前缀），发布说明的“备份与恢复”同写；没有在运行时探测两个实例共用一个目录的检查。另记一件运维的事实：备份那一刻在跑的 River 任务恢复出来仍是 `running`，同名的周期清理至多晚约一小时才再排、只会少删（README 与发布说明写明）。证据见 [P7b 阶段记录](../reviews/P7b-deploy-review.md) §4.5、§4.7。本条关闭。

<a id="M5-M8-04"></a>
## M5-M8-04 附件事件与 Webhook

事件 `asset.attachment_added`、`asset.attachment_deleted` 的载荷、发出点与事务边界见 [M5 → M7 交接](../../M7-collaboration/handoffs/M5-closeout.md#M5-M7-02)：只有已绑定的普通工作项附件发出；在写入事务内同步投递，没有 outbox；载荷只有 ID，没有文件名、大小或地址。Webhook 订阅它们时须在同一事务投递 River 任务，由任务在事务外发出请求；载荷不得携带签名地址或文件内容，接收方需要文件时经 API 按当前权限读取。

**何时验收：** Webhook 开放附件事件时：增删各一次投递、回滚不投递、重试幂等（事件 `ID` 为 UUIDv7）、载荷不含签名地址。

**处理结果（M8/P2c）：** Webhook 开放附件事件（M8/P2c）：`asset.attachment_added`、`asset.attachment_deleted` 映射为所属工作项的 `issue.updated`，变化 `attachment` 只给附件的 id（外部目录，T5，`98167a7e`）；订阅者在写的同一事务里以 `InsertManyFastTx` 排 `webhook.deliver`，任务在事务之外发请求（T8、T10）。证据见 [P2c 阶段记录](../reviews/P2c-webhook-delivery-review.md) §4.6。验收的四项：
- **增删各一次投递**：`TestWebhookCascadesAreTheirWorkItemsUpdates`（T12，`9bc3f701`）给工作项加一个附件再删去，订阅工作项的 Webhook 各收一次那个工作项的 `issue.updated`，变化的字段是 `attachment`，没有签名地址（组合测试核的是字段名；变化带附件的 id 由领域单测 `TestCascadesAreTheirWorkItemsUpdates`（`WH/domain/changes_test.go`，T5）钉住）。
- **回滚不投递**：投递任务与写在同一事务，回滚的写不留任务（`TestWebhookEnqueueOneJobPerDeliveryInTheWritesTransaction` 的回滚一格，T8；K2 的回滚一格，`t12-mut-rollback` 红）。
- **重试幂等**：一个投递的各次尝试同一个 `X-Nerve-Delivery`、同一个外部事件 id（UUIDv7，排任务时定下、存在任务参数里），`attempt` 1、2（`TestWebhookRetriesAFailureThenCountsAndTurnsItOff`，T12，`t12-mut-retry-delivery-id` 红；e2e 的 ③，T14）。
- **载荷不含签名地址**：附件的变化只给 id；`TestWebhookPayloadsHoldNoSignedURLNoAddressNoReadersField`（T13，`ae586dbf`）以带附件、描述里有图片的工作项与带封面的项目核每个请求的 `data` 与 `webhook_logs.request_body` 都没有签名的查询参数与邮箱；同一个检查先对读接口给的封面（签名地址）抓得到，作正的对照；项目按读形状渲染（带签名封面地址的那几个字段）的变异 `t13-mut-cover-url` 让它红。

本条关闭。

<a id="M5-M8-05"></a>
## M5-M8-05 发布前运行、不在默认 CI 中的验收

默认 CI 的 e2e 作业已用约 21.2/20.5 分钟，预算 25 分钟（P5 经批准由 20 改为 25）；server 作业中 bootstrap 包在 CI 上为 756–978 秒（包期限 20 分钟、作业期限 25 分钟，P8 观察型世界的启动任务等待使其本地由约 650 秒增至约 820 秒）；新增默认故事前先核余量，调整预算或拆分作业须负责人批准。下面这些因此留在默认 CI 之外，发布候选上逐项运行并保留原件：

- `pnpm --filter @nerve/e2e test:m5-demo`：F18 默认生产部署演示（空库、Node 生成的签名密钥、`migrate up`、`users create`、重启后文件仍在），三浏览器。
- `test:m5-slow`：页面慢流（大于 1 MiB、超过 15 秒的附件上传），Chromium，local 与 S3。
- `test:m5-profile`、`test:m5-content`、`test:m5-s3`：资料页、内容页与 S3 的三浏览器矩阵（默认 CI 只跑 Chromium，Firefox 只跑少数故事）。
- `NERVE_FILES_DRILL=1 go test -count=1 -run '^TestFilesCleanupDrill$' ./internal/bootstrap`：全链路删除与清理演练，local 与 s3。
- `NERVE_PURGE_SCALE=1 go test -p=1 -count=1 -timeout=30m -run '^TestPurgeScale$' ./internal/bootstrap` 与 `NERVE_MEASURE_SCALE=1 go test -p=1 -count=1 -timeout=40m -run '^TestTheDeletionsAtTheScaleTarget$' ./internal/bootstrap`：M4 的两项规模测试；P8 在 M5 代码上的结果：660,026 行清理一次运行 5.0 秒；六个 66 万行项目的删除，单项目 7.6 秒、五项目并发 14.3 秒。

**何时验收：** 每个发布候选；结果写入发布记录。

<a id="M5-M8-06"></a>
## M5-M8-06 仍开放的观察与已知限制

- 复制为 Markdown 省略图片（签名地址不外泄）。
- 删除附件的回答丢失、核验得 404（文件确已删除）后，附件区标题的数字在下一次规范读取前仍是旧值（P8 T5 的取舍：这条路径不触发工作项的权威重读）。
- 规划器统计陈旧时，物理清理仍有界并续跑完成，但更慢（P8 实测 6 次运行合计 52 秒，统计新鲜时 5.0 秒）；部署中 autovacuum 照常运行即可。
- 五个项目同时软删时，邻项目写延迟上升（M4 记最大 576ms，P8 在 M5 代码上最大 68ms）；多热项目、多进程的全局公平未证明（M4 交接原样保留）。
- WebKit 的 F8 页面故事偶发“点击选择文件后没有 filechooser 事件”（P7b 与 P8 各一次，隔离重复从未复现，判为自动化层间歇）；默认 CI 不跑 WebKit。
- `TestAllPeriodicJobsRun` 的独立清单未含 `asset.cleanup`（其启动运行由十余个默认测试覆盖）。
  - **处理结果（M8/P2c）：** 清单补上 `asset.cleanup`（M8/P2c 的 T7，`15ac3501`）：`server/internal/bootstrap/all_periodic_jobs_test.go` 的表加 `files repeats`（`asset.cleanup`，`cfg.Files.CleanupInterval` 一秒）与本段新的 `expire repeats`（`cleanup.expire_logs`）两行、两列，5 → 7 行；每行先等七种周期任务各完成启动的那一次，再等它那一种完成第二次，其余六种只许那一次。`t7-boot` 里七行都过（files repeats 3.61 秒）；去掉 `cleanup.expire_logs` 的登记，七行都红（`t7-mut-expire-job`）。证据见 [P2c 阶段记录](../reviews/P2c-webhook-delivery-review.md) §4.4。本条关闭。
- 启动时运行的周期任务与锁测试：服务启动时运行的五个周期任务通常在应用启动后1–3秒才完成，晚于测试世界建好，可能插到测试自己持有的锁后面（`issue.trim_description_versions` 逐个锁住所有项目，`asset.cleanup` 的清点阶段锁住存储中每个对象的资产行）。P8 在 CI 上遇到三次，现在观察型世界（`newObservedIssueWorld*` 等带请求追踪的 `newIssueWorldOnRequests`）交出前等这些任务各完成一次，另两项测试各自等待；其他世界构造仍靠各测试自己的等待（让所有世界都等会使 bootstrap 包的时间翻倍）。若再出现锁测试的阻塞者不是测试自己的夹具，先查是不是启动任务；缩短启动任务的延迟需要调 River 的取任务间隔，属平台配置。
  - **处理结果（M8/P1）：** 普查做完、逐个补了等待或写了理由（M8/P1a 的 T3、T4；与 [M7-M8-07](M7-closeout.md#M7-M8-07) 的启动任务一行是同一件）。先读六个启动任务的足迹，再逐个核 `server/internal/bootstrap` 的 38 个世界构造函数等不等：会等的只有 `newObservedIssueWorld*`、`newPoolWorld` 与带 `&requestQueries{}` 的 `newIssueWorldOnRequests`。候选 104 个文件、213 个顶层测试逐个判，要等的只有 2 个，都在新分出的“墓碑（清除）”一类；项目锁、资产行、单连接三类都是 0。`TestAssetParentLocksAndFacts` 在第一把锁之前补了 `waitForStartupRuns`（`asset_parent_ports_test.go:36`，`a1f547fd`）。`TestLiveIssueDeletionLeavesRelationToEarlierProject` 要等只因写死的 2026-10-28 墓碑，那是日期炸弹：2026-12-27 起早于清除界限。墓碑改取业务时钟的相对时刻（`f29420a2`）之后就不再要等（`t4-ctl-relation-no-wait` 10/10）。外来 River 领导者的探针验证了修法：修前 5/5 失败，修后 5/5 过，去掉等待的变异 5/5 失败（`t4-red-tombstone`、`t4-green-tombstone`、`t4-mut-tombstone`）。本机 bootstrap 第 1 路 636.958 秒，检查点 0 是 649.236 秒。名单与判据见 [P1a 阶段记录](../reviews/P1a-flaky-tests-guards-review.md) §4.1。本节“何时验收”的发布说明一半是 M5-06a，属 P7b。本段关闭。
- CI 上的 Chromium 网络变化：P8 的四次完整 e2e 运行中有三次，一个 [s3] 页面故事的浏览器里所有在途请求（包括发往 127.0.0.1 的页面脚本和 API）同时以 `net::ERR_NETWORK_CHANGED` 失败。推断原因是每个 [s3] 故事自起自停 SeaweedFS 容器，Linux 运行器上的容器启停增删宿主网络接口。P8 按负责人决定改为整次运行共用一个在浏览器之前启动的 S3 服务、每个故事一个桶，S3 夹具自身的生命周期测试在浏览器之前跑完（见 P8 阶段记录 T14）。仍开放：页面脚本加载失败后应用停在启动画面，既不提示也不重试；若以后再出现这一错误，先查运行期间是否有容器启停。
- M4 的 C12 (review) 页面故事（`e2e/stories/issue/review-interactions.spec.ts` 中按布局生成的 “group controls fold, reopen and create through native keyboard focus”）2026-11-06 在 P8 最终候选的 CI 上首次失败一次：“Create new work item”弹窗打开约 150–500 毫秒后按 Escape，5 秒内弹窗没有关闭。P8 对这个弹窗只改了关闭副本时的提示文字，不涉及 Escape 与普通新建；本地两种布局各重复 20 次全部通过，原因未查实。负责人决定重跑后通过，并要求记入本交接。若再出现，先看失败时弹窗内的焦点位置与 Escape 的处理者。（M6/P4 查实并修复：Escape 时描述编辑器尚未建成，弹窗把它当成编辑器忙而拒绝关闭，见 [M6-M8-01](M6-closeout.md#M6-M8-01)。）
- CI 的 e2e 作业余量：2026-11-06 两次运行的“安装 Playwright 浏览器”一步因运行器 Ubuntu 镜像的软件包下载停滞（单包停顿约 1–3 分钟，一次这一步用了 22.5 分钟）而耗尽作业的 25 分钟期限被取消，同一输入重跑后通过；绿色 e2e 作业已用 23–24 分钟（最慢一次 24.1 分钟，测试本身 21–22 分钟）。浏览器的系统依赖每次运行都重新下载；缓存它或调整作业期限属 CI 配置，调整预算须负责人同意。
- M4 的 I4 (page) 表格排序故事（`e2e/stories/issue/i4-list-order-calendar.spec.ts` 的 “table label, assignee, child-count and due-date orders …”）2026-11-06 在 M5 收尾首次合入的 main CI 42229175694 上失败一次：选“Z A”后整个表格（含表头）换成骨架屏，数据 20 毫秒返回后骨架仍显示约 5.3 秒才重新渲染，故事对表头 `aria-sort` 的 5 秒断言因此超时（同一故事的“A Z”一步约 3.5 秒，刚好过线）；相同 tree 的分支 CI 全过，重跑后通过。这是故事断言与运行器繁忙时的渲染时间之间的余量问题：可让故事先等表格回来再查表头，或让列表换排序时保留表头；一百行表格重新渲染要数秒，也值得在 M8 的性能工作中看一眼。（M6/P6b 合入时这条故事又失败一次，这次是整条故事超出 90 秒的时限：四列八次排序放在一条故事里，CI 上本就用到时限的 73–87%；已按列拆成四条，见 [M6-M8-01](M6-closeout.md#M6-M8-01)。）
  - **处理结果（M8/P1）：** 照上文第一种做法只改故事（M8/P1a 的 T11）。按列的四条连同 `tableOrders` 先原样搬进新文件 `e2e/stories/issue/i4-table-order-page.spec.ts`（`15927d97`，纯搬移，收据 `t11-pure-move`），新文件同时加进 `e2e/playwright.m4-list.config.ts:8`；默认、m4-list、m4-cleanup 三个配置 `--list` 前后同名同数（`t11-list-compare`）。上文和下面“处理结果（M7/P8）”说的 I4 表格排序故事今天就在这个文件。每一步选排序之后先轮询查询，再给“第一行是 `wanted[0]`”15 秒（`:113-115`），然后 `toHaveCount(100)`（`:116`）与表头的 `aria-sort`（`:117`）照旧 5 秒（`80626053`）。15 秒不给 `aria-sort`，因为 8 倍降速下旧表在换骨架之前约 100 毫秒就带上了新的 `aria-sort`，它不是只有新表才满足的。原写法在 CDP 8 倍下 3/3 败在 `aria-sort`（`t11-red-8x-v2`），新写法 3/3 过（`t11-green`）。两个变异各在所守处失败：“列表只取 99 行”败在 `:116`（`t11-mut-99-rows`），“`aria-sort` 恒为 `none`”败在 `:117`（`t11-mut-aria-sort`）。产品不改：一百行的首绘是 M5-06j，在 v0 之后。本段关闭。
- M5 的 F16 (page) 重连故事（`e2e/stories/files/f16-content-lifetime-page.spec.ts` 中 “a reconnect does not read the proven browse route again …” [local]）2026-11-06 在收尾分支 CI 42239529087 上失败一次：故事只等标题出现就点击“Attachments”折叠按钮，点击坐标是按钮当时的位置，随后描述编辑器晚挂载、页面下移约 29 像素，按下落在按钮上（按钮得到焦点）、抬起已不在按钮上，折叠区没有展开，故事等文件选择器直到 2 分钟超时。这是故事与详情页晚到的版面位移之间的竞争：`openFiles` 可在点击后确认 `aria-expanded` 变为 true（不成就重试），或先等描述编辑器出现；同类“点开折叠区”的辅助函数宜一并检查。详情页挂载描述编辑器时的版面位移本身也属可感知的跳动。
  - **处理结果（M8/P1）：** 照上文两种做法合起来改故事（M8/P1a 的 T9，`6d4058ae`）。新的 `expandBelowDescription(description, trigger)`（`e2e/fixtures/issue-detail-page.ts:40`）先等描述可见：等的是 `.ProseMirror`，可编辑与只读的描述都有它。然后在折叠区未展开时才点，再断言 `aria-expanded` 为 `"true"`。点丢了就在这里立即失败，不重点。用它的有：F16 的 `openFiles` 与 `ownerFileReadOnly`，F9 评论的附件（`f9-comment-files-page.spec.ts:154`），F18 的 `:136`、`:171`、`:234`、`:236`（改前的行号）。列表页头与收集箱的四处同类辅助不在描述之下，不改。扣住编辑器的探针下，原写法 12/12 在 `aria-expanded` 失败（`t9-red-held-3`），改后的写法过（`t9-green-held-3`）。去掉等描述的变异 12/12 失败（`t9-mut-f16`）。改等 `[contenteditable="true"]` 的变异让 F16 的访客只读一段挂到期限（`t9-mut-expand-editable`）。m5-content 三种引擎、F18 在 m5-demo 都过。见 [P1a 阶段记录](../reviews/P1a-flaky-tests-guards-review.md) §3 的 T9。本段关闭。

**何时验收：** 发布说明列出前两项限制；其余在 M8 的性能与 CI 工作中复核或关闭。

**处理结果（M7/P8，一百行表格的第一次绘制查明根因，不关闭）：** 上文 I4 一条说的“一百行表格重新渲染要数秒”，M7/P8 在另一个故事上查到了根因与数（[P8 阶段记录](../../M7-collaboration/reviews/P8-closeout-evidence-review.md#3-实施中的裁定) §3 的 h13ci 一条；台账 `.superpowers/sdd/P8-closeout-evidence/` 的 `progress.md:201`、`:203-220`，收据 `h13ci-*`）。
- **发生**：P8 的分支 CI 46276683145（`1a8ed948`）attempt 2 的 e2e (1) 里，M7 的 H13 (page) 一百行故事（`e2e/stories/collaboration/h13-workspace-list-page.spec.ts:314`，bob 的 All work items）在“第一百行”的 `toHaveCount(100)` 5 秒内收到 0。故事 P6b 起没改、之前从没失败。CI 的 trace：列表的回答在 197.2–197.5 秒都到了（16 毫秒），录屏到 201.5 秒一直是整表的骨架，Playwright 在页面主线程里求值的轮询 196.98 秒之后一次也没有回来——主线程被一个长任务占住，不是数据没到。
- **根因**：故事开页前几秒才建好 101 个工作项。`isIssueNew`（建成不到 30 秒，`web/apps/web/core/components/issues/issue-layouts/utils.tsx:42`，Plane 原样）让刚建成的工作项的行整行绘制——`spreadsheet/issue-row.tsx:96` 与 `list/block-root.tsx:127` 的 `RenderIfVisible` 以它为 `defaultValue`——于是一百行连同每格的下拉在一次提交里画完，之后才由 IntersectionObserver 把视野外的换回占位；骨架与表格在同一次提交里交换，页面在回答与第一百行之间没有可等的信号。长任务里最大的一项是 Headless UI 2.2.10 的 `MainTreeProvider`：每个 Popover 挂载时在 ref 回调里 `querySelectorAll("html > *, body > *")` 扫整份文档，行越多每次越贵，合计 O(行²)，约占回答之后自耗时的 22–24%（6× 降速时 945–965 毫秒）；其次是 react-i18next 的 `useTranslation` 每次挂载克隆 i18n 实例（6× 时约 225 毫秒）；其余是 React 的协调与提交。
- **数**（本机 CDP 降速，每档 3 次，`h13ci-probe-new-noprof`）：回答 → 第一百行 1× 0.47 秒、4× 2.0、6× 3.1、8× 4.3 秒（goto 结束 → 第一百行 0.8、3.2、4.9、6.8 秒）；同一个世界等工作项过了 30 秒再开页（不再整行先画、先画占位，`h13ci-probe-aged-noprof`），约快 10 倍（1× 40 毫秒、6× 0.29–0.34 秒、8× 0.45–0.46 秒）。原样故事在 8× 降速下 3/3 以 CI 的形状失败（`h13ci-story-red-8x`）。
- **P8 的处理**：产品照设计——整行先画是 Plane 的规则、M4 的共用布局，热点在第三方库，改 `isIssueNew` 的用法是共用布局的取舍、补第三方库是依赖改动，都不在 P8；只给这一个断言 15 秒并在注释写量到的数（`3acb8e31`，断言今天在 `:342`），之后 8× 3/3、6× 5/5、默认配置与 m7-pages 三引擎都过，变异“列表只取 99 行”在 `:342` 15 秒后照败。
- **同根与另因**：上文的 I4 (page) 表格排序（`e2e/stories/issue/i4-list-order-calendar.spec.ts`，今天 `:357` 的表头 `aria-sort` 与 `:361` 的 `toHaveCount(100)`）是同一根因——101 条刚建成，换排序时整表换骨架、再整行重画；上文的建议（先等表格再查表头，或换排序时保留表头）照旧。H5 (page) 的一百张通知卡在 8× 降速下败在 `e2e/stories/collaboration/h5-notification-list-page.spec.ts:204`（一百个归档按钮一起按下、逐条发送之后 `toHaveCount(0)` 超出整条故事的 30 秒），是另一个原因（逐条的写与故事的时限，不是绘制；`h13ci-cand-notifications-8x`），只记。
- **何时验收（补）**：M8 的性能工作照这个根因定其一——刚建成的行不再整行先画（改 `isIssueNew` 在两种布局里的用法，M4 共用布局的取舍），或单元格的 Popover 不在挂载时扫整份文档（升级或替换 Headless UI 的那一层，依赖改动先报告负责人），或 `useTranslation` 不每次挂载克隆；以 CDP 降速 6× 下“回答 → 第一百行”的时长前后对比核（P8 本机 3.1 秒），H13 (page) 的 15 秒与注释随之改回或改写。本条保持 open。

**处理结果（M8/P7b，前两项，M5-06a）：** 发布说明 `docs/release-notes/v0.1.0.md` 的“已知限制”头两条照写（M8/P7b 的 T12，`160db074`）：复制为 Markdown 时省略图片（签名的地址不外泄）；删除附件的回答丢失、核验得 404（文件确已删除）之后，附件区标题里的数字在下一次读取之前仍是旧值。`tools/deploy-docs.mjs` 的 D4 在 `make lint-web` 里核这份说明在、七节齐、没有相对链接（删去“已知限制”一节的变异红）。后一条 2026-12-28 已修：核验得 404 之后工作项也重读，说明里的那句删掉了。本节“何时验收”的发布说明一半关闭；其余各项照上文与 M7/P8 的处理结果，本条仍 open。

<a id="M5-04"></a>
## M5-04 首个投递任务的 CLI（原文转交）

下面完整引用 M4 交给 M5 的 M5-04，其中又完整引用 M2 原第 1 节；相对链接按原出处解释，原文不改。可点击来源：[M4 → M5 原交接](../../M5-files/handoffs/M4-closeout.md#M5-04)。

<!-- M4-M5-04-BEGIN -->
````text
## M5-04 首个投递任务的 CLI

下面完整引用 M2 原第 1 节；其中相对链接按原出处解释，原文不改。可点击来源：[M2 → M4 原交接](../../M4-issue-core/handoffs/M2-closeout.md)。

<!-- M2-SECTION-1-BEGIN -->
```text
## 1. 命令行的"只投递"River 客户端（负责人：做好记录，以后别漏了）

- **负责人的要求**：2026-09-26 批准把它推迟到 M4 时说，"做好记录，以后别漏了"。M4 用不到它，也要把这一节原样转进下一个 M 的交接，不能随本交接关闭而丢掉。
- **做什么**：第一个"用例会投递 River 任务、又能从命令行触发"的命令加入时，`platform/jobs` 提供一个只投递的客户端（不配队列，不调用 `Start`，`river@v0.47.0/client.go:89-95`），`bootstrap` 的命令组合把它交给这些用例。
- **为什么**：命令行的组合只有连接池和 `identity` 的管理用例，没有 River 客户端（`server/internal/bootstrap/users.go:22-26`，M2 设计 3.17）。服务用的客户端（`server/internal/platform/jobs/jobs.go:70` 的 `New`）配队列、启动 worker，命令行不能用它。用例在事务里用 `InsertTx` 投递（M2 设计 3.15）；命令行上没有客户端时，任务要么没投递，要么用例在运行中失败。M2 的命令都不投递任务，所以推迟（M2 设计 3.15、3.17、13.2）。
- **可能早于 M4**：M3 给停用加端口（[M3 的交接](../../M3-workspace-project/handoffs/M2-closeout.md)第 6 节），`nerve users deactivate` 也走这个用例；端口的实现投递任务时，这一项提前到 M3。
- **建议的守法**：投递任务的端口在用例的构造参数里必填，命令的组合漏了它，在构造时就失败，而不是运行到一半；`server/internal/bootstrap/users_test.go` 这样的组合测试覆盖每个命令。
- **关闭条件**：M3 已为停用的端口加入这个客户端时，M4 的 review 核对它合这一节（没有队列、不调用 `Start`，组合测试覆盖每个命令）并写明；否则，M4 加入了这样的命令时，命令的组合有只投递的客户端，一个测试在测试库上运行这条命令，核对 `river_job` 多了这条任务、事务回滚时没有。M4 结束时仍没有这样的命令，M4 的 review 写明，并把本节原样写进下一个 M 的交接，本交接才能改为 `closed`。

```
<!-- M2-SECTION-1-END -->

**当前事实与责任：** 只投递的客户端已在 `platform/jobs`（`NewInserter`，M4/P6）；M3、M4 没有投递任务的命令，现有 CLI 组合无需构造它。**第一个投递任务的命令加入时，把它交给命令行的组合**，按 §3.20 显式声明投递的 kinds，启动时验证对应 worker。

**何时验收：** 首个投递任务的 CLI 提交中完成。真实命令经运行角色执行，验证 `river_job` 的 kind/args、提交留任务、回滚不留任务；少登记一个 worker 的负例必须失败。不能把服务端已有 NewInserter 当 CLI 已接通。
````
<!-- M4-M5-04-END -->

**M5 结束时的事实：** M5 仍没有投递任务的命令。CLI 的组合（`bootstrap/users.go`、`workspaces.go`、`commands.go`）只构造连接池与管理用例，不接事件发布者；`jobs.NewInserter` 唯一的非测试调用在 `bootstrap/app.go`（serve）。

**何时验收：** 首个投递任务的 CLI 提交中完成，验收同上文原文；M6、M7、M8 谁先加入这样的命令，谁完成并在另两份交接中写明。

**处理结果（M7/P8）：** M7 仍没有投递任务的命令——CLI 的组合（`server/cmd/nerve` 与 `server/internal/bootstrap/users.go`、`workspaces.go`、`commands.go`）不构造 River 客户端，`jobs.NewInserter` 唯一的非测试调用在 serve 的接线 `server/internal/bootstrap/app_ports.go:56`（M7/P3c 自 `app.go` 拆出），M7 新加的 `notification.fanout`、`notification.delete_rows`、`navigation.delete_rows` 都在服务里投递；本条款连同 M6 的事实经 [M7-M8-03](M7-closeout.md#M7-M8-03) 照原文再转一层，验收照本条。
