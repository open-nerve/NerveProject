# M8 / P4：网页的 Webhook 与调用日志页

> 状态：起草（2026-12-10），待预检。基线 main `7ca1fae2`（`7ca1fae246ffb8dca6578fb1a71a20edefe6d0e6`，H20 修复的合并，父 `9df9f240`（P3b 的合并，父 `18466e08`、`abae1d95`）、`a8c620db`），main CI 48354918600 attempt 1 七个作业全绿（server 678 / 652 / 703 秒，bootstrap 313.040 / 593.618 / 635.422；web 596 / 425；e2e 1150 / 917）。设计见 [M8 设计](../M8-design.md) §2 的 K10（`:41`）、K12（`:43`）与 K19（`:50`），§3.4 的密钥（`:139-140`），§3.6（`:151-177`），§3.7（`:179-183`），§3.8 的“谁读”（`:193`），§3.10（`:204-216`），§5（`:242-257`），§7（`:290-297`），§9（`:362-378`，web 作业的余量 `:376`），§12 的 P4 一行（`:456`）与依赖（`:488`），§14（`:523`），§15 的 A（`:571-576`）、C4、C5（`:594-596`）、H（`:627`），附录 A 的 M1-1、M2-6、M3-02、M3-07*、M3-21*（`:645`、`:655`、`:662`、`:667`、`:677`）；交来的是 [M1 收尾交接](../handoffs/M1-closeout.md)“死成员和死 prop”一节、[M2 收尾交接](../handoffs/M2-closeout.md) §6、[M3 收尾交接](../handoffs/M3-closeout.md) §1 的“页面”“地址的输入框”两条、§2 的“界面状态在以 id 为 key 的布局之下”、§4 的“弹窗的名字”，各段阶段记录的“给 P4”（[P1b](../reviews/P1b-ci-structure-review.md) §7 第 4–6 条、[P2b](../reviews/P2b-webhook-management-review.md) §7 第 14–15 条、[P2c](../reviews/P2c-webhook-delivery-review.md) §7 第 3、10 条、[P2d](../reviews/P2d-webhook-scheduling-review.md) §7 第 2、10 条、[P3a](../reviews/P3a-api-call-log-review.md) §7 第 3 条、[P3b](../reviews/P3b-api-docs-review.md) §7 第 2 条），与 P3b 的限定复审、H20 修复的复审交来的 T1（`A/review-limited.md`、`H/review-fix.md` 末尾的“处理（主控）”）。设计的内联修订：起草时 `D:456` 加本 spec 与 plan 的链接、`D:523` 的进度行（行内改），`D` 仍 771 行；设计的别处与现状相符，不改（§3 R1 写了一处设计没说到的取舍：列表上的开关对非所有者先确认）。

缩写：`D` = M8 设计；`V` = 总体设计 `docs/v0/v0-design.md`（§7.7 在 `:637-657`）；`WEB` = `web/apps/web`；`PKG` = `web/packages`；`WS` = `WEB/app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/webhooks`；`WH` = `WEB/core/components/web-hooks`；`AC` = `WEB/core/components/api-call`（本段新建）；`E` = `e2e`；`L` = 本段台账 `.superpowers/sdd/M8-P4-web-pages/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P4-web-pages-review.md`（T1 建）；`SRb` = P3b 阶段记录；`A` = P3b 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P3b-integration-20261210/payload/worktree/.superpowers/sdd/M8-P3b-api-docs/`；`H` = H20 修复的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-H20-fix-integration-20261210/payload/worktree/.superpowers/sdd/M8-H20-fix/`；`DM` = M7 归档的死成员脚本 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M7-P8-integration-20261130/payload/worktree/.superpowers/sdd/P8-closeout-evidence/dead-members/`；`H1`、`H2`、`H3`、`H7` = M1、M2、M3、M7 的收尾交接。“所有者”= Webhook 的 `owner_id`；“接管”= 非所有者的管理员改它或换密钥之后成为所有者（`D:155`）。

## 1. 目标与边界

P4 是 M8 的第九个实现段（`D:456`）。它把 K12（`D:43`）与 K10 的页面一半（`D:41`）做全：Webhook 的列表、新建、详情、密钥只显示一次与复制、换密钥、启用开关、删除、停用原因、所有者与接管的提示、投递记录子页（只列自己的行）与测试投递，被拒的提示、键盘与焦点、换会话与迟到的回答；个人设置“开发者”下、API 令牌旁的调用日志页（按令牌筛、分页、字段与“记什么、不记什么”的说明）；网页的最后一个 `APIService` 子类改写之后，`APIService`、`api-request-url` 与 `axios` 一并删除，关键词守住旧地址与旧客户端不回来。后端与契约不动。

| 设计的条目（`D:456`） | 本段的做法 | 节 / Task | 验证 |
|---|---|---|---|
| （P3b、H20 修复交来，必做）文档的回填 | `SRb` 的 e2e (2) 逐个比、F7 一行、§4.8、§6、§9 第 2–7 条与 §5 两行；README `:211` 与三份文档的 leader 半句；K11 的消息与变量名；`D` §14 的 P3b 一行、P3b spec 与 plan 的抬头；phase 改 `M8/P4` | §2.1 / T1 | 数以 `A`、`H` 的原件重核；`doc-links`、`keywords`；K11 (page) 照过 |
| （H20 修复交来，必做）收集箱的两格、一个拒的格与选第一行的守卫 | `triage.test.tsx` 的对照与改点 `i-x`；`landing.test.tsx` 的拒；`inbox/root.tsx:80-91` 的 effect 与 `landing.ts` 的 `leave` 共用“整个地址仍等于页面画出的”；先拆 403 行的 `content/root.test.tsx` | §2.2 / T2 | 确定性的 RED/GREEN、变异；H20 的页面故事三个引擎 |
| 基线 | 默认套件 611、web 单测 665 个文件、`--rows M8` 的死成员、旧客户端的使用处、锁文件里的 `axios`、余量的样本 | §2.3 / T3 | 台账；检查点 0 |
| Webhook 的数据层、列表与新建 | 生成的客户端上的 `WebhooksService`、按会话分代的 `WebhooksStore`（工作区 id 为键、`Reconciled`、`oneAtATime`、密钥不进 store）；列表页按权限取数；新建弹窗（一种规则的地址框、五类开关、密钥只此一次与复制） | §2.4 / T4 | 单测与变异 |
| 详情页 | 以 id 为 key；改（只发改了的字段）、开关（列表与详情）、换密钥、删除；状态、停用原因、`failing_since`、密钥不可用；所有者与接管之前、之后的提示；旧的 store、service、表单与 `IWebhook` 删除 | §2.5 / T5 | 单测与变异 |
| 投递记录与测试投递 | 子路由 `…/webhooks/:webhookId/deliveries`、游标分页、只列自己的行与“只给所有者看”；测试投递的 202、合并与 409 | §2.6 / T6 | 单测与变异 |
| 删 `APIService`、`api-request-url`、`axios`；关键词 | 三个文件删、两个测试的探针收掉、依赖与锁文件；`old-webhook-urls`、`old-api-client`（新）、`workspace-address-route` 的文件表；M1-1、M2-6 的关闭核对 | §2.7 / T7 | 关键词的样例、`knip`、锁文件、死成员 |
| 调用日志页 | 个人设置“开发者”的 `api-calls` 一页；按令牌筛、游标分页、字段、说明 | §2.8 / T8 | 单测与变异 |
| K12 (page)、K10 (page) | `E/stories/webhook/k12-webhook-pages.spec.ts`、`E/stories/audit/k10-api-calls-pages.spec.ts`，进 `m8-pages` 三个引擎 | §2.9 / T9、T10 | 数据库断言、变异；默认套件 611 → 619（估） |
| （P1b 交来，建议）建单弹窗等编辑器 | P1b §7 第 6 条的五处故事在第一次点 Save 之前等编辑器挂上 | §2.10 / T11 | 只改测试；照过 |
| 文档、检查点 1 | README、前端改动清单、差异清单、五行交接与 M7-M8-11.5 的处理结果、`SR` §1–§8、e2e 余量的证据 | §2.11 / T12 | 检查点 1 与分支 CI 2 |

交接行：5 行——M1-1（`H1`“死成员和死 prop”：`--rows M8` 的 6 行随改写消失，或写进 `SR`）、M2-6（`H2` §6：Webhook 与调用日志的 store、service 照 `V` §7.7；M8 领域没有模块级的带令牌 service，新 SWR 键带 `loginId`。附录 A 写的“§7”指设计 §7，交接本身只有六节）、M3-02（`H3` §1 的“页面”与“地址的输入框有两种规则”两条：`errorMessageKey`、`useCopyText` 与 `copy-hook` 的例外、`useRouteWorkspace` 与 `workspace-address-route`、`t()`、`webhook.store.ts` 的一条警告、`FieldError` 与 `aria-invalid`、一个字段一种规则）、M3-07*（`H3` §2：详情页以 id 给子树 key，加一个后退的检查；全应用的核对进 v0 之后）、M3-21*（`H3` §4：Webhook 的弹窗经 `ModalTitle`；命令面板与全部弹窗的可及名进 v0 之后）。段间交来的见 §5 的表末。

**P4 之后 main 的样子**：工作区设置的“Webhook”只给管理员（`WORKSPACE_SETTINGS.webhooks` 照旧只许 ADMIN），页面只在调用者是地址的工作区的管理员时取数；列表与详情经 `WEB/core/services/webhooks.service.ts`（构造时收这一代的客户端）与 `WEB/core/store/workspace/webhooks.store.ts`（按工作区的 id 存、`ReconciledByKey`、写经 `oneAtATime`），SWR 键经 `useSessionSWR` 带 `loginId`；密钥只在新建与换密钥的回答里，页面在那个弹窗里显示一次、经 `useCopyText` 复制，从不进 store、不下载 CSV；详情页 `WS/[webhookId]/page.tsx` 的内容以 Webhook 的 id 为 key，显示所有者（是自己则写“你”）、启用与停用原因、`failing_since` 与连续失败数、密钥不可用，非所有者在改、开、关、换密钥之前看得到接管的说明（列表上的开关先确认），之后再提示一次；改只发改了的字段，没有改动不发；投递记录是子页 `WS/[webhookId]/deliveries/page.tsx`，游标分页、只列自己的行，不是所有者时写明；测试投递在详情页。个人设置多一页 `/settings/profile/api-calls`（`TProfileSettingsTabs` 多一个 `"api-calls"`），读 `GET /api/v0/me/api-calls`，可按自己的令牌筛、游标分页，写明记什么、不记什么、30 天与网页自己的写照记。网页里没有 `APIService`、`api-request-url`、`axios`（`web/apps/web/package.json`、`pnpm-workspace.yaml` 的 catalog 与 overrides、锁文件都没有），`IWebhook`、`TWebhookEventTypes`、router store 的 `webhookId`、`WH/utils.ts` 都不在；`tools/keywords.json` 的 phase 是 `M8/P4`，多 `old-webhook-urls`、`old-api-client` 两条，`workspace-address-route` 的文件表含改写后的 Webhook 页面，`copy-hook` 没有例外；默认 e2e 619 条（估，T10 定实数），`m8-pages` 在三个引擎里跑 K10 (page)、K11 (page)、K12 (page)。

**P4 不做**：后端、契约与生成物（`api/`、`server/`、`Makefile` 不动；按凭据种类筛调用日志要接口加参数，不加，§3 R6）；Webhook 的重投、管理员看的调用日志（`D:13`，v0 之后）；收集箱之外的页面的“整个地址”守卫（H20 一族只收这两处，§2.2）；全应用弹窗的可及名、`ModalTitle`、命令面板（M3-21 的余项，v0 之后）；全应用的 key 核对（M3-07 的余项）；CI 的预算、期限与作业结构（e2e 的余量由负责人在 P4 之后定，§2.12、§7）；P2c §7 第 10 条的 H5 (page) 一百张卡的归档（交 P8，§5）。

## 2. 交付合同

### 2.1 P3b 与 H20 修复的回填、phase 与本段阶段记录的骨架（T1，只改文档与 K11 的一句，可派实现代理）

原件：`A/review-limited.md`（可合并，0/0/1/4，末尾 §4“处理（主控）”）、`A/progress.md` 末十五行、`A/fin-*-receipt.json`（18 张）与 `fin-test-shard0/1/2.log`、`fin-build-e2e.log`、`fin-m8-pages*.log`、`A/ci-ci1`、`ci-ci2`、`ci-fin`、`ci-main`、`A/probes/rl-ci/e2e2.py`；`H/review-fix.md`（可合并，0/0/2/4，末尾 §4）、`H/progress.md`、`H/ci-ci1`、`ci-main`；两份归档的 `manifest.json`。数都以原件重核，bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读；与本节或 `PR` 的“起草的核对”不符，以原件为准、写台账。起草时核过的值：18 张 `fin-*` 收据都 exit 0、`inputs_unchanged`、HEAD `abae1d95`（`abae1d95fd6cd8e270fac22678c440fbefcc20e0`）；终检 bootstrap 297.424 / 464.002 / 522.524 秒，`fin-build-e2e` 611 passed（4.6 分），`m8-pages` chromium 与 firefox 2 passed、webkit 单独 1 passed；最终分支 CI 48324372680 @ `abae1d95` 全绿（server 696 / 822 / 619 秒，bootstrap 308.740 / 758.256（63.2%）/ 566.617；web 464 / 420；e2e 1179 / 1129，311 + 305 passed）；合并 `9df9f240`（父 `18466e08`、`abae1d95`）；main CI 48331743546 @ `9df9f240` **红**——e2e (1) 1 failed、310 passed，失败的是 M7 的 H20 (page)（`E/stories/collaboration/h20-intake-late-pages.spec.ts:110`），合并的树与绿的最终分支 CI 同、不是 P3b 的改动（别的六个作业绿：bootstrap 317.832 / 593.460 / 629.249）；H20 修复 `a8c620db`，分支 CI 48347915751 全绿，合并 `7ca1fae2`（父 `9df9f240`、`a8c620db`），main CI 48354918600 全绿（数见抬头）；七个作业都在映像 20261129.29.1；归档 `.superpowers/sdd/M8-P3b-integration-20261210`（`manifest.json`：`head` `abae1d95`、members 2913；主控记的文件数 2873）与 `M8-H20-fix-integration-20261210`（`head` `a8c620db`、members 2259；主控记的文件数 1403），`archive.py verify` 的文件数由 T1 重跑。

1. **次要 1（e2e (2) 的逐个比）**：`SRb` §5 `:238` 与 §7 第 8 条 `:282` 的“两次共有的 303 个测试时长之和 1577 → 1930 秒（1.22 倍），10 秒以上的 52 个比值的中位数 1.20（四分位 1.15 / 1.28）”改为“两次共有的 305 个测试时长之和 1715 → 2062 秒（1.20 倍），10 秒以上的 54 个比值的中位数 1.20（四分位 1.14 / 1.27）”，并加半句“主控的解析式子起初漏了两个以分钟印的测试（F15 (API)、I21 (API)），限定复审次要 1 更正，结论不变”；`t1-e2e2`（以 `python3 -I A/probes/rl-ci/e2e2.py` 只读重算，原样记它的三行输出）。
2. **观察 4**：`SRb` §1 的 F7 一行（`:39`）填 `abae1d95`、2 个文件 +25 −14（`--minimal`），`:41` 的全 SHA 一段加 F7 的全 SHA；§4.8 `:186` 的“387 行”改 397、`:194` 的 K11 (page) `:217` 改 `:226`；§6 `:255` 的“新顶层测试 13 个”改 14 个并补 `TestASecondStopReturnsOnceItsContextIsDone`（核对名单以 `A` 的 `t12-*` 或 `fin-*` 日志里 `go test -list` 的输出为准）；§9 第 2 条 `:356` 的 `fx-make-scope` 写明它是反着的核：exit 0 意味着名单之外恰有 4 行（`A/progress.md` PR:397），名单之后由主控照 Ruling ① 改，终检用的是收紧之后的式子。
3. **观察 2（River 的 leader）**：README `:211` 的“下一个间隔（`cleanup.expire_logs_interval`，从进程启动起算、不对齐整点）照投”改为“……从当选 River leader 的进程开始排期起算（单进程即进程启动），不对齐整点……”；P3b spec（`:3`、`:14`、`:53`、`:66`、`:332`、`:339`）、plan（`:47`、`:55`）、`SRb`（`:306`、`:327`）同一说法的括号里补“多个进程时跟着 River 的 leader”半句（行内改，不改行数；`:111` 引的提交信息照原样）。
4. **观察 3（K11 的消息与变量名）**：`E/stories/apidocs/k11-api-docs.spec.ts:267-276` 的 `leftOut` 改名为 `seen`（它的 `webhooks` 一半是导航列出的名字，不是“漏掉的”），消息改为 ``what the page leaves out of ${operations.length} operations, and the ${webhookNames.length} webhooks its navigation lists``；断言与期望不变。`t1-k11`（默认配置 chromium 跑这个文件的两条）与 `t1-k11-m8-pages-cf`、`t1-k11-m8-pages-webkit`（`m8-pages`，webkit 单独 `--workers=2`）。
5. **`SRb` §9 第 3–7 条与状态行**：第 3 条限定复审（Opus，只读，范围 `e43f7e17..abae1d95`；可合并，0/0/1/4；主控的处理照 `A/review-limited.md` §4 逐条）；第 4 条终检与最终分支 CI（上面的数）；第 5 条合并；第 6 条 main CI——先红（数与根因的一句，“不是 P3b 的改动”），再写 H20 修复的分支 CI、合并与 main CI 48354918600 的全绿；第 7 条两份归档（文件数与成员数）。§5 的作业表加“最终分支 CI”“main（红）”“H20 修复的分支 CI”“main（H20 修复之后）”四行（照 `A/ci-fin`、`A/ci-main`、`H/ci-ci1`、`H/ci-main` 的 `summary.txt`，格式同表里已有的行），出处与“占期限”各补一句；状态行写已完成；`:331` 的“由下一段（P4）的 T1 回填”改为“由 P4 的 T1 回填（2026-12-1x）”。
6. **完成的标记**：`D:522`（§14 的 P3b 一行）改“已完成”（合并 `9df9f240`、main CI 48331743546 红在 M7 的 H20 (page)、H20 修复合并 `7ca1fae2`、main CI 48354918600 全绿，12 个 Task，链 `SRb`，限定复审交来的几处由 P4 的 T1 回填，H20 修复交来的由 P4 的 T2 做）；P3b spec 的状态行与 §4 的 A1–A12 勾上、各带出处，P3b plan 抬头写已完成（步骤不勾）。都是行内改，`D` 仍 771 行。
7. **H20 修复的记实**（`H/review-fix.md` 次要 1 的末句与观察 3）：`SR` §4.1 记一段——修复 `a8c620db` 的内容（`leave` 以窗口的 `inboxIssueId` 为守卫）、复审的结论、主控的两处更正（“后续真的跑到了 `leave`”一句在修复时没有对照格证明，T2 补；Back 之后至少约 720 毫秒未画，不只“约 330 毫秒”），与交 P4 的四项去处（T2）。
8. **phase**：`tools/keywords.json:2` 的 `"phase": "M8/P3"` 改 `"M8/P4"`（`D:444`）；`copy-hook` 的例外 `until: "M8/closeout"` 此时不到期。
9. **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 P3b 与 H20 交来的、4.2 基线、4.3 数据层与列表、4.4 详情、4.5 投递记录与测试投递、4.6 删除与关键词、4.7 调用日志页、4.8 e2e、4.9 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI、§6 新测试的落路与余量（含 e2e 余量给负责人的证据）、§7 交给 P5–P8 与收尾、§8 文档、§9 审查与集成。
- 台账：`t1-install`、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P4-web-pages/bin`）、`t1-default-list`（611）、`t1-pb-verify`、`t1-h20-verify`（`archive.py verify` 两份）、`t1-pb-numbers`（上面各数由原件重算的脚本 `L/t1-pb-numbers.py` 的输出）、`t1-e2e2`。

### 2.2 H20 修复交来的单测与选第一行的守卫（T2）

1. **先拆**（`H` 的 Ruling ①）：`WEB/core/components/inbox/content/root.test.tsx`（403 行）按 `describe` 拆出一份（新文件名照拆出的内容，如 `content/root-reread.test.tsx`），两份都在 400 行之内；纯搬移：两份的 `vitest list` 的测试名之和与拆前逐个相同（`t2-split-list`：拆前、拆后各一次 `pnpm --filter web exec vitest list core/components/inbox/content`，排序后比），断言一字不改。
2. **triage 的两格**（`H` 次要 1、2）：`content/header/triage.test.tsx:226-265` 的 `it.each` 加第三行“不改地址”的对照——`change` 什么也不做，期望 `{search: "?currentTab=open&inboxIssueId=i-z", type: "REPLACE"}`（拒绝之后选中由 y 移到下一行 z，证后续真的跑到了 `leave`；没有它，另两行的“弹窗已关、地址是用户的”在后续没跑时也成立）；“点另一行”一行改点 `i-x`，期望 `…inboxIssueId=i-x`、`PUSH`（`leave` 的目标是 z，盖了即成 `i-z`/`REPLACE`，失败是用户看得见的盖；点 z 时两者相同，看不出）。断言的写法照已有两行。
3. **landing 的拒**（`H` 观察 4、观察 1）：`inbox/landing.test.tsx` 加一个 `it.each` 两行——窗口的地址在 `leave(from, to)` 之前已变：(a) 选中变了（`inboxIssueId` 不再是 from）；(b) 选中仍是 from、页签或路径变了（如 `currentTab=closed`，或路径换成别的项目）。两行都期望 `leave` 不动地址（历史的条数与当前一条不变、不 `replace`）、焦点不动。(b) 是今天的代码上的确定性 RED：`leave` 只比窗口的 `inboxIssueId`（`landing.ts:86`），会以画出来的参数 replace（`H` 观察 1 其二）。
4. **选第一行的守卫**（`H` 的 Ruling ②、观察 1）：`inbox/root.tsx:80-91` 的 effect（什么都没选、列表读到了行即以 replace 选第一行）今天只看画出来的 `selectedId` 与 `first`：页面画出“无选中”之后、路由画出用户的下一个地址之前（Back、跟一个链接；路由在过渡里画），列表的回答先提交，replace 落在用户去到的那一条上（与 H20 同族，P5a spec §2.6）。改为：
   - `inbox/address.ts` 加一个判断 `drawnIsTheWindows(drawn: Pick<Location, "pathname" | "search">): boolean`——窗口此刻的 `pathname + search` 恰等于页面画出的（`useLocation()` 的）`pathname + search`；说明写明为什么是窗口的地址（数据路由下窗口不落后于路由状态、只领先于画面，`H/review-fix.md` 的复审结论）。
   - effect 先判它，不等即返回；依赖加上画出的 `pathname` 与 `search`，路由画出用户的地址之后再判一次（那个地址也没有选中时照常选第一行，有选中即不做）。
   - `landing.ts` 的 `leave` 改为共用它：画出的地址等于窗口的、且画出的选中是 from 才 replace（比今天的“窗口的 `inboxIssueId` 是 from”只严不宽：后续只在 from 画着时才跑；顺带关掉 `H` 观察 1 的其二）。`leave` 的说明随之改实。
   - 两处的 replace 照旧以函数式的 `setParams`（参数取自画出的，此刻已证等于窗口的）。
   - 格（`inbox/root.test.tsx`，179 行，加一个 `describe`）：确定性的 RED，照 H20 修复的外层一个 `act` 的手法（`fake-intake-page.tsx` 的 `BrowserRouter` 在 jsdom 的历史上，假时钟推进 jsdom 的 Back）：页面在没有选中的地址上、列表的读被扣着；一个 `act` 里用户 Back（或经 `navigate` 去项目的工作项页），推进假时钟，核“窗口已是新地址、页面仍画旧的”，放行列表的回答（有行），再推进；`act` 之后核地址是用户的（`POP` 回到前一条，或 `PUSH` 到工作项页），没有 replace、没有选中的参数被写进那一条。对照格：不改地址时照旧以 replace 选第一行（证 effect 真的跑了）。
   - 变异：`t2-mut-first-guard`（effect 去掉守卫）→ 新格；`t2-mut-first-deps`（依赖去掉画出的地址）→ 对照格之外另一格“Back 到另一个没有选中的收集箱地址之后照常选第一行”；`t2-mut-leave-param`（`leave` 改回只比窗口的 `inboxIssueId`）→ landing 的 (b)；`t2-mut-drawn-guard`（`leave` 改回比画出来的选中，即 H20 修复之前的守卫）→ triage 的 Back 与点 `i-x` 两行；`t2-mut-no-leave`（分诊的后续不调 `selection.leave`）→ triage 的“不改地址”对照一行。
5. **页面故事**：`t2-h20-pages-cf`、`t2-h20-pages-webkit`（`playwright.m7-pages.config.ts` 只跑 `stories/collaboration/h20-intake-*`，chromium 与 firefox 一起、webkit 单独 `--workers=2`；H20 修复的 10 个 (page) 故事）；`t2-h20-repeat`（chromium `--repeat-each=10`，100 条）。
- 时钟：jsdom 的 Back 由假时钟推进（照 `fake-intake-page.tsx` 的说明）；不睡。

### 2.3 基线（T3，只出台账；检查点 0 在其后）

- **名单**：`t3-default-list`（611）；`t3-vitest-files`（`pnpm --filter web exec vitest list --filesOnly` 的行数，起草时 665）；`t3-vitest-shards`（`make test-web` 在 CI 里的两片各自的文件名单：`pnpm --filter web exec vitest list --filesOnly --shard=1/2` 与 `2/2`，T8 之后比哪些文件换了路）。
- **旧客户端**（`t3-old-client`）：`git grep -n -E "APIService|api-request-url|apiRequestUrl|\baxios\b" -- web e2e tools pnpm-workspace.yaml ':!pnpm-lock.yaml'` 与 `/usr/bin/grep -n axios pnpm-lock.yaml`，进台账（起草时：`api.service.ts` 65 行、`api-request-url.ts` 36 行与它的测试 38 行，`webhook.service.ts` 是唯一的子类；两个探针 `create-root.files.test.tsx:11`、`:96-98`、`:136` 与 `WEB/core/store/asset/fake-assets.ts:12`、`:26-39`；`WEB/package.json:38`；`pnpm-workspace.yaml:49` 的 catalog、`:149` 的 override；锁文件只有 `web/apps/web` 一个 importer 带它）。
- **死成员**（M1-1）：`DM` 的 `deadsym.mjs`、`domains.mjs` 与 `lib/` 复制进 `L/dead-members/`；`pnpm --filter web exec react-router typegen` 之后 `t3-dead`（`node L/dead-members/deadsym.mjs --tsv > L/dead-before.tsv`，记 stderr 的计数）与 `t3-dead-m8`（`node L/dead-members/domains.mjs L/dead-before.tsv --rows M8`；`H1` 写的是 6 行，照实）。
- **构建与门禁的前**：`t3-build-web`、`t3-knip`、`t3-test-web`（`make test-web` 的本机秒数，T8 的单测增量对它比）。
- **余量的样本**：`L/p4-margin.py`（新，台账脚本）读 `A/ci-*` 与 `H/ci-*` 的 `summary.txt`，列出 web 两片的作业与 Unit 一步、e2e 两片的作业与装浏览器、Build、E2E 三步的秒数，与 §2.12 的数相同（`t3-margin-dry`：增量 0）；本机的 e2e 每条时长（`t3-e2e-json`：`make build` 之后 `cd e2e && PLAYWRIGHT_JSON_OUTPUT_NAME=… pnpm exec playwright test --reporter=json` 的 json，T10 的增量对它比——这是一次整套，算一套容器）。
- **检查点 0**（主控）：`sh L/gates.sh cp0`；三路 bootstrap 的秒数与 `cp0-build-e2e` 的 611 passed。`L/pages.txt` 起草时已写 `m8-pages`（P3b 起它就在），`final.sh` 在检查点 1 与终检读它；检查点 0 的 `gates.sh` 不读它。

### 2.4 Webhook 的数据层、列表与新建（`D:292`、`H2` §6、`H3` §1、§4；T4）

新代码用新文件名（`webhooks.service.ts`、`webhooks.store.ts`、`use-webhooks.ts`），旧的 `webhook.service.ts`、`webhook.store.ts`、`use-webhook.ts` 在 T5 删到最后一个读者时一并删（§3 R2：每个提交都绿、Task 可审，中间两套并存只在分支上，不是兼容层）。

- **service**（新 `WEB/core/services/webhooks.service.ts`）：`constructor(private readonly api: ApiClient)`，照 `api-token.service.ts`：`list(slug)`、`create(slug, body: WebhookCreate)`（回答 `WebhookWithSecret`）、`get(id)`、`update(id, body: WebhookUpdate)`、`remove(id)`、`regenerateSecret(id)`、`ping(id)`、`listDeliveries(id, cursor?)`，都是 `unwrap(await this.api.<METHOD>("/api/v0/…", …))`，类型都来自 `@nerve/api-client`（`Webhook`、`WebhookWithSecret`、`WebhookCreate`、`WebhookUpdate`、`WebhookPingAccepted`、`WebhookDeliveryPage`）。T4 只用前两个与 `get`，其余在 T5、T6 加（加到用时，knip 才不报未用）。
- **store**（新 `WEB/core/store/workspace/webhooks.store.ts`，`WEB/core/store/workspace/index.ts` 以这一代的 `api` 构造、挂在 `workspaceRoot.webhooks`）：
  - 照 `V` §7.7：列表按**工作区的 id** 存（`ReconciledByKey<workspaceId, Webhook[]>`；getter 收地址的 slug、经调用者此刻的工作区列表找 id，先例 `workspace-member.store.ts:93-108`）；自己的读按 Webhook 的 id 存（`ReconciledByKey<webhookId, Webhook>`），一个 Webhook 在列表与自己的读两份时显示 nerve 最后回答的那一份（`reconciled.ts` 的 `answeredAt`，先例 `getProjectById`）；写经 `oneAtATime()`，确认的写进持有它的每一份（`prepended`、`replaced`、`dropped`）。
  - **密钥不进 store**：`createWebhook` 答 `{webhook, secret}`，store 只存去掉 `secret` 的 `Webhook`（解构掉，不是置空），密钥只交给发起的组件（§3 R3）。
  - 取数：`fetchWebhooks(slug)`、`fetchWebhook(id)`；fetcher 收键的参数、答 store 的 Promise，被超过或换了会话的读给出 `undefined`、不写。
- **hook**：新 `WEB/core/hooks/store/use-webhooks.ts`（`useWebhooks()` 取 `workspaceRoot.webhooks`）；新 `WH/use-webhooks-fetch.ts`：`useSessionSWR(["WEBHOOKS", workspaceId, slug], …)`，只在 `useRouteWorkspace()` 的角色是管理员时有键（`V:646`“页面按权限决定取数”，先例 `use-members-settings-fetch.ts`）。
- **列表页**（`WS/page.tsx`，重写）：地址的工作区只经 `useRouteWorkspace()`（没有 `currentWorkspace`，`H3` §1）；非管理员照旧由 `(workspace)/layout.tsx` 的门挡在 `NotAuthorizedView`，页面自己不取数；取数在外是 `WebhookSettingsLoader`；失败是 `role="alert"` 的一句与重试按钮（先例 `api-token/token-list.tsx:36` 一带）；空是 `EmptyStateCompact` 加“新建”；有行即列表。标题经 `t()`。
- **列表项**（`WH/webhooks-list.tsx`、`webhooks-list-item.tsx`，重写）：地址（链到详情）、启用与否（停用时带原因的短语，§2.5 的表）、所有者的名字（是自己则“你”）；T4 的列表项没有开关（T5 加，连同非所有者的确认）。
- **新建弹窗**（`WH/create-webhook-modal.tsx`，重写；标题经 `ModalTitle`，`H3` §4）：
  - **地址框**（新 `WH/form/url-field.tsx`）：一个字段一种规则，是页面的（`H3` §1 的第二条）——`type="text"`、`inputMode="url"`、`autoComplete="off"`，不带浏览器自己的约束；页面的规则只有“去掉首尾空白之后不为空”，其余交给 nerve；提示是 propel 的 `FieldError`，输入框以它为描述（`aria-describedby`），恰在提示显示时 `aria-invalid`；被拒绝时取得焦点（`useRefusedFocus`）。框下一句说明：只收 http、https；地址只含 ASCII，路径与查询里的空格与非 ASCII 要百分号编码，主机名里有 `_` 或第 3、4 位是 `--` 的不收（P2b §7 第 15 条）；私有、本机与元数据地址不收（不说是哪一条，与 nerve 的回答一致）。
  - **五类开关**（新 `WH/form/event-switches.tsx`）：`project`、`issue`、`cycle`、`module`、`issue_comment` 五个开关，名字与说明经 `t()`；没有 Plane 的“全部 / 逐个”单选（`D:292`“事件的选择照五类开关重写”）；默认全关（契约：不给即 false）。“启用”一个开关，默认开。
  - **被拒**：`webhook.url_not_allowed`、`webhook.url_unresolvable`、`webhook.url_taken` 与 `validation_failed` 的 `url`（`required`、`too_long`）显示在地址框下（`errorMessageKey`、`fieldErrorKeys`，`H3` §1 的“经文案表”）；`webhook.limit_reached`、`forbidden`、`workspace.not_found` 与没有码的失败经 `needsErrorBanner`/`useRefusalToast` 显示，表单留着、可再提交。
  - **密钥只此一次**（新 `WH/secret-panel.tsx`，代替 `generated-hook-details.tsx` 与 `form/secret-key.tsx` 的显示一半）：建好之后弹窗换成密钥一屏（`ModalTitle`“Webhook 已建好”），密钥以只读的文字显示、焦点在它上面，“复制”经 `useCopyText`（成功与失败照它说；`copy-hook` 的规则因此不必例外），一句“密钥只显示这一次，关掉之后再也看不到；丢了就换一个”，没有 CSV、没有下载（`D:139`、D21）；关掉即丢掉密钥（组件状态随弹窗卸载），列表已由 store 的 `prepended` 多了这一行。
- **i18n**：中英文同一提交加键，放在 `workspace-settings.json` 的 `workspace_settings.settings.webhooks.*` 之下（现有 18 个叶子的块 `:73-108`）；不再用的旧键（如说下载了 CSV 的 `copy_key`）删去，`tools/i18n-keys.mjs` 与 `check:sync` 核。
- **web 单测**（新文件）：
  - `WEB/core/store/workspace/webhooks.store.test.ts`：按工作区 id 存（同一 slug 重建的工作区从空开始）、两份副本显示最后回答的、写一个接一个、被超过的读不写、换会话之后旧一代的回答不写进新一代、新一代以自己的客户端取（接线一级：`RootStore` 经 `store-context` 换代，先例 `api-token.store.test.ts`）；密钥不在 store 的任何可观察值里（把 store 的列表与读 `JSON.stringify` 之后不含回答里的 `secret`）。
  - `WH/form/url-field.test.tsx`：空的提交显示 `FieldError`、`aria-invalid` 恰在显示时为真、`aria-describedby` 指向它；输入框没有 `type="url"`、没有 `required` 与 `pattern`；按 Enter 与 Tab 之后只有页面的一种提示；nerve 的三个码与 `validation_failed` 的 `url` 各显示在框下并取得焦点。
  - `WH/create-webhook-modal.test.tsx`：弹窗与密钥一屏的可及名（`ModalTitle`）；只发五个开关与启用的真值（契约的字段）；密钥显示一次、焦点在它、复制调 `useCopyText`；关掉再开是空的表单、没有密钥；`webhook.limit_reached` 是横幅或提示、表单留着。
  - `WS/page.test.tsx`：非管理员不取（没有到 `/webhooks` 的请求）、管理员取一次；加载、失败与重试、空、列表四种样子。
- 变异见 plan：`t4-mut-native-url`（`type="url"`）→ 地址框的单测；`t4-mut-aria-always`（`aria-invalid` 恒为提示是否存在之外的值）→ 同；`t4-mut-secret-kept`（store 存整个 `WebhookWithSecret`）→ store 的“密钥不在 store”；`t4-mut-slug-key`（列表按 slug 存）→ store 的“同一 slug 重建”；`t4-mut-key-no-login`（取数不经 `useSessionSWR`，裸 `useSWR`）→ 换会话一格；`t4-mut-fetch-ungated`（取数不看角色）→ 列表页“非管理员不取”；`t4-mut-module-client`（`workspace/index.ts` 以上一代的、而不是这一代的客户端建 `WebhooksStore`，照实挑能编过的那一种）→ 接线一格；`t4-mut-limit-field`（`webhook.limit_reached` 当作地址的字段错）→ 新建弹窗的“横幅、表单留着”；`t4-mut-no-title`（密钥一屏的标题不经 `ModalTitle`）→ 可及名一格。

### 2.5 详情页（`D:155-156`、`:292`、`H3` §1、§2、§4，P2b §7 第 14 条、P2c §7 第 3 条、P2d §7 第 2 条；T5）

- **路由与 key**（M3-07）：`WS/[webhookId]/page.tsx` 重写，返回的内容以路由的 `webhookId` 为 key（`H3` §2：换一个 Webhook，后退、前进也是，开着的弹窗与组件状态不带过去）；弹窗的开关都在这个子树里的组件状态，不放到 store、布局之上或 `localStorage`。router store 的 `webhookId`（`router.store.ts:24`、`:44`、`:106-112`）删去，地址只从路由的参数（`V:646`）。取数 `useSessionSWR(["WEBHOOK", webhookId], …)`，同样只在管理员时有键。404（`webhook.not_found`：删了，或不在这个工作区）显示“找不到这个 Webhook”与回到列表的链接，没有别的取数。
- **显示**（新 `WH/detail/` 下的组件，名照职责：`webhook-detail.tsx` 拼页面，`webhook-status.tsx`、`webhook-owner.tsx`、`webhook-edit-form.tsx`、`regenerate-secret-modal.tsx`、`active-switch.tsx`；`delete-webhook-modal.tsx` 在 `WH/` 下重写）：
  - 状态：启用着，或停用与原因——`failures`“自 {failing_since} 起没有成功过的投递，已失败 {n} 次，停用了”、`owner_not_admin`“所有者已不是工作区的管理员，停用了”、`secret_unavailable`“密钥解不开（实例的签名密钥换过），换一个密钥即恢复”、`backlog`“投递落后超过停用的时长，停用了”、为空“管理员关掉了”；启用着而 `failing_since` 不为空时一句“自 {failing_since} 起没有成功过，已失败 {n} 次”（P2d §7 第 2 条：不写倒计时）；`consecutive_failures` 是连续失败的请求数。停用着时一句：停用之后排着的投递在它的链下一次走到时结束，重新启用不补投（`D:132`）。时刻照页面已有的日期格式（日期的本地化进 v0 之后，`H3` §3）。
  - `secret_available` 为假：一条显眼的提示与“换密钥”的入口（`D:140`）。
  - 所有者：名字经工作区成员的 store（成员列表的取数照 `use-members-settings-fetch.ts`），是调用者则“你”；不在成员列表里（离开了工作区）写“已不在这个工作区的账户”。
- **接管的提示**（`D:155`，§3 R1）：调用者不是所有者时，详情页一直显示一段（在改、开关与换密钥之前都看得到）：“你不是这个 Webhook 的所有者。保存改动、启用或停用、换密钥之后你成为所有者：之后它按你看得到的项目投递，之前的投递记录你看不到。现在的地址：{url}”（P2b §7 第 14 条观察 4：带当前的地址）；写成功、回答的 `owner_id` 由别人变为调用者时再提示一次（`useRefusalToast` 一类的成功提示，或页面上的一句，照先例）；删除与测试投递不转移（`D:155`），不提示。列表上的开关对非所有者先开一个确认框（`AlertModalCore`，经 `ModalTitle` 有名字，正文同上），确认才发（§3 R1）；所有者直接发。
- **改**（`webhook-edit-form.tsx`，用 T4 的地址框与五类开关）：只发与读到的值不同的字段（P2b §7 第 14 条：`url` 与原值相同也要过 `Admit`、可能 422；空改不接管）；没有改动时“保存”不可按、不发；被拒照 §2.4。
- **启用开关**（详情与列表各一个，`active-switch.tsx`）：发 `{is_active}`；重新启用清零连续失败、`failing_since` 与原因（以回答为准，不在页面上算）。
- **换密钥**（`regenerate-secret-modal.tsx`）：确认框写明“旧密钥立即失效，排着的重试按新密钥签名”（`D:139`），非所有者另带接管的一句；确认之后显示新密钥一屏（T4 的 `secret-panel.tsx`）；`secret_unavailable` 停用的回答里重新启用（契约 `:179-191`），页面照回答显示。
- **删除**（`delete-webhook-modal.tsx`，`AlertModalCore` 经 `ModalTitle`、文字经 `t()`）：成功之后 store `dropped`，以 replace 回到列表并提示；失败照 §2.4。
- **删去**：`WH/form/`（`form.tsx`、`index.ts`、`input.tsx`、`event-types.tsx`、`individual-event-options.tsx`、`toggle.tsx`、`secret-key.tsx`、`delete-section.tsx`）、`WH/utils.ts`（CSV）、旧的 `WEB/core/services/webhook.service.ts`、`WEB/core/store/workspace/webhook.store.ts`、`WEB/core/hooks/store/use-webhook.ts`、`workspace/index.ts` 里旧的 `webhook`、`PKG/types/src/webhook.ts` 与 `PKG/types/src/index.ts:25` 的导出（`IWebhook`、`TWebhookEventTypes`，`D:292`）；`tools/keywords.json` 的 `copy-hook` 例外（`:3532-3538`；`secret-key.tsx` 一删它即是过期的例外、守卫 exit 1，所以同一提交删，`H3` §1）。`webhook.store.ts` 的一条 `no-accumulating-spread` 警告随文件消失（`H3` §1），`WEB/package.json` 的 oxlint 上限照实降（`check:lint` 的数只降不升，T5 记前后）。
- **web 单测**（新文件）：`WH/detail/webhook-detail.test.tsx`（以 id 为 key：A 的删除框开着、路由换到 B，框不在、B 的表单是 B 的值；404；状态与原因的五种与 `failing_since` 一句；密钥不可用的提示）；`WH/detail/takeover.test.tsx`（非所有者看得到接管一段与当前地址；保存之后回答的 `owner_id` 是自己即再提示一次；所有者没有这段；列表上的开关对非所有者先确认、取消不发、确认才发；所有者直接发）；`WH/detail/webhook-edit-form.test.tsx`（只发改了的字段；没有改动不可按、不发；被拒的码在地址框下）；`WH/regenerate-secret-modal.test.tsx`（确认之前不发、确认之后密钥一屏一次、非所有者带接管一句）；店的写在 `webhooks.store.test.ts` 加格（写一个接一个、确认写进列表与读两份、删 `dropped`），该文件过 400 行即拆出 `webhooks-writes.store.test.ts`。
- 变异：`t5-mut-no-key`（去掉 key）→ 以 id 为 key 一格；`t5-mut-whole-patch`（发整个表单）→ “只发改了的字段”；`t5-mut-empty-save`（没有改动也可按）→ 同测试的另一句；`t5-mut-no-takeover-note`（不显示接管一段）→ takeover 的两句；`t5-mut-list-switch-direct`（列表开关对非所有者直接发）→ 确认一格；`t5-mut-reason`（`backlog` 显示成 `failures` 的话）→ 状态一格；`t5-mut-owner-self`（“你”的判断改比别的 id）→ 所有者一格；`t5-mut-no-after`（写成功、所有者变为自己时不再说）→ takeover 的“再说一次”；`t5-mut-regenerate-direct`（换密钥不经确认即发）→ 换密钥“确认之前不发”。

### 2.6 投递记录子页与测试投递（`D:182-183`、`:292`，P2c §7 第 3 条、P2d §7 第 2 条；T6）

- **路由**：`WEB/app/routes/core.ts` 在 `:workspaceSlug/settings/webhooks/:webhookId`（`:229-232`）之后加 `:workspaceSlug/settings/webhooks/:webhookId/deliveries` → `WS/[webhookId]/deliveries/page.tsx`，在同一个 `(workspace)/layout.tsx` 之下：`pathnameToAccessKey` 取前两段即 `/settings/webhooks`，门照旧只许管理员（`D:292`“由 `/settings/webhooks` 的门守着”）；页面以 `webhookId` 为 key；详情页有到它的链接，它有回到详情的链接。
- **列**：`listWebhookDeliveries` 的第一页（不带 `limit`，服务端默认 50），“更早的记录”按钮以回答的 `next_cursor` 取下一页、接在后面，`next_cursor` 为空即不再显示；“刷新”重取第一页。store 按 Webhook 的 id 存（`ReconciledByKey<webhookId, {rows, next}>`），下一页的游标在轮到它发出时从 store 读（`V:652` 的同一个道理：取决于 store 所持的值），重复点不重复取。
- **每行**：时刻、事件类型（`webhook.ping` 写“测试投递”）、第几次、结果（`response_status`，或 `error_kind` 的 `timeout`“超时（10 秒）”、`unreachable`“连不上”、`blocked`“地址被挡下”）、耗时；展开一行（`<details>` 或按钮，键盘可达）看请求地址、五个请求头、请求体（前 64 KiB，`request_truncated` 时写明截断）与回答体（前 4 KiB）；正文以文字显示（React 转义，不当 HTML）。
- **只给所有者看**（`D:182`）：调用者不是这个 Webhook 现在的所有者时页头一句“投递记录只给所有者看：这里只有你是所有者时的记录”；接口照旧只答调用者是所有者的行，页面不另筛。空：“还没有投递记录”（不是所有者时与上一句一起）；记录保留 30 天写在页头的说明里。
- **测试投递**（详情页，新 `WH/detail/ping-button.tsx`）：202 之后提示“已排入一次测试投递”，不是所有者时加“它的记录只给所有者看”（P2c §7 第 3 条：非所有者发起的 ping 在记录里看不到）；再测答同一个投递 id（合并，`D:183`）时照样提示，不另说；`webhook.delivery_disabled`（409）经 `errorMessageKey` 显示；停用着的 Webhook 也可以测（`D:183`）。按钮在请求在外时不可按。
- **一行反复出错 10 次被放弃的投递**没有记录（P2d §7 第 2 条、`D:132`）：页头的说明里一句“极少数投递因出错被放弃时没有记录，见运维日志”。
- **web 单测**：`WH/deliveries/deliveries-list.test.tsx`（第一页、“更早的记录”接在后面、`next_cursor` 为空不再显示、重复点只取一次；不是所有者的一句；空；展开一行的键盘与内容、截断的一句、`error_kind` 的三种）；`WH/detail/ping-button.test.tsx`（202 的提示、非所有者加一句、409 的文案、在外不可按）；`webhooks.store.test.ts`（或拆出的一份）加投递记录的格（游标在发出时读、被超过的读不写、换会话）。`WEB/app/routes/navigation.test.ts` 不改（它核 `WORKSPACE_SETTINGS` 的地址落在页面上，子路由照过）。
- 变异：`t6-mut-cursor-at-call`（游标在点击时读，不在发出时）→ 重复点一格；`t6-mut-no-more`（不看 `next_cursor`）→ “更早的记录”一格；`t6-mut-owner-note`（不显示只给所有者看）→ 那一句；`t6-mut-ping-note`（非所有者的 ping 不加一句）→ ping 一格；`t6-mut-body-html`（正文以 `dangerouslySetInnerHTML` 显示）→ 展开一格（正文里的 `<b>` 照字显示）；`t6-mut-ping-409`（409 不经 `errorMessageKey`）→ ping 的 409 一格；`t6-mut-route-outside`（新路由放到 `(workspace)/layout.tsx` 之外，接线一级）→ `L/t6-route.mjs`（读 `core.ts`，核这条路由在设置的门之下）与 K12 投递记录一条的成员一句。

### 2.7 删 `APIService`、`api-request-url`、`axios` 与关键词（`D:293`、`:504`、`H2` §6、`H3` §1；T7）

- **删**：`WEB/core/services/api.service.ts`、`WEB/core/lib/api-request-url.ts`、`api-request-url.test.ts`（T5 之后 `APIService` 已没有子类，读者只剩两个测试探针）。
- **两个探针**（`D:293`）：它们监视页面发请求的每一条路，证不走旧的文件协议——生成的客户端（FakeNerve 的 `nerve.calls`）、原始的 `fetch`/PUT（`raw`、`tab.puts`）与 axios 的基类（jsdom 里 axios 走 `XMLHttpRequest`，`fetch` 的替身看不见，所以监视 `APIService.prototype`）。第三条路随 `APIService` 不在了：`create-root.files.test.tsx` 删 `:11` 的导入、`:96-98` 的六个 spy、`:136` 的断言，`:135` 的说明改为“两条路”；`WEB/core/store/asset/fake-assets.ts` 删 `:12`、`:26-39` 的 spy 与 `leaks()` 里“old service”一支，`leaks()` 只答 `[...client, ...raw]`，`:17-20` 的说明改实（四个读者只调 `leaks()`，不改）。不另加 `XMLHttpRequest` 的替身：网页不再有 XHR 的客户端，回来由下面的关键词规则静态地挡（§3 R5）。这两处是改已有测试（§2.12 的表点名）。
- **依赖**：`WEB/package.json:38` 的 `"axios": "catalog:"` 删；`pnpm-workspace.yaml` 删 `:49` 的 catalog 一行与 `:149` 的 `axios: "catalog:"` override；`:150` 的 `follow-redirects: 1.16.0` 与 `:155` 的 `form-data: 4.0.6` 两个 override 只钉 axios 带进的包（锁文件里没有别的读者），删 axios 之后它们什么也不钉——照“删掉不用的”一并删（§3 R4；`t7-lock` 核删后的锁文件里这两个包都不在，在则留下这一行并写台账）。`pnpm install` 更新锁文件：`axios` 与只经它带进的包（`follow-redirects`、`form-data`、`proxy-from-env`、`https-proxy-agent@5.0.1`、`agent-base@6.0.2`、`asynckit`、`combined-stream`、`delayed-stream`、`es-set-tostringtag`、`has-tostringtag`，T3 的名单为准）离开；`mime-types` 留着（`type-is` 也用）。根的 `package.json` 不变。
- **关键词**（`tools/keywords.json`；每条规则自带样例，载入时自测，`tools/keywords.mjs:81-108`）：
  - **`old-webhook-urls`**（新，照 `old-favorite-urls`，`:3374-3413`）：files `^web/.*\.(?:[cm]?[jt]sx?|json)$`；content 锚在 `/api/workspaces/`：`/api/workspaces/(?:[^/"'`\s]+/)+(?:webhooks|webhook-logs)(?![\w-])[^"'`\s]*`。hit：`/api/workspaces/${workspaceSlug}/webhooks/`、`…/webhooks/${webhookId}/`、`…/webhooks/${webhookId}/regenerate/`、`/api/workspaces/${slug}/webhook-logs/${webhookId}/`；miss：`/api/v0/workspaces/{slug}/webhooks`、`/api/v0/webhooks/{webhook_id}`、`/api/v0/webhooks/{webhook_id}/deliveries`、`/api/v0/webhooks/{webhook_id}/regenerate-secret`；files 的 hit 是旧的 `web/apps/web/core/services/webhook.service.ts`，miss 照先例（文档、`tools/keywords.json`、`server/main.go`、一个 `.svg`）。`why` 写来处（Plane 的管理与记录地址，`docs/v0/plane-diff.md:289-290`）、`D:293` 与 M8/P4。
  - **`old-api-client`**（新，§3 R5）：files `^web/.*\.(?:[cm]?[jt]sx?|json)$`；content `\bAPIService\b|["']axios["']|\bnormalizeAPIRequestURL\b|\bensureAPITrailingSlash\b`（`import … from "axios"` 与 `package.json` 的 `"axios": …` 都是带引号的包名）。hit：`export abstract class APIService {`、`import { create } from "axios";`、`"axios": "catalog:"`、`normalizeAPIRequestURL(url)`；miss：`this.api.GET("/api/v0/me/api-tokens")`、`unwrap(await this.api.POST(…))`、`const myAxiosLike = 1;`、`"@nerve/api-client": "workspace:*"`。`why`：`D:293`、K19（`D:50`）与 `V` §7.2（前端类型只来自 OpenAPI，一个生成的客户端）。
  - **`workspace-address-route`**（`:2852-2968`）：files 的表加入改写之后读地址的工作区的 Webhook 文件——`WS/page`、`WS/[webhookId]/page`、`WS/[webhookId]/deliveries/page`、`WH/create-webhook-modal`、`WH/use-webhooks-fetch`（`H3` §1 点名的三个里 `secret-key.tsx` 已删，密钥一屏不读工作区，不加；T7 照实列出读 `useRouteWorkspace` 或路由的 slug 的文件）；files.hit 加这五个路径；`why` 末尾记“M8/P4 加 Webhook 的页面”。加之前 `currentWorkspace` 这个名字已随改写消失（`t7-current-workspace`：`git grep -n currentWorkspace -- <这五个文件>` 为空）。
  - `services-files`（`:153`）与 `with-credentials`（`:1941`）的 `why` 里说到 `api-request-url.ts`、`APIService` 的文字改为“已删（M8/P4）”；样例是字符串，照过，不动。
  - phase 已由 T1 改为 `M8/P4`；`copy-hook` 的例外已由 T5 删。
- **M1-1 与 M2-6 的关闭核对**：`t7-dead`、`t7-dead-m8`（同 T3 的命令，`L/dead-after.tsv`）——`--rows M8` 为空，或留下的逐行写进 `SR` §4.6（文件、名称、谁在读或传它，`H1`）；`t7-m2-6`（`sh -c '! git grep -n -E "^(export )?const [A-Za-z]+ = new [A-Za-z]+Service\(" -- web/apps/web | grep -i -E "webhook|api-?call"'`）与 `t7-session-keys`（本段新加的 `useSessionSWR` 调用逐个列出，键都经 `sessionKey`，`H2` §6）。
- 变异：`t7-mut-old-url`（在一个 Webhook 的源文件里写回 `/api/workspaces/${slug}/webhooks/`）→ `node tools/keywords.mjs` exit 1、命中 `old-webhook-urls`；`t7-mut-axios`（`WEB/package.json` 加回 `"axios": "catalog:"`）→ 命中 `old-api-client`；`t7-mut-current-workspace`（列表页把 `useRouteWorkspace` 的结果命名为 `currentWorkspace`）→ 命中 `workspace-address-route`；`t7-mut-copy`（`secret-panel.tsx` 改用 `navigator.clipboard`）→ 命中 `copy-hook`。

### 2.8 调用日志页（`D:41`、`:193`、`:294`、§15 H，P3a §7 第 3 条；T8）

- **入口**（`D:294`，前端调研 §5）：`PKG/types/src/settings.ts:11` 的 `TProfileSettingsTabs` 加 `"api-calls"`；`PKG/constants/src/settings/profile.ts` 的 `PROFILE_SETTINGS` 加 `api-calls`（`i18n_label "profile.actions.api-calls"`，`href "/settings/profile/api-calls"`）、`GROUPED_PROFILE_SETTINGS` 的 `DEVELOPER` 成 `[api-tokens, api-calls]`（挨着令牌）；`WEB/core/components/settings/profile/content/pages/index.ts` 的表加懒加载的 `api-calls`；`profile/sidebar/item-categories.tsx` 的 `ICONS` 加一个（propel 已有的图标，如 `HistoryOutline` 一类，照实挑已有的）；路由不加（`settings/profile/:profileTabId`，页面以 `PROFILE_SETTINGS_TABS.includes` 核）。`PKG/constants/src/navigation.test.ts:58-67` 的期望改为 `["general", "security", "preferences", "api-tokens", "api-calls"]`（改已有测试，§2.12 的表点名）。
- **数据**：新 `WEB/core/services/api-call.service.ts`（`list(query: {api_token_id?, cursor?})`，`GET /api/v0/me/api-calls`，不带 `limit`）；新 `WEB/core/store/user/api-call.store.ts`（`WEB/core/store/user/index.ts` 以这一代的 `api` 构造，挂在 `user.apiCalls`）：按筛的令牌存（键 `api_token_id ?? "all"`，`ReconciledByKey<string, {rows, next}>`），第一页与“更早的”同 §2.6 的写法（游标在发出时读）；只读，没有写。hook `WEB/core/hooks/store/user/use-api-calls.ts`（`hooks/store/user/index.ts` 重导出）。取数 `useSessionSWR(["API_CALLS", filter], …)`。
- **页面**（新 `WEB/core/components/settings/profile/content/pages/api-calls.tsx`，与 `AC/` 下的 `call-list.tsx`、`call-row.tsx`、`token-filter.tsx`）：
  - 标题与说明（经 `t()`，§3 R6）：“这里记下你的账户每一个通过认证的写请求（新建、修改、删除），会话与令牌一样，包括网页自己在后台的写——打开页面记的最近访问、显示偏好、编辑描述时的自动保存（负责人 2026-12-08）；只记方法、地址、结果、耗时、IP 与客户端，不记请求与回答的内容；保留 30 天。不在这里的：在登录与限流处就被拒的请求、注册与登录等不带账户的写。”（`D:191-194`，P3a spec R2 的说法；处理器自己答的 401、429 在。）
  - 筛（`token-filter.tsx`）：一个选择框，“全部”加调用者的每个令牌（名字，取自 `ApiTokenStore` 已有的列表）；选一个即以 `api_token_id` 取。撤销了的令牌的行照样在“全部”里，令牌一栏写“已撤销的令牌”。
  - 列：时刻、方法与路径（路由模式作提示或第二行）、状态（`499` 写“客户端中途断开”）、耗时、凭据（“会话”或令牌的名字）、IP（为空写“—”）、客户端（UA，截断、全文作提示）、请求 id（可复制，经 `useCopyText`）。
  - 加载、失败与重试、空（“全部”的空：“还没有写请求”；按令牌的空：“这个令牌还没有写请求”）、“更早的记录”。
- **i18n**：`settings.json` 的 `profile.actions.api-calls` 与 `account_settings.api_calls.*`，中英文同一提交。
- **web 单测**（新文件）：`WEB/core/store/user/api-call.store.test.ts`（按筛存、游标在发出时读、被超过的读不写、换会话、新一代以自己的客户端取）；`AC/call-list.test.tsx`（说明的几句在、筛的选择发 `api_token_id`、“全部”不带、撤销的令牌一行、“更早的记录”、空的两种、失败与重试、`499` 的写法、列的可及名）；`WEB/core/components/settings/profile/content/pages/api-calls.test.tsx` 可并进上一个，照行数定。
- 变异：`t8-mut-filter-dropped`（筛不带 `api_token_id`）→ 筛一格；`t8-mut-filter-key`（SWR 键不带筛）→ 换筛之后显示旧的一格；`t8-mut-more`（不看 `next_cursor`）→ “更早的”一格；`t8-mut-explain`（说明去掉“网页自己的写”一句）→ 说明一格；`t8-mut-tab`（`GROUPED_PROFILE_SETTINGS` 不列 `api-calls`）→ `navigation.test.ts` 的分组一格。

### 2.9 K12 (page) 与 K10 (page)（`D:41`、`:43`、`:364`；T9、T10）

页面故事的写法照 `D:364` 与 M7 的页面故事（`docs/v0/M7-collaboration/specs/P4-web-notifications.md` §2.11 `:248-253`）：每条 `watchPage` 在第一次导航之前，收尾 `expect([watch.apiFailures, watch.oldApiRequests, watch.pageErrors]).toEqual([[], [], []])` 与 `expectQuietConsole`；页面、数据库、异步三层断言；键盘、焦点与可及名；标题 `K12 (page): …`、`K10 (page): …`（`m8-pages` 的 `grep` 认它们，`P3b` §7 第 2 条）；只用 `127.0.0.1` 的字面量（本机代理的 TUN）；日期照 P1b spec §2.3。

- **K12**（新 `E/stories/webhook/k12-webhook-pages.spec.ts`；过 400 行即按场景拆出 `k12-webhook-detail-pages.spec.ts`，两份都进 `m8-pages` 的 `testMatch`）。起草时估 6 条：
  1. **新建**：管理员（`registerOnboarded`、`createWorkspace`）从设置的侧栏以键盘到“Webhook”，空态的“新建”打开弹窗（可及名、焦点在地址框、背后 inert，`dialogs.ts`）；先填 `http://169.254.169.254/`（固定拒绝表）按 Enter：框下是 `webhook.url_not_allowed` 的文案、`aria-invalid`、焦点在框上，没有浏览器自己的提示；再填已有 Webhook 的地址（夹具 `createWebhook` 先建一个）：`webhook.url_taken`；改为接收端的地址（`webhookReceiver.url(...)`）、开 `issue` 与 `project`，提交：密钥一屏（可及名、密钥以 `nrv_whs_` 开头、焦点在它），复制之后照 `useCopyText` 说（剪贴板：chromium 授权后读回比对，firefox 与 webkit 照 M7 H20 的先例以 `refuseClipboardWrites` 核失败的说法，或照实只核提示）；关掉之后页面文字里再没有这串密钥，再开详情也没有。数据库：`webhooks` 一行，`url` 是规范化之后的、`owner_id` 是调用者、`issue`、`project` 真其余假、`is_active` 真、`secret_ciphertext` 非空且不含密钥的明文字节。`url_unresolvable` 不在 e2e 里核（本机代理的 TUN 会给任何名字一个地址，§2.4 的单测核它的显示）。
  2. **接管**：甲建、乙（`inviteAndAccept` 为第二个管理员）开详情：所有者是甲的名字、接管一段带当前地址；乙只改事件开关并保存：请求体只有改了的那个字段（`answerTo` 读请求）、之后再提示一次、所有者成“你”；数据库 `owner_id` 是乙、`updated_by` 一并核；乙再换密钥：确认框、新密钥一屏一次；甲回到详情：所有者是乙的名字、接管一段。列表上甲点开关（甲此时不是所有者）：先确认，取消不发（`watch.apiRequests` 没有 PATCH）、确认才发。
  3. **停用的样子**：以数据库把一个 Webhook 置为停用（`is_active` 假、`disabled_reason` 依次 `failures`、`owner_not_admin`、`secret_unavailable`、`backlog`，`failing_since` 取运行时钟的相对值、`consecutive_failures` 7）各开一次详情，核各自的那句；`secret_unavailable` 有换密钥的入口（这里以 SQL 摆状态：投递写这些列的路径由 K5、K15 与组合测试核，本条只核页面的显示，写明理由）；重新启用：数据库里清零。
  4. **投递记录与测试投递**：所有者点“测试投递”：提示、接收端收到一个 `webhook.ping`（`webhookReceiver.received`）；投递记录子页（以键盘从详情到达）里限时等到这一行（事件“测试投递”、200）；展开它：五个请求头、请求体里有 `webhook.ping`；乙（非所有者）开同一页：“只给所有者看”一句、没有甲的行；乙点测试投递：提示里多“记录只给所有者看”。
  5. **删除与以 id 为 key**（M3-07 的后退检查）：开 A 的详情、开删除框，浏览器 Back 到 B 的详情（先从 B 走到 A）：框不在、页面是 B；再到 A、删：框的可及名、Escape 把焦点还给删除按钮、确认之后回到列表（replace，Back 不回到已删的 A）、提示；数据库 `deleted_at` 非空；直接开 A 的地址：“找不到这个 Webhook”。
  6. **权限、换会话与迟到的回答**：工作区的成员开 `/settings/webhooks` 与一个 Webhook 的 `…/deliveries`：都是 `NotAuthorizedView`，`watch.apiRequests` 里没有到 `/webhooks` 的请求（页面按权限取数，子页在同一个门之下）；管理员的列表读被扣着（`holdAnswer`）时另一个标签页以另一个账户登录（`anotherTabSignsIn`），放行之后页面不显示旧账户的 Webhook；管理员在工作区 A 的列表读被扣着时换到工作区 B（`moveWithinApp`），放行之后 B 的列表里没有 A 的（照 `h20-notification-late-pages.spec.ts:131-184`）。
- **K10**（新 `E/stories/audit/k10-api-calls-pages.spec.ts`），起草时估 2 条：
  1. **列与筛**：账户以会话在页面上做两次写（如改一次显示偏好、建一个令牌），再以令牌经接口写一次；从个人设置的侧栏以键盘到“调用日志”：说明的几句（记什么、不记什么、30 天、网页自己的写）在；行按时刻倒序，含令牌的那一行（凭据是令牌的名字、方法与路径对）与会话的行；选那个令牌：只剩它的行（请求带 `api_token_id`）；“全部”回来。数据库：页面上的行数与 `api_activity_logs` 里这个账户的行相同（同一时刻读）。分页：以 SQL 给这个账户摆 60 行（`created_at` 取运行时钟的相对值），第一页 50 行、“更早的记录”之后 60 行（再多的不在本条）。
  2. **空、失败与换会话**：一个新令牌没有写过：选它即“这个令牌还没有写请求”；调用日志的读被扣着时另一个标签页以另一个账户登录，放行之后页面上没有旧账户的行；读答 500（`answerTo` 改写回答）：`role="alert"` 的一句与重试，重试之后列出。
- **配置**：`E/playwright.m8-pages.config.ts` 不改（`testMatch` 与 `grep` 已认 `k\d+-…spec.ts` 与 `K\d+ (page)`）；`L/pages.txt` 仍是 `m8-pages`。默认套件 611 → 619（估：K12 6、K10 2；T10 照实写进 `L/t10-default-total.txt`，`cp1-quick.sh` 读它）；`m8-pages` 每个引擎 1 + 6 + 2 = 9 条。
- **变异**（e2e 以产品代码的变异证故事是活的，命令 `sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test <文件> --project=chromium'`）：T9：`t9-mut-native-url`（同 `t4-mut-native-url`）→ 新建一条的 Enter 一句；`t9-mut-whole-patch`（同 `t5-mut-whole-patch`）→ 接管一条的请求体一句；`t9-mut-no-takeover-note` → 接管一条；`t9-mut-list-switch-direct` → 接管一条的“取消不发”；`t9-mut-owner-note` → 投递记录一条的乙的一句；`t9-mut-no-key` → 删除一条的 Back 一句；`t9-mut-fetch-ungated` → 权限一条；`t9-mut-late`（`webhooks.store.ts` 的列表读绕过 `Reconciled` 直接写）→ 换会话一句。T10：`t10-mut-filter-dropped` → 筛一句；`t10-mut-more` → 分页一句；`t10-mut-explain` → 说明一句；`t10-mut-late`（`api-call.store.ts` 同 `t9-mut-late`）→ 换会话一句。每条失败在那一句（软断言照 K11 的先例，一次列出失败的每一句）。

### 2.10 P1b 交来的五处建单弹窗等编辑器（T11，只改测试；主控可撤）

P1b §7 第 6 条（`L/t11c-editor-wait.md`，去处“建议，主控的倾向：P4”）：五处故事在建单弹窗的描述编辑器挂上之前点 Save——`E/stories/collaboration/h12-project-view-layouts-page.spec.ts:194`、`E/stories/issue/i22-session-switch.spec.ts:58`、`E/stories/planning/g15-cycle-list-page.spec.ts:321`、`E/stories/planning/g15-module-list-page.spec.ts:333`、`E/stories/issue/i8-sub-issues.spec.ts:158`。修法同 i1（`E/stories/issue/i1-create-issue.spec.ts:45`、`editor-loading.spec.ts:280-285`）：第一次点 Save 之前等 `[id="editor-container-issue-modal-editor"] .tiptap[contenteditable="true"]` 可见。行号以 T11 当时的文件为准（起草时核过前四处在；`i8` 从详情页打开，风险低而非无）。收集箱的建单弹窗（`E/fixtures/intake-create.ts` 的 `openCreateModal`）照 P1b 的话“没有再查”：T11 读一次，同样在点 Save 之前不等编辑器即一并改，否则写台账。证明：五个文件默认配置各跑一次、所在的页面配置（`m7-pages`、`m6-pages`）三个引擎各跑一次这几条；没有变异（不加守卫，只消除竞态的窗口）。这一件不在简报的 T1 清单里，主控若定不在 P4 做，删去 T11、Task 数 11，余量里减去它（几乎为 0）。

### 2.11 文档、检查点 1 与分支 CI 2（T12；Step 1–3 由实现代理做，Step 4–5 是主控的）

- `README.md`：“前端”一节加 Webhook 页面与调用日志页各一条（谁看得见、密钥只显示一次、接管的提示、投递记录只给所有者、调用日志在个人设置“开发者”下、30 天）。
- `docs/v0/frontend-changes.md` §3.1 `:207` 的“Webhook 设置、接口调用日志 | M8 | 计划中”改为已完成（M8/P4，各 Task 的提交）；另记删除的 `APIService`、`api-request-url`、`axios`（与只经它带进的包）、`IWebhook`、router store 的 `webhookId`，与 Plane 的差（五类开关代替“全部 / 逐个”、没有 CSV、密钥只显示一次、列表开关对非所有者先确认、投递记录子页、调用日志页是新页）。
- `docs/v0/plane-diff.md` 四·行为的“Webhook 的管理（M8/P2b）”一行（`:456`）之后加“Webhook 与调用日志的页面（M8/P4）”一行（Plane 一侧照 v1.4.2 的源码写：`plane/apps/web/core/components/web-hooks/` 的全部 / 逐个与 CSV、详情页可再显示密钥）。
- 五份交接的“处理结果（M8/P4）”：`H1`“死成员和死 prop”（`--rows M8` 前 6 后 n，留下的写在 `SR` §4.6，本节的 M8 一半关闭）；`H2` §6（`t7-m2-6`、`t7-session-keys`，本节关闭）；`H3` §1 的“页面”“地址的输入框”两条（本条关闭；§1 的关闭条件“`copy-hook` 没有例外，`workspace-address-route` 的范围含这些文件”满足）、§2 的 key 一条（Webhook 一半关闭，全应用的核对照 `D` §11.3 进 v0 之后）、§4 的“弹窗的名字”（Webhook 一半关闭，余项进 v0 之后）；`H7` 的 M7-M8-11.5（e2e 的余量：P4 的实测与给负责人的问题，§2.12；负责人定了之后由主控补一句）；P1b §7 第 4–6 条、P2b §7 第 14–15 条、P2c §7 第 3、10 条、P2d §7 第 2、10 条、P3a §7 第 3 条、P3b §7 第 2 条在 `SR` §2 的表里各写去处。
- `D:523` 照进度改；`D` 的别处若与实施不符，照实行内改并写进 `SR` §8（`D` 仍 771 行）。
- `SR` §1–§8（§6 写 web 与 e2e 的实测余量，§7 照 §5，另写给负责人的 e2e 余量的证据与选项，§7 的问题）。
- **检查点 1 与分支 CI 2**：照 §2.12。

### 2.12 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（Go 一侧本段不动，照跑）；`final.sh` 再在 chromium 与 firefox、webkit 单独 `--workers=2` 跑 `L/pages.txt` 的 `m8-pages`（K10、K11、K12 的页面）。快核 `L/cp1-quick.sh`（基线 `7ca1fae2`）八项：
  - `<p>-default-list`：`L/t10-default-total.txt` 记的数（起草时估 619）。
  - `<p>-e2e-scope`：`e2e/` 对基线的改动恰是 `L/t11-e2e-files.txt`（T11 提交之后记下、主控核过：`A` 两个新故事、`M` K11 的一个文件与 T11 的五个文件，若 T11 撤即不含那五个）。
  - `<p>-web-scope`：`web/` 对基线的改动恰是 `L/t8-web-files.txt`（T8 提交之后记下、主控对各 Task 的文件表核过）。
  - `<p>-ci-scope`：`.github`、`turbo.json`、`tools/go-test-shard.sh` 不变。
  - `<p>-server-scope`：`server`、`api`、`Makefile` 不变。
  - `<p>-keywords-scope`：`tools/keywords.json` 对基线的 `+`/`-` 行恰是 `L/t7-keywords-lines.txt`（T7 提交之后记下、主控核过：phase 一行、`copy-hook` 的例外、两条新规则、`workspace-address-route` 的文件表与样例、两处 `why`）。
  - `<p>-lock-scope`：根的 `package.json` 不变；`pnpm-workspace.yaml` 对基线的 `+`/`-` 行恰是 `L/t7-workspace-lines.txt`（删 axios 的 catalog 与 override，与 §2.7 的两个 override）；`pnpm-lock.yaml` 里没有 `axios`。
  - `<p>-old-client`：`git grep -n -E "APIService|api-request-url|from \"axios\"" -- web` 为空。
- **检查点与 CI**：0（T3 之后）；mid（T8 之后，主控：`make lint-web`、`make knip`、`make test-web`，与 T8 的余量重算）；分支 CI 1（T10 之后，T11 若做则在其后）；1（T12）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **每个提交都绿**：T2、T4–T8 的提交之前各跑 `make lint-web`、`make knip`、`make test-web`（只跑改到的包时写明理由，提交之前整套跑一次）；T7 另跑 `pnpm install --frozen-lockfile` 与 `make build-web`；T1 的关键词、T4–T7 碰到关键词时跑 `node tools/keywords.mjs`。
- **日期规则**（P1b spec §2.3）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；web 的假时钟从配置的 2026-12-01T04Z 起，需要别的时刻的写自己的 `now`；e2e 以 SQL 摆的 `failing_since`、`created_at` 取运行时钟的相对值；等待以限时轮询，不睡。
- **已知的环境间歇**：照 `README.md:32-37` 只重跑一次、记下；本机代理的 TUN（e2e 只用 `127.0.0.1`，`url_unresolvable` 不在 e2e 里核）；e2e 装浏览器的镜像慢；本机 WebKit 单独 `--workers=2`（负责人 2026-11-28）；别的红先查根因。
- **CI 的余量**（P3b spec §2.12 的方法：最快的样本 × 慢 runner 的倍数、增量 × 同一倍数；另以最慢的样本为底加增量；web 的倍数照 P1b 阶段记录 §6.2 取 1.7，e2e 取 1.27–1.30）。样本是 P3b 的四次与 H20 修复的两次 CI（都在映像 20261129.29.1，`A/ci-*`、`H/ci-*` 的 `summary.txt`）：
  - **server**：本段不动 Go；bootstrap 最高 758.256 秒（P3b 的最终分支 CI 第 1 路，63.2%），作业最高 893 秒（59.5%），照旧。
  - **web 两片**（期限 25 分钟、八成 1200 秒）：web (1) 作业 400–674 秒（Unit 一步 304–524），web (2) 414–614 秒（Unit 387–588）；慢的一片随 runner 对调（`SRb` §7 第 8 条）。本段的增量：新的单测约 12 个文件（T4 4、T5 4、T6 2、T8 2），加 T2 的一格与 T7 删掉的一个；起草时估每个文件本机 2–5 秒（jsdom 与导入），合计本机约 25–60 秒；以 `t3-test-web` 与 CI 的 Unit 一步之比换算，取 1.7，最坏全落一片约 +100 秒。web (1)：400 × 1.7 + 100 = 780 秒（52.0%），最慢 674 + 100 = 774 秒（51.6%）；web (2)：414 × 1.7 + 100 = 804 秒（53.6%），最慢 614 + 100 = 714 秒（47.6%）。P1b 阶段记录 §6.2 的估法（+90 秒）是 947 / 882 秒（63.1% / 58.8%），同在八成之下。
  - **e2e 两片**（期限 35 分钟、八成 1680 秒）：e2e (1) 作业 868–1202 秒（1202 是 main CI 红的那一次，含一条失败的重试；绿的最慢 1179），e2e (2) 917–1227 秒；装浏览器一步 23–121 秒（P2d 的分支 CI 2 一次 736 秒，§7）。本段的增量：8 条新故事（K12 约 6 × 12–20 秒、K10 约 2 × 8–12 秒，本机）约 90–140 秒，T11 的五处等编辑器约 +0–5 秒；Playwright 不全并行时按文件分片，最坏 K12 的文件整个落在一片：约 +100 × 1.30 = 130 秒、另一片 +30 秒。e2e (2)：917 × 1.30 + 130 = 1322 秒（62.9%），最慢 1227 + 130 = 1357 秒（64.6%）；e2e (1)：868 × 1.30 + 130 = 1258 秒（59.9%），最慢 1202 + 130 = 1332 秒（63.4%）。都在八成之下；装浏览器那一步一旦像 P2d 那次慢到 700 秒以上，任一片都会越线（§7 的问题）。
  - **停法**：T8 之后（mid）以 `t3-test-web` 与 mid 的 `make test-web` 之差、T10 之后以 `t3-e2e-json` 与 `t10-e2e-json` 每条之差，当场以 `L/p4-margin.py` 重算；分支 CI 1、2 与最终分支 CI 以实测重算（各片、按映像）。任一片过八成即停下、写成负责人的问题，不自行改分片、期限或作业结构；装浏览器一步慢（`playwright install --with-deps` 超过 300 秒）照 `D:594` C4 的“环境原因、只重跑一次”，记下，归 §7 的问题。
- **受影响的旧测试与测试一侧的入口（总表）**（消息或行为变的已有测试逐个点名）：

| 处 | 改法 | Task |
|---|---|---|
| `E/stories/apidocs/k11-api-docs.spec.ts:267-276` | `leftOut` 改名 `seen`、消息加 webhook 的数；断言与期望不变 | T1 |
| `WEB/core/components/inbox/content/root.test.tsx`（403 行） | 拆成两份，纯搬移，测试名之和不变 | T2 |
| `content/header/triage.test.tsx` 的 `it.each`（`:226-265`） | 加“不改地址”一行；“点另一行”由 `i-z` 改 `i-x`、期望随之 | T2 |
| `inbox/landing.test.tsx`、`inbox/root.test.tsx` | 只加格，已有的不改 | T2 |
| `PKG/constants/src/navigation.test.ts:58-67` | 期望的个人设置页加 `"api-calls"`；分组一格照过 | T8 |
| `WEB/core/components/inbox/modals/create-modal/create-root.files.test.tsx` | 删 `APIService` 的六个 spy 与断言，说明改为两条路 | T7 |
| `WEB/core/store/asset/fake-assets.ts`（四个测试的帮手） | 删 spy 与 `leaks()` 的“old service”一支；四个读者不改 | T7 |
| `WEB/core/lib/api-request-url.test.ts` | 随被测的文件删 | T7 |
| `WEB/app/routes/navigation.test.ts` | 不改（工作区设置的地址照旧落在页面上） | T6 |
| `tools/keywords.json` 的自测（样例） | 两条新规则的样例、`workspace-address-route` 的 files.hit 加五个；已有的样例不改 | T7 |
| `tools/i18n-keys.mjs`、`check:sync`、`error-messages.test.ts` | 不改；新键两种语言都有，删的旧键两边都删；没有新的问题码 | T4–T8 |
| oxlint 的上限（`WEB/package.json` 的 `check:lint`） | 只降不升，T5 照实降（`webhook.store.ts` 的一条警告随文件消失） | T5 |
| knip | 不改配置；新文件都有读者，旧文件随最后一个读者删 | T4–T7 |
| e2e | 加 K12 (page)、K10 (page)（619，估）；`m8-pages` 不改；T11 的五个文件只加等编辑器的一句；夹具不改（`watchPage`、`expectQuietConsole`、`requestsElsewhere` 不放宽） | T9–T11 |
| Go、契约、生成物 | 不改 | — |

## 3. 局部裁定

- **R1 接管的提示与列表上的开关**（`D:155`、§15 A）：设计要“非所有者编辑、换密钥、启用之前与之后都写明接管”。详情页对非所有者一直显示接管的一段（改与开关都在它下面，“之前”即看得到），写成功、所有者由别人变为自己时再说一次；换密钥本来就是确认框，带上那一句。列表上的开关离那一段远：对非所有者先开确认框，确认才发——保留 Plane 的列表开关（不让用户少一种操作），又满足“之前写明”。所有者的开关直接发。空改不发（P2b 观察：空改不接管），所以“保存”在没有改动时不可按。接管一段带当前的地址（P2b 观察 4：另一位管理员改了地址之后，真改动会把这个带着他的地址的 Webhook 接回自己的可见之下，能看的只有 `url` 与 `owner_id`）。
- **R2 新文件名与两套并存只在分支上**：`webhook.store.ts` 的读者是旧的详情页与表单，新的数据层与列表页若在原名上改，旧的详情页在同一个提交里就编不过；把整个改写放进一个 Task 又太大（约 35 个文件）。所以 T4 以新名（`webhooks.service.ts`、`webhooks.store.ts`、`use-webhooks.ts`）建新的数据层与列表页，旧的照旧供旧的详情页；T5 改写详情页时把旧的连同 `IWebhook`、router store 的 `webhookId`、旧表单一并删。两套只在 T4 与 T5 之间的提交上并存，没有谁把旧的接口转给新的（不是兼容层）；T5 之后 `t5-old-gone`（`git grep -n -E "webhook\.store|webhook\.service|use-webhook\"|IWebhook|TWebhookEventTypes|webhookId:" -- web` 只剩路由的参数名）为空。最终名用复数，因为它们管一个工作区的全部 Webhook 与投递记录。
- **R3 密钥不进 store**：store 是每一代会话的、可观察的、被别的组件读的；密钥按设计只在新建与换密钥的回答里出现一次（`D:139`）。所以 store 的写去掉 `secret`，密钥只在发起的弹窗的组件状态里，弹窗一卸载即没有了；页面上再也拿不到它。e2e 核关掉之后页面的文字里没有它；单测核 store 的可观察值里没有它。
- **R4 删 axios 带进的两个 override**：`follow-redirects`、`form-data` 的 override 是 Plane 带来的安全钉（`48e1a6308`，没有注释），只作用于 axios 的依赖；axios 删了，它们不钉任何东西，留下是死配置。照“删掉不用的”删，`t7-lock` 核锁文件里这两个包已不在；若别的依赖日后带进它们，由 `pnpm audit` 与 P7a 的第三方核对看见，不靠一条早已失效的钉。删了之后锁文件里的 `overrides:` 段同步少这几行。
- **R5 `old-api-client` 规则**：设计只点名 `old-webhook-urls`（`D:293`）；但 K19 的“没有 `APIService`、`axios`”（`D:50`）在删除之后没有守卫，任何一处 `import axios` 或新的 `APIService` 子类都能悄悄回来。一条内容规则（类名、包名与两个函数名）便宜、自测，且不放宽别的规则；两个测试探针的第三条路因此可以删掉，不另写 `XMLHttpRequest` 的替身（网页不再有 XHR 的客户端，静态地挡比运行时监视一个不存在的类更直接）。
- **R6 调用日志页只按令牌筛**（§15 H 写“页面要筛由 P4 定”，P3a §7 第 3 条）：接口已有 `api_token_id`（P3a 为它建了部分索引），页面以它筛、并在每行写凭据的种类，用户能看出哪些是网页自己的、哪些是令牌的。按凭据种类筛（“只看令牌的写”）要给接口加参数与索引（P3a §7 第 6 条：不筛的第一页已经走 `created_at` 的倒扫），是后端与契约的改动，不在 P4；按令牌筛已能逐个令牌看，写进 §7 的告知。说明里如实写网页自己的写照记（负责人 2026-12-08）。
- **R7 投递记录与调用日志的分页**：两页都用“更早的记录”接在后面（游标分页的自然写法，与通知页一致），不做页码；第一页不带 `limit`（服务端默认 50，契约的默认由目录守卫守，P3b R10）；下一页的游标在请求发出时从 store 读，重复点只取一次（`V:652`）。
- **R8 以 SQL 摆停用的状态与调用日志的行**：K12 的第 3 条与 K10 的分页以 SQL 摆数据，只为核页面的显示；写这些列与行的真实路径各有自己的故事与组合测试（K5、K10 (API)、P2d 的链），e2e 照 `D:364` 仍做数据库断言。这比真等投递失败 24 小时或真发 60 个写省得多，且不靠时机。
- **R9 H20 一族的守卫只在收集箱的两处**：“整个地址仍等于页面画出的”这个判断放在 `inbox/address.ts`，只给收集箱的 `root.tsx` 选第一行与 `landing.ts` 的 `leave` 用；别的页面的 replace（通知页的 landing、步进）H20 修复时已查过没有同样的洞（`H/progress.md` Ruling ③），不推广成全应用的工具（不过度设计）。

## 4. 验收标准

- [ ] A1 T1：`SRb` 的次要 1 与观察 4、§9 第 3–7 条、§5 四行与状态行，数与原件相符；README `:211` 与三份文档的 leader 半句；K11 的变量名与消息（断言不变，三个引擎照过）；`D:522`、P3b spec 与 plan 的抬头；phase `M8/P4`；`SR` 骨架与 §4.1 的 H20 记实；`doc-links`、`keywords` 过。
- [ ] A2 T2：`content/root.test.tsx` 拆到 400 行之内（测试名不变）；triage 的对照与点 `i-x`；landing 的两格拒；`root.tsx` 的选第一行与 `leave` 共用 `drawnIsTheWindows`；确定性的 RED/GREEN；四条变异；H20 的页面故事三个引擎与 chromium 重复十次。
- [ ] A3 T3：611、665、旧客户端的名单、`--rows M8` 的基线、`t3-test-web`、`t3-e2e-json`、余量脚本；检查点 0 全 0。
- [ ] A4 T4：新的 service、store（工作区 id、两份副本、`oneAtATime`、密钥不进 store）与接线；列表页按权限取数与四种样子；新建弹窗（一种规则的地址框、五类开关、被拒的显示、密钥一屏一次、`useCopyText`、`ModalTitle`）；单测与变异；`lint-web`、`knip`、`test-web`。
- [ ] A5 T5：详情页以 id 为 key、状态与原因、所有者、接管的前后、只发改了的字段、开关（列表对非所有者先确认）、换密钥、删除；旧的 store、service、表单、`IWebhook`、`webhookId`、`copy-hook` 的例外都删；oxlint 的上限照实；单测与变异。
- [ ] A6 T6：投递记录子页（门、key、分页、只给所有者看、展开、截断、三种错）与测试投递（提示、非所有者、409）；单测与变异。
- [ ] A7 T7：三个文件与 axios 删、两个探针收掉、锁文件与 override；两条新规则与 `workspace-address-route` 的文件表；`--rows M8`、`t7-m2-6`、`t7-session-keys`；关键词的变异各被抓住。
- [ ] A8 T8：`api-calls` 的入口、数据、页面与说明；`navigation.test.ts` 的期望；单测与变异。
- [ ] A9 T9、T10：K12 (page) 与 K10 (page) 在默认配置（chromium）与 `m8-pages` 的三个引擎都过；数据库断言；默认套件的数写进 `L/t10-default-total.txt`；e2e 的变异各失败在那一句；余量当场重算。
- [ ] A10 T11（若做）：五处（与 `openCreateModal`，若需要）在 Save 之前等编辑器；所在的配置三个引擎照过。
- [ ] A11 T12：README、前端改动清单、差异清单、五份交接与 M7-M8-11.5 的处理结果、`D:523`、`SR` §1–§8；检查点 1、终检与之后的分支 CI 全绿；快核的八项；`SR` §9 写全；e2e 余量的证据与选项交主控。

## 5. 交接与后续责任

- **段间交来、本段的去处**（`SR` §2 的表末照写）：P1b §7 第 4 条（e2e 两片的余量）→ 本段量、§7 的问题；第 5 条（web 两路加 P4 的单测）→ §2.12 的估与 mid、分支 CI 的实测；第 6 条（五处等编辑器）→ T11（主控可撤）；P2b §7 第 14、15 条 → §2.5、§2.4；P2c §7 第 3 条 → §2.5、§2.6；第 10 条（H5 (page) 一百张卡的归档慢）→ P8（不在 P4 的页面里，属 M7 页面的性能，P8 的发布前清单量一次）；P2d §7 第 2 条 → §2.5、§2.6；第 10 条 → §7 的问题；P3a §7 第 3 条 → §2.8、R6；P3b §7 第 2 条 → §2.9（`m8-pages`、契约不改所以 lint 与目录守卫不涉及）。
- **给 P5**：收集箱的“整个地址”守卫只在两处（R9）；P5 的自动保存竞态（M7-M8-19）若碰到收集箱的 replace，照它。
- **给 P6**（对等）：K12 只有页面版，它的接口一面是 K1、K7 的 Go 组合测试与 K4、K7 (API)；K10 两版都有（K10 (API) 与 K10 (page)），数据库断言在各自的文件里，P6 判配对时可把 K10 的两份抽进 `E/fixtures/assert/`（本段不抽，P6 统一）。
- **给 P7c**（全应用的第三方核验）：本段的页面没有第三方请求（`watchPage` 的 `requestsElsewhere` 在 K10、K12 的页面故事里为空）。
- **给 P8**：H5 (page) 的归档慢（P2c §7 第 10 条）；e2e 余量若负责人定了改作业结构，P8 的余量验收照新的结构；`SR` §6 的 web 与 e2e 实测作 P8 第一次余量验收的对照。
- **v0 之后**（`D:437` 的清单）：按凭据种类筛调用日志（R6）；Webhook 的重投（`D:183`）；全应用弹窗的可及名与 key 的核对（M3-07、M3-21 的余项）。

## 6. 与 Plane 的差异

登记进 `docs/v0/plane-diff.md`（T12）：四·行为加“Webhook 与调用日志的页面（M8/P4）”一行——Plane 的 Webhook 页以“全部 / 逐个”选事件、建好之后自动下载 CSV（含密钥）、详情页可再显示密钥（`webhook.secret_key` 明文存）、列表开关谁点都不改归属；nerve 以五类开关选事件、密钥只在新建与换密钥时显示一次且不下载、非所有者的改与开关先说明接管、投递记录是只给所有者的子页、调用日志在个人设置里（Plane 的调用日志 `api_activity_logs` 没有页面）。`docs/v0/frontend-changes.md` 的一行见 §2.11。

## 7. 给负责人

**P4 之后要问负责人的**（负责人 2026-12-05 定“e2e 的余量在 P4 之后由负责人决定”；主控在 P4 收尾时以这些证据与选项问）：

1. **e2e 两片的余量与装浏览器一步**。证据：
   - P2d 的分支 CI 2 的 e2e (2) 1923 秒，35 分钟的 91.6%：装浏览器一步（`pnpm exec playwright install --with-deps --only-shell chromium firefox`）736 秒——apt 从 azure.archive.ubuntu.com 下 49.2 MB 用 11 分 54 秒（68.9 kB/s），同一次的 e2e (1) 这一步 84 秒，P2c 三次 25–36 秒；测试本身 17.9 分钟（`P2d 阶段记录` §5 `:216`、§7 第 10 条）。
   - P3b 的分支 CI 2 的 e2e (2) 1227 秒（58.4%，E2E 一步 1095 秒，整体同比放慢，runner 的快慢）；P3b 与 H20 修复的六次里装浏览器一步 23–121 秒，作业 868–1227 秒（§2.12）。
   - P4 的实测：分支 CI 1、2 与最终分支 CI 的各片、按映像（T12 与主控照实补；起草时的估：最慢一片约 1357 秒，64.6%）。
   - 选项（起草人的列举，不改作业结构即不动）：(a) **缓存浏览器与它的系统依赖**：以 `actions/cache` 存 `~/.cache/ms-playwright` 与 apt 下载的 `.deb`（键带 Playwright 的版本），命中时 `install-deps` 不经镜像下载——改 e2e 作业的步骤，缓存首次与失效时照旧慢；(b) **在 Playwright 官方的容器镜像里跑 e2e**（按摘要固定，依赖已装好）：不再装依赖，但多一个要更新的镜像、e2e 作业的环境整个换掉；(c) **e2e 分三片**：每片少约三分之一，多一个作业（每片各装一次依赖、各建一次程序），对装依赖慢的那种情况没有帮助；(d) **e2e 的期限由 35 分钟提到 45 分钟**：吸收一次 700 秒级的慢镜像，不改步骤；(e) **维持**（`D:594` C4：环境原因只重跑一次）。起草人的倾向：P4 的实测仍在七成之下时取 (e)，再撞一次装依赖慢到越线时取 (a)；(a)–(d) 都是作业结构或期限的改动，由负责人定、主控在之后的段做。

**告知负责人**（起草人或主控的裁定，预检核过）：
- **列表上的 Webhook 开关对非所有者先确认**（R1）：确认框写明“之后你成为所有者，按你看得到的项目投递，之前的投递记录你看不到”；所有者直接开关。详情页对非所有者一直显示同一段说明，保存之后再说一次。
- **调用日志页按令牌筛，不按“会话 / 令牌”筛**（R6）：每行写明凭据的种类；要“只看令牌的写”需要给接口加参数，进 v0 之后的清单。页面写明网页自己的写照记（负责人 2026-12-08）。
- **删掉 axios 时一并删了 Plane 带来的两个 override**（`follow-redirects`、`form-data`，R4）：它们只钉 axios 带进的包，axios 删了即不钉任何东西。
- **加一条 `old-api-client` 关键词规则**（R5）：设计只点名 `old-webhook-urls`；新规则挡 `APIService` 与 axios 回来。
- **CI 的余量**：§2.12 的预估 web 两片至多约 53.6%、e2e 两片至多约 64.6%（装浏览器一步不慢时），server 不变；本段不动 CI 的预算、期限与作业结构。

**有条件才要负责人**（撞上才问，主控报）：
- 任一作业在本段的 CI 上越过各自期限的八成（e2e 先看装浏览器那一步是不是镜像）；e2e 因本段红。
- 页面要的东西契约里没有（例如要显示的字段、要的筛），要改接口：停下报告，不在 P4 加。
- 新的第三方依赖（本段不加任何依赖；图标取 propel 已有的）。

**规模**：12 个 Task（T1–T12；T11 主控可撤，T12 的 Step 4–5 是主控的），在 16 之内，不拆段。若实施中要拆（plan 的“超限时的拆法”），至多到 15；再多停下报告主控，届时照“P4-1 回填、H20、基线、Webhook 的数据层与三个页面（T1–T6）、P4-2 删除与关键词、调用日志页、e2e 与文档（T7–T12）”拆。
