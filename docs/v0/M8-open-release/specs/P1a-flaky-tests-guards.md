# M8 / P1a：不稳测试与守卫

> 状态：spec 草稿（2026-12-03），待预检。基线：设计分支 `codex/m8-design`（HEAD `1d63171f`）连同本 spec 与 [plan](../plans/P1a-flaky-tests-guards.md) 合入 main 的 noff（T1 以 `git rev-parse` 取全 SHA 记台账）；它之下的 main 是 `1302cb43`（M7 收官，main CI 46443794839 全绿）。设计见 [M8 设计](../M8-design.md) §11.2（`:430-432` 的归类与 M7-M8-11.1 的回填）、§12（`:443` 的 phase 规则、`:447` 的 P1a 一行、`:474` 的“P1a 不等负责人”）与附录 A 标 P1a 的行。现状调研在设计台账 `.superpowers/sdd/M8-design/research/handoff-inventory.md`（§2、§4 的行号即下文交接的行号），本段的调研、探针与收据在本段台账 `L`。

缩写：`D` = M8 设计；`HO8` = `docs/v0/M8-open-release/handoffs`；`BS` = `server/internal/bootstrap`；`E` = `e2e`；`C` = `web/apps/web/core`；`K` = `tools/keywords.json`；`V0` = `docs/v0/v0-design.md`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P1a-flaky-tests-guards/`（不入库）；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P1a-flaky-tests-guards-review.md`（T1 建）。

## 1. 目标与边界

P1a 是 M8 的第一个实现段（`D:447`）：把会让默认 CI 或发布候选运行失败的不稳测试查到根因、修掉或守住（`D:432` 的归类），每个守卫都有一个能让它失败的变异；第一个提交把关键词的 phase 改为 `M8/P1`；回填 M7-M8-11.1 的第三个数。21 行交接（`D:447`）与它们的去处：

| 行 | 交接（`HO8/`） | 本段的做法 | 节 / Task |
|---|---|---|---|
| M3-03 | `M3-closeout.md:17` | 第一个提交把 `K:2` 改为 `M8/P1`；收尾改 `M8/closeout` | §2.1 / T1 |
| M5-06e | `M5-closeout.md:86` | 启动任务与锁测试：普查之后逐个补等待或写理由 | §2.2 / T2 |
| M7-M8-07.2 | `M7-closeout.md:147` | 同上（普查的名单写进 `SR`） | §2.2 / T2 |
| M7-M8-07.5 | `M7-closeout.md:150` | m-2 的确定性复现，复现得到就修 | §2.2 / T2 |
| M7-M8-07.1 | `M7-closeout.md:146` | 四处锁检查先等分发（R10），确定性复现 | §2.3 / T3 |
| M7-M8-07.3 | `M7-closeout.md:148` | 资产清理间隔的前提改为会失败的守卫 | §2.4 / T4 |
| M7-M8-07.4 | `M7-closeout.md:149` | 排除的标签与自有锁序测试的一一对应，由登记表守住 | §2.4 / T4 |
| M6-05 | `M6-closeout.md:101-122` | 测试容器在本机选不重叠的主机端口并显式绑定、被拒即换口重起（Go 与 e2e），README 的本机说明 | §2.5 / T5、T6 |
| M7-M8-20.12 | `M7-closeout.md:310` | Docker 守护进程超时的记法写进同一段本机说明 | §2.5 / T6 |
| M7-M8-20.13 | `M7-closeout.md:311` | “等 ryuk 收尸、容器为 0 再跑”写进同一段 | §2.5 / T6 |
| M7-M8-20.8 | `M7-closeout.md:306` | 开着 TUN 的本机跑一次 C8/C12 全过 | §2.6 / T7 |
| M7-M8-20.9 | `M7-closeout.md:307` | 局域网夹具跳过 TUN 的地址、可由环境变量覆盖 | §2.6 / T7 |
| M6-13* | `M6-closeout.md:219-239` | 六个未守的详情故事逐个守住；产品修复（预留高度或跟随）进 v0 之后（`D:436`） | §2.7 / T8 |
| M5-06i | `M5-closeout.md:91` | F16 的展开先等描述、再确认 `aria-expanded`；同类辅助逐个核 | §2.7 / T8 |
| M7-M8-20.4 | `M7-closeout.md:302` | `intakeDescription` 改为 `.ProseMirror` | §2.8 / T9 |
| M7-M8-20.5 | `M7-closeout.md:303` | H20 的四个一秒窗口以降速的证据定留或换 | §2.8 / T9 |
| M5-06h | `M5-closeout.md:90` | I4 的表格排序先等表格、再查表头 | §2.9 / T10 |
| M6-16 | `M6-closeout.md:276-281` | G2 (page) 不依赖运行的时刻 | §2.10 / T11 |
| M6-07 | `M6-closeout.md:139-158` | 查明撤销时重建图片节点的原因，修编辑器或写明预期，再定观察器对中止读的处理 | §2.11 / T12 |
| M6-01 | `M6-closeout.md:12-50` | C7 限时查因（查不到进偶发清单）；e2e 每片的余量复核 | §2.12 / T13 |
| M7-M8-08.5 | `M7-closeout.md:165` | 契约文件不受 400 行约束（`V0:444`），写明关闭 | §2.13 / T14 |

另：M7-M8-11.1 的第三个数（交接普查 §2 的“可指针关闭”一项，`D:430`）由 T1 回填。

**P1a 不做**：
- CI 的结构与余量（`D:432`、`:448`）：第三路、web 作业拆分、`web#test` 不缓存、lint 程序的缓存、分支保护与日期炸弹的扫查都是 P1b；`.github/` 不动。
- 产品的版面修复（M6-13 的预留高度或下拉跟随，`D:436` 的 v0 之后清单）；Headless UI、tiptap 等依赖的升级或补丁（要负责人）。
- 新的接口、表、迁移、依赖与产品行为。产品代码只在 T12 查实根因属编辑器、且修法不越出 `web/packages/editor` 的图片读取时改。
- 只在本机、且不碍发布候选的引擎差异（M7-M8-20.1–.3、.11、.14，M5-06c 等，`D:696`、`:755`、`:758` 的 v0 之后行）。

**P1a 之前 main 的样子**：`K:2` 是 `M7/closeout`；启动任务的等待只在观察型世界与少数测试里（`BS/issue_world_test.go:79-84`、`:87-109`），其余世界靠各测试自己（`HO8/M5-closeout.md:86`）；两处 `FOR UPDATE NOWAIT` 与两处 `EXCLUSIVE` 不等分发；`purge_late_deletion_test.go` 默认资产清理一小时一次；`writesOnAProject` 把三个标签写死在条件里（`BS/project_write_locks_test.go:162-163`，文件 426 行）；测试容器让 Docker 挑主机端口（`server/internal/platform/postgres/pgtest/hostport.go`、`server/internal/platform/s3test/hostport.go` 两份逐字相同，`E/fixtures/s3-container.ts:10` 的 `HostPort: "0"`）；局域网夹具取第一个非回环的 IPv4（`E/fixtures/issue-collaboration-page.ts:9-11`）；六个详情故事打开即点；G2 (page) 按上海此刻的小时挑浏览器的时区；F11、C7 各有未查实的间歇；M7-M8-11.1 的第三个数只在仓库外的收据。

**P1a 之后 main 的样子**：phase 是 `M8/P1`；每个已知的间歇要么有根因、修法与一个让守卫失败的变异，要么在 `SR` 的偶发清单里写明证据与重跑规则；21 行交接各有“处理结果（M8/P1）”；本机的端口与 Docker 有说明；默认套件多两个文件、十格不开浏览器的纯检查（§2.14）。

## 2. 交付合同

### 2.1 phase、回填与台账（T1，主控）

- **phase**（M3-03，`D:443`）：`K:2` 由 `M7/closeout` 改 `M8/P1`。`tools/keywords.mjs:23` 的 `PHASE_RE` 只认 `M<n>`、`M<n>/P<k>`、`M<n>/closeout`，`M8/P1a` 不合法，所以 P1a、P1b 共用 `M8/P1`；唯一的 `until: "M8/closeout"`（`copy-hook`，`K:3538`）此时不到期。这是 P1a 的第一个实现提交。
- **M7-M8-11.1 的回填**：在 `HO8/M7-closeout.md:200` 之后加一段“处理结果（M8/P1，回填第三个数）”，M7 的原文不改：main CI 46443794839（`1302cb43`）attempt 1 的 web 作业 787 秒（Lint 63 / Unit tests 682，期限 1500 秒的 52.5%），出处 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-closeout-integration-20261130/IR/receipt.md:6`；Unused code、Build 两步的秒数与 runner 映像由 T1 以 GitHub 的作业接口只读取得（取不到就写“收据未记”）。连同 `:200` 的 796、797 秒，25 分钟之下连续三次 main CI 都在八成之内；本条照 `D:430` 由收尾以指针关闭。
- **台账与工具**：worktree `.codex/worktress/codex/m8-p1a`，分支 `codex/m8-p1a`。`L` 取设计台账的 `run-check.py`、`mutate.py`、`wait-run.sh`、`archive.py`、`doc-links.py`（台账路径改为 `L`），`gates.sh`、`final.sh` 取 M7/P8 的归档（`/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-P8-integration-20261130/payload/worktree/.superpowers/sdd/P8-closeout-evidence/`，只改 worktree 与台账的路径）。`SR` 的骨架：§1 方法与范围、§2 行 → Task、§3 实施中的裁定、§4 证据（含偶发清单）、§5 门禁、检查点与 CI、§6 时长、§7 交给 P1b 与 P8、§8 文档、§9 审查与集成。设计 §14 的 P1a 一行改“进行中”并链本 spec、plan 与预检。
- **基线**：检查点 0（`gates.sh cp0`）记 bootstrap 第 0、1 路的秒数（第 1 路是本段的停查基线）；默认套件以 `--list` 定实数（应为 594，M7/P8 的 `t8-default-list`；不符照实写并改本 spec 与 plan 的数）。

### 2.2 启动任务与锁测试（M5-06e、M7-M8-07.2、-07.5；T2）

- **事实**：`waitForStartupRuns`（`BS/issue_world_test.go:105-109`）等六种启动即跑的任务各完成一次（身份的会话清理、自动归档、描述版本的修剪、物理清理、资产清理、迭代的冻结）；观察型世界在交出前等它（`:79-84`），其余世界不等——全部都等会让包的时长翻倍（`:103-104`）。测试应用的池只有 4 个连接（`BS/app_test.go:71`）。`queuedRun`（`BS/startup_run_stand_in_test.go:19-25`）是“一个启动任务排在持有者之后”的确定性替身。
- **普查**（07.2 与 M5-06e 的验收）：候选是 bootstrap 里造好数据之后持行锁或表锁（`lockedTables`、`holding`、`acquireFixtureRow`、`FOR UPDATE`、`FOR NO KEY UPDATE`、`FOR SHARE`、`LOCK TABLE`、`NOWAIT`）或写墓碑（`deleted_at`）再断言、却既不等启动任务也不在观察型世界里的测试（`git grep` 的初筛今天约 86 个文件）。先读六个任务的代码，写出各自锁什么、读写什么（足迹表，带 file:line）；每个候选按足迹判：它持有或断言的东西与某个足迹相交、且那个任务插进来会改变断言（阻塞的探针、`NOWAIT`、行数、墓碑的复原），或它的屏障让应用只剩一个连接，就在**第一把锁或第一块墓碑之前**补 `waitForStartupRuns`；否则写不需要的理由。名单（测试、判据、处理、理由）写进 `SR` §4。
- **时长**：补的等待让本机第 1 路比检查点 0 多出 30 秒以上即停下报告主控（P1b 的第三路还没就位，`D:486`）。
- **证明**：每一类补法（项目锁、资产行、单连接）各一个确定性复现：探针（台账里的临时测试文件，不入库）以 `queuedRun` 让替身排在持有者之后，看原测试的断言因此失败；或以“挑世界”的办法——世界建好时启动任务还没完成就扣锁，等它排到持有者之后再发请求——看去掉补的等待时失败、加上时通过。复现不了的类写明并进偶发清单。
- **m-2**（07.5）：`TestRowFixtureAcquisitionWaitsBeforeMemberRecheck`（`BS/row_lock_fixture_acquisition_test.go:54`）在 `:67-74` 持项目行之后发请求。先以 `queuedRun` 让修剪的替身（`SELECT 1 FROM projects WHERE id=$1 FOR NO KEY UPDATE`）排在 `first` 之后，看这个测试是否因此失败；失败则照同一记录 §5 的修法在 `:67` 之前 `waitForStartupRuns`，再以“挑世界”的复现核：去掉这一行的变异失败、加上通过。替身不让它失败（它的探针分得清），写明“机制成立、本测试不受影响”，不改，进偶发清单的“已核”一栏。

### 2.3 分发与锁检查（R10，M7-M8-07.1；T3）

- **事实**：`BS/assets_resources_test.go:89-103` 与 `BS/asset_s3_recovery_test.go:88-100` 建了有收件人的工作项之后，在应用的池上逐行 `FOR UPDATE NOWAIT`；分发（`server/internal/modules/notification/app/fanout.go:62-115`）在事务里先 `FOR SHARE` 工作项行、最后插通知，外键对工作区、项目与收件人的行取 `FOR KEY SHARE`，与 `FOR UPDATE` 冲突——在途的分发让检查误报。`BS/issue_draft_resources_test.go:25` 与 `BS/asset_image_account_first_test.go:40` 的多表 `EXCLUSIVE` 与分发的次序相反，有死锁的形状（`R03:134`）。
- **做法**：四处都在第一把锁之前 `waitForFanouts(t, w.pool)`（`BS/notification_fixture_test.go:182`；没有在途的分发时立即返回），注释指向 R10 与本条。后两处今天前面没有工作项的写，等待是零成本的前置条件。
- **证明**：确定性复现（探针，不入库）：在建工作项之前另开事务 A 持收件人在 `users` 的行 `FOR UPDATE`，分发就停在插通知的外键检查上，事务开着、已持它先核的外键行的 `KEY SHARE`（实现者以 `pg_locks` 核是哪几行，写台账；不是工作区或项目就改挡那一列）。这时照原样 `NOWAIT` → 误报失败（RED）；放开 A、`waitForFanouts`、再 `NOWAIT` → 通过（GREEN）。同一挡法下 `lockedTables(…, "EXCLUSIVE")` → 死锁（40P01）或锁超时（RED），放开、等分发之后 → 通过。变异：探针里去掉 `waitForFanouts` 即回到 RED。四个测试本身 `-count=10` 各过一次。

### 2.4 测试前提的守卫（M7-M8-07.3、-07.4；T4）

- **07.3**：`TestPurgeParentCascadesUnprocessedIssueRows`（`BS/purge_late_deletion_test.go:20`）在 `:36-40` 等资产清理的启动运行，靠“下一次在一小时之后”（`BS/asset_fixture_test.go:37` 的 `CleanupInterval: time.Hour`；`BS/issue_retention_interleaving_test.go:23-34` 只改另三个间隔）。守卫：`newRetentionWorld`（`BS/issue_retention_interleaving_test.go:28`）改调新的 `newRetentionWorldWith(t, also func(*config.Config))`，这个测试经 `also` 读出实际的 `cfg.Files.CleanupInterval`，短于 `purgeLateDeletionNeeds` 即 `t.Fatalf`，消息指向 M7-M8-07.3；`purgeLateDeletionNeeds` 取本机与 CI 上这个测试最长用时的 5 倍以上、按分钟取整（T4 先量，台账写数）。变异：`asset_fixture_test.go:37` 的间隔改成一分钟 → 守卫失败。
- **07.4**：`writesOnAProject`（`BS/project_write_locks_test.go:150-168`）按 `issue`、`planning`、`asset` 三个标签排除（`:162-163`）。先把它与 `TestWritesOnAProjectAreEachShape`（`:170-204`）原样搬进新文件 `BS/project_write_shapes_test.go`（`project_write_locks_test.go` 426 行，超线文件加行前先拆，`D:554`；`go test -v` 的 `--- PASS` 同名同数）；再以登记函数 `ownLockOrders() map[string][]func(*testing.T)` 取代写死的三个标签（用函数而不是包级变量，免得登记的测试回指时成初始化环）：键是标签，值是它的自有锁序测试（`issue`：`TestEachIssueWriteLocksItsProjectFirst`，`BS/issue_write_locks_test.go:239`；`asset`：`TestAssetContentLockOrder`、`TestAssetCopyProjectLockOrder`，`BS/assets_lock_order_test.go:18`、`:59`；`planning`：`TestATransferPastItsLockTimeoutIsBusy`、`TestATransferReadsItsClockAfterItsLock`、`TestAPagePreferencesChangeSharesItsProject`，`BS/planning_transfer_lock_test.go:22`、`:83`，`BS/planning_preferences_lock_test.go:55`）。没有自有锁序测试的标签进不了表（编译期引用测试函数）。变异：表里删去 `asset` → `TestWritesOnAProjectAreEachShape` 失败（`createAsset` 被算进项目的写）。
- **逐写的核对**：`SR` §4 列出三个标签下的每个写（今天 `issue` 由目录逐写覆盖；`planning` 16 个、`asset` 4 个写），各对到覆盖它的锁序测试。若有写没有任何锁序测试（`planning` 只有转移与偏好两类有），T4 停下报告主控：补目录驱动的锁序测试是跨模块的测试工作，由主控定在 P1a 补还是进 v0 之后（§7）。

### 2.5 测试容器的主机端口与本机说明（M6-05、M7-M8-20.12、-20.13；T5、T6）

- **根因**（`HO8/M6-closeout.md:106`）：Docker Desktop 的 VM 从 55000–65535 挑主机端口再在 macOS 上监听，macOS 的临时端口是 49152–65535，两者重叠；端口被本机的出站连接占着时转发静默失败，表现为等映射端口超时（Go 约 60 秒，e2e 的 testcontainers 10 秒）。Linux 的 Docker 偶尔也在自己的分配里撞上（P3b 的分支 CI 44793862354，`:122` 的末句）。现有的重试（`pgtest/hostport.go:13-57`）只认 Linux 的拒绝文字。
- **做法**：测试容器自己选主机端口并显式绑定。端口段 `[20000, 32767]`：在 macOS 的临时段、Docker Desktop 的 VM 段与 Linux 的临时段（32768–60999）之外，出站连接不会占它。选口时在 `127.0.0.1` 与 `0.0.0.0` 上各试绑一次、立即放开，进程内记下已发出的口不再发；Docker 拒绝（Linux 的 “programming external connectivity … address already in use”、“port is already allocated”，以及 T5 在本机实录的 Docker Desktop 的文字）就删掉容器、换口重起，至多三次。e2e 另认 testcontainers 的 “Timed out after … waiting for container ports to be bound to the host”（10 秒即到，换口重起的代价小）；Go 的同类超时约 60 秒，不认，靠显式端口避免。
  - Go：`pgtest/hostport.go` 与 `s3test/hostport.go` 两份副本同样改（选口、拒绝的文字、`startPublished` 把端口交给起容器的函数），各自的 `hostport_test.go` 加同样的格；`pgtest.go:117` 与 `s3test/service.go:64-79` 绑定选出的口。不合成一个共用的包：架构测试不许平台的包互相导入（`server/internal/archtest/rules_test.go:42`、`:251-258` 的 `platformPackagesAreIndependent`，`pgtest` 属 `postgres`），副本是这条规则的代价；T5 以 `diff` 核两份除类型之外逐字相同。
  - e2e：新 `E/fixtures/host-port.ts`；`E/fixtures/db.ts:52` 的 Postgres 与 `E/fixtures/s3-container.ts:10` 的 S3（子进程经 `start` 消息拿到端口）改用它，`E/fixtures/s3.ts:117` 的 `startS3` 在拒绝时整体重起。
- **证明**：① 纯规则的单测（Go；e2e 是不开浏览器的 smoke，§2.14）：发出的口都在段内、跳过被占的口、进程内不重号、拒绝的几种文字被认出、别的错误立即返回。② 根因的复现（本机探针，不入库）：在 55000–65535 里占住一批端口（监听），让 Docker 挑口连起 N 个 Postgres 容器，记失败数与签名；同样的占用下以段内的显式端口起 N 个，N/N 成功。③ 拒绝文字：本机占住端口 p、以 `HostPort: p` 起容器，实录 Docker Desktop 的错误文字进单测。变异：选口返回 0（交还 Docker）→ 段内的断言失败；去掉“跳过被占的口”→ 被占口的那格失败。
- **剩下的**：testcontainers 的回收器（Ryuk）自己的端口仍由 Docker 挑，同一签名偶发时按环境处理（只重跑一次、记下，§2.14）。
- **本机说明**（README 的“开发环境”`README.md:18-21` 之后与“端到端测试”`:89-110` 之间各一条，内容同一段，e2e 一条只指回去）：测试容器的端口段与原因；回收器的残余；Docker 守护进程超时（`docker.sock` 的 “context deadline exceeded”）时记下 Docker Desktop 的后端日志（`~/Library/Containers/com.docker.docker/Data/log/host/com.docker.backend.log` 同一时刻的行），同一 HEAD 以新标签整套重跑一次，连续两次就停下查 Docker 的资源（20.12）；重跑之前等回收器收尸、本会话的 testcontainers 容器为 0、再等 20 秒（20.13）；不动别的项目的容器、不重启 Docker Desktop（`R03:39-44`）。M7-M8-20.7 要的 WebKit 单独 `--workers=2` 已在 `README.md:102`，不重复。

### 2.6 局域网夹具（M7-M8-20.8、-20.9；T7）

- **事实**：`collaborationLANPage`（`E/fixtures/issue-collaboration-page.ts:8-12`）取第一个非回环的 IPv4；本机开着代理的 TUN 时取到 `utun` 上的 `198.18.0.1`，C8/C12 的 24 格全败在 `/readyz` 30 秒不答（`HO8/M7-closeout.md:306`）。起草时这台机器正开着它（`ifconfig` 的 `utun1024: inet 198.18.0.1`）。
- **做法**：纯函数 `lanAddress(interfaces, override)` 放进新 `E/fixtures/lan-address.ts`：给了 `NERVE_E2E_LAN_ADDRESS` 就用它（它须是本机某个非回环的 IPv4，否则报错并列出候选）；否则取第一个非回环的 IPv4，跳过名字以 `utun` 或 `tun` 开头的接口与 `198.18.0.0/15`（代理的假 IP 段）里的地址；一个都没有就报错并列出全部候选，不退回 TUN 的地址。`issue-collaboration-page.ts:9-12` 改调它。
- **证明**：smoke 的纯检查（§2.14）给假的接口表：`utun` 在前、`en0` 在后取 `en0`；只有 TUN 时报错；覆盖变量取覆盖、写了本机没有的地址报错。变异：恢复“第一个非回环”→ 第一格失败。本机 RED/GREEN：开着 TUN 时原代码的 C8/C12 一格（`E/stories/issue/collaboration-interactions.spec.ts:582` 一支）败在 `/readyz`，改后全过（20.8 的验收）。T7 时 TUN 已关：记下，主控请负责人开着 TUN 时补跑一次（§7）。

### 2.7 晚到的描述编辑器（M6-13*、M5-06i；T8）

- **机制**（`HO8/M6-closeout.md:219-239`）：详情页的描述编辑器是懒加载的块，在标题之后约 0.25–0.4 秒才挂上，把它下面的内容推下约 28–40 像素；一次点击的按下与抬起夹着挂载，click 就派给共同的祖先，处理函数不被调用。详情的次序是父项（`C/components/issues/issue-detail/main-content.tsx:71`）、标题（`:88`）、描述（`:98`）、反应（`:134`）、附件与关联等控件（`:153`）；描述之上的控件不动。`openIssueDetail` 不改（M7/P8 的裁定；`E/stories/issue/editor-loading.spec.ts:275` 开详情页看编辑器载入），守在各故事里。
- **六个故事**（`git grep -l "openIssueDetail(" -- e2e/stories` 的 18 个文件里没有任何编辑器等待的 6 个）：

| 故事 | 打开之后第一个依赖位置的点击 | 判断 |
|---|---|---|
| `E/stories/issue/i8-sub-issues.spec.ts:110-113` | “Add sub-work item”（控件，描述之下） | 加 `descriptionEditorMounted` |
| `E/stories/issue/i10-links.spec.ts:48-51` | “Add link”（控件，描述之下） | 加 |
| `E/stories/issue/i2-update-issue.spec.ts:50-55` | 标题与 “State: Backlog”（标题之上、属性栏） | T8 读完全文件再定：其后有描述之下的点击就加 |
| `E/stories/issue/i17-delete-issue.spec.ts:113-114` | “Options: …” 的按钮 | 核它在页头（描述之上）则不加，写理由 |
| `E/stories/issue/i18-search.spec.ts:227`、`:296`、`:371`、`:395` | `openCommands`（键盘 ⌘K） | 只用键盘、与位置无关，不加，写理由 |
| `E/stories/issue/review-interactions.spec.ts:263-265` | “Sibling work items”（父项一栏，标题之上；工作项已归档、描述只读） | 不加，写理由；其后若有描述之下的点击，用只读也成立的等待（下一条） |

  `descriptionEditorMounted`（`E/fixtures/issue-detail-page.ts:26-33`）只认可编辑的编辑器。只读的描述（归档、只看的访客）下面要点时，加 `descriptionMounted(page, issue)`：等 `[id="editor-container-<id>"] .ProseMirror` 可见（可编辑与只读都有它）；用不到就不加。
- **F16 的展开**（M5-06i）：`openFiles`（`E/stories/files/f16-content-lifetime-page.spec.ts:143-146`）与 `ownerFileReadOnly`（`:695-701`）只看一次 `aria-expanded` 就点。改为：先等描述（`controls` 的 `document`，`:63`，即 `.ProseMirror`，只读也成立）可见，再点，再断言 `aria-expanded` 为 `"true"`——点丢了立即在这里失败，不再等两分钟的文件选择器；不加重点（重点会掩盖丢掉的点击）。同类辅助逐个核：`E/stories/files/f9-comment-files-page.spec.ts:154`、`:163`，`E/stories/files/f18-default-deployment.spec.ts:171`、`:236`（评论的附件在描述之下）照同样的写法；`E/fixtures/issue-filters-page.ts:15`、`E/fixtures/intake-focus.ts:71`、`E/acceptance/g15-archived-vocabulary.spec.ts:36`、`E/acceptance/g19-focus-outlines.spec.ts:102` 在列表页头或收集箱，不在描述之下，写理由不改。
- **证明**：照 M7/P8 的 `c12ff-probe-held`：探针以 `holdEditorImplementation`（`E/fixtures/editor-chunks.ts:30-49`）扣住编辑器的块，在目标的 `mousedown` 时放开（按下与抬起夹着挂载），chromium 与 firefox 各 6 次：原故事（i8、i10 与 F16 的重连一条 `:593`）6/6 在点击处失败，改后 6/6 过。变异：去掉加的等待 → 探针回到失败。改过的文件在 m4-detail、m4-cleanup、m5-content 三个配置里跑（chromium+firefox 一次，WebKit 单独 `--workers=2` 一次）。

### 2.8 收集箱描述的定位与 H20 的窗口（M7-M8-20.4、-20.5；T9）

- **20.4**：`intakeDescription`（`E/fixtures/intake-pages.ts:274-277`）以 `[contenteditable]` 定位，图片的节点视图带 `contenteditable="false"`，描述有图片时匹配多个。改为 `[id="editor-container-<id>"] .ProseMirror`（编辑器的根，可编辑与只读都是它）。6 处调用（`E/stories/collaboration/h11-intake-content-page.spec.ts:51`、`:104`、`:305`，`h11-intake-links-assignees-page.spec.ts:82`、`:184`，`h20-intake-keys-pages.spec.ts:179`）照过。证明：探针给收集箱条目的描述放一张图片，原定位 `click()` 报 strict mode 的多元素（RED），新定位通过（GREEN）；变异：改回原定位 → 探针失败。
- **20.5**：H20 (page) 第一个测试（`E/stories/collaboration/h20-view-pages.spec.ts:77`）有四个“一秒之内没有发生”的窗口（`:111`、`:139`、`:168`、`:206`，帮手 `E/fixtures/dialogs.ts:95-108`）。裁定以证据定：每个窗口找出它守的产品变异（M7/P6a 的 `t12-mut-late-seed-revives` 等；没有现成的就照它守的性质写一个），在 chromium 的 CDP 6 倍降速下各跑 3 次。变异 3/3 被杀：窗口留下，`SR` 写数；有一次没被杀（迟到的写在一秒之后才落）：那个窗口改为等页面处理完迟到的回答的正信号（回答答到、`settled` 之后再两帧）再立即断言，并以同一变异核。文件 375 行，本段加行超过 25 行先按测试另起文件（`:283` 的键盘一条移出）。三种引擎的时长前后各记一次。

### 2.9 I4 的表格排序（M5-06h；T10）

- **事实**：`E/stories/issue/i4-list-order-calendar.spec.ts:355-361` 选排序之后先断言表头的 `aria-sort`（`:357`，5 秒），再等查询与 `toHaveCount(100)`（`:361`）。101 条刚建成的工作项按 `isIssueNew` 整行先画（M7/P8 h13ci 查明，`HO8/M5-closeout.md:95` 一段），换排序时整表连表头换成骨架，慢 runner 上骨架停几秒。
- **做法**：只改故事：选排序之后先等查询（`:358-360` 的轮询上移），再等表格 `toHaveCount(100)`、给这一个断言 15 秒并在注释写量到的数（h13ci 的先例），之后再查 `aria-sort`。产品不改（整行先画是 Plane 的规则，`isIssueNew` 的取舍与一百行的首绘进 v0 之后，M5-06j）。
- **证明**：探针以 CDP 8 倍降速（`Emulation.setCPUThrottlingRate`）跑原故事的一条，3/3 败在 `:357`（RED）；改后 3/3 过（GREEN）。变异：列表只取 99 行 → 15 秒后在表格的断言失败；表头的 `aria-sort` 恒为 `none`（`C/components/issues/issue-layouts/spreadsheet/spreadsheet-header-column.tsx:33`）→ 在 `aria-sort` 失败。

### 2.10 G2 (page) 不依赖运行的时刻（M6-16；T11）

- **事实**：`E/stories/planning/g2-cycle-status-page.spec.ts:38-48` 按上海此刻的小时挑浏览器的时区，`:63` 与 `:121` 在跨过上海的午夜时以明确的消息失败；nerve 用真实的时钟算状态。
- **做法**：故事改为 `clockTest`（`E/fixtures/test.ts:103`）：开始即 `world.advance(offset)`（`E/fixtures/clock.ts:103-114`，`NERVE_CLOCK__OFFSET`，test 环境允许，`server/internal/platform/config/validate.go:77-78`；I16 (page)、H2–H4 (page) 的先例），把 nerve 的业务时钟拨到“此刻上海的日子之后两天的上海正午”（上海没有夏令时，正午即 `T04:00:00Z`）。项目的日子 `day` 由这个时刻定、离午夜十二小时，故事跑多久都不跨日；浏览器留在真实时钟与 Pago Pago（UTC−11），它的日子最多是上海的此刻之后一天，永远不是 `day`。`anotherDayZone` 删去；标题仍说上海。账户在拨钟之后的进程上注册（旧进程的令牌作废，H2–H4 (page) 的注释）。
- **证明**：① 复现原失败：把目标时刻改为那天上海的 23:59:50 → 故事在跨日处失败（`:121` 的消息或状态的断言）；② 目标为正午 → 过；③ 变异：offset 为 0（nerve 回到真实时钟）而 `day` 仍按目标算 → 状态的断言失败。chromium 连跑 3 次与 m6-pages 配置各一次。

### 2.11 F11 的中止读（M6-07；T12，限时一天）

- **事实**：F11 (page) 在两次被拒的粘贴之后撤销，编辑器把正文里已有的图片重读一遍（元数据、内容），故事的下一步替换元素，内容的读在途被中止，观察器（`E/fixtures/browser.ts:85-92`）记为失败，`finish`（`E/fixtures/content-files-page.ts:221-226`）不放过；只有记录最近访问的 POST 被豁免（`:89` 的 `VISIT`）。M6、M7 共记了十余次，延迟内容的读 150 毫秒复现不了。图片的节点视图读资源在 `web/packages/editor/src/extensions/custom-image/components/node-view.tsx:24`（`useImageRead`）。
- **做法**：先以确定性的复现回答“为什么撤销会重建已有图片的节点”：编辑器的单测（`web/packages/editor/src/editor-images.test.tsx` 一带）数撤销前后对已有图片的读——撤销之后再读即 RED；jsdom 复现不了就用浏览器探针数撤销前后的 `GET /api/v0/assets/{id}`、`…/content`。查出是哪一个事务、为什么节点视图被销毁重建（`SR` 写根因与证据）。
  - 重建不是预期（节点没变却换了视图，或读没有按资源复用）：在编辑器里修，撤销不再重读；观察器不放宽，`VISIT` 的豁免照旧（它是丢开不管的写，与读不同类）。变异：撤回修复 → 单测失败。
  - 重建是预期（撤销确实换了节点）：编辑器不改；F11 在 `finish` 的 `expected` 里只放过“撤销之后被中止的那一张复制品的读”，以资产 id 与 `ERR_ABORTED`/`NS_BINDING_ABORTED`/`NS_ERROR_ABORT` 判，别的中止照旧失败；不加全局的放宽。
  - 一天之内定不下：停下报告主控，F11 留在偶发清单（只重跑该文件一次、记下，`HO8/M6-closeout.md:154` 的规则）。
- **验收**：F11 在 m5-content 配置（chromium+firefox、WebKit 单独 `--workers=2`）与 chromium `--repeat-each=5` 都过；改了编辑器时 `make test-web` 与 F12、F16 的页面故事照过。

### 2.12 C7 与 e2e 每片的余量（M6-01；T13，C7 限时半天）

- **C7 的事实**（`HO8/M6-closeout.md:12`、`:25`、`:41`）：`E/stories/issue/collaboration-interactions.spec.ts:423` 的键盘选主题故事注入 30 秒的慢退场（`:456-458`，只对 `[data-leave]` 生效），`reopenDuringExit`（`:464-472`）期待面板停在 `data-leave`。三次 CI 失败：第一次 `Control+k` 时面板已不在；第二次 `Meta+k`（`:475`）时面板 `hidden`、`data-leave` 为空；同一处选项可见约 30 毫秒后面板整个卸下。本机与 `--repeat-each=5` 从没复现。
- **做法**：探针在页面里记面板的 `data-leave`、`data-closed`、`hidden` 与 `getAnimations()` 的数目及时刻（MutationObserver），chromium 自然时序 40 次、CDP 4 倍降速 40 次，按三种失败的形状分类。每个候选的成因以对照或变异证伪或证实，不以第一个假设为结论（例：Headless UI 在退场开始时找不到正在跑的过渡——30 秒的规则只跟着 `data-leave`，样式还没算就判过渡结束；反转之后的再次退场同理）。根因在故事的技法（注入的慢退场在反转之后挡不住）：只改故事并以复现与变异核；在产品且用户可感：停下报告主控；半天之内定不下：进偶发清单，照 M6-M8-01 的规则（再失败只重跑一次，再不过停下报告）。
- **余量**：`SR` §5 按 runner 映像列最近的 main CI 与本段两次分支 CI 的 e2e 两片（作业秒数与 E2E 一步），以慢映像的最坏值（或快映像 × 1.30）比 35 分钟（2100 秒）与八成（1680 秒）；main CI 46443794839 的两片 1096、1213 秒（`D:22`）。本段给默认套件加的时长照 M6、M7 的写法估（§2.14）。只记数、不改结构（P1b）。

### 2.13 `navigation.yaml` 与处理结果（M7-M8-08.5；T14，主控）

- **08.5**：`api/modules/navigation.yaml` 893 行。总体设计 §6.3 第 5 条：“接口描述按模块一个文件（3.1），不受这一条的限制（M2/P3a 评审）”（`V0:444`）；`issue.yaml` 3285 行、`planning.yaml` 1880 行同理。照此写明关闭，不拆（拆开即违背“按模块一个文件”）。
- **处理结果**：21 行在各自的交接下加“处理结果（M8/P1）”（`D:439`），写做法、证据（`SR` 的节、收据、提交）与是否关闭；`status` 不改（收尾关）。M3-03 写“已改 `M8/P1`，随各段与收尾继续”；M5-06e 的发布说明一半属 P7b（M5-06a）。
- **阶段记录**：`SR` 的偶发清单、普查名单、各 Task 的裁定、检查点与 CI 的表（照 M7-M8-11.2：web 三步、server 两路的作业与 bootstrap、e2e 两片，各带 runner 映像）。

### 2.14 门禁、检查点、CI 与默认套件

- **默认套件**：只加两个文件的不开浏览器的纯检查：`E/stories/smoke/host-port.spec.ts`（§2.5，六格）与 `E/stories/smoke/lan-address.spec.ts`（§2.6，四格），标题不以故事编号开头（P6 的配对检查按编号认，`D:23`）；改的故事不加例。T1 与 T14 以 `--list` 核条数（594 → 604）。
- **增量的估计**：G2 多起两次 nerve（约 3–5 秒，落在一片）；T8 的等待每条约 0.3 秒；两个纯检查不到 1 秒；T2、T3 的等待算进 bootstrap 的第 1 路停查线（§2.2）。
- **检查点**：0（T1，`gates.sh`）；1（T14，`final.sh`：七项加八个页面配置——m7-pages、m6-pages、m6-acceptance、m4-list、m4-filters、m4-detail、m4-collaboration、m5-content，每个 chromium+firefox 一次、WebKit 单独 `--workers=2` 一次，负责人 2026-11-28 的规矩）；终检同 1。检查点 1 与终检之后各一次分支 CI。
- **已知的环境间歇**：M6-M8-05（testcontainers 的端口或 “invalid port”）与 M6-M8-07（F11 的 `ERR_ABORTED`，T12 之前）只重跑一次、记下；别的红先查根因。

## 3. 局部裁定

- **R1** phase 用 `M8/P1`（§2.1）：`PHASE_RE` 不认 `M8/P1a`，`D:443` 定 P1a、P1b 共用。
- **R2** 启动任务的等待只补在足迹相交、且第一把锁或墓碑之前（§2.2）：全部都等使包的时长翻倍（`BS/issue_world_test.go:103-104`）；第 1 路 +30 秒停查。
- **R3** 四处锁检查都等分发（§2.3），包括今天前面没有工作项写的两处 `EXCLUSIVE`：没有在途的分发时零成本，以后在前面加写的人不必再记 R10。
- **R4** 07.3 用会失败的守卫，不改为排除周期任务（§2.4）：排除要动测试应用的任务表，守卫只读配置。
- **R5** 07.4 用以测试函数为值的登记表（§2.4）：编译期保证每个排除的标签都点得出它的锁序测试；先搬移再改，因为原文件 426 行。逐写的缺口不在 P1a 自行补，报主控。
- **R6** 测试容器显式绑定 `[20000, 32767]` 里的端口（§2.5）：这是 M6-M8-05 的验收列出的第一种做法（“测试容器助手自己在本机选空闲端口并显式绑定、在端口转发失败时换端口重启容器”），不要负责人改本机的系统设置；Go 的两份副本照旧各留一份（架构测试不许平台的包互相导入），改法逐字相同。
- **R7** 局域网夹具没有合格的地址就报错，不退回 TUN（§2.6）。
- **R8** 详情的编辑器等待放在故事里，`openIssueDetail` 不改（§2.7，M7/P8 先例）；F16 的展开先等描述、再断言，不重点。
- **R9** H20 的窗口以降速下的变异是否被杀来定留或换（§2.8）。
- **R10** I4 只给表格的一个断言 15 秒，产品不改（§2.9，h13ci 先例）。
- **R11** G2 拨 nerve 的业务时钟到正午，浏览器留在真实时钟（§2.10）：两边的日子由构造保证不同，不必再按小时挑时区。
- **R12** F11 先查根因；能修就修编辑器、观察器不放宽；预期的重建只在 F11 局部放过（§2.11）。
- **R13** C7 限时半天，结论以对照或变异为据（§2.12）；M7 的教训是头两个假设都错过。
- **R14** 探针、复现与降速运行都放台账，不入库；入库的只有修法、守卫与两个纯检查。
- **R15** M7-M8-11.1 的回填另起一段，不改 M7 的原文（§2.1）。

## 4. 验收标准

- [ ] A1 `K:2` 为 `M8/P1`，是 P1a 的第一个实现提交；`node tools/keywords.mjs` 通过。
- [ ] A2 `HO8/M7-closeout.md:200` 之后有 M7-M8-11.1 的第三个数（787 秒、52.5%，带出处与映像）。
- [ ] A3 启动任务的普查名单在 `SR` §4：每个候选有判据与处理；补的等待都在第一把锁或墓碑之前；每一类有一个确定性复现与“去掉等待即失败”的变异；第 1 路没有越过 +30 秒（或已停下报告）。
- [ ] A4 m-2 有确定性复现的结论：修了的有变异；没修的写明、进偶发清单。
- [ ] A5 四处锁检查先 `waitForFanouts`；挡住分发的复现修前失败、修后通过，变异回到失败。
- [ ] A6 07.3 的守卫在间隔改为一分钟时失败；07.4 的登记表就位，删去一个标签即失败；三个标签的逐写核对在 `SR` §4（有缺口已报主控）。
- [ ] A7 Go 与 e2e 的测试容器都显式绑定段内的端口、被拒换口；纯检查与变异；根因的本机复现（占住 VM 段时让 Docker 挑口会失败、段内显式绑定 N/N）；README 的本机说明含 20.12、20.13。
- [ ] A8 局域网夹具跳过 TUN、可覆盖、无合格地址即报错；纯检查与变异；开着 TUN 的本机 C8/C12 全过（或已交主控请负责人补跑）。
- [ ] A9 六个详情故事各有结论（加等待或写理由），F16 的展开先等描述再断言；扣住编辑器的探针修前失败、修后通过，变异回到失败；m4-detail、m4-cleanup、m5-content 三引擎过。
- [ ] A10 `intakeDescription` 为 `.ProseMirror`，带图片的探针修前失败、修后通过；H20 四个窗口各有降速下的结论。
- [ ] A11 I4 先等表格再查表头；8 倍降速修前失败、修后通过；两个变异各在所守处失败。
- [ ] A12 G2 (page) 在拨钟的世界里跑；目标改到 23:59:50 复现原失败，正午过；offset 为 0 的变异失败。
- [ ] A13 F11 有根因（或已停下报告）；修了编辑器的有单测与变异；观察器没有全局放宽。
- [ ] A14 C7 有根因与修法（或进偶发清单）；e2e 每片的余量按映像列出。
- [ ] A15 M7-M8-08.5 以 `V0:444` 写明关闭；21 行都有“处理结果（M8/P1）”；默认套件 604 条；检查点 1、终检与两次分支 CI 照 §2.14；`.github/` 没有改动。

## 5. 交接与后续责任

- **给 P1b**：检查点与 CI 的秒数（按映像）、本段对第 1 路的增量；P1b 照 `D:448` 加第三路与拆 web 作业。
- **给 P8**：偶发清单（C7、m-2、回收器的端口与守护进程超时、F11 若未修）带着重跑规则进发布前清单；M7-M8-20.8 若未在开着 TUN 时补跑，P8 的本机运行补。
- **v0 之后**（已在 `D:436`）：M6-13 的产品修复（预留编辑器的高度或下拉跟随）；`isIssueNew` 与一百行的首绘（M5-06j）。
- **T4 的缺口**（若有）：主控定是 P1a 补目录驱动的 `planning`、`asset` 锁序测试，还是作为新行进 v0 之后。

## 6. 与 Plane 的差异

没有产品行为的变化。T12 若修了编辑器的图片读取（撤销不再重读已有图片），登记进 `docs/v0/frontend-changes.md` 的 M8 一节（Plane 的编辑器在撤销时重建并重读）。

## 7. 给负责人

P1a 不等负责人（`D:474`）。只有一件可能要负责人动手：T7 执行时若本机代理的 TUN 已关，M7-M8-20.8 的验收要一次开着 TUN 的本机运行（C8/C12），主控届时请负责人打开 TUN 跑一次。
