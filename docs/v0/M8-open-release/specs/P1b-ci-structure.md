# M8 / P1b：CI 结构

> 状态：起草（2026-12-04），待预检 re-103。基线 main `8b82bb37`（P1a 的合并，T1 以 `git rev-parse` 取全 SHA 记台账；父 `21d0617a`、`86a4ded4`），main CI 47315205446 attempt 1 全绿。设计见 [M8 设计](../M8-design.md) §9（`:365-377` 的 CI 预估与余量的验收）、§12（`:443` 的段规、`:448` 的 P1b 一行、`:463-466` 的“P1b 的做法”、`:475` 依的决定）、§14（`:513-514`）、§15 C（`:581-595`）与附录 A 去处为 P1b 的 16 行。P1a 交来的数据在它的阶段记录 [SRa](../reviews/P1a-flaky-tests-guards-review.md) §5–§7 与归档台账 `PA`；本段的调研、探针与收据在 `L`（起草的收据以 `draft-` 开头）。

缩写：`D` = M8 设计；`HO8` = `docs/v0/M8-open-release/handoffs`；`BS` = `server/internal/bootstrap`；`W` = `web/apps/web`；`CI` = `.github/workflows/ci.yml`；`GS` = `tools/go-test-shard.sh`；`MK` = `Makefile`；`TJ` = `turbo.json`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P1b-ci-structure/`（不入库）；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md`（T1 建）；`SRa` = P1a 阶段记录；`PA` = P1a 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P1a-integration-20261204/payload/worktree/.superpowers/sdd/M8-P1a-flaky-tests-guards/`；“慢映像”“慢 runner”照 M7-M8-11、-25 的用法（同一映像上 runner 的快慢另记）。

## 1. 目标与边界

P1b 是 M8 的第二个实现段（`D:448`）：照负责人 2026-12-03 的 §15 C1–C5 改 CI 的结构，让第 0、1 路与 web 作业在 P2–P6 加测试之前有余量（`D:377`、`:486` 的依赖）。改动后一次分支 CI 全绿，三路 server 与两个 web 作业按映像记数；余量的验收在 P8 与收尾（`D:377`）。16 行交接（`D:448`）与它们的去处：

| 行 | 交接（`HO8/`） | 本段的做法 | 节 / Task | 预期的结论 |
|---|---|---|---|---|
| P6-3 | `M0-P6-release-notes.md:20-23` | C2：负责人在仓库设置里只禁止对 `main` 强推与删除、不设必须检查；本段以只读的 `gh api` 核对，写明理由关闭（汇总任务与跳过条件不必处理） | §2.10 / T10 | 核对之后关闭；负责人未改则不关 |
| M6-04 | `M6-closeout.md:100-111` | C1 第三路；C4 lint 的档案按锁定版本与校验和缓存，不再每次在线执行 `install.sh` | §2.3、§2.6 / T3、T6 | lint 一半关闭；余量一半继续（P8、收尾，同 25.1） |
| M6-06 | `M6-closeout.md:148-161` | C4：维持在线安装，理由写进 `CI` 的注释与本条 | §2.6 / T6 | 关闭（负责人的决定与理由） |
| M7-M8-07.7 | `M7-closeout.md:157`、`:159` | C3：test 任务不缓存；`web/packages/*` 与 `W` 的 vitest 移日期各跑；假时钟写明 `now`；`editor-block-menu.test.tsx:145` 记一句或改；SRa §7 第 1 条的 bootstrap 日期普查 | §2.5、§2.7、§2.8 / T5、T7、T8 | 关闭 |
| M7-M8-11.2 | `M7-closeout.md:199` | 每段记 web 各作业的各步与映像：本段起按两个 web 作业立表（`SR` §5） | §2.9 / T9 | 继续（各段；收尾以指针关闭） |
| M7-M8-11.3 | `:200` | “各步同比例是 runner”的判别法写进 `SR`，用于 P1a 的 1256 秒与本段各次 | §2.9 / T9 | 关闭 |
| M7-M8-11.4 | `:201` | 按映像分开记，以慢映像的最坏值比期限 | §2.9 / T9 | 继续（P8、收尾的余量验收） |
| M7-M8-11.5 | `:202` | e2e 每片的余量与增量估计；本段不加故事 | §2.9 / T9 | 继续（各段估，P8 验收）；Q1 |
| M7-M8-25.1 | `:362` | C1 (a)：第三路 | §2.3 / T3 | 继续（P8、收尾的三次） |
| M7-M8-25.2 | `:363` | `TestPermissionMatrix` 的墙钟：本机（T2）与 CI（T9）各量一次；C1 (c) 未选，并行格不缩 | §2.2、§2.9 / T2、T9 | 关闭 |
| M7-M8-25.3 | `:364` | 负责人的决定（§15 C1 (a)）写在本条下，照第一行核 | §2.10 / T10 | 继续（同 25.1） |
| M7-M8-25.4 | `:365` | 按映像分开统计，不以快映像的数下结论 | §2.9 / T9 | 继续（P8、收尾） |
| M7-M8-25.5 | `:366` | 只调分界的一支未选；三路的切点由量得的桶重定，本段两次分支 CI 照这一行的核法与 P1a 的比 | §2.3、§2.9 / T3、T9 | 关闭（被 C1 (a) 取代） |
| M7-M8-25.6 | `:367` | 分界一半照上一行，web 一半照 M7-M8-11 | §2.10 / T10 | 关闭（指针） |
| M7-M8-25.7 | `:368` | 同 25.5 | §2.10 / T10 | 关闭（指针） |
| M7-M8-25.8 | `:369` | P8 检查点 1 的 968.5 秒与 P8 最终分支、P8 合入后的 main、修复分支、P1a 各次、本段各次并列，按映像分 | §2.9 / T9 | 关闭 |

另：P1a 留下的文档由 T1 回填（§2.1）。

**P1b 不做**：
- C1–C5 之外的 CI 预算、期限与作业结构：e2e 的片数、期限、`GO_TEST_TIMEOUT`、并发组都不动；要动的写成 §7 的问题。
- Actions 按 SHA 固定、发布工作流、别的工具的校验（P7a，`D:457`）；本段的 golangci-lint 校验和是它的样子。
- Playwright 依赖的缓存（C4 选维持在线安装）；`TestPermissionMatrix` 的并行格（C1 (c) 未选）。
- e2e 的日期扫查：交接（07.7）只点名 vitest，SRa §7 第 1 条只点名 bootstrap；e2e 里 2026 年 6 月以后的绝对日期 151 行、20 个文件（`draft-e2e-dates`），要不要一并普查由主控定（§7 的 Q-M1，R10）。
- 产品代码、接口、表、迁移、依赖；分支保护的设置本身（负责人做）。

**P1b 之前 main 的样子**：
- server 两路（`CI:29-30`），桶按名字 cksum 对 100 取余，第 0 路 `[0, 46)` 364 个、第 1 路 `[46, 100)` 423 个，共 787 个顶层测试（`GS:18`；PA 的 ci-main 日志）。P1a 各次 CI：第 1 路 bootstrap 746.2–927.9 秒（62.2–77.3%），第 0 路作业 818–1073 秒（54.5–71.5%）；M7 期间第 1 路最慢 990.9 秒（82.6%）。
- web 一个作业，25 分钟（`CI:50-88`）。P1a 各次：790–1256 秒，Unit tests 一步占 85.6–87.5%（`draft-ci-steps`）；main CI 47315205446 在 20261129.29.1 上 1256 秒（83.7%，越过八成，主控已报负责人），同树同映像的分支 CI 47307054481 是 790 秒。
- turbo 缓存 `test`（`TJ:45-63`）：P1a 的 `cp0`、`cp1`、`fin` 的 test-web 都是 0.5 秒，是缓存的重放（PA 的 `fin-test-web-receipt.json`）。
- `make tools` 每次在 runner 上经 `raw.githubusercontent.com` 管道执行 `install.sh`（`MK:66-73`），没有仓库里钉住的校验和；Playwright 依赖 `--with-deps` 在线装（`CI:130-134`，P1a 各次 25–43 秒；M7 慢的几次 738–762 秒，最慢一次约 19 分钟，都没有越过期限，`HO8/M6-closeout.md:161`）。
- 分支保护：起草时 `main` 没有保护、没有规则集（`draft-branch-protection`）。
- vitest 的假时钟不带 `now` 时从机器日期起（vitest 4.1.11，M7 triageflake 查明）；`W` 里不带参数调 `useFakeTimers()` 且含绝对日期的文件 121 个（`draft-faketimers`）。bootstrap 的 `time.Date(2026` 17 处、13 个文件，日期字符串 78 行、29 个文件（`draft-date-literals`）。

**P1b 之后 main 的样子**：server 三路（`[0, 1, 2]`，切点由量得的桶重定，第 0 路仍少分），bootstrap 带 `-v`；web 两路（`[1, 2]`，web 应用的 vitest 按文件平分，第 1 路另跑生成物、lint、knip、构建，第 2 路另跑各包的单测）；期限一个不改；e2e 的 `needs: [server, web]` 不改、等两个 web 作业；本机 `make test-web` 每次真跑；golangci-lint 的档案按版本与校验和缓存、每次用前核；`W` 的假时钟从配置的固定时刻起，有一个守卫测试；vitest 与 bootstrap 各有一次移日期的扫查，找到的炸弹都修了；16 行各有“处理结果（M8/P1b）”；P1a 的文档回填完。

## 2. 交付合同

### 2.1 P1a 的回填、阶段记录的骨架与台账（T1，主控）

- **回填**（SRa §8 写明由 P1b 的 T1 做；原件在 PA 的 `review-whole-branch.md`、`review-limited.md`、`progress.md:420-480`）：
  1. `D:513` 的 P1a 一行改“已完成（2026-12-04）”：合并 `8b82bb37`（`--no-ff`）、main CI 47315205446 attempt 1 全绿、17 个 Task（T1–T15 与检查点 1 之后的 T16、T17），链 SRa。
  2. SRa §9（`:416-418`）与状态行（`:3`）：整分支审查“可合并”（严重 0、重要 0、次要 4、观察 7）与修复轮（`ac79a28a`、`b224acfa`）；T17（`97c96e95`）与文档 `86a4ded4`；限定复审“可合并”（次要 2、观察 4）；终检 `final.sh fin` @ `86a4ded4` 全过（bootstrap 第 1 路 653.148 秒）；最终分支 CI 47307054481 全绿，F11 (page) 的 [local]、[s3] 在 Linux 的 chromium 上过；合并 `8b82bb37`、main CI 47315205446 全绿（web 1256 秒 = 83.7%，慢 runner，已报告负责人）；归档 `.superpowers/sdd/M8-P1a-integration-20261204`。限定复审的次要 1、2 与观察 4 由本次回填（下面 3–5）。
  3. `HO8/M6-closeout.md:184-194`（M6-M8-07 的处理结果）：仍写 T13 的 `caretAtEnd`、`:161`、“Ctrl+End 不动它；三种引擎都一样”。改为：T13 的光标在 Linux 的分支 CI 47297253578 上败过一次（`Control+End` 是原生的移动，与 `ArrowRight` 成竞态，SRa §3 的 T17）；T17（`97c96e95`）改为 `caretAfterImage`（`e2e/stories/files/f11-editor-images-page.spec.ts:25-29`）：点击图片、`ArrowRight`、当场断言间隙光标（`:28`）；“复制品仍在”今在 `:164`；“Ctrl+End 不动它”只在 macOS 成立；结尾“见 §3 的 T13、T17”。SRa `:81`（§2 的 M6-07 一行）加 T17 与 `97c96e95`，`:259`（§4.3）改“T13、T17”。
  4. SRa §5、§7 吸收 47297253578：出处补收据 `cp1-ci-47297253578`（原件 PA 的 `ci-cp1/`）；`:307` 的“从这四次”改为表里的实数（加上第 6 项的两次之后是七次）；web 1172 与 804 秒同在 20261129.29.1，P1a 的 fin 790 与 main 1256 秒同树同映像，是 runner：`:290` 的“分不出来”与 `:358` 的“（或新映像 20261129.29.1）”改写；`:359` 一并带上 751.9（62.7%）、774.5（64.5%）、746.2（62.2%）。
  5. SRa §4.2 加修复轮新钉的性质（重起的打印，`fx-mut-no-warn`）；§8 记修复轮与 T17 的文档改动（`b224acfa`：SRa、`HO8/M7-closeout.md` 的 07.2、`D:436`、`:503`；`86a4ded4`：SRa、`D` §11.3 的 128 行）；§1 `:33` 的规模补整分支的数（24 个提交、51 个文件 +2025 −390，`git diff --shortstat 21d0617a..86a4ded4`）。
  6. SRa §5 的两张表补 47307054481（收据 `fin-ci-47307054481`，原件 `ci-fin/`）与 47315205446（`main-ci-47315205446`，`ci-main/`）的作业数（`draft-ci-steps` 已列）；第一张表头的“各次分支 CI”改“各次 CI”；“比期限”一表 20261129.29.1 一行的最坏值改为 1154（47307054481 的 e2e (1)）并重算。
  7. P1a spec 的状态行改“已完成”、§4 的 A1–A15 勾上并各带出处；P1a plan 抬头写已完成（步骤不勾，M7/P8 的先例）。
- **设计**：`D:448`（§12 的 P1b 一行）行末链本 spec、plan 与预检 re-103；`D:465` 行内加一句“组成按数据取 Unit 一分为二，见 P1b spec R3”（行号不动）；`D:514` 照预检的结论改状态。
- **`SR` 骨架**：§1 方法与范围、§2 行 → Task、§3 实施中的裁定、§4 证据（含两份日期普查）、§5 门禁、检查点与 CI（按作业与映像的表）、§6 余量与估算（§9 照三路重算）、§7 交给 P2–P8 与收尾、§8 文档、§9 审查与集成。
- **台账**：`L/implementer-brief.md` 改写为 P1b 的（worktree、台账、可动的范围、回归的边界、已知的环境间歇、证据的写法）；`pnpm install --frozen-lockfile`（`t1-install`）；默认套件 `--list` 为 605（`t1-default-list`；P1b 不改 e2e，T10 再核）。

### 2.2 基线、桶重与检查点 0（M7-M8-25.2 的本机一半；T2）

- **CI 的基线**：`L/t2-ci-baseline.md` 以作业为行、按映像列 P1a 的五次 CI（47140847573、47297253578、47307054481、47315205446 与 M7 的 46443794839）各作业的各步秒数、bootstrap 秒数（读 PA 的 `ci-*`，`draft-ci-steps.py` 的读法），算出：第 0 路作业里非 bootstrap 的部分（setup、Generated code、Lint、别的包与编译）；同树同映像的两次（47307054481 与 47315205446）各步的比。
- **桶重**：本机整包跑一次 bootstrap，`go test -p=1 -count=1 -json -timeout=30m ./internal/bootstrap`（`t2-boot-json`，一套容器）。`L/t2-weights.py` 取每个顶层测试 run 到 pass/fail/skip 事件的墙钟（P8 `t6-matrix-before-json` 的量法，父测试的报告时长不含并行子测试），按 `printf %s 名字 | cksum` 对 100 取余归桶，出每桶的秒数与测试数，以及 `TestPermissionMatrix` 的墙钟与格数（25.2 的本机一半；P8 本机 36.56 秒、3703 格）。合计与 `ok` 行的包时长相差超过 5% 先查（顶层有没有并行）。
- **测试集合的基线**：`t2-go-list`（`go test -list . ./internal/bootstrap` 的顶层名，应为 787）；`t2-vitest-files`（`W` 的 `vitest list --filesOnly`，约 662 个文件）；`t2-turbo-test-tasks`（`turbo run test --dry=json` 的任务，七个 test 任务加它们 `^build` 的构建）；`t2-unit-full`（`make test-web TURBO_QUIET=--output-logs=full`，各包与 `W` 的 Test Files、Tests 两个数）。
- **检查点 0**（主控，T2 之后、T3 之前）：`sh L/gates.sh cp0`（今天的两路），记 bootstrap 两路秒数与 test-web 的秒数（T2 之后 turbo 有缓存，应是重放，作 C3 的 RED 旁证）。

### 2.3 第三路 server 作业（C1 (a)，M6-04、M7-M8-25.1、-25.5；T3）

- **事实**：`GS:15-23` 以单个 `p0` 分路（第 0 路 `[0, p0)`，其余平分给第 1..n−1 路）；p0=46 时三路是 `[0,46)`、`[46,73)`、`[73,100)`，第 0 路一点没减——`D:464` 要“第 0、1 路都分出 bootstrap”“第 0 路仍少分”，所以切点要重定。`TestPermissionMatrix` 在桶 46，CI 上约 85 秒、报告只有 2 秒（`R03:138`）。
- **做法**：
  - `GS` 的分法改为一张切点表 `cuts=(0 P0 P1 100)`：第 k 路是 `[cuts[k], cuts[k+1])`；脚本先核 `shards` 等于表的段数、表从 0 严格递增到 100，不符即以用法错误退出（矩阵与表走散时 CI 上立即红，不会悄悄漏桶）。只有这一张表，不再留两路的式子与 `SHARDS=1` 的分支（没有使用者）。
  - bootstrap 那次 `go test` 带 `-v`（R2）：CI 的日志每行有时间戳，`=== RUN   TestPermissionMatrix` 到 `--- PASS: TestPermissionMatrix` 即它在 CI 上的墙钟（25.2）；各段也看得到慢测试。分路的那一行加上 CPU 数（`getconf _NPROCESSORS_ONLN`），25.2 要的“几核”照实记。
  - 脚本开头的注释改写：历史（2026-11-08 两路、11-20 按哈希、12-03 三路）、切点的来历指向 `SR` §3。
  - `CI:29-30` 的矩阵 `[0, 1, 2]`，`:24-25` 的注释写负责人 2026-12-03 批准 C1 (a)、再改路数须负责人同意；期限、`fail-fast` 与步骤不变。`README.md:31` 改三路。台账的 `gates.sh` 改跑三路（`test-shard0/1/2`）。
- **切点的定法**：目标是在 P1a 的数上，三路里最大的那个比值——第 0 路作业 / 1500、第 1、2 路的 bootstrap / 1200 与作业 / 1500——尽量小。第 k 路的 bootstrap = 它的桶重之和 × CI 对本机的比（以 `t2-boot-json` 与 P1a 的 CI 两路合计算）；第 0 路的作业另加 T2 量出的非 bootstrap 部分；第 1、2 路另加 setup 与编译（约 50 秒）。`L/t3-cuts.py` 列出候选的 (P0, P1) 与各路的估计，取最大比值最小的一个，写进 `SR` §3 的 Ruling；再按 §9 的 M8 增量（P2 约 60 个、其中投递全链约 15 格各 3–6 秒，P3 约 18 个，P4–P6 约 8 个；新测试落哪一路按桶数的比例）与 1.30 的慢倍数估到 P8，写进 `SR` §6。起草时以 P1a 的 CI 合计粗估（`L/progress.md` 的起草一节）：切点约 (0, 23–27, 62–64, 100)，三路的快映像比值各约四成，加 M8 的增量再 × 1.30 约 52–64%。估到 P8 任一路过七成五，停下报告主控（第三路可能不够，要负责人）。
- **证明**：
  - **测试集合不变**：`L/t3-partition.sh` 截取入库的 `GS` 里算名单的一段运行（不改入库的脚本），打印每一路的顶层名；三路的并集等于 `t2-go-list` 的全集、两两不交（`t3-partition-after`）；同一检查对改动前的两路也跑一次（`t3-partition-before`）。
  - **变异**（都改 `GS`）：`t3-mut-gap`（某一路的上界少一个桶）→ 并集缺测试；`t3-mut-overlap`（某一路的下界多拿一个桶）→ 两路相交；`t3-mut-cuts-order`（表里 P0、P1 对调）→ 脚本的自检拒绝。
  - **期限与结构只改批准的**：`L/ci-shape.py`（PyYAML 读 `CI`）核：并发组与权限不变；server 25 分钟、矩阵 `[0, 1, 2]`；web 25 分钟、矩阵 `[1, 2]`；e2e 35 分钟、矩阵 `[1, 2]`、`needs: [server, web]`；没有别的 `timeout-minutes`；`MK` 的 `GO_TEST_TIMEOUT ?= 20m`。T3 时 web 一项还是旧的，由 T4 补齐；基线上跑一次留作 RED（`t3-ci-shape-base`）。变异 `t3-mut-ci-timeout`（server 25 → 30）→ 失败。
  - **本机**：`make test-shard SHARD=k SHARDS=3`（`t3-shard0/1/2`）全过；三行“第 k 路……中的 n 个”加起来等于 787；三路的 bootstrap 各自不超过 `cp0` 的第 1 路，超过即停下查。

### 2.4 web 作业拆成两个（C5 (a)，M7-M8-11；T4）

- **数据与拆法**（R3）：`D:593` 的字面是“一个跑生成物检查、lint、类型、knip 与构建，一个跑单测”。可 Unit tests 一步占 web 作业的 85.6–87.5%（`draft-ci-steps`）：照字面拆，单测作业在慢 runner 上是 1099 秒的单测加装依赖与各包的构建，约 1150–1170 秒（77–78%），P4 的单测（`D:375`）之前就贴着八成，拆了也给不出余量。所以照主控的简报（“或 Unit 一分为二，由你按数据定”）取：web 矩阵 `[1, 2]`，`W` 的 vitest 按文件平分（`--shard=k/2`）；第 1 路另跑 Generated code、Lint（含类型）、Unused code 与 Build；第 2 路另跑各包的单测（第 1 路已多了 lint 等约 85–150 秒）。两路都 25 分钟，不改期限；`needs: [server, web]` 对矩阵作业就是等两路，e2e 一行不改。估计每路在慢 runner 上各约 600–700 秒（40–47%）。这与 `D:593` 的组成不同，§7 告知负责人；负责人要照字面拆，改 T4 的一步即可（两个具名作业）。
- **做法**：`MK` 加 `test-web-shard`（`WEB_SHARD=<第几路>/<路数>`，同 `E2E_SHARD` 的写法）：第 2 路先 `$(TURBO) run test --filter='!web'`，各路都 `$(TURBO) run test --filter=web -- --shard=$(WEB_SHARD)`；`make test-web` 不改（本机照旧全跑）。`CI` 的 web 改矩阵：名字 `web (${{ matrix.shard }})`、`fail-fast: false`，四个步骤 `if: matrix.shard == 1`，单测一步 `make test-web-shard WEB_SHARD=${{ matrix.shard }}/${{ strategy.job-total }}`；`:54-58` 的注释续写 C5 的来历与拆法。`README.md:70` 写持续集成分两路、本机 `make test-web` 照旧全跑。
- **证明**：
  - **测试集合不变**：`t4-web-partition`：`W` 的 `vitest list --filesOnly --shard=1/2` 与 `--shard=2/2` 的并集等于 `t2-vitest-files`、两两不交（`list` 不认 `--shard` 就以两路运行的 JSON 报告核文件，台账写明）；`turbo run test --filter='!web' --dry=json` 的 test 任务加 `web#test` 等于 `t2-turbo-test-tasks` 的 test 任务。`L/t4-make-n.sh` 读 `make -n test-web-shard WEB_SHARD=k/2` 的命令：第 k 路带 `--shard=k/2`，各包那一行只在第 2 路。
  - **本机**：`make test-web-shard WEB_SHARD=1/2`、`2/2`（`TURBO_QUIET=--output-logs=full`，`t4-shard1`、`t4-shard2`）都过；`W` 两路的 Test Files、Tests 之和等于 `t2-unit-full`，各包的数只在第 2 路出现且相等；两路的秒数记下。
  - **变异**（改 `MK`）：`t4-mut-no-packages`（去掉各包那一行）→ `t4-make-n` 失败；`t4-mut-fixed-shard`（`--shard=$(WEB_SHARD)` 写死为 `1/2`）→ `t4-make-n` 失败。（改 `CI`）`t4-mut-web-timeout`（25 → 30）→ `ci-shape` 失败。
  - `ci-shape` 此时全过（`t4-ci-shape`）。

### 2.5 本机单测不走 turbo 的缓存（C3 的一半，M7-M8-07.7；T5）

- **做法**（R5）：`TJ` 的 `test`、`@nerve/api-client#test`、`web#test` 三个任务都加 `"cache": false`，构建照旧缓存。设计写的是 `web#test`（`D:466`），选定的原文是“本机跑单测不走 turbo 的缓存”，理由（缓存按输入文件重放，日期到期的测试在本机看不出，`D:590`）对每个包的单测都成立，所以三个一起改。`README.md:70` 写“每次真跑”。
- **证明**：RED：基线上 `make test-web` 连跑两次，第二次是重放（`t5-red-replay`：秒数不到一秒，turbo 的汇总里 test 任务都是缓存；`cp0-test-web` 同样）。GREEN：`turbo run test --dry=json` 里每个 test 任务的定义 `cache` 为 `false`（`t5-dry`，`L/t5-dry.py` 判）；第二次 `make test-web` 真跑（`t5-green-second`）。变异 `t5-mut-web-cached`（去掉 `web#test` 的 `cache: false`）→ `t5-dry` 失败。本机门禁的 test-web 由此多约两分钟（M7 triageflake 的真跑 116.9 秒），记进 `SR` §6。

### 2.6 golangci-lint 的档案与 Playwright 的依赖（C4，M6-04 的一半、M6-06；T6）

- **做法**（R6）：
  - 新 `tools/golangci-lint.sha256`：四行 `<sha256>  golangci-lint-2.13.2-<os>-<arch>.tar.gz`（linux-amd64、linux-arm64、darwin-amd64、darwin-arm64），取自发布的 `golangci-lint-2.13.2-checksums.txt`（`gh release download`，只读），其中 linux-amd64 与 darwin-arm64 另下载算一遍核对（`t6-sums`）。
  - `MK` 的 `tools`：已装的版本对就不动（本机快）；否则档案 `$(BIN_DIR)/golangci-lint-$(V)-$(GOOS)-$(GOARCH).tar.gz` 不在就从 GitHub 的发布地址下载，**每次用之前**以上面那一行核 sha256，不符就删档案、报错退出；核过才解出程序。不再管道执行 `install.sh`。版本仍只在 `GOLANGCI_LINT_VERSION` 一处；表里没有这个版本与平台的一行即报错（版本与校验和不会走散）。
  - `CI` 第 0 路在 Lint 之前加 `actions/cache@v6`：路径是档案，键 `golangci-lint-${{ runner.os }}-${{ runner.arch }}-${{ hashFiles('tools/golangci-lint.sha256') }}`，`if: matrix.shard == 0`。缓存的是档案而不是程序：命中之后照样核校验和。
  - Playwright：`CI:130-134` 的注释加 C4 的决定与理由：35 分钟的期限吸收得了（P1a 各次这一步 25–43 秒；M7 慢的几次 738–762 秒、最慢一次约 19 分钟，作业都没有越过期限，`HO8/M6-closeout.md:161`）；再因镜像故障超时，照“环境原因、只重跑一次、记下”，重跑仍不过就停下报告（`HO8/M6-closeout.md:159` 的规则）。
- **证明**（在台账的临时 `BIN_DIR` 里做，不碰 `bin/`）：`t6-tamper`：档案换成别的文件 → `make tools` 失败、档案被删、没有程序（基线上同一检查照样装上——基线不看档案、经 `install.sh` 另取，`t6-tamper-base` 即 RED）；`t6-fresh`：空目录 → 下载、核、装上、`--version` 为 2.13.2；`t6-offline`：档案在、`PATH` 前放一个必败的 `curl` → 照样装上。变异 `t6-mut-no-verify`（去掉比较）→ `t6-tamper` 不再失败。CI 上第一次分支 CI 未命中并存下、第二次命中且没有下载（T9、T10 记）。`make lint-go`（`t6-lint-go`）；`ci-shape` 照过。

### 2.7 vitest 的日期炸弹与显式的 `now`（M7-M8-07.7；T7）

- **假时钟的时刻**（R8）：`W/vitest.config.ts` 的 `test.fakeTimers` 设 `now` 为固定的 2026-12-01T04:00:00Z（`Date.UTC(2026, 11, 1, 4)`；本机东八区与 CI 的 UTC 是同一天）。vitest 4.1.11 不带参数的 `useFakeTimers()` 以配置装，配置的 `now` 盖过机器日期，测试自己给的 `{ now }` 再盖过它（`L/progress.md` 的起草一节）。这一处写明了 121 个文件（`draft-faketimers`）的 `now`，以后新加的也一样；新守卫 `W/fake-timers.test.ts` 两格：不带参数从这一刻起；带 `{ now }` 用自己的。
  - 全量跑一次（`t7-pin-full`）：红的文件就是原来读了机器日期，照它的意图在测试里写自己的 `now`（或把 `setSystemTime` 挪到 `useFakeTimers` 之后——先 `setSystemTime` 再 `useFakeTimers()` 的会被配置的 `now` 盖掉）；不改断言，逐个记台账。
  - 变异 `t7-mut-no-pin`（去掉配置的 `now`）→ 守卫第一格失败。
- **移日期的扫查**（交接要的 `web/packages/*`，加上 `W` 重扫一次）：照 `tf-sweep` 的做法，台账的位移模块把全局 `Date` 换成从 `TF_SHIFT_TO` 起走的子类；`--setupFiles` 不在 vitest 的 CLI 上，注入的办法实施时定（`NODE_OPTIONS=--import` 加台账的模块，或台账的临时配置拷入、跑完删），先以一个探针核位移确实到达测试（`t7-shift-self`，同 `tf-shift-old` 的自检）。`W` 与 editor、ui、utils、constants、i18n 六个包各在 2026-12-31T12:00Z、2028-06-01T12:00Z、2031-06-01T12:00Z 跑一次（`t7-sweep-<包>-<日期>`）。红的逐个判：日期炸弹即修（写明 `now` 或改相对日期）并以同一位移 RED、修后 GREEN；不是炸弹的写理由。`api-client` 的测试是 `node --test`，读一遍有没有日期，照实记。
- **`editor-block-menu.test.tsx:145`**：只假 `setTimeout`、`clearTimeout`，rAF 与 `Date` 走真实时间。T7 读清楚为什么（它数的是复制标记的那一个计时器，假 rAF 会把编辑器自己的帧也数进去）并以一次全假的探针核，然后在 `:145` 之前加一行注释写明；或改。台账 `Ruling:`。

### 2.8 bootstrap 的日期炸弹（SRa §7 第 1 条；T8）

- **事实**：产品的 SQL 不读数据库的 `now()`，业务时间都经 Clock 端口（`draft-date-literals`）；模块的单测注入时钟。所以日期炸弹只在“写死的日期与真实的业务时钟比”的地方：bootstrap 的应用（业务时钟是真实时间加 `cfg.Clock.Offset`，`server/internal/platform/clock/clock.go:17-24`），以及 bootstrap 之外用 `clock.System{}` 或 `time.Now()` 又写死日期的测试。P1a 修过一处（`issue_relation_ownership_test.go`，`f29420a2`）。
- **普查**（`L/t8-census.sh` → `L/t8-census.md`，只读）：① bootstrap 的 `time.Date(2026` 17 处（全量，不以 SRa 点名的 `asset_content_test.go:43` 为名单）；② bootstrap 测试里 2025–2043 年的日期字符串 78 行；③ bootstrap 里别的年份的 `time.Date`，按规则一并列（2020 年及以前、2044 年及以后）并单列 SRa 点名的 `issue_trim_jobs_test.go:36`；④ bootstrap 之外同时有固定日期与 `time.Now()`/`clock.System{` 的 22 个文件。每行归一类：P（钉住的时钟或假对象）、V（请求的校验输入，与今天无关）、D（写进库、与业务时钟比——候选，算出引爆的日子）、S（离今天远、不会越过任何期限）。
- **位移扫查**：`mutate.py t8-sweep-2029` 在 `BS/app_test.go` 的 `testConfig` 里加 `Clock: config.ClockConfig{Offset: …}`，让业务时钟读作 2029-01-01T00:00Z，整包跑 `go test -p=1 -count=1 -json -timeout=30m ./internal/bootstrap`（一套容器）。先以探针核位移到达应用（`t8-shift-self`：同样的改动下，一个台账的临时测试读应用的业务时钟是 2029 年）。失败的顶层测试逐个判：炸弹（普查的 D 或新发现）、位移的假象（把应用的业务时间与测试的 `time.Now()` 比之类，写 file:line）、别的（先查）。一次运行失败的顶层测试超过 40 个即停下报告主控（假象太多，扫查改法，T8 可拆）。
- **修法**：每个炸弹照 `f29420a2` 的写法改为相对业务时钟的时刻，或钉住这个世界的时钟（`Offset`、`clockAt`），保持测试原意；RED 是 P1a `t4-datebomb-red` 那样的探针（业务时钟拨过引爆日、修前失败），GREEN 是修后同一探针与 `-count=3`。没有炸弹就照实写、不提交。

### 2.9 CI 的记录与余量（M7-M8-11.2–.5、-25.2、.4、.5、.8；T9，主控）

- T8 之后推送准确的 HEAD，`sh L/wait-run.sh codex/m8-p1b <全 SHA>`；`L/t9-ci.sh`（`gh` 只读）把各作业的 JSON 与日志存进 `L/ci-t9/`，打印每个作业的名字、映像（“Image: ubuntu-24.04” 下一行的 `Version:`）、作业与每一步的秒数、bootstrap 一行、分路一行（个数、CPU 数）、web 两路的 Test Files、lint 缓存的一行。
- **核**：三路“……中的 n 个”之和等于 787（或 T8 之后的实数）；web 两路的 `W` 文件数之和等于 `t2-vitest-files`；`TestPermissionMatrix` 在 CI 上的墙钟（`L/t9-matrix-wall.py` 读 `-v` 行的时间戳；25.2 的 CI 一半）与它落在哪一路；lint 的缓存未命中、已存。
- **`SR` §5 的表**（11.2、11.4、25.4）：每次 CI 一行，每个作业的秒数、关键步骤（server：Generated code、Lint、Test、bootstrap；web (1)：Generated code、Lint、Unit、Unused code、Build；web (2)：Unit；e2e：装浏览器、Build、E2E）与**各自的**映像（P1a 见过同一次运行里 server 与 web 落在不同映像）。
- **判别法**（11.3，`docs/v0/M7-collaboration/reviews/P5b-web-intake-files-embed-review.md:120` 的写法）：同一棵树、同一映像的两次，各步的比相差不到一成五即 runner，只有单测一步变长才是代码；用于 P1a 的 1256 对 790 秒（Lint 104/63 = 1.65、Unit 1099/676 = 1.63）与本段各次。
- **`SR` §6 的估算**：§9 照三路重算（T3 的切点与桶重、§9 的 M8 增量、1.30 倍）；web 两路加上 P4 的单测；e2e 每片照 §9（P2 每片约 +20 秒、P3 约 +10 秒、P4–P6 第 2 片 +70–100 秒）加 P1a 的 29 秒；25.8 的并列（P8 检查点 1 的 968.5、P8 最终分支 915.4、P8 main 746.9、修复分支 888.7 与 736.9、P1a 的 927.9、751.9、774.5、746.2 与本段的三路），25.5 的比较（本段两次分支 CI 的各路离期限都比 P1a 的两路远）。
- **报告线**：本次任一作业越过各自期限的八成，先报告主控（由主控照 11.2、11.4 的规则报负责人）。

### 2.10 分支保护的核对与处理结果（C2，P6-3 与 16 行；T10，主控）

- **C2**：主控已请负责人在仓库设置里只禁止对 `main` 强推与删除、不设必须检查。T10 以只读的 `gh api` 核（`t10-branch-protection`，同 `draft-branch-protection` 的四个请求）：经典的保护应为 `protected: true` 且 `required_status_checks` 为空、`enforcement_level: off`；规则集应有 `deletion` 与 `non_fast_forward`、没有 `required_status_checks`。令牌读不到保护的细节（`branches/main/protection` 403），读得到的照实记；“禁止强推与删除”这一半读不到时，写“负责人 <日期> 告知主控已设，令牌可见的是 …”，不写成核实过的事实。负责人还没改：P6-3 不关闭，写“待负责人（主控已请）”，交主控跟进。
- **处理结果**：16 行各在原条之下加“**处理结果（M8/P1b）：**”（R12），写做法、证据（`SR` 的节、收据、提交）与“本段关闭”或“继续（去处）”，`status` 不改（收尾关）；M7-M8-25 的“负责人的决定写在本条下”（25.3）写 §15 C1 (a) 与日期；M6-M8-04 写 lint 一半关闭、余量一半继续；M7-M8-11 加一句 47315205446 的 1256 秒（83.7%，慢 runner，主控已报）。
- **`SR` §1–§8**；**检查点 1**：`sh L/gates.sh cp1`（三路）、`t10-default-list` 605、`t10-ci-shape`、`t10-no-e2e-change`（`git diff --quiet 8b82bb37.. -- e2e`）；推送，分支 CI 的第二次（lint 缓存命中），记进 `SR` §5。

### 2.11 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项；T3 之后 test 一项跑三路。终检不跑八个页面配置（R11）：本段不改 e2e 与产品代码（`t10-no-e2e-change` 守着），默认套件在门禁的 build+e2e 里照跑。
- **检查点**：0（T2 之后，主控，两路）；T8 之后的分支 CI（T9，主控，结构改动第一次在 CI 上跑）；1（T10，`gates.sh cp1`，三路）与之后的分支 CI；终检同 1，之后最终分支 CI、`--no-ff` 合并、main CI。
- **默认套件**：605 条不变；单测多一个文件（`W/fake-timers.test.ts`）与 T7 修的炸弹。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；别的红先查根因。CI 上 Playwright 的安装因镜像故障超时，照 M6-M8-06 只重跑一次。

## 3. 局部裁定

- **R1** 三路的切点由量得的桶重定，不沿用单个 `p0` 的式子（§2.3）：p0=46 时第 0 路一点没减，与 `D:464` 不合；切点表加自检，矩阵与表走散即红。
- **R2** bootstrap 的 `go test` 带 `-v`（§2.3）：25.2 要在 CI 上量 `TestPermissionMatrix` 的墙钟，Go 报告的父测试时长不含并行子测试，只有带时间戳的 `-v` 行量得到；各段也看得到慢测试。代价：日志多约三万行（矩阵 3703 格各四行），失败要按 `--- FAIL` 搜。另一条路是在分支上临时加一步只为量——那是入库的探针，不取。
- **R3** web 拆法按数据取 Unit 一分为二（§2.4）：照 `D:593` 的字面拆，单测作业在慢 runner 上约 77–78%，P4 之前就到线；一分为二各约 40–47%。代价：与 §15 C5 (a) 的组成不同（各 25 分钟、不改期限、e2e 等它们都相同），§7 告知负责人；runner 时间与字面拆法相当（各装一次依赖，第 2 路多一次各包的构建）。
- **R4** 各包的单测放 web 第 2 路（§2.4）：第 1 路已多 lint、knip、构建与生成物检查；T4 量了两路的秒数，反过来更均就改，台账 `Ruling:`。
- **R5** turbo 的三个 test 任务都不缓存（§2.5）：负责人选定的原文是“本机跑单测不走 turbo 的缓存”，理由对每个包都成立；设计的 `web#test` 是那时唯一出过事的一个。代价：本机门禁多约两分钟。
- **R6** golangci-lint 缓存档案、每次用前核校验和（§2.6）：缓存程序则命中之后无从核（发布的校验和是档案的）；不再管道执行远端脚本。四种平台都钉，本机（darwin-arm64）与 CI（linux-amd64）走同一条路。
- **R7** Playwright 依赖维持在线安装（§2.6）：负责人的 C4；理由写在 `CI` 的注释与 M6-M8-06。
- **R8** 假时钟在 `W` 的 vitest 配置里钉 `now`，加一个守卫测试（§2.7）：交接写“凡是 `useFakeTimers()` 而测试数据含绝对日期的写明 `now`”，逐个写是 121 个文件，且以后新加的照样会漏；一处配置写明，个别需要别的时刻的测试自己给。代价：与交接的“逐个写明”字面不同，守卫测试与全量运行证明它生效。
- **R9** bootstrap 的日期扫查是普查加业务时钟的位移（§2.8）：普查给每行一个类，位移扫查兜住普查没认出的（日期字符串、别的年份）；修法照 P1a 的 `f29420a2`。
- **R10** e2e 的日期不在本段（§1）：交接与 SRa 没有点名；e2e 有一次运行就要五分钟，位移会同时动浏览器与 nerve 的时间，扫查的做法要另定。交主控（§7 的 Q-M1）。
- **R11** 检查点与终检不跑八个页面配置（§2.11）：本段不改故事、夹具与产品代码，`t10-no-e2e-change` 守着；七项门禁里的 build+e2e 照跑默认套件。
- **R12** 处理结果标“（M8/P1b）”：P1a 用了“（M8/P1）”，P1a、P1b 共用 phase，分开标免得混。
- **R13** C2 只读核对，读不到的不写成事实（§2.10）。
- **R14** 证据的写法同 P1a：`run-check.py` 的收据、`mutate.py` 的变异（`restored=yes`）、探针不入库；CI 结构没有“测试先行”，以“改动前后同一树的测试集合不变”、`ci-shape` 与分支 CI 的作业表代替，见 plan 的“性质与变异”。

## 4. 验收标准

- [ ] A1 P1a 的回填七项与设计 `:448`、`:465`、`:513` 照 §2.1；`SR` 骨架；`doc-links`、`keywords` 过。
- [ ] A2 `t2-boot-json` 的桶重与 `TestPermissionMatrix` 的本机墙钟、四个测试集合的基线在台账；检查点 0 七项全 0。
- [ ] A3 `GS` 是一张有自检的切点表，三路的并集等于全集、两两不交（前后各一次），三个变异各被抓住；`CI` 矩阵 `[0, 1, 2]`；切点的计算与到 P8 的估计在 `SR`；本机三路全过、三路各不超过 `cp0` 的第 1 路。
- [ ] A4 web 矩阵 `[1, 2]`，`W` 的文件与 test 任务按路分开、合起来不变，`make -n` 的核对与三个变异；本机两路全过、数之和等于全量。
- [ ] A5 三个 test 任务 `cache: false`，基线上的重放（RED）与改后的真跑（GREEN），变异被抓住。
- [ ] A6 `tools/golangci-lint.sha256` 四行有出处；`make tools` 每次核档案，篡改、离线、全新三格与变异；`CI` 第 0 路缓存档案；分支 CI 先未命中、后命中；Playwright 的理由在 `CI` 的注释。
- [ ] A7 `W` 的假时钟从配置的时刻起，守卫两格与变异；全量的红逐个写了 `now`；六个包与 `W` 在三个日期的扫查全过（位移的自检在先），找到的炸弹修了并有 RED/GREEN；`editor-block-menu.test.tsx:145` 有注释或改了。
- [ ] A8 bootstrap 的普查四部分每行有类与理由；位移扫查（自检在先）的每个失败有结论；找到的炸弹修了并有 RED/GREEN。
- [ ] A9 `ci-shape` 在终稿上过：期限、e2e 的片数与 `GO_TEST_TIMEOUT` 都没变。
- [ ] A10 改动后的分支 CI 全绿：三路 server、两个 web、两片 e2e 各按映像记数；三路的个数之和、web 两路的文件数之和与本机相符；`TestPermissionMatrix` 在 CI 上的墙钟与 CPU 数；`SR` §6 的估算与 25.8 的并列。
- [ ] A11 分支保护照 §2.10 核对（或写明待负责人）；16 行都有“处理结果（M8/P1b）”；`README.md:31`、`:70` 照实；默认套件 605；`e2e/` 没有改动。
- [ ] A12 检查点 1、终检与之后的分支 CI 全绿；`SR` §1–§9 写全。

## 5. 交接与后续责任

- **给 P2–P8**：每段的阶段记录照 `SR` §5 的表记各作业、各步与各自的映像（11.2、11.4、25.4）；新测试落哪一路由名字的桶与 `GS` 的切点表定，不靠改名调路（`R03:138`）。P2c 的投递全链与重试测试在 CI 的 `-v` 日志里有各自的墙钟，加完照 `SR` §6 的算法更新估计。
- **给 P4**：web 两路各自的单测余量（`SR` §6）；单测在慢 runner 上越过八成先报告负责人（11.2）。
- **给 P7a**：`tools/golangci-lint.sha256` 与 `tools` 目标是工具校验的样子（`D:457`、M0 K1）；Actions 按 SHA 固定不在本段。
- **给 P8**：余量的验收（`D:377`）照 `SR` §5 的表与 §6 的算法：三路 server、两个 web、两片 e2e 各按映像，以慢映像的最坏值比各自的期限；e2e 的 Q1（§7）若负责人当时选“P8 再看”，在这里看。分支保护若在 T10 时还没改，P8 前由主控再核一次。
- **收尾**：继续的行（M6-04 的余量一半、11.2、11.4、11.5、25.1、25.3、25.4）在 P8 与收尾的三次 CI 之后以指针关闭。

## 6. 与 Plane 的差异

没有产品行为的变化。CI、构建与测试的配置不在差异清单里。

## 7. 给负责人

**须负责人决定**（C1–C5 之外，本段不自行定）：

- **Q1 e2e 两片的余量**（M7-M8-11.5）：P1b 不改 e2e。照 §9 的增量（P2 每片约 +20 秒、P3 约 +10 秒、P4–P6 第 2 片 +70–100 秒）加 P1a 的 29 秒，最坏一片约 1213 + 159 = 1372 秒（35 分钟的 65%）；若把 1213 秒当快映像的值再 × 1.30（SRa §5 的保守算法），约 1784 秒（85%），越过八成、在 30 分钟的报告线之内。可选：(a) 现在不动，P4 之后的分支 CI 若最坏一片在慢映像上过七成五，主控届时请负责人定；(b) P1b 一并加第三片 e2e（作业结构的改动）；(c) 维持，P8 越线只报告。推荐 (a)：e2e 的增量主要在 P4–P6，那时的数比今天的估计准。

**告知负责人**（主控可推翻，负责人若推翻即照改）：

- **web 作业的组成**（R3）：两个作业、各 25 分钟、不改期限都照 §15 C5 (a)；组成按数据改为“单测一分为二、第 1 路另跑 lint 等”，不是字面的“lint 一个、单测一个”——后者的单测作业在慢 runner 上约 77–78%，P4 之前就到线。
- **单测不缓存的范围**（R5）：三个 test 任务都不缓存，不只 `web#test`；本机门禁多约两分钟。
- **分支保护**（C2）：主控已请负责人改；P1b 只读核对，令牌读不到的一半照实写。

**须主控定**（不涉及 CI 的预算与结构）：

- **Q-M1 e2e 的日期普查**（R10）：要不要在 P1b 一并做（静态普查 151 行、20 个文件，必要时修），还是交 P8 或 v0 之后。
- R3 是否在 T4 之前先告知负责人。
