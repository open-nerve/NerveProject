# M8 / P1a plan：不稳测试与守卫

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后一次新的审查，全部 Task 之后整分支审查）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`（T1 写）。预检 [re-102](../../../reviews/re-102-M8P1a预检.md) 修正后通过，修正已改入（2026-12-03）。状态：已完成（2026-12-04：合并 `8b82bb37`（`--no-ff`），main CI 47315205446 attempt 1 全绿；17 个 Task，T16、T17 是检查点 1 与其后的分支 CI 加出的，见[阶段记录](../reviews/P1a-flaky-tests-guards-review.md) §3、§9；逐 Task 的审查照 M7 的节奏由主控读收据与 diff，见阶段记录 §3 的 T1；步骤不勾，同 M7 各段）。

**Goal：** 把会让默认 CI 或发布候选运行失败的 20 行不稳测试与守卫查到根因、修掉或守住，每个守卫带一个让它失败的变异，第一个提交把 phase 改为 `M8/P1`。

**Architecture：** 只动测试、测试夹具、测试容器的助手与本机说明；产品代码只在 T13 查实根因在编辑器的图片读取时改。每个间歇先以确定性的复现（探针、替身、外来领导者或降速，放台账不入库）看它失败，再修，再以变异证明守卫生效；查不到根因的进 `SR` 的偶发清单、由 P8 复核。不加接口、表、迁移、依赖，`.github/` 不动。

**Tech Stack：** 既有 Go 1.27、pgx、River、testcontainers-go；Playwright 1.63、testcontainers 12.1（node）；React/tiptap/vitest。不加依赖。

**Spec：** [P1a spec](../specs/P1a-flaky-tests-guards.md)（§2 是合同，§3 的 R1–R16 是裁定）；设计 [M8 设计](../M8-design.md) §12。缩写同 spec（`D`、`HO8`、`BS`、`E`、`C`、`K`、`V0`、`R03`、`L`、`SR`、`TCN`、`TCG`）。台账 `L` = `.superpowers/sdd/M8-P1a-flaky-tests-guards/`；worktree `/Users/xiaoruan/project/nerve-project/.codex/worktress/codex/m8-p1a`，分支 `codex/m8-p1a`，基线是设计与本 spec、plan 合入 main 的 noff（T1 以 `git rev-parse` 取全 SHA）。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- phase（`:443`）：“P1a 的第一个实现提交把关键词的 `phase` 改为 `M8/P1`，之后每段改为 `M8/P<k>`（拆开的段共用一个号：P1a、P1b 都是 `M8/P1`，P2a–P2c 都是 `M8/P2`，P7a–P7c 都是 `M8/P7`），收尾改为 `M8/closeout`（M3-03）；纯设计分支不改 phase。”
- 段的节奏（`:443`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”
- 归类，CI 结构不在 P1a（`:432`）：“会让默认 CI 或发布候选运行失败的不稳测试进 P1a（只在本机、且不碍发布候选的进 v0 之后），CI 的结构与余量进 P1b”；P1b 的边界（`:448`）：“CI 结构，照 §15 C 的决定（下文）：加第三路 server 作业（C1）；……turbo 的 `web#test` 不缓存与日期炸弹的扫查（C3）；golangci-lint 按锁定版本与校验和缓存……（C4）；web 作业拆成两个（C5）”。
- P1a 的验证（`:447`）：“每个守卫有让它失败的变异；各作业的秒数与映像从这段起照 M7-M8-11.2 记”；不等负责人（`:474`）：“| P1a | — | — |”。
- 变异（`:363`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 文件上限（`:554`）：“硬规则：超线文件加行前先拆”。
- 上报（`:5`）：“常规设计、预检、实现、deep-review、`--no-ff` 集成、CI 和归档照 M5–M7 的节奏连续推进；架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**硬规则**（`R03` §3，`:37-61`）：`plane/`、`refer/` 只读、不在其内跑 git；`make test`、`make e2e`、每个 Playwright 配置一次只跑一个套件；不停、不重建、不重启已有的容器，不动 Docker Desktop、开发库与别的项目或会话的容器，自己起的临时容器用可识别的名字、用完删掉；不全局安装、不加 Go 模块或 npm 包；主目录 HEAD 永远是 `main`；不用 `stash`、`clean`、`reset --hard`，还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`。

**本段的纪律**：
- **测试先行**：有行为变化的 Task 先写确定性的复现或测试，看它因所测性质失败（不是编译失败、不是导入失败、不是超时在别处；新文件先补空实现再跑），留 RED 收据，再改到绿；只改故事的 Task 以探针或变异代 RED。每个守卫至少一个能让它失败的变异（下表，写明改哪个文件），只有竞态杀得死的不算；预期存活的对照单列并写理由。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录下跑，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`cp1-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`；`git diff` 一类用 `--quiet`（`git diff --name-only` 总是 exit 0，取反恒为 1）。台账的行照 M7：`Task N: Step k RED/GREEN — <标签> exit <码>（…）`、`Task N: 变异 — <标签> → 失败（…），restored=yes`、`Task N: 对照 — …`、`Task N: Ruling: <决定> — <理由> — 代价：<代价>`、`Task N: complete (commits <first>..<last>, tests: <summary>)`。
- **探针不入库**：复现与降速的探针（Go 的临时 `zz_probe_*_test.go`、Playwright 的临时 spec）写在台账、拷进 worktree 跑、跑完删掉；提交之前 `git status --porcelain` 不含 `zz_probe` 与 `probe`。
- **超线文件**（`wc -l` 于基线）：`E/stories/issue/i2-update-issue.spec.ts` 525、`i18-search.spec.ts` 500、`i4-list-order-calendar.spec.ts` 555、`collaboration-interactions.spec.ts` 798、`E/stories/files/f16-content-lifetime-page.spec.ts` 827、`web/packages/editor/src/editor-images.test.tsx` 472：只做净行数不增的改动；要净增就先按职责或场景拆开（纯搬移、单独提交）。拆出的新文件同一提交加进每个点名原文件的 `playwright.*.config.ts`（按文件名单选文件的配置不会自己收它）；默认配置与这些配置各自 `--list` 前后同名同数，按配置留收据。新文件约 400 行以内，版权头 `Copyright (c) 2026-present OpenNerve`。
- **回归的边界**：既有断言不改；允许的改动只有：本 plan 点名的等待、定位与顺序；T7 两份 `hostport.go` 的 `startPublished` 让起容器的函数多收一个端口，两份既有的 `TestHostPortTaken` 随函数改名 `TestHostPortRefused`、“a host port Docker had already given out”一格由 false 改 true（注释写理由：Docker 不再挑口，这句话现在是别的进程抢先绑了同一个口），两份的一句注释与移除超时统一；T11 的 I4 拆文件与一个断言的期限；T12 的 G2 改写（断言的数据与结论不变，时刻来源变）。别的断言要变，先停下报告。
- **第 1 路**：本机以检查点 0 的 bootstrap 第 1 路秒数为基线，超过 +30 秒先停下查；本机 Go 两路因 M6-M8-05 失败且重跑一次仍不过，以分支 CI 为准并记录。
- **已知的环境间歇**：M6-M8-05（testcontainers 的端口、“invalid port”）在 T8 之前只重跑一次、记下；T8 之后只有 Go 的回收器照残余重跑一次，Postgres 与 S3 容器（Go、e2e）上的同一签名先查。M6-M8-07（F11 的 `ERR_ABORTED`，T13 修好之前）只重跑一次、记下。别的红先查根因，不重跑了事。
- **时间盒**：T13 一天、T14 半天，都由主控计（从派出起的墙钟；T14 另以轮数：自然 40 次与降速 40 次各一轮、候选至多三个）。到了实现代理先提交已做的、交回主控，不自己判。
- **提交**：详细中文，前缀 `test/fix/docs/refactor(M8/P1)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；lint 过了再提交，用显式路径 `git commit -F <msg> -- <paths>`。实现代理不推送、不合并。

## Review Focus

1. **只读或晚到的描述上的等待**（T9）：归档的工作项与只看的访客没有 `contenteditable="true"`，只认可编辑编辑器的等待会挂到期限。钉：变异 `t9-mut-expand-editable`（`expandBelowDescription` 改等 `[contenteditable="true"]`）让 F16 `:672` 的访客只读一段挂到期限；`review-interactions.spec.ts:263` 只在 T9 给它加了等待时算进这一条。
2. **两个启动同时选到同一个主机端口**（T7、T8）：并行的 Go 包（各自一个进程）、同一个 bootstrap 进程里的 pgtest 与 s3test（两份副本、两本账）。进程内的账管不到它们，靠段内均匀随机的候选加被拒换口。钉：两份 `TestHostPortRefused` 里 “port is already allocated” 为 true 的一格、`TestStartPublishedGivesEachStartANewPort`（三次起各收到不同的口）与变异 `t7-mut-same-port`；e2e 的同两格与 `t8-mut-same-port`。
3. **本机唯一的非回环 IPv4 是 TUN，或覆盖变量写错**（T2）：夹具应报错并列出候选，不退回 TUN。钉：`lan-address.spec.ts` 的“只有 TUN 即报错”与“覆盖为本机没有的地址即报错”两格；名字与网段两条规则各有一个变异。
4. **为一处中止放宽观察器，吞掉真失败的读**（T13）：钉：修了编辑器则观察器一行不改（`git diff` 为空）；取 F11 局部放过时，T13 Step 3b 的两个变异——`t13-mut-any-asset` 让 `t13-ctl-other-abort`（别的资产被中止的读）不再报错、`t13-mut-id-and-text-only` 让 `t13-ctl-copy-no-replacement`（被测的复制品自己的读一律中止、没有替代）不再报错——都被各自的对照抓住。
5. **等待掩盖真回归**（T4、T11）：等待放在锁之后、或更长的期限让坏表格也“过”。钉：T4 每类以外来领导者核“去掉等待即失败”，补的等待都在第一把锁或墓碑之前（`L/t4-order.sh`）；T11 的 15 秒只给第一个只有新表才满足的断言，变异“列表只取 99 行”照败在 `toHaveCount(100)`。
6. **H20 的替代写法比原窗口弱**（T10）：“`settled` 之后两帧”在不降速时可能比页面处理回答还早。钉：替代的写法在 1 倍（三种引擎）与 6 倍（chromium）下都杀得死同一变异；留下的窗口有毫秒数（最大不过 500）。
7. **图片读的复用越过 F16 的寿命**（T13 Step 3a）：角色变了要作废、换会话不留。钉：复用只在同一个编辑器实例与 `images.signal` 之内，F16 `:672` 一条是它的回归。

## 性质与变异

| 性质 | 变异（标签） | 变异改的文件 | Task |
|---|---|---|---|
| 局域网地址跳过 TUN | 恢复“第一个非回环”（`t2-mut-first-ipv4`）；去掉名字规则（`t2-mut-no-name-rule`）；去掉网段规则（`t2-mut-no-range-rule`） | `e2e/fixtures/lan-address.ts` | T2 |
| 补了启动等待的测试不被启动任务插队 | 每类去掉补的等待，外来领导者的探针（`t4-mut-<类>`） | 入库的代表测试（探针包住它时）；否则探针里同一行，另以 `t4-probe-diff-<类>` 核探针与真测试只差插领导者的几行 | T4 |
| m-2（若修）先等启动任务再扣项目锁 | 去掉 `:67` 之前的等待（`t4-mut-m2-no-wait`） | `BS/row_lock_fixture_acquisition_test.go`（规则同上） | T4 |
| 前两处锁检查不被在途的分发误报 | 去掉 `waitForFanouts`（`t5-mut-nowait-no-wait`） | 拷进 worktree 的 `L/probes/zz_probe_r10_test.go` | T5 |
| 资产清理的间隔够这个测试用 | `CleanupInterval: time.Hour` → `time.Minute`（`t6-mut-cleanup-1m`） | `BS/asset_fixture_test.go:37` | T6 |
| Go 测试容器的端口在段内、不撞占用、重起换新口 | 选口返回 0（`t7-mut-pick-zero`）；不试绑（`t7-mut-no-bind-check`）；不记已发（`t7-mut-no-reservation`）；重起仍用原口（`t7-mut-same-port`） | `server/internal/platform/postgres/pgtest/hostport.go` | T7 |
| s3test 的副本同上 | 选口返回 0（`t7-mut-s3-pick-zero`） | `server/internal/platform/s3test/hostport.go` | T7 |
| 两份 `hostport.go` 不走样 | 一份的移除超时改一个数（`t7-mut-copies-drift`） | `server/internal/platform/s3test/hostport.go` | T7 |
| e2e 测试容器同上，回收器绑段内的口 | `t8-mut-pick-zero`、`t8-mut-no-bind-check`、`t8-mut-no-reservation`、`t8-mut-same-port`；不设回收器的口（`t8-mut-reaper-docker-picks`） | `e2e/fixtures/host-port.ts` | T8 |
| 描述之下的点击等编辑器 | 去掉加的等待（`t9-mut-i8`、`t9-mut-i10`、`t9-mut-f16`） | 拷进 worktree 的 `L/probes/held-editor.spec.ts` | T9 |
| F16 的展开等可编辑与只读都有的 `.ProseMirror` | 改等 `[contenteditable="true"]`（`t9-mut-expand-editable`） | `e2e/fixtures/issue-detail-page.ts` | T9 |
| 收集箱描述的定位唯一 | 改回 `[contenteditable]`（`t10-mut-locator`） | `e2e/fixtures/intake-pages.ts` | T10 |
| H20 的窗口杀得死它守的变异 | 每个窗口一个产品变异，6 倍降速（`t10-mut-h20-<行>`） | 各变异所在的产品文件（台账写） | T10 |
| I4 先等新表再查表头 | 列表只取 99 行（`t11-mut-99-rows`）；表头 `aria-sort` 恒为 `none`（`t11-mut-aria-sort`） | 页大小所在的文件（台账写）；`C/components/issues/issue-layouts/spreadsheet/spreadsheet-header-column.tsx:33` | T11 |
| G2 的日子由拨好的时钟定 | 目标取 `day` 次日上海的零点（`t12-mut-next-midnight`）；offset 为 0（`t12-mut-real-clock`） | `e2e/stories/planning/g2-cycle-status-page.spec.ts` | T12 |
| 撤销不重读已有图片（若修） | 撤回修复（`t13-mut-revert`） | 修法所在的编辑器文件（台账写） | T13 |
| F11 的局部放过只认那张复制品、且要它后来读成（若放过） | 放宽到任何资产（`t13-mut-any-asset`）；只看 id 与文字（`t13-mut-id-and-text-only`） | `e2e/stories/files/f11-editor-images-page.spec.ts`（`expected` 所在） | T13 |
| C7（若修） | 按根因定，名字写台账 | 台账写 | T14 |

## Tasks

**编号**（re-102 之后重排；re-102 与设计台账 `progress.md:19-21` 用的是旧号）：旧 T1 → T1；旧 T7 → T2；旧 T2 拆为 T3（足迹与普查）、T4（复现、补等待与 m-2）；旧 T3–T6 → T5–T8（旧 T4 去掉了 07.4）；旧 T8–T14 → T9–T15。检查点 0 在 T2 之后，由主控做，不另算 Task。

### T1 phase、回填与台账（主控）

**Files：**
- Modify：`tools/keywords.json:2`；`docs/v0/M8-open-release/handoffs/M7-closeout.md`（`:200` 之后插一段）；`docs/v0/M8-open-release/M8-design.md:513`（§14 的 P1a 一行）、`:447`（§12 的 P1a 一行链本 spec 与 plan）
- Create：`docs/v0/M8-open-release/reviews/P1a-flaky-tests-guards-review.md`（`SR` 骨架）；`L/` 下的工具与 `L/implementer-brief.md`

**Interfaces：**
- Produces：`L/run-check.py`、`L/mutate.py`、`L/wait-run.sh`、`L/archive.py`、`L/doc-links.py`（取 `.superpowers/sdd/M8-design/`，台账路径改 `L`）；`L/gates.sh <前缀>`（七项：gen-check、lint-go、test 两路、lint-web、knip、test-web、build+e2e）、`L/final.sh <前缀>`（七项之后八个页面配置：m7-pages、m6-pages、m6-acceptance、m4-list、m4-filters、m4-detail、m4-collaboration、m5-content，每个 chromium+firefox 一次、WebKit 单独 `--workers=2` 一次），都取 M7/P8 归档的同名脚本、只改路径；基线数：`t1-default-list` 的条数。

- [ ] **Step 1 核对基线**：`git rev-parse HEAD HEAD^1 HEAD^2`（noff 的双父），`python3 L/run-check.py t1-default-list sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list'`，末行应为 594（T2 之后 598、T8 之后 605，spec §2.14）；不符照实写、改 spec 与本 plan 的数。
- [ ] **Step 2 phase**：`K:2` 改 `"M8/P1"`；`python3 L/run-check.py t1-keywords node tools/keywords.mjs` → exit 0。提交 `test(M8/P1): 关键词的 phase 改为 M8/P1`（这是 P1a 的第一个实现提交）。
- [ ] **Step 3 回填 M7-M8-11.1**：以 GitHub 的作业接口只读取 run 46443794839 的 web 作业各步秒数与 runner 映像（`gh run view 46443794839 --json jobs`；`gh` 未登录时读 Actions 页的作业与步骤，收据 `t1-ci-46443794839`）；在 `HO8/M7-closeout.md:200` 之后插“**处理结果（M8/P1，回填第三个数）：**”一段（spec §2.1 的数与出处、三次连续都在八成之内、由收尾以指针关闭）。
- [ ] **Step 4 `SR` 骨架与设计**：`SR` 九节（spec §2.1）；设计 §14 的 P1a 一行改“进行中”、链本 spec、plan 与预检；`python3 L/run-check.py t1-doc-links python3 L/doc-links.py` → 0 broken。提交 `docs(M8/P1): …`。检查点 0 不在本 Task（T2 之后，见下）。

### T2 局域网夹具（M7-M8-20.8、-20.9）

**Files：**
- Create：`e2e/fixtures/lan-address.ts`、`e2e/stories/smoke/lan-address.spec.ts`
- Modify：`e2e/fixtures/issue-collaboration-page.ts:1`、`:9-12`

**Interfaces：**
- Produces：`export function lanAddress(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>, override?: string): string`（规则见 spec §2.6；报错的消息列出全部候选与跳过的理由）。

- [ ] **Step 1 本机 RED**：`ifconfig` 有 `198.18.` 的 `utun`（`t2-tun`；没有就停下报告主控，不往下做）；`make build build-s3-fixture` 之后跑 C8/C12 的局域网一支（`collaboration-interactions.spec.ts:582` 所在的测试，默认配置 `--project=chromium`）→ 败在 `/readyz`（`t2-red-lan`）。
- [ ] **Step 2 RED（纯）**：`lan-address.spec.ts` 四格（spec §2.6）：① `utun3: 10.8.0.2`、`eth9: 198.19.255.254` 在前、`en0: 192.168.1.20` 在后 → `192.168.1.20`，同一格另以一张表核段外的 `198.20.0.1` 被取；② 只有 `utun1024: 198.18.0.1` 与回环 → 抛错且消息含它；③ 覆盖为 `192.168.1.20` → 它；④ 覆盖为 `10.9.9.9`（表里没有）→ 抛错。`lan-address.ts` 先补空实现（导出在、返回空串），跑，看四格因性质失败（`t2-red-pure`）。
- [ ] **Step 3 实现** `lanAddress`；`collaborationLANPage` 改调 `lanAddress(networkInterfaces(), process.env.NERVE_E2E_LAN_ADDRESS)`。
- [ ] **Step 4 GREEN**：纯检查过（`t2-green-pure`）；C8、C12 的 24 条在 m4-cleanup 配置里（它收两种；m4-collaboration 只收 C8）以 `--grep "on LAN HTTP"` 跑，chromium+firefox 一次（`t2-green-lan`）、WebKit 单独 `--workers=2` 一次（`t2-green-lan-webkit`），TUN 开着、全过；`mutate.py` 的 `t2-mut-first-ipv4`、`t2-mut-no-name-rule`、`t2-mut-no-range-rule` → 各在第一格失败。
- [ ] **Step 5** `make lint-web`；提交 `fix(M8/P1): 局域网夹具跳过代理的 TUN、可由 NERVE_E2E_LAN_ADDRESS 覆盖`。

### 检查点 0（主控，T2 之后、T3 之前）

- [ ] `sh L/gates.sh cp0`；台账记 bootstrap 第 0、1 路秒数（第 1 路是 +30 秒的基线）；默认套件此时 598 条（594 加 `lan-address` 四格），TUN 开着时 C8/C12 的 24 条照过。别的红照“已知的环境间歇”或先查根因。

### T3 启动任务的足迹与普查（M5-06e、M7-M8-07.2；只出台账的文档）

**Files：**
- Create（台账）：`L/t3-footprints.md`、`L/t3-candidates.sh`、`L/t3-census.md`（不入库，没有提交）

**Interfaces：**
- Consumes：`waitForStartupRuns(t *testing.T, pool *pgxpool.Pool)`（`BS/issue_world_test.go:105`）；`waitForCompletedKinds(t, pool, want map[string]int, logs *lockedBuffer)`（`BS/all_periodic_jobs_test.go:72`）。
- Produces：足迹表（六个任务，加每个世界构造函数等不等）；候选名单；普查名单（每个候选的判据、处理、理由与所属的类）——T4 照它补，T15 抄进 `SR` §4。

- [ ] **Step 1 足迹**：读六个启动任务（`waitForStartupRuns` 列的六个 kind，各自的 worker 与 SQL），`L/t3-footprints.md` 每个任务一行：锁什么（表、行、模式）、读写什么、file:line。另一节列出 `BS` 里每个世界构造函数（`git grep -n "^func new[A-Za-z]*World" -- server/internal/bootstrap`，含 `BS/ending_world_test.go:50`、`BS/membership_world_test.go:49`、`BS/project_row_races_test.go:131`）等不等启动任务（自己或经它调的函数 `waitForStartupRuns`/`waitForCompletedKinds`），带 file:line。
- [ ] **Step 2 候选**：`L/t3-candidates.sh` 以 `git grep` 列出 `BS/*_test.go` 里调 `lockedTables(`、`holding(`、`acquireFixtureRow(` 或 SQL 含 `FOR UPDATE`、`FOR NO KEY UPDATE`、`FOR SHARE`、`LOCK TABLE`、`NOWAIT`，或写 `deleted_at` 的顶层测试，减去同一函数里已有 `waitForStartupRuns`/`waitForCompletedKinds` 或用 `newObservedIssueWorld*` 的（照 spec §2.2 的式子今天 113 个文件、196 个顶层测试），再减去 Step 1 判为会等的别的世界里的；两个数都记（收据 `t3-candidates`），不符照实写。
- [ ] **Step 3 逐个判**：`L/t3-census.md` 每个候选一行：持有或断言的东西、相交的足迹、判据（阻塞的探针、`NOWAIT`、行数、墓碑复原、应用只剩一个连接）、处理（补等待 / 不需要与理由）、所属的类（项目锁、资产行、单连接，或新分出的类）。扣住三个连接的测试单列一节。
- [ ] **Step 4 交回**：台账写每类“要等”的个数；合计超过约 40 处时先报主控（可在实施前把 T4 一分为二，P1a 仍在 16 个 Task 以内）。`Task 3: complete (no commits; L/t3-*.md)`。

### T4 启动任务的复现、补等待与 m-2（M5-06e、M7-M8-07.2、-07.5）

**Files：**
- Modify：T3 判为“要等”的 bootstrap 测试（只在第一把锁或墓碑之前加一行 `waitForStartupRuns(t, w.pool)`，带一行注释指向本条）；若 m-2 要修：`BS/row_lock_fixture_acquisition_test.go:67`（之前一行）
- Create（台账）：`L/t4-order.sh`、探针 `L/probes/zz_probe_standin_test.go`（替身）、`L/probes/zz_probe_leader_test.go`（外来领导者）

**Interfaces：**
- Consumes：`waitForStartupRuns`；`queuedRun(t, pool, holder uint32, sql string, args ...any) (take func() pgx.Tx)`（`BS/startup_run_stand_in_test.go:25`）；`letGoOnceWaitedOn(t *testing.T, pool *pgxpool.Pool, tx pgx.Tx)`（`:80`）；T3 的普查名单。

- [ ] **Step 1 机制（替身）**：每一类挑一个代表测试，替身探针照抄它、在扣锁之后以 `queuedRun` 让替身（照足迹里那个任务的语句）排在持有者之后，替身拿到行之后交给 `letGoOnceWaitedOn`；跑（`t4-mech-<类>`），看失败落在原测试的探针断言上——不是 `receiveWithin` 的 “the stand-in run's row lock” 5 秒，也不是 `queuedRun` 的 “not queued”。替身复现不了的类，台账写明、仍做 Step 2。
- [ ] **Step 2 修前（外来领导者）**：照 M7 的做法（`docs/v0/M7-collaboration/reviews/shard-hash-review.md:38`）：代表测试的应用起来之前往它的库里插一个外来的 River 领导者（`river_leader`），6 秒时让出，启动任务因此落在测试扣锁之后；不补等待跑 5 次 → 5/5 失败（`t4-red-<类>`）。探针优先包住真测试（调入库的测试函数、只在它的应用起来之前插领导者）；做不到就照抄测试，台账写明，Step 4 的变异改探针。Step 1、Step 2 都复现不了的类：写进偶发清单，不补。
- [ ] **Step 3 补等待**：照 T3 的“要等”逐个补在第一把锁或墓碑之前；`python3 L/run-check.py t4-order sh L/t4-order.sh`（核每处 `waitForStartupRuns` 的行号小于同一函数里第一处锁或墓碑的行号）。
- [ ] **Step 4 修后与变异**：外来领导者的探针在补了等待的代表测试上 5/5 过（`t4-green-<类>`）；`mutate.py t4-mut-<类>` 去掉那一行 → 5/5 失败。变异改的文件照 Step 2：包住真测试时改入库的测试；照抄时改探针里同一行，另以 `python3 L/run-check.py t4-probe-diff-<类> sh -c 'diff …'` 贴出探针与真测试只差插领导者的几行。补过的测试各 `-count=3` 跑一次（`t4-touched`）。
- [ ] **Step 5 m-2**：替身探针照抄 `TestRowFixtureAcquisitionWaitsBeforeMemberRecheck`，在 `:72` 之后 `queuedRun(t, w.pool, first.Conn().PgConn().PID(), "SELECT 1 FROM projects WHERE id=$1 FOR NO KEY UPDATE", w.web)`，拿到行之后 `letGoOnceWaitedOn`（`t4-mech-m2`）。在它自己的探针断言上失败：在 `:67` 之前补 `waitForStartupRuns`，以外来领导者核修前失败、修后通过（`t4-red-m2`、`t4-green-m2`），`t4-mut-m2-no-wait`；不失败：`Ruling:` 写“机制成立、探针分得清”，不改，偶发清单的“已核”一栏（P8 照 spec §5 复核）。
- [ ] **Step 6 时长**：`python3 L/run-check.py t4-shard1 make test-shard SHARD=1 SHARDS=2`，bootstrap 第 1 路与 `cp0` 比，超过 +30 秒先停下报告主控；`make lint-go`（`t4-lint-go`）。
- [ ] **Step 7 提交** `test(M8/P1): 启动任务的普查——足迹相交的锁测试在第一把锁之前等启动任务`（名单在台账，由 T15 抄入 `SR`）。

### T5 分发与锁检查（R10，M7-M8-07.1）

**Files：**
- Modify：`BS/assets_resources_test.go:89`（之前一行）、`BS/asset_s3_recovery_test.go:88`（之前一行）、`BS/issue_draft_resources_test.go:25`（之前一行）、`BS/asset_image_account_first_test.go:40`（之前一行）
- Create（台账）：`L/probes/zz_probe_r10_test.go`

**Interfaces：**
- Consumes：`waitForFanouts(t *testing.T, pool *pgxpool.Pool)`（`BS/notification_fixture_test.go:182`）。

- [ ] **Step 1 RED（NOWAIT，确定）**：探针建 `assets_resources_test` 的世界，另开事务 A 持收件人在 `users` 的行 `FOR UPDATE`，建有收件人的工作项，等分发的后端以 `pg_blocking_pids` 排在 A 之后；以一条同形、不带 `NOWAIT` 的检查在另一个连接上排队、读它的 `pg_blocking_pids` 核分发持着哪几行（行锁不在 `pg_locks` 里；台账写，读完取消，收据 `t5-fanout-rows`）；然后起一个 2 秒放开 A 的后台定时器，并立即——在分发 4 秒的锁期限之内（`BS/issue_writes_test.go:78-79`）——对分发持着的那几行（不含 A 扣着的收件人那一行）`FOR UPDATE NOWAIT` → 立即失败（`t5-red-nowait`）。
- [ ] **Step 2 补等待**：四处各在第一把锁之前加 `waitForFanouts(t, w.pool)`。前两处注释“R10（`R03:134`）：在途的分发持 KEY SHARE，M7-M8-07.1”；后两处（`EXCLUSIVE`）注释“R10：前面加工作项的写之前先等分发，M7-M8-07.1”——交接只要等待或注释（`HO8/M7-closeout.md:146`），不设 RED 与变异。
- [ ] **Step 3 GREEN 与变异**：探针在检查之前 `waitForFanouts`：等到 2 秒的定时器放开 A、分发做完，再检查 → 通过（`t5-green-nowait`）；`mutate.py t5-mut-nowait-no-wait`（拷进 worktree 的探针里去掉等待）→ 在 A 还扣着时检查、立即失败。
- [ ] **Step 4 回归**：四个测试 `-count=10`（`t5-four`）；`make lint-go`。提交 `test(M8/P1): 四处锁检查先等通知的分发（R10）`。

### T6 资产清理间隔的守卫（M7-M8-07.3）

**Files：**
- Modify：`BS/purge_late_deletion_test.go:20-40`；`BS/issue_retention_interleaving_test.go:23-34`

**Interfaces：**
- Produces：`const purgeLateDeletionNeeds time.Duration`（`purge_late_deletion_test.go`）；`func newRetentionWorldWith(t *testing.T, also func(*config.Config)) issueWorld`（`BS/issue_retention_interleaving_test.go`，`newRetentionWorld` 改调它、行为不变）。

- [ ] **Step 1 量**：`TestPurgeParentCascadesUnprocessedIssueRows` 本机 `-count=3` 的最长用时（`t6-purge-time`）与最近三次 CI 日志里的用时；`purgeLateDeletionNeeds` = 最长 × 5、向上取整到分钟，不足两分钟取两分钟，台账写数。
- [ ] **Step 2 RED**：先写守卫——世界改由 `newRetentionWorldWith(t, func(cfg *config.Config){ interval = cfg.Files.CleanupInterval })` 建，`interval < purgeLateDeletionNeeds` 即 `t.Fatalf("M7-M8-07.3: the next asset cleanup (every %s) must stay out of this test's %s window", …)`；以 `mutate.py t6-mut-cleanup-1m`（`BS/asset_fixture_test.go:37` 的 `CleanupInterval: time.Hour` → `time.Minute`，全文件恰一处）看它在守卫处失败。
- [ ] **Step 3 GREEN**：干净的源跑这个测试（`t6-purge`）→ 过。
- [ ] **Step 4** `make lint-go`；提交 `test(M8/P1): 资产清理间隔的前提成为会失败的守卫`。

### T7 Go 测试容器的主机端口（M6-05 的 Go 一半）

**Files：**
- Modify：`server/internal/platform/postgres/pgtest/hostport.go:13-57` 与 `hostport_test.go`；`server/internal/platform/s3test/hostport.go` 与 `hostport_test.go`（两份同样改）；`server/internal/platform/postgres/pgtest/pgtest.go:110-117`；`server/internal/platform/s3test/service.go:64-79`
- Create：`server/internal/archtest/hostport_copies_test.go`；（台账）`L/probes/zz_probe_ports_test.go`

**Interfaces**（两个包各一份，都不导出；不合成共用的包：`server/internal/archtest/rules_test.go:43` 的规则与 `:253-260` 的 `platformPackagesAreIndependent` 不许平台的包互相导入）：
- Produces：`const hostPortFirst, hostPortLast = 20000, 32767`；`func pickHostPort() (int, error)`——候选在段内均匀随机（`math/rand/v2`），此刻在 `127.0.0.1` 与 `0.0.0.0` 都绑得上（只 `bind` 不 `listen`、不带 `SO_REUSEADDR`）、本进程没发过的口；接缝 `func pick(candidate func() int, bindable func(int) bool) (int, error)`；`func hostPortRefused(err error) bool`（由 `hostPortTaken` 改名）——Linux 的 “programming external connectivity … address already in use”、“port is already allocated”，与 Step 1 实录的 Docker Desktop 文字；`startPublished(start func(port int) (C, error)) (C, error)`（`C` 为各包的容器类型）——至多三次，每次新 `pickHostPort`，被拒即删容器再起，别的错误立即返回，与今天相同；`TestHostPortCopiesAreTheSame(t *testing.T)`（`archtest`）。

- [ ] **Step 1 根因与文字（本机探针）**：① 先 `docker ps` 核没有别的 testcontainers 在起（`t7-docker-ps`）；先起一个容器让回收器就位（回收器不算进 N）；让 Docker 挑一次口读出 p0、删掉容器，占住 p0 之后的两三百个口（只 bind，个数与时长的上限写台账）；让 Docker 挑口连起 20 个 Postgres 容器，记失败数与签名（`t7-probe-vm-range`）；同样的占用下以段内显式端口起 20 个（`t7-probe-band`）→ 20/20。探针的容器用可识别的名字、跑完删掉。② 占住端口 p，以 `HostPort: p` 起容器，实录 Docker Desktop 的错误文字（`t7-probe-refusal-text`）。① 的前一半一次都没失败：照实写，根因的证据只剩 M6 的日志，仍照 R6 做。
- [ ] **Step 2 RED**：两个包的 `hostport_test.go` 各加 `TestPickGivesPortsInTheBandOnly`（候选序列含 0、49152、55000、60999、65535 与段内一个，只发段内的）、`TestPickSkipsAPortHeldOnTheHost`（真绑住段内口 q，候选先给 q，发的不是 q）、`TestPickNeverGivesAPortTwice`（候选重复给同一口，第二次不发它）、`TestStartPublishedGivesEachStartANewPort`（前两次被拒，三次起收到的口各不相同）；既有的 `TestHostPortTaken` 随函数改名 `TestHostPortRefused`，“a host port Docker had already given out”一格由 false 改 true（注释写理由），加 Step 1 实录的 Docker Desktop 文字（true）与 “context deadline exceeded”（false）两格，“a port in use elsewhere”与 nil 照旧 false；既有的 `startPublished` 各格断言不变，起函数多收一个 `port`。补空实现后跑，看新格因性质失败（`t7-red`）。
- [ ] **Step 3 实现**：两份 `hostport.go` 同改，并把今天的差（`:31-32` 的一句注释与 20 秒对 30 秒的移除超时）统一成同一句、同一个值；`pgtest.go` 以 `testcontainers.WithHostConfigModifier` 把 `5432/tcp` 绑到选出的口；`s3test/service.go:73-75` 的 `HostConfigModifier` 给 `8333/tcp` 带上 `HostPort`。`hostport_copies_test.go` 读两份，把包名、容器类型的导入与容器类型换成同一个占位之后比，不同即失败并打印差的行（spec §2.5，长期的检查）。
- [ ] **Step 4 GREEN**：`go test -count=1 ./internal/platform/postgres/pgtest ./internal/platform/s3test ./internal/archtest`（`t7-green`）；Step 1 ① 的占用下（回收器先就位）`go test -count=3 ./internal/platform/postgres/pgtest`（`t7-under-load`）过；两路全量 `make test-shard SHARD=0 SHARDS=2`、`SHARD=1`（`t7-shard0`、`t7-shard1`）过——显式端口第一次在并行的包里跑。
- [ ] **Step 5 变异**：`t7-mut-pick-zero`、`t7-mut-no-bind-check`、`t7-mut-no-reservation`、`t7-mut-same-port`（改 pgtest 的一份）各在所守的格失败；`t7-mut-s3-pick-zero`（改 s3test 的一份）在 s3test 的段内一格失败；`t7-mut-copies-drift`（s3test 的一份的移除超时改一个数）→ `TestHostPortCopiesAreTheSame` 失败。
- [ ] **Step 6** `make lint-go`；提交 `fix(M8/P1): Go 的测试容器在不与临时端口重叠的段里随机自选主机端口、被拒换口`。

### T8 e2e 测试容器的主机端口与本机说明（M6-05 的 e2e 一半、M7-M8-20.12、-20.13）

**Files：**
- Create：`e2e/fixtures/host-port.ts`、`e2e/stories/smoke/host-port.spec.ts`
- Modify：`e2e/global-setup.ts:14`（之前设回收器的口）；`e2e/fixtures/db.ts:52-58`；`e2e/fixtures/s3-container.ts:6-11`、`:21-27`（`start` 消息收 `port`）；`e2e/fixtures/s3.ts:117-180`（子进程的环境带回收器的口）；`README.md:18-21` 之后一条、`:89-110` 之间一条（指回前一条）

**Interfaces：**
- Produces（e2e 不受 Go 的架构测试约束，一份）：`export const hostPortBand = { first: 20000, last: 32767 } as const`；`export async function pickHostPort(): Promise<number>`（段内均匀随机、试绑、进程内不重号）；`export function choosePort(candidate: () => number, bindable: (port: number) => Promise<boolean>): Promise<number>`（纯检查用的接缝）；`export function hostPortRefused(error: unknown): boolean`（T7 的三种文字，加 testcontainers 的 “Timed out after … waiting for container ports to be bound to the host”）；`export async function onHostPort<C>(start: (port: number) => Promise<C>): Promise<C>`（至多三次，每次新口，每次重起打印原因）；`export async function withReaperPort(env: NodeJS.ProcessEnv, pick: () => Promise<number>): Promise<void>`（环境里没有 `TESTCONTAINERS_RYUK_PORT` 就设成 `pick()` 的口，已有就不动）。

- [ ] **Step 1 RED**：`host-port.spec.ts`（用 `@playwright/test` 的 `test`，不开浏览器；标题不以故事编号开头）七格：段内、跳过被占、不重号、认出拒绝的文字（含 testcontainers 的绑定超时）、被拒换口重起至多三次且三次各是不同的口、别的错误立即返回、回收器的口（没有就给段内口，已有就不动）。`host-port.ts` 先补空实现（导出在、返回错的值），跑 `--project=chromium e2e/stories/smoke/host-port.spec.ts`，看七格因性质失败（`t8-red`）。
- [ ] **Step 2 实现** `host-port.ts`。Node 没有只 bind 的 TCP 接口：试绑以监听再关上做，先核本机防火墙的状态（`/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate`，`t8-firewall`）并写台账。`startPostgres` 以 `.withExposedPorts({ container: 5432, host: port })` 经 `onHostPort` 起；S3 子进程的 `LoopbackContainer` 用消息里的 `port`，`startS3` 被拒时关掉子进程、换口整体重起；全局准备在 `Promise.allSettled` 之前 `withReaperPort(process.env, pickHostPort)`，S3 子进程的环境带上它；回收器由先拿到 testcontainers 文件锁的一方建（父进程的 Postgres 或 S3 子进程，`TCN/reaper/reaper.js:31`）；它被拒或绑定超时时，那一次起容器照 `onHostPort` 换一个回收器的口再起（12.1.0 建回收器失败时不缓存、下一次重读环境变量，`:26-53`、`:77-79`；失败的回收器容器有没有留下照实核，留下就删）。
- [ ] **Step 3 GREEN**：smoke 过（`t8-green`）；`--list` 为 605（`t8-default-list`）；`make build build-s3-fixture` 之后跑 s3 夹具的自检 `e2e/stories/smoke/s3-lifecycle.spec.ts`（`--project=s3-fixture`）与一个用 S3 的故事（`t8-s3`）；T7 Step 1 ① 的占用下（回收器先就位，或把回收器的失败单列、不算进结论）跑一次 `e2e/stories/smoke/s1-server-ready.spec.ts`（`t8-under-load`）。
- [ ] **Step 4 变异**（都改 `e2e/fixtures/host-port.ts`）：`t8-mut-pick-zero`、`t8-mut-no-bind-check`、`t8-mut-no-reservation`、`t8-mut-same-port`、`t8-mut-reaper-docker-picks` 各在所守的格失败。
- [ ] **Step 5 README**：spec §2.5 的“本机说明”写成“开发环境”里一条（端口段与原因、回收器的残余、守护进程超时的记法与“连续两次停下”、等回收器收尸与容器为 0 再等 20 秒、不动别的容器与 Docker Desktop、可选的 macOS 临时端口段），“端到端测试”里一条指回去；`t8-doc-links`。
- [ ] **Step 6** `make lint-web`、`make knip`；提交 `fix(M8/P1): e2e 的测试容器与回收器自选主机端口、被拒换口；README 写本机 Docker 的做法`。
- [ ] **Step 7 分支 CI（主控）**：推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p1a <全 SHA>`；`SR` §5 记 server 两路（作业、Test、bootstrap）与 e2e 两片，各带 runner 映像。显式端口第一次在 Linux 的并行包里跑；红了先查根因。

### T9 晚到的描述编辑器（M6-13*、M5-06i）

**Files：**
- Modify：`e2e/fixtures/issue-detail-page.ts:26-33`（加 `expandBelowDescription`，必要时 `descriptionMounted`）；`e2e/stories/issue/i8-sub-issues.spec.ts:110-111`；`e2e/stories/issue/i10-links.spec.ts:48-49`；按 Step 1 的结论：`i2-update-issue.spec.ts`、`i17-delete-issue.spec.ts`、`review-interactions.spec.ts`；`e2e/stories/files/f16-content-lifetime-page.spec.ts:143-146`、`:695-697`；`e2e/stories/files/f9-comment-files-page.spec.ts:154`、`:163`；`e2e/stories/files/f18-default-deployment.spec.ts:171`、`:236`；拆文件时 `e2e/playwright.m4-detail.config.ts:8`（i2）、`e2e/playwright.m4-collaboration.config.ts:8`（i18）
- Create（台账）：`L/probes/held-editor.spec.ts`

**Interfaces：**
- Consumes：`descriptionEditorMounted(page, issue: Pick<Issue, "id">)`（`issue-detail-page.ts:31`）；`holdEditorImplementation(page): Promise<{ held: string[]; release: () => void }>`（`e2e/fixtures/editor-chunks.ts:30`）。
- Produces：`export async function expandBelowDescription(description: Locator, trigger: Locator): Promise<void>`——等 `description` 可见，`trigger` 未展开才点，再 `expect(trigger).toHaveAttribute("aria-expanded", "true")`，不重点；只在只读页要点描述之下时：`export async function descriptionMounted(page: Page, issue: Pick<Issue, "id">): Promise<void>`（等 `[id="editor-container-<id>"] .ProseMirror`）。

- [ ] **Step 1 判**：照 spec §2.7 的表读六个文件全文，每个打开详情页之后的点击标出相对描述的位置（`main-content.tsx:71`、`:88`、`:98`、`:134`、`:153`），台账一行一个故事写“加 / 不加 + 理由”；18 个用 `openIssueDetail(` 的文件逐个写已守或判断（`t9-detail-files`）。
- [ ] **Step 2 RED（探针，两条臂）**：`held-editor.spec.ts` 照抄 i8 `:110-113`、i10 `:48-51` 与 F16 的重连一条（`:593`）的打开与第一次点击，打开前 `holdEditorImplementation`，块另由定时器在 1.5 秒时 `release()`。点击一律手动：`mouse.down()` 在目标上，编辑器还没挂上就 `release()` 并等它挂上，再 `mouse.up()`（按下与抬起夹着挂载）。chromium、firefox 各 `--repeat-each=6`（`t9-red-held`）→ 原写法在点击处失败（F16 是 `aria-expanded` 未变或文件选择器不来）。
- [ ] **Step 3 改**：i8、i10 在第一次点击之前 `await descriptionEditorMounted(page, <工作项>)`；Step 1 判为“加”的其余故事同（`i2-update-issue.spec.ts` 525、`i18-search.spec.ts` 500 行超线：要加行先按场景拆文件，单独提交，新文件同一提交加进上面点名的配置，默认配置、m4-detail 或 m4-collaboration、m4-cleanup 各自 `--list` 前后同名同数）；`openFiles` 改为一行 `expandBelowDescription(c.document, c.trigger)`，`ownerFileReadOnly` 的 `:696` 同（净行数不增）；f9、f18 的评论附件照同一写法。
- [ ] **Step 4 GREEN 与变异**：探针对改后的写法 12/12 过（`t9-green-held`）；`t9-mut-i8`、`t9-mut-i10`、`t9-mut-f16`（探针里去掉等待）→ 失败；`t9-mut-expand-editable`（`issue-detail-page.ts` 里 `expandBelowDescription` 改等 `[contenteditable="true"]`）→ F16 `:672` 的访客只读一段在 chromium 挂到期限。
- [ ] **Step 5 配置**：改过的文件在 m4-detail、m4-cleanup、m5-content 各跑 chromium+firefox 一次、WebKit 单独 `--workers=2` 一次（`t9-m4-detail`、`-webkit` 等）；f18 在 m5-demo 跑一次（`t9-m5-demo`）。`review-interactions`（只在 m4-cleanup）与 f18（只在 m5-demo）不在 `final.sh` 的八个配置里：这两份收据是它们的终证，台账写下本 Task 的末个提交，终检时核这两个文件此后没有再改。
- [ ] **Step 6 Review Focus 1**：F16 `:672` 的访客只读段在 chromium、firefox 下过；`review-interactions.spec.ts:263` 的归档一支只在加了等待时单列，没加就从 Review Focus 1 拿掉（台账 `Ruling:`）。
- [ ] **Step 7** `make lint-web`；提交 `test(M8/P1): 描述之下的点击先等编辑器挂上——六个详情故事与 F16 的展开`。

### T10 收集箱描述的定位与 H20 的窗口（M7-M8-20.4、-20.5）

**Files：**
- Modify：`e2e/fixtures/intake-pages.ts:274-277`；按 Step 4 的结论：`e2e/stories/collaboration/h20-view-pages.spec.ts:111`、`:139`、`:168`、`:206`；文件净增超过 25 行时另起 `e2e/stories/collaboration/h20-<名>-pages.spec.ts`（合 `e2e/playwright.m7-pages.config.ts:10` 的式子）
- Create（台账）：`L/probes/intake-image.spec.ts`、`L/probes/h20-throttle.spec.ts`

- [ ] **Step 1 RED（20.4）**：探针给收集箱条目的描述放一张图片（照 `E/stories/files/f11-editor-images-page.spec.ts` 的造法），打开收集箱页，`intakeDescription(page, issue).click()` → strict mode 多元素（`t10-red-locator`）。
- [ ] **Step 2 改与 GREEN**：定位改为 `` intakeDetail(page).locator(`[id="editor-container-${issue.id}"] .ProseMirror`) ``，注释改“编辑器的根，可编辑与只读都是它”；探针过（`t10-green-locator`）；六处调用所在的三个文件 chromium 过（`t10-intake-files`）；`t10-mut-locator` → 探针失败。
- [ ] **Step 3 H20 的变异**：四个窗口各找它守的产品变异（M7/P6a 台账的 `t12-mut-late-seed-revives` 等；没有就照窗口的断言写一个让迟到的回答写进页面的变异），台账一行一个窗口、写变异改的文件。
- [ ] **Step 4 降速裁定**：`h20-throttle.spec.ts` 照抄第一个测试、开头 CDP `Emulation.setCPUThrottlingRate` 6，四个变异各跑 3 次（`t10-mut-h20-<行>`），记每次“回答答到 → 不该有的东西出现”的毫秒数。3/3 被杀、且最大不过 500 毫秒：窗口留下；否则那一处改为“回答答到、`settled` 之后再两帧（`requestAnimationFrame` 两次）立即断言”，以同一变异在 1 倍（chromium、firefox、WebKit 单独）与 6 倍（chromium）下都核到被杀，台账 `Ruling:` 写明 Firefox、WebKit 的降速结论是从 chromium 推的。
- [ ] **Step 5** 第一个测试三种引擎的时长前后各记一次（`t10-h20-before`、`t10-h20-after`；WebKit 单独 `--workers=2`）；文件净增超过 25 行先把 `:283` 的键盘一条另起文件（新文件名合 m7-pages 的式子，m7-pages 与默认配置 `--list` 前后同名同数）。`make lint-web`；提交 `test(M8/P1): 收集箱描述的定位改为 .ProseMirror；H20 的一秒窗口以降速的证据定留换`。

### T11 I4 的表格排序（M5-06h）

**Files：**
- Modify：`e2e/stories/issue/i4-list-order-calendar.spec.ts:267-375`（搬出）；`e2e/playwright.m4-list.config.ts:8`
- Create：`e2e/stories/issue/i4-table-order-page.spec.ts`；（台账）`L/probes/i4-throttle.spec.ts`

- [ ] **Step 1 拆**：`tableOrders` 与按列的四条故事（`:267` 起到它们的末尾）连同只有它们用的导入原样搬进 `i4-table-order-page.spec.ts`，同一提交把它加进 `playwright.m4-list.config.ts:8` 的文件名单（m4-cleanup 经 `previous` 跟着收）；默认配置、m4-list、m4-cleanup 各自 `--list` 前后同名同数（`t11-list-<配置>-before`、`-after`）。单独提交 `refactor(M8/P1): I4 的表格排序四条另起文件`。
- [ ] **Step 2 RED**：探针照抄一条（`label_name`），打开列表之后 CDP 降速 8 倍，3 次（`t11-red-8x`）→ 败在表头的 `aria-sort`；探针记点击之后行数有没有先落到 0，并核换排序之前的表第一行不是 `wanted[0]`。3/3 不红就加倍数到复现为止（`t11-red-<倍数>x`），记倍数。
- [ ] **Step 3 改**：选排序之后先轮询查询（原 `:358-360`），再给第一个只有新表才满足的断言 15 秒——第一行的 `td[id^="issue-"]` 是 `issue-${wanted[0]}`，或直接给 `aria-sort`（台账 `Ruling:`）——注释写 h13ci 的数与本 Task 量到的数；之后 `toHaveCount(100)`，再查 `aria-sort`。
- [ ] **Step 4 GREEN**：探针对新写法在 Step 2 的倍数下 3/3 过（`t11-green`）；四条 chromium `--repeat-each=3` 过（`t11-repeat`）。
- [ ] **Step 5 变异**：`t11-mut-99-rows`（列表的页大小让第一页只到 99 行，台账写改的文件与行）→ 在 `toHaveCount(100)` 失败；`t11-mut-aria-sort`（`spreadsheet-header-column.tsx:33` 恒为 `"none"`）→ 在 `aria-sort` 失败。
- [ ] **Step 6** m4-list 配置 chromium+firefox、WebKit 单独各一次；`make lint-web`；提交 `test(M8/P1): I4 的表格排序先等新表再查表头`。

### T12 G2 (page) 不依赖运行的时刻（M6-16）

**Files：**
- Modify：`e2e/stories/planning/g2-cycle-status-page.spec.ts`（全文，约 125 → 130 行）
- Create（台账）：`L/probes/g2-midnight.spec.ts`

**Interfaces：**
- Consumes：`clockTest`（`e2e/fixtures/test.ts:103`）的 `clockWorld: ClockWorld`；`ClockWorld.advance(offset: string): Promise<ClockRun>`（`e2e/fixtures/clock.ts:16`、`:103-115`；`ClockRun` 有 `nerve.baseURL`、`api`）；`anotherBrowser(browser, baseURL, tokens, timezoneId?)`（`e2e/fixtures/workspace-pages.ts:17`）。
- Produces（文件内）：`function shanghaiNoonTwoDaysOn(now: Date): { at: Date; day: string }`——`day` = 上海此刻的日子加两天，`at` = `${day}T04:00:00Z`。

- [ ] **Step 1 改**：目标取 `shanghaiNoonTwoDaysOn(new Date())`，offset = `Math.ceil((at − now)/1000)` 秒、`world.advance(`${s}s`)`，账户、项目、迭代都经 `advanced.api` 建，浏览器 `anotherBrowser(browser, advanced.nerve.baseURL, tokens, "Pacific/Pago_Pago")`；删 `anotherDayZone`；`:63` 改为断言浏览器的真实日子不是 `day`、`:121` 改为以 `Date.now() + offset` 算的上海日子仍是 `day`；`test.setTimeout(60_000)`（两个 nerve 进程，H2–H4 (page) 的先例）；文件头注释写来历（M6-M8-16）。
- [ ] **Step 2 RED（复现原失败，探针）**：`g2-midnight.spec.ts` 照抄改后的故事，目标改为 `${day}T15:59:50Z`（那天上海的 23:59:50），建好迭代、断言过状态之后等到 `Date.now() + offset` 过了上海的午夜再开页 → 必败在 “Active cycle” 一段（`t12-red-midnight`）；另跑一次不等就开页的，照实记（十秒内做完就不跨日）。
- [ ] **Step 3 GREEN**：chromium `--repeat-each=3`（`t12-green`）与 m6-pages（chromium+firefox、WebKit 单独）各一次过。
- [ ] **Step 4 变异**（都改入库的故事）：`t12-mut-next-midnight`（`T04:00:00Z` → `T16:00:00Z`，即 `day` 次日上海的零点，nerve 的日子从头就是次日）→ 状态的断言失败；`t12-mut-real-clock`（offset 为 0，`day` 照旧）→ 状态的断言失败。
- [ ] **Step 5** `make lint-web`；提交 `test(M8/P1): G2 (page) 把 nerve 的时钟拨到上海正午，不再依赖运行的时刻`。

### T13 F11 的中止读（M6-07，限时一天，主控计时）

**Files：**
- Create：`web/packages/editor/src/editor-image-undo.test.tsx`（`editor-images.test.tsx` 472 行，不往里加）
- Modify（按根因）：`web/packages/editor/src/extensions/custom-image/components/node-view.tsx:24`、`use-image-read.ts` 或撤销所在的扩展；或 `e2e/stories/files/f11-editor-images-page.spec.ts` 的 `finish(expected)` 调用
- Create（台账）：`L/probes/f11-undo-reads.spec.ts`、`L/probes/f11-abort-texts.spec.ts`

- [ ] **Step 1 RED**：`editor-image-undo.test.tsx` 的 `test("does not read an existing image again when an undo follows a refused paste")`：正文含一张已有图片，照 F11 做一次被拒的粘贴再撤销，断言对那张图片的读（元数据与内容）次数在撤销前后不变；`pnpm --filter @nerve/editor exec vitest run src/editor-image-undo.test.tsx`（`t13-red`）。jsdom 里不失败：改用浏览器探针 `f11-undo-reads.spec.ts` 数撤销前后的 `GET /api/v0/assets/{id}` 与 `…/content`（`t13-red-browser`）。
- [ ] **Step 2 根因**：从 RED 的复现定是哪一个事务、节点视图为何被销毁重建（ProseMirror 的 `NodeView.update` 返回假，或撤销换了节点），`SR` §3 写根因与证据；台账 `Ruling:` 写“非预期 → 修编辑器”或“预期 → F11 局部放过”。
- [ ] **Step 3a 修编辑器**（非预期）：最小的修法让撤销不再重读（同一节点保留视图，或读按资产 id 复用已答到的快照——只在同一个编辑器实例与 `images.signal` 之内）；Step 1 的测试过（`t13-green`）；`t13-mut-revert` → 失败；`make test-web`、F11、F12、F16 的页面故事（m5-content 配置）过，F16 `:672` 一条是复用越界的回归；观察器不改。
- [ ] **Step 3b 局部放过**（预期）：先以 `f11-abort-texts.spec.ts` 实录三种引擎自然中止那张复制品的读时的文字（`t13-abort-texts`）。F11 的 `finish` 传 `expected`，只认：那张复制品的内容读、请求没有答到、次数不多于撤销的次数、其后同一资产有一次读成、故事结束时图片已解码（spec §2.11）。对照：`t13-ctl-other-abort` 以 `route.abort` 中止另一张资产的读 → `finish` 照旧报错；`t13-ctl-copy-no-replacement` 撤销之后把复制品的内容读一律中止、没有替代 → `finish` 照旧报错。变异（改 `f11-editor-images-page.spec.ts` 的 `expected`）：`t13-mut-any-asset`（放宽到任何资产的中止）→ `t13-ctl-other-abort` 不再报错；`t13-mut-id-and-text-only`（只看 id 与文字）→ `t13-ctl-copy-no-replacement` 不再报错。
- [ ] **Step 4** F11 在 m5-content（chromium+firefox、WebKit 单独）与 chromium `--repeat-each=5`（`t13-repeat`）都过。主控计的一天到了而 Step 2 定不下：先提交已做的、交回主控；F11 进偶发清单，主控报负责人（M6-M8-07 的验收只剩负责人决定），处理结果写“继续（P8）”。
- [ ] **Step 5** `make lint-web`、`make test-web`、`make knip`；提交 `fix(M8/P1): …`（按 3a/3b 写明）；3a 时 `docs/v0/frontend-changes.md` 的 M8 一节加一行（由 T15 统一写）。

### T14 C7 与 e2e 每片的余量（M6-01，C7 限时半天，主控计时）

**Files：**
- Modify（按根因）：`e2e/stories/issue/collaboration-interactions.spec.ts:456-475`（净行数不增；要增先拆文件，新文件同一提交加进 `e2e/playwright.m4-collaboration.config.ts:8`，m4-cleanup 经 `previous` 跟着收）
- Create（台账）：`L/probes/c7-recorder.spec.ts`、`L/t14-margin.md`

- [ ] **Step 1 证据**：读三次 CI 失败的记录与 trace 摘要（`HO8/M6-closeout.md:12`、`:25`、`:41`；`/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M6-P7c-integration-20261116/payload/worktree/.superpowers/sdd/P7c-palette-mobile/ci-evidence/` 与同目录的 `ci-main/`），台账按形状分三类。
- [ ] **Step 2 复现**：`c7-recorder.spec.ts` 照抄 `:423` 的故事，`addInitScript` 装 MutationObserver 记面板的 `data-leave`、`data-closed`、`hidden` 与 `getAnimations().length` 及 `performance.now()`；chromium 自然时序 `--repeat-each=40`、CDP 4 倍降速 `--repeat-each=40`（`t14-natural`、`t14-rate4`），各一轮；记每种形状出现的次数。
- [ ] **Step 3 定因**：候选至多三个（spec §2.12 的例子之外的也照此），每个以一个对照或变异证实或证伪（例：慢退场的规则改为对面板恒生效，看形状是否消失），台账逐条 `Ruling:`。
- [ ] **Step 4 修或记**：根因在故事的技法 → 只改故事，复现的探针修前有失败、修后 80 次全过，再以一个把修法撤回的变异核；根因在产品且用户可感 → 先提交已做的、停下报告主控；主控计的半天（两轮、三个候选）到了仍定不下 → 交回主控，偶发清单（证据、形状、规则“再失败只重跑一次，再不过停下报告”、P8 照设计 §12 的 P8 一行复核），M6-01 不关闭。
- [ ] **Step 5 余量**：`L/t14-margin.md`：main CI 46443794839、46429329789、46406483846、T8 之后与本段检查点 1 的分支 CI 的 e2e 两片（作业、E2E 一步、runner 映像，`gh` 只读取），以慢映像的最坏值或快映像 × 1.30 比 2100 秒与 1680 秒，加上本段的增量估计（spec §2.14）；结论进 `SR` §5（本 Task 先写三次 main 与 T8 之后的一行，检查点 1 的一行由 T15 补）。
- [ ] **Step 6** 改了故事时 `make lint-web` 与 m4-collaboration（chromium+firefox、WebKit 单独）；提交 `test(M8/P1): …` 或只记台账。

### T15 处理结果、`navigation.yaml`、阶段记录与检查点 1（主控）

**Files：**
- Modify：`HO8/M3-closeout.md`、`M5-closeout.md`、`M6-closeout.md`、`M7-closeout.md`（20 行各加“处理结果（M8/P1）”）；`docs/v0/frontend-changes.md`（T13 走 3a 时）；`SR`；`docs/v0/M8-open-release/M8-design.md:513`

- [ ] **Step 1 08.5**：`HO8/M7-closeout.md:165` 一条下写“处理结果（M8/P1，写明关闭）”：契约文件按模块一个、不受 400 行约束（`V0:444`），`navigation.yaml` 893 行、`issue.yaml` 3285、`planning.yaml` 1880 同理，不拆。
- [ ] **Step 2 处理结果**：spec §1 表的每一行在原交接的那一条下写做法、证据（`SR` 节、收据、提交）与“本段关闭”或“继续（去处）”；`status` 不改。进了偶发清单的行（M6-01 的 C7；07.5 的 m-2 未修时；M6-07 到期未查明时）写“继续（P8）”，不关闭。
- [ ] **Step 3 `SR`**：§2 行 → Task；§3 各 Task 的 `Ruling:`；§4 普查名单（T3 的台账）、偶发清单；§6 本段增加的时长与两片的增量估计；§7 给 P1b、P5（07.4 的逐写缺口）、P6（smoke 的允许类别与 `S3 fixture:`）与 P8（偶发清单与 C7 的判据，spec §5）。`t15-doc-links`、`t15-keywords`；提交 `docs(M8/P1): …`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项与八个页面配置）；`t15-default-list` 应为 605；`python3 L/run-check.py t15-no-ci-change git diff --quiet <基线>.. -- .github`；本机被注销时同一 HEAD 以新前缀只补没到的配置。
- [ ] **Step 5 分支 CI**：主控推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p1a <全 SHA>`；`SR` §5 记 web 三步、server 两路（作业、Test、bootstrap 与比例）、e2e 两片（作业、E2E 一步），各带 runner 映像（M7-M8-11.2）；T14 的余量表补这一行。

## 之后：整审、修复与集成（主控）

1. 一次新的只读整分支 deep-review（`fable`），重点是上面的 Review Focus 与“性质与变异”表；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检 `sh L/final.sh fin`；`python3 L/run-check.py fin-t9-files git diff --quiet <T9 的末个提交>.. -- e2e/stories/issue/review-interactions.spec.ts e2e/stories/files/f18-default-deployment.spec.ts`（这两个文件不在八个配置里，以 T9 的收据为终证）；分支 CI（照 T15 Step 5）；`git merge --no-ff codex/m8-p1a`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替）。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P1a-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P1a 一行与 `SR` §9 由 P1b 的 T1 回填。

**超限时的拆法**：现在 15 个 Task。T4 的“要等”超过约 40 处，或 T13 的根因要改编辑器之外的扩展时，在实施前把那一个一分为二（T4 分项目锁与其余各类；T13 分根因与修法），P1a 仍在 16 个 Task 以内（`D:443`）；两处都要拆时，照同一条把 T13、T14 另起一段。
