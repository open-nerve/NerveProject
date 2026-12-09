# M8 / P4：网页的 Webhook 与调用日志页（阶段记录）

> 状态：进行中（2026-12-10）。T1 做完 P3b 与 H20 修复的回填：P3b 限定复审的次要 1（e2e (2) 的逐个比）与观察 2–4（README `:211` 与 P3b spec、plan、阶段记录的 River leader 半句，K11 的变量名与消息，P3b 阶段记录 §1 的 F7 一行与全 SHA、§4.8 的行数与行号、§6 的 14、§9 第 2 条的 `fx-make-scope`），P3b 阶段记录的状态行、`:8`、§5 的四行（最终分支 CI 48324372680、main CI 48331743546 的红、H20 修复的分支 CI 48347915751、修复之后的 main CI 48354918600）与 §9 的第 3–7 条（限定复审、终检与最终分支 CI、合并 `9df9f240`、main CI 的红与修、归档），P3b spec 的状态行与 §4 的 A1–A12、P3b plan 的抬头，设计 §14 的 P3b 一行（`:522`），关键词的 phase 改 `M8/P4`；建本记录的骨架与 §4.1 的 H20 修复记实。默认套件此时 611 条、202 个文件（`t1-default-list`）。
>
> - **文档**：[P4 spec](../specs/P4-web-pages.md)、[P4 plan](../plans/P4-web-pages.md)，预检 [re-113](../../../reviews/re-113-M8P4预检.md)（修正后可执行，严重 0、重要 6、次要 11、观察 10，逐条见 re-113 §6，主控的 Ruling ①–⑧ 在 `PR` 的“预检 re-113”一行）。修正之后主控另派限定复核 re-114（与 T1 同时，以 `ea5c2c6e` 为准），结论由主控记。
> - **基线与分支**：基线 main `7ca1fae2`（H20 修复的合并，`7ca1fae246ffb8dca6578fb1a71a20edefe6d0e6`，父 `9df9f240`、`a8c620db`，树与 `a8c620db` 相同；`9df9f240` 是 P3b 的合并，`9df9f240ad044ee796781fa7ae6842cbf2e4ef92`，父 `18466e08`、`abae1d95`；main CI 48354918600 attempt 1 全绿），分支 `codex/m8-p4`；设计的修订、spec 与 plan 的提交 `a632bd8d`（起草，`a632bd8da892fbba75f93322d5b388d37d7b0309`）、`ea5c2c6e`（re-113 的修正，`ea5c2c6e0cf12269b5f49833cd36b14490ba45a7`）。
> - **台账**：`.superpowers/sdd/M8-P4-web-pages/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 与 §8 的 T1；T2–T11 只写台账；T12 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、mid 与分支 CI 1 在内）；检查点 1 与分支 CI 2 由主控回填 §5、§6；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段（P5）的 T1 回填（同 P3b 由本段的 T1 补记）。
> - **缩写**：同 spec（`SRb` = P3b 阶段记录 [P3b-api-docs-review.md](P3b-api-docs-review.md)，`A` = P3b 的归档台账，`H` = H20 修复的归档台账，`H1`、`H2`、`H3`、`H7` = M1、M2、M3、M7 的收尾交接）。

## 1. 方法与范围

（T12 写。）照 `D:456` 与 spec §1：把 K12（`D:43`）与 K10 的页面一半（`D:41`）做全——Webhook 的列表、新建（一种规则的地址框、五类开关、密钥只显示一次与复制）、详情（以 id 为 key、只认属于地址的工作区的、改只发改了的字段、启用开关与列表上对非所有者的确认、换密钥、删除、停用原因、`failing_since`、密钥不可用、所有者与接管之前与之后的提示）、投递记录子页（游标分页、只列自己的行）与测试投递；个人设置“开发者”下的调用日志页（按令牌筛、游标分页、字段与“记什么、不记什么”的说明）；Webhook 的 store 与 service 改写到生成的客户端与 `V` §7.7 之后删去 `APIService`、`api-request-url`、`axios`、`IWebhook` 与 router store 的 `webhookId`，关键词加 `old-webhook-urls` 与 `old-api-client`；另做 P3b 与 H20 修复交来的 T1（文档回填、K11 的一句、phase）与 T2（收集箱的三格与选第一行的守卫），和 P1b 交来的五处等编辑器（T11，主控可撤）。T2、T4–T8 先写测试、留 RED，再改、GREEN；T9、T10 写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:364`，plan 的“性质与变异”）。后端、契约、生成物与 CI 不动；默认 e2e 611 → 619 条（估，T10 定实数）。

## 2. 设计条目 → Task

spec §1 的表：`D:456` 的条目 → 本段的做法、节与 Task、提交、验证（T12 写）。交接 5 行：M1-1（`H1`“死成员和死 prop”：`--rows M8` 的 6 行）、M2-6（`H2` §6：Webhook 与调用日志的 store、service 照 `V` §7.7）、M3-02（`H3` §1 的“页面”与“地址的输入框有两种规则”两条）、M3-07*（`H3` §2：详情页以 id 给子树 key，加一个后退的检查）、M3-21*（`H3` §4：Webhook 的弹窗经 `ModalTitle`）；段间交来的 P1b §7 第 4–6 条、P2b §7 第 14–15 条、P2c §7 第 3、10 条、P2d §7 第 2、10 条、P3a §7 第 3 条、P3b §7 第 2 条在表末各写去处（spec §5）；P3b 的限定复审与 H20 修复的复审交来的几处（T1、T2）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T12 写），起草与预检的处置照 re-113 §6 与主控的 Ruling ①–⑧。T1 先记：

- **T1**：
  - `SRb` 里六处“本记录所在的提交”改为 SHA（状态行、§1 的 F7 一行、§9 第 2 条的抬头与 F7 一条是 `abae1d95`，§2 的 T12 一行与 §8 的 T12 一条是 `e43f7e17`）——那份记录先后在 T12、修复轮的两个提交与本段的 T1 里改过，这个说法已分不清指哪一个；P3b 的 T1 对 `SRa` 做过同样的改。§3 的 T1 一条（`:74`）引的是 P3b 自己的 T1 对 `SRa` 的话，照原样。
  - spec §2.1 没有点名的三处小改，都在限定复审观察 4 与 §2.1 第 5 项的范围之内，留着即是新的不实：`SRb` 的 `:8`（“谁写哪一节”改为限定复审之后不再提交、第 3–7 条与状态行、§5 的四行由本段的 T1 回填，PR:415）；§5 的“映像”一条加之后的四次；§7 第 8 条的“最终分支 CI 过八成照 spec §7 报告”补实测（至多 63.2%，没有过）。
  - `SRb` §6 的 14 个以两棵树核（`t1-new-tests`：`git grep` `18466e08` 与 `abae1d95` 在 `server/` 下 bootstrap 之外的 `func Test…(t *testing.T)`，2662 → 2676，新 14 个、没有删的）——spec §2.1 说以 `A` 的 `t12-*` 或 `fin-*` 日志里 `go test -list` 的输出为准，但 `A` 里没有 bootstrap 之外的包的 `-list`（`t4-go-list`、`t9-go-list` 只是 bootstrap，终检与 CI 的日志对别的包只印 `ok` 行）。
  - River leader 的半句：P3b spec `:66` 有两处“从进程启动起算”，第二处是引 README 的原话（T2 要写的那一句），照 spec §2.1 第 3 项与别处一样在括号里补半句，不照搬 README 的新写法。
  - K11 的消息（spec §2.1 第 4 项的原文）连同模板有 123 个字符，过了 oxfmt 的 `printWidth` 120，格式化把 `.soft(` 的两个参数各放一行：`k11-api-docs.spec.ts` 397 → 400 行（`:267-279`，断言与期望一字未改），在 400 行的线上——这个文件之后再改只能不加净行。
  - K11 的 e2e 照主控的派单只跑默认配置的 chromium 一个文件（`t1-k11`：s3 夹具 5 条与 K11 (API)、K11 (page) 7 passed，K11 (page) 19.0 秒）；plan 的 Step 4 另列的 `t1-k11-m8-pages-cf`、`t1-k11-m8-pages-webkit` 没有跑（只改了变量名与消息，断言不变）。`make build` 不建 s3 夹具（P3b 的 `t11-e2e` 第一次因此没跑到故事），`t1-build` 照 H20 修复的写法是 `make build build-s3-fixture`。
  - plan 之外另加的收据（照 P3b 的 T1 的先例）：`t1-ci-summary-pb-fin`、`-pb-main`、`-h20-ci1`、`-h20-main`（`summary.txt` 重算相同）、`t1-merge-facts`（合并、树与范围的事实）、`t1-new-tests`（上面的 14）、`t1-pb-labels`（P3b spec 的 A1–A12 引的 238 个收据标签与台账文件都在，条文一字不变）。

## 4. 证据

（T12 照台账写；§4.1 由 T1 写。）

### 4.1 P3b 与 H20 修复交来的

**P3b 的回填**（T1，spec §2.1）：见 §8 的 T1。

**H20 修复的记实**（`H/review-fix.md` 次要 1 的末句与观察 3；P3b 的 main CI 48331743546 红在 M7 的 H20 (page)，`SRb` §9 第 6 条）：

- **根因**（主控的只读诊断：trace 的 DOM 快照、网络与代码三者相符，`H/progress.md:3`）：M7 收集箱的产品竞态，违反 M7 P5a spec §2.6 与 R14——用户 Back 改了地址，React Router 在 `startTransition` 里迟迟没画；拒绝的回答先到，命令的后续调 `selection.leave(A2, A1)`，`WEB/core/components/inbox/landing.ts:85` 的守卫比的是“上一次画出来的选中”（layout effect 里写的 `addressed`）、不是此刻的地址，于是 `setParams(replace)` 把 Back 去到的那一条历史改成 A1。P3b 没碰这些文件。
- **修复** `a8c620db`（`a8c620dbc7f777bdb06fcf8246d42668ec32440a`，分支 `codex/m8-h20-fix`，父 `9df9f240`；6 个文件 +87 −31）：`landing.ts` 的 `leave` 改读此刻窗口的地址——`new URLSearchParams(window.location.search).get("inboxIssueId") !== from` 即返回，删 `addressed` 与它在 layout effect 里的写，说明改写（唯一的产品代码）；`fake-intake-page.tsx` 由 `MemoryRouter` 改挂 jsdom 历史上的 `BrowserRouter`，`landing.test.tsx` 的 `render` 与 `content/root.test.tsx` 的 `beforeEach` 同搬，断言一字未改（`content/root.test.tsx` 402 → 403 行）；`triage.test.tsx` 的 “the selection after a triage (R14)” 加两格（`it.each`：Back、点 z 行），确定性的 RED——外层一个 `act` 里改地址、推进假时钟、核“窗口已是新地址、页面仍画 y”、再放行回答，旧代码上两格都得 `i-z`/`REPLACE`；e2e 的指针一半在放行之前加“弹窗已关”的等待（与键盘一半同），作伴、不作替代。不取 `useTransitions={false}`（全局的路由行为，架构一级）。证据（`H` 的收据）：`h20-red-unit`、`h20-green-unit`（16 格）、`h20-green-inbox`（31 个文件 335 格）、`h20-mut-drawn-guard`（放回画出来的守卫，两格又红、值同 RED，`restored=yes`）、`h20-lint-web`、`h20-knip`、`h20-test-web`、`h20-build-e2e`（611 passed，4.7 分钟）、`h20-e2e-chromium-x10`（100 passed、flaky 0）、`h20-e2e-firefox`、`h20-e2e-webkit`（各 10 passed）。
- **复审**（`H/review-fix.md`，Opus，只读，范围 `9df9f240..a8c620db`）：**可合并**，严重 0、重要 0、次要 2、观察 4。诊断成立；`window.location` 是对的源（数据路由下窗口不落后于路由的状态、只领先于画面）；四个调用方（`use-intake-actions.ts:97`、`:109`、`:200`、`content/root.tsx:159`）都经这一处；新格确定；jsdom 的历史不跨格泄漏；旧守卫其实恒为真。次要 1：新格的“弹窗已关”证不了命令的后续跑到了 `leave`（y 的详情一卸，弹窗随之消失）。次要 2：“点另一行”点的 `i-z` 恰是 y 的邻行，旧代码上地址不变、只差类型。观察 1：窗口守卫的两个边角（数据路由的 push 在途；replace 的内容取自画出来的参数），今天到不了。观察 2：e2e 加了等待之后不再能捕获这个错，确定性的覆盖只在 `BrowserRouter` 的单测。观察 3：Back 之后至少约 720 毫秒未画。观察 4：`landing.test.tsx` 没有“拒”的一格，`MemoryRouter` 下 `leave` 静默不动。
- **主控的两处更正**（照实记）：① 实现者的台账与提交说明说新格的“弹窗已关”证明“命令的后续确实跑了”——修复时没有对照格证明这一句（次要 1），由本段的 T2 补对照格（`it.each` 加“不改地址”的一行，期望 `i-z`/`REPLACE`）；② 主控的诊断说“Back 平常 40–170 毫秒就画了；这次 CI 机器上主线程卡了约 330 毫秒”——trace 里 Back 之后至少约 720 毫秒没画，其间 React 提交过两次默认优先级的更新，分诊自己的更新一再压后过渡（观察 3），不只“约 330 毫秒”。
- **集成**：分支 CI 48347915751 @ `a8c620db` 全绿（e2e 311 + 305 passed）；`--no-ff` 合并为 `7ca1fae2`，main CI 48354918600 全绿（数见 `SRb` §5 与 §9 第 6 条）；归档 `.superpowers/sdd/M8-H20-fix-integration-20261210`（1403 个文件、2259 个成员，`t1-h20-verify`）。
- **交本段的四项**（`H/review-fix.md` §4 与 `H/progress.md` 主控收的 Ruling ①②，都在 T2，spec §2.2）：(1) `content/root.test.tsx`（403 行）先拆，夹具抽到 `content/fake-detail-region.tsx`；(2) `triage.test.tsx` 的 `it.each` 加“不改地址”的对照、点行一格改点 `i-x`（次要 1、2）；(3) `landing.test.tsx` 加“拒”的两格（观察 4、观察 1 其二）；(4) `inbox/root.tsx:80-91` 的“什么都没选时以 replace 选第一行”的同族洞——确定性的 RED，守卫改为“整个地址仍等于页面画出的”（`inbox/address.ts` 的 `drawnIsTheWindows`），`landing.ts` 的 `leave` 共用它（观察 1、Ruling ②）。观察 2 接受（e2e 的等待是作伴，确定性的覆盖在单测）；观察 3 即上面的更正 ②。

### 4.2 基线

（T3，spec §2.3：锁文件里随 axios 离开的包键（`t3-lock-leaving`）、611、`t3-vitest-files` 与两片的文件名单、旧客户端的使用处（`t3-old-client`）、`--rows M8` 的死成员（`t3-dead`、`t3-dead-m8`）、`t3-build-web`、`t3-knip`、`t3-test-web`、余量脚本 `L/p4-margin.py` 的样本（`t3-margin-dry`）与本机 e2e 每条的时长（`t3-e2e-json`）；检查点 0（`gates.sh cp0`）。T12 写。）

### 4.3 数据层与列表

（T4，spec §2.4、R2、R3：`WebhooksService`（构造时收这一代的客户端）、`WebhooksStore`（工作区 id 为键、`ReconciledByKey`、`answeredAt`、`oneAtATime`、密钥不进 store）、`use-webhooks.ts` 与 `use-webhooks-fetch.ts`（按权限取数、`useSessionSWR` 的键带 `loginId`）、列表页的四种样子、新建弹窗（一种规则的地址框、五类开关、被拒的显示、密钥一屏一次与 `useCopyText`、`ModalTitle`、回答经 `followInSession` 与打开期）；`.oxlintrc.json` 的 `swr` 限制与 `root.store.test.ts` 的接线一格；单测与变异。T12 写。）

### 4.4 详情页

（T5，spec §2.5、R1、R10：以 id 为 key、`use-route-webhook.ts` 只认属于地址的工作区的、状态与原因、所有者与接管的前后、只发改了的字段、开关（列表对非所有者先确认）、换密钥、删除；旧的 store、service、表单、`IWebhook`、`webhookId`、`copy-hook` 的例外删除、`old-webhook-urls` 先对真的旧 service 命中；oxlint 的上限 14 → 12；读者的前后；单测与变异。T12 写。）

### 4.5 投递记录与测试投递

（T6，spec §2.6、R7：子路由 `…/webhooks/:webhookId/deliveries` 在 `(workspace)/layout.tsx` 之下（`t6-route`）、以 id 为 key、游标在发出时读、只列自己的行与“只给所有者看”、展开与截断、三种错；测试投递的 202、非所有者一句、409；单测与变异。T12 写。）

### 4.6 删除与关键词

（T7，spec §2.7、R4、R5：`APIService`、`api-request-url` 与它的测试、`axios` 删除，两个探针的第三条路收掉；锁文件的差只删（`t7-lock-pure`）、离开的包键恰是 T3 的名单（`t7-lock-leaving`）、`follow-redirects` 与 `form-data` 的 override；`old-api-client`（含裸的 `XMLHttpRequest`）、`workspace-address-route` 的文件表；`--rows M8` 的死成员前后（M1-1）、`t7-m2-6`、`t7-session-keys`；关键词的变异。T12 写。）

### 4.7 调用日志页

（T8，spec §2.8、R6、R7：个人设置“开发者”下的 `api-calls`（常量、类型、页表）、`ApiCallService` 与 `ApiCallStore`（这一代的客户端、`Reconciled`）、按令牌筛（页面自己取令牌列表）、“更早的记录”、每行的凭据、说明（记什么、不记什么、约一秒、30 天、网页自己的写）；`.oxlintrc.json` 的 `swr` 限制与接线一格的调用日志一半；`navigation.test.ts` 的期望；单测与变异。T12 写。）

### 4.8 e2e

（T9、T10、T11，spec §2.9、§2.10、R8：K12 (page) 与 K10 (page) 在默认配置（chromium）与 `m8-pages` 的三个引擎；数据库断言、以 SQL 摆的行与理由、限流的实证（`t10-ratelimit`）；收尾的预期失败、`requestsElsewhere` 与 `cspViolations`；默认套件的数（`L/t10-default-total.txt`）；各条的墙钟；T11 的五处等编辑器（若做）；e2e 的变异各失败在那一句。T12 写。）

### 4.9 各 Task 的 RED、GREEN 与变异

T2、T4–T8 的 RED、GREEN、变异，T9、T10 的变异（plan 的“性质与变异”，各带改的文件与失败处；只能由 lint 杀死的写明）；T1、T3、T11、T12 不加守卫。（T12 写。）

## 5. 门禁、检查点与 CI

（检查点 0（T3 之后）、mid（T8 之后）、分支 CI 1（T10 之后，T11 若做则在其后）、检查点 1 与分支 CI 2；照 `SRb` §5 的表按作业与各自的映像记：server 三路的 Generated code、Lint、Test、bootstrap，web (1) 的 Generated code、Lint、Unit、Unused code、Build，web (2) 的 Unit，e2e 两片的装浏览器、Build、E2E；前两行取 `SRb` §5 的 H20 修复的分支 CI 48347915751 与修复之后的 main CI 48354918600（`a8c620db` 与本段的基线 `7ca1fae2` 同树）作本段的比较；以 `SRb` §5 的判别法分 runner 与代码；快核九项（spec §2.12）与 `L/extra-pages.sh`；`L/pages.txt` 的 `m8-pages` 在 chromium 与 firefox、webkit 单独 `--workers=2`。任一作业越过期限的八成，先报告。）

## 6. 新测试的落路与余量

（T3 的样本、mid 与 T10 之后当场以 `L/p4-margin.py` 重算，分支 CI 1、2 与最终分支 CI 的实测（各片、按映像）；web 两片（新的单测文件由 vitest 的 `--shard` 分）与 e2e 两片（K12、K10 (page) 落在哪一片）；e2e 余量给负责人的证据（spec §7 第 1 条：P2d 的分支 CI 2 那一次装浏览器慢、P3b 与 H20 修复的六次、本段的实测）。T12 写。）

## 7. 交给 P5–P8 与收尾

（T12 写，照 spec §5：段间交来的各条的去处；给 P5（收集箱的“整个地址”守卫只在两处）、P6（K12 只有页面版、K10 两版的数据库断言）、P7c（页面没有第三方请求）、P8（H5 (page) 的归档慢、e2e 余量、`SR` §6 的实测作对照）与 v0 之后（按凭据种类筛调用日志、Webhook 的重投、全应用弹窗的可及名与 key 的核对）；五行交接的处理结果；spec §7 的 e2e 余量一问（证据与选项，主控在收尾时问负责人）、告知负责人的各项与有条件才要负责人的情形。）

## 8. 文档

- **T1**：`SRb` 的状态行、`:8`、§1 的 F7 一行（`abae1d95`、2 个文件 +25 −14）与全 SHA 一段、§2 的 T12 一行与 §8 的 T12 一条（`e43f7e17`）、§4.8 的 397 行与 `:226`、§5 的四行（最终分支 CI 48324372680、main CI 48331743546（红）、H20 修复的分支 CI 48347915751、main CI 48354918600）、“出处”一句、“映像”一条、“占期限”一句与“判别”里 e2e (2) 的逐个比（305 个、1715 → 2062 秒、1.20 倍、54 个、中位数 1.20、四分位 1.14 / 1.27，次要 1）、§6 的 14 个、§7 第 8 条（同上，另补最终分支 CI 没有过八成）、§8 修复轮一条的 leader 半句（观察 2）、§9 的引言、第 2 条的 F7 两处 SHA 与 `fx-make-scope` 是反着的核（观察 4）、第 3–7 条（限定复审、终检与最终分支 CI、合并、main CI 的红与 H20 修复、归档）；README `:211` 的 leader 一句（观察 2）；P3b spec 的状态行与 §4 的 A1–A12 勾选、各带出处（条文一字不变，`t1-pb-labels`）、`:3`、`:14`、`:53`、`:66` 两处、`:332` 的 leader 半句；P3b plan 的抬头（步骤不勾）与 `:47` 的 leader 半句；设计 `:522`（行内改，771 行不变，`t1-design-lines`）；`E/stories/apidocs/k11-api-docs.spec.ts` 的 `leftOut` → `seen` 与消息（观察 3，断言不变，`t1-k11`）；`tools/keywords.json` 的 phase `M8/P3` → `M8/P4`；本记录的骨架与 §4.1——这些在 T1 的提交（SHA 由 T12 写进 §1）。数都由 `t1-pb-numbers` 从 `A`、`H` 的原件重算（`A` 的 18 张 `fin-*` 收据，三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`fin-build-e2e` 的 611 passed、`fin-m8-pages` 与 `-webkit`，`A` 的 `ci-fin/`、`ci-main/` 与 `H` 的 `ci-ci1/`、`ci-main/` 的 `summary.txt`、`jobs.json` 与作业日志，两份复审的结论与 §4，两份 `progress.md` 的末行，两份清单），`summary.txt` 以 `L/ci-summary.py` 重算相同（`t1-ci-summary-pb-fin`、`-pb-main`、`-h20-ci1`、`-h20-main`），e2e (2) 的逐个比以限定复审的探针重算（`t1-e2e2`），合并的事实 `t1-merge-facts`，新顶层测试 `t1-new-tests`，档案 `t1-pb-verify`（2873 个文件、2913 个成员）与 `t1-h20-verify`（1403 个文件、2259 个成员）；与 spec §2.1、`PR` 的起草核对逐个相同，没有不符。检查：`t1-doc-links`、`t1-keywords`、`t1-design-lines`、`t1-lint-e2e`。
- 其余（T12：README 的 Webhook 页与调用日志页两条，`docs/v0/frontend-changes.md` §3.1 的一行，`docs/v0/plane-diff.md` 四·行为一行，`H1`、`H2` §6、`H3` §1/§2/§4 与 `H7` 的 M7-M8-11.5 的处理结果，`D:523` 与实施不符的别处，本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（2026-12-11 05:00 之前 Opus、之后 `fable`，负责人 2026-12-09）、修复轮与限定复审、终检与最终分支 CI 在本段写；合并、main CI 与归档由下一段（P5）的 T1 回填，连同设计 §14 的 P4 一行。）
