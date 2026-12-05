# M8 / P1b：CI 结构

> 状态：已完成（2026-12-05）：合并 `4cb84640`（`--no-ff`），main CI 47542302914 attempt 1 全绿；15 个 Task（plan 的 13 个之中，T11 照超限的拆法分为 T11a、T11b，T11a 的页面配置查出的两处故事竞态另加 T11c），§4 的 A1–A14 已勾、各带出处；整审、修复轮、限定复审、终检与集成见[阶段记录](../reviews/P1b-ci-structure-review.md) §9（P2a 的 T1 回填）。起草（2026-12-04）；预检 [re-103](../../../reviews/re-103-M8P1b预检.md)（2026-12-05，修正后可执行）的重要 6 条、次要 13 条与观察 o7 已照主控的处置改入（2026-12-05），负责人 2026-12-05 的两项决定与主控的三项裁定写成既定，主控之后的日期判据（`PR:42`）由 T1 改入 §2.3；Task 重新编号为 T1–T13（旧号对照在 plan 的 Tasks 一节开头）。基线 main `8b82bb37`（P1a 的合并，T1 以 `git rev-parse` 取全 SHA 记台账；父 `21d0617a`、`86a4ded4`），main CI 47315205446 attempt 1 全绿。设计见 [M8 设计](../M8-design.md) §9（`:365-377` 的 CI 预估与余量的验收）、§12（`:443` 的段规、`:448` 的 P1b 一行、`:463-466` 的“P1b 的做法”、`:475` 依的决定）、§14（`:513-514`）、§15 C（`:581-595`）与附录 A 去处为 P1b 的 16 行。P1a 交来的数据在它的阶段记录 [SRa](../reviews/P1a-flaky-tests-guards-review.md) §5–§7 与归档台账 `PA`；本段的调研、探针与收据在 `L`（起草的收据以 `draft-` 开头）。

缩写：`D` = M8 设计；`HO8` = `docs/v0/M8-open-release/handoffs`；`BS` = `server/internal/bootstrap`；`W` = `web/apps/web`；`E` = `e2e`；`CI` = `.github/workflows/ci.yml`；`GS` = `tools/go-test-shard.sh`；`MK` = `Makefile`；`TJ` = `turbo.json`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P1b-ci-structure/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md`（T1 建）；`SRa` = P1a 阶段记录；`PA` = P1a 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P1a-integration-20261204/payload/worktree/.superpowers/sdd/M8-P1a-flaky-tests-guards/`；`CFA` = M7 修复分支的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-P8-cifix-20261130/payload/worktree/.superpowers/sdd/P8-cifix/`；“慢映像”“慢 runner”照 M7-M8-11、-25 的用法（同一映像上 runner 的快慢另记）。

## 1. 目标与边界

P1b 是 M8 的第二个实现段（`D:448`）：照负责人 2026-12-03 的 §15 C1–C5 与 2026-12-05 的两项决定改 CI 的结构，让第 0、1 路与 web 作业在 P2–P6 加测试之前有余量（`D:377`、`:486` 的依赖）；并照主控 2026-12-05 的一条规则做 vitest、Go 与 e2e 三处的日期普查与修（§2.3）。改动后的分支 CI 全绿，三路 server 与两个 web 作业按映像记数；余量的验收在 P8 与收尾（`D:377`）。16 行交接（`D:448`）与它们的去处：

| 行 | 交接（`HO8/`） | 本段的做法 | 节 / Task | 预期的结论 |
|---|---|---|---|---|
| P6-3 | `M0-P6-release-notes.md:20-23` | C2：负责人在仓库设置里只禁止对 `main` 强推与删除、不设必须检查（主控已请，建议用规则集，re-103 o4）；本段以只读的 `gh api` 核对，写明理由关闭（汇总任务与跳过条件不必处理） | §2.14 / T13 | 关闭；设置还没改时等不等它，主控定 |
| M6-04 | `M6-closeout.md:100-111` | C1 第三路；C4 lint 的档案按锁定版本与校验和缓存，不再每次在线执行 `install.sh` | §2.5、§2.8 / T4、T7 | lint 一半关闭；余量一半继续（P8、收尾，同 25.1） |
| M6-06 | `M6-closeout.md:148-161` | C4：维持在线安装，理由写进 `CI` 的注释与本条 | §2.8 / T7 | 关闭（负责人的决定与理由） |
| M7-M8-07.7 | `M7-closeout.md:157`、`:159` | C3：test 任务不缓存；`W` 的假时钟在配置里写明 `now`；vitest、Go、e2e 三处的日期普查、修与移日期扫查（§2.3 的一条规则）；`editor-block-menu.test.tsx:145` 记一句或改；SRa §7 第 1 条的 bootstrap 日期普查 | §2.3、§2.4、§2.7、§2.9–§2.12 / T3、T6、T8–T11 | 关闭 |
| M7-M8-11.2 | `M7-closeout.md:199` | 每段记 web 各作业的各步与映像：本段起按两个 web 作业立表（`SR` §5） | §2.13 / 分支 CI 1、T12 | 继续（各段；收尾以指针关闭） |
| M7-M8-11.3 | `:200` | “各步同比例是 runner”的判别法写进 `SR`，用于 P1a 的 1256 秒与本段各次 | §2.13 / T12 | 关闭 |
| M7-M8-11.4 | `:201` | 按映像分开记，以慢映像的最坏值比期限 | §2.13 / T12 | 继续（P8、收尾的余量验收） |
| M7-M8-11.5 | `:202` | e2e 每片的余量与增量估计；本段不加故事。负责人 2026-12-05 定：等 P4 的分支 CI 之后按实测再定，越线即报告 | §2.13 / T12 | 继续（P4 的分支 CI 之后主控按实测报负责人；P8 验收） |
| M7-M8-25.1 | `:362` | C1 (a)：第三路 | §2.5 / T4 | 继续（P8、收尾的三次） |
| M7-M8-25.2 | `:363` | `TestPermissionMatrix` 的墙钟：本机（T2）与 CI（T12）各量一次；C1 (c) 未选，并行格不缩 | §2.2、§2.13 / T2、T12 | 关闭 |
| M7-M8-25.3 | `:364` | 负责人的决定（§15 C1 (a)）写在本条下，照第一行核 | §2.14 / T13 | 继续（同 25.1） |
| M7-M8-25.4 | `:365` | 按映像分开统计，不以快映像的数下结论 | §2.13 / T12 | 继续（P8、收尾） |
| M7-M8-25.5 | `:366` | 只调分界的一支未选；三路的切点由量得的桶重定，本段的分支 CI 照这一行的核法与 P1a 的比 | §2.5、§2.13 / T4、T12 | 关闭（被 C1 (a) 取代） |
| M7-M8-25.6 | `:367` | 分界一半照上一行，web 一半照 M7-M8-11 | §2.14 / T13 | 关闭（指针） |
| M7-M8-25.7 | `:368` | 同 25.5 | §2.14 / T13 | 关闭（指针） |
| M7-M8-25.8 | `:369` | P8 检查点 1 的 968.5 秒与 P8 最终分支、P8 合入后的 main、修复分支、P1a 各次、本段各次并列，按映像分 | §2.13 / T12 | 关闭 |

另：P1a 留下的文档由 T1 回填（§2.1）；`SRa` §7 给 P1b 的第 2 条（e2e 两片不均）进 `SR` §6，与 11.5 一起交 P4（§2.13）。

**P1b 不做**：
- C1–C5 与负责人 2026-12-05 两项决定之外的 CI 预算、期限与作业结构：e2e 的片数、期限、`GO_TEST_TIMEOUT`、并发组都不动；要动的写成 §7 的问题。
- Actions 按 SHA 固定、发布工作流、别的工具的校验（P7a，`D:457`）；本段的 golangci-lint 校验和是它的样子。
- Playwright 依赖的缓存（C4 选维持在线安装）；`TestPermissionMatrix` 的并行格（C1 (c) 未选）。
- 往 v0 之后的清单登记日期：与真实时钟比较、结果会随时间变的写死日期一律改（§2.3），没有“远、以后再说”的一类。
- 产品代码、接口、表、迁移、依赖；分支保护的设置本身（负责人做）。`e2e/` 只改 T11 的普查点名的文件（§2.12），故事不加、不删。

**P1b 之前 main 的样子**：
- server 两路（`CI:29-30`），桶按名字 cksum 对 100 取余，第 0 路 `[0, 46)` 364 个、第 1 路 `[46, 100)` 423 个，共 787 个顶层测试（`GS:18`；PA 的 ci-main 日志）。P1a 各次 CI：第 1 路 bootstrap 746.2–927.9 秒（62.2–77.3%），第 0 路作业 818–1073 秒（54.5–71.5%）；M7 期间第 1 路最慢 990.9 秒（82.6%）。
- web 一个作业，25 分钟（`CI:50-88`）。P1a 各次：790–1256 秒，Unit tests 一步占 85.6–87.5%（`draft-ci-steps`）；main CI 47315205446 在 20261129.29.1 上 1256 秒（83.7%，越过八成，主控已报负责人），同树同映像的分支 CI 47307054481 是 790 秒。CI 的日志里单测一步只有 turbo 的三行汇总（`MK:32` 的 `--output-logs=errors-only`），读不到各跑了多少文件（re-103 I3）。
- turbo 缓存 `test`（`TJ:45-63`）：P1a 的 `cp0`、`cp1`、`fin` 的 test-web 都是 0.5 秒，是缓存的重放（PA 的 `fin-test-web-receipt.json`）。
- `make tools` 每次在 runner 上经 `raw.githubusercontent.com` 管道执行 `install.sh`（`MK:66-73`），没有仓库里钉住的校验和；Playwright 依赖 `--with-deps` 在线装（`CI:130-134`，P1a 各次 25–43 秒；M7 慢的几次 738–762 秒，最慢一次约 19 分钟，都没有越过期限，`HO8/M6-closeout.md:161`）。
- 分支保护：起草时与 2026-12-05 都是 `main` 没有保护、没有规则集（`draft-branch-protection`；re-103 o4）。
- 假时钟：vitest 的假时钟不带 `now` 时从机器日期起（vitest 4.1.11，M7 triageflake 查明）；`W` 里不带参数的 `useFakeTimers()` 290 处、286 个文件，其中含绝对日期的 121 个（`draft-faketimers`）；带参数的 88 处都带 `now`（re-103 I4）。
- 日期字面量（`draft-census-r103`，不限引号、不限年份，式子见 §2.3）：Go 的 bootstrap 223 行、81 个文件（起草时“前面紧挨双引号、2025–2043 年”的式子只得其中 78 行）；bootstrap 之外 769 行、204 个文件，其中直接碰到真实时钟（`time.Now()`、`clock.System{`、SQL 的 `now()` 等）的 38 个；e2e 252 行、39 个文件；web 的测试 1247 行、282 个文件，其中文件里没有假时钟的 95 个。P1a 修过一个（`issue_relation_ownership_test.go`，`f29420a2`）。

**P1b 之后 main 的样子**：server 三路（`[0, 1, 2]`，切点由量得的桶重定，第 0 路仍少分），bootstrap 带 `-v`；web 两个作业（矩阵 `[1, 2]`，负责人 2026-12-05 定的组成：web 应用的单测按文件对半分，生成物检查、lint、knip、构建在第 1 个，各包的单测在第 2 个），CI 的日志里各有 vitest 的文件数与测试数；期限一个不改；e2e 的 `needs: [server, web]` 不改、等两个 web 作业；本机 `make test-web` 每次真跑；golangci-lint 的档案按版本与校验和缓存、每次解出之前核；`W` 的假时钟从配置的固定时刻起，有一个三格的守卫；vitest、Go、e2e 里与真实时钟比较、结果会随时间变的写死日期都改为相对时钟，三处在 2032-01-01 的移日期扫查全过；16 行各有“处理结果（M8/P1b）”；P1a 的文档回填完。

## 2. 交付合同

### 2.1 P1a 的回填、设计、阶段记录的骨架与台账（T1，主控）

- **回填**（SRa §8 写明由 P1b 的 T1 做；原件在 PA 的 `review-whole-branch.md`、`review-limited.md`、`progress.md:420-480`）：
  1. `D:513` 的 P1a 一行改“已完成（2026-12-04）”：合并 `8b82bb37`（`--no-ff`）、main CI 47315205446 attempt 1 全绿、17 个 Task（T1–T15 与检查点 1 之后的 T16、T17），链 SRa。
  2. SRa §9（`:416-418`）与状态行（`:3`）：整分支审查“可合并”（严重 0、重要 0、次要 4、观察 7）与修复轮（`ac79a28a`、`b224acfa`）；T17（`97c96e95`）与文档 `86a4ded4`；限定复审“可合并”（次要 2、观察 4）；终检 `final.sh fin` @ `86a4ded4` 全过（bootstrap 第 1 路 653.148 秒）；最终分支 CI 47307054481 全绿，F11 (page) 的 [local]、[s3] 在 Linux 的 chromium 上过；合并 `8b82bb37`、main CI 47315205446 全绿（web 1256 秒 = 83.7%，慢 runner，已报告负责人）；归档 `.superpowers/sdd/M8-P1a-integration-20261204`。限定复审的次要 1、2 与观察 4 由本次回填（下面 3–5）。
  3. `HO8/M6-closeout.md:184-194`（M6-M8-07 的处理结果）：仍写 T13 的 `caretAtEnd`、`:161`、“Ctrl+End 不动它；三种引擎都一样”。改为：T13 的光标在 Linux 的分支 CI 47297253578 上败过一次（`Control+End` 是原生的移动，与 `ArrowRight` 成竞态，SRa §3 的 T17）；T17（`97c96e95`）改为 `caretAfterImage`（`e2e/stories/files/f11-editor-images-page.spec.ts:25-29`）：点击图片、`ArrowRight`、当场断言间隙光标（`:28`）；“复制品仍在”今在 `:164`；“Ctrl+End 不动它”只在 macOS 成立；结尾“见 §3 的 T13、T17”。SRa `:81`（§2 的 M6-07 一行）加 T17 与 `97c96e95`，`:259`（§4.3）改“T13、T17”。
  4. SRa §5、§7 吸收 47297253578：出处补收据 `cp1-ci-47297253578`（原件 PA 的 `ci-cp1/`）；`:307` 的“从这四次”改为表里的实数（加上第 6 项的两次之后是七次，主控 `PR:32`）；web 1172 与 804 秒同在 20261129.29.1，P1a 的 fin 790 与 main 1256 秒同树同映像，是 runner：`:290` 的“分不出来”与 `:358` 的“（或新映像 20261129.29.1）”改写；`:359` 一并带上 751.9（62.7%）、774.5（64.5%）、746.2（62.2%）。
  5. SRa §4.2 加修复轮新钉的性质（重起的打印，`fx-mut-no-warn`）；§8 记修复轮与 T17 的文档改动（`b224acfa`：SRa、`HO8/M7-closeout.md` 的 07.2、`D:436`、`:503`；`86a4ded4`：SRa、`D` §11.3 的 128 行）；§1 `:33` 的规模补整分支的数（24 个提交、51 个文件 +2025 −390，`git diff --shortstat 21d0617a..86a4ded4`）。
  6. SRa §5 的两张表补 47307054481（收据 `fin-ci-47307054481`，原件 `ci-fin/`）与 47315205446（`main-ci-47315205446`，`ci-main/`）的作业数（`draft-ci-steps` 已列）；第一张表头的“各次分支 CI”改“各次 CI”；“比期限”一表 20261129.29.1 一行的最坏值改为 1154（47307054481 的 e2e (1)）并重算。
  7. P1a spec 的状态行改“已完成”、§4 的 A1–A15 勾上并各带出处；P1a plan 抬头写已完成（步骤不勾，M7/P8 的先例）。
- **设计**（都是行内改，行号不动）：`D:448`（§12 的 P1b 一行）行末链本 spec、plan 与预检 re-103；`D:465` 与 `D:593`（§15 C5 (a)）行内各加一句“负责人 2026-12-05 改定组成：单测对半分进两个作业，检查与构建在第一个、各包的单测在第二个（P1b spec R3）”；`D:514` 照本段的进度改状态。
- **`SR` 骨架**：§1 方法与范围、§2 行 → Task、§3 实施中的裁定、§4 证据（含三份日期普查）、§5 门禁、检查点与 CI（按作业与映像的表）、§6 余量与估算（§9 照三路重算；e2e 两片与 `SRa` §7 第 2 条）、§7 交给 P2–P8 与收尾、§8 文档、§9 审查与集成。
- **台账**：`L/implementer-brief.md` 改写为 P1b 的（worktree、台账、可动的范围——`e2e/` 只有 T11 的普查点名的文件、回归的边界、已知的环境间歇、证据的写法、§2.3 的日期规则）；`gates.sh`、`final.sh` 抬头的说明起草者已于 2026-12-05 改为 P1b 的（re-103 o7）；`pnpm install --frozen-lockfile`（`t1-install`）；默认套件 `--list` 为 605（`t1-default-list`；T11 不加、不删故事，T13 再核）。

### 2.2 基线、桶重与检查点 0（M7-M8-25.2 的本机一半；T2）

- **CI 的基线**：`L/t2-ci-baseline.md` 以作业为行、按映像列 P1a 的四次 CI（47140847573、47297253578、47307054481、47315205446）与 M7 的 46443794839 各作业的各步秒数与 bootstrap 秒数。出处照实写（re-103 m9）：P1a 四次读 PA 的 `ci-t15/`、`ci-cp1/`、`ci-fin/`、`ci-main/`（`draft-ci-steps.py` 的读法）；46443794839 的 web 读 PA 的 `ci-46443794839/`，server 两路的步读 `PA/ci-t14/jobs-46443794839.json`，bootstrap 的 734.4 秒读 `PA/t6-ci-logs-2.log`，server 两路的映像写“未记”（或以只读的 `gh` 补取那两个作业的日志，收据 `t2-ci-46443794839`）。算出：第 0 路作业里非 bootstrap 的部分（setup、Generated code、Lint、别的包与编译）；同树同映像的两次（47307054481 与 47315205446）各步的比（bootstrap 503.1 → 601.2 秒，1.19 倍；第 0 路的其余 315 → 472 秒，1.50 倍）。
- **桶重**：本机整包跑一次 bootstrap，`go test -p=1 -count=1 -json -timeout=30m ./internal/bootstrap`（`t2-boot-json`，一套容器）。`L/t2-weights.py` 取每个顶层测试 run 到 pass/fail/skip 事件的墙钟（P8 `t6-matrix-before-json` 的量法，父测试的报告时长不含并行子测试），按 `printf %s 名字 | cksum` 对 100 取余归桶，出每桶的秒数与测试数，以及 `TestPermissionMatrix` 的墙钟与格数（25.2 的本机一半；P8 本机 36.56 秒、3703 格，这台机器 18 核）。合计与 `ok` 行的包时长相差超过 5% 先查（顶层有没有并行）；顶层测试里带并行子测试的逐个列出（T4 的切点对它们用 CI 的墙钟，§2.5）。
- **测试集合的基线**：`t2-go-list`（`go test -list . ./internal/bootstrap` 的顶层名，应为 787）；`t2-vitest-files`（`W` 的 `vitest list --filesOnly`，约 662 个文件，全量用它没有问题）；`t2-turbo-test-tasks`（`turbo run test --dry=json` 的任务，七个 test 任务加它们 `^build` 的构建）；`t2-unit-full`（`make test-web TURBO_QUIET=--output-logs=full`，各包与 `W` 的 Test Files、Tests 两个数）。T8–T11 改了测试之后，这些数以 T12 与检查点 1 在同一 HEAD 上重数的为准（re-103 m7）。
- **检查点 0**（主控，T2 之后、T3 之前）：`sh L/gates.sh cp0`（今天的两路），记 bootstrap 两路秒数与 test-web 的秒数（T2 之后 turbo 有缓存，应是重放，作 C3 的 RED 旁证）。

### 2.3 日期的规则（T3、T8–T11 共用；主控 2026-12-05，`PR:30`、`:36`）

- **规则**（判据是主控 2026-12-05 的裁定，`PR:42`）：测试里与真实时钟比较、**结果会随真实时间推移而变**的写死日期，一律改为相对时钟的时刻，不论远近。这样的日期有两种：将来会过去的日期——离今天一个月还是二十年都一样，到了那一天结果就变；落在随时间移动的窗口里的日期——“最近 7 天”、清理或保留的期限之类，今天在窗口里、窗口移过它结果就变（P1a 的 2026-10-28 墓碑即此）。一直停在过去一侧的写死日期——与现在的先后、与各个窗口的关系都永远不再变，结果不随时间变——不是炸弹，不改，普查里归 V、理由写“恒在过去一侧”（例：`E/fixtures/planning-lists.ts:162`、`E/fixtures/planning-list-pages.ts:102` 以 2025 年 1 月结束的迭代）。过去的日期先看它是不是还在某个移动的窗口里，再定是哪一种。“与真实时钟比较”指先后、距离，或与以真实时刻写下的行比较、排序；比较在测试里、在产品的请求路径上、还是在周期任务里，都算。vitest、Go、e2e 三处一条规则。不往 v0 之后的清单登记日期。
- **类别**（三份普查共用；re-103 I6 ②）：
  - **P 钉住**：只与钉住或拨好的时钟比——vitest 的假时钟（T8 之后配置的 `now`，或测试自己的 `now`）；Go 里由字面量算出 `Offset` 的世界、`clockAt`、假的 Clock；e2e 的 `page.clock`、`clockTest` 与拨钟的世界（`E/fixtures/clock.ts`）。不改，写钉在哪里。
  - **V 不比**：只作输入、回显、格式化，或只与别的字面量比，与任何时钟无关；或与真实时钟比、却恒在它的同一侧（如一直在过去的已完成迭代），结果不随时间变。不改，写理由。
  - **D 到期变红**：与真实时钟比，过了某一天测试失败。写引爆的日子与经哪一处比较。改。
  - **L 到期失去区分力**：与真实时钟比，过了某一天测试照过，证明的东西却没了。写失效的日子与它原来证明什么。改。已知一例：`BS/issue_search_test.go:132` 把 hidden 的 `created_at` 拨到 2027-01-01，让它在同分时排在 own 之前（`server/internal/modules/issue/adapter/postgres/queries/search_issues.sql:45-48` 的末位是 `created_at DESC`），再以 `limit=1` 断言答的是 own，证明“先筛可见、后截断”；业务时钟过了 2027-01-01，own 比它新，断言照过，hidden 不再排在前面。
  - **X 待查**：静态定不了，由探针定类，定了再归上面四类之一。
- **每个 D、L 必须有结论**（re-103 I5 ②）：写明哪个比较或哪个周期任务会碰到它、哪一天；然后或者照下面的证明修掉，或者写明碰不到的理由、改归 P 或 V。
- **修法与证明**：改为相对时钟的时刻，或钉住这个世界的时钟（P1a 的先例：Go 的 `f29420a2`，e2e 的 G2 `977e1862`），保持测试原意、不改断言。D：探针照抄测试、把时钟拨过引爆日 → 修前 RED；修后同一位移与不位移都 GREEN。要周期任务才引爆的，探针加外来领导者让任务的时序落到引爆处（P1a `t4-datebomb-red` 的写法）——这一类是竞态，扫查一次全过不说明没有。L：以变异去掉它证明的产品保证（`mutate.py` 改产品代码，跑完还原），在拨过失效日的钟下修前存活、修后被杀。探针拨到引爆日之后，不受下面扫查期限的限制。
- **扫查是兜底，期限 2032-01-01**：三处的移日期扫查都以 2032-01-01T12:00:00Z 为最远的一点（本机东八区与 UTC 同一天）；只兜住请求路径上直接比较、又被普查漏掉的，不兜周期任务的时序，也看不见 L 类——全量靠普查。扫查都在修完普查的 D、L 之后做，先以自检核位移确实到达。
- **普查的式子**（不限引号、不限年份；`draft-census-r103` 是起草时的数）：Go `(19|20)[0-9]{2}-[01][0-9]-[0-3][0-9]|time\.Date\(|time\.Unix\([0-9]`，另以 `(19|20)[0-9]{2}(0[1-9]|1[0-2])[0-3][0-9]` 查紧凑的写法（bootstrap 2 行、之外 4 行）；TypeScript `(19|20)[0-9]{2}-[01][0-9]-[0-3][0-9]|new Date\([0-9]|Date\.UTC\(`。命中的每一行都进普查，数与起草时不符照实写。
- **近的先报**：普查查到引爆或失效的日子在 2027-02-01 之前的，当即报告主控（P1a 那一个 12-27 就炸）；主控可把它的修提前。

### 2.4 Go 测试的日期普查（SRa §7 第 1 条、re-103 I5 ⑤、I6；T3，只读）

- **事实**：产品的 SQL 不读数据库的 `now()`，业务时间都经 Clock 端口；bootstrap 的应用的业务时钟是真实时间加 `cfg.Clock.Offset`（`server/internal/platform/clock/clock.go:17-24`，`BS/clock.go:10`），位移只许在测试环境（`config/validate.go:77-78`）。所以每个 bootstrap 测试都经应用碰到真实时钟；模块的单测多数注入时钟，碰到真实时钟的经有数的几个入口。
- **普查**（`L/t3-census.sh` → `L/t3-census.md`，只读、不提交）：
  1. **bootstrap**：§2.3 的式子命中的每一行（起草时 223 行、81 个文件），逐行归类。旧的四部分都在其中：`time.Date(2026` 17 处、日期字符串、别的年份的 `time.Date`，以及 SRa 点名的 `asset_content_test.go:43`、`issue_trim_jobs_test.go:36`。
  2. **bootstrap 之外**：先列真实时钟的入口（`t3-entries`）：直接的（`time.Now()`、`time.Since(`、`time.Until(`、`clock.System{`、SQL 的 `now()`、`clock_timestamp()`、`current_timestamp`、`current_date`），与间接的（构造应用或 System 时钟的助手，每个写 file:line）。含日期字面量又碰到入口的文件逐行归类（直接碰到的起草时 38 个，`draft-census-r103`）；其余的每个文件写“不到真实时钟”与核过的入口，留收据（re-103 I6 ④）。
  3. 紧凑写法命中的 6 行一并归类。
- **已知的两个**：`BS/auth_test.go:135` 经真实接口建 PAT，`expired_at` 是 2030-01-01T12:00:00.1234567+02:00；产品拒绝不在将来的到期时刻（`server/internal/modules/identity/domain/api_token.go:98-99`），2030-01-01T10:00Z 起这个测试得 422——D。`BS/issue_search_test.go:132`——L（§2.3）。
- **产出**：每行一类与理由；D、L 写日子、经哪一处比较、T10 打算怎样证明。T3 不改代码；它的结果是 T10 的输入。

### 2.5 第三路 server 作业（C1 (a)，M6-04、M7-M8-25.1、-25.5；T4）

- **事实**：`GS:15-23` 以单个 `p0` 分路（第 0 路 `[0, p0)`，其余平分给第 1..n−1 路）；p0=46 时三路是 `[0,46)`、`[46,73)`、`[73,100)`，第 0 路一点没减——`D:464` 要“第 0、1 路都分出 bootstrap”“第 0 路仍少分”，所以切点要重定。`TestPermissionMatrix` 在桶 46（与另 10 个测试同桶），CI 上约 85 秒、报告只有 2 秒（`R03:138`）。
- **做法**：
  - `GS` 的分法改为一张切点表 `cuts=(0 P0 P1 100)`：第 k 路是 `[cuts[k], cuts[k+1])`；脚本先核 `shards` 等于表的段数、表从 0 严格递增到 100，不符即以用法错误退出（exit 2，在 `go test -list` 之前；矩阵与表走散时 CI 上立即红，不会悄悄漏桶）。只有这一张表，不再留两路的式子与 `SHARDS=1` 的分支（没有使用者）。
  - bootstrap 那次 `go test` 带 `-v`（R2）：CI 的日志每行有时间戳，`=== RUN   TestPermissionMatrix` 到 `--- PASS: TestPermissionMatrix` 即它在 CI 上的墙钟（25.2）；各段也看得到慢测试。分路的那一行加上 CPU 数（`getconf _NPROCESSORS_ONLN`），25.2 要的“几核”照实记。
  - 脚本开头的注释改写：历史（2026-11-08 两路、11-20 按哈希、12-03 三路）、切点的来历指向 `SR` §3。
  - `CI:29-30` 的矩阵 `[0, 1, 2]`，`:24-25` 的注释写负责人 2026-12-03 批准 C1 (a)、再改路数须负责人同意；期限、`fail-fast` 与步骤不变。`README.md:31` 改三路。台账的 `gates.sh` 改跑三路（`test-shard0/1/2`）。
- **切点的定法**（re-103 m1）：
  - 桶重：本机每桶的秒数 × CI 对本机的比（P1a 的 fin、main 两次两路 bootstrap 之和对本机 `cp0` 两路之和）；带并行子测试的顶层测试不乘这个比，直接用 CI 的墙钟（矩阵取 85 秒，`docs/v0/M7-collaboration/reviews/shard-hash-review.md:30-31`；本机 36.56 秒，比是 2.3，其余约 1.1–1.2）。
  - 目标函数直接取在“估到 P8、慢 runner”的数上：各路 = 今天的数 + §9 的 M8 增量（P2 约 60 个、其中投递全链约 15 格各 3–6 秒，P3 约 18 个，P4–P6 约 8 个；新测试落哪一路按桶数的比例），bootstrap 再 × 1.30（SRa §5 的保守倍数，大于同树同映像实测的 1.19）；第 0 路的非 bootstrap 部分直接取慢的那一次的 472 秒（47315205446），另加 §9 给第 0 路的 M8 增量里新模块的包与 lint 的 30–60 秒（`D:374`）；第 1、2 路另加 setup 与编译（约 50 秒）。比值：第 0 路作业 / 1500、第 1、2 路的 bootstrap / 1200 与作业 / 1500。`L/t4-cuts.py` 列出候选的 (P0, P1)，取最大比值最小的一个，写进 `SR` §3 的 Ruling 与 §6。起草时以 P1a 的 CI 合计粗估：切点约 (0, 23–27, 62–64, 100)，三路的快映像比值各约四成，估到 P8 约 52–64%。
  - 估到 P8 任一路过七成五，停下报告主控（第三路可能不够，要负责人）。
  - T12 拿到带 `-v` 的 CI 日志之后，以实测的每桶秒数复算一次；任一路的实测比估计高过一成，台账 `Ruling:` 是否重定（仍在 C1 (a) 之内；重定之后多一次分支 CI）。
- **证明**：
  - **测试集合不变**：`L/t4-partition.sh` 截取入库的 `GS` 里算名单的一段运行（不改入库的脚本），打印每一路的顶层名；三路的并集等于 `t2-go-list` 的全集、两两不交（`t4-partition-after`）；同一检查对改动前的两路也跑一次（`t4-partition-before`）。
  - **自检**（re-103 m2）：对照 `t4-ctl-shards-mismatch`：定稿的脚本以 `0 2 20m`、`0 4 20m` 跑，都 exit 2，且在 `go test -list` 之前。
  - **变异**（都改 `GS`）：`t4-mut-gap`（某一路的上界少一个桶）→ 并集缺测试；`t4-mut-overlap`（某一路的下界多拿一个桶）→ 两路相交；`t4-mut-cuts-order`（表里 P0、P1 对调）→ 脚本的自检拒绝；`t4-mut-no-count-check`（去掉段数的核对）→ 对照不再 exit 2。
  - **期限与结构只改批准的**：`L/ci-shape.py`（PyYAML 读 `CI`）核：并发组与权限不变；server 25 分钟、矩阵 `[0, 1, 2]`，Test 一步不带 `if`、`run` 含 `SHARD=${{ matrix.shard }} SHARDS=${{ strategy.job-total }}`；web 25 分钟、矩阵 `[1, 2]`，Generated code、Lint、Unused code、Build 四步恰带 `if: matrix.shard == 1`，Unit tests 一步不带 `if`、`run` 含 `${{ matrix.shard }}/${{ strategy.job-total }}`（re-103 I3 ③）；e2e 35 分钟、矩阵 `[1, 2]`、`needs: [server, web]`；没有别的 `timeout-minutes`；`MK` 的 `GO_TEST_TIMEOUT ?= 20m`。T4 时 web 一项还是旧的，由 T5 补齐（`--skip web`）；基线上跑一次留作 RED（`t4-ci-shape-base`）。变异 `t4-mut-ci-timeout`（server 25 → 30）→ 失败。
  - **本机**：`make test-shard SHARD=k SHARDS=3`（`t4-shard0/1/2`）全过；三行“第 k 路……中的 n 个”加起来等于 787；三路的 bootstrap 各自不超过 `cp0` 的第 1 路，超过即停下查。

### 2.6 web 作业拆成两个（C5 (a) 与负责人 2026-12-05 定的组成，M7-M8-11；T5）

- **组成**（R3，负责人定）：`D:593` 的字面是“一个跑生成物检查、lint、类型、knip 与构建，一个跑单测”。Unit tests 一步占 web 作业的 85.6–87.5%（`draft-ci-steps`），照字面拆，单测作业在慢 runner 上约 1150–1170 秒（77–78%），P4 的单测（`D:375`）之前就贴着八成。负责人 2026-12-05 改定（`PR:27-28`）：web 矩阵 `[1, 2]`，`W` 的 vitest 按文件对半分（`--shard=k/2`）；第 1 个另跑 Generated code、Lint（含类型）、Unused code 与 Build；第 2 个另跑各包的单测；各 25 分钟，不改期限；`needs: [server, web]` 对矩阵作业就是等两路，e2e 一行不改。估计每路在慢 runner 上各约 600–700 秒（40–47%）。以后要把各包的单测换到别的作业，须负责人（属作业结构）。
- **做法**：`MK` 加 `test-web-shard`（`WEB_SHARD=<第几路>/<路数>`，同 `E2E_SHARD` 的写法；re-103 I3 ①、m4）：先核 `WEB_SHARD` 是 `<k>/<n>`、1 ≤ k ≤ n，不合即报错；先 `echo` 一行“web 第 k 路（共 n 路）”；最后一路（k 等于 n）先 `$(TURBO) run test --filter='!web' --output-logs=full`；各路都 `$(TURBO) run test --filter=web --output-logs=full -- --shard=$(WEB_SHARD)`。只这个目标用 `--output-logs=full`，CI 的日志由此带上 vitest 的 `Test Files n passed (n)` 与 `Tests …`。`make test-web` 不改（本机照旧全跑），`MK:143` 的说明照实改（不再写“持续集成 web 任务”）。`CI` 的 web 改矩阵：名字 `web (${{ matrix.shard }})`、`fail-fast: false`，四个步骤 `if: matrix.shard == 1`，单测一步 `make test-web-shard WEB_SHARD=${{ matrix.shard }}/${{ strategy.job-total }}`；`:54-58` 的注释续写两个日期：负责人 2026-12-03 批准 C5 (a)，2026-12-05 改定组成，再改须负责人同意。`README.md:70` 写持续集成分两路、本机 `make test-web` 照旧全跑。
- **证明**：
  - **测试集合不变**：`t5-web-partition`：`W` 的 `vitest list --shard=1/2 --json` 与 `--shard=2/2 --json`（不带 `--filesOnly`，走 collect、过分片；这是读源码得的，T5 先核）的文件并集等于 `t2-vitest-files`、两两不交；对照 `t5-ctl-filesonly`：`--filesOnly --shard=1/2` 给出全量，说明为什么不用它（`--filesOnly` 不过分片，re-103 m3）；`list` 不如所读就以两路运行的 `--reporter=json` 核文件，台账写明。`turbo run test --filter='!web' --dry=json` 的 test 任务加 `web#test` 等于 `t2-turbo-test-tasks` 的 test 任务。`L/t5-make-n.sh` 读 `make -n test-web-shard` 的命令：`1/2`、`2/2` 各带自己的 `--shard`，各包那一行只在 `2/2`；`1/1` 带各包与 `--shard=1/1`；空值与 `3/2` 报错。
  - **本机**：`make test-web-shard WEB_SHARD=1/2`、`2/2`（`t5-shard1`、`t5-shard2`）都过；`W` 两路的 Test Files、Tests 之和等于 `t2-unit-full`，各包的数只在第 2 路出现且相等；两路的秒数记下。两路（除去第 1 路的 lint 等）相差过三成，记数、报告主控，不自行挪（R4）。
  - **变异**：（改 `MK`）`t5-mut-no-packages`（去掉各包那一行）、`t5-mut-fixed-shard`（`--shard=$(WEB_SHARD)` 写死为 `1/2`）→ `t5-make-n` 失败；（改 `CI`）`t5-mut-ci-fixed-shard`（单测一步写死 `1/2`）→ `ci-shape` 失败；`t5-mut-web-timeout`（25 → 30）→ `ci-shape` 失败。
  - `ci-shape` 此时全过（`t5-ci-shape`）。

### 2.7 本机单测不走 turbo 的缓存（C3 的一半，M7-M8-07.7；T6）

- **做法**（R5，主控 `PR:31`）：`TJ` 的 `test`、`@nerve/api-client#test`、`web#test` 三个任务都加 `"cache": false`，构建照旧缓存。设计写的是 `web#test`（`D:466`），负责人选定的原文是“本机跑单测不走 turbo 的缓存”，理由（缓存按输入文件重放，日期到期的测试在本机看不出，`D:590`）对每个包的单测都成立。`README.md:70` 写“每次真跑”。
- **证明**（re-103 m5）：RED：基线上 `make test-web` 连跑两次，第二次是重放（`t6-red-replay`：秒数不到一秒，汇总里 test 任务都是缓存；`cp0-test-web` 同样）。GREEN：`turbo run test --dry=json` 里每个 test 任务的定义 `cache` 为 `false`（`t6-dry`，`L/t6-dry.py` 判）；改后连跑两次（`t6-green-1`、`t6-green-2`，`--output-logs=hash-only`），判第二次：每个 test 任务是 “cache bypass”，汇总的 `Cached:` 不含七个 test 任务。变异 `t6-mut-web-cached`（去掉 `web#test` 的 `cache: false`）→ `t6-dry` 失败，且同一变异下连跑两次，第二次 `web#test` 被重放（动态的对照）。本机门禁的 test-web 由此多约两分钟（M7 triageflake 的真跑 116.9 秒），记进 `SR` §6。

### 2.8 golangci-lint 的档案与 Playwright 的依赖（C4，M6-04 的一半、M6-06；T7）

- **做法**（R6；re-103 m6）：
  - 新 `tools/golangci-lint.sha256`：四行 `<sha256>  golangci-lint-2.13.2-<os>-<arch>.tar.gz`（linux-amd64、linux-arm64、darwin-amd64、darwin-arm64），取自发布的 `golangci-lint-2.13.2-checksums.txt`（`gh release download`，只读）；四行都与发布接口给每个资产的 `digest` 对一遍（`gh api repos/golangci/golangci-lint/releases/tags/v2.13.2`，不必下载，`t7-sums`）。
  - `MK` 的 `tools`：已装的版本对就不动（本机的快路，不看档案）；否则档案 `$(BIN_DIR)/golangci-lint-$(V)-<GOHOSTOS>-<GOHOSTARCH>.tar.gz`（平台取 `go env GOHOSTOS GOHOSTARCH`，交叉编译的环境里不会装错）不在就从 GitHub 的发布地址下载；**每次解出程序之前**以上面那一行、用 `shasum -a 256` 核（没有 `shasum` 即报错），不符就删档案、报错退出；核过才解出。下载、核对、解出各打印固定的一行（`t12-ci` 读）。CI 上没有已装的程序，所以每次都走核对的路。不再管道执行 `install.sh`。版本仍只在 `GOLANGCI_LINT_VERSION` 一处；表里没有这个版本与平台的一行即报错。
  - `CI` 第 0 路在 Lint 之前加 `actions/cache@v6`：`path` 用通配 `bin/golangci-lint-*.tar.gz`（版本不在 `CI` 里再出现一次），键 `golangci-lint-${{ runner.os }}-${{ runner.arch }}-${{ hashFiles('tools/golangci-lint.sha256') }}`，`if: matrix.shard == 0`。缓存的是档案而不是程序：命中之后照样核校验和。Actions 的缓存按分支隔离、作业成功才存：分支上的第一次未命中并存下，合入之后 main 的第一次也必是未命中，属预期。
  - Playwright：`CI:130-134` 的注释加 C4 的决定与理由：35 分钟的期限吸收得了（P1a 各次这一步 25–43 秒；M7 慢的几次 738–762 秒、最慢一次约 19 分钟，作业都没有越过期限，`HO8/M6-closeout.md:161`）；再因镜像故障超时，照“环境原因、只重跑一次、记下”，重跑仍不过就停下报告（`HO8/M6-closeout.md:159` 的规则）。
  - 台账的 `gates.sh` 的 lint-go 改用台账的 `BIN_DIR`（T7 核过的档案解出的程序），门禁从此经过“核档案”的路（re-103 m11）。
- **证明**（在台账的临时 `BIN_DIR` 里做，不碰 `bin/`）：`t7-tamper`：档案换成别的文件 → `make tools` 失败、档案被删、没有程序（基线上同一检查照样装上——基线不看档案、经 `install.sh` 另取，`t7-tamper-base` 即 RED）；`t7-fresh`：空目录 → 下载、核、装上、`--version` 为 2.13.2，三行固定的打印都在；`t7-offline`：档案在、`PATH` 前放一个必败的 `curl` → 照样装上。变异 `t7-mut-no-verify`（去掉比较）→ `t7-tamper` 不再失败。分支 CI 1 未命中并存下、分支 CI 2 命中且没有下载、核对的一行在日志里（§2.13）。`make lint-go`（`t7-lint-go`）；`ci-shape` 照过。

### 2.9 vitest 的假时钟钉 `now`（M7-M8-07.7；T8）

- **钉法**（R8）：`W/vitest.config.ts` 的 `test.fakeTimers` 设 `now` 为固定的 2026-12-01T04:00:00Z（`Date.UTC(2026, 11, 1, 4)`；本机东八区与 CI 的 UTC 是同一天）。vitest 4.1.11 不带参数的 `useFakeTimers()` 以配置装，装时 `now: fakeDate, ...this._userConfig`，配置的 `now` 排在后面、盖过机器日期，测试自己给的 `{ now }` 再盖过配置（vitest 的 `test.DNmyFkvJ.js:3292-3305`、`:3469-3477`）。这一处写明了 121 个文件（`draft-faketimers`）的 `now`，以后新加的也一样。
- **钉之前的普查**（re-103 I4 ①；`t8-census`，只读）：钉了之后被改写的不止一种，每种都要看，红不红都写：(a) 先 `setSystemTime` 后 `useFakeTimers()`——拨的时刻被配置盖掉；(b) 已经在假时钟下，再调一次不带参数的 `useFakeTimers()`——原来接着当前的假时刻走，钉了之后跳回配置的时刻（实例：`W/core/components/core/filters/date-filter-modal.test.tsx:8-11` 在 `vi.hoisted` 里装假时钟并拨到 2026-10-30，`:27` 的 `beforeEach` 再装）；(c) 带选项而不带 `now`（今天 `W` 里没有）。名单：含 `setSystemTime` 的 18 个文件，加上同一文件里或经夹具两次装假时钟的（如经 `issueSelectionTab()` 先装的，`W/core/components/core/modals/fake-issue-selection.tsx:13`）；每个写“钉之前、之后各在什么时刻跑”，时刻变了的照原意写自己的 `now`（或把 `setSystemTime` 挪到 `useFakeTimers` 之后），不改断言。
- **守卫** `W/fake-timers.test.ts` 三格（I4 ②）：不带参数从配置的时刻起；带 `{ now }` 用自己的；已装之后再不带参数装一次，回到配置的时刻（把这个行为钉成明文）。可再加一格“带选项不带 `now`”。变异 `t8-mut-no-pin`（去掉配置的 `now`）→ 守卫第一格失败。
- **全量**（`t8-pin-full`）：红的文件就是原来读了机器日期，照普查的写法处理、逐个记台账。
- **代价**（R8）：与交接的“逐个写明”字面不同；假时钟从此与真实时钟脱开，装假时钟之前取的真实时刻与假时钟之差会随日历变大——今天没有找到实例，由 T9 在钉之后的移日期扫查兜住。

### 2.10 web 测试的日期普查与移日期扫查（M7-M8-07.7；T9）

- **普查**（§2.3 的规则与类别；在 T8 之后）：web 的测试里日期字面量 1247 行、282 个文件（`draft-census-r103`）。先定哪些文件碰到真实时钟：台账的记录模块（与下面的位移模块同样注入）在真实的 `Date.now()` 与无参数的 `new Date()` 被调用、且调用栈里有仓库内（非 `node_modules`）的帧时，记下当前的测试文件；全量跑一次（`t9-real-clock`），先以自检核它（`t9-real-clock-self`：一个读真实时钟的探针文件在名单里，一个全在假时钟下的不在）。名单里的文件，日期字面量逐行归类；名单外的文件，它们的行整体归 P 或 V，以这份收据为据。记录模块做不可靠（自检不过，或名单大到失去意义），改为静态：没有假时钟的 95 个文件，加上假时钟不罩住每个测试的文件，逐个读；台账 `Ruling:`。`api-client` 的测试是 `node --test`，读一遍有没有日期，照实记。
- **修**：D、L 照 §2.3 修与证明（`t9-bomb-<名>-red`、`-green`）。
- **移日期扫查**（交接要的 `web/packages/*`，加上 `W`；re-103 m12）：照 M7 triageflake 的做法，台账的位移模块把全局 `Date` 换成从 `TF_SHIFT_TO` 起走的子类。`W` 与 editor 有 `setupFiles`，沿用 M7 的注入（`mutate.py` 在 `vitest.setup.ts` 开头加一行，`CFA/progress.md:45`）；ui、utils、constants、i18n 没有 vitest 配置，用 `NODE_OPTIONS=--import=<台账的模块>`。每个包各自检一次（`t9-shift-self-<包>`：探针读到的年份是位移的年份；不注入时不是），再扫。`W` 与五个包各在 2026-12-31T12:00Z、2028-06-01T12:00Z、2032-01-01T12:00Z 跑一次（`t9-sweep-<包>-<日期>`，18 次）。红的逐个判：日期炸弹即照 §2.3 修；不是炸弹的写理由。
- **`editor-block-menu.test.tsx:145`**：只假 `setTimeout`、`clearTimeout`，rAF 与 `Date` 走真实时间。T9 读清楚为什么（它数的是复制标记的那一个计时器，假 rAF 会把编辑器自己的帧也数进去）并以一次全假的探针核，然后在 `:145` 之前加一行注释写明；或改。台账 `Ruling:`。

### 2.11 Go 的日期炸弹：探针、扫查与修（SRa §7 第 1 条；T10）

- **输入**：T3 的 `L/t3-census.md`。
- **自检**：`mutate.py` 在 `BS/app_test.go` 的 `testConfig` 里 `Env: config.EnvTest,` 之后（恰一处）加 `Clock: config.ClockConfig{Offset: …}`，让业务时钟读作 2032-01-01T12:00:00Z；台账的探针测试起一个应用、读它的业务时钟是 2032 年 → 过；不加时 → 失败（`t10-shift-self`）。
- **先修普查的 D、L**：每一行照 §2.3 证明与修（`t10-bomb-<名>-red`、`-green`、`-count=3` 的 `t10-touched`；`t10-probe-diff-<名>` 贴出探针与真测试只差拨钟的几行）。`auth_test.go:135` 的 PAT 改为相对业务时钟的将来时刻，保留它要的偏移与小数位；`issue_search_test.go:132` 改为相对业务时钟的时刻，证明用“去掉先筛可见”的变异（改 `search_issues.sql`），在拨过 2027-01-01 的钟下修前存活、修后被杀。bootstrap 之外的 D、L 以注入的时钟或拨钟的探针同样做（它们不经应用的位移）。
- **小样**（re-103 I5 ④）：只跑 T3 的 81 个 bootstrap 文件里的顶层测试（`-run` 名单），业务时钟在 2032-01-01（`t10-pilot`）。失败的逐个判：炸弹（普查漏的）、位移的假象（把应用的业务时间与测试的 `time.Now()` 比之类，写 file:line）、别的（先查）。每个败在 `pgtest.Soon` 上的多等 5 秒，记秒数。
- **整包**：小样的失败不过 40 个时，整包在同一位移下跑（`t10-sweep`，`-timeout=45m`；或照切点表分两段、各一张收据）。失败按签名归类（断言的消息与助手）；落在普查文件里的逐个写 file:line 与结论，别的每个签名判一次、举一个代表。
- **停线与 B 案**（I5 ④）：小样的失败过 40 个，或整包里普查之外的签名过 10 个，停下报告主控，写清各签名的数与代表。B 案（主控以 `Ruling:` 定）：整包的扫查不做，扫查只算小样的范围，`SR` §4 写明没有扫整包与原因；普查与 D、L 的修照旧，A10 照 B 案勾。
- **修**：新查到的炸弹同样照 §2.3。

### 2.12 e2e 的日期普查、探针与修（主控 `PR:30`；re-103 I2；T11）

- **普查**（`L/t11-census.md`，只读，可与别的 Task 并行，主控定）：§2.3 的式子命中的每一行（起草时 252 行、39 个文件，含 `E/fixtures` 与 `E/acceptance`；`PR:30` 写的是年中 2026 之后的 151 行、20 个文件，照 `PR:36` 的规则不限年份）逐行归类。已读到的样子：`E/stories/issue/review-boundaries.spec.ts:30`、`:91` 以 `page.clock.setFixedTime` 钉住浏览器（P）；`E/stories/planning/g1-create-cycle-page.spec.ts:123`、`:142-143`、`:213` 与 `g3-change-cycle-page.spec.ts:108` 在真实时钟下以 2031-03 的日期断言 “Upcoming cycle”（D，2031-03 起）；`E/fixtures/planning-lists.ts:162`、`planning-list-pages.ts:102` 以 2025 年的日期造已结束的周期（与真实时钟比，但恒在过去一侧、结果不随时间变，照 §2.3 归 V、不改；普查照样逐行核它们落不落在移动的窗口里）。比的是 nerve 的时钟还是浏览器的时钟，每个 D、L 写明。
- **选中哪些配置**（`t11-configs`）：对默认配置与 13 个 `playwright.*.config.ts` 各跑 `--list`，算出普查里每个文件被哪些配置选中，不凭名字猜。
- **位移**：nerve 一侧以 `mutate.py` 在 `E/fixtures/server.ts` 的 `nerveEnv` 里给测试环境加 `NERVE_CLOCK__OFFSET`（拨钟的世界自己给的位移照样盖过它）；浏览器一侧在探针里用 `page.clock`。先自检（`t11-shift-self`：台账的探针故事读 nerve 写下的时刻、浏览器的 `Date.now()`，各是位移的年份；不注入时不是）。
- **修**：D、L 照 §2.3：探针照抄故事、拨过引爆日 → RED；改为相对日期或拨钟的世界（P1a 的 G2）→ 同一位移与不位移都 GREEN。
- **扫查**：普查列到的文件，在选中它们的配置里、只用 chromium、nerve 拨到 2032-01-01T12:00Z 跑一次（`t11-sweep-<配置>`）。失败的逐个判（炸弹，或位移的假象写 file:line；浏览器没拨，两边对不上的属假象）。失败过 20 个即停下报告主控，B 案同 §2.11。
- **改到的文件**：台账 `L/t11-e2e-files.txt` 列出 T11 改的每个 e2e 文件（没有就是空的），`L/t11-pages.txt` 列出选中它们的配置。每个配置在 T11、检查点 1 与终检各跑一次：chromium 与 firefox 一起、WebKit 单独 `--workers=2`（负责人 2026-11-28 的本机规矩）。`final.sh` 由 T11 改为读 `L/t11-pages.txt` 的配置名单，不再写死八个（名单为空即只跑门禁）。默认套件 `--list` 仍是 605（不加、不删故事；探针不入库）。

### 2.13 分支 CI 与 CI 的记录（M7-M8-11.2–.5、-25.2、.4、.5、.8；分支 CI 1 与 T12，主控）

- **三次分支 CI**（re-103 m10）：分支 CI 1 在 T7 之后（结构的改动第一次在 CI 上跑；矩阵、`if`、`strategy.job-total`、缓存只有 CI 能验；lint 的缓存未命中并存下）；分支 CI 2 在 T11 之后（T12；日期的修第一次上 CI；lint 缓存命中）；分支 CI 3 在检查点 1 之后（T13）。每次推送准确的 HEAD，`sh L/wait-run.sh codex/m8-p1b <全 SHA>`；`L/ci-fetch.sh <标签>`（`gh` 只读）把各作业的 JSON 与日志存进 `L/ci-<标签>/`，打印每个作业的名字、映像（“Image: ubuntu-24.04” 下一行的 `Version:`）、作业与每一步的秒数与结论、bootstrap 一行、分路一行（个数、CPU 数）、web 两路的“web 第 k 路”一行与 vitest 的 Test Files、Tests、第 2 路各包的数、lint 的三行固定打印与缓存的一行。
- **核**：三路“……中的 n 个”之和、web 两路 `W` 的 Test Files 与 Tests 之和、第 2 路各包的数，都等于同一 HEAD 上本机重数的全量（T12 在推送之前重跑 `t2-go-list`、`t5-web-partition`、`t5-make-n`、`t4-partition` 的同样核对，标签 `t12-…`；分支 CI 3 比检查点 1 的 `cp1-…`，re-103 m7）；web (1) 的四步是 success、web (2) 的四步是 skipped；`TestPermissionMatrix` 在 CI 上的墙钟（`L/t12-matrix-wall.py` 读 `-v` 行的时间戳；25.2 的 CI 一半）与它落在哪一路；lint 的缓存：分支 CI 1 未命中、已存，分支 CI 2 命中、没有下载、核对的一行在。
- **`SR` §5 的表**（11.2、11.4、25.4）：每次 CI 一行，每个作业的秒数、关键步骤（server：Generated code、Lint、Test、bootstrap；web (1)：Generated code、Lint、Unit、Unused code、Build；web (2)：Unit；e2e：装浏览器、Build、E2E）与**各自的**映像（P1a 见过同一次运行里 server 与 web 落在不同映像）。
- **判别法**（11.3，`docs/v0/M7-collaboration/reviews/P5b-web-intake-files-embed-review.md:120` 的“比值相近”；re-103 m8）：同一棵树、同一映像的两次，只比不短于 30 秒的步（web 的 Lint、Unit；server 的 Generated code、Lint、Test），它们的比相互之差不到一成五即 runner，只有单测一步变长才是代码；短步只列不判。用于 P1a 的 1256 对 790 秒（Lint 104/63 = 1.65、Unit 1099/676 = 1.63）与本段各次。
- **`SR` §6 的估算**：§9 照三路重算（T4 的切点与桶重、§9 的 M8 增量、慢 runner 的倍数），并以 T12 的实测每桶秒数复算（§2.5）；web 两路加上 P4 的单测（vitest 的分片按文件路径的 sha1 排序切段，加一个文件会让边界上的文件换路，跨段比两路的秒数时要想到，re-103 o3）；e2e 每片照 §9（P2 每片约 +20 秒、P3 约 +10 秒、P4–P6 第 2 片 +70–100 秒）加 P1a 的 29 秒，最坏一片约 1213 + 159 = 1372 秒（35 分钟的 65%），把 1213 秒当快映像再 × 1.30 约 1784 秒（85%）——照负责人 2026-12-05 的决定等 P4 的分支 CI 再定；`SRa` §7 第 2 条（e2e 两片不均）照新的数写：47307054481 上 e2e (1) 1154 秒、e2e (2) 899 秒，方向与 P1a 之前相反，不均主要是 runner（re-103 m13）；25.8 的并列（P8 检查点 1 的 968.5、P8 最终分支 915.4、P8 main 746.9、修复分支 888.7 与 736.9、P1a 的 927.9、751.9、774.5、746.2 与本段的三路），25.5 的比较（本段各次分支 CI 的各路离期限都比 P1a 的两路远）。
- **报告线**：任一作业越过各自期限的八成，先报告主控（由主控照 11.2、11.4 的规则报负责人）。

### 2.14 分支保护、处理结果、阶段记录与检查点 1（C2，P6-3 与 16 行；T13，主控）

- **C2**：主控已请负责人在仓库设置里只禁止对 `main` 强推与删除、不设必须检查，并建议用规则集（re-103 o4：`rules/branches/main` 对只读令牌可见，`deletion` 与 `non_fast_forward` 两条能直接核；经典保护的那两项只在 403 的接口里）。T13 以只读的 `gh api` 核（`t13-branch-protection`，同 `draft-branch-protection` 的四个请求）：规则集应有 `deletion` 与 `non_fast_forward`、没有 `required_status_checks`；用的是经典保护则应为 `protected: true` 且 `required_status_checks` 为空、`enforcement_level: off`。令牌读不到的（`branches/main/protection` 403）写“负责人 <日期> 告知主控已设，令牌可见的是 …”，不写成核实过的事实。设置还没改：P6-3 的关闭理由是“不设必须检查”这个决定本身，等不等设置由主控定；不等就写“决定已定、设置待负责人（主控已请）”。
- **处理结果**：16 行各在原条之下加“**处理结果（M8/P1b）：**”（R12），写做法、证据（`SR` 的节、收据、提交）与“本段关闭”或“继续（去处）”，`status` 不改（收尾关）；M7-M8-25 的“负责人的决定写在本条下”（25.3）写 §15 C1 (a) 与日期；M6-M8-04 写 lint 一半关闭、余量一半继续；M7-M8-11 加一句 47315205446 的 1256 秒（83.7%，慢 runner，主控已报）、web 的组成（负责人 2026-12-05）与 11.5 的决定（等 P4 的分支 CI）；07.7 写明以配置一处代替“逐个写明”、钉法改写的三种情形（§2.9）与三处日期普查的规则和期限（§2.3）。
- **`SR` §1–§8**；**检查点 1**：`L/t11-pages.txt` 为空则 `sh L/gates.sh cp1`，否则 `sh L/final.sh cp1`（门禁加名单里的配置）；`cp1-default-list` 605；`cp1-ci-shape`；`cp1-e2e-scope`（`git diff --name-only 8b82bb37.. -- e2e` 恰等于 `L/t11-e2e-files.txt`，没有就是空）；重跑 `t4-partition`、`t5-web-partition`、`t5-make-n` 的核对（`cp1-…`）；推送，分支 CI 3，记进 `SR` §5。

### 2.15 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项；T4 之后 test 一项跑三路；T7 之后 lint-go 用台账的 `BIN_DIR`。页面配置只在 T11 改了 e2e 文件时跑，跑的是选中它们的配置（`final.sh` 读 `L/t11-pages.txt`）；产品代码不改，默认套件在门禁的 build+e2e 里照跑（R11）。
- **检查点与 CI**：0（T2 之后，主控，两路）；分支 CI 1（T7 之后，主控）；分支 CI 2（T11 之后，T12）；1（T13）与分支 CI 3；终检同检查点 1（`fin-…`，含 `fin-e2e-scope`），之后最终分支 CI、`--no-ff` 合并、main CI（lint 缓存未命中属预期）。
- **默认套件**：605 条不变；单测多一个文件（`W/fake-timers.test.ts`）与 T8–T11 修的测试。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；别的红先查根因。CI 上 Playwright 的安装因镜像故障超时，照 M6-M8-06 只重跑一次。

## 3. 局部裁定

- **R1** 三路的切点由量得的桶重定，不沿用单个 `p0` 的式子（§2.5）：p0=46 时第 0 路一点没减，与 `D:464` 不合；切点表加自检，矩阵与表走散即红。目标取在估到 P8、慢 runner 的数上，T12 以 CI 的实测复算。
- **R2** bootstrap 的 `go test` 带 `-v`（§2.5）：25.2 要在 CI 上量 `TestPermissionMatrix` 的墙钟，Go 报告的父测试时长不含并行子测试，只有带时间戳的 `-v` 行量得到；各段也看得到慢测试。代价：日志每路多一两万行（两路时的第 1 路带 `-v` 是 22,234 行、2.3 MB，其中矩阵约 14.8 千行；三路合计估四五万行），用时不变（647.7 对 634–648 秒），失败按 `--- FAIL` 搜；多出的 `t.Log` 扫过没有敏感值（re-103 o1）。另一条路是在分支上临时加一步只为量——那是入库的探针，不取。主控告知负责人（§7）。
- **R3** web 的组成由负责人 2026-12-05 定（§2.6）：单测对半分进两个作业，检查与构建在第一个、各包的单测在第二个；照 `D:593` 的字面拆，单测作业在慢 runner 上约 77–78%，P4 之前就到线。runner 时间与字面拆法相当（各装一次依赖，第 2 路多一次各包的构建）。设计 `D:465`、`:593` 由 T1 行内记下。
- **R4** 各包的单测在第 2 个作业是负责人定的组成（§2.6）：T5 量两路的秒数，相差过三成记数、报告主控，不自行挪；换路须负责人。
- **R5** turbo 的三个 test 任务都不缓存（§2.7）：主控 2026-12-05 裁定（`PR:31`），照负责人的原话“本机跑单测不走 turbo 的缓存”；设计的 `web#test` 是那时唯一出过事的一个。代价：本机门禁多约两分钟。
- **R6** golangci-lint 缓存档案、每次解出之前核校验和（§2.8）：缓存程序则命中之后无从核（发布的校验和是档案的）；不再管道执行远端脚本。四种平台都钉、都对过发布接口的 `digest`，本机（darwin-arm64）与 CI（linux-amd64）走同一条路。
- **R7** Playwright 依赖维持在线安装（§2.8）：负责人的 C4；理由写在 `CI` 的注释与 M6-M8-06。
- **R8** 假时钟在 `W` 的 vitest 配置里钉 `now`，钉之前普查被改写的三种情形，守卫三格（§2.9）：交接写“凡是 `useFakeTimers()` 而测试数据含绝对日期的写明 `now`”，逐个写是 121 个文件，且以后新加的照样会漏；一处配置写明，个别需要别的时刻的测试自己给。代价：与交接的“逐个写明”字面不同；假时钟与真实时钟脱开，混用两者的由钉之后的移日期扫查兜（T9 在 T8 之后）。
- **R9** 日期的规则与期限（§2.3，主控 2026-12-05）：与真实时钟比较、结果会随真实时间变的写死日期一律改为相对时钟，不论远近，一直停在过去一侧的不改（判据 `PR:42`）；三处的普查是全量、扫查是兜底，扫查的期限同为 2032-01-01；不往 v0 之后的清单登记日期。代价：普查与修的量变大（Go 的 bootstrap 223 行、之外有入口的约 38 个文件，e2e 252 行，web 先以记录模块缩小名单），已拆成 T3、T8–T11。
- **R10** e2e 的日期在本段（§2.12，主控 `PR:30`）：会让默认 CI 失败的日期炸弹属发布必需。nerve 以测试环境的 `NERVE_CLOCK__OFFSET` 位移（经 `mutate.py`，不入库），浏览器以探针里的 `page.clock`；扫查只跑普查列到的文件、只用 chromium（日期的规则与引擎无关）。
- **R11** 页面配置只在 e2e 有改动时跑（§2.12、§2.15）：产品代码不改，默认套件在门禁里照跑；T11 改到的每个文件，选中它的每个配置在 T11、检查点 1 与终检各跑一次；`cp1-e2e-scope`、`fin-e2e-scope` 守着“只改普查点名的文件”。
- **R12** 处理结果标“（M8/P1b）”：P1a 用了“（M8/P1）”，P1a、P1b 共用 phase，分开标免得混；拆开的段历来带字母（`（M6/P7a）`、`（M7/P5b）` 等，re-103 o2）。
- **R13** C2 只读核对，读不到的不写成事实（§2.14）；建议负责人用规则集，令牌才核得全。
- **R14** 证据的写法同 P1a：`run-check.py` 的收据、`mutate.py` 的变异（`restored=yes`）、探针不入库；CI 结构没有“测试先行”，以“改动前后同一树的测试集合不变”、`ci-shape` 与分支 CI 的作业表代替，见 plan 的“性质与变异”。
- **R15** Go 的扫查先做小样，过线即停、有 B 案（§2.11）：位移之后会红的多半是测试自己用真实时刻造数据的（bootstrap 有 150 个测试文件用 `time.Now()`、192 行以 SQL 的 `now()` 写数据），量不小；整包还会撞期限。小样几分钟就给出假象的多少，再定整包跑不跑。

## 4. 验收标准

- [x] A1 P1a 的回填七项与设计 `:448`、`:465`、`:513`、`:593` 照 §2.1（`:465`、`:593` 记负责人 2026-12-05 的改定，行号不动）；`SR` 骨架；`doc-links`、`keywords` 过。（出处：`796a739c`（P1b 的 T1）与主控 `8c790861`（spec `:78` 的一句）；`SR` §8 的 T1、§3 的 T1；`t1-doc-links` 0 断链、`t1-keywords` 无命中；P1a 的归档 `t1-p1a-archive-verify`）
- [x] A2 `t2-boot-json` 的桶重与 `TestPermissionMatrix` 的本机墙钟、四个测试集合的基线、CI 基线的三处出处在台账；检查点 0 七项全 0。（出处：T2 无提交，台账 `L/t2-*`：桶重 `t2-boot-json`、`t2-weights-2`（787 个顶层测试；`TestPermissionMatrix` 桶 46、本机墙钟 33.034 秒）；四个测试集合 `t2-go-list` 787、`t2-vitest-files` 662、`t2-turbo-test-tasks` 14（有命令的 7 个）、`t2-unit-full-force`；CI 基线的出处 `t2-ci-baseline-2`、`t2-ci-46443794839`；检查点 0 `gates.sh cp0` @ `8c790861` 八张收据全 0（`SR` §5 第一行））
- [x] A3 Go 的普查照 §2.3 的式子是全量：bootstrap 的每一行、之外有入口的文件的每一行各有类与理由，没有入口的文件各有核过的入口；D、L 各写日子、经哪一处与打算的证明；数与 `draft-census-r103` 相符或写明差在哪。（出处：`SR` §4.1 的 Go：`t3-entries`、`t3-census`（`L/t3-census.md`，数与 `draft-census-r103` 相同）：bootstrap 223 行、之外碰到入口的 259 行逐行有类与理由，不碰入口的 121 个文件各写核过的入口；`t3-census-check` 核逐行恰归一类，变异 `t3-mut-census-row` 被抓住；D 23、L 1 都在 bootstrap，各写日子、经哪一处与证明（§4.1 的表））
- [x] A4 `GS` 是一张有自检的切点表，三路的并集等于全集、两两不交（前后各一次），对照与四个变异各被抓住；`CI` 矩阵 `[0, 1, 2]`；切点的计算（并行子测试用 CI 的墙钟、目标取在估到 P8 的慢 runner 上）与估计在 `SR`；本机三路全过、三路各不超过 `cp0` 的第 1 路。（出处：`c34115d6`；`SR` §3 的 T4（切点的定法、估到 P8 的 66.0%）、§4.2 的 T4 三行：`t4-partition-after` 200 + 272 + 315 = 787、相交 0（前 `t4-partition-before`），变异 `t4-mut-gap`、`t4-mut-overlap`、`t4-mut-cuts-order`、`t4-mut-no-count-check` 各被抓住，对照 `t4-ctl-shards-mismatch-2`，矩阵 `[0, 1, 2]`（`t4-ci-shape`）；本机三路 `t4-shard0`/`1`/`2` 全过，bootstrap 256.4 / 416.8 / 458.7 秒，各不超过 `cp0` 第 1 路的 649.9；§6.1 的估计与 T12 的复算）
- [x] A5 web 矩阵 `[1, 2]`，组成照负责人 2026-12-05；`W` 的文件与 test 任务按路分开、合起来不变；`make -n` 的五格（含 `1/1`、空值、`3/2`）；`ci-shape` 核四步的 `if` 与单测一步的分片串；四个变异；本机两路全过、数之和等于全量。（出处：`a505563c`；组成照负责人 2026-12-05（`SR` §3）；§4.2 的 T5 一行：`t5-make-n`（五格；基线 `t5-make-n-base` 都不合）、`t5-ci-shape`（四步的 `if` 与分片串）、`t5-web-partition`（331 + 331 = 662，相交 0）、`t5-run-partition-2`（两路实跑的文件与 list 相同），四个变异 `t5-mut-no-packages`、`-fixed-shard`、`-no-plus`、`-no-range` 与 CI 的 `t5-mut-ci-fixed-shard`、`-ci-extra-if`、`-web-timeout` 各被抓住；本机两路 `t5-shard1` 52.1、`t5-shard2` 63.0 秒）
- [x] A6 三个 test 任务 `cache: false`；基线上的重放（RED），改后连跑两次、第二次 test 任务都没有重放（GREEN）；变异在静态与动态两处都被抓住。（出处：`dfa976de`、`91b3a7f3`；与本条的出入：今天是一个通用的 `test` 任务带 `"cache": false`、管全部 14 个 test 任务，主控裁定删掉不再起作用的配置（`SR` §3 的 T6）；§4.2 的 T6 一行：RED `t6-red-replay`（16/16 缓存）、`t6-dry-base`，GREEN `t6-green-1`–`-3`（七个 test 任务都 bypass）、`t6-dry`、`t6-green-judge-2`；变异 `t6-mut-web-cached-2` 在静态的 `t6-dry` 被抓住，`t6-mut-web-cached-replay-2` 与 `t6-mut-judge-2` 在动态一处被抓住）
- [x] A7 `tools/golangci-lint.sha256` 四行有出处、对过 `digest`；`make tools` 在每次解出之前核档案，篡改、离线、全新三格与变异，三行固定的打印；`CI` 第 0 路缓存档案（通配的路径）；分支 CI 先未命中、后命中；门禁的 lint-go 经台账的 `BIN_DIR`；Playwright 的理由在 `CI` 的注释。（出处：`62052a06`、`4938d12c`；`SR` §3 的 T7、§4.2 的 T7 两行：`t7-sums`（四行对过 checksums.txt 与 `digest`），篡改、离线、全新三格 `t7-tamper`（基线 `t7-tamper-base` 篡改的照样装上）、`t7-offline`、`t7-fresh-2`，变异 `t7-mut-sums`、`-no-verify`、`-always-download`、`-goos` 各被抓住，自愈 `t7-heal-*` 与 `t7-mut-no-heal` 等；`CI` 第 0 路缓存档案（`t7-ci-shape-2`）；分支 CI 1 未命中、分支 CI 2 命中（§5 的“核”），合入之后 main 的第一次未命中、存下（§9 第 7 条）；门禁的 lint-go 经台账的 `BIN_DIR`（`t7-lint-go`，§6.6）；Playwright 的理由在 `CI:157-159`（§8 的 T7））
- [x] A8 `W` 的假时钟从配置的时刻起；钉之前的普查给每个文件写了钉前、钉后的时刻，变了的照原意写了 `now`；守卫三格与变异；全量过。（出处：`1a85fbcf`；`SR` §4.1 的 web（T8）：钉之前的普查 `t8-census-2`（5671 次装、477 个文件，起点逐个相符），时刻变了的只有 `date-filter-modal.test.tsx:27`、照原意写了 `now`（`t8-date-filter-modal`），钉之后 `t8-census-record-pinned`；§4.2 的 T8 一行：守卫 `t8-red-guard`（3 败 1 过）→ `t8-green-guard`，变异 `t8-mut-no-pin` → 守卫第一格；全量 `t8-pin-full`（663 / 7298）。守卫比本条多一格“带选项不带 `now`”，共四格（§3 的 T8））
- [x] A9 web 的普查（记录模块自检在先，或静态的 B 案）每个 D、L 有结论并修了、有 RED/GREEN；六处在三个日期（最远 2032-01-01）的扫查全过（每个包的位移自检在先）；`editor-block-menu.test.tsx:145` 有注释或改了。（出处：`4d9e8097`；`SR` §4.1 的 web（T9）：记录模块的自检 `t9-real-clock-self-*` 在先（不注入的对照 `t9-ctl-real-clock-self-web`、`-utils` 败）；普查 `t9-census`、`t9-census-lines`，D 0、L 0；六处的位移自检 `t9-shift-self-*`（对照 `t9-ctl-shift-self-*` 败），2026-12-31、2028-06-01、2032-01-01 各一次，18 次 `t9-sweep-*` 全过；`editor-block-menu.test.tsx:145` 前一行注释（§3 的 T9，`t9-block-menu-allfake-file`））
- [x] A10 Go：普查的每个 D、L 有结论并修了（`auth_test.go:135`、`issue_search_test.go:132` 在内），D 有 RED/GREEN、L 有变异的存活与被杀；位移的自检在先；小样与整包的扫查（或主控定的 B 案）在 2032-01-01，每个失败或签名有结论。（出处：`3c6977a6`；`SR` §4.1 的 Go 表：D 23 行、L 1 行、12 个文件都修了，含 `auth_test.go:135`（`t10-bomb-pat-red` → `t10-bomb-pat-green`，对照 `t10-ctl-pat-before`）与 `issue_search_test.go:132`（L：变异修前存活 `t10-l-search-before`、修后被杀 `t10-l-search-after`，`t10-l-search-ctl-now`）；位移的自检 `t10-shift-self` 在先（对照 `t10-ctl-shift-self` 败），不位移 `t10-touched` 48/48；小样 `t10-pilot`（153 个测试，6 个失败都是位移的假象，0 个炸弹）；整包 `t10-sweep` 照主控的 B 案只作参考（§3 的 T10））
- [x] A11 e2e：普查每行有类；每个 D、L 有结论并修了、有 RED/GREEN；位移的自检在先；普查列到的文件在 2032-01-01 的扫查全过；改到的文件恰是 `L/t11-e2e-files.txt`，选中它们的每个配置在 T11、检查点 1 与终检三种引擎都过；默认套件 605。（出处：`79dd8ff9`、`ae6c4f77`、`b5f2ceac`、`d49c4562`，T11c 的 `19ee372b`、`4dbde9c5`；`SR` §4.1 的 e2e：普查 `t11-census`（252 行、39 个文件，变异 `t11-mut-census-row` 被抓住），D 97 行、15 个文件按三种钟各有 `t11a-red-*`、`t11a-ctl-*` 与 `t11a-green-*`；位移的自检 `t11-shift-self`、`t11a-shift-self-3` 等在先（对照败）；T11b 的扫查（`t11b-shift-self` 在先）18 次失败都是位移的假象；改到的文件恰是 `L/t11-e2e-files.txt` 的 17 个（`cp1-e2e-scope`；主控放宽的两处见 §3 的 T11），之后到合并没有再改（P2a 的 `t1-e2e-since-cp1`）；页面配置：T11a 的 `t11a-pages-*` 查出 m4-cleanup 的 WebKit 与 m4-detail 的 firefox 各一例故事竞态，T11c 修后 `t11c-m4-cleanup-webkit`、`t11c-m4-detail-firefox` 过，检查点 1（`cp1-m4-*`、`cp1-m6-pages*`）与终检（`fin-m4-*`、`fin-m6-pages*`，§9 第 4 条）三种引擎都过；默认套件 605：`t11a-default-list`、`cp1-default-list`、`fin-build-e2e` 605 passed）
- [x] A12 `ci-shape` 在终稿上过：期限、e2e 的片数、`GO_TEST_TIMEOUT` 都没变，web 的四步与两处分片串照 §2.5。（出处：`t7-ci-shape-2`（35 项，不合 0）、检查点 1 的 `cp1-ci-shape`；修复轮只改 `CI` 的注释，`fx-ci-shape` 仍是 35 项、不合 0（`SR` §9 第 2 条）；§4.2 的“CI 的期限、片数与分片串”一行；§1 的“期限一个不改”）
- [x] A13 三次分支 CI 全绿：三路 server、两个 web、两片 e2e 各按映像记数；三路的个数之和、web 两路的文件数与测试数之和与同一 HEAD 上本机的相符；web (2) 的四步 skipped；`TestPermissionMatrix` 在 CI 上的墙钟与 CPU 数；lint 缓存先未命中、后命中；`SR` §5 的表、判别法、§6 的估算（含实测的复算）与 25.8 的并列。（出处：`SR` §5：分支 CI 1 47443045049、2 47503987669、3 47530062579 都 attempt 1 全绿，作业表按映像记（`ci1-fetch-2`、`ci2-fetch`、`ci3-fetch`）；“核”：三路 200 + 272 + 315 = 787、web 两路的文件数与测试数等于同一 HEAD 上本机的（`t12-partition`、`t12-web-partition`、`cp1-partition`、`cp1-web-partition`），web (2) 四步 skipped，`TestPermissionMatrix` 的墙钟 105.2 / 107.0 / 183.2 秒、4 个 CPU（`ci1-matrix-wall-2`、`ci2-matrix-wall`、`ci3-matrix-wall`），lint 缓存分支 CI 1 未命中、2 命中；判别法与 CI 2 → 3 的同树一对；§6.1 的估算与实测复算（`t12-buckets-3`）、§6.4 的 25.8 并列；之后的最终分支 CI 47538861385 与 main CI 47542302914 也全绿（§5 的表、§9 第 5、7 条））
- [x] A14 分支保护照 §2.14 核对（或写明待负责人与主控的决定）；16 行都有“处理结果（M8/P1b）”；`README.md:31`、`:70` 与 `MK:143` 的说明照实；检查点 1、终检与之后的分支 CI 全绿；`SR` §1–§9 写全。（出处：分支保护 `t13-branch-protection`（截至 2026-12-05 未设，§3 的 T13），合并之前再核仍未设，照 §7 第 10 条转 P8、P6-3 不关（§9 第 5 条）；16 行的“处理结果（M8/P1b）”在 `fa167a6c`（§2），修复轮 `0d1bedd4` 带上分支 CI 3；`README.md:31`（`c34115d6`）、`:70`（`a505563c`、`dfa976de`）与 `MK:143` 的 `test-web` 说明（`a505563c`，§8）；检查点 1 `final.sh cp1` @ `fa167a6c` 全合（§5），终检 `final.sh fin` @ `0d1bedd4` 全合（§9 第 4 条），之后的分支 CI 3、最终分支 CI 与 main CI 全绿（§5、§9）；`SR` §1–§9 写全（§9 第 3–8 条由 P2a 的 T1 回填））

## 5. 交接与后续责任

- **给 P2–P8**：每段的阶段记录照 `SR` §5 的表记各作业、各步与各自的映像（11.2、11.4、25.4）；新测试落哪一路由名字的桶与 `GS` 的切点表定，不靠改名调路（`R03:138`）。P2c 的投递全链与重试测试在 CI 的 `-v` 日志里有各自的墙钟，加完照 `SR` §6 的算法更新估计。新写的测试照 §2.3 的规则，不写与真实时钟比较的死日期。
- **给 P4**：web 两路各自的单测余量（`SR` §6），单测在慢 runner 上越过八成先报告负责人（11.2）；各包的单测换路须负责人。e2e 两片的余量：负责人 2026-12-05 定，P4 的分支 CI 之后主控按实测（各片、按映像）报负责人，越线即报告；`SR` §6 交来两片不均的新数（`SRa` §7 第 2 条）。
- **给 P7a**：`tools/golangci-lint.sha256` 与 `tools` 目标是工具校验的样子（`D:457`、M0 K1）；Actions 按 SHA 固定不在本段。
- **给 P8**：余量的验收（`D:377`）照 `SR` §5 的表与 §6 的算法：三路 server、两个 web、两片 e2e 各按映像，以慢映像的最坏值比各自的期限。分支保护若在 T13 时还没改，P8 前由主控再核一次。
- **收尾**：继续的行（M6-04 的余量一半、11.2、11.4、11.5、25.1、25.3、25.4）在 P8 与收尾的三次 CI 之后以指针关闭。

## 6. 与 Plane 的差异

没有产品行为的变化。CI、构建与测试的配置不在差异清单里。

## 7. 给负责人

**负责人已定**：
- 2026-12-03 的 §15 C1–C5（`D:583-595`）。
- 2026-12-05（`PR:27-29`）：web 的组成——单测对半分进两个作业，生成物检查、lint、knip、构建在第一个，各包的单测在第二个，各 25 分钟、不改期限（R3；以后换路须负责人）；e2e 两片的余量（11.5）——等 P4 的分支 CI 之后按实测再定，越线即报告（§5）。

**主控已裁定**（2026-12-05）：e2e 的日期普查进 P1b（`PR:30`，§2.12）；三个 turbo test 任务都不缓存（`PR:31`，R5）；日期的一条规则与 2032-01-01 的期限，不往 v0 之后登记（`PR:36`，§2.3）。

**告知负责人**（主控，`PR:37`）：
- **bootstrap 的日志带 `-v`**（R2）：CI 上 server 三路的日志各多一两万行，不改期限与结构。
- **分支保护**（C2）：2026-12-05 仍未设；建议用规则集，令牌才核得全（re-103 o4）。

**有条件才要负责人**：
- **切点**：估到 P8 任一路过七成五，照 §2.5 停下报告（第三路可能不够）。
- **web 两路**：T5 量出两路相差过三成，记数、报告；换路须负责人（R4）。
- **本段的 CI**：任一作业越过各自期限的八成，主控照 11.2、11.4 报告。
