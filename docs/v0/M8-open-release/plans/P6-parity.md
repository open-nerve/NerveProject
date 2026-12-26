# M8 / P6 plan：完整的对等验收

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P5 的做法；全部 Task 之后一次只读的整分支审查，审查者用 `fable`（负责人 2026-12-09；fable 受限时主控问负责人））；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-12：合并 `12fae1b1`（`--no-ff`），main CI 48931050239 attempt 1 七个作业全绿；12 个 Task 照本 plan，整审之后另有修复轮两批 12 个提交与阶段记录的 `f69677e9`，见阶段记录 §9.1–9.2；检查点 1、分支 CI 2、终检与最终分支 CI 48927982588 全过或全绿，阶段记录 §5、§9.4；步骤的勾选不回填，各 Task 的证据见 spec §4 的出处与[阶段记录](../reviews/P6-parity-review.md)；限定复核交来的 R1、R3、N1、N2 由 P7a 的 T1 做，R2、R4、N3 与阶段记录 §9.3–9.5 由 P7a 的 T1 回填）。起草（2026-12-11），经预检 [re-117](../../../reviews/re-117-M8P6预检.md) 与负责人 2026-12-12 的两问修订、再经限定复核 [re-118](../../../reviews/re-118-M8P6预检复核.md) 修订（2026-12-12）：可执行；实施之后 T12 照台账里主控的 Ruling 与各 Task 的偏离改实（2026-12-12，[阶段记录](../reviews/P6-parity-review.md) §8；步骤不勾，“性质与变异”表不改，实际的失败处在阶段记录 §4.8）。

**Goal：** 把 K17（`D:48`）做全：分母（M2–M8 设计 §2 的故事表，138 个编号）的每个编号要么两版、调 `pairs` 点名的同一个断言函数，要么在 `tools/parity.json` 里写明理由；`tools/parity.mjs` 守住，放进 `make lint-web`。改标签成对 W9、G17、H18、F4；补 F1、F3、F13、F14、G14、G18 的页面版，F2 的两版，F18、K1、K6、K9 的接口版，K7 的页面一侧；另做 P5 交来的 T1（回填、N1）与 T2（N2、`reactivate-member --slug`）。

**Architecture：** 工具：`tools/parity.mjs`（入口：登记、规则 4–7、输出）与 `tools/parity-read.mjs`（读设计、标题与导入，规则 1–3 与样本），Node 内置模块；`tools/parity.json`（登记，五个类里 `closeout`、`crosscut` 是闭名单）；`tools/phase.mjs`（与 `keywords.mjs` 共用的阶段解析）；`Makefile` 的 `lint-web` 一行、`knip.jsonc` 一行。e2e：`e2e/fixtures/assert/storage.ts` 加五个函数、新 `e2e/fixtures/assert/webhook.ts`；新故事 11 个文件（W9 移出的页面一格、F 五个页面版与 F2 的接口版、F18 的接口版、G14、G18 的页面版、`k1-webhooks.spec.ts`）；改标签八个文件；`m5-content`、`m5-demo` 与默认配置的文件名单。服务端：`workspace/app/reactivate_member.go` 的 slug 守卫；两个锁序测试的 N2。网页、契约、CI 与依赖不动、没有迁移。

**Tech Stack：** Node 24（`node:fs`、`node:path`，工具不加依赖）；Playwright 1.63 三个引擎；Go 1.27（pgx、`pgtest`）；PostgreSQL 18。

**Spec：** [P6 spec](../specs/P6-parity.md)（§2 是合同，§3 的 R1–R12 是裁定，§7 是负责人的决定与告知）；设计 [M8 设计](../M8-design.md) §1.1 的“对等”、§2 的 K17、§9、§10 末行、§12 的 P6 一行与“P6 的分母与机械检查”、§14、§15 J。缩写同 spec（`D`、`V`、`E`、`ES`、`EA`、`SV`、`BS`、`WEB`、`L`、`PR`、`SR`、`SR5`、`A`、`TP`）。台账 `L` = `.superpowers/sdd/M8-P6-parity/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”本段 `M8/P6`（T1 改）。
- K17（`:48`）：“对等：分母是各 M 设计 §2 的故事表加 K1–K19；每个编号要么有页面与接口两版、调同一组数据库断言，要么写明理由（允许的类别见 §12 的 P6）；机械检查守住”。
- P6 的分母与机械检查（`:470`）：“允许的理由只有三类：命令行（经 `nerve` 子命令）、任务（River 的周期任务或投递，没有用户的写）、纯界面（只有页面上的行为，没有接口可调）。”负责人 2026-12-12（§15 J）另加两个闭名单的类：“收尾与发布”只许 G20、H21、K17、K19；“横切的规则，由 Go 测试逐格核”只许 H19。
- 风险（`:398`）：“对等补版可能暴露页面与接口落库的差 | P6 逐条修根因，不改断言凑配对”。上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题（e2e 维持 C4，负责人 2026-12-10）；机械检查放进现有的 lint 步骤，不加 CI 作业；不放宽 CSP、不请求第三方、不把令牌存进浏览器；每个守卫有让它失败的变异，失败处是那个性质的断言；补的故事不放宽任何现有的夹具（`watchPage`、`requestsElsewhere`、`cspViolations`、`expectQuietConsole`）；合并用 `--no-ff`；一次只跑一套起容器的检查；不碰别的项目的容器；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读、用 fable；每段至多 16 个 Task；新测试守 P1b spec §2.3 的日期规则；文件超过 400 行先拆再加；不过度设计、删掉不用的代码；本机 WebKit 单独 `--workers=2`；代码与测试的注释引“M8 P6 spec §…”“M8 P6 spec R…”；`cp1-quick.sh` 的范围列表在之后任何改那一块的 Task 或修复轮之后都要重写，规则比的东西与记录的格式一致（P5 的教训）。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：T2 先写测试、留 RED，再改、GREEN；T4 的工具在今天的树上即绿（它读的是现状），证明是自检的样本与每条规则的变异；T5–T11 的故事写在产品之后（产品不改），证明是变异——每一对一个工具一级的（页面版里 `pairs` 点名的那个函数的导入改名 → `node tools/parity.mjs` 失败在那个编号），每个新故事一个性质一级的（改产品恰一处的锚 → 那一句失败）；T1、T3、T12 不加守卫。只有竞态才能杀死的变异不算。每个提交都绿（spec §2.13）。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `/usr/bin/grep -cF` 核、写台账；打印 `restored=yes`；跨两个文件的嵌套调用，先例 `A/progress.md:323`、`:336`）。改产品的 e2e 变异：命令是 `sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test <文件> --project=chromium'`（F18 加 `--config=playwright.m5-demo.config.ts`），`restored=yes` 之后 `make build` 回到入库的代码。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…`、`fix-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`；`git grep` 的“应为空”用 `-P` 或 `-w`，新文件先 `git add` 再核。
- **回归的边界**：既有断言不改，除了 spec §2.12 的总表点名的——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。**补的一版暴露页面与接口落库的差**（同一个断言对另一版不成立）：停下报告，不改断言、不放宽夹具（spec §2.4 末段）。超过 400 行的文件只做不加净行的改动（`BS/project_write_locks_test.go` 405、`ES/collaboration/h9-intake-list-page.spec.ts` 408 不碰）。设计文档、`tools/keywords.json` 不按 400 行拆，只改 spec 点名的。
- **范围**：只动各 Task 列的文件；`.github/`、`turbo.json`、`tools/go-test-shard.sh`、`server/migrations`、各 `package.json`、`pnpm-workspace.yaml`、锁文件、`go.mod`/`go.sum`、`web/`、`api/` 不动；`Makefile` 与 `knip.jsonc` 只 T4 的各一行（与说明）。快核十二项（spec §2.13）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下（之前 `python3 L/wait-containers.py`）；本机的代理 TUN（e2e 只用 `127.0.0.1`）；本机 WebKit 的 WindowServer 注销只重跑没跑到的配置；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P6)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`（主控换了模型时这一行随之换）；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`，移走的文件写在路径里）。实现代理不推送、不合并。

## Review Focus

1. **分母与读法**（T3、T4，R2–R4）：分母恰是 M2–M8 设计“## 2. 用户故事”一节的 138 个；表外 17 个登记、只有页面版的 6 个带 `ui`；版本只算 `ES/` 下 `(page…)`、`(API…)`；五个类的读法与每个编号的类（spec §2.4 的表）；两个闭名单恰是负责人定的五个编号。钉：`t3-census` 与 `draft-census` 相同、`t4-parity` 的汇总。
2. **工具读得全、判得准**（T4，§2.5 的七条）：三种写法与三元式都读到；规则 3 的两句——(a) 被读的调用的首参以编号开头的要解析得出（认出写错的标题），(b) 别处只有形如“标题的头”的才算“不在被读的调用里”（今天别处 261 个以编号开头的字面量都不报，两句今天都是 0 处，re-118 的探针）；导入的五种读法；不跑的测试的标题失败；新的测试对象要教给工具；每个编号“两版或恰一条理由”，`lacks` 与实际相符，过期的理由失败；`ui` 要有页面版；闭名单两边都核；`until` 到期即失败；新补的对两版在不同的文件、导入并用到点名的那个 `EA/` 函数；“P6 之前已成对的 92 个不核”写在输出里。钉：自检的样本与 T4 的变异。
3. **补的版本是那个故事的那一版、共用的是同一个性质**（T6–T11）：每个新故事核的是 spec 写的那个行为、经真的页面（或接口）；两版调 `pairs` 点名的函数核的是同一件事（F13 的访客上传被拒、K7 的“只给所有者”是本段为此加的格）；抽出的断言不改意思；收尾照 P4。钉：每对的工具一级变异与每个新故事的性质一级变异。
4. **改标签照实**（T5，R5、R11）：G17 的 walt、H18 只核工作区的删除盖章、F4 经 F9 的 `[local]` 与 `[s3]`；W9 的页面一格原样移出；各配置的 `--list` 对 `t3`。请审查者对着设计 §2 的那一行判这几格。
5. **N2 与 slug 守卫**（T2，R10）：照键判、两条对照的变异证差；slug 守卫只拒不像 slug 的参数、在锁工作区之前、次序不变。钉：RED 与两个变异。
6. **余量**（T3、mid、T11、T12）：增量按作业、按映像；至多约 69.3%（底）与 e2e (2) 约 66.0%。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 锚（恰一处） | Task |
|---|---|---|---|---|
| 一个标签照键判 `ownLockOrder` 的成员 | `t2-locks` | `t2-mut-empty-catalog` → 只纯单元一格的 ②；对照 `t2-mut-empty-catalog-old`（嵌套，另改回 `!= nil`）→ 另有 `TestWritesOnAProjectAreEachShape`（`createAsset` 漏进）、`TestEachWriteOnAProjectSharesItsWorkspaceFirst`（`:281-283`） | `BS/planning_write_locks_test.go:322` 的 `catalogOps(assetWrites, func(r assetWrite) string { return r.op })` → `nil`；`BS/project_write_locks_test.go:143` | T2 |
| 不像 slug 的参数即“没有这个工作区”、不查 | `t2-go`、`t2-pg`（RED `t2-red-app`、`t2-red-pg`） | `t2-mut-slug-passes`（守卫恒假）→ 两个包新加的两行；`t2-mut-slug-refuses-all`（守卫恒真）→ app 表的十行里八行（“no such account”“the account's lock failed”活着）、bootstrap 的“never a member”“the commit refused” | `SV/modules/workspace/app/reactivate_member.go` 的守卫 | T2 |
| 工具读三种写法、三元式、注释、体内的 `test.skip(条件, …)`、四个不该报的反例与五种导入 | `t4-parity`（自检） | `t4-mut-samples-wrapper`（调用名单去掉 `pageFileStory`）、`-merged`（不认 “, ” 列表）、`-ternary`（只取第一个字面量）、`-comment`（不去注释）、`-title-shape`（规则 3 (b) 放宽成“以编号开头”，反例 `w.item("W1", …)` 等即报）、`-type-import`（`type` 的导入也算）→ “reads its samples wrongly” | `tools/parity-read.mjs` | T4 |
| 分母照设计的表：一节、七份、不重号、别处的“用户故事”要点名 | `t4-parity` | `t4-mut-design-row`（`M7-design.md` 的 `\| H21 \|` 改 `\| H22 \|`）→ H21 的登记不在分母、H22 没有去处；`t4-mut-design-dup`（`M6-design.md` 的 `\| G20 \|` 改 `\| H21 \|`）→ H21 在两份设计里；`t4-mut-design-count`（`M5-design.md:27` 的 `## 2. 用户故事` 改 `## 2. 故事`；M5 里恰一处，M8 里三处不能用，re-118 m5）→ 有编号的设计少于 7 份；`t4-mut-design-heading`（工具里写明的 M0 §9 去掉）→ 一节没读的“用户故事” | 两份设计、`tools/parity-read.mjs` | T4 |
| 被读的调用的首参以编号开头的解析得出（(a)）；别处形如“标题的头”的即失败（(b)）；不跑的测试不是版本；新的测试对象要教给工具 | `t4-parity` | `t4-mut-title-outside`（`f9-comment-assets.spec.ts` 的 `fileStory(\n  "F9 (API)` 改 `fileStoryX(…`）→ 落 (b)，“outside a test the tool reads”；`t4-mut-title-hyphen`（`h2-h4-notifications.spec.ts` 的 `test("H2–H4 (API):` 改连字符 `H2-H4`）→ 落 (a)，“cannot parse”；`t4-mut-skip`（`a14-session-cleanup.spec.ts` 的 `test("A14:` 改 `test.skip("A14:`）→ 不跑的测试；`t4-mut-extend`（`s3-world.ts` 的 `export const s3Test =` 改 `export const s3Story =`）→ 没教给工具的测试对象 | 四个 e2e 文件 | T4 |
| 标题的编号都有来处；表外只许 S、C，只有页面版的带类 | `t4-parity` | `t4-mut-title-unknown`（`h17-recent-visits.spec.ts` 的 `H17 (API):` 改 `H27 (API):`）→ H27 没有来处；`t4-mut-outside`（`TP` 的 `S5` 改 `S9`）→ S9 没有标题、S5 没登记；`t4-mut-outside-class`（C4 的 `class` 去掉）→ 只有页面版的表外编号没有类；`t4-mut-outside-shape`（C2 的编号改 `K99`）→ 表外只许 S、C | 一个 e2e 文件、`tools/parity.json` | T4 |
| 每个编号两版或恰一条理由、理由照实、闭名单两边都核 | `t4-parity` | `t4-mut-reason-missing`（A13 的 `id` 改 `A99`）；`-lacks`（A13 的 `lacks` 少 `API`）；`-stale`（P9 的 `id` 改 `P8`）；`-class-ui`（K2 的类改 `ui`）；`-task-page`（P9 的类改 `task`）；`-closeout-other`（A14 的类改 `closeout`）；`-closeout-missing`（G20 的类改 `task`）；`-crosscut-other`（G16 的类改 `crosscut`）；`-crosscut-missing`（H19 的类改 `task`）；`-until-expired`（K13 的 `until` 改 `M8/P6`）→ 各自那一条 | `tools/parity.json` | T4 |
| 新补的对：在分母、有两版、两版在不同的文件（导入的读法由自检的五段样本与 `-type-import` 证） | `t4-parity` | `t4-mut-pair-not-two`（`pairs` 加 `{ "id": "F1", "assert": "storage:assetRows" }`）→ F1 没有页面版；`t4-mut-pair-same-file`（`pairs` 加一个两版在同一个文件的编号，照 `t3-census` 挑，点名它们共用的函数）→ 两版在同一个文件 | `tools/parity.json` | T4 |
| 登记的整洁 | `t4-parity` | `t4-mut-registry-dup`（A13 的条目复制一份）→ 一个编号两处；`t4-mut-registry-why`（A13 的 `why` 改空）→ `why` 为空 | `tools/parity.json` | T4 |
| 阶段的比较只有一处、两个工具都用 | `t4-parity`、`t4-keywords` | `t4-mut-phase-compare`（`comparePhase` 恒为 0）→ `parity.mjs` 的 `until` 条目都到期、`keywords.mjs` 的例外都到期，两者 exit 1 | `tools/phase.mjs` | T4 |
| 改标签的对两版导入点名的函数 | `t5-parity` | `t5-mut-w9-shared`、`t5-mut-g17-shared`（嵌套：G5、G12 两个页面文件）、`t5-mut-h18-shared` → 各自那个编号；`t5-mut-f4-label`（F9 页面版的标题改回 `F9 (page):`）→ F4 缺页面版 | 各页面文件的那一行导入 | T5 |
| 新补的对两版导入点名的函数 | `t6-parity`…`t11-parity` | `t6-mut-f1-shared`、`-f3-shared`；`t7-mut-f2-shared`；`t8-mut-f13-shared`、`-f14-shared`；`t9-mut-f18-shared`；`t10-mut-g14-shared`、`-g18-shared`；`t11-mut-k1-shared`、`-k6-shared`、`-k9-shared`、`-k7-shared` → 各自那个编号 | 各页面文件的那一行导入（K1、K6、K9 都在 `k12-webhook-pages.spec.ts`，各改各的） | T6–T11 |
| F1 页面版：上传经确认、行已上传已绑定、名字与大小 | `t6-e2e` | `t6-mut-f1-no-complete` → 先是 F1 (page) 的 “File uploaded.”，再是 `expectStoredAsset` | `WEB/store/asset/upload-session.ts:178` 的 `this.service.complete(this.prepared!.asset.id, signal)` | T6 |
| F3：重放的 PUT 被拒 | `t6-e2e` | `t6-mut-f3-replay`（改答 204）→ 只有 F3 两版的 409 一句 | `SV/modules/asset/adapter/http/transfer.go:103` 的 `transferProblem(w, http.StatusConflict, "asset.object_exists")` | T6 |
| F2：超限、长度不符、篡改的签名被拒 | `t7-e2e` | `t7-mut-f2-limit-server` → F2 (API) 的 413；`t7-mut-f2-limit-web` → F2 (page) 的提示与禁用的按钮；`t7-mut-f2-signature` → F2 (API) 的 403 | `SV/modules/asset/domain/asset.go:65` 的 `if a.Size > limit \|\| a.Size > MaxObjectSize {`；`upload-session.ts:87` 的 `file.size < 1 \|\| file.size > limit`；`SV/modules/asset/adapter/local/token.go:76` 的 `!mac.Verify(data, [16]byte(tag))` | T7 |
| F13：降为访客之后上传被拒、不写行 | `t8-e2e` | `t8-mut-f13-guest-write`（改 `ActionRead`）→ F13 两版的 403 与 `assetCountOf`（接口版的新格排在 `:67` 之后、`:68` 之前、用 `expect.soft`，所以都跑得到），接口版另有 `:80` | `SV/modules/issue/app/asset_access.go:166` 的 `action = domain.ActionUpdate` | T8 |
| F14：删评论给它的文件盖删除 | `t8-e2e` | `t8-mut-f14-stamp`（去掉 `"issue.comment_deleted"`）→ F14 两版的 `expectCommentFileStamp` | `SV/modules/asset/app/deletion_events.go:18` 的 `Types: []string{"issue.deleted", "issue.comment_deleted"}` | T8 |
| F18：默认部署的每种文件经重启都在、哈希照实 | `t9-m5-demo-*` | `t9-mut-f18-sha`（`verified.proof.SHA256` 换成 64 个 `0` 的串：合格而不对的哈希；空串过不了 `Metadata.Validate`、确认先失败，re-118 m1）→ F18 两版的 `expectStoredFiles` 的 `sha` 一句（实施时核实之前没有别处先失败） | `SV/modules/asset/app/publication.go:19` 的 `final.ETag, final.SHA256 = verified.info.ETag, verified.proof.SHA256` | T9 |
| G14：删迭代摘下成员关系、记动态 | `t10-e2e`、`t10-m6-pages-*` | `t10-mut-g14-keep-membership`（去掉 `"planning.cycle_deleted"`）→ G14 两版的 `expectCycleRows` | `SV/modules/issue/app/membership_events.go:39` 的 `Types: []string{"planning.cycle_deleted", "planning.module_deleted"}` | T10 |
| G18：开关关着时迭代页照读迭代、工作项的位置说已关 | `t10-e2e`、`t10-m6-pages-*` | `t10-mut-g18-page-gate`（`!listed` 翻为 `listed`）→ G18 (page) 的 “Cycles is not enabled for this project.”与再打开之后列出工作项两句 | `WEB/components/issues/issue-layouts/roots/planning-page-layout-root.tsx:93` 的 `if (!listed) return <PlanningDisabled` | T10 |
| K1：库里密钥只有密文 | `t11-e2e`、`t11-m8-pages-*` | `t11-mut-k1-unsealed`（存明文）→ K1 两版的 `secretSealedOf` | `SV/modules/webhook/app/views.go:48` 的 `d.Sealer.Seal([]byte(secret), id)` | T11 |
| K6：非所有者的改即接管 | `t11-e2e`、`t11-m8-pages-*` | `t11-mut-k6-no-takeover`（删去那一行）→ K6 两版的 `webhookRowOf` | `SV/modules/webhook/domain/webhook.go:134` 的 `w.OwnerID = by` | T11 |
| K9：建与改时拒不许的地址 | `t11-e2e`、`t11-m8-pages-*` | `t11-mut-k9-admit`（跳过 `Admit`）→ K9 两版的拒与 `webhooksOf` | `SV/modules/webhook/app/locks.go:92` 的 `if err := d.Addresses.Admit(ctx, url); err != nil {` | T11 |
| K7：投递记录只给行的所有者 | `t11-e2e`、`t11-m8-pages-*` | `t11-mut-k7-log-owner`（改为 `WHERE webhook_id = $1 AND $2::uuid IS NOT NULL`：保留 `$2`、去掉筛；照字面删去会让 PostgreSQL 答 42P18，re-118 m2）→ K7 两版“第二个管理员得空”的一句 | `SV/modules/webhook/adapter/postgres/gen/logs.sql.go:99` 的 `WHERE webhook_id = $1 AND owner_id = $2` | T11 |

T1、T3、T12 不加守卫，没有变异；T5 只改标签，没有性质一级的变异。变异的命令：工具 `node tools/parity.mjs`（期望 exit 1，输出里那一条指着变异的编号）；Go `cd server && go test -count=1 -run '<名>' <包>`；e2e 见“本段的纪律”。表里的锚与 T4 改设计、e2e 文件的锚都已由起草者以 `/usr/bin/grep -cF` 核为恰一处（`L/fix-anchors.sh`，收据 `fix2-anchors`，29 处；`fileStory(\n  "F9 (API)` 跨行，以其中的 `"F9 (API): ` 一处代核；`TP` 里的锚在 T4 写出 `TP` 之后由实现代理当场核）；新串由实现代理照实写（Go 要编得过，TS 由 vite 构建、不核类型），写台账；实施时锚不再恰一处即停下报告。

## Tasks

12 个 Task（设计估约 12 个，`D:458`；T1、T2 是 P5 交来的）。检查点 0、mid、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T12 的 Step 4–5 是主控的。

### T1 P5 的回填、phase 与本段阶段记录的骨架（spec §2.1）

**Files**（6 个）：
- Modify（5）：`SR5`（`docs/v0/M8-open-release/reviews/P5-correctness-review.md`：状态行、`:3`、`:8`、§5 的检查点 1 一行与作业表三行、§6 的三次实测、§9 的引言、新写的 §9.3–9.5）；`docs/v0/M8-open-release/specs/P5-correctness.md`（抬头、§4 的 A1–A15、`:108` 之后一行）；`docs/v0/M8-open-release/plans/P5-correctness.md`（抬头、`:131` 之后一行）；`D`（`:524`）；`tools/keywords.json`（`:2`）
- Create（1）：`docs/v0/M8-open-release/reviews/P6-parity-review.md`（`SR` 骨架）

**Interfaces：** 无。

- [ ] **Step 1 基线**：`git rev-parse HEAD 8439bdcf^1 8439bdcf^2 248161ae f8ccba41 53102492 d716546d 3fb3cc6a 0b162278`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P6-parity/bin`）；`t1-default-list`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list | tail -1'`，“Total: 628 tests in 210 files”）；`t1-p5-verify`（`python3 L/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P5-integration-20261211` 的文件数）。
- [ ] **Step 2 重核**：`t1-p5-numbers`（台账脚本 `L/t1-p5-numbers.py`：读 `A/cp1-*`、`cp1b-*`、`fin-*` 的收据的 `exit_code`、`inputs_unchanged`、`head`；`A/ci-ci2`、`ci-fin`、`ci-main` 的 `summary.txt` 与 `jobs.json`——七个作业的结论、HEAD、映像、秒数与各步，bootstrap 逐个作业日志以 `/usr/bin/grep -H` 读；`A/review-limited.md` 的结论；`A/progress.md:496-532`）。与 spec §2.1 不符，以原件为准、写台账。
- [ ] **Step 3 回填**（spec §2.1 第 1–4 项）：`SR5` 各处、P5 spec 的 A1–A15（各带出处）与抬头、plan 的抬头、N1 两行、`D:524`（`wc -l D` 前后相同）。
- [ ] **Step 4 phase 与 `SR` 骨架**（第 5、6 项）；`t1-keywords`（`node tools/keywords.mjs`）。
- [ ] **Step 5 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-tables`（`python3 L/t12-tables.py` 改到的四份文档）；`t1-design-lines`；提交 `docs(M8/P6): P5 的收尾回填（检查点 1 与分支 CI 2、§6 的三次实测、限定复核 9.3、终检与最终分支 CI 9.4、合并与 main CI 9.5；P5 spec 的 A1–A15 勾上、抬头完成、限定复核 N1 的两行；设计 §14 的 P5 一行完成）；phase 改 M8/P6；P6 阶段记录的骨架`。

### T2 限定复核的 N2 与 `reactivate-member` 的 `--slug`（spec §2.2）

**Files**（5 个）：Modify：`BS/project_write_locks_test.go`（`:143`，净行 0）、`BS/planning_write_locks_test.go`（`:383`）、`SV/modules/workspace/app/reactivate_member.go`（守卫与说明）、`SV/modules/workspace/app/reactivate_member_test.go`（两行）、`BS/reactivation_test.go`（两行）

**Interfaces：** 无（守卫在用例里，读 `domain.CheckSlug`）。

- [ ] **Step 1 N2**：两处改照键判；`t2-locks`（`cd server && go test -count=1 -run '^(TestEachTagLeftOutOfTheWorkspaceFirstLocksHasItsCatalog|TestWritesOnAProjectAreEachShape|TestEachWriteOnAProjectSharesItsWorkspaceFirst)$' ./internal/bootstrap`）；`t2-mut-empty-catalog`、`t2-mut-empty-catalog-old`（嵌套 `mutate.py`；台账写各自失败的格）。
- [ ] **Step 2 RED**：两个包各加两行；`t2-red-app`（`go test -count=1 -run TestReactivateMemberRefusals ./internal/modules/workspace/app`：两行多一笔 `LockWorkspaceBySlug`）；`t2-red-pg`（`-run '^TestWorkspacesReactivateMemberErrors$' ./internal/bootstrap`：两行答 22021 一类的数据库错误）。
- [ ] **Step 3 改与 GREEN**：`reactivate_member.go` 在 `LockWorkspaceBySlug` 之前 `domain.CheckSlug(slug) == domain.SlugInvalid` 即 `ErrSlugNotFound`，说明引“M8 P6 spec §2.2”与迁移 `00006` 的约束；`t2-go`、`t2-pg`；`t2-mut-slug-passes`、`t2-mut-slug-refuses-all`（台账写失败的行：app 八行、bootstrap 两行）；`t2-lint-go`（`make lint-go BIN_DIR=…`）；`t2-shard1`（`make test-shard SHARD=1 SHARDS=3`）。
- [ ] **Step 4**：两个提交——`test(M8/P6): 锁序目录的名单照键判一个标签在不在（限定复核 N2）；空目录时仍排除、由纯单元一格的 ② 报`；`fix(M8/P6): nerve workspaces reactivate-member 对不像 slug 的参数（不是 UTF-8、含 NUL）答“没有这个工作区”、不查（P5 限定复核的观察 ③）`；之后 `t2-server-files`（`sh -c 'git diff --name-only 8439bdcfc80bb2c9d08e7a58e19809660ab3fe13..HEAD -- server api | sort > .superpowers/sdd/M8-P6-parity/t2-server-files.txt'`，恰是这五个）。

### T3 基线（spec §2.3；只出台账）

**Files**：仓库的文件 0 个。Create（台账）：`L/t3-*`

**Interfaces：**
- Produces：T4–T11 的“前”：628、`t3-census`、各配置的 `--list` 末行、`t3-lint-web` 的本机秒数、`t3-e2e-json` 的每条时长、余量的底。

- [ ] **Step 1 名单**：`t3-default-list`（628 / 210）；`t3-census`（`node .superpowers/sdd/M8-P6-parity/census.mjs --json .superpowers/sdd/M8-P6-parity/t3-census.json`，与 `draft-census` 逐数相同）；`t3-configs-list`（默认、`m5-content`、`m5-demo`、`m6-pages`、`m8-pages` 各自 `--list` 的末行，写进 `L/t3-configs-list.txt`）；`t3-go-shards`（`python3 -I L/shard-of.py TestWorkspacesReactivateMemberErrors`）。
- [ ] **Step 2 门禁与余量的前**：`t3-lint-web`（`make lint-web` 的本机秒数）；`t3-e2e-json`（`sh -c 'make build && cd e2e && PLAYWRIGHT_JSON_OUTPUT_NAME=$PWD/../.superpowers/sdd/M8-P6-parity/t3-e2e.json NERVE_VERSION=0.1.0-dev pnpm exec playwright test --reporter=list,json'`；一套容器，628 passed；实施：第一次 global setup 的 S3 起不来、疑似环境，以 `t3-e2e-json-2` 重跑一次）；`t3-margin-dry`（`python3 -I L/p6-margin.py --server 0,0,0 --web 0 --e2e 0,0`）。
- [ ] **Step 3**：`Task 3: complete (no commits; L/t3-*)`。

### 检查点 0（主控，T3 之后、T4 之前）

- [ ] `sh L/gates.sh cp0`；台账记三路 bootstrap 的秒数（`/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 628 passed。

### T4 机械检查（spec §2.5）

**Files**（7 个）：Create：`tools/parity.mjs`、`tools/parity-read.mjs`、`tools/parity.json`、`tools/phase.mjs`；Modify：`tools/keywords.mjs`（导入 `phase.mjs`，删去搬走的四个）、`Makefile`（`lint-web` 一行与说明）、`knip.jsonc`（`:10` 的 `entry` 一项与说明）

**Interfaces：**
- Produces：`tools/phase.mjs` 有 `PHASE_RE`、`CLOSEOUT`、`parsePhase(spec)`、`comparePhase(a, b)`（与 `keywords.mjs:23-37` 逐字相同的语义），导出三个（实施：`CLOSEOUT` 只由 `parsePhase` 读，不导出——knip 不许未用的导出，`t4-probe-closeout-export`）；`node tools/parity.mjs` exit 0 / 1 与汇总；`TP` 的形状（spec §2.5：`pairs` 每条 `{ id, assert }`，`reasons` 五个类与 `until`，`outside` 带 `source` 与可选的 `class`）。T5–T11 只改 `TP` 的 `pairs` 与 `reasons`。

- [ ] **Step 1 搬阶段的解析**：`phase.mjs`；`keywords.mjs` 改导入（`git grep -n` 记 `PHASE_RE`、`CLOSEOUT`、`parsePhase`、`comparePhase` 的读者前后）；`t4-keywords-before`（T3 的树上 `node tools/keywords.mjs`）、`t4-keywords`（照过，命中与例外的数相同）。
- [ ] **Step 2 工具与登记**：两个文件照 spec §2.5 的七条与自检的样本（`wc -l` 各在 400 之内）；`TP` 照 spec §2.4 的表与 §2.5 的“T4 时的 `TP`”（`why` 写依据与出处，照 spec §2.4 的“依据”一列；表外 17 个的 `source` 与 `why`，C4、C10、C12、S6–S8 带 `"class": "ui"`；闭名单的 `why` 写由谁守）；`t4-parity`（`node tools/parity.mjs`：分母 138、表外 17、两版 92、`pairs` 0、“P6 之前已成对的 92 个不核”；与 `t3-census` 的数逐个相同）。
- [ ] **Step 3 放进 lint**：`Makefile` 的 `lint-web`、`knip.jsonc`；`t4-lint-web`（`make lint-web`：根的 `//#check:lint` 与 `//#check:format` 也查 `tools/`）、`t4-knip`（`make knip`）。
- [ ] **Step 4 变异**：“性质与变异”的 T4 各行（`t4-mut-samples-*`（含 `-title-shape`、`-type-import`）、`-design-*`、`-title-*`、`-skip`、`-extend`、`-outside*`、`-reason-missing`、`-lacks`、`-stale`、`-class-ui`、`-task-page`、`-closeout-*`、`-crosscut-*`、`-until-expired`、`-pair-*`、`-registry-*`、`-phase-compare`）；每条 `node tools/parity.mjs` exit 1 且输出里那一条指着变异的编号，`-phase-compare` 另跑 `node tools/keywords.mjs` 也 exit 1；台账写每条的输出行。
- [ ] **Step 5**：`t4-makefile-lines`（`sh -c 'git diff -U0 8439bdcfc80bb2c9d08e7a58e19809660ab3fe13 -- Makefile | grep -E "^[-+]" | grep -v -E "^(\+\+\+|---) " > .superpowers/sdd/M8-P6-parity/t4-makefile-lines.txt'`）、`t4-knip-lines`（同法于 `knip.jsonc`）；提交 `feat(M8/P6): 对等验收的机械检查——tools/parity.mjs 读各 M 设计 §2 的故事表（138 个编号）与 e2e 的 Playwright 标题（包装函数、合并编号、模板字符串与三元式），逐号判两版或登记的理由（tools/parity.json：命令行、任务、纯界面与负责人定的两个闭名单，到期的条目），核本段新补的对两版导入点名的断言；进 make lint-web；阶段的解析抽到 tools/phase.mjs 与关键词守卫共用`。

### T5 改标签的对（spec §2.6）

**Files**（11 个）：Create：`ES/workspace/w9-deactivation-page.spec.ts`；Modify：`ES/workspace/w9-deactivation.spec.ts`、`ES/planning/g5-cycle-progress.spec.ts`、`ES/planning/g5-cycle-progress-page.spec.ts`、`ES/planning/g12-module-progress.spec.ts`、`ES/planning/g12-module-progress-page.spec.ts`、`ES/workspace/w3-workspace-settings.spec.ts`、`ES/workspace/w3-workspace-settings-page.spec.ts`、`ES/files/f9-comment-assets.spec.ts`、`ES/files/f9-comment-files-page.spec.ts`、`TP`

**Interfaces：** 无。

- [ ] **Step 1 改**：spec §2.6 第 1–4 项；W9 的页面一格原样移出（台账记移出前后的 `diff`：除了导入不差一字），接口文件删去没用的导入。
- [ ] **Step 2 核**：`t5-build`；`t5-e2e`（十个故事文件默认配置 chromium，F9 的 `[local]` 与 `[s3]` 两份都跑；W9 的页面一格今天只在默认配置里，移出不改它的配置）；`t5-configs-list`（与 `L/t3-configs-list.txt` 比：默认多一个文件、条数不变，别的配置条数不变）；`t5-lint-web`。
- [ ] **Step 3 `TP` 与变异**：W9、G17、H18、F4 进 `pairs`（连同点名的函数）、删 `until`；`t5-parity`；`t5-mut-w9-shared`、`-g17-shared`（嵌套）、`-h18-shared`、`-f4-label`。
- [ ] **Step 4**：提交 `test(M8/P6): 改标签成对——W9 的接口版（就是那条，未标注）与移出的页面一格共用 expectMembership；G17 以 G5、G12 的两版里只看自己的访客的计数、H18 以 W3 的两版里工作区删除的盖章、F4 以 F9 两版的 [local] 与 [s3] 成对；F4 (browser) 不动`。

### T6 F1 与 F3 的页面版（spec §2.7 第 1、2 项）

**Files**（7 个）：Create：`ES/files/f1-upload-page.spec.ts`、`ES/files/f3-publication-page.spec.ts`；Modify：`EA/storage.ts`（`expectStoredAsset`）、`ES/files/f1-upload.spec.ts`（取 `db`、加断言）、`ES/files/f3-publication.spec.ts`（`rows()` 改调 `assetRows`）、`E/playwright.m5-content.config.ts`（`testMatch` 加两个）、`TP`

**Interfaces：**
- Produces：`expectStoredAsset(db, id, want: { kind; name; size; uploaded; bound })`（`entity_type`、`attributes->>'name'`、`size::int`、`is_uploaded`、`bound_at IS NOT NULL`）。

- [ ] **Step 1 抽断言**：`expectStoredAsset`；接口版取 `db`、13 个情形各加一句，`f3` 的 `rows()` 改调 `assetRows`；`t6-api`（两个接口文件默认配置 chromium 照过）。
- [ ] **Step 2 写页面版**（spec §2.7；`contentFilesPage(imageWorld, info, …)`、`watchPage` 在第一次导航之前，`finish()` 之外加 `requestsElsewhere` 与 `expectQuietConsole`（照 `failedLoads`）、`127.0.0.1`；F1 的 id 取自准备的回答、`Content-Disposition` 以 `page.waitForResponse` 读；F3 的重放发往 `nerve.baseURL`）；`t6-build`；`t6-e2e`（两个新文件默认配置 chromium）；`t6-m5-content-cf`、`t6-m5-content-webkit`（`--config=playwright.m5-content.config.ts files/f1-upload-page files/f3-publication-page`，webkit 单独 `--workers=2`）；`t6-lint-web`。
- [ ] **Step 3 `TP` 与变异**：F1、F3 进 `pairs`、删 `until`；`t6-parity`；`t6-mut-f1-shared`、`-f3-shared`；`t6-mut-f1-no-complete`、`-f3-replay`（`make build`）。
- [ ] **Step 4**：提交 `test(M8/P6): F1、F3 的页面版——工作项页上的附件经准备、发送、确认，库里已上传、已绑定、名字与大小照选的，下载带 attachment；页面自己的 PUT 重放被拒、行与页面下载的字节不变；断言 expectStoredAsset 抽进 assert/storage.ts、F3 两版共用 assetRows；m5-content 三个引擎`。

### T7 F2 的两版（spec §2.7 第 3 项）

**Files**（5 个）：Create：`ES/files/f2-refusals.spec.ts`、`ES/files/f2-refusals-page.spec.ts`；Modify：`EA/storage.ts`（`expectIssueAssets`）、`E/playwright.m5-content.config.ts`（加一个）、`TP`

**Interfaces：**
- Produces：`expectIssueAssets(db, issueId, want: { name; size; uploaded }[])`。

- [ ] **Step 1 写**（接口版：413 `asset.too_large`、400 `asset.invalid_upload` 与确认的 409 `asset.object_missing`、改中间一个字符的签名 403 `asset.invalid_signature`；页面版：`content_files.errors.size` 的话、禁用的 “Upload file”、没有准备的请求、之后照常上传）；`t7-build`；`t7-e2e`；`t7-m5-content-cf`、`-webkit`；`t7-lint-web`。
- [ ] **Step 2 `TP` 与变异**：F2 进 `pairs`、删 `until`；`t7-parity`；`t7-mut-f2-shared`；`t7-mut-f2-limit-server`、`-limit-web`、`-signature`（`make build`）。
- [ ] **Step 3**：提交 `test(M8/P6): F2 的两版——超过上限的附件经接口答 413、在页面上选时即说太大且上传按钮禁用、不发准备；另一个长度的 PUT 被存储拒、确认答对象不在，改过的签名 403、什么也没存；断言 expectIssueAssets 两版同名`。

### T8 F13 与 F14 的页面版（spec §2.7 第 4、5 项）

**Files**（7 个）：Create：`ES/files/f13-permissions-page.spec.ts`、`ES/files/f14-deletion-page.spec.ts`；Modify：`EA/storage.ts`（`assetCountOf`、`expectCommentFileStamp`）、`ES/files/f13-permissions.spec.ts`（两处改调、加访客的一格）、`ES/files/f14-deletion.spec.ts`（查询搬走、`snapshot()` 改调 `assetRows`）、`E/playwright.m5-content.config.ts`（加两个）、`TP`

**Interfaces：**
- Produces：`assetCountOf(db): Promise<number>`；`expectCommentFileStamp(db, assetId, authorId, deleterId)`（三列 `original_author`、`original_stamp`、`by_deleter` 都为真）。

- [ ] **Step 1 抽断言与接口版的格**：两个函数；`f13` 加“访客准备新附件 403、`assetCountOf` 前后相等”一格；`f14` 的期望照改名；`t8-api`（两个接口文件照过）。
- [ ] **Step 2 写页面版**（F13：降级之后页面不重读角色、离开之前不先下载，两句行内的话照 spec；F14：没有确认框，2026-12-24 起先确认）；`t8-build`；`t8-e2e`；`t8-m5-content-cf`、`-webkit`；`t8-lint-web`。
- [ ] **Step 3 `TP` 与变异**：F13、F14 进 `pairs`、删 `until`；`t8-parity`；`t8-mut-f13-shared`、`-f14-shared`；`t8-mut-f13-guest-write`、`-f14-stamp`（`make build`）。
- [ ] **Step 4**：提交 `test(M8/P6): F13、F14 的页面版——降为访客之后在同一页传附件被拒、行数不变（接口版加同一格），离开项目之后下载答找不到；在页面上删带附件的评论，文件与评论同一时刻同一人盖上删除、新的授权 404、工作项自己的附件不变；断言 assetCountOf、expectCommentFileStamp 抽进 assert/storage.ts`。

### mid（主控，T8 之后、T9 之前）

- [ ] `sh L/gates.sh mid`；`mid-e2e-json`（同 `t3-e2e-json` 的式子）；F 的新故事的每条秒数对 `t3-e2e-json`，`mid-margin`（`python3 -I L/p6-margin.py --server 0.2,0.2,0 --web <t4-lint-web − t3-lint-web> --e2e <F 的合计>,<F 的合计>`；实施：这个差是负数（3.70 − 5.71，turbo 缓存的波动），主控的 Ruling 取对等工具自身的 0.4 秒，T11 之后同，`PR:228`）。

### T9 F18 的接口版（spec §2.8）

**Files**（6 个）：Create：`ES/files/f18-default-deployment-api.spec.ts`；Modify：`ES/files/f18-default-deployment.spec.ts`（`stored()` 改调）、`EA/storage.ts`（`expectStoredFiles`）、`E/playwright.config.ts`（`:5`）、`E/playwright.m5-demo.config.ts`（`:7`）、`TP`

**Interfaces：**
- Produces：`expectStoredFiles(db, root, files: Map<string, Uint8Array>)`（按 id 的定稿键、sha256、已绑定、未删与磁盘上的字节；返回读到的行）。

- [ ] **Step 1 抽断言**：先记 `t9-configs-before`（默认与 `m5-demo` 的 `--list` 末行）；`expectStoredFiles`；F18 (page) 改调（期望不变）；两个配置认 `-api` 的文件。
- [ ] **Step 2 写接口版**（`createPAT`、六种文件、`deployment.restart()` 前后各一次 `expectStoredFiles`）；`t9-configs-list`（与 Step 1 之前记的 `t9-configs-before` 比：默认配置的条数与文件数不变，新文件被排除；`m5-demo` 由 3 条 1 个文件变成 6 条 2 个文件：三个项目，re-118 o5）；`t9-build`；`t9-m5-demo-cf`、`t9-m5-demo-webkit`（`--config=playwright.m5-demo.config.ts files/f18-default-deployment`，两个文件，webkit 单独 `--workers=2`）；`t9-lint-web`。
- [ ] **Step 3 `TP` 与变异**：F18 进 `pairs`、删 `until`；`t9-parity`；`t9-mut-f18-shared`；`t9-mut-f18-sha`（`make build`，`m5-demo` chromium）。
- [ ] **Step 4**：提交 `test(M8/P6): F18 的接口版——默认的 prod 部署里以 PAT 把六种文件经接口走一遍，重启前后定稿的键、哈希、绑定与磁盘上的字节都相同；断言 expectStoredFiles 从页面版抽进 assert/storage.ts；m5-demo 三个引擎，本机`。

### T10 G14 与 G18 的页面版（spec §2.9）

**Files**（3 个）：Create：`ES/planning/g14-delete-planning-page.spec.ts`、`ES/planning/g18-cycles-switch-page.spec.ts`；Modify：`TP`

**Interfaces：** 用 `EA/issue-planning.ts` 的 `expectCycleRows`、`cycleLeft`、`expectPlanningActivity` 与 `EA/planning.ts` 的 `expectCycles`（已有）。

- [ ] **Step 1 写**（G18：成员重新载入列表、Sprint 页按地址照读迭代、工作项的位置说已关、再打开照旧）；`t10-build`；`t10-e2e`；`t10-m6-pages-cf`、`-webkit`（`--config=playwright.m6-pages.config.ts planning/g14-delete-planning-page planning/g18-cycles-switch-page`）；`t10-lint-web`。
- [ ] **Step 2 `TP` 与变异**：G14、G18 进 `pairs`、删 `until`；`t10-parity`；`t10-mut-g14-shared`、`-g18-shared`；`t10-mut-g14-keep-membership`、`-g18-page-gate`（`make build`）。
- [ ] **Step 3**：提交 `test(M8/P6): G14、G18 的页面版——在迭代列表上删掉 Sprint，工作项照在、在那一刻被移出并记一条动态；迭代关着时 Sprint 的页照读迭代、工作项的位置说已关且不给改，再打开都照旧；m6-pages 三个引擎`。

### T11 Webhook 的对（spec §2.10）

**Files**（6 个）：Create：`EA/webhook.ts`、`ES/webhook/k1-webhooks.spec.ts`；Modify：`ES/webhook/k12-webhook-pages.spec.ts`、`ES/webhook/k12-webhook-detail-pages.spec.ts`、`ES/webhook/k2-webhook-delivery.spec.ts`、`TP`

**Interfaces：**
- Produces：`webhookRowOf(db, id)`（含 `disabled_reason`）、`webhooksOf(db, slug)`、`secretSealedOf(db, id, secret)`、`deliveryLogsOf(db, webhookId)`（spec §2.10 第 1 项）。

- [ ] **Step 1 抽断言**：四个函数，三个已有文件改调（`git grep -n sealedOnly` 记读者前后）；`t11-existing`（`k2-webhook-delivery.spec.ts` 默认 chromium、两个 K12 文件 `m8-pages` chromium 照过）。
- [ ] **Step 2 接口版、改标签与加的句**：`k1-webhooks.spec.ts` 三条（码照契约逐步写；不写 `webhook.url_unresolvable`）；K12 三格改标签、`:109` 的两处拒各加 `webhooksOf`、记录子页一格加 `deliveryLogsOf`；`K4, K7 (API)` 加“第二个管理员读记录得空”；`K6 (API)` 的原因用 `failures`、alice 换密钥接回（spec §2.10）；`t11-build`；`t11-configs-list`（`m8-pages` 的 `--list` 末行与 `L/t3-configs-list.txt` 里的相同，re-118 m8）；`t11-e2e`（四个文件默认配置 chromium）；`t11-m8-pages-cf`、`-webkit`；`t11-lint-web`。
- [ ] **Step 3 `TP` 与变异**：K1、K6、K7、K9 进 `pairs`、删 `until`；`t11-parity`（`until: "M8/P7"` 没有了）；`t11-mut-k1-shared`、`-k6-shared`、`-k9-shared`、`-k7-shared`；`t11-mut-k1-unsealed`、`-k6-no-takeover`、`-k9-admit`、`-k7-log-owner`（`make build`）。
- [ ] **Step 4 数与余量**：`t11-default-list`（末行写进 `L/t11-default-total.txt`）；`t11-e2e-json`（整套，同 `t3-e2e-json` 的式子）；`t11-margin`（`python3 -I L/p6-margin.py --server 0.2,0.2,0 --web <…> --e2e <按文件落片的两片增量>`），过八成即停、报告。
- [ ] **Step 5**：提交 `test(M8/P6): Webhook 的对——K1、K6、K9 的接口版（建、列、取、改、换密钥、删与各步的拒；非所有者的改即接管、停用原因照旧；建与改时拒不许的地址），K12 的页面三格标 K1/K9、K6、K7，K7 两版都核记录只给所有者；断言 webhookRowOf、webhooksOf、secretSealedOf、deliveryLogsOf 抽进 assert/webhook.ts`；之后 `t11-e2e-files`、`t11-tools-files`（`git diff --name-status 8439bdcfc80bb2c9d08e7a58e19809660ab3fe13..HEAD -- e2e | sort`、`-- tools | sort` 写进台账，主控核）。

### 分支 CI 1（主控，T11 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p6 <全 SHA>`；`ci1-fetch`（`bash L/ci-fetch.sh ci1 <run>`）。核：七个作业全绿；e2e 的条数；新故事落哪一片与各自的墙钟；web (1) 的 Lint 一步含 `parity.mjs` 的输出；server 三路、web 两片与 e2e 两片按映像记；`python3 -I L/p6-margin.py` 以实测重算。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T12 文档、检查点 1 与分支 CI 2（Step 1–3 实现代理，Step 4–5 主控）

**Files**（4 个；起草时 2 个，主控的派单另点名 spec 与 plan 的改实）：Modify：`D`（`:23`、`:458`、`:470`、`:525`）；`SR` §1–§8；spec 与本 plan（照台账改实）。

- [ ] **Step 1 余量**：`t12-margin`（以分支 CI 1 与本机的实测跑 `L/p6-margin.py`），写进 `SR` §6。
- [ ] **Step 2 文档**：spec §2.11 的各处；`SR` §1–§8（§4.2 写 `t3-census` 与 `t12-parity` 的输出；§4.4 写 H18 这一格的范围；§4.5、§4.7 写 F3、K7 的性质变异红的不是点名的函数、F3 的字节由 Go 核，K1 的访客 403 由 Go 核（spec §2.11）；§7 照 spec §5，含投递读作“任务”的告知、K12 归纯界面、`/workspaces/%FF` 一条与 v0 之后的 23 / 40 / 29）；`t12-parity`（`node tools/parity.mjs` 的汇总：两版 108、各类的数、`until` 只剩 K13–K16）；`t12-design-lines`（`sh -c 'wc -l < docs/v0/M8-open-release/M8-design.md | tr -d " " > .superpowers/sdd/M8-P6-parity/t12-design-lines.txt'`）。
- [ ] **Step 3 检查与提交**：`t12-doc-links`、`t12-keywords`、`t12-tables`、`t12-lint-web`；提交 `docs(M8/P6): P6 的阶段记录；设计的对等之数照实（分母 138：两版 108、命令行 5、任务 9、纯界面 7、收尾与发布 4、横切 1、之后的阶段 4）；设计 §14 的 P6 一行`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项门禁，再 `m8-pages` 在 chromium 与 firefox、webkit 单独 `--workers=2`）；`sh L/extra-pages.sh cp1 8439bdcfc80bb2c9d08e7a58e19809660ab3fe13`；`bash L/cp1-quick.sh cp1`（十二张收据）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账（终检的基）。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2 <run>`；与 `cp1-…` 的数相符；`SR` §5 加这一行；以实测重算余量，任一过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”；另请它对着各 M 设计 §2 的表核 `TP` 的每一条（类与依据照实、闭名单恰是负责人定的、表外的来处）、对着 `D:470` 与 §15 J 核工具的七条与输出、对着设计 §2 的那一行核 G17、H18 的“代表的格”与 F4 经 F9 的成对、逐对核两版共用的是不是同一个性质；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。修复轮改了 e2e、tools 或 server 的，`cp1-quick.sh` 的范围列表照改（新的 `fx-…` 列表、主控 Ruling）。
3. 终检：`final.sh fin`、`sh L/extra-pages.sh fin <检查点 1 的 HEAD>`、`bash L/cp1-quick.sh fin`；最终分支 CI（照 T12 Step 5）；`git merge --no-ff codex/m8-p6`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核，各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P6-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P6 一行与 `SR` §9 合并之后的几项由下一段（P7a）的 T1 回填。

**超限时的拆法**：现在 12 个 Task（T1 6、T2 5、T3 0、T4 7、T5 11、T6 7、T7 5、T8 7、T9 6、T10 3、T11 6、T12 2 个文件，都在 50 个的停线之内；实施：T1 6、T2 5、T3 0、T4 7、T5 11、T6 7、T7 5、T8 7、T9 6、T10 3、T11 6、T12 4，没有另插修根因的 Task）。补的一版暴露页面与接口落库的差、要另插修根因的 Task 时，每一处一个 Task（插在发现它的 Task 之后）；到 16 为止；再多停下报告主控，届时照 spec 末的“P6a 工具与改标签（T1–T5）、P6b 补的版本（T6–T12）”拆。
