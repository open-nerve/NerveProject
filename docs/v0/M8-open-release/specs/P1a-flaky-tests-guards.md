# M8 / P1a：不稳测试与守卫

> 状态：已完成（2026-12-04）：合并 `8b82bb37`（`--no-ff`），main CI 47315205446 attempt 1 全绿；17 个 Task（T1–T15，与检查点 1 之后的 T16、T17），§4 的 A1–A15 已勾、各带出处；整审、修复轮、限定复审、终检与集成见[阶段记录](../reviews/P1a-flaky-tests-guards-review.md) §9（P1b 的 T1 回填）。预检 [re-102](../../../reviews/re-102-M8P1a预检.md) 修正后通过，修正已改入（2026-12-03；Task 重新编号为 T1–T15，与预检所用旧号的对照在 plan 的 Tasks 一节开头）。基线：设计分支 `codex/m8-design`（HEAD `1d63171f`）连同本 spec 与 [plan](../plans/P1a-flaky-tests-guards.md) 合入 main 的 noff（T1 以 `git rev-parse` 取全 SHA 记台账）；它之下的 main 是 `1302cb43`（M7 收官，main CI 46443794839 全绿）。设计见 [M8 设计](../M8-design.md) §11.2（`:430-432` 的归类与 M7-M8-11.1 的回填）、§12（`:443` 的 phase 规则、`:447` 的 P1a 一行、`:474` 的“P1a 不等负责人”）与附录 A 标 P1a 的行。现状调研在设计台账 `.superpowers/sdd/M8-design/research/handoff-inventory.md`（§2、§4 的行号即下文交接的行号），本段的调研、探针与收据在本段台账 `L`。

缩写：`D` = M8 设计；`HO8` = `docs/v0/M8-open-release/handoffs`；`BS` = `server/internal/bootstrap`；`E` = `e2e`；`C` = `web/apps/web/core`；`K` = `tools/keywords.json`；`V0` = `docs/v0/v0-design.md`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P1a-flaky-tests-guards/`（不入库）；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P1a-flaky-tests-guards-review.md`（T1 建）；`TCN` = 主目录 `node_modules/.pnpm/testcontainers@12.1.0_supports-color@10.2.2/node_modules/testcontainers/build`；`TCG` = `~/go/pkg/mod/github.com/testcontainers/testcontainers-go@v0.44.0`。

## 1. 目标与边界

P1a 是 M8 的第一个实现段（`D:447`）：把会让默认 CI 或发布候选运行失败的不稳测试查到根因、修掉或守住（`D:432` 的归类），每个守卫都有一个能让它失败的变异；第一个提交把关键词的 phase 改为 `M8/P1`；回填 M7-M8-11.1 的第三个数。20 行交接（`D:447`）与它们的去处：

| 行 | 交接（`HO8/`） | 本段的做法 | 节 / Task |
|---|---|---|---|
| M3-03 | `M3-closeout.md:17` | 第一个提交把 `K:2` 改为 `M8/P1`；收尾改 `M8/closeout` | §2.1 / T1 |
| M5-06e | `M5-closeout.md:86` | 启动任务与锁测试：普查之后逐个补等待或写理由 | §2.2 / T3、T4 |
| M7-M8-07.2 | `M7-closeout.md:147` | 同上（普查的名单写进 `SR`） | §2.2 / T3、T4 |
| M7-M8-07.5 | `M7-closeout.md:150` | m-2 的确定性复现，复现得到就修 | §2.2 / T4 |
| M7-M8-07.1 | `M7-closeout.md:146` | 前两处锁检查先等分发（R10）并确定性复现；后两处只加等待与注释 | §2.3 / T5 |
| M7-M8-07.3 | `M7-closeout.md:148` | 资产清理间隔的前提改为会失败的守卫 | §2.4 / T6 |
| M6-05 | `M6-closeout.md:101-122` | 测试容器在本机选不重叠的主机端口并显式绑定、被拒即换口重起（Go 与 e2e，含 e2e 的回收器），README 的本机说明 | §2.5 / T7、T8 |
| M7-M8-20.12 | `M7-closeout.md:310` | Docker 守护进程超时的记法写进同一段本机说明 | §2.5 / T8 |
| M7-M8-20.13 | `M7-closeout.md:311` | “等 ryuk 收尸、容器为 0 再跑”写进同一段 | §2.5 / T8 |
| M7-M8-20.8 | `M7-closeout.md:306` | 开着 TUN 的本机跑一次 C8/C12 全过 | §2.6 / T2 |
| M7-M8-20.9 | `M7-closeout.md:307` | 局域网夹具跳过 TUN 的地址、可由环境变量覆盖 | §2.6 / T2 |
| M6-13* | `M6-closeout.md:219-239` | 六个未守的详情故事逐个守住；产品修复（预留高度或跟随）进 v0 之后（`D:436`） | §2.7 / T9 |
| M5-06i | `M5-closeout.md:91` | F16 的展开先等描述、再确认 `aria-expanded`；同类辅助逐个核 | §2.7 / T9 |
| M7-M8-20.4 | `M7-closeout.md:302` | `intakeDescription` 改为 `.ProseMirror` | §2.8 / T10 |
| M7-M8-20.5 | `M7-closeout.md:303` | H20 的四个一秒窗口以降速的证据定留或换 | §2.8 / T10 |
| M5-06h | `M5-closeout.md:90` | I4 的表格排序先等新表、再查表头 | §2.9 / T11 |
| M6-16 | `M6-closeout.md:276-281` | G2 (page) 不依赖运行的时刻 | §2.10 / T12 |
| M6-07 | `M6-closeout.md:139-158` | 查明撤销时重建图片节点的原因，修编辑器或写明预期，再定观察器对中止读的处理 | §2.11 / T13 |
| M6-01 | `M6-closeout.md:12-50` | C7 限时查因（查不到进偶发清单、P8 复核，P1a 不关闭）；e2e 每片的余量复核 | §2.12 / T14 |
| M7-M8-08.5 | `M7-closeout.md:165` | 契约文件不受 400 行约束（`V0:444`），写明关闭 | §2.13 / T15 |

另：M7-M8-11.1 的第三个数（交接普查 §2 的“可指针关闭”一项，`D:430`）由 T1 回填。

**M7-M8-07.4 已移到 P5**（`M7-closeout.md:149`；主控 2026-12-03，re-102 I7）：缺口今天就看得见——契约里 `planning` 有 16 个写、`asset` 有 4 个写，点名的六个自有锁序测试（`BS/planning_transfer_lock_test.go:22`、`:83`，`BS/planning_preferences_lock_test.go:55`，`BS/assets_lock_order_test.go:18`、`:59`，加上 `issue` 的目录驱动测试 `BS/issue_write_locks_test.go:239`）在 `planning` 只盖转移与页面偏好、在 `asset` 只盖复制与内容。逐写补锁序测试属正确性，照归类进 P5（设计 §12 的 P5 一行与附录 A），不进 v0 之后；P1a 不搬 `writesOnAProject`、不加登记表。

**P1a 不做**：
- CI 的结构与余量（`D:432`、`:448`）：第三路、web 作业拆分、`web#test` 不缓存、lint 程序的缓存、分支保护与日期炸弹的扫查都是 P1b；`.github/` 不动。
- 产品的版面修复（M6-13 的预留高度或下拉跟随，`D:436` 的 v0 之后清单）；Headless UI、tiptap 等依赖的升级或补丁（要负责人）。
- 新的接口、表、迁移、依赖与产品行为。产品代码只在 T13 查实根因属编辑器、且修法不越出 `web/packages/editor` 的图片读取时改。
- 只在本机、且不碍发布候选的引擎差异（M7-M8-20.1–.3、.11、.14，M5-06c 等，`D:696`、`:756`、`:759` 的 v0 之后行）。
- M7-M8-07.4（上文，P5）。

**P1a 之前 main 的样子**：`K:2` 是 `M7/closeout`；启动任务的等待只在观察型世界与少数测试里（`BS/issue_world_test.go:79-84`、`:87-109`），其余世界靠各测试自己（`HO8/M5-closeout.md:86`）；两处 `FOR UPDATE NOWAIT` 与两处 `EXCLUSIVE` 不等分发；`purge_late_deletion_test.go` 默认资产清理一小时一次；测试容器让 Docker 挑主机端口（`server/internal/platform/postgres/pgtest/hostport.go`、`server/internal/platform/s3test/hostport.go` 两份副本，除包名、导入与容器类型之外还差一句注释与移除容器的超时——20 秒对 30 秒，`:31-32`；`E/fixtures/s3-container.ts:10` 的 `HostPort: "0"`；e2e 的回收器也由 Docker 挑口）；局域网夹具取第一个非回环的 IPv4（`E/fixtures/issue-collaboration-page.ts:9-11`）；六个详情故事打开即点；G2 (page) 按上海此刻的小时挑浏览器的时区；F11、C7 各有未查实的间歇；M7-M8-11.1 的第三个数只在仓库外的收据。

**P1a 之后 main 的样子**：phase 是 `M8/P1`；每个已知的间歇要么有根因、修法与一个让守卫失败的变异，要么在 `SR` 的偶发清单里写明证据、重跑规则与 P8 的复核；20 行交接各有“处理结果（M8/P1）”；本机的端口与 Docker 有说明，两份 `hostport.go` 由 `archtest` 守着不走样；默认套件多两个文件、十一格不开浏览器的纯检查（§2.14）。

## 2. 交付合同

### 2.1 phase、回填与台账（T1，主控）

- **phase**（M3-03，`D:443`）：`K:2` 由 `M7/closeout` 改 `M8/P1`。`tools/keywords.mjs:23` 的 `PHASE_RE` 只认 `M<n>`、`M<n>/P<k>`、`M<n>/closeout`，`M8/P1a` 不合法，所以 P1a、P1b 共用 `M8/P1`；唯一的 `until: "M8/closeout"`（`copy-hook`，`K:3538`）此时不到期。这是 P1a 的第一个实现提交。
- **M7-M8-11.1 的回填**：在 `HO8/M7-closeout.md:200` 之后加一段“处理结果（M8/P1，回填第三个数）”，M7 的原文不改：main CI 46443794839（`1302cb43`）attempt 1 的 web 作业 787 秒（Lint 63 / Unit tests 682，期限 1500 秒的 52.5%），出处 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-closeout-integration-20261130/IR/receipt.md:6`；Unused code、Build 两步的秒数与 runner 映像由 T1 以 GitHub 的作业接口只读取得（取不到就写“收据未记”）。连同 `:200` 的 796、797 秒，25 分钟之下连续三次 main CI 都在八成之内；本条照 `D:430` 由收尾以指针关闭。
- **台账与工具**：worktree `.codex/worktress/codex/m8-p1a`，分支 `codex/m8-p1a`。`L` 取设计台账的 `run-check.py`、`mutate.py`、`wait-run.sh`、`archive.py`、`doc-links.py`（台账路径改为 `L`），`gates.sh`、`final.sh` 取 M7/P8 的归档（`/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-P8-integration-20261130/payload/worktree/.superpowers/sdd/P8-closeout-evidence/`，只改 worktree 与台账的路径）。`SR` 的骨架：§1 方法与范围、§2 行 → Task、§3 实施中的裁定、§4 证据（含偶发清单）、§5 门禁、检查点与 CI、§6 时长、§7 交给 P1b、P5、P6 与 P8、§8 文档、§9 审查与集成。设计 §14 的 P1a 一行改“进行中”并链本 spec、plan 与预检。
- **基线**：默认套件以 `--list` 定实数（T1 时应为 594，M7/P8 的 `t8-default-list`；不符照实写并改本 spec 与 plan 的数）。检查点 0（`gates.sh cp0`）在 T2 之后、T3 之前由主控做（re-102 I1：本机开着代理的 TUN，T2 之前默认套件 chromium 一路的 C8/C12 24 条败在 `/readyz`），记 bootstrap 第 0、1 路的秒数（第 1 路是本段的停查基线）。

### 2.2 启动任务与锁测试（M5-06e、M7-M8-07.2、-07.5；T3、T4）

- **事实**：`waitForStartupRuns`（`BS/issue_world_test.go:105-109`）等六种启动即跑的任务各完成一次（身份的会话清理、自动归档、描述版本的修剪、物理清理、资产清理、迭代的冻结）；观察型世界在交出前等它（`:79-84`），其余世界不等——全部都等会让包的时长翻倍（`:103-104`）。别的世界构造函数（如 `BS/ending_world_test.go:50`、`BS/membership_world_test.go:49`、`BS/project_row_races_test.go:131`）等不等还没有核。测试应用的池只有 4 个连接（`BS/app_test.go:71`）。`queuedRun`（`BS/startup_run_stand_in_test.go:19-25`）是“一个启动任务排在持有者之后”的确定性替身，`letGoOnceWaitedOn`（`:78-106`）让它在有人等它时放手；替身不看启动任务，补不补等待它都照样排进去，所以只核得了机制。
- **普查（T3，只出台账的文档）**（07.2 与 M5-06e 的验收）：候选是 bootstrap 里造好数据之后持行锁或表锁（`lockedTables`、`holding`、`acquireFixtureRow`、`FOR UPDATE`、`FOR NO KEY UPDATE`、`FOR SHARE`、`LOCK TABLE`、`NOWAIT`）或写墓碑（`deleted_at`）再断言、却既不等启动任务也不在会等的世界里的测试。照这个定义（含写墓碑的）减去同一函数里已有等待或用 `newObservedIssueWorld*` 的，`git grep` 的初筛今天是 113 个文件、196 个顶层测试（re-102 I6 重数；只按锁、不算墓碑的是 86 个文件）。先读六个任务的代码，写出各自锁什么、读写什么（足迹表，带 file:line），并列出 `BS` 里每个世界构造函数等不等启动任务，候选再减去会等的世界里的。每个候选按足迹判：它持有或断言的东西与某个足迹相交、且那个任务插进来会改变断言（阻塞的探针、`NOWAIT`、行数、墓碑的复原），或它的屏障让应用只剩一个连接，就在**第一把锁或第一块墓碑之前**补 `waitForStartupRuns`；否则写不需要的理由。名单（测试、判据、处理、理由、所属的类）先在台账，T15 抄进 `SR` §4。
- **时长**：T4 补的等待让本机第 1 路比检查点 0 多出 30 秒以上即停下报告主控（P1b 的第三路还没就位，`D:486`）。
- **证明（T4）**：每一类补法（项目锁、资产行、单连接；普查分出别的类照加）两步都要，探针是台账里的临时测试文件、不入库：
  - ① **替身核机制**：探针以 `queuedRun` 让替身（照足迹里那个任务的语句）排在持有者之后，替身拿到行之后经 `letGoOnceWaitedOn` 放手（像真的启动任务很快结束）。RED 须落在原测试的探针断言上，不能败在替身一直扣着的 5 秒或 `queuedRun` 的“没排上”。
  - ② **外来领导者核修前修后**：照 M7 的做法（`docs/v0/M7-collaboration/reviews/shard-hash-review.md:38`：应用起来之前往世界的库里插一个外来的 River 领导者、6 秒时让出，启动任务因此一定落在测试扣锁之后）：不补等待 → 失败；补了 → 通过；去掉补的等待的变异 → 失败。变异改哪个文件写明：探针包住真测试（调用入库的测试函数、只在它的应用起来之前插领导者）时，变异改入库的测试；领导者只能插在探针自己建的世界里、探针须照抄测试时，变异改探针里同一行，另以 `diff` 核探针与真测试只差插领导者的几行。
  - 两步都复现不了的类写明并进偶发清单，不补。
- **m-2**（07.5，T4）：`TestRowFixtureAcquisitionWaitsBeforeMemberRecheck`（`BS/row_lock_fixture_acquisition_test.go:54`）在 `:67-74` 持项目行之后发请求。先以替身（`queuedRun` 让修剪的 `SELECT 1 FROM projects WHERE id=$1 FOR NO KEY UPDATE` 排在 `first` 之后、`letGoOnceWaitedOn` 放手）看这个测试是否在它自己的探针断言上失败；失败则照同一记录 §5 的修法在 `:67` 之前 `waitForStartupRuns`，再以外来领导者的探针核：修前失败、修后通过、去掉这一行的变异失败。替身不让它失败（它的探针分得清），写明“机制成立、本测试不受影响”，不改，进偶发清单的“已核”一栏，P8 照 §5 复核。

### 2.3 分发与锁检查（R10，M7-M8-07.1；T5）

- **事实**：`BS/assets_resources_test.go:89-103` 与 `BS/asset_s3_recovery_test.go:88-100` 建了有收件人的工作项之后，在应用的池上逐行 `FOR UPDATE NOWAIT`（`users` 的 bob、`workspaces`、`projects`、`file_assets`）；分发（`server/internal/modules/notification/app/fanout.go:62-116`）在事务里先 `FOR SHARE` 工作项行、最后插通知，外键对工作区、项目与收件人的行取 `FOR KEY SHARE`，与 `FOR UPDATE` 冲突——在途的分发让检查误报。分发等一把锁最多 `issue.write_lock_timeout`（测试配置 4 秒，`BS/issue_writes_test.go:78-79`），到期失败回滚，River 再重试。`BS/issue_draft_resources_test.go:25` 与 `BS/asset_image_account_first_test.go:40` 的多表 `EXCLUSIVE` 与分发的次序相反，有死锁的形状（`R03:134`），但它们前面今天没有工作项的写、没有在途的分发。
- **做法**：四处都在第一把锁之前 `waitForFanouts(t, w.pool)`（`BS/notification_fixture_test.go:182`；没有在途的分发时立即返回），注释指向 R10 与本条。后两处只加等待与注释——交接对它们的验收只要等待或注释（`HO8/M7-closeout.md:146`），前面没有写、没有可复现的东西，不设 RED 与变异。
- **证明（前两处，确定）**：探针（不入库）在建工作项之前另开事务 A 持收件人在 `users` 的行 `FOR UPDATE`，分发就停在插通知时对收件人的外键检查上，事务开着、已持它先核的那几行。分发持着哪几行，以一条同形、不带 `NOWAIT` 的检查在另一个连接上排队、读它的 `pg_blocking_pids` 核（行锁不在 `pg_locks` 里），写台账，读完取消；不是工作区或项目就改挡那一列。看到分发的后端排在 A 之后（`pg_blocking_pids`），就起一个 2 秒放开 A 的后台定时器，并立即——在分发 4 秒的期限之内——对分发持着的那几行做 `FOR UPDATE NOWAIT`（不含 A 扣着的收件人那一行：挡住那一行的是 A 自己）。不等分发的写法立即失败，挡住它的是分发的后端（RED）；有 `waitForFanouts` 的写法等到 A 放开、分发做完再检查 → 通过（GREEN）。变异：探针里去掉 `waitForFanouts` → 在 A 还扣着时检查、立即失败。四个测试本身 `-count=10` 各过一次。

### 2.4 资产清理间隔的守卫（M7-M8-07.3；T6）

- **07.3**：`TestPurgeParentCascadesUnprocessedIssueRows`（`BS/purge_late_deletion_test.go:20`）在 `:36-40` 等资产清理的启动运行，靠“下一次在一小时之后”（`BS/asset_fixture_test.go:37` 的 `CleanupInterval: time.Hour`，全文件恰一处；`BS/issue_retention_interleaving_test.go:23-34` 只改另三个间隔）。守卫：`newRetentionWorld`（`BS/issue_retention_interleaving_test.go:28`）改调新的 `newRetentionWorldWith(t, also func(*config.Config))`，这个测试经 `also` 读出实际的 `cfg.Files.CleanupInterval`，短于 `purgeLateDeletionNeeds` 即 `t.Fatalf`，消息指向 M7-M8-07.3。`purgeLateDeletionNeeds` 取本机与 CI 上这个测试最长用时的 5 倍、向上取整到分钟，**下限两分钟**（T6 先量，台账写数）：最长不过 12 秒时取整只得 1 分钟，守卫 `interval < needs` 就杀不死一分钟的变异（re-102 m1）。变异：`asset_fixture_test.go:37` 的间隔改成 `time.Minute` → 守卫失败。
- 07.4 不在 P1a（§1）。

### 2.5 测试容器的主机端口与本机说明（M6-05、M7-M8-20.12、-20.13；T7、T8）

- **根因**（`HO8/M6-closeout.md:106`）：Docker Desktop 的 VM 从 55000–65535 挑主机端口再在 macOS 上监听，macOS 的临时端口是 49152–65535，两者重叠；端口被本机的出站连接占着时转发静默失败，表现为等映射端口超时（Go 约 60 秒，e2e 的 testcontainers 10 秒）。Linux 的 Docker 偶尔也在自己的分配里撞上（P3b 的分支 CI 44793862354，`:122` 的末句）。现有的重试（`pgtest/hostport.go:13-57`）只认 Linux 的拒绝文字。
- **做法**：测试容器自己选主机端口并显式绑定。端口段 `[20000, 32767]`：在 macOS 的临时段、Docker Desktop 的 VM 段与 Linux 的临时段（32768–60999）之外，出站连接不会占它。候选口在段内**均匀随机**取（按序或固定种子会让并行的包系统地撞同一串口）；选口时在 `127.0.0.1` 与 `0.0.0.0` 上各试绑一次、立即放开，进程内记下已发出的口不再发。Docker 拒绝就删掉容器、换一个新口重起，至多三次；拒绝的文字是 Linux 的 “programming external connectivity … address already in use”、“port is already allocated”（显式绑定之后，后者正是别的进程抢先绑了同一个口）与 T7 在本机实录的 Docker Desktop 的文字。跨进程没有共用的账（`go test ./...` 每个包一个进程；同一个 bootstrap 进程里 pgtest 与 s3test 是两份副本、两本账），靠随机候选加被拒换口兜住。e2e 另认 testcontainers 的 “Timed out after … waiting for container ports to be bound to the host”（10 秒即到，换口重起的代价小），每次重起打印原因，免得 Docker 慢被三次重起盖住；Go 的同类超时约 60 秒，不认，靠显式端口避免。
  - **试绑与防火墙**：Go 只 `bind` 不 `listen`、不带 `SO_REUSEADDR`（开着防火墙的 macOS 会给每个 `listen` 的测试程序弹“接受传入连接”）；Node 没有只 bind 的 TCP 接口，T8 先核本机防火墙的状态并写明。
  - **Go**：`pgtest/hostport.go` 与 `s3test/hostport.go` 两份副本同样改（选口、拒绝的文字、`startPublished` 把端口交给起容器的函数），各自的 `hostport_test.go` 加同样的格；`pgtest.go:117` 与 `s3test/service.go:64-79` 绑定选出的口。不合成一个共用的包：架构测试不许平台的包互相导入（`server/internal/archtest/rules_test.go:43` 的规则、`:253-260` 的 `platformPackagesAreIndependent`，`pgtest` 属 `postgres`），副本是这条规则的代价。T7 把两份今天的差（一句注释、20 秒对 30 秒的移除超时）统一，并在 `archtest` 加一格比对：两份把包名、导入与容器类型换成同一个占位之后应相同，不同即失败——两份以后不走样，不是一次性的收据（re-102 m5）。
  - **e2e**：新 `E/fixtures/host-port.ts`；`E/fixtures/db.ts:52` 的 Postgres 与 `E/fixtures/s3-container.ts:10` 的 S3（子进程经 `start` 消息拿到端口）改用它，`E/fixtures/s3.ts:117` 的 `startS3` 在拒绝时整体重起。回收器的口也绑：全局准备在第一个容器之前（`E/global-setup.ts:14` 同时起 Postgres 与 S3 之前），环境里没有 `TESTCONTAINERS_RYUK_PORT` 就设成选出的段内口，并传给 S3 子进程——testcontainers 12.1.0 新建回收器时读它、给了就显式绑定（`TCN/reaper/reaper.js:77-79`），建失败时不缓存、下一次起容器再建并重读（`:26-53`）。回收器被拒或绑定超时照 `onHostPort` 换口重起；失败的回收器容器有没有留下，T8 核，留下就删。
- **证明**：
  - ① 纯规则的单测（Go；e2e 是不开浏览器的 smoke，§2.14）：发出的口都在段内、跳过被占的口、进程内不重号、拒绝的几种文字被认出（既有表里 “a host port Docker had already given out” 一格由 false 改 true；“a port in use elsewhere” 照旧 false——实录的 Docker Desktop 文字不能只认 “address already in use”）、被拒重起时三次各收到不同的口、别的错误立即返回；e2e 另有回收器的口一格（环境里没有就给段内口，已有就不动）。
  - ② 根因的复现（本机探针，不入库）：先以 `docker ps` 核没有别的 testcontainers 在起；让 Docker 挑一次口读出 p0、删掉容器（Docker Desktop 按序发口，`HO8/M6-closeout.md:114` 的 55210、55212……），占住 p0 之后的两三百个口（只 bind，个数与时长写上限）；先让回收器起好再占口，或把回收器的失败单列、不算进 N；让 Docker 挑口连起 N 个 Postgres 容器，记失败数与签名；同样的占用下以段内的显式端口起 N 个，N/N 成功（N 不含回收器）。探针的容器用可识别的名字、跑完删掉。
  - ③ 拒绝文字：本机占住端口 p、以 `HostPort: p` 起容器，实录 Docker Desktop 的错误文字进单测。
  - 变异：选口返回 0（交还 Docker）→ 段内的断言失败；不试绑 → 被占口的那格失败；不记已发 → 不重号的那格失败；重起仍用原口 → 三次不同口的那格失败；（Go）两份之一走样 → `archtest` 的比对失败；（e2e）不设回收器的口 → 回收器那格失败。
  - T7 跑一次两路全量（`make test-shard` 第 0、1 路），T8 之后主控推一次分支 CI：显式端口头一回在 Linux 的并行包里跑，不等到 T15（re-102 I2 ⑤）。
- **剩下的**：Go 一侧的回收器绑不了——testcontainers-go v0.44.0 的 `RYUK_PORT` 是容器里的口，主机口仍由 Docker 挑（`TCG/reaper.go:42`、`:98`、`:395`）；每次 `go test` 一个会话、一个回收器（会话按父进程，`TCG/internal/core/bootstrap/bootstrap.go:50`）。残余是每次 `go test` 回收器的一个由 Docker 挑的口（原来每个起容器的包还各有一个）。这一签名出在回收器上按环境处理（只重跑一次、记下）；出在自己起的四种容器上就是修法没管住，先查（§2.14）。
- **本机说明**（README 的“开发环境”`README.md:18-21` 之后与“端到端测试”`:89-110` 之间各一条，内容同一段，e2e 一条只指回去）：测试容器的端口段与原因；回收器的残余（Go 每次 `go test` 一个由 Docker 挑的口，e2e 的回收器绑段内的口）；Docker 守护进程超时（`docker.sock` 的 “context deadline exceeded”）时记下 Docker Desktop 的后端日志（`~/Library/Containers/com.docker.docker/Data/log/host/com.docker.backend.log` 同一时刻的行），同一 HEAD 以新标签整套重跑一次，连续两次就停下查 Docker 的资源（20.12）；重跑之前等回收器收尸、本会话的 testcontainers 容器为 0、再等 20 秒（20.13）；不动别的项目的容器、不重启 Docker Desktop（`R03:39-44`）；可选的彻底做法：把 macOS 的临时端口段收到 55000 以下（交接自己列的另一条路，`HO8/M6-closeout.md:118`），不要求负责人做。M7-M8-20.7 要的 WebKit 单独 `--workers=2` 已在 `README.md:102`，不重复。

### 2.6 局域网夹具（M7-M8-20.8、-20.9；T2）

- **事实**：`collaborationLANPage`（`E/fixtures/issue-collaboration-page.ts:8-12`）取第一个非回环的 IPv4；本机开着代理的 TUN 时取到 `utun` 上的 `198.18.0.1`，C8/C12 的 24 格全败在 `/readyz` 30 秒不答（`HO8/M7-closeout.md:306`）。起草与预检时这台机器都开着它（`ifconfig` 的 `utun1024: inet 198.18.0.1`）。这 24 条（12 个控件 × 2，`E/stories/issue/collaboration-interactions.spec.ts:542-560`）在默认套件的 chromium 一路里，所以 T2 排在检查点 0 之前（re-102 I1）。页面配置里只有 m4-cleanup 两种都收（经 `previous` 收这个文件，`C[6789]:` 收 C8、`C1[012]:` 收 C12）；m4-collaboration 只收 C8。
- **做法**：纯函数 `lanAddress(interfaces, override)` 放进新 `E/fixtures/lan-address.ts`：给了 `NERVE_E2E_LAN_ADDRESS` 就用它（它须是本机某个非回环的 IPv4，否则报错并列出候选）；否则取第一个非回环的 IPv4，跳过名字以 `utun` 或 `tun` 开头的接口与 `198.18.0.0/15`（代理的假 IP 段）里的地址；一个都没有就报错并列出全部候选，不退回 TUN 的地址。`issue-collaboration-page.ts:9-12` 改调它。这是启发式：有真地址的 VPN 的 `utun` 也被跳过，要用就经覆盖变量。
- **证明**：smoke 的纯检查（§2.14）四格：① 假接口表 `utun3: 10.8.0.2`（只中名字）、`eth9: 198.19.255.254`（只中网段）在前、`en0: 192.168.1.20` 在后 → `192.168.1.20`，同一格另以一张表核段外的 `198.20.0.1` 不被跳过；② 只有 `utun1024: 198.18.0.1` 与回环 → 抛错且消息含它；③ 覆盖为 `192.168.1.20` → 它；④ 覆盖为本机没有的地址 → 抛错。变异：恢复“第一个非回环”、去掉名字规则、去掉网段规则 → 各在第一格失败。本机 RED/GREEN（T2 开始时以 `ifconfig` 核 TUN 开着；不在就停下报告主控）：原代码的 C8/C12 一支（`:582`）败在 `/readyz`；改后 C8、C12 的 24 条全过（20.8 的验收）：m4-cleanup 配置只跑这 24 条，chromium+firefox 一次、WebKit 单独 `--workers=2` 一次。

### 2.7 晚到的描述编辑器（M6-13*、M5-06i；T9）

- **机制**（`HO8/M6-closeout.md:219-239`）：详情页的描述编辑器是懒加载的块，在标题之后约 0.25–0.4 秒才挂上，把它下面的内容推下约 28–40 像素；一次点击的按下与抬起夹着挂载，click 就派给共同的祖先，处理函数不被调用。详情的次序是父项（`C/components/issues/issue-detail/main-content.tsx:71`）、标题（`:88`）、描述（`:98`）、反应（`:134`）、附件与关联等控件（`:153`）；描述之上的控件不动。`openIssueDetail` 不改（M7/P8 的裁定；`E/stories/issue/editor-loading.spec.ts:275` 开详情页看编辑器载入），守在各故事里。
- **六个故事**（`git grep -l "openIssueDetail(" -- e2e/stories` 的 18 个文件里没有任何编辑器等待的 6 个）：

| 故事 | 打开之后第一个依赖位置的点击 | 判断 |
|---|---|---|
| `E/stories/issue/i8-sub-issues.spec.ts:110-113` | “Add sub-work item”（控件，描述之下） | 加 `descriptionEditorMounted` |
| `E/stories/issue/i10-links.spec.ts:48-51` | “Add link”（控件，描述之下） | 加 |
| `E/stories/issue/i2-update-issue.spec.ts:50-55` | 标题与 “State: Backlog”（标题之上、属性栏） | T9 读完全文件再定：其后有描述之下的点击就加 |
| `E/stories/issue/i17-delete-issue.spec.ts:113-114` | “Options: …” 的按钮 | 核它在页头（描述之上）则不加，写理由 |
| `E/stories/issue/i18-search.spec.ts:227`、`:296`、`:371`、`:395` | `openCommands`（键盘 ⌘K） | 只用键盘、与位置无关，不加，写理由 |
| `E/stories/issue/review-interactions.spec.ts:263-265` | “Sibling work items”（父项一栏，标题之上；工作项已归档、描述只读） | 不加，写理由；其后若有描述之下的点击，用只读也成立的等待（下一条） |

  `descriptionEditorMounted`（`E/fixtures/issue-detail-page.ts:26-33`）只认可编辑的编辑器。只读的描述（归档、只看的访客）下面要点时，加 `descriptionMounted(page, issue)`：等 `[id="editor-container-<id>"] .ProseMirror` 可见（可编辑与只读都有它）；用不到就不加。拆 `i2-update-issue`、`i18-search` 时，新文件同一提交加进 `E/playwright.m4-detail.config.ts:8`、`E/playwright.m4-collaboration.config.ts:8`（m4-cleanup 经 `previous` 跟着收）。
- **F16 的展开**（M5-06i）：`openFiles`（`E/stories/files/f16-content-lifetime-page.spec.ts:143-146`）与 `ownerFileReadOnly`（`:695-701`）只看一次 `aria-expanded` 就点。改为：先等描述（`controls` 的 `document`，`:63`，即 `.ProseMirror`，只读也成立）可见，再点，再断言 `aria-expanded` 为 `"true"`——点丢了立即在这里失败，不再等两分钟的文件选择器；不加重点（重点会掩盖丢掉的点击）。同类辅助逐个核：`E/stories/files/f9-comment-files-page.spec.ts:154`、`:163`，`E/stories/files/f18-default-deployment.spec.ts:171`、`:236`（评论的附件在描述之下）照同样的写法；`E/fixtures/issue-filters-page.ts:15`、`E/fixtures/intake-focus.ts:71`、`E/acceptance/g15-archived-vocabulary.spec.ts:36`、`E/acceptance/g19-focus-outlines.spec.ts:102` 在列表页头或收集箱，不在描述之下，写理由不改。
- **证明**：照 M7/P8 的 `c12ff-probe-held` 的两条臂：探针以 `holdEditorImplementation`（`E/fixtures/editor-chunks.ts:30-49`）扣住编辑器的块；点击一律手动——在目标上按下，编辑器还没挂上就放开块并等它挂上，再抬起（按下与抬起夹着挂载）；块另由定时器在 1.5 秒时放开，供先等编辑器的写法用。chromium 与 firefox 各 6 次：原故事（i8、i10 与 F16 的重连一条 `:593`）6/6 在点击处失败，改后 6/6 过。变异：去掉加的等待 → 探针回到失败；`expandBelowDescription` 等的东西改成 `[contenteditable="true"]` → F16 `:672` 的访客只读一段挂到期限。改过的文件在 m4-detail、m4-cleanup、m5-content 三个配置里跑（chromium+firefox 一次，WebKit 单独 `--workers=2` 一次），f18 在 m5-demo 跑一次。`review-interactions`（只在 m4-cleanup）与 f18（只在 m5-demo）不在检查点 1 与终检的八个配置里：以 T9 的收据为终证，终检时核这两个文件自 T9 起没有再改。

### 2.8 收集箱描述的定位与 H20 的窗口（M7-M8-20.4、-20.5；T10）

- **20.4**：`intakeDescription`（`E/fixtures/intake-pages.ts:274-277`）以 `[contenteditable]` 定位，图片的节点视图带 `contenteditable="false"`，描述有图片时匹配多个。改为 `[id="editor-container-<id>"] .ProseMirror`（编辑器的根，可编辑与只读都是它）。6 处调用（`E/stories/collaboration/h11-intake-content-page.spec.ts:51`、`:104`、`:305`，`h11-intake-links-assignees-page.spec.ts:82`、`:184`，`h20-intake-keys-pages.spec.ts:179`）照过。证明：探针给收集箱条目的描述放一张图片，原定位 `click()` 报 strict mode 的多元素（RED），新定位通过（GREEN）；变异：改回原定位 → 探针失败。
- **20.5**：H20 (page) 第一个测试（`E/stories/collaboration/h20-view-pages.spec.ts:77`）有四个“一秒之内没有发生”的窗口（`:111`、`:139`、`:168`、`:206`，帮手 `E/fixtures/dialogs.ts:95-108`）。裁定以证据定：每个窗口找出它守的产品变异（M7/P6a 的 `t12-mut-late-seed-revives` 等；没有现成的就照它守的性质写一个），在 chromium 的 CDP 6 倍降速下各跑 3 次，记变异下“回答答到 → 不该有的东西出现”的毫秒数。3 次都被杀、且最大的毫秒数不过窗口的一半（500 毫秒）：窗口留下，`SR` 写数。否则那个窗口改为等页面处理完迟到的回答的正信号（回答答到、`settled` 之后再两帧）再立即断言；替代的写法要在 1 倍（三种引擎）与 6 倍（chromium）下都杀得死同一变异才算，Firefox、WebKit 在降速下的结论写明是从 chromium 推过去的（CDP 降速只有 chromium）。文件 375 行，本段加行超过 25 行先按测试另起文件（`:283` 的键盘一条移出，新文件名须合 m7-pages 的式子 `h20-…-pages.spec.ts`，`E/playwright.m7-pages.config.ts:10`）。三种引擎的时长前后各记一次。

### 2.9 I4 的表格排序（M5-06h；T11）

- **事实**：`E/stories/issue/i4-list-order-calendar.spec.ts:355-361` 选排序之后先断言表头的 `aria-sort`（`:357`，5 秒），再等查询与 `toHaveCount(100)`（`:361`）。101 条刚建成的工作项按 `isIssueNew` 整行先画（M7/P8 h13ci 查明，`HO8/M5-closeout.md:95` 一段），换排序时整表连表头换成骨架，慢 runner 上骨架停几秒。换排序之前的表正好 100 行（第一页），`toHaveCount(100)` 可以被旧表满足。
- **做法**：只改故事。先把按列的四条另起文件 `i4-table-order-page.spec.ts`（原文件 555 行），同一提交加进 `E/playwright.m4-list.config.ts:8`（m4-cleanup 经 `previous` 跟着收）。选排序之后先等查询（`:358-360` 的轮询上移），再给第一个只有新表才满足的断言 15 秒——第一行的 id 是 `wanted[0]`，或直接给 `aria-sort`——并在注释写量到的数（h13ci 的先例），之后再数行 `toHaveCount(100)`、查 `aria-sort`。产品不改（整行先画是 Plane 的规则，`isIssueNew` 的取舍与一百行的首绘进 v0 之后，M5-06j）。
- **证明**：探针以 CDP 8 倍降速（`Emulation.setCPUThrottlingRate`）跑原故事的一条，3/3 败在 `:357`（RED），并记点击之后行数有没有先落到 0；8 倍 3/3 不红就加倍数到复现为止、记倍数，GREEN 用同一倍数 3/3 过。变异：列表只取 99 行 → 在 `toHaveCount(100)` 失败；表头的 `aria-sort` 恒为 `none`（`C/components/issues/issue-layouts/spreadsheet/spreadsheet-header-column.tsx:33`）→ 在 `aria-sort` 失败。

### 2.10 G2 (page) 不依赖运行的时刻（M6-16；T12）

- **事实**：`E/stories/planning/g2-cycle-status-page.spec.ts:38-48` 按上海此刻的小时挑浏览器的时区，`:63` 与 `:121` 在跨过上海的午夜时以明确的消息失败；nerve 用真实的时钟算状态。
- **做法**：故事改为 `clockTest`（`E/fixtures/test.ts:103`）：开始即 `world.advance(offset)`（`E/fixtures/clock.ts:103-115`，`NERVE_CLOCK__OFFSET`，test 环境允许，`server/internal/platform/config/validate.go:77-78`；I16 (page)、H2–H4 (page) 的先例），把 nerve 的业务时钟拨到“此刻上海的日子之后两天的上海正午”（上海没有夏令时，正午即 `T04:00:00Z`）。项目的日子 `day` 由这个时刻定、离午夜十二小时，故事跑多久都不跨日；浏览器留在真实时钟与 Pago Pago（UTC−11），它的日子最多是上海的此刻之后一天，永远不是 `day`。`anotherDayZone` 删去；标题仍说上海。账户在拨钟之后的进程上注册（旧进程的令牌作废，H2–H4 (page) 的注释）。
- **证明**：① 复现原失败（台账的探针，不入库）：目标取那天上海的 23:59:50，建好迭代、断言过状态之后，等到 `Date.now() + offset` 过了上海的午夜再开页 → 必败在 “Active cycle” 的一段（今天的 `:102`）；不等就开页的那一次照实记（故事在十秒内做完就不跨日，不算复现）。② 目标为正午 → 过。③ 变异（都改入库的故事）：目标取 `day` 次日上海的零点（`${day}T16:00:00Z`，nerve 的日子从头就是 `day` 的次日）→ 状态的断言（今天的 `:75-86`）失败；offset 为 0（nerve 回到真实时钟）而 `day` 仍按目标算 → 状态的断言失败。chromium 连跑 3 次与 m6-pages 配置各一次。

### 2.11 F11 的中止读（M6-07；T13，限时一天）

- **事实**：F11 (page) 在两次被拒的粘贴之后撤销，编辑器把正文里已有的图片重读一遍（元数据、内容），故事的下一步替换元素，内容的读在途被中止，观察器（`E/fixtures/browser.ts:85-92`）记为失败，`finish`（`E/fixtures/content-files-page.ts:221-225`）不放过；只有记录最近访问的 POST 被豁免（`:89` 的 `VISIT`）。M6、M7 共记了十余次，延迟内容的读 150 毫秒复现不了。图片的节点视图读资源在 `web/packages/editor/src/extensions/custom-image/components/node-view.tsx:24`（`useImageRead`）。
- **做法**：先以确定性的复现回答“为什么撤销会重建已有图片的节点”：编辑器的单测（`web/packages/editor/src/editor-images.test.tsx` 一带）数撤销前后对已有图片的读——撤销之后再读即 RED；jsdom 复现不了就用浏览器探针数撤销前后的 `GET /api/v0/assets/{id}`、`…/content`。查出是哪一个事务、为什么节点视图被销毁重建（`SR` 写根因与证据）。
  - 重建不是预期（节点没变却换了视图，或读没有按资源复用）：在编辑器里修，撤销不再重读；读按资产 id 复用快照只在同一个编辑器实例与 `images.signal` 之内（角色变了要作废、换会话不留，F16 的寿命规则；F16 `:672` 一条是它的回归）。观察器不放宽，`VISIT` 的豁免照旧（它是丢开不管的写，与读不同类）。变异：撤回修复 → 单测失败。
  - 重建是预期（撤销确实换了节点）：编辑器不改；F11 在 `finish` 的 `expected` 里只放过撤销之后那一张复制品的内容读被中止，条件写全：是那张复制品的内容读、请求没有答到、次数不多于撤销的次数、其后同一资产有一次读成、故事结束时图片已解码（仓库的先例：中止的图片要有解码成功的替代才放过，`E/stories/smoke/static-resources.spec.ts:37`、`:104`）。三种引擎自然中止的文字由探针实录（交接记的 chromium “net::ERR_ABORTED”、firefox “NS_ERROR_ABORT”、webkit “Blocked by Web Inspector” 是 `route.abort` 的，`HO8/M6-closeout.md:156`）。别的中止照旧失败，不加全局的放宽。对照与变异：中止另一张资产的读 → `finish` 照旧报错；撤销之后把复制品的内容读一律中止、没有替代 → `finish` 照旧报错；放宽到任何资产、只看 id 与文字 → 各自的对照失败。
  - 一天之内定不下：一天由主控计（从派出起的墙钟），到了实现代理先提交已做的、交回主控，不自己判。F11 留在偶发清单（只重跑该文件一次、记下，`HO8/M6-closeout.md:154` 的规则）。M6-M8-07 的验收只有“查明”与“负责人决定维持现状”两条路，这时由主控报负责人；处理结果写“继续（P8）”，不关闭。
- **验收**：F11 在 m5-content 配置（chromium+firefox、WebKit 单独 `--workers=2`）与 chromium `--repeat-each=5` 都过；改了编辑器时 `make test-web` 与 F12、F16 的页面故事照过。

### 2.12 C7 与 e2e 每片的余量（M6-01；T14，C7 限时半天）

- **C7 的事实**（`HO8/M6-closeout.md:12`、`:25`、`:41`）：`E/stories/issue/collaboration-interactions.spec.ts:423` 的键盘选主题故事注入 30 秒的慢退场（`:456-458`，只对 `[data-leave]` 生效），`reopenDuringExit`（`:464-472`）期待面板停在 `data-leave`。三次 CI 失败：第一次 `Control+k` 时面板已不在；第二次 `Meta+k`（`:475`）时面板 `hidden`、`data-leave` 为空；同一处选项可见约 30 毫秒后面板整个卸下。本机与 `--repeat-each=5` 从没复现。
- **做法**：探针在页面里记面板的 `data-leave`、`data-closed`、`hidden` 与 `getAnimations()` 的数目及时刻（MutationObserver），chromium 自然时序 40 次、CDP 4 倍降速 40 次，按三种失败的形状分类。每个候选的成因以对照或变异证伪或证实，不以第一个假设为结论（例：Headless UI 在退场开始时找不到正在跑的过渡——30 秒的规则只跟着 `data-leave`，样式还没算就判过渡结束；反转之后的再次退场同理）。根因在故事的技法（注入的慢退场在反转之后挡不住）：只改故事并以复现与变异核；改故事要净增行就先拆文件，新文件同一提交加进 `E/playwright.m4-collaboration.config.ts:8`（m4-cleanup 经 `previous` 跟着收）。根因在产品且用户可感：停下报告主控。
- **限时**：半天由主控计——自然时序 40 次与 4 倍降速 40 次各一轮、候选至多三个（或从派出起的墙钟），到了实现代理先提交已做的、交回主控，不自己判。定不下：C7 进偶发清单，照 M6-M8-01 的规则（再失败只重跑一次，再不过停下报告），由 P8 照设计 §12 的 P8 一行复核——P8 的最终检查与最终分支 CI 都不复现；复现则 P8 修或报告负责人。M6-01 不由 P1a 关闭，永不挪到 v0 之后（主控，re-102 m10）。
- **余量**：`SR` §5 按 runner 映像列最近的 main CI 与本段各次分支 CI 的 e2e 两片（作业秒数与 E2E 一步），以慢映像的最坏值（或快映像 × 1.30）比 35 分钟（2100 秒）与八成（1680 秒）；main CI 46443794839 的两片 1096、1213 秒（`D:22`）。本段给默认套件加的时长照 M6、M7 的写法估（§2.14）。只记数、不改结构（P1b）。

### 2.13 `navigation.yaml` 与处理结果（M7-M8-08.5；T15，主控）

- **08.5**：`api/modules/navigation.yaml` 893 行。总体设计 §6.3 第 5 条：“接口描述按模块一个文件（3.1），不受这一条的限制（M2/P3a 评审）”（`V0:444`）；`issue.yaml` 3285 行、`planning.yaml` 1880 行同理。照此写明关闭，不拆（拆开即违背“按模块一个文件”）。
- **处理结果**：20 行在各自的交接下加“处理结果（M8/P1）”（`D:439`），写做法、证据（`SR` 的节、收据、提交）与是否关闭；`status` 不改（收尾关）。M3-03 写“已改 `M8/P1`，随各段与收尾继续”；M5-06e 的发布说明一半属 P7b（M5-06a）；进了偶发清单的行（M6-01 的 C7、07.5 的 m-2 未修时、M6-07 到期未查明时）写“继续（P8）”，不关闭。
- **阶段记录**：`SR` 的偶发清单、普查名单、各 Task 的裁定、检查点与 CI 的表（照 M7-M8-11.2：web 三步、server 两路的作业与 bootstrap、e2e 两片，各带 runner 映像）。

### 2.14 门禁、检查点、CI 与默认套件

- **默认套件**：只加两个文件的不开浏览器的纯检查：`E/stories/smoke/lan-address.spec.ts`（§2.6，四格，T2）与 `E/stories/smoke/host-port.spec.ts`（§2.5，七格，T8），标题不以故事编号开头（P6 的配对检查按编号认，`D:23`；§5 的“给 P6”）；改的故事不加例。条数：T1 时 594，T2 之后 598，T8 之后 605；T1 与 T15 以 `--list` 核。
- **增量的估计**：G2 多起两次 nerve（约 3–5 秒，落在一片）；T9 的等待每条约 0.3 秒；两个纯检查不到 1 秒；T4、T5 的等待算进 bootstrap 的第 1 路停查线（§2.2）。
- **检查点**：0（T2 之后、T3 之前，主控，`gates.sh`）；T8 之后一次分支 CI（主控，显式端口在 Linux 上的第一次全量）；1（T15，`final.sh`：七项加八个页面配置——m7-pages、m6-pages、m6-acceptance、m4-list、m4-filters、m4-detail、m4-collaboration、m5-content，每个 chromium+firefox 一次、WebKit 单独 `--workers=2` 一次，负责人 2026-11-28 的规矩）；终检同 1。检查点 1 与终检之后各一次分支 CI。
- **已知的环境间歇**：M6-M8-05（testcontainers 的端口或 “invalid port”）在 T8 之前只重跑一次、记下；T8 之后只有 Go 的回收器照残余重跑一次，四种自己起的容器上的同一签名先查（re-102 m9）。M6-M8-07（F11 的 `ERR_ABORTED`，T13 之前）只重跑一次、记下。别的红先查根因。

## 3. 局部裁定

- **R1** phase 用 `M8/P1`（§2.1）：`PHASE_RE` 不认 `M8/P1a`，`D:443` 定 P1a、P1b 共用。
- **R2** 启动任务的等待只补在足迹相交、且第一把锁或墓碑之前（§2.2）：全部都等使包的时长翻倍（`BS/issue_world_test.go:103-104`）；第 1 路 +30 秒停查。证明分两步：替身只核机制，修前修后与变异靠外来领导者（M7 的先例）。
- **R3** 四处锁检查都等分发（§2.3）；前两处有确定的复现，后两处（`EXCLUSIVE`，今天前面没有工作项的写）只加等待与注释：没有在途的分发时零成本，以后在前面加写的人不必再记 R10；交接对它们只要等待或注释，不设 RED 与变异（主控，re-102 I5）。
- **R4** 07.3 用会失败的守卫，不改为排除周期任务（§2.4）：排除要动测试应用的任务表，守卫只读配置；所需的时长下限两分钟，免得一分钟的变异存活。
- **R5** 07.4 移到 P5（主控 2026-12-03，re-102 I7）：缺口今天就看得见（§1），逐写补锁序测试属正确性，不进 v0 之后；P1a 不加 Task，留余量。
- **R6** 测试容器显式绑定 `[20000, 32767]` 里均匀随机取的端口（§2.5）：这是 M6-M8-05 的验收列出的第一种做法（“测试容器助手自己在本机选空闲端口并显式绑定、在端口转发失败时换端口重启容器”），不要负责人改本机的系统设置；跨进程靠随机加被拒换口。Go 的两份副本照旧各留一份（架构测试不许平台的包互相导入），由 `archtest` 的比对守着；e2e 的回收器一并绑，Go 的回收器绑不了、照实写残余。
- **R7** 局域网夹具没有合格的地址就报错，不退回 TUN（§2.6）。
- **R8** 详情的编辑器等待放在故事里，`openIssueDetail` 不改（§2.7，M7/P8 先例）；F16 的展开先等描述、再断言，不重点。
- **R9** H20 的窗口以降速下的变异是否被杀、被杀得多快来定留或换（§2.8）：3/3 之外还要最大的毫秒数不过窗口的一半。
- **R10** I4 只给第一个只有新表才满足的断言 15 秒，产品不改（§2.9，h13ci 先例）。
- **R11** G2 拨 nerve 的业务时钟到正午，浏览器留在真实时钟（§2.10）：两边的日子由构造保证不同，不必再按小时挑时区。
- **R12** F11 先查根因；能修就修编辑器、观察器不放宽；预期的重建只在 F11 局部放过，条件写全（§2.11）。
- **R13** C7 限时半天，结论以对照或变异为据（§2.12）；M7 的教训是头两个假设都错过。T13、T14 的时限都由主控计。
- **R14** 探针、复现与降速运行都放台账，不入库；入库的只有修法、守卫、`archtest` 的比对与两个纯检查。
- **R15** M7-M8-11.1 的回填另起一段，不改 M7 的原文（§2.1）。
- **R16** 局域网夹具（T2）排在检查点 0 之前（re-102 I1）：本机开着 TUN，否则检查点 0 的 build+e2e 有 24 条红；它不依赖别的 Task，phase 的提交仍是第一个。

## 4. 验收标准

- [x] A1 `K:2` 为 `M8/P1`，是 P1a 的第一个实现提交；`node tools/keywords.mjs` 通过。（出处：`217aac9f`，`t1-keywords`；`SR` §1 的 T1、`HO8/M3-closeout.md:18`）
- [x] A2 `HO8/M7-closeout.md:200` 之后有 M7-M8-11.1 的第三个数（787 秒、52.5%，带出处与映像）。（出处：`62a1e68c`，今在 `HO8/M7-closeout.md:208`，收据 `t1-ci-46443794839`；`SR` §2 末行）
- [x] A3 启动任务的普查名单在 `SR` §4：足迹表含每个世界构造函数等不等；每个候选有判据与处理；补的等待都在第一把锁或墓碑之前；每一类有替身核的机制与外来领导者核的修前失败、修后通过、去掉等待即失败（变异改的文件写明）；第 1 路没有越过 +30 秒（或已停下报告）。（出处：`SR` §4.1 的普查与足迹表（`t3-candidates-2`，要等的 2 个）、§4.2 的 T4 墓碑一行（替身 `t4-mech-tombstone`，外来领导者 `t4-red-tombstone` 5/5 败、`t4-green-tombstone` 5/5 过，变异 `t4-mut-tombstone` 去掉探针里补的那一行等待，§3 的 T4 写明变异改的是照抄测试的探针）；第 1 路 `t4-shard1` 636.958、`t7-shard1` 664.494 秒，都在停线 679.2 之内（§6））
- [x] A4 m-2 有确定性复现的结论：修了的有外来领导者的前后与变异；没修的写明、进偶发清单。（出处：已修，`a1f547fd`；`SR` §4.1 末、§4.2 的 m-2 一行：`t4-mech-m2`、`t4-red-m2` 5/5、`t4-green-m2` 5/5、变异 `t4-mut-m2-no-wait` 5/5；偶发清单为空，§4.3）
- [x] A5 四处锁检查先 `waitForFanouts`；前两处挡住分发的确定复现修前失败、修后通过，变异回到失败；后两处只有等待与注释。（出处：`980fa6f3`；`SR` §4.2 的 T5 一行：`t5-red-nowait`（`55P03`）、`t5-green-nowait`、变异 `t5-mut-nowait-no-wait`、`t5-four` 4 × 10/10）
- [x] A6 07.3 的守卫在间隔改为一分钟时失败（所需时长不短于两分钟）。（出处：`70f7136c`；`SR` §3 的 T6（取 2 分钟）、§4.2 的 T6 一行：变异 `t6-mut-cleanup-1m-final` 败在守卫 `:34`）
- [x] A7 Go 与 e2e 的测试容器都显式绑定段内均匀随机取的端口、被拒换新口；e2e 的回收器绑段内的口；纯检查与变异；两份 `hostport.go` 由 `archtest` 比对；根因的本机复现（占住 VM 段时让 Docker 挑口会失败、段内显式绑定 N/N，N 不含回收器）；T7 的两路全量与 T8 之后的分支 CI；README 的本机说明含回收器的残余、20.12、20.13。（出处：`55d7c671`、`d366d58a`；`SR` §4.2 的 T7、T8 两行：根因 `t7-probe-vm-range` 20/20 败、`t7-probe-band` 20/20 过，七个与六个变异各在所守的格；`t7-shard0`、`t7-shard1`；分支 CI 47140847573 全绿（§5）；README `:32-37`（§8））
- [x] A8 局域网夹具跳过 TUN（名字与网段两条规则各有变异）、可覆盖、无合格地址即报错；开着 TUN 的本机 C8/C12 的 24 条三种引擎全过。（出处：`03e48a6f`；`SR` §4.2 的 T2 一行：变异 `t2-mut-first-ipv4`、`-no-name-rule`、`-no-range-rule`；`t2-green-lan` 48/48、`-webkit` 24/24）
- [x] A9 六个详情故事各有结论（加等待或写理由），F16 的展开先等描述再断言；扣住编辑器的探针修前失败、修后通过，变异回到失败，`[contenteditable="true"]` 的变异让 F16 的访客一段失败；m4-detail、m4-cleanup、m5-content 三引擎过，f18 在 m5-demo 过。（出处：`6d4058ae`；`SR` §3 的 T9（i8 不加的理由，主控照收）、§4.2 的 T9 一行：`t9-red-held-3`、`t9-green-held-3`、各故事的变异与 `t9-mut-expand-editable` → F16 `:742`；`t9-m4-detail`、`t9-m4-cleanup`、`t9-m5-content` 与各自的 `-webkit`，`t9-m5-demo`）
- [x] A10 `intakeDescription` 为 `.ProseMirror`，带图片的探针修前失败、修后通过；H20 四个窗口各有降速下的结论与毫秒数。（出处：`ac188661`；`SR` §3 的 T10、§4.2 的 T10 两行：`t10-red-locator`、`t10-green-locator`；`t10-mut-h20-111` 94、`-168` 52、`-206` 33 毫秒，`:139` 照原样留的理由）
- [x] A11 I4 先等新表再查表头；降速（8 倍或记下的倍数）修前失败、修后通过；两个变异各在所守处失败；拆出的文件在 m4-list 与 m4-cleanup 的 `--list` 里。（出处：`15927d97`、`80626053`；`SR` §3 的 T11、§4.2 的 T11 一行：`t11-red-8x-v2` 3/3、`t11-green`、变异 `t11-mut-99-rows` → `:116`、`t11-mut-aria-sort` → `:117`，拆分 `t11-pure-move`、`t11-list-compare`）
- [x] A12 G2 (page) 在拨钟的世界里跑；台账的探针过了午夜再开页复现原失败，正午过；次日零点与 offset 为 0 两个变异失败。（出处：`977e1862`；`SR` §4.2 的 T12 一行：`t12-red-midnight`、`t12-green`，变异 `t12-mut-next-midnight` 与 `t12-mut-real-clock`（offset 为 0）败在 `:85`）
- [x] A13 F11 有根因（或已到期交回、主控已报负责人）；修了编辑器的有单测与变异；局部放过的条件写全并有两个对照与两个变异；观察器没有全局放宽。（出处：根因在故事的光标、编辑器不改，3a、3b 都不适用，观察器一行不改（`t13-observer-unchanged`）：`SR` §3 的 T13、T17，`294fc307`、`97c96e95`，`HO8/M6-closeout.md:184-195`；最终分支 CI 47307054481 上 F11 (page) 的两支都过（§9））
- [x] A14 C7 有根因与修法（或进偶发清单、P8 复核，M6-01 未关闭）；e2e 每片的余量按映像列出。（出处：`18b6c8b3`、`b6516115`；`SR` §3 的 T14、§4.2 的 T14 一行；e2e 每片按映像的余量见 §5（`t14-margin-ci`，P1b 的 T1 补到七次）；M6-01 照设计留给 P8，§7）
- [x] A15 M7-M8-08.5 以 `V0:444` 写明关闭；20 行都有“处理结果（M8/P1）”；默认套件 605 条；检查点 1、终检与分支 CI 照 §2.14；`.github/` 没有改动。（出处：`HO8/M7-closeout.md:171`；20 行的处理结果见 `SR` §2；605 条：`t14-default-list`、`t15-default-list`、`fin-build-e2e` 605 passed；检查点 1、终检与分支 CI：`SR` §5、§9；`.github/` 不动：`t15-no-ci-change`，P1b 的 `t1-p1a-no-ci-change`（`21d0617a..8b82bb37`））

## 5. 交接与后续责任

- **给 P1b**：检查点与 CI 的秒数（按映像）、本段对第 1 路的增量；P1b 照 `D:448` 加第三路与拆 web 作业。
- **给 P5**：M7-M8-07.4（§1）：`writesOnAProject` 排除的 `planning`、`asset` 两个标签的每个写对到锁序测试——读测试来对（路径或帮手 → 测试），不以 operationId 的 `git grep` 为据（锁序测试里一般不出现 operationId）；没有的照 `TestEachIssueWriteLocksItsProjectFirst`（`BS/issue_write_locks_test.go:239`）补目录驱动的锁序测试。按标签的登记守不住“每个写”，目录驱动的测试就是 `planning` 与 `asset` 的守卫。
- **给 P6**：`stories/smoke/` 下标题不带故事编号的文件——本段的 `host-port`、`lan-address` 与已有的 `clock-lifecycle`、`image-reference-catalog`、`static-resources`——是配对核对里允许的类别，不进分母（主控）；`s3-lifecycle.spec.ts` 的标题以 `S3 fixture:` 开头（`E/stories/smoke/s3-lifecycle.spec.ts:13` 等五条），按“编号开头”认的检查会把它当成故事 S3，P6 的机械检查要分开（re-102 o7）。
- **给 P8**：偶发清单带着重跑规则进发布前清单。C7（M6-01）照设计 §12 的 P8 一行复核：P8 的最终检查与最终分支 CI 都不复现；复现则 P8 修或报告负责人；M6-01 不由 P1a 关闭、永不挪到 v0 之后，收尾时仍未查明就写进最终报告请负责人知悉。m-2、F11 若在清单里：P8 数 P1a 起各次 main 与分支 CI 的再现，零再现写“自某日起未再现”，有再现即重开一次限时查因。Go 回收器的端口与守护进程超时照 README 的本机说明记。
- **v0 之后**（已在 `D:436`）：M6-13 的产品修复（预留编辑器的高度或下拉跟随）；`isIssueNew` 与一百行的首绘（M5-06j）。

## 6. 与 Plane 的差异

没有产品行为的变化。T13 若修了编辑器的图片读取（撤销不再重读已有图片），登记进 `docs/v0/frontend-changes.md` 的 M8 一节（Plane 的编辑器在撤销时重建并重读）。

## 7. 给负责人

P1a 不等负责人（`D:474`）。有条件才要负责人的，都由主控届时报告：

- **F11**：T13 一天到期仍未查明，M6-M8-07 的验收只剩负责人决定是否维持现状（§2.11）。
- **C7**：P8 复现且 P8 修不了，或收尾时仍未查明，写进最终报告请负责人知悉（§2.12、§5）。
