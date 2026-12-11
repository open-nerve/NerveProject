# M8 / P6 plan：完整的对等验收

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P5 的做法；全部 Task 之后一次只读的整分支审查，审查者用 `fable`（负责人 2026-12-09；fable 受限时主控问负责人））；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：起草（2026-12-11），待预检。

**Goal：** 把 K17（`D:48`）做全：分母（M2–M8 设计 §2 的故事表，138 个编号）的每个编号要么两版、调同一组断言，要么在 `tools/parity.json` 里写明理由；`tools/parity.mjs` 守住，放进 `make lint-web`。补 F1、F3、F13、F14、G14、G18 的页面版，F2 的两版，K1、K6、K9（K12 的接口一侧）的接口版；W9、G17、H18、H19、K7 与 F4 改标签成对或归类；另做 P5 交来的 T1（回填、N1）与 T2（N2、`reactivate-member --slug`）。

**Architecture：** 工具：`tools/parity.mjs`（Node 内置模块；自检的样本、分母、标题、版本、理由、新补的对的同名断言）、`tools/parity.json`（登记）、`tools/phase.mjs`（与 `keywords.mjs` 共用的阶段解析）；`Makefile` 的 `lint-web` 一行、`knip.jsonc` 一行。e2e：`e2e/fixtures/assert/storage.ts` 加四个断言、新 `e2e/fixtures/assert/webhook.ts`；新故事 10 个文件（F 五个页面版与 F2 的接口版、G14、G18 的页面版、`k1-webhooks.spec.ts`、W9 移出的页面一格）；改标签九个文件；`m5-content` 的 `testMatch`。服务端：`workspace/app/reactivate_member.go` 的 slug 守卫；两个锁序测试的 N2。网页、契约、CI 与依赖不动、没有迁移。

**Tech Stack：** Node 24（`node:fs`、`node:path`，工具不加依赖）；Playwright 1.63 三个引擎；Go 1.27（pgx、`pgtest`）；PostgreSQL 18。

**Spec：** [P6 spec](../specs/P6-parity.md)（§2 是合同，§3 的 R1–R12 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §1.1 的“对等”、§2 的 K17、§9、§10 末行、§12 的 P6 一行与“P6 的分母与机械检查”、§14。缩写同 spec（`D`、`V`、`E`、`ES`、`EA`、`SV`、`BS`、`L`、`PR`、`SR`、`SR5`、`A`、`TP`）。台账 `L` = `.superpowers/sdd/M8-P6-parity/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”本段 `M8/P6`（T1 改）。
- K17（`:48`）：“对等：分母是各 M 设计 §2 的故事表加 K1–K19；每个编号要么有页面与接口两版、调同一组数据库断言，要么写明理由（允许的类别见 §12 的 P6）；机械检查守住”。
- P6 的分母与机械检查（`:470`）：“没有 Playwright 版本的编号（由 Go 测试或演练核的，例如 F2、G16、G17、H18、H19）逐个写理由。允许的理由只有三类：命令行（经 `nerve` 子命令）、任务（River 的周期任务或投递，没有用户的写）、纯界面（只有页面上的行为，没有接口可调）。机械检查认三种写法：包装函数（`pageFileStory(`、`fileStory(`，标题在下一行）、合并编号（`H5–H7 (API)`）、模板字符串的标题；“调同一组断言”只核 P6 新补的版本：两版都从 `e2e/fixtures/assert/` 导入同名的断言函数；现有的 87 对不核，检查的输出写明这一点。”
- 风险（`:398`）：“对等补版可能暴露页面与接口落库的差 | P6 逐条修根因，不改断言凑配对”。上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题（e2e 维持 C4，负责人 2026-12-10）；机械检查放进现有的 lint 步骤，不加 CI 作业；不放宽 CSP、不请求第三方、不把令牌存进浏览器；每个守卫有让它失败的变异，失败处是那个性质的断言；补的故事不放宽任何现有的夹具（`watchPage`、`requestsElsewhere`、`cspViolations`、`expectQuietConsole`）；合并用 `--no-ff`；一次只跑一套起容器的检查；不碰别的项目的容器；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读、用 fable；每段至多 16 个 Task；新测试守 P1b spec §2.3 的日期规则；文件超过 400 行先拆再加；不过度设计、删掉不用的代码；本机 WebKit 单独 `--workers=2`；代码与测试的注释引“M8 P6 spec §…”“M8 P6 spec R…”；`cp1-quick.sh` 的范围列表在之后任何改那一块的 Task 或修复轮之后都要重写，规则比的东西与记录的格式一致（P5 的教训）。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：T2 先写测试、留 RED，再改、GREEN；T4 的工具在今天的树上即绿（它读的是现状），证明是自检的样本与每条规则的变异；T5–T10 的新故事写在产品之后（产品不改），证明是变异——每一对一个工具一级的（页面版不导入那个同名的断言 → `node tools/parity.mjs` 失败在那个编号），每个新故事一个性质一级的（改产品一处 → 那一句失败）；T1、T3、T11 不加守卫。只有竞态才能杀死的变异不算。每个提交都绿（spec §2.12）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `grep -c` 核、写台账；打印 `restored=yes`）。改产品的 e2e 变异：命令是 `sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test <文件> --project=chromium'`，`restored=yes` 之后 `make build` 回到入库的代码。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`；`git grep` 的“应为空”用 `-P` 或 `-w`，新文件先 `git add` 再核。
- **回归的边界**：既有断言不改，除了 spec §2.11 的总表点名的——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。**补的一版暴露页面与接口落库的差**（同一个断言对另一版不成立）：停下报告，不改断言、不放宽夹具（spec §2.4 末段）。超过 400 行的文件只做不加净行的改动（`BS/project_write_locks_test.go` 405、`ES/collaboration/h9-intake-list-page.spec.ts` 408 不碰）。设计文档、`tools/keywords.json` 不按 400 行拆，只改 spec 点名的。
- **范围**：只动各 Task 列的文件；`.github/`、`turbo.json`、`tools/go-test-shard.sh`、`server/migrations`、各 `package.json`、`pnpm-workspace.yaml`、锁文件、`go.mod`/`go.sum`、`web/`、`api/` 不动；`Makefile` 与 `knip.jsonc` 只 T4 的各一行（与说明）。快核十二项（spec §2.12）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下（之前 `python3 L/wait-containers.py`）；本机的代理 TUN（e2e 只用 `127.0.0.1`）；本机 WebKit 的 WindowServer 注销只重跑没跑到的配置；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P6)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`，移走的文件写在路径里）。实现代理不推送、不合并。

## Review Focus

1. **分母与读法**（T3、T4，R2–R4）：分母恰是 M2–M8 设计“## 2. 用户故事”一节的 138 个；表外 17 个登记、不计；版本只算 `ES/` 下 `(page…)`、`(API…)`；三类理由的读法与每个编号的类（spec §2.4 的表）。钉：`t3-census` 与 `draft-census` 相同、`t4-parity` 的汇总。
2. **工具读得全、判得准**（T4，§2.5 的七条）：三种写法与三元式都读到；故事标题不在被读的调用里即失败；不跑的测试的标题失败；新的测试对象要教给工具；每个编号“两版或恰一条理由”，`lacks` 与实际相符，过期的理由失败；`ui` 要有页面版；Q1 的那一类只许七个；`until` 到期即失败；新补的对两版在不同的文件、导入并用到同一个 `EA/` 函数；“P6 之前已成对的 92 个不核”写在输出里。钉：自检的样本与十五个变异。
3. **补的版本是那个故事的那一版**（T5–T8、T10）：每个新故事核的是 spec 写的那个行为、经真的页面（或接口），数据库断言调与另一版同名的函数；抽出的断言不改意思（同样的查询与期望值）；收尾照 P4。钉：每对的工具一级变异与每个新故事的性质一级变异。
4. **改标签照实**（T9，R5、R11）：改了标签的故事确实核着那一行的格（G17 的 walt、H18 的目录驱动的删除、H19 的只看自己的访客）；W9 的页面一格原样移出；各配置的 `--list` 前后相同；F4 的类与它的理由。请审查者对着设计 §2 的那一行判“代表的格”够不够，与 F4 标为页面版对不对。
5. **N2 与 slug 守卫**（T2，R10）：照键判、两条对照的变异证差；slug 守卫只拒不像 slug 的参数、在锁工作区之前、次序不变。钉：RED 与两个变异。
6. **余量**（T3、mid、T10、T11）：增量按作业、按映像；至多约 69.3%（底）与 e2e (2) 约 65.7%。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 一个标签照键判 `ownLockOrder` 的成员 | `t2-locks` | `t2-mut-empty-catalog`（`asset` 的值改 `nil`）→ 只纯单元一格的 ②；对照 `t2-mut-empty-catalog-old`（同时改回 `!= nil`）→ 另有 `TestWritesOnAProjectAreEachShape` | `BS/planning_write_locks_test.go`、`BS/project_write_locks_test.go` | T2 |
| 不像 slug 的参数即“没有这个工作区”、不查 | `t2-go`、`t2-pg`（RED `t2-red-app`、`t2-red-pg`） | `t2-mut-slug-passes`（守卫恒假）→ 两个包新加的两行；`t2-mut-slug-refuses-all`（守卫恒真）→ 已有的 app“never a member”“the commit failed”与 bootstrap“never a member”“the commit refused” | `SV/modules/workspace/app/reactivate_member.go` | T2 |
| 工具读三种写法与三元式 | `t4-parity`（自检） | `t4-mut-samples-wrapper`（调用名单去掉 `pageFileStory`）、`-merged`（标题的 “, ” 列表去掉）、`-ternary`（第一个参数只取第一个字面量）→ “reads its samples wrongly” | `tools/parity.mjs` | T4 |
| 分母照设计的表 | `t4-parity` | `t4-mut-design-row`（`M7-design.md` 的 `\| H21 \|` 改 `\| H22 \|`）→ H21 的登记不在分母、H22 没有去处 | `docs/v0/M7-collaboration/M7-design.md` | T4 |
| 每个标题的编号都有来处 | `t4-parity` | `t4-mut-title-unknown`（`h17-recent-visits.spec.ts` 的 `H17 (API):` 改 `H27 (API):`）→ H27 不在分母也不在表外 | `ES/collaboration/h17-recent-visits.spec.ts` | T4 |
| 不跑的测试不是版本；新的测试对象要教给工具 | `t4-parity` | `t4-mut-skip`（`a14-session-cleanup.spec.ts` 的 `test("A14:` 改 `test.skip("A14:`）→ “a story title on a test that does not run”；`t4-mut-extend`（`s3-world.ts` 的 `export const s3Test =` 改 `export const s3Story =`）→ “a test object the tool does not read” | 两个 e2e 文件 | T4 |
| 每个编号两版或恰一条理由、理由照实 | `t4-parity` | `t4-mut-reason-missing`（A13 的 `id` 改 `A99`）→ A13 没有去处、A99 不在分母；`t4-mut-lacks`（A13 的 `lacks` 少 `API`）→ 不符；`t4-mut-stale`（P9 的 `id` 改 `P8`）→ P8 有两版、理由过期；`t4-mut-class-ui`（K2 的类改 `ui`）→ `ui` 要有页面版、没有接口版；`t4-mut-closeout-other`（A14 的类改 Q1 的那一类）→ 只许七个；`t4-mut-until-expired`（K13 的 `until` 改 `M8/P6`）→ 到期；`t4-mut-outside`（表外的 `S5` 改 `S9`）→ S9 没有标题、S5 没登记 | `tools/parity.json` | T4 |
| 阶段的比较只有一处、两个工具都用 | `t4-parity`、`t4-keywords` | `t4-mut-phase-compare`（`comparePhase` 恒为 0）→ `parity.mjs` 的 `until` 条目都到期、`keywords.mjs` 的例外都到期，两者 exit 1 | `tools/phase.mjs` | T4 |
| 新补的对两版导入同名的断言 | `t5-parity` | `t5-mut-f1-shared`（`f1-upload-page.spec.ts` 不导入 `storedAssetOf`、改用内联的查询）→ 工具失败在 F1；T6–T10 各对同法（`t6-mut-f2-shared`、`t7-mut-f13-shared`、`t7-mut-f14-shared`、`t5-mut-f3-shared`、`t8-mut-g14-shared`、`t8-mut-g18-shared`、`t9-mut-w9-page-import`、`t9-mut-h19-shared`、`t10-mut-k12-import`、`t10-mut-k7-import`） | 各页面版的文件 | T5–T10 |
| F1 页面版：上传经确认、绑定、字节相同 | `t5-e2e` | `t5-mut-f1-no-complete`（网页的附件上传不发确认，照实挑恰一次的锚点）→ F1 (page) 的 `storedAssetOf` 一句 | `web/apps/web/core/store/asset/` 下的那一处 | T5 |
| F3：定稿之后的旧 PUT 换不掉字节 | `t5-e2e` | `t5-mut-f3-replay`（本地存储在已定稿之后照收 PUT）→ F3 两版的 409 与 `assetRowOf` 一句 | `SV/modules/asset/adapter/local/` 下的那一处 | T5 |
| F2：超限、长度不符、篡改的签名被拒 | `t6-e2e` | `t6-mut-f2-limit-server`（准备不核上限）→ F2 (API) 的 413；`t6-mut-f2-limit-web`（上传策略不核上限）→ F2 (page) 的“不发准备”；`t6-mut-f2-signature`（本地存储不核签名）→ F2 (API) 的 403 | `SV/modules/asset/` 的准备与本地存储、`web/apps/web/core/store/asset/upload-policy.ts` | T6 |
| F13：降为访客之后写不进、离开之后读不到 | `t7-e2e` | `t7-mut-f13-guest-write`（资产的写不复核宿主上的权）→ F13 两版的 403 与 `assetCountOf` 一句 | `SV/modules/asset/app/` 的那一处 | T7 |
| F14：删评论给它的文件盖删除 | `t7-e2e` | `t7-mut-f14-stamp`（删评论不给它的文件盖删除）→ F14 两版的 `commentFileStampOf` 一句 | 评论删除的连带那一处（照实） | T7 |
| G14：删迭代摘下成员关系、记动态 | `t8-e2e`、`t8-m6-pages-*` | `t8-mut-g14-keep-membership`（删迭代不摘下成员关系）→ G14 两版的 `expectCycleRows` 一句 | `SV/modules/` 里迭代删除的连带（照实） | T8 |
| G18：开关关着时照读 | `t8-e2e`、`t8-m6-pages-*` | `t8-mut-g18-read-off`（关着时读也拒）→ G18 两版的“照读”一句 | `SV/modules/planning/app/` 的开关判断（照实） | T8 |
| 改了标签的对照实成对 | `t9-parity`、`t9-configs-list` | `t9-mut-g17-title`（G5 页面版的标题去掉 G17）→ 工具失败在 G17；`t9-mut-f4-label`（F4 改回 `(browser)`）→ 工具失败在 F4；`t9-mut-h19-own-only`（工作区列表对只看自己的访客也列别人的，照实挑）→ H13、H19 两版的 `expectIssuePage` 一句 | 两个 e2e 文件；`SV/modules/issue/` 的列表查询 | T9 |
| K1：密钥只此一次、列与取不带 | `t10-e2e` | `t10-mut-k1-secret-listed`（列与取的回答也带密钥）→ K1 (API) 的“只此一次”一句 | `SV/modules/webhook/` 的读的映射（照实） | T10 |
| K6：非所有者的改即接管 | `t10-e2e`、`t10-m8-pages-*` | `t10-mut-k6-no-takeover`（非所有者的改不换所有者）→ K6 两版的 `webhookRowOf` 一句 | `SV/modules/webhook/app/` 的改（照实） | T10 |
| K9：建与改时拒元数据地址 | `t10-e2e`、`t10-m8-pages-*` | `t10-mut-k9-metadata`（固定拒绝表少了元数据地址）→ K9 两版的拒一句 | `SV/platform/outbound/` 或 `webhook` 的地址规则（照实） | T10 |
| K7：投递记录只给行的所有者 | `t10-e2e`、`t10-m8-pages-*` | `t10-mut-k7-log-owner`（记录的读不按行的所有者筛）→ K7 (page) 的列出一句 | `SV/modules/webhook/` 的记录读（照实） | T10 |

T1、T3、T11 不加守卫，没有变异。变异的命令：工具 `node tools/parity.mjs`（期望 exit 1，输出里那一条指着变异的编号）；Go `cd server && go test -count=1 -run '<名>' <包>`；e2e 见“本段的纪律”。“照实挑”= 实现代理读码找恰出现一次的锚点，写台账（文件:行与为什么这一处就是那个性质），找不到就停下报告。

## Tasks

11 个 Task（设计估约 12 个，`D:458`；T1、T2 是 P5 交来的）。检查点 0、mid、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T11 的 Step 4–5 是主控的。负责人答 spec §7 Q1 之前 T4 以 `until: "M8/P7"` 登记那七个，答了照答改（至迟 T11）。

### T1 P5 的回填、phase 与本段阶段记录的骨架（spec §2.1）

**Files**（6 个）：
- Modify（5）：`SR5`（`docs/v0/M8-open-release/reviews/P5-correctness-review.md`：状态行、§5 的检查点 1 一行与作业表三行、§9 的引言、§9.3–9.5）；`docs/v0/M8-open-release/specs/P5-correctness.md`（抬头、`:108` 之后一行）；`docs/v0/M8-open-release/plans/P5-correctness.md`（抬头、`:131` 之后一行）；`D`（`:524`）；`tools/keywords.json`（`:2`）
- Create（1）：`docs/v0/M8-open-release/reviews/P6-parity-review.md`（`SR` 骨架）

**Interfaces：** 无。

- [ ] **Step 1 基线**：`git rev-parse HEAD 8439bdcf^1 8439bdcf^2 248161ae f8ccba41 53102492 d716546d 3fb3cc6a 0b162278`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P6-parity/bin`）；`t1-default-list`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list | tail -1'`，“Total: 628 tests in 210 files”）；`t1-p5-verify`（`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P5-integration-20261211` 的文件数）。
- [ ] **Step 2 重核**：`t1-p5-numbers`（台账脚本 `L/t1-p5-numbers.py`：读 `A/cp1-*`、`cp1b-*`、`fin-*` 的收据的 `exit_code`、`inputs_unchanged`、`head`；`A/ci-ci2`、`ci-fin`、`ci-main` 的 `summary.txt` 与 `jobs.json`——七个作业的结论、HEAD、映像、秒数与各步，bootstrap 逐个作业日志以 `/usr/bin/grep -H` 读；`A/review-limited.md` 的结论；`A/progress.md` 末十五行）。与 spec §2.1 不符，以原件为准、写台账。
- [ ] **Step 3 回填**（spec §2.1 第 1–6 项）：`SR5` 各处、P5 spec 与 plan、`D:524`（`wc -l D` 前后都 771）。
- [ ] **Step 4 phase 与 `SR` 骨架**（第 7、8 项）；`t1-keywords`（`node tools/keywords.mjs`）。
- [ ] **Step 5 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-design-lines`（771）；提交 `docs(M8/P6): P5 的收尾回填（检查点 1 与分支 CI 2、限定复核 9.3、终检与最终分支 CI 9.4、合并与 main CI 9.5；作业表三行；P5 spec 与 plan 抬头完成、限定复核 N1 的两行；设计 §14 的 P5 一行完成）；phase 改 M8/P6；P6 阶段记录的骨架`。

### T2 限定复核的 N2 与 `reactivate-member` 的 `--slug`（spec §2.2）

**Files**（5 个）：Modify：`BS/project_write_locks_test.go`（`:143`，净行 0）、`BS/planning_write_locks_test.go`（`:383`）、`SV/modules/workspace/app/reactivate_member.go`（守卫与说明）、`SV/modules/workspace/app/reactivate_member_test.go`（两行）、`BS/reactivation_test.go`（两行）

**Interfaces：** 无（守卫在用例里，读 `domain.CheckSlug`）。

- [ ] **Step 1 N2**：两处改照键判；`t2-locks`（`cd server && go test -count=1 -run '^(TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog|TestWritesOnAProjectAreEachShape|TestEachWriteOnAProjectSharesItsWorkspaceFirst)$' ./internal/bootstrap`）；`t2-mut-empty-catalog`、`t2-mut-empty-catalog-old`（台账写各自失败的格）。
- [ ] **Step 2 RED**：两个包各加两行；`t2-red-app`（`go test -count=1 -run TestReactivateMemberRefusals ./internal/modules/workspace/app`：两行多一笔 `LockWorkspaceBySlug`）；`t2-red-pg`（`-run '^TestWorkspacesReactivateMemberErrors$' ./internal/bootstrap`：两行答 22021 一类的数据库错误）。
- [ ] **Step 3 改与 GREEN**：`reactivate_member.go` 在 `LockWorkspaceBySlug` 之前 `domain.CheckSlug(slug) == domain.SlugInvalid` 即 `ErrSlugNotFound`，说明引“M8 P6 spec §2.2”；`t2-go`、`t2-pg`；`t2-mut-slug-passes`、`t2-mut-slug-refuses-all`；`t2-lint-go`（`make lint-go BIN_DIR=…`）；`t2-shard1`（`make test-shard SHARD=1 SHARDS=3`）。
- [ ] **Step 4**：两个提交——`test(M8/P6): 锁序目录的名单照键判一个标签在不在（限定复核 N2）；空目录时仍排除、由纯单元一格的 ② 报`；`fix(M8/P6): nerve workspaces reactivate-member 对不像 slug 的参数（不是 UTF-8、含 NUL）答“没有这个工作区”、不查（P5 限定复核的观察 ③，与 P5 M3 的邮箱同一个缺陷）`；之后 `t2-server-files`（`sh -c 'git diff --name-only 8439bdcfc80bb2c9d08e7a58e19809660ab3fe13..HEAD -- server api | sort > .superpowers/sdd/M8-P6-parity/t2-server-files.txt'`，恰是这五个）。

### T3 基线（spec §2.3；只出台账）

**Files**：仓库的文件 0 个。Create（台账）：`L/t3-*`

**Interfaces：**
- Produces：T4–T10 的“前”：628、`t3-census`、各配置的 `--list` 末行、`t3-lint-web` 的本机秒数、`t3-e2e-json` 的每条时长、余量的底。

- [ ] **Step 1 名单**：`t3-default-list`（628 / 210）；`t3-census`（`node .superpowers/sdd/M8-P6-parity/census.mjs --json .superpowers/sdd/M8-P6-parity/t3-census.json`，与 `draft-census` 逐数相同）；`t3-configs-list`（默认、`m5-content`、`m5-s3`、`m6-pages`、`m7-pages`、`m8-pages` 各自 `--list` 的末行，写进 `L/t3-configs-list.txt`）；`t3-go-shards`（`python3 -I L/shard-of.py TestWorkspacesReactivateMemberErrors`）。
- [ ] **Step 2 门禁与余量的前**：`t3-lint-web`（`make lint-web` 的本机秒数）；`t3-e2e-json`（`sh -c 'make build && cd e2e && PLAYWRIGHT_JSON_OUTPUT_NAME=$PWD/../.superpowers/sdd/M8-P6-parity/t3-e2e.json NERVE_VERSION=0.1.0-dev pnpm exec playwright test --reporter=list,json'`；一套容器，628 passed）；`t3-margin-dry`（`python3 -I L/p6-margin.py --server 0,0,0 --web 0 --e2e 0,0`）。
- [ ] **Step 3**：`Task 3: complete (no commits; L/t3-*)`。

### 检查点 0（主控，T3 之后、T4 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（`/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 628 passed。

### T4 机械检查：`tools/parity.mjs` 与 `tools/parity.json`（spec §2.5）

**Files**（6 个）：Create：`tools/parity.mjs`、`tools/parity.json`、`tools/phase.mjs`；Modify：`tools/keywords.mjs`（导入 `phase.mjs`，删去搬走的三个）、`Makefile`（`lint-web` 一行与说明）、`knip.jsonc`（`:10` 的 `entry` 一项与说明）

**Interfaces：**
- Produces：`tools/phase.mjs` 导出 `PHASE_RE`、`parsePhase(spec)`、`comparePhase(a, b)`（与 `keywords.mjs:23-37` 逐字相同的语义）；`node tools/parity.mjs` exit 0 / 1 与汇总；`TP` 的形状（spec §2.5）。T5–T10 只改 `TP` 的 `pairs` 与 `reasons`。

- [ ] **Step 1 搬阶段的解析**：`phase.mjs`；`keywords.mjs` 改导入；`t4-keywords`（`node tools/keywords.mjs` 照过、命中与例外的数与 `t3` 时相同——先以 `node tools/keywords.mjs` 在 T3 的树上跑一次记 `t4-keywords-before`）。
- [ ] **Step 2 工具与登记**：`parity.mjs` 照 spec §2.5 的七条与自检的样本；`TP` 照 spec §2.4 的表与 §2.5 的“T4 时的 `TP`”（`why` 写依据与出处，照 spec §2.4 的“依据”一列；表外 17 个的 `source` 与 `why`；Q1 照负责人的答，未答则 `until: "M8/P7"`）；`t4-parity`（`node tools/parity.mjs`：分母 138、表外 17、两版 92、`pairs` 0、“P6 之前已成对的 92 个不核”；与 `t3-census` 的数逐个相同）；`wc -l tools/parity.mjs`（400 之内）。
- [ ] **Step 3 放进 lint**：`Makefile` 的 `lint-web`、`knip.jsonc`；`t4-lint-web`（`make lint-web`：根的 `//#check:lint` 与 `//#check:format` 也查 `tools/`）、`t4-knip`（`make knip`）。
- [ ] **Step 4 变异**：`t4-mut-samples-wrapper`、`-merged`、`-ternary`、`-design-row`、`-title-unknown`、`-skip`、`-extend`、`-reason-missing`、`-lacks`、`-stale`、`-class-ui`、`-closeout-other`、`-until-expired`、`-outside`、`-phase-compare`（plan 的“性质与变异”；每条 `node tools/parity.mjs` exit 1 且输出里那一条指着变异的编号，`-phase-compare` 另跑 `node tools/keywords.mjs` 也 exit 1；台账写每条的输出行）。
- [ ] **Step 5**：`t4-makefile-lines`（`sh -c 'git diff -U0 8439bdcfc80bb2c9d08e7a58e19809660ab3fe13 -- Makefile | grep -E "^[-+]" | grep -v -E "^(\+\+\+|---) " > .superpowers/sdd/M8-P6-parity/t4-makefile-lines.txt'`）、`t4-knip-lines`（同法于 `knip.jsonc`）；提交 `feat(M8/P6): 对等验收的机械检查——tools/parity.mjs 读各 M 设计 §2 的故事表（138 个编号）与 e2e 的 Playwright 标题（包装函数、合并编号、模板字符串与三元式），逐号判两版或登记的理由（tools/parity.json：命令行、任务、纯界面，到期的条目），核本段新补的对两版导入同名的断言；进 make lint-web；阶段的解析抽到 tools/phase.mjs 与关键词守卫共用`。

### T5 F1 与 F3 的页面版（spec §2.6 第 1、2 项）

**Files**（7 个）：Create：`ES/files/f1-upload-page.spec.ts`、`ES/files/f3-publication-page.spec.ts`；Modify：`EA/storage.ts`（`storedAssetOf`、`assetRowOf`）、`ES/files/f1-upload.spec.ts`（加断言）、`ES/files/f3-publication.spec.ts`（`rows()` 改调）、`E/playwright.m5-content.config.ts`（`testMatch` 加两个）、`TP`

**Interfaces：**
- Produces：`storedAssetOf(db, id): Promise<{ purpose; name; size; is_uploaded; is_bound }>`、`assetRowOf(db, id): Promise<unknown[]>`（`to_jsonb` 的那一行）。

- [ ] **Step 1 抽断言**：两个函数；接口版改调、加断言；`t5-api`（`f1-upload.spec.ts`、`f3-publication.spec.ts` 默认配置 chromium 照过）。
- [ ] **Step 2 写页面版**（spec §2.6；`watchPage` 在第一次导航之前、收尾照 P4、`127.0.0.1`）；`t5-build`；`t5-e2e`（两个新文件默认配置 chromium）；`t5-m5-content-cf`、`t5-m5-content-webkit`（`--config=playwright.m5-content.config.ts files/f1-upload-page files/f3-publication-page`，webkit 单独 `--workers=2`）；`t5-lint-web`。
- [ ] **Step 3 `TP` 与变异**：F1、F3 进 `pairs`、删 `until`；`t5-parity`；`t5-mut-f1-shared`、`t5-mut-f3-shared`（工具一级）；`t5-mut-f1-no-complete`、`t5-mut-f3-replay`（性质一级，`make build`）。
- [ ] **Step 4**：提交 `test(M8/P6): F1、F3 的页面版——工作项页上的附件经准备、发送、确认绑定一次、下载的字节相同；页面自己的 PUT 在定稿之后重放被拒、字节不变；断言 storedAssetOf、assetRowOf 抽进 assert/storage.ts、两版同名；m5-content 三个引擎`。

### T6 F2 的两版（spec §2.6 第 3 项）

**Files**（5 个）：Create：`ES/files/f2-refusals.spec.ts`、`ES/files/f2-refusals-page.spec.ts`；Modify：`EA/storage.ts`（`issueAssetsOf`）、`E/playwright.m5-content.config.ts`（加一个）、`TP`

**Interfaces：**
- Produces：`issueAssetsOf(db, issueId): Promise<{ name; size; is_uploaded }[]>`。

- [ ] **Step 1 写**（超限 413、长度不符、篡改的签名 403；页面就地说太大、不发准备、之后照常上传）；`t6-build`；`t6-e2e`；`t6-m5-content-cf`、`-webkit`；`t6-lint-web`。
- [ ] **Step 2 `TP` 与变异**：F2 进 `pairs`、删 `until`；`t6-parity`；`t6-mut-f2-shared`；`t6-mut-f2-limit-server`、`-limit-web`、`-signature`（`make build`）。
- [ ] **Step 3**：提交 `test(M8/P6): F2 的两版——超过上限的附件经接口答 413、在页面上就地说太大且不发准备；另一个长度的 PUT 与改过的签名被存储拒、什么也没存；断言 issueAssetsOf 两版同名`。

### T7 F13 与 F14 的页面版（spec §2.6 第 4、5 项）

**Files**（7 个）：Create：`ES/files/f13-permissions-page.spec.ts`、`ES/files/f14-deletion-page.spec.ts`；Modify：`EA/storage.ts`（`assetCountOf`、`commentFileStampOf`）、`ES/files/f13-permissions.spec.ts`（两处改调）、`ES/files/f14-deletion.spec.ts`（两处改调）、`E/playwright.m5-content.config.ts`（加两个）、`TP`

**Interfaces：**
- Produces：`assetCountOf(db): Promise<number>`、`commentFileStampOf(db, assetId): Promise<unknown[]>`（与接口版的那个查询同列）。

- [ ] **Step 1 抽断言**；`t7-api`（接口版照过）。
- [ ] **Step 2 写页面版**；`t7-build`；`t7-e2e`；`t7-m5-content-cf`、`-webkit`；`t7-lint-web`。
- [ ] **Step 3 `TP` 与变异**：F13、F14 进 `pairs`、删 `until`；`t7-parity`；`t7-mut-f13-shared`、`-f14-shared`；`t7-mut-f13-guest-write`、`-f14-stamp`（`make build`）。
- [ ] **Step 4**：提交 `test(M8/P6): F13、F14 的页面版——降为访客之后在同一页传附件被拒、行数不变，离开项目之后下载答找不到；在页面上删带附件的评论，文件与评论同一时刻同一人盖上删除、新的授权 404、工作项自己的附件不变；断言 assetCountOf、commentFileStampOf 抽进 assert/storage.ts`。

### mid（主控，T7 之后、T8 之前）

- [ ] `sh L/gates.sh mid`；`mid-e2e-json`（同 `t3-e2e-json` 的式子）；F 的五个新故事的每条秒数对 `t3-e2e-json`，`mid-margin`（`python3 -I L/p6-margin.py --server 0.2,0.2,0 --web <t4-lint-web − t3-lint-web> --e2e <F 的合计>,<F 的合计>`）。

### T8 G14 与 G18 的页面版（spec §2.7）

**Files**（3 个）：Create：`ES/planning/g14-delete-planning-page.spec.ts`、`ES/planning/g18-cycles-switch-page.spec.ts`；Modify：`TP`

**Interfaces：** 用 `EA/issue-planning.ts` 的 `expectCycleRows`、`cycleLeft`、`expectPlanningActivity` 与 `EA/planning.ts` 的 `expectCycles`（已有）。

- [ ] **Step 1 写**；`t8-build`；`t8-e2e`；`t8-m6-pages-cf`、`-webkit`（`--config=playwright.m6-pages.config.ts planning/g14-delete-planning-page planning/g18-cycles-switch-page`）；`t8-lint-web`。
- [ ] **Step 2 `TP` 与变异**：G14、G18 进 `pairs`、删 `until`；`t8-parity`；`t8-mut-g14-shared`、`-g18-shared`；`t8-mut-g14-keep-membership`、`-g18-read-off`（`make build`）。
- [ ] **Step 3**：提交 `test(M8/P6): G14、G18 的页面版——在迭代列表上删掉 Sprint，工作项照在、在那一刻被移出并记一条动态；迭代关着时 Sprint 的页照开、不给改，再打开都照旧；m6-pages 三个引擎`。

### T9 改标签的对（spec §2.8）

**Files**（12 个）：Create：`ES/workspace/w9-deactivation-page.spec.ts`；Modify：`ES/workspace/w9-deactivation.spec.ts`、`ES/planning/g5-cycle-progress.spec.ts`、`ES/planning/g5-cycle-progress-page.spec.ts`、`ES/planning/g12-module-progress.spec.ts`、`ES/planning/g12-module-progress-page.spec.ts`、`ES/workspace/w3-workspace-settings.spec.ts`、`ES/workspace/w3-workspace-settings-page.spec.ts`、`ES/collaboration/h13-workspace-list.spec.ts`、`ES/collaboration/h13-workspace-list-page.spec.ts`、`ES/files/f4-s3-storage.spec.ts`、`TP`

**Interfaces：** 无。

- [ ] **Step 1 改**：spec §2.8 第 1–5 项；W9 的页面一格原样移出（台账记移出前后的 `diff`：除了导入不差一字）；H13 页面一格加的一句。
- [ ] **Step 2 核**：`t9-build`；`t9-e2e`（十一个文件默认配置 chromium）；`t9-m6-pages-cf`、`-webkit`（`planning/g5-cycle-progress-page planning/g12-module-progress-page`）；`t9-m7-pages-cf`、`-webkit`（`collaboration/h13-workspace-list-page`）；`t9-configs-list`（与 `L/t3-configs-list.txt` 比：默认多一个文件、条数不变，别的配置条数不变）；`t9-lint-web`。
- [ ] **Step 3 `TP` 与变异**：W9、G17、H18、H19 进 `pairs`，F4 改 `ui`；`t9-parity`；`t9-mut-g17-title`、`-w9-page-import`、`-h19-shared`、`-f4-label`（工具一级）；`t9-mut-h19-own-only`（`make build`）。
- [ ] **Step 4**：提交 `test(M8/P6): 改标签成对——W9 的接口版（就是那条，未标注）与移出的页面一格；G17 以 G5、G12 的两版里只看自己的访客的计数、H18 以 W3 的两版里目录驱动的删除、H19 以 H13 的两版里只看自己的访客（页面一格加 expectIssuePage）成对；F4 标为 (page, browser)、归纯界面`。

### T10 Webhook 的对（spec §2.9）

**Files**（6 个）：Create：`EA/webhook.ts`、`ES/webhook/k1-webhooks.spec.ts`；Modify：`ES/webhook/k12-webhook-pages.spec.ts`、`ES/webhook/k12-webhook-detail-pages.spec.ts`、`ES/webhook/k2-webhook-delivery.spec.ts`、`TP`

**Interfaces：**
- Produces：`webhookRowOf(db, id)`、`secretSealedOf(db, id, secret)`、`deliveryLogsOf(db, webhookId)`（spec §2.9 第 1 项）。

- [ ] **Step 1 抽断言**：三个函数，三个已有文件改调；`t10-existing`（`k2-webhook-delivery.spec.ts` 默认 chromium、两个 K12 文件 `m8-pages` chromium 照过）。
- [ ] **Step 2 接口版与改标签**：`k1-webhooks.spec.ts` 三条；三格改标签；`t10-build`；`t10-e2e`（四个文件默认配置 chromium）；`t10-m8-pages-cf`、`-webkit`；`t10-lint-web`。
- [ ] **Step 3 `TP` 与变异**：K1、K6、K7、K9、K12 进 `pairs`、删 `until`；`t10-parity`（`until: "M8/P7"` 只剩 Q1 未答的七个或没有）；`t10-mut-k12-import`、`-k7-import`；`t10-mut-k1-secret-listed`、`-k6-no-takeover`、`-k9-metadata`、`-k7-log-owner`（`make build`）。
- [ ] **Step 4 数与余量**：`t10-default-list`（末行写进 `L/t10-default-total.txt`）；`t10-e2e-json`（整套，同 `t3-e2e-json` 的式子）；`t10-margin`（`python3 -I L/p6-margin.py --server 0.2,0.2,0 --web <…> --e2e <按文件落片的两片增量>`），过八成即停、报告。
- [ ] **Step 5**：提交 `test(M8/P6): Webhook 的对——K1、K6、K9 的接口版（建、列、取、改、换密钥、删与拒；非所有者的改即接管；建与改时拒元数据地址）标 K12，K12 的页面三格标 K1/K9、K6、K7；断言 webhookRowOf、secretSealedOf、deliveryLogsOf 抽进 assert/webhook.ts`；之后 `t10-e2e-files`、`t10-tools-files`（`git diff --name-status 8439bdcfc80bb2c9d08e7a58e19809660ab3fe13..HEAD -- e2e | sort`、`-- tools | sort` 写进台账，主控核）。

### 分支 CI 1（主控，T10 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p6 <全 SHA>`；`ci1-fetch`（`bash L/ci-fetch.sh ci1 <run>`）。核：七个作业全绿；e2e 的条数；新故事落哪一片与各自的墙钟；web (1) 的 Lint 一步含 `parity.mjs` 的输出；server 三路、web 两片与 e2e 两片按映像记；`python3 -I L/p6-margin.py` 以实测重算。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T11 文档、检查点 1 与分支 CI 2（Step 1–3 实现代理，Step 4–5 主控）

**Files**（2 个）：Modify：`D`（`:23`、`:458`、`:470`、`:525`，Q1 的答若已有、照答改 K17 与 `:470` 的一句）；`SR` §1–§8。Q1 若此时才答：另加 `tools/parity.mjs`、`TP`（类名或排除名单）——至多 4 个。

- [ ] **Step 1 余量**：`t11-margin`（以分支 CI 1 与本机的实测跑 `L/p6-margin.py`），写进 `SR` §6。
- [ ] **Step 2 文档**：spec §2.10 的各处；`SR` §1–§8（§4.2 写 `t3-census` 与 `t11-parity` 的输出；§7 照 spec §5）；`t11-parity`（`node tools/parity.mjs` 的汇总：两版 108、各类的数、`until` 只剩 K13、K15）；`t11-design-lines`（`sh -c 'wc -l < docs/v0/M8-open-release/M8-design.md | tr -d " " > .superpowers/sdd/M8-P6-parity/t11-design-lines.txt'`）。
- [ ] **Step 3 检查与提交**：`t11-doc-links`、`t11-keywords`、`t11-lint-web`；提交 `docs(M8/P6): P6 的阶段记录；设计的对等之数照实（分母 138：两版 108、命令行 5、任务 9、纯界面 7、收尾与发布 7、之后的阶段 2）；设计 §14 的 P6 一行`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项门禁，再 `m8-pages` 在 chromium 与 firefox、webkit 单独 `--workers=2`）；`sh L/extra-pages.sh cp1 8439bdcfc80bb2c9d08e7a58e19809660ab3fe13`；`bash L/cp1-quick.sh cp1`（十二张收据）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账（终检的基）。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2 <run>`；与 `cp1-…` 的数相符；`SR` §5 加这一行；以实测重算余量，任一过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；另请它对着各 M 设计 §2 的表核 `TP` 的每一条（类与依据照实、表外的来处）、对着 `D:470` 核工具的七条与输出、对着设计 §2 的那一行核 G17、H18、H19 的“代表的格”与 F4 的类；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。修复轮改了 e2e、tools 或 server 的，`cp1-quick.sh` 的范围列表照改（新的 `fx-…` 列表、主控 Ruling）。
3. 终检：`final.sh fin`、`sh L/extra-pages.sh fin <检查点 1 的 HEAD>`、`bash L/cp1-quick.sh fin`；最终分支 CI（照 T11 Step 5）；`git merge --no-ff codex/m8-p6`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核，各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P6-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P6 一行与 `SR` §9 合并之后的几项由下一段（P7a）的 T1 回填。

**超限时的拆法**：现在 11 个 Task（T1 6、T2 5、T3 0、T4 6、T5 7、T6 5、T7 7、T8 3、T9 12、T10 6、T11 2–4 个文件，都在 50 个的停线之内）。补的一版暴露页面与接口落库的差、要另插修根因的 Task 时，每一处一个 Task（插在发现它的 Task 之后）；到 16 为止；再多停下报告主控，届时照 spec 末的“P6a 工具与改标签、P6b 补的版本”拆。
