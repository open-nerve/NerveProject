# M8 / P1b plan：CI 结构

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a T1 的裁定；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`（T1 改写）。状态：已完成（2026-12-05：合并 `4cb84640`（`--no-ff`），main CI 47542302914 attempt 1 全绿；15 个 Task，T11 照超限的拆法分为 T11a、T11b，T11a 的页面配置查出的两处故事竞态另加 T11c，见[阶段记录](../reviews/P1b-ci-structure-review.md) §1、§3、§9；逐 Task 的审查由主控读收据与 diff；步骤不勾，同 P1a）。起草（2026-12-04）；预检 [re-103](../../../reviews/re-103-M8P1b预检.md)（2026-12-05，修正后可执行）的修正已改入（2026-12-05），Task 重新编号为 T1–T13。

**Goal：** 照负责人 2026-12-03 的 §15 C1–C5 与 2026-12-05 的两项决定改 CI 的结构——server 三路、web 两个作业（单测对半分）、本机单测不缓存、golangci-lint 的档案按版本与校验和缓存、Playwright 维持在线安装、分支保护只读核对——照主控 2026-12-05 的一条规则做完 vitest、Go 与 e2e 的日期普查与修，16 行交接各有处理结果，P1a 的文档回填完。

**Architecture：** 只动 CI 与构建的配置（`.github/workflows/ci.yml`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、新 `tools/golangci-lint.sha256`）、测试（假时钟的配置与守卫、日期的修）与文档；`e2e/` 只动 T11 的普查点名的文件。CI 结构的改动没有“测试先行”：以“改动前后同一树的测试集合不变”（Go 的顶层名、vitest 的文件、turbo 的 test 任务）、`L/ci-shape.py`（期限、片数与分片串只改批准的）与分支 CI 的作业表代替，每个核对有能让它失败的变异；日期的修照测试先行（拨过引爆日 RED、修后 GREEN；L 类以变异证明）。不加接口、表、迁移、依赖与产品行为。

**Tech Stack：** 既有 GitHub Actions（`actions/cache@v6`）、GNU Make 3.81 兼容的 `Makefile`、bash、turbo 2.10、vitest 4.1.11、Playwright、Go 1.27、golangci-lint 2.13.2、PyYAML（台账的 `ci-shape.py`）。不加依赖。

**Spec：** [P1b spec](../specs/P1b-ci-structure.md)（§2 是合同，§2.3 是三处共用的日期规则，§3 的 R1–R15 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §9、§12、§15 C。缩写同 spec（`D`、`HO8`、`BS`、`W`、`E`、`CI`、`GS`、`MK`、`TJ`、`R03`、`L`、`PR`、`SR`、`SRa`、`PA`、`CFA`）。台账 `L` = `.superpowers/sdd/M8-P1b-ci-structure/`；worktree `/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p1b`，分支 `codex/m8-p1b`，基线 main `8b82bb37`（T1 以 `git rev-parse` 取全 SHA）。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:443`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“拆开的段共用一个号：P1a、P1b 都是 `M8/P1`”。
- P1b 的边界（`:448`）：“CI 结构，照 §15 C 的决定（下文）：加第三路 server 作业（C1）；请负责人在仓库设置里只禁止对 `main` 强推与删除、不设必须检查，P6-3 写明理由关闭（C2）；turbo 的 `web#test` 不缓存与日期炸弹的扫查（C3）；golangci-lint 按锁定版本与校验和缓存、Playwright 依赖维持在线安装并写明理由（C4）；web 作业拆成两个（C5）；M7-M8-25.2 的矩阵墙钟”；验证：“改动后的一次分支 CI 全绿，三路 server 与两个 web 作业按映像记数；余量的验收在 P8 与收尾（§9）”。
- 第三路（`:464`）：“`tools/go-test-shard.sh` 按哈希分三路（第 0 路仍少分，它另跑 lint 与别的包），矩阵 `[0, 1, 2]`，期限不变，e2e 的 `needs` 不变；`TestPermissionMatrix` 的桶照 M7-M8-25.2 量墙钟；§9 的估算照三路的分法重算，写进阶段记录。”
- 负责人的选定（`:583`、`:589`、`:590`、`:591`、`:593`）：C1 (a)“加第三路 server 作业……不改期限”；C2“只禁止对 `main` 强推与删除，不设必须通过的检查”；C3“不缓存（`cache: false`），本机跑单测不走 turbo 的缓存”；C4“golangci-lint 的程序按锁定的版本缓存，带校验和……Playwright 的系统依赖维持在线安装并写明理由”；C5 (a)“拆成两个作业，不改期限……各 25 分钟，e2e 的 `needs` 加上新的那个”。
- 余量（`:377`）：“在 P1 结束时量没有意义：那时 Webhook 的测试还没加。每段的阶段记录照 M7 的写法记各作业与三步的秒数和 runner 映像”。
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人 2026-12-05 的决定**（逐字，`PR:28-29`）：“R3 web 拆法：单测对半分进两个作业（生成物检查、lint、knip、构建在第一个，各包的单测在第二个），各 25 分钟、不改期限；不照 §15 C5 (a) 字面的‘一个跑检查与构建、一个跑单测’。”“Q1 e2e 余量：等 P4 的分支 CI 之后按实测再定，越线即报告”。各包的单测换到别的作业须负责人。

**主控 2026-12-05 的裁定**（逐字，`PR:30`、`:31`、`:36`）：“Q-M1 e2e 的日期普查进 P1b……查到炸弹照 RED/GREEN 修，改到的 e2e 文件所在的页面配置在检查点与终检里照跑，R11 的‘e2e 不变’守卫相应收窄”；“R5 三个 turbo test 任务都不缓存”；“一条规则管三处（vitest、bootstrap、e2e）：测试里与真实时钟比较的写死日期一律改为相对时钟（包括 auth_test.go:135 的 2030-01-01 PAT），不论远近；三处的拨钟扫查用同一个期限 2032-01-01；不往 v0 之后的清单登记日期”。

**负责人的规矩**（主控的简报）：改 CI 的预算、期限或作业结构，只限 C1–C5 与负责人 2026-12-05 的决定；其余写成 spec §7 的问题，不自行定。合并用 `--no-ff`。一次只跑一套会起容器的检查。

**硬规则**（`R03` §3，`:37-61`）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，不动 Docker Desktop、开发库与别的项目或会话的容器，自己起的临时容器用可识别的名字、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；不用 `stash`、`clean`、`reset --hard`、`checkout`/`restore` 文件、强推，还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`。另（主控的简报，`L/spec-brief.md:41`）：`gh` 只做只读的调用；推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：每个结构改动先在基线上跑它的核对、留 RED（`t4-ci-shape-base`、`t5-make-n-base`、`t6-red-replay`、`t7-tamper-base`、`t8-red-guard`），再改，再 GREEN；“测试集合不变”的核对前后各一次；每个核对至少一个能让它失败的变异（下表，写明改哪个文件），只有竞态杀得死的不算。日期的修照 spec §2.3：D 类拨过引爆日修前 RED、修后同一位移与不位移都 GREEN；L 类以变异去掉产品的保证，修前存活、修后被杀；扫查与探针都先自检位移确实到达。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`ci1-…`–`ci3-…`、`cp0-…`、`cp1-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`；`git diff` 一类用 `--quiet`。台账的行照 P1a：`Task N: Step k RED/GREEN — <标签> exit <码>（…）`、`Task N: 变异 — …，restored=yes`、`Task N: 对照 — …`、`Task N: Ruling: <决定> — <理由> — 代价：<代价>`、`Task N: complete (commits <first>..<last>, tests: <summary>)`。
- **探针不入库**：位移模块、记录模块、自检的临时测试与故事、Go 的 `zz_probe_*_test.go` 都在 `L/probes/`，拷进去跑、跑完删；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
- **回归的边界**：既有断言不改。允许的改动：T8 给测试写自己的 `now`、把 `setSystemTime` 挪到 `useFakeTimers` 之后；T9–T11 把与真实时钟比较的死日期改为相对时钟的时刻或钉住的时钟（断言的数据与结论不变，时刻的来源变）；`editor-block-menu.test.tsx:145` 前加一行注释。`e2e/` 只改 T11 的普查点名的文件，不加、不删故事。别的断言要变，先停下报告。改到的文件超过 400 行时只做净行数不增的改动，要增先拆（纯搬移、单独提交）。
- **CI 的改动**：只限 C1–C5 与负责人 2026-12-05 的组成；终稿上 `ci-shape` 全过（期限、e2e 的片数、`GO_TEST_TIMEOUT`、并发组都不变，web 的四步与两处分片串照 spec §2.5）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；别的红先查根因，不重跑了事。
- **近的先报**：普查查到引爆或失效在 2027-02-01 之前的，当即报告主控（spec §2.3）。
- **提交**：详细中文，前缀 `ci/build/test/docs/refactor(M8/P1)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。

## Review Focus

1. **测试集合不变，CI 上两路各跑各的一半**（T4、T5、T12）：三路的并集是 bootstrap 的全部顶层名、两两不交；`GS` 的 `-run` 恰好选中分到的；web 两路的文件合起来是 `W` 的全部、各包的单测恰在最后一路。钉：`t4-partition-before`、`-after`，`t5-web-partition`，`t5-make-n`，变异；`ci-shape` 核两处分片串；分支 CI 以日志里的个数、文件数与测试数之和复核，web (2) 的四步是 skipped（re-103 I3）。
2. **期限与片数只改批准的**（T4、T5、T7）：钉 `ci-shape` 在基线上 RED（server 与 web 的矩阵与步）、终稿上 GREEN，变异 `t4-mut-ci-timeout`、`t5-mut-web-timeout`、`t5-mut-ci-fixed-shard` 被抓住。
3. **切点不按 Go 报告的父测试时长算**（T2、T4、T12）：`TestPermissionMatrix` 报告 2 秒、实际约 85 秒（`R03:138`）。钉：`t2-weights` 取 run 到 pass 事件的墙钟，带并行子测试的用 CI 的墙钟；目标取在估到 P8 的慢 runner 上；T12 以 CI 的 `-v` 时间戳复算。
4. **校验和不能被缓存绕过**（T7）：缓存的是档案，每次解出之前核。钉：`t7-tamper` 与 `t7-mut-no-verify`；分支 CI 2 命中缓存时日志里仍有核对的一行。
5. **假时钟的钉法不改测试的意思**（T8）：被改写的有三种（先拨后装、已装再装、带选项不带 `now`）。钉：`t8-census` 给每个文件写钉前、钉后的时刻，守卫三格、`t8-mut-no-pin`，变了的照原意处理且不改断言。
6. **普查是全量，扫查只是兜底**（T3、T9–T11）：扫查只兜请求路径上直接比较、又被普查漏掉的，不兜周期任务的时序，也看不见 L 类；每个 D、L 必须有结论。钉：普查的式子不限引号与年份；`t9-shift-self-<包>`、`t9-real-clock-self`、`t10-shift-self`、`t11-shift-self` 先于扫查；A3、A9–A11 以“每个 D、L 有结论”为准。
7. **假象与炸弹分得清，修法保持原意**（T9–T11）：每个失败写 file:line 的理由；修法不以拨钟掩盖产品的日期规则。
8. **e2e 只改普查点名的文件**（T11、T13）：`cp1-e2e-scope`、`fin-e2e-scope`；改到的文件所在的配置三种引擎都跑过。
9. **C2 不写成事实**（T13）：`SR` 与 P6-3 处理结果的措辞与 `t13-branch-protection` 的原文一致，读不到的一半写来源。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| bootstrap 三路合起来恰是全部、两两不交 | `t4-partition-after`（基线 `t4-partition-before`） | `t4-mut-gap`（一路的上界少一个桶）→ 并集缺测试；`t4-mut-overlap`（一路的下界多拿一个桶）→ 相交 | `tools/go-test-shard.sh` | T4 |
| 切点表与矩阵不走散 | 对照 `t4-ctl-shards-mismatch`（`0 2 20m`、`0 4 20m` 都 exit 2，在 `go test -list` 之前）；`t4-bash-n` | `t4-mut-cuts-order`（P0、P1 对调）→ exit 2；`t4-mut-no-count-check`（去掉段数的核对）→ 对照不再 exit 2 | `tools/go-test-shard.sh` | T4 |
| CI 的期限、片数与分片串只改批准的 | `ci-shape`（基线 `t4-ci-shape-base` RED） | `t4-mut-ci-timeout`（server 25 → 30）、`t5-mut-web-timeout`（web 25 → 30）、`t5-mut-ci-fixed-shard`（单测一步写死 `1/2`）→ `ci-shape` 失败 | `.github/workflows/ci.yml` | T4、T5 |
| web 两路合起来恰是全部单测 | `t5-web-partition`、`t5-make-n`（基线 `t5-make-n-base` RED） | `t5-mut-no-packages`（去掉各包那一行）、`t5-mut-fixed-shard`（`--shard` 写死 `1/2`）→ `t5-make-n` 失败 | `Makefile` | T5 |
| 本机单测不走缓存 | `t6-dry`、`t6-green-1`/`-2`（基线 `t6-red-replay` RED） | `t6-mut-web-cached`（去掉 `web#test` 的 `cache: false`）→ `t6-dry` 失败，连跑第二次 `web#test` 被重放 | `turbo.json` | T6 |
| lint 的档案核过才解出 | `t7-tamper`、`t7-offline`、`t7-fresh`（基线 `t7-tamper-base` RED） | `t7-mut-no-verify`（去掉比较）→ `t7-tamper` 不再失败 | `Makefile` | T7 |
| 假时钟不读机器日期，再装回到配置的时刻 | 守卫 `W/fake-timers.test.ts` 三格（`t8-red-guard` RED） | `t8-mut-no-pin`（去掉配置的 `now`）→ 守卫第一格 | `web/apps/web/vitest.config.ts` | T8 |
| 修过的 D 不再依赖日期 | 拨过引爆日修前 RED、修后 GREEN（`t9-`/`t10-`/`t11-bomb-<名>-red`/`-green`） | 撤回修法即 RED | 各测试文件（台账写） | T9–T11 |
| 修过的 L 重新有区分力 | 去掉产品保证的变异，在拨过失效日的钟下修前存活、修后被杀（`t10-l-<名>-before`/`-after` 等） | 即这一变异 | 产品代码（临时，`mutate.py` 还原） | T9–T11 |
| 位移或记录确实到达 | `t9-real-clock-self`、`t9-shift-self-<包>`、`t10-shift-self`、`t11-shift-self`（对照：不注入即失败） | — | — | T9–T11 |

## Tasks

现在 13 个 Task（re-103 o5）。旧号对照：旧 T1、T2 不变；旧 T8 的普查 → T3；旧 T3–T6 → T4–T7；旧 T7 拆为 T8（钉 `now`）与 T9（普查与扫查）；旧 T8 的探针、扫查与修 → T10；T11（e2e）新加；旧 T9 拆为分支 CI 1（T7 之后）与 T12；旧 T10 → T13。检查点 0 与分支 CI 1 由主控做，不另算 Task；T12、T13 是主控的。

### T1 P1a 的回填、设计、阶段记录的骨架与台账（主控，可派实现代理）

**Files：**
- Modify：`D:448`、`:465`、`:513`、`:514`、`:593`；`SRa`（`:3`、`:33`、`:81`、`:259`、§4.2、§5 `:281-317`、§7 `:346-360`、§8 `:394-414`、§9 `:416-418`）；`HO8/M6-closeout.md:184-194`；P1a spec（`:3`、§4 `:187-201`）、P1a plan（`:3`）
- Create：`docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md`（`SR` 骨架）；改写 `L/implementer-brief.md`

- [ ] **Step 1 基线**：`git rev-parse HEAD HEAD^1 HEAD^2`（`8b82bb37` 的双父）；`python3 L/run-check.py t1-install pnpm install --frozen-lockfile`；`t1-default-list`（`cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list`）末行应为 605。
- [ ] **Step 2 SRa §9 与状态行**（spec §2.1 第 2 项）：照 PA 的 `review-whole-branch.md:10-14`、`review-limited.md:18-24`、`progress.md:420-480` 写整审、修复轮、T17、限定复审、终检、最终分支 CI、合并、main CI 与归档；状态行改“已完成（2026-12-04）”。
- [ ] **Step 3 M6-M8-07 与 SRa 的 T17**（第 3 项）：`HO8/M6-closeout.md:184-194` 照 spec §2.1 改写（`caretAfterImage` 在 `f11-editor-images-page.spec.ts:25-29`、间隙光标的断言 `:28`、“复制品仍在” `:164`、`Control+End` 的竞态、“不动它”只在 macOS），结尾“见 §3 的 T13、T17”；SRa `:81` 加 T17 与 `97c96e95`，`:259` 改“T13、T17”。
- [ ] **Step 4 SRa 的 CI 数**（第 4、6 项）：§5 第一张表头改“各次 CI 的作业（秒）”，加 47307054481 与 47315205446 两行（数取 `L/draft-ci-steps.log`，各作业的映像逐个写）；e2e 余量表加两行（共七次，`PR:32`）；出处补 `cp1-ci-47297253578`、`fin-ci-47307054481`、`main-ci-47315205446`（原件 PA 的 `ci-cp1/`、`ci-fin/`、`ci-main/`）；`:290` 与 `:358` 改为“同一映像上 1172 与 804 秒、同树同映像上 1256 与 790 秒，各步约同比例，是 runner”；`:307` 的次数改为表里的实数；“比期限”一表 20261129.29.1 一行改为 1154 秒（47307054481 的 e2e (1)）并重算；`:359` 带上 751.9、774.5、746.2 秒。
- [ ] **Step 5 SRa §4.2、§8、§1**（第 5 项）：§4.2 加修复轮一行（重起的打印，`fx-mut-no-warn`）；§8 加 `b224acfa`、`86a4ded4` 的文档改动；`:33` 补整分支 24 个提交、51 个文件 +2025 −390。
- [ ] **Step 6 P1a spec、plan 与设计**（第 1、7 项与设计）：P1a spec 状态行“已完成”，§4 的 A1–A15 勾上并各带出处（M7/P8 spec §4 的写法）；P1a plan 抬头写已完成；`D:513` 改“已完成”（合并 `8b82bb37`、main CI 47315205446、17 个 Task，链 SRa）；`D:448` 行末链本 spec、plan 与 re-103；`D:465` 与 `D:593` 行内各加“负责人 2026-12-05 改定组成：单测对半分进两个作业，检查与构建在第一个、各包的单测在第二个（P1b spec R3）”；`D:514` 照进度改状态。都是行内改，行号不动（`wc -l` 前后相同）。
- [ ] **Step 7 `SR` 骨架与简报**：`SR` 九节（spec §2.1）；`L/implementer-brief.md` 自抬头起改为 P1b 的：worktree、台账、可动的文件（`.github/workflows/ci.yml`、`Makefile`、`turbo.json`、`tools/go-test-shard.sh`、`tools/golangci-lint.sha256`、`README.md:31`、`:70`、`W/vitest.config.ts`、`W/fake-timers.test.ts`、日期规则要改的测试、T11 的普查点名的 e2e 文件）、不可动的（别的 `e2e/` 文件、产品代码、`api/`、迁移、设计与 spec、plan）、spec §2.3 的日期规则与类别、回归的边界、已知的环境间歇、证据的写法、超线文件的规则、e2e 文件改动时的配置与三种引擎（WebKit 单独 `--workers=2`）。
- [ ] **Step 8 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords`（`node tools/keywords.mjs`）；提交 `docs(M8/P1): P1a 的收尾回填（§9、M6-M8-07 的 T17、三次 CI 的作业数）；P1b 阶段记录的骨架；设计 §12、§14、§15 C5 记负责人 2026-12-05 的改定`。

### T2 基线、桶重与测试集合（M7-M8-25.2 的本机一半；只出台账）

**Files：**
- Create（台账）：`L/t2-ci-baseline.py`、`L/t2-ci-baseline.md`、`L/t2-weights.py`、`L/t2-boot.json`

**Interfaces：**
- Produces：每桶的秒数与测试数、带并行子测试的顶层测试名单（`L/t2-weights.md`）；`TestPermissionMatrix` 的本机墙钟与格数；四个测试集合的基线（T4、T5 的“前”）。

- [ ] **Step 1 CI 的基线**：`t2-ci-baseline` 读 PA 的 `ci-t15`、`ci-cp1`、`ci-fin`、`ci-main`，与 46443794839 的三处出处（web：`ci-46443794839/`；server 两路的步：`ci-t14/jobs-46443794839.json`；bootstrap 734.4 秒：`t6-ci-logs-2.log`；server 的映像“未记”，或 `t2-ci-46443794839` 以只读的 `gh` 补取），每个作业一行：映像、作业与各步的秒数、bootstrap 秒数；算第 0 路作业里非 bootstrap 的部分（作业 − bootstrap）与 47307054481、47315205446（同树同映像）各步的比，写 `L/t2-ci-baseline.md`。
- [ ] **Step 2 桶重**：`python3 L/run-check.py t2-boot-json sh -c 'cd server && go test -p=1 -count=1 -json -timeout=30m ./internal/bootstrap > ../.superpowers/sdd/M8-P1b-ci-structure/t2-boot.json'`（一套容器，约 19 分钟）；`t2-weights`：`L/t2-weights.py` 取每个顶层测试 run 到 pass/fail/skip 事件的墙钟、按 `printf %s 名字 | cksum` 的第一个数对 100 取余归桶，出 `L/t2-weights.md`（每桶秒数与个数、合计、与 `ok` 行的差、`TestPermissionMatrix` 的墙钟与它的子测试数、带并行子测试的顶层测试名单）。合计与包时长相差超过 5% 先查。
- [ ] **Step 3 测试集合**：`t2-go-list`（`cd server && go test -list . ./internal/bootstrap`，去掉末行，应为 787）；`t2-vitest-files`（`cd web/apps/web && pnpm exec vitest list --filesOnly`）；`t2-turbo-test-tasks`（`pnpm exec turbo run test --dry=json`，取 `tasks[].taskId`）；`t2-unit-full`（`make test-web TURBO_QUIET=--output-logs=full`，各包与 `W` 的 Test Files、Tests）。
- [ ] **Step 4**：`Task 2: complete (no commits; L/t2-*)`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`（今天的两路）；台账记 bootstrap 两路秒数（T4 的比较基线）与 `cp0-test-web` 的秒数（T2 之后应是重放，C3 的 RED 旁证）。别的红照“已知的环境间歇”或先查根因。

### T3 Go 测试的日期普查（SRa §7 第 1 条；只读，只出台账）

**Files：**
- Create（台账）：`L/t3-census.sh`、`L/t3-entries.md`、`L/t3-census.md`

**Interfaces：**
- Produces：`L/t3-census.md`——每行 `file:line`、类（P、V、D、L、X）、理由；D、L 另写日子、经哪一处比较（测试里、请求路径、哪个周期任务）与 T10 打算的证明。T10 的输入。

- [ ] **Step 1 真实时钟的入口**：`t3-entries`：bootstrap 之外的测试与测试助手里，直接的入口（`time.Now()`、`time.Since(`、`time.Until(`、`clock.System{`、SQL 的 `now()`、`clock_timestamp()`、`current_timestamp`、`current_date`）与间接的（构造应用或 System 时钟的助手），每个写 file:line，进 `L/t3-entries.md`。
- [ ] **Step 2 名单**：`t3-census`：`L/t3-census.sh` 以 spec §2.3 的两个 Go 式子（不限引号、不限年份）列出 bootstrap 的全部命中（起草时 223 行、81 个文件）、bootstrap 之外的全部命中（769 行、204 个文件）与紧凑写法的 6 行，并标出 bootstrap 之外每个文件有没有碰到 Step 1 的入口；数与 `draft-census-r103` 不符照实写。
- [ ] **Step 3 归类**：bootstrap 的每一行、bootstrap 之外有入口的文件的每一行、紧凑写法的每一行，照 spec §2.3 归类、写理由；没有入口的文件每个写一行“不到真实时钟”与核过的入口。`auth_test.go:135`（D，2030-01-01T10:00Z，422）、`issue_search_test.go:132`（L，2027-01-01）照 spec §2.4 写。
- [ ] **Step 4 D、L 的结论计划**：每个 D、L 写日子、经哪一处、T10 的证明（探针拨到哪天；要周期任务的加外来领导者；L 用哪个变异）。日子在 2027-02-01 之前的，当即报告主控。
- [ ] **Step 5**：`Task 3: complete (no commits; L/t3-*)`，台账记各类的行数。

### T4 第三路 server 作业（C1 (a)，M6-04、M7-M8-25.1、-25.5）

**Files：**
- Modify：`tools/go-test-shard.sh`（`:1-23` 的注释与分法、`:40` 的一行、`:47` 加 `-v`）；`.github/workflows/ci.yml:24-30`；`README.md:31`
- Create（台账）：`L/ci-shape.py`、`L/t4-cuts.py`、`L/t4-partition.sh`；改 `L/gates.sh` 的 test 一项为三路

**Interfaces：**
- Produces：`bash tools/go-test-shard.sh <shard> <shards> <timeout>`（接口不变）；脚本里 `cuts=(0 P0 P1 100)`，第 k 路 `[cuts[k], cuts[k+1])`，`shards` 不等于段数或表不从 0 严格递增到 100 即以用法错误（exit 2）退出，在 `go test -list` 之前；`python3 L/ci-shape.py [--skip web]`（不合即列出每一处、exit 1）。

- [ ] **Step 1 核对与 RED**：写 `L/ci-shape.py`（spec §2.5 的各项：并发组与权限、三个作业的期限与矩阵、server 的 Test 一步与 web 的四步和单测一步的 `if` 与分片串、e2e 的 `needs`、没有别的 `timeout-minutes`、`MK` 的 `GO_TEST_TIMEOUT ?= 20m`）；基线上 `t4-ci-shape-base` → 失败于 server 与 web 的矩阵与 web 的步（只此几处）。写 `L/t4-partition.sh`（截取入库 `GS` 到算出名单与核对 `-run` 为止的一段，改 `cd` 到 `server/`，末尾打印名单；对每一路跑，并集与 `t2-go-list` 比、两两求交）；基线上 `t4-partition-before`（`SHARDS=2`）→ 过。
- [ ] **Step 2 切点**：`t4-cuts`：`L/t4-cuts.py` 照 spec §2.5 的定法（本机桶重 × CI 对本机的比，带并行子测试的用 CI 的墙钟，矩阵 85 秒；各路估到 P8、慢 runner：+ §9 的增量，bootstrap × 1.30，第 0 路的非 bootstrap 取 472 秒再加 30–60 秒，第 1、2 路加约 50 秒），列出 P0 ∈ [15, 40]、P1 ∈ [P0+20, 85] 的候选与各路的比值（第 0 路作业 / 1500、第 1、2 路 bootstrap / 1200 与作业 / 1500），取最大比值最小的。台账 `Ruling:` 写选定的 (P0, P1) 与估计；估到 P8 任一路过七成五即停下报告主控。
- [ ] **Step 3 改**：`GS` 改为切点表与自检，bootstrap 那次 `go test` 加 `-v`，分路一行加 CPU 数（`getconf _NPROCESSORS_ONLN`），开头注释写历史与切点的来历（指 `SR` §3）；`CI:29-30` 矩阵 `[0, 1, 2]`，`:24-25` 的注释写负责人 2026-12-03 批准 C1 (a)、再改路数须负责人同意；`README.md:31` 改三路（`make test-shard SHARD=<路> SHARDS=3`）。`L/gates.sh` 的 test 一项改跑 `SHARDS=3` 的三路（标签 `<前缀>-test-shard0/1/2`）。
- [ ] **Step 4 GREEN**：`t4-bash-n`（`bash -n tools/go-test-shard.sh`）；`t4-partition-after`（`SHARDS=3`）→ 并集等于全集、两两不交；对照 `t4-ctl-shards-mismatch`（`bash tools/go-test-shard.sh 0 2 20m` 与 `0 4 20m` 都 exit 2，输出里没有 `go test -list` 的痕迹）；`t4-ci-shape`（`--skip web`）→ 过。
- [ ] **Step 5 变异**（`mutate.py`）：`t4-mut-gap`、`t4-mut-overlap`（改 `GS` 算上下界的一行，跑 `t4-partition.sh`）→ 各被抓住；`t4-mut-cuts-order`（表里 P0、P1 对调，跑 `bash tools/go-test-shard.sh 1 3 20m`）→ exit 2；`t4-mut-no-count-check`（去掉段数的核对，跑对照）→ 对照不再 exit 2；`t4-mut-ci-timeout`（`CI` 的 server `timeout-minutes: 25` → `30`，跑 `ci-shape`）→ 失败。
- [ ] **Step 6 本机三路**：`make test-shard SHARD=k SHARDS=3`（`t4-shard0`、`t4-shard1`、`t4-shard2`，依次）全过；三行的个数之和为 787；三路的 bootstrap 秒数各不超过 `cp0-test-shard1`，超过即停下查；台账记三路的秒数与日志行数（`-v` 之后）。
- [ ] **Step 7 提交** `ci(M8/P1): server 作业加第三路——bootstrap 按名字的桶以切点表分三路，第 0 路仍少分，bootstrap 带 -v 以量矩阵的墙钟（负责人 2026-12-03 批准 C1 (a)）`。

### T5 web 作业拆成两个（C5 (a) 与负责人 2026-12-05 定的组成，M7-M8-11）

**Files：**
- Modify：`Makefile`（`:142-144` 的说明；之后加 `test-web-shard`）；`.github/workflows/ci.yml:50-88`；`README.md:70`
- Create（台账）：`L/t5-make-n.sh`、`L/t5-partition.py`

**Interfaces：**
- Produces：`make test-web-shard WEB_SHARD=<k>/<n>`——先核 `<k>/<n>` 且 1 ≤ k ≤ n，不合即报错；`echo` 一行“web 第 k 路（共 n 路）”；k 等于 n 时先跑 `$(TURBO) run test --filter='!web' --output-logs=full`；各路都跑 `$(TURBO) run test --filter=web --output-logs=full -- --shard=$(WEB_SHARD)`。`make test-web` 不改。

- [ ] **Step 1 RED**：`L/t5-make-n.sh` 读 `make -n test-web-shard WEB_SHARD=…` 的五格：`1/2`、`2/2` 各带自己的 `--shard`、各包那一行只在 `2/2`；`1/1` 带各包与 `--shard=1/1`；空值与 `3/2` 报错。基线上 `t5-make-n-base` → 失败（没有这个目标）；`t5-ci-shape-before`（`ci-shape`，不跳过 web）→ 只败在 web。
- [ ] **Step 2 改**：`MK` 加目标（注释：持续集成的 web 任务分两路，`W` 的 vitest 按文件对半分，生成物、lint、knip 与构建在第 1 路，各包的单测在最后一路——负责人 2026-12-05 定的组成；各路合起来与 `make test-web` 相同；`--output-logs=full` 让 CI 的日志带上各路的文件数）；`MK:143` 的 `test-web` 说明改为本机全跑、持续集成见 `test-web-shard`；`CI` 的 web 改矩阵（`name: web (${{ matrix.shard }})`、`fail-fast: false`、`matrix: shard: [1, 2]`；Generated code、Lint、Unused code、Build 四步 `if: matrix.shard == 1`；单测一步 `make test-web-shard WEB_SHARD=${{ matrix.shard }}/${{ strategy.job-total }}`、不带 `if`；`:54-58` 的注释续写负责人 2026-12-03 批准 C5 (a)、2026-12-05 改定组成（单测对半分、各包的单测在第二个）、再改须负责人同意）；e2e 的 `needs: [server, web]` 不改。`README.md:70` 写持续集成分两路、本机 `make test-web` 全跑。
- [ ] **Step 3 GREEN**：`t5-make-n` 过；`t5-web-partition`：先核 `vitest list --shard=1/2 --json` 确实只给一半（不如源码所读就改用两路运行的 `--reporter=json`，台账写明），再核 `--shard=1/2`、`--shard=2/2` 的文件并集等于 `t2-vitest-files`、两两不交；对照 `t5-ctl-filesonly`（`--filesOnly --shard=1/2` 给出全量）；`turbo run test --filter='!web' --dry=json` 的 test 任务加 `web#test` 等于 `t2-turbo-test-tasks` 的 test 任务；`t5-ci-shape`（全部）过。
- [ ] **Step 4 本机两路**：`t5-shard1`、`t5-shard2`（`make test-web-shard WEB_SHARD=k/2`）都过，各有“web 第 k 路”一行与 vitest 的汇总；`W` 两路的 Test Files、Tests 之和等于 `t2-unit-full` 的 `W`，各包的数只在第 2 路且与 `t2-unit-full` 相等；两路的秒数记下，除去第 1 路的 lint 等之后相差过三成，记数、报告主控，不自行挪（R4）。
- [ ] **Step 5 变异**：`t5-mut-no-packages`、`t5-mut-fixed-shard`（改 `MK`，跑 `t5-make-n.sh`）→ 失败；`t5-mut-ci-fixed-shard`（`CI` 的单测一步写死 `1/2`，跑 `ci-shape`）→ 失败；`t5-mut-web-timeout`（`CI` 的 web 25 → 30，跑 `ci-shape`）→ 失败。
- [ ] **Step 6**：`t5-keywords`（`node tools/keywords.mjs`）；提交 `ci(M8/P1): web 作业拆成两个——web 应用的单测按文件对半分，生成物、lint、knip 与构建在第 1 个，各包的单测在第 2 个（负责人 2026-12-03 批准 C5 (a)，2026-12-05 定组成）`。

### T6 本机单测不走 turbo 的缓存（C3 的一半，M7-M8-07.7）

**Files：**
- Modify：`turbo.json:45-63`；`README.md:70`
- Create（台账）：`L/t6-dry.py`

- [ ] **Step 1 RED**：基线（T5 之后、改 `TJ` 之前）上 `make test-web` 连跑两次，第二次 `t6-red-replay`：不到两秒，turbo 的汇总里 test 任务都是缓存。
- [ ] **Step 2 改**：`TJ` 的 `test`、`@nerve/api-client#test`、`web#test` 各加 `"cache": false`（R5，主控 `PR:31`）；`README.md:70` 加“不走 turbo 的缓存，每次真跑（M7-M8-07.7）”。
- [ ] **Step 3 GREEN**：`t6-dry`（`pnpm exec turbo run test --dry=json`，`L/t6-dry.py` 核每个 `test` 任务解析后的定义 `cache` 为 `false`、构建任务照旧缓存）；改后连跑两次 `make test-web TURBO_QUIET=--output-logs=hash-only`（`t6-green-1`、`t6-green-2`），判第二次：七个 test 任务都是 “cache bypass”、汇总的 `Cached:` 不含它们，秒数记下。
- [ ] **Step 4 变异**：`t6-mut-web-cached`（去掉 `web#test` 的 `"cache": false`）：跑 `t6-dry` → 失败；同一变异下连跑两次 `make test-web`，第二次 `web#test` 被重放（动态的对照，台账写明）。
- [ ] **Step 5**：`make lint-web`（`t6-lint-web`，`check:format` 管 `turbo.json`）；提交 `build(M8/P1): 本机的单测不走 turbo 的缓存（负责人 2026-12-03 选定 C3；三个 test 任务都不缓存，主控 2026-12-05 裁定）`。

### T7 golangci-lint 的档案与 Playwright 的依赖（C4，M6-04 的一半、M6-06）

**Files：**
- Create：`tools/golangci-lint.sha256`；（台账）`L/t7-tools.sh`
- Modify：`Makefile:10`、`:66-73`；`.github/workflows/ci.yml:44-46` 之前（缓存一步）、`:130-134`（注释）；台账 `L/gates.sh` 的 lint-go

**Interfaces：**
- Produces：`make tools`（目标名不变）：已装的版本对即止；否则取 `$(BIN_DIR)/golangci-lint-$(GOLANGCI_LINT_VERSION)-<GOHOSTOS>-<GOHOSTARCH>.tar.gz`（平台取 `go env GOHOSTOS GOHOSTARCH`；不在才下载），每次解出之前以 `tools/golangci-lint.sha256` 里同名的一行、`shasum -a 256` 核（没有 `shasum` 即报错），不符即删档案、报错；核过才解出 `$(BIN_DIR)/golangci-lint`。表里没有这一行即报错。下载、核对、解出各打印固定的一行。
- `L/t7-tools.sh <fresh|offline|tamper> <BIN_DIR>`：在台账的临时目录里跑 `make tools BIN_DIR=…`，按情形预置档案或在 `PATH` 前放必败的 `curl`。

- [ ] **Step 1 校验和**：`t7-sums`：`gh release download v2.13.2 -R golangci/golangci-lint -p 'golangci-lint-2.13.2-checksums.txt' -D <台账的临时目录>`，取四种平台的行写入 `tools/golangci-lint.sha256`；四行都与 `gh api repos/golangci/golangci-lint/releases/tags/v2.13.2` 给每个资产的 `digest` 比对相同。
- [ ] **Step 2 RED**：基线的 `MK` 上 `t7-tamper-base`（`L/t7-tools.sh tamper`）→ 照样装上（基线不看档案，经 `install.sh` 另取），即“篡改的档案不被拒”。
- [ ] **Step 3 改**：`MK` 的 `tools` 照 Interfaces 改写（不再 `curl … install.sh | sh`；注释写 C4 与来历）；`CI` 第 0 路在 Lint 之前加 `actions/cache@v6`（`path: bin/golangci-lint-*.tar.gz`，键 `golangci-lint-${{ runner.os }}-${{ runner.arch }}-${{ hashFiles('tools/golangci-lint.sha256') }}`，`if: matrix.shard == 0`，注释写缓存的是档案、解出之前照样核、缓存按分支隔离）；`:130-134` 的注释加 C4 的决定与理由（spec §2.8）。
- [ ] **Step 4 GREEN**：`t7-fresh`（空目录：下载、核、装上，`--version` 为 2.13.2，三行固定的打印都在）、`t7-offline`（档案在、`curl` 必败：照样装上）、`t7-tamper`（档案被换：失败、档案被删、没有程序）。
- [ ] **Step 5 变异**：`t7-mut-no-verify`（去掉比较的那一句，跑 `t7-tools.sh tamper`）→ 篡改的档案被装上，检查失败。
- [ ] **Step 6**：`L/gates.sh` 的 lint-go 改为 `BIN_DIR=<台账的 bin>`（re-103 m11），`t7-lint-go`（以它跑 `make lint-go`）；`t7-ci-shape`；`t7-keywords`；提交 `build(M8/P1): golangci-lint 的档案按锁定版本与校验和缓存、每次解出之前核对；Playwright 依赖维持在线安装并写明理由（负责人 2026-12-03 选定 C4）`。

### 分支 CI 1（主控，T7 之后、T8 之前；re-103 m10）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p1b <全 SHA>`；`ci1-fetch`：`L/ci-fetch.sh ci1`（`gh` 只读，spec §2.13 的各项）。核：三路 server、两个 web、两片 e2e 全绿；三路的个数之和为 787；web 两路的文件数与测试数之和等于 `t5-shard1`、`t5-shard2` 的数，web (2) 的四步 skipped；lint 的缓存未命中、已存，三行固定的打印在；`TestPermissionMatrix` 的 `-v` 两行在。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T8 vitest 的假时钟钉 `now`（M7-M8-07.7）

**Files：**
- Create：`web/apps/web/fake-timers.test.ts`；（台账）`L/t8-census.md`
- Modify：`web/apps/web/vitest.config.ts`；按普查与全量：时刻变了的测试文件

**Interfaces：**
- Produces：`W/vitest.config.ts` 的 `test.fakeTimers.now`（2026-12-01T04:00:00Z，数值写 `Date.UTC(2026, 11, 1, 4)`；配置传给工作进程，用数而不是 `Date`）；守卫三格：`useFakeTimers()` 之后 `Date.now()` 等于这一刻；`useFakeTimers({ now: X })` 之后等于 X；已装之后再 `useFakeTimers()`，回到这一刻。

- [ ] **Step 1 钉之前的普查**（只读，`t8-census`）：含 `setSystemTime` 的 18 个文件，加上同一文件里或经夹具（如 `fake-issue-selection.tsx:13`）两次装假时钟的，每个写 spec §2.9 的哪一种（先拨后装、已装再装、带选项不带 `now`）与“钉之前、之后各在什么时刻跑”，进 `L/t8-census.md`。
- [ ] **Step 2 RED**：先写守卫，跑 `t8-red-guard`（`pnpm --filter web exec vitest run fake-timers.test.ts`）→ 第一格因起点是机器日期失败（第三格同样失败）。
- [ ] **Step 3 改与 GREEN**：配置加 `now`（注释：不带 `now` 的假时钟从这一刻起，不读机器日期，M7-M8-07.7；测试自己的 `now` 盖过它；再装一次回到这一刻）；`t8-green-guard` 过。
- [ ] **Step 4 普查点名的文件**：时刻变了的，照原意写自己的 `now`（或把 `setSystemTime` 挪到 `useFakeTimers` 之后），红不红都改；不改断言；台账一行一个文件。
- [ ] **Step 5 全量**：`t8-pin-full`（`pnpm --filter web exec vitest run`）；红的逐个看，照 Step 4 处理并记台账；全过为止（`t8-pin-full-<n>`）。
- [ ] **Step 6 变异**：`t8-mut-no-pin`（去掉配置的 `now`，跑守卫）→ 第一格失败。
- [ ] **Step 7**：`make lint-web`、`make test-web`（真跑）、`make knip`；提交 `test(M8/P1): vitest 的假时钟从配置的固定时刻起，不读机器日期；钉法改写的三种情形逐个照原意写明（M7-M8-07.7）`。

### T9 web 测试的日期普查与移日期扫查（M7-M8-07.7）

**Files：**
- Create（台账）：`L/probes/shift.mjs`、`L/probes/real-clock.mjs`、`L/probes/shift-self.test.ts`、`L/probes/real-clock-self.test.ts`、`L/t9-census.md`
- Modify：`web/packages/editor/src/editor-block-menu.test.tsx:145`（之前一行）；按结果：D、L 所在的测试与扫查里红的炸弹

- [ ] **Step 1 记录模块与自检**：`L/probes/real-clock.mjs` 在真实的 `Date.now()`、无参数的 `new Date()` 被调用且调用栈有仓库内（非 `node_modules`）的帧时，记下当前的测试文件（取法实施时定，台账写明）；注入同 Step 4。`t9-real-clock-self`：一个读真实时钟的探针文件在名单里，一个全在假时钟下的不在。自检不过或名单大到失去意义，改走 spec §2.10 的静态 B 案，台账 `Ruling:`。
- [ ] **Step 2 普查**：`t9-real-clock`（`W` 与五个包各全量一次，出碰到真实时钟的文件名单）；`t9-census`：以 spec §2.3 的 TypeScript 式子列全部命中（起草时 1247 行、282 个文件），名单里的文件逐行归类，名单外的文件整体归 P 或 V（以 `t9-real-clock` 为据）；`api-client` 的 `node --test` 读一遍有没有日期。进 `L/t9-census.md`；日子在 2027-02-01 之前的当即报告主控。
- [ ] **Step 3 修 D、L**：照 spec §2.3（`t9-bomb-<名>-red`/`-green`；L 的变异前后）。
- [ ] **Step 4 位移的自检**：`L/probes/shift.mjs` 照 `tf-shift` 把全局 `Date` 换成从 `TF_SHIFT_TO` 起走的子类；`W` 与 editor 经 `mutate.py` 在各自 `vitest.setup.ts` 开头加一行导入（`CFA/progress.md:45` 的做法），ui、utils、constants、i18n 用 `NODE_OPTIONS=--import=<绝对路径>`；`t9-shift-self-<包>`：`shift-self.test.ts` 拷进每个包各跑一次，断言读到的年份是位移的年份 → 过；不注入 → 失败。
- [ ] **Step 5 扫查**：`W`、editor、ui、utils、constants、i18n 各在 `TF_SHIFT_TO` = 2026-12-31T12:00:00Z、2028-06-01T12:00:00Z、2032-01-01T12:00:00Z 跑一次（`t9-sweep-<包>-<日期>`，18 次）。红的逐个判：炸弹即照 spec §2.3 修；不是炸弹的写理由。
- [ ] **Step 6 `editor-block-menu.test.tsx:145`**：读清楚只假 `setTimeout`、`clearTimeout` 的原因，`t9-block-menu-allfake`（台账的拷贝改为全假，看计数与结果）核实；在 `:145` 之前加一行英文注释写明（或改，台账 `Ruling:`）。
- [ ] **Step 7**：`make lint-web`、`make test-web`、`make knip`；提交 `test(M8/P1): web 测试里与真实时钟比较的死日期改为相对时钟；web 包与应用在 2032-01-01 之前的移日期扫查（M7-M8-07.7）`（拆分提交按实际；没有改动就 `Task 9: complete (no commits)`，结论写台账）。

### T10 Go 的日期炸弹：探针、扫查与修（SRa §7 第 1 条，M7-M8-07.7）

**Files：**
- Create（台账）：`L/probes/zz_probe_clock_offset_test.go`、`L/probes/zz_probe_datebomb_<名>_test.go`、`L/t10-pilot-run.txt`、`L/t10-sweep.md`
- Modify：按 `L/t3-census.md` 与扫查：D、L 所在的测试（只改日期的来源）

- [ ] **Step 1 位移的自检**：`t10-shift-self`：`mutate.py` 在 `BS/app_test.go` 的 `testConfig` 里 `Env: config.EnvTest,` 之后加 `Clock: config.ClockConfig{Offset: <到 2032-01-01T12:00Z 的时长>},`，跑台账的 `zz_probe_clock_offset_test.go`（起一个应用，读它的业务时钟是 2032 年）→ 过；不加时 → 失败。
- [ ] **Step 2 修普查的 D、L**：每个 D 先写 `zz_probe_datebomb_<名>_test.go`（照抄测试、世界的业务时钟拨过引爆日；要周期任务的加外来领导者，P1a `t4-datebomb-red` 的写法）→ `t10-bomb-<名>-red` 失败；照 `f29420a2` 改为相对业务时钟的时刻或钉住世界的时钟；`t10-bomb-<名>-green`（探针换成修后的测试）过、`-count=3`（`t10-touched`）过；`t10-probe-diff-<名>` 贴出探针与真测试只差拨钟的几行。每个 L 以变异去掉它证明的产品保证（`issue_search_test.go:132`：去掉 `search_issues.sql` 的“先筛可见”）、钟拨过失效日：修前存活（`t10-l-<名>-before`）、修后被杀（`-after`）。`auth_test.go:135` 改为相对业务时钟的将来时刻，保留偏移与小数位。bootstrap 之外的 D、L 以注入的时钟或拨钟的探针同样做。
- [ ] **Step 3 小样**：`L/t10-pilot-run.txt` = T3 的 81 个 bootstrap 文件里的顶层测试名；同 Step 1 的位移下 `t10-pilot`（`go test -p=1 -count=1 -json -run '^(…)$' ./internal/bootstrap`）。失败的写进 `L/t10-sweep.md`，逐个判：炸弹（普查漏的）、位移的假象（写 file:line 的理由）、别的（先查）。过 40 个即停下报告主控（spec §2.11 的 B 案）。
- [ ] **Step 4 整包**：小样不过线时，`t10-sweep`：同一位移下整包跑，`-timeout=45m`（或照切点表分两段、各一张收据）。失败按签名归类，普查文件里的逐个写 file:line 与结论，别的每个签名判一次、举一个代表；普查之外的签名过 10 个即停下报告。
- [ ] **Step 5 新查到的炸弹**：照 Step 2。
- [ ] **Step 6**：`make lint-go`（`t10-lint-go`）；有改动时提交 `test(M8/P1): Go 测试里与真实时钟比较的死日期改为相对业务时钟（含 PAT 的到期与搜索的截断顺序）`；没有改动：`Task 10: complete (no commits)`，结论写台账。

### T11 e2e 的日期普查、探针与修（主控 `PR:30`）

**Files：**
- Create（台账）：`L/t11-census.md`、`L/t11-configs.md`、`L/t11-e2e-files.txt`、`L/t11-pages.txt`、`L/probes/*.spec.ts`；改 `L/final.sh` 读配置名单
- Modify：按普查与扫查：D、L 所在的 e2e 故事与夹具（只改日期的来源）

- [ ] **Step 1 普查**（只读，可与别的 Task 并行，主控定）：`t11-census`：以 spec §2.3 的 TypeScript 式子列 `E` 的全部命中（起草时 252 行、39 个文件），逐行归类，D、L 写日子、比的是 nerve 的时钟还是浏览器的时钟、打算的证明；进 `L/t11-census.md`；日子在 2027-02-01 之前的当即报告主控。
- [ ] **Step 2 配置**：`t11-configs`：默认配置与 13 个 `playwright.*.config.ts` 各 `--list`，出每个普查文件被哪些配置选中（`L/t11-configs.md`）。
- [ ] **Step 3 位移的自检**：`t11-shift-self`：`mutate.py` 在 `E/fixtures/server.ts` 的 `nerveEnv` 里给测试环境加 `NERVE_CLOCK__OFFSET: "<到 2032-01-01T12:00Z 的时长>"`，台账的探针故事读 nerve 写下的时刻（建一个对象、读它的 `created_at`）是 2032 年 → 过；不注入 → 失败；浏览器一侧探针里 `page.clock` 拨过之后 `Date.now()` 是 2032 年。
- [ ] **Step 4 修 D、L**：每个 D 的探针照抄故事、拨过引爆日 → `t11-bomb-<名>-red`；改为相对日期或拨钟的世界（P1a 的 G2 `977e1862`）→ `-green`（同一位移与不位移）；L 照 spec §2.3 的变异。
- [ ] **Step 5 扫查**：普查列到的文件，在选中它们的配置里 `--project=chromium`、nerve 拨到 2032-01-01T12:00Z（Step 3 的注入）各跑一次（`t11-sweep-<配置>`）。失败的逐个判（炸弹，或位移的假象写 file:line）；过 20 个即停下报告主控。
- [ ] **Step 6 改到的文件与配置**：`L/t11-e2e-files.txt` 写 T11 改的每个 e2e 文件，`L/t11-pages.txt` 写选中它们的配置（都可以是空的）；`L/final.sh` 改为读 `L/t11-pages.txt`（名单为空只跑门禁）。名单里的每个配置 `t11-pages-<配置>`（chromium 与 firefox 一起）与 `-webkit`（`--workers=2`）都过；`t11-default-list` 仍为 605；e2e 的 lint 与类型检查照 `L/implementer-brief.md`。
- [ ] **Step 7**：有改动时提交 `test(M8/P1): e2e 里与真实时钟比较的死日期改为相对日期或拨钟的世界`；没有改动：`Task 11: complete (no commits)`，结论写台账。

### T12 分支 CI 2 与 CI 的记录（主控；M7-M8-11.2–.5、-25.2、.4、.5、.8）

**Files：**
- Modify：`SR` §5、§6
- Create（台账）：`L/ci-fetch.sh`（分支 CI 1 已建）、`L/t12-matrix-wall.py`、`L/ci-ci2/`

- [ ] **Step 1 同一 HEAD 的本机数**：推送之前重跑 `t12-go-list`、`t12-partition`（三路）、`t12-web-partition`、`t12-make-n` 与 `t12-unit-full`（re-103 m7）。
- [ ] **Step 2 推送与等**：推送准确的 HEAD，`wait-run.sh`；`ci2-fetch`（`L/ci-fetch.sh ci2`）。红了先查根因。
- [ ] **Step 3 核**：三路的个数之和、web 两路 `W` 的 Test Files 与 Tests 之和、第 2 路各包的数，都等于 Step 1；web (2) 的四步 skipped；CPU 数；`t12-matrix-wall`（`TestPermissionMatrix` 的 `=== RUN` 到 `--- PASS` 的时间戳差，与 T2 的本机数并列，分支 CI 1 的一并量）；lint 的缓存命中、没有下载、核对的一行在。
- [ ] **Step 4 复算切点**：以两次分支 CI 带 `-v` 的日志得每桶的 CI 秒数，照 spec §2.5 复算；任一路的实测比 T4 的估计高过一成，台账 `Ruling:` 是否重定（仍在 C1 (a) 之内，重定多一次分支 CI）。
- [ ] **Step 5 记**：`SR` §5 的表（每个作业的秒数、关键步骤与各自的映像，P1a 的五次在前，本段的分支 CI 1、2）；判别法（spec §2.13，只比不短于 30 秒的步）；`SR` §6：§9 照三路重算、web 两路加 P4、e2e 每片与两片不均（`SRa` §7 第 2 条，交 P4）、25.8 的并列、25.5 的比较。任一作业越过期限的八成先报告主控。

### T13 分支保护、处理结果、阶段记录与检查点 1（主控）

**Files：**
- Modify：`HO8/M0-P6-release-notes.md`（`:20-23` 一节之下）、`HO8/M6-closeout.md`（M6-M8-04、-06 之下）、`HO8/M7-closeout.md`（07.7、M7-M8-11、-25 之下）；`SR` §1–§8；`D:514`

- [ ] **Step 1 C2**：`t13-branch-protection`（`draft-branch-protection` 的四个只读请求）；照 spec §2.14 判（规则集的 `deletion`、`non_fast_forward`）；设置还没改，P6-3 关不关由主控定，照 spec §2.14 的措辞写。
- [ ] **Step 2 处理结果**：16 行各写“**处理结果（M8/P1b）：**”（spec §1 表的“预期的结论”照实改），25.3 写负责人的决定（§15 C1 (a)，2026-12-03），M7-M8-11 写 47315205446 的 1256 秒、web 的组成（2026-12-05）与 11.5 的决定，07.7 写配置一处、三种改写与日期的规则和期限；`status` 不改。
- [ ] **Step 3 `SR`**：§1–§8（§3 各 Task 的 `Ruling:`，§4 三份日期普查与扫查的结论，§7 给 P2–P8 与收尾）；`t13-doc-links`、`t13-keywords`；提交 `docs(M8/P1): P1b 的处理结果与阶段记录`。
- [ ] **Step 4 检查点 1**：`L/t11-pages.txt` 为空则 `sh L/gates.sh cp1`，否则 `sh L/final.sh cp1`；`cp1-default-list` 605；`cp1-ci-shape`；`python3 L/run-check.py cp1-e2e-scope sh -c 'git diff --name-only 8b82bb37.. -- e2e | diff - .superpowers/sdd/M8-P1b-ci-structure/t11-e2e-files.txt'`；`cp1-partition`、`cp1-web-partition`、`cp1-make-n`。
- [ ] **Step 5 分支 CI 3**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci3`；三处之和与 `cp1-…` 相符；`SR` §5 加这一行。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：照检查点 1 的写法（`final.sh fin` 或 `gates.sh fin`，三路）、`fin-ci-shape`、`fin-e2e-scope`；最终分支 CI（照 T13 Step 5）；`git merge --no-ff codex/m8-p1b`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替；lint 缓存未命中属预期），web 两个作业与 server 三路按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P1b-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P1b 一行与 `SR` §9 的合并之后的几项由下一段的 T1 回填。

**超限时的拆法**：现在 13 个 Task。T9、T10、T11 任一的普查或扫查红得多（D、L 加上扫查的炸弹过 20 个文件），在它开始修之前一分为二（“普查与修”与“扫查与修”），最多到 16 个（`D:443`）；再多停下报告主控。
