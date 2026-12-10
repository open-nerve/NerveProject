# M8 / P4 plan：网页的 Webhook 与调用日志页

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P3b 的做法；全部 Task 之后一次只读的整分支审查，审查者 2026-12-11 05:00 之前用 Opus、之后用 `fable`（负责人 2026-12-09））；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：已完成（2026-12-10：合并 `8308569d`（`--no-ff`），main CI 48473953391 attempt 1 七个作业全绿；12 个 Task，照本 plan，不拆（另两个提交是主控的裁定，`aac2f578`、`bd0fdade`；整审之后的修复轮六个提交与主控回填阶段记录的一个，见阶段记录 §9；最终分支 CI 第一次 48461827367 红在 M7 的 H20 (page)、不是本段的产品回归，编辑器等待的两个只改 `e2e/` 的提交 `41d18a6b`、`f939de55` 之后第二次 48470089973 全绿，阶段记录 §9.4）；步骤的勾选不回填，各 Task 的证据见 spec §4 的出处与[阶段记录](../reviews/P4-web-pages-review.md)；限定复审交来的由 P5 做——F1 进 P5 spec §2.11，F2、O1 由 P5 的 T2，F3 由 P5 的 T1，阶段记录 §9.3）。起草（2026-12-10），经预检 [re-113](../../../reviews/re-113-M8P4预检.md)（修正后可执行，0/6/11/10）与复核 [re-114](../../../reviews/re-114-M8P4预检复核.md)（修正后可执行，0/1/7/8）照主控的 Ruling 改。实施之后 T12 照台账里主控的 Ruling 改实几处（[P4 阶段记录](../reviews/P4-web-pages-review.md) §8 的清单；步骤不勾）。

**Goal：** 把 K12（`D:43`）与 K10 的页面一半（`D:41`）做全：Webhook 的列表、新建（一种规则的地址框、五类开关、密钥只显示一次与复制）、详情（以 id 为 key；改只发改了的字段；启用开关，列表上对非所有者先确认；换密钥；删除；停用原因、`failing_since`、密钥不可用；所有者与接管之前、之后的提示）、投递记录子页（游标分页、只列自己的行）与测试投递；个人设置“开发者”下的调用日志页（按令牌筛、游标分页、字段与说明）；Webhook 的 store 与 service 改写到生成的客户端与 `V` §7.7 之后删去 `APIService`、`api-request-url`、`axios`、`IWebhook` 与 router store 的 `webhookId`，关键词加 `old-webhook-urls` 与 `old-api-client`、`workspace-address-route` 的文件表加 Webhook 的页面、`copy-hook` 的例外删除；K12 (page)、K10 (page) 进 `m8-pages` 三个引擎；另做 P3b 与 H20 修复交来的 T1（文档回填、K11 的一句、phase）与 T2（收集箱的三格与选第一行的守卫），和 P1b 交来的五处等编辑器（T11，主控可撤）。

**Architecture：** 网页：`WEB/core/services/webhooks.service.ts` 与 `WEB/core/store/workspace/webhooks.store.ts`（构造时收这一代的 `ApiClient`；列表按工作区 id、自己的读与投递记录按 Webhook id 存，`ReconciledByKey`、`answeredAt`、`oneAtATime`；密钥不进 store），`WEB/core/hooks/store/use-webhooks.ts`，`WH/use-webhooks-fetch.ts`（按角色给 `useSessionSWR` 的键）、`WH/use-route-webhook.ts`（单个 Webhook 只认属于地址的工作区的，R10）；页面 `WS/page.tsx`、`WS/[webhookId]/page.tsx`（以 id 为 key）、`WS/[webhookId]/deliveries/page.tsx`（`app/routes/core.ts` 一条新路由）；组件在 `WH/`（`form/url-field.tsx`、`form/event-switches.tsx`、`secret-panel.tsx`、`create-webhook-modal.tsx`、`regenerate-secret-modal.tsx`、`delete-webhook-modal.tsx`、`detail/*`、`deliveries/*`）；调用日志：`WEB/core/services/api-call.service.ts`、`WEB/core/store/user/api-call.store.ts`、`AC/*` 与个人设置的页表、常量、类型；收集箱：`inbox/address.ts` 的 `drawnIsTheWindows` 给 `root.tsx` 与 `landing.ts` 共用；依赖：`WEB/package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml` 去掉 axios；守卫：`tools/keywords.json`、根的 `.oxlintrc.json`（`swr` 的限制加新的取数文件，`V:642`）；接线：`WEB/core/store/root.store.test.ts` 加一格；e2e：两个新故事文件。后端、契约、生成物与 CI 不动。

**Tech Stack：** React 19.2、React Router 8.3（SPA、`useLocation`、函数式 `setSearchParams`）、MobX、SWR（经 `useSessionSWR`）、`openapi-fetch` 的生成客户端（`@nerve/api-client`）、Headless UI 的 `Dialog`（`ModalTitle`）、propel 的 `Field`/`FieldError`、vitest 与 jsdom（假时钟、FakeNerve）、knip、oxlint、pnpm 的 catalog 与 overrides、Playwright 三个引擎、PostgreSQL 18（e2e 的数据库断言）。

**Spec：** [P4 spec](../specs/P4-web-pages.md)（§2 是合同，§3 的 R1–R10 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §2 的 K10、K12、K19，§3.4、§3.6–§3.8、§3.10、§5、§7、§9、§12、§15 的 A、C、H。缩写同 spec（`D`、`V`、`WEB`、`PKG`、`WS`、`WH`、`AC`、`E`、`L`、`PR`、`SR`、`SRb`、`A`、`H`、`DM`、`H1`、`H2`、`H3`、`H7`）。台账 `L` = `.superpowers/sdd/M8-P4-web-pages/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“之后每段改为 `M8/P<k>`”——本段 `M8/P4`（T1 改）。
- K12（`:43`）：“Webhook 页面：列表、新建、详情、密钥的显示与复制、换密钥、启用开关、删除、停用原因、所有者与接管的提示、投递记录子页（只列自己的行）、测试投递；被拒的提示、键盘与焦点、换会话与迟到的回答”。
- 接管（`:155`）：“页面在非所有者打开编辑、换密钥、启用之前写明‘保存后你成为这个 Webhook 的所有者，之后按你看得到的项目投递，之前的投递记录你看不到’，保存后再提示一次。”
- 密钥（`:139`）：“只在建与换密钥的回答里出现一次，之后的读都不带……网页只显示、复制，不自动下载 CSV（D21）。”
- 前端（`:292-294`）：“服务、store、类型改写到生成的客户端与 v0 §7.7 的形状（会话分代、`useSessionSWR`、`Reconciled`、`oneAtATime`、地址只从路由），删去手写的 `IWebhook` 与 `TWebhookEventTypes`、router store 的 `webhookId`、密钥的 CSV……详情页以 Webhook 的 id 给子树 key……`APIService`……`core/lib/api-request-url.ts` 与它的测试、`axios` 依赖都成死码，一并删除……关键词：加 `old-webhook-urls`……`copy-hook` 的例外删除。”“调用日志页（P4）：个人设置‘开发者’一组加 `api-calls` 一页，挨着 API 令牌”。
- 变异（`:364`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题；e2e 的余量在 P4 之后由负责人定（本段只量）；不放宽 CSP、不请求第三方、不把令牌存进浏览器；Webhook 的密钥只照设计显示；每个守卫要有能让它失败的变异，接线一级的性质要有接线一级的守卫；合并用 `--no-ff`；一次只跑一套起容器的检查；不碰别的项目的容器；不 stash、clean、reset --hard、强推、checkout/restore 文件；实现代理不带 `model`，审查者只读；每段至多 16 个 Task；文件超过 400 行先拆再加；前端没有兼容层、类型来自 OpenAPI；本机 WebKit 单独以 `--workers=2` 跑；代码注释引“M8 P4 spec §…”“M8 P4 spec R…”；处理结果标“（M8/P4）”。

**硬规则**（`docs/v0/claude_to_gpt/03-rules-and-pitfalls.md` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器；不全局安装、不加 Go 模块、不加 npm 包（本段只删 axios 与只经它带进的包）；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：T2、T4–T8 先写测试、留 RED，再改、GREEN（T7 的 RED 是删之前的 `knip` 与关键词的样例自测：新规则先写、对旧文件命中）；T9、T10（e2e）写在实现之后，证明是下表的变异；T11 只消除竞态的窗口，没有变异。每个守卫至少一个能让它失败的变异（写明改哪个文件、哪一格失败）；只有竞态才能杀死的变异不算。每个提交都绿：提交之前 `make lint-web`、`make knip`、`make test-web`；T7 另 `pnpm install --frozen-lockfile` 与 `make build-web`。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `grep -c` 核、写台账；打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`（`draft-…` 是起草者的）。“应为空”的检查包成 `sh -c '! …'`。
- **回归的边界**：既有断言不改，除了 spec §2.12 的总表点名的——`E/stories/apidocs/k11-api-docs.spec.ts:267-276`（变量名与消息，断言不变）、`content/root.test.tsx`（夹具抽到 `fake-detail-region.tsx`，纯搬移）、`inbox/root.test.tsx` 的 `render`（`MemoryRouter` 改挂 jsdom 历史上的 `BrowserRouter`、每格先 `replaceState` 初始地址、“Back returns”一格加 `settled()`、加项目的工作项页一条路由，断言一字不改，re-113 I1、re-114 m5）、`content/header/triage.test.tsx` 的 `it.each`（期望拆成 `window` 与 `where`、加一行、一行改点 `i-x`）、`PKG/utils/src/file.test.ts:10`（说明去掉 webhook 一半）、`E/fixtures/intake-create.ts`（T11 唯一可改的夹具：点 Save 之前加等编辑器的一句，re-114 m2）、`PKG/constants/src/navigation.test.ts:58-67`（加 `"api-calls"`）、`create-root.files.test.tsx` 与 `fake-assets.ts`（探针的第三条路）、`api-request-url.test.ts`（随被测的删）、`E/stories/issue/i14-drafts.spec.ts`（T2 之后主控派的 I14 修，`aac2f578`：两条故事在结束弹窗的内容之前等附件的读答完，断言不改，主控的 Ruling `PR:99`，spec §2.12 的表）——逐个记台账（`改已有测试`）；别的断言要变，先停下报告。新测试放新文件（spec 点名的文件名）；超过 400 行的代码与测试文件只做不加净行的改动（`content/root.test.tsx` 403 先拆）。翻译的 JSON 与 `tools/keywords.json` 不按 400 行拆（先例），只加 spec 点名的键与规则。
- **范围**：只动各 Task 列的文件；`server/`、`api/`、`Makefile`、`.github/`、`turbo.json`、`tools/`（`tools/keywords.json` 除外，只 T1、T5、T7 点名的改动）不动；`E/` 只 T1、T9、T10、T11 点名的；`pnpm-workspace.yaml` 与锁文件只 T7，锁文件的差只删不加（`t7-lock-pure`，re-113 I6；实施时 pnpm 另给 14 个留下的包重算了 21 行 `optional: true`，没有版本移动，主控接受、`t7-lock-pure-2` 照 `L/t7-lock-added.txt` 核，`PR:262`）；根的 `.oxlintrc.json` 只 T4、T5、T8 往 `swr` 的文件表里加（`WS` 一项由 T4 挪到 T5，`PR:169`）。快核的九项（spec §2.12）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN（e2e 只用 `127.0.0.1`）；e2e 装浏览器的镜像慢；本机 WebKit 的 WindowServer 注销只重跑没跑到的配置；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P4)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`，删的文件写在路径里）。实现代理不推送、不合并。

## Review Focus

1. **按会话分代与按权限取数**（`H2` §6、`V` §7.7；T4、T6、T8）：service 由构造函数拿这一代的客户端、没有模块级的带令牌 service；列表按工作区 id 存（同一 slug 重建的工作区从空开始）；两份副本显示最后回答的；写一个接一个；SWR 键经 `useSessionSWR` 带 `loginId`，新的取数文件进 `.oxlintrc.json` 的 `swr` 限制（`V:642`）；非管理员不取；被超过的读与旧一代的回答不写。钉：`webhooks.store.test.ts`、`api-call.store.test.ts`、`root.store.test.ts` 的接线一格、`WS/page.test.tsx`、`make lint-web`、`t7-m2-6`、`t7-session-keys` 与 `t4-mut-slug-key`、`-overtaken`、`-copy-order`、`-key-no-login`、`-fetch-ungated`、`-shared-store`、`t5-mut-raw-swr-ws`（由 T4 挪来，`PR:169`）、`t5-mut-unqueued`、`t8-mut-overtaken`、`-shared-store`、`-raw-swr-ac`、`-raw-swr-store`、`-raw-swr-hook`、`-raw-swr-page`、`t9-mut-one-list`（re-113 I2、I5；re-114 重要 1 取 (b)：store 跨代沿用只在单测一级杀，e2e 证不到；m3：`swr` 限制的六项各一个 lint 变异）。
2. **密钥只显示一次**（R3；T4、T5、T9）：密钥只在新建与换密钥的回答里、只在弹窗子树里随面板卸载的组件状态里（不在一直挂着的 `CreateWebhookModal` 上），“关闭”即清、只有“关闭”能关；回答经 `followInSession` 且只在发出它的那一次打开里跟进（`create-token-modal.tsx:89-104` 的 `phase`）；store 去掉它（建与换密钥两路）；复制经 `useCopyText`，提示的正文不含密钥；没有 CSV；浏览器的存储里没有。钉：store 的“密钥不在 store”与“换密钥的回答没有 `secret`”、`create-webhook-modal.test.tsx`、`regenerate-secret-modal.test.tsx`、K12 新建与换密钥两处的页面、输入框的值、`page.content()` 与存储，与 `t4-mut-secret-kept`、`-secret-lifted`、`-follow-anywhere`、`t5-mut-secret-kept-regenerate`、`-follow-anywhere`、`t7-mut-copy`、`t9-mut-secret-stored`（re-113 I3）。
3. **接管的前与后**（R1；T5、T9）：非所有者一直看得到接管一段（带当前地址），写成功而所有者变为自己时再说一次；列表开关对非所有者先确认、取消不发；开关发选的绝对值、在途不可按；只发与打开表单时的值不同的字段、空改不发（re-113 m5 ②）。钉：`takeover.test.tsx`、`webhook-edit-form.test.tsx`、K12 接管一条与 `t5-mut-*`、`t9-mut-whole-patch`、`-no-takeover-note`、`-list-switch-direct`。
4. **一个字段一种规则**（`H3` §1；T4）：`type="text"`、`inputMode="url"`、没有 `required`/`pattern`、焦点经 `data-autofocus`；提示是 `FieldError`、`aria-invalid` 恰在显示时、`aria-describedby`、被拒时取得焦点；三个地址的码经 `useFormRefusal` 的 `taken` 表与 `validation_failed` 的 `url` 在框下，别的在横幅或提示（re-113 m5 ①）。钉：`url-field.test.tsx`、`create-webhook-modal.test.tsx`、K12 新建一条的“没有协议的地址”一句与 `t4-mut-native-url`、`-aria-always`、`t9-mut-native-url`。
5. **以 id 为 key、只认地址的工作区、弹窗的名字与删除**（`H3` §2、§4、`V:646`；T5、T6、T9）：详情页的子树以 `webhookId` 为 key，Back 不把弹窗带到另一个 Webhook；`use-route-webhook.ts` 只在 `workspace_id` 等于路由的工作区时交出 Webhook，不等、`webhook.not_found` 与 `forbidden` 都同“找不到”、没有动作（不泄露），读在外画加载、别的失败画错误与重试，都不给动作（详情与投递记录两页，R10，re-114 m4）；弹窗经 `ModalTitle`；删除经 `followInSession` 以 replace 回列表。钉：`webhook-detail.test.tsx`、`delete-webhook-modal.test.tsx`（T5 的修复加）、K12 删除一条与权限一条，与 `t5-mut-no-key`、`-any-workspace`、`-forbidden-error`（主控加，`PR:67`）、`t9-fix-mut-null`、`-address`、`-session`（T5 的修复，`PR:333`）、`t9-mut-no-key`、`-any-workspace`（re-113 I4）。
6. **投递记录只给所有者、分页与测试投递**（`D:182-183`；T6、T9）：只列接口答的行、不是所有者时写明；游标在发出时读、重复点只取一次；正文以文字显示；ping 的提示、非所有者一句、409。钉：`deliveries-list.test.tsx`、`ping-button.test.tsx`、K12 投递记录一条与 `t6-mut-*`（含 `-deliveries-ungated`：属于之前不取记录，`PR:225`）、`t9-mut-owner-note`。
7. **删旧客户端与守卫**（R4、R5；T5、T7）：三个文件、两个探针的第三条路、axios 与只经它带进的包、两个空了的 override；锁文件的差只删不加、离开的包恰是 T3 的名单（pnpm 11 的全量重解，re-113 I6；实施时加的只有 pnpm 重算的 21 行可选标，没有版本移动，主控接受，`PR:262`）；`old-webhook-urls`（T5，对真的旧 service 先 RED）、`old-api-client`（含裸的 `XMLHttpRequest`）、`workspace-address-route` 的文件表；`--rows M8`。钉：`t7-knip`、`t7-lock`、`t7-lock-pure`、`t7-lock-leaving`、`t7-keywords` 与 `t5-mut-old-url`、`t7-mut-*`。
8. **调用日志页**（R6、R7；T8、T10）：入口挨着 API 令牌；按令牌筛，令牌列表页面自己取；说明如实（网页自己的写照记、不记的照契约列全、约一秒的延迟、30 天）；“更早的记录”；换账户之后新账户自己的行与一次新的列表请求（正的断言，不称有 e2e 变异，re-114 重要 1）。钉：`api-call.store.test.ts`、`call-list.test.tsx`、`navigation.test.ts`、`root.store.test.ts` 的接线一格、K10 两条与 `t8-mut-*`、`t10-mut-*`。
9. **收集箱的整个地址**（R9；T2）：`drawnIsTheWindows` 两处共用，比 `pathname + search`；`leave` 比的“画出的”取自与它的 `setParams` 同一次渲染（主控的 Ruling ⑤）；确定性的 RED（外层一个 `act`）；对照格证后续真的跑了；`inbox/root.test.tsx` 的夹具搬到 jsdom 的历史、断言不改；拆测试是纯搬移。钉：`root.test.tsx`、`landing.test.tsx`、`triage.test.tsx`、`make lint-web`（effect 的依赖）与 `t2-mut-*`、H20 的页面故事三个引擎。
10. **页面故事三层断言与余量**（`D:364`、R8；T9、T10、T12）：页面、数据库、异步；收尾的预期失败按条写明、`requestsElsewhere` 与 `cspViolations` 为空；以 SQL 摆的只为显示、写明理由（`secret_unavailable` 一步同改 `secret_key_id`），K10 的分页先实证限流、优先真写；三个引擎；余量按片、按映像（最坏 1414 秒，67.3%）。钉：K12、K10 的故事、`L/p4-margin.py`、`SR` §6。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 收集箱选第一行不盖用户的地址 | `t2-inbox`（RED `t2-red-first`） | `t2-mut-first-guard`（effect 去掉 `drawnIsTheWindows` 的判断）→ `root.test.tsx` 的 Back 与跟链接两格 | `WEB/core/components/inbox/root.tsx` | T2 |
| effect 的依赖含画出的地址 | `t2-lint-web` | `t2-mut-first-deps`（依赖去掉画出的 `pathname`、`search`）→ `make lint-web`（oxlint 的 `react/exhaustive-deps` 多一条警告，`tools/lint-cap.mjs` 要恰等于上限，exit ≠ 0）。行为上它是等价的变异（`setParams` 随 `location.search`、测试里的 `useNavigate` 随 `pathname` 换，项目的布局以 `projectId` 为 key），不说由哪一格杀死（re-113 I2 ①） | 同上 | T2 |
| `leave` 共用整个地址的守卫 | `t2-inbox`（RED `t2-red-leave`：landing 的 (b)） | `t2-mut-leave-param`（`leave` 改回只比窗口的 `inboxIssueId`）→ landing 的 (b)；`t2-mut-drawn-guard`（`leave` 改回比画出来的选中）→ triage 的 Back 与点 `i-x` 两行 | `WEB/core/components/inbox/landing.ts` | T2 |
| triage 的后续真的跑了 | `t2-inbox` | `t2-mut-no-leave`（分诊的后续不调 `selection.leave`，照实挑 `use-intake-actions.ts` 里的那一句）→ triage 的“不改地址”对照一行（期望 `i-z`/`REPLACE`） | `WEB/core/components/inbox/content/header/use-intake-actions.ts` | T2 |
| 地址框一种规则 | `t4-test-web`（RED `t4-red-web`） | `t4-mut-native-url`（`type="text"` 改 `type="url"`）→ `url-field.test.tsx` 的“没有浏览器的约束”与 Enter 一格；`t4-mut-aria-always`（`aria-invalid` 改为恒真）→ “恰在显示时”一格 | `WH/form/url-field.tsx` | T4 |
| 密钥不进 store | `t4-test-web` | `t4-mut-secret-kept`（store 存整个 `WebhookWithSecret`）→ `webhooks.store.test.ts` 的“密钥不在 store” | `WEB/core/store/workspace/webhooks.store.ts` | T4 |
| 按工作区 id 存 | `t4-test-web` | `t4-mut-slug-key`（列表以 slug 为键）→ “同一 slug 重建的工作区从空开始”一格 | 同上 | T4 |
| SWR 键带 `loginId`、按权限取数 | `t4-test-web`、`t4-lint-web` | `t4-mut-key-no-login`（`use-webhooks-fetch.ts` 改用裸 `useSWR`，键不带 `loginId`）→ `make lint-web`（`.oxlintrc.json` 的 `swr` 限制，`WH` 一项，re-113 I5）与 `WS/page.test.tsx` 的换会话一格（re-113 I2 ⑤）；`t5-mut-raw-swr-ws`（`WS/[webhookId]/page.tsx` 改从 `swr` 导入 `useSWR`）→ `make lint-web` 的 `no-restricted-imports` 指着它（`WS` 一项，re-114 m3；`WS` 一项与它的变异由 T4 挪到 T5 改写旧详情页的提交：旧页到那时仍裸用 `useSWR`，主控的 Ruling `PR:169`）；`t4-mut-fetch-ungated`（去掉管理员的条件）→ `WS/page.test.tsx` 的“非管理员不取” | `WH/use-webhooks-fetch.ts`、`WS/[webhookId]/page.tsx`、`WS/page.tsx` | T4、T5 |
| 每一代自己的 store：换会话之后读经新会话的客户端、旧值清掉（接线一级） | `t4-test-web` | `t4-mut-shared-store`（`workspace/index.ts` 以模块级的单例建 `WebhooksStore`：`shared ??= new WebhooksStore(api)`；代替写不出来的 `t4-mut-module-client`，re-114 o2 ②）→ `root.store.test.ts` 的接线一格的 `not.toBe` 与 Y 的令牌两句（`new RootStore(apiFor(Y), x)` 换代，re-113 m8 ⑥；e2e 证不到，re-114 重要 1 取 (b)） | `WEB/core/store/workspace/index.ts` | T4 |
| 列表的读经 `Reconciled`、两份副本按 `answeredAt` | `t4-test-web` | `t4-mut-overtaken`（列表的读不经 `Reconciled.fetch`、直接写）→ “被超过的读不写”与“建在读在外时照样在列表里”；`t4-mut-copy-order`（`webhookById` 不比 `answeredAt`、总给自己的读）→ “两份副本显示最后回答的”（re-113 I2 ⑥） | `WEB/core/store/workspace/webhooks.store.ts` | T4 |
| 建的回答只在发出它的会话与那一次打开里跟进；密钥只在弹窗子树里 | `t4-test-web` | `t4-mut-follow-anywhere`（建的回答不经 `followInSession` 与 `phase`，直接画）→ 新建弹窗的“换了会话、回答才到”一格（“关掉再开”一格在变异下多半照过：密钥在面板之内、关掉即卸；台账照实记死在哪一格，re-114 o4）；`t4-mut-secret-lifted`（密钥放到随页面常挂的 `CreateWebhookModal` 上、关掉不清）→ “关掉再开是空的、没有密钥”（re-113 I3 ①②） | `WH/create-webhook-modal.tsx` | T4 |
| 新建的被拒与密钥一屏 | `t4-test-web` | `t4-mut-limit-field`（`webhook.limit_reached` 当作地址的字段错）→ 新建弹窗的“横幅、表单留着”一格；`t4-mut-no-title`（密钥一屏的标题不经 `ModalTitle`）→ 可及名一格 | `WH/create-webhook-modal.tsx`、`WH/secret-panel.tsx` | T4 |
| 详情以 id 为 key | `t5-test-web`（RED `t5-red-web`） | `t5-mut-no-key`（去掉 key）→ `webhook-detail.test.tsx` 的 A → B 一格 | `WS/[webhookId]/page.tsx` | T5 |
| 只发改了的字段、空改不发 | `t5-test-web` | `t5-mut-whole-patch`（发整个表单）→ `webhook-edit-form.test.tsx` 的请求体一格；`t5-mut-empty-save`（没有改动也可按）→ 同测试的“不可按、不发” | `WH/detail/webhook-edit-form.tsx` | T5 |
| 接管的前与后 | `t5-test-web` | `t5-mut-no-takeover-note`（不显示接管一段）→ `takeover.test.tsx` 的“看得到”；`t5-mut-no-after`（写成功不再说）→ “再说一次”；`t5-mut-list-switch-direct`（列表开关对非所有者直接发）→ 确认一格 | `WH/detail/webhook-owner.tsx`、`WH/detail/active-switch.tsx` | T5 |
| 状态与原因 | `t5-test-web` | `t5-mut-reason`（`backlog` 显示 `failures` 的话）→ 状态一格；`t5-mut-owner-self`（“你”的判断改比别的 id）→ 所有者一格 | `WH/detail/webhook-status.tsx`、`WH/detail/webhook-owner.tsx` | T5 |
| 换密钥先确认、新密钥一次、回答只在那一次打开里 | `t5-test-web` | `t5-mut-regenerate-direct`（不经确认即发）→ `regenerate-secret-modal.test.tsx` 的“确认之前不发”；`t5-mut-follow-anywhere`（换密钥的回答不经 `followInSession` 与 `phase`）→ 同测试的“换了会话”一格（“关掉再开”一格同上，re-114 o4；re-113 I3 ①） | `WH/regenerate-secret-modal.tsx` | T5 |
| 换密钥的回答进 store 时没有密钥；写一个接一个 | `t5-test-web` | `t5-mut-secret-kept-regenerate`（换密钥的回答整个存进 store）→ store 的“换密钥的回答没有 `secret`”（I3 ④）；`t5-mut-unqueued`（写不经 `oneAtATime`）→ store 的“写一个接一个”（I2 ⑥） | `WEB/core/store/workspace/webhooks.store.ts` | T5 |
| 单个 Webhook 只认地址的工作区 | `t5-test-web` | `t5-mut-any-workspace`（`use-route-webhook.ts` 去掉 `workspace_id` 的判断）→ `webhook-detail.test.tsx` 的“回答的 `workspace_id` 是 X”一格（re-113 I4）；它的另三种样子（读在外画加载、403 同 404、别的失败是错误与重试，都不给动作）各一格（re-114 m4）；`t5-mut-forbidden-error`（`forbidden` 落到失败与重试一支）→ 403 一格（主控加，`PR:67`） | `WH/use-route-webhook.ts` | T5 |
| 删除之后提示并以 replace 回列表、不系在弹窗挂着上；在这里删掉的即“找不到”（T5 的修复 `bd0fdade`，K12 第 5 条查出） | `t9-fix-green`（RED `t9-fix-red`） | `t9-fix-mut-null`（`use-route-webhook.ts` 不认 `deletedHere`）→ `delete-webhook-modal.test.tsx` 第 2 格“回到那个地址即刻找不到”一句；`t9-fix-mut-address`（不核窗口的地址）→ 第 2 格“已离开、不提示不导航”一句；`t9-fix-mut-session`（不经 `followInSession`）→ 第 3 格（收据是各自的 `-2`；主控的 Ruling `PR:333`） | `WH/use-route-webhook.ts`、`WH/delete-webhook-modal.tsx` | T9 之中修 T5 |
| 旧的 Webhook 地址不回来 | `t5-keywords`（RED `t5-red-keywords`：`old-webhook-urls` 先写、命中真的 `webhook.service.ts`） | `t5-mut-old-url`（删旧 service 之后，在一个新的 Webhook 源文件里写回 `/api/workspaces/${slug}/webhooks/`）→ `node tools/keywords.mjs` exit 1、命中 `old-webhook-urls`（re-113 m10 ①） | `WH/detail/webhook-detail.tsx` | T5 |
| 投递记录的分页与只给所有者 | `t6-test-web`（RED `t6-red-web`） | `t6-mut-cursor-at-call`（游标在点击时读）→ 重复点一格；`t6-mut-no-more`（不看 `next_cursor`）→ “更早的记录”；`t6-mut-owner-note`（不显示只给所有者看）→ 那一句；`t6-mut-body-html`（正文经 `dangerouslySetInnerHTML`）→ 展开一格 | `WEB/core/store/workspace/webhooks.store.ts`、`WH/deliveries/*` | T6 |
| 测试投递 | `t6-test-web` | `t6-mut-ping-note`（非所有者不加一句）→ ping 一格；`t6-mut-ping-409`（409 不经 `errorMessageKey`）→ 409 一格 | `WH/detail/ping-button.tsx` | T6 |
| 投递记录的门（接线一级） | `t6-test-web`、`t6-route` | `t6-mut-route-outside`（新路由放到 `(workspace)/layout.tsx` 之外）→ `t6-route`（读 `core.ts`：这条路由在那个布局之下，`L/t6-route.mjs`）；e2e 的一半是 T9 的 `t9-mut-route-outside`；`t6-mut-deliveries-ungated`（取数键不等 `use-route-webhook` 答“属于”）→ `deliveries-list.test.tsx` 的“答之前不取记录”（主控的 Ruling，`PR:225`） | `WEB/app/routes/core.ts`、`WH/deliveries/deliveries-list.tsx` | T6 |
| 旧客户端不回来 | `t7-keywords`（RED `t7-red-keywords`：`old-api-client` 先写、对旧文件命中） | `t7-mut-axios`（`WEB/package.json` 加回 axios）→ `old-api-client`；`t7-mut-xhr`（一个 Webhook 的源文件里写 `new XMLHttpRequest()`）→ `old-api-client`（re-113 m10 ②）；`t7-mut-current-workspace` → `workspace-address-route`；`t7-mut-copy`（`secret-panel.tsx` 改用 `navigator.clipboard`）→ `copy-hook` | `WEB/package.json`、`WH/…`、`WS/page.tsx`、`WH/secret-panel.tsx` | T7 |
| 调用日志的筛、分页与说明 | `t8-test-web`（RED `t8-red-web`） | `t8-mut-filter-dropped` → 筛一格；`t8-mut-filter-key`（SWR 键不带筛）→ 换筛一格；`t8-mut-more` → “更早的”一格；`t8-mut-explain` → 说明一格；`t8-mut-tab`（分组不列 `api-calls`）→ `navigation.test.ts`；`t8-mut-own-tokens`（页面不自己取令牌列表）→ “直开页面也有令牌的名字”（re-113 m6 ①） | `WEB/core/store/user/api-call.store.ts`、`AC/*`、`PKG/constants/src/settings/profile.ts`、`WEB/core/components/settings/profile/content/pages/api-calls.tsx` | T8 |
| 调用日志 store 的读经 `Reconciled`、每一代一个 | `t8-test-web` | `t8-mut-overtaken`（读不经 `Reconciled.fetch`、直接写）→ “被超过的读不写”；`t8-mut-shared-store`（`ApiCallStore` 跨代沿用）→ `root.store.test.ts` 接线一格的调用日志一半（re-113 I2 ⑥；e2e 证不到，re-114 重要 1） | `WEB/core/store/user/api-call.store.ts`、`WEB/core/store/user/index.ts` | T8 |
| 调用日志的取数文件不裸用 `swr` | `t8-lint-web` | `.oxlintrc.json` 的四项各一个：`t8-mut-raw-swr-ac`（`AC/call-list.tsx`）、`-store`（`api-call.store.ts`）、`-hook`（`use-api-calls.ts`）、`-page`（`pages/api-calls.tsx`），各加一个从 `swr` 的值导入并用到它 → `make lint-web` 的 `no-restricted-imports` 指着那个文件（re-114 m3，M3 P8a、P8b、P9 的做法） | 那四个文件 | T8 |
| K12 (page) 是活的 | `t9-e2e`、`t9-m8-pages-*` | `t9-mut-native-url`（没有协议的地址一句）、`-whole-patch`、`-no-takeover-note`、`-list-switch-direct`、`-owner-note`、`-no-key`、`-route-outside`、`-access`（`WORKSPACE_SETTINGS.webhooks.access` 加 MEMBER）、`-any-workspace`、`-one-list`（`webhooksOf(slug)` 不看工作区）、`-secret-stored`（密钥写进 `sessionStorage`）→ 各自那一句（spec §2.9；re-113 I2 ②③④、I3 ③、I4、m3 ③；`-shared-store` 去掉，K12 也不写换账户一句，re-114 重要 1） | 同 T4–T6 的对应文件、`WEB/core/store/workspace/index.ts`、`PKG/constants/src/settings/workspace.ts` | T9 |
| K10 (page) 是活的 | `t10-e2e`、`t10-m8-pages-*` | `t10-mut-filter-dropped`、`-more`、`-explain` → 各自那一句；换账户一句是正的断言（新账户自己的行、换账户之后一次新的列表请求），不称有 e2e 变异（`-shared-store` 去掉，re-114 重要 1） | 同 T8 的对应文件 | T10 |

T1、T3、T11、T12 不加守卫，没有变异（T1 只改文档与一句消息，T3 是基线，T11 只消除竞态的窗口）。变异的命令：web 单测 `pnpm --filter web exec vitest run <文件…>`；lint 一级（`t2-mut-first-deps`、`t4-mut-key-no-login` 的前一半、`t5-mut-raw-swr-ws`、`t8-mut-raw-swr-*`）`make lint-web`（期望 exit ≠ 0，输出里那条规则的名字指着变异的文件——别的规则顺带报的不算）；关键词 `node tools/keywords.mjs`（期望 exit 1 与那条规则的命中）；e2e `sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test <文件> --project=chromium'`，每条之后 `make build` 回到入库的代码，确认 `restored=yes` 再下一条。

## Tasks

12 个 Task（设计估约 14 个，`D:456`；T1、T2 是 P3b 与 H20 修复交来的，T11 是 P1b 交来、主控可撤的）。检查点 0、mid、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T12 的 Step 4–5 是主控的。

### T1 P3b 与 H20 修复的回填、K11 的一句、phase 与本段阶段记录的骨架（spec §2.1）

**Files**（8 个）：
- Modify（7）：`SRb`（`docs/v0/M8-open-release/reviews/P3b-api-docs-review.md`：状态行、§1 `:39`、`:41`、§4.8 `:186`、`:194`、§5 `:238` 与作业表四行、出处、“占期限”、§6 `:255`、§7 第 8 条 `:282`、`:327`、§9 `:331`、`:356` 与第 3–7 条）；`README.md`（`:211`）；`docs/v0/M8-open-release/specs/P3b-api-docs.md`（`:3`、`:14`、`:53`、`:66`、`:332`、§4）；`docs/v0/M8-open-release/plans/P3b-api-docs.md`（`:3`、`:47`）；`D`（`:522`）；`E/stories/apidocs/k11-api-docs.spec.ts`（`:267-276`）；`tools/keywords.json`（`:2`）
- Create（1）：`docs/v0/M8-open-release/reviews/P4-web-pages-review.md`（`SR` 骨架与 §4.1 的 H20 记实）

**Interfaces：** 无。

- [ ] **Step 1 基线**：`git rev-parse HEAD 7ca1fae2^1 7ca1fae2^2 9df9f240^2`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P4-web-pages/bin`）；`t1-default-list`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list | tail -1'`，611）；`t1-pb-verify`、`t1-h20-verify`（`python3 L/archive.py verify <两份归档>` 的文件数与成员数；主控记的 2873、1403，`manifest.json` 的 members 2913、2259）。
- [ ] **Step 2 重核**：`t1-pb-numbers`（台账脚本 `L/t1-pb-numbers.py`：读 `A/fin-*-receipt.json` 18 张的 `exit_code`、`inputs_unchanged`、`head`；以 `/usr/bin/grep -H 'ok .*internal/bootstrap'` 逐个读 `A/fin-test-shard0/1/2.log`；`A/fin-build-e2e.log` 的 “611 passed”、`fin-m8-pages*.log`；`A/ci-fin`、`A/ci-main`、`H/ci-ci1`、`H/ci-main` 的 `summary.txt` 与 `jobs.json`——七个作业的结论、HEAD、映像、秒数，bootstrap 逐个作业日志读；`A/review-limited.md`、`H/review-fix.md` 的结论与末尾 §4；`A/progress.md` 与 `H/progress.md` 的末几行）；`t1-e2e2`（`python3 -I A/probes/rl-ci/e2e2.py A/ci-ci1/job-148257742674.log A/ci-ci2/job-148307898296.log`，只读；不带这两个参数是 `IndexError`，re-113 m8 ④）；`t1-leader-lines`（`git grep -n 从进程启动起算 -- README.md docs/v0/M8-open-release`：要补半句的行以它为准，只说“下一个间隔照投”的不动，re-113 m8 ⑦）。与 spec §2.1 或 `PR` 的起草核对不符，以原件为准、写台账。
- [ ] **Step 3 回填**（spec §2.1 第 1–3、5–6 项）：`SRb` 各处、README `:211`、P3b spec 与 plan 的 leader 半句与抬头、`D:522`（行内，`wc -l` 前后都 771）。
- [ ] **Step 4 K11 的一句与 phase**（第 4、8 项）：`leftOut` → `seen`、消息加 webhook 的数（记“改已有测试”：断言不变）；`tools/keywords.json:2` 改 `M8/P4`。`t1-build`（`make build`）、`t1-k11`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test stories/apidocs --project=chromium'`）、`t1-k11-m8-pages-cf`（`--config=playwright.m8-pages.config.ts --project=chromium --project=firefox`）、`t1-k11-m8-pages-webkit`（`--project=webkit --workers=2`，单独）；`t1-keywords`（`node tools/keywords.mjs`）。
- [ ] **Step 5 `SR` 骨架与 H20 的记实**（第 7、9 项）。
- [ ] **Step 6 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-design-lines`（771）；`t1-lint-e2e`（`make lint-web`：e2e 的类型与格式在内）；提交 `docs(M8/P4): P3b 与 H20 修复的收尾回填（限定复审次要 1 与观察 2–4：e2e (2) 的逐个比改实、F7 一行、§4.8 与 §6、§9 第 2–7 条与 §5 四行、README 与三份文档的 River leader 半句、K11 的变量名与消息；设计 §14 的 P3b 一行完成，P3b spec 与 plan 的抬头）；phase 改 M8/P4；P4 阶段记录的骨架与 H20 修复的记实`。

### T2 H20 修复交来的三格与选第一行的守卫（spec §2.2）

**Files**（8 个）：
- Modify（7）：`WEB/core/components/inbox/root.tsx`（`:80-91` 的 effect）、`landing.ts`（`leave`、说明）、`address.ts`（`drawnIsTheWindows`）、`root.test.tsx`（夹具搬到 `BrowserRouter` 与加格）、`landing.test.tsx`、`content/header/triage.test.tsx`、`content/root.test.tsx`（夹具抽出）
- Create（1）：`WEB/core/components/inbox/content/fake-detail-region.tsx`（`content/root.test.tsx` 的 `:1-241` 里 `vi.mock` 之外的夹具，re-113 m1 ①）

**Interfaces：**
- Produces：`drawnIsTheWindows(drawn: Pick<Location, "pathname" | "search">): boolean`（`inbox/address.ts`），只给收集箱的两处用（R9）。

- [ ] **Step 0 拆**：`t2-split-before`（`vitest list core/components/inbox/content` 的每行去掉文件前缀之后排序，re-113 m1 ②；`vitest list` 的行式照实核，去前缀的写法以它为准，写进台账）；`content/root.test.tsx` 只有一个 `describe`（`:242`），把 `:1-241` 里 `vi.mock` 之外的替身、`Page`、帮手、`beforeEach` 抽到 `content/fake-detail-region.tsx`（`vi.mock` 留在测试文件里，工厂读夹具文件导出的一个可变对象，`fixture` 不再 `vi.hoisted`；先例 `root.after-read.test.tsx:36-60` 配 `fake-intake-page.tsx`，re-114 o3）；`t2-split-after`（同命令，与前逐个相同）；`wc -l` 测试文件 ≤ 400。单独一个提交 `refactor(M8/P4): 收集箱详情区的测试把夹具抽到 fake-detail-region.tsx（403 行过线，纯搬移，测试名不变；H20 修复的 Ruling ①）`。
- [ ] **Step 0b `inbox/root.test.tsx` 的夹具搬家**（re-113 I1）：`render` 由 `MemoryRouter` 改挂 `BrowserRouter`，每格先 `window.history.replaceState(null, "", <初始地址>)`（同 `fake-intake-page.tsx:149-150`），“Back returns”一格的 `navigate(-1)` 之后加 `settled()`；`render` 照 `fake-intake-page.tsx` 加项目的工作项页一条 `<Route … element={<Where />}>`（re-114 m5）；断言一字不改。在今天的代码上照过：`t2-root-fixture`（`pnpm --filter web exec vitest run core/components/inbox/root.test.tsx`，已有的格都绿；不绿即停下报告）。记“改已有测试”。与 Step 1–3 同一个提交。
- [ ] **Step 1 RED**：triage 的“不改地址”一行与改点 `i-x` 的一行（这两行今天的代码上应过：前者证后续跑了，后者证 H20 修复的守卫，记 `t2-triage-new`）；landing 的两格（(a) 应过，(b) 是 RED）；`root.test.tsx` 的 Back、跟链接两格与对照、“Back 到另一个没有选中的收集箱地址”一格（Back 与跟链接两格是 RED；要 Back 的格照 `fake-intake-page.tsx:148-150` 的 `opened()` 先 `replaceState(<前一条>)` 再 `pushState(<初始地址>)`，否则 Back 退到上一格留下的历史，re-114 m5）。`t2-red-leave`、`t2-red-first`（`pnpm --filter web exec vitest run core/components/inbox/landing.test.tsx core/components/inbox/root.test.tsx`）。记“改已有测试”：`triage.test.tsx` 的 `it.each`。
- [ ] **Step 2 改**：`address.ts` 的 `drawnIsTheWindows` 与说明；`root.tsx` 的 effect（先判、依赖加画出的 `pathname` 与 `search`）与组件的说明；`landing.ts` 的 `leave` 与说明。
- [ ] **Step 3 GREEN**：`t2-inbox`（`pnpm --filter web exec vitest run core/components/inbox`）；`t2-test-web`（`make test-web`）；`t2-lint-web`；`t2-knip`。
- [ ] **Step 4 变异**：`t2-mut-first-guard`、`-leave-param`、`-drawn-guard`、`-no-leave`（命令 `pnpm --filter web exec vitest run core/components/inbox`）；`t2-mut-first-deps`（命令 `make lint-web`，期望 exit ≠ 0、报 `exhaustive-deps`；re-113 I2 ①）。`leave` 比的“画出的”取自它闭包里那一次渲染的 `useLocation()`，与它的 `setParams` 同源，不读随画面更新的 ref（主控的 Ruling ⑤）。
- [ ] **Step 5 页面故事**：`t2-build`（`make build`）；`t2-h20-pages-cf`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --config=playwright.m7-pages.config.ts stories/collaboration/h20-intake --project=chromium --project=firefox'`）、`t2-h20-pages-webkit`（`--project=webkit --workers=2`）、`t2-h20-repeat`（chromium `--repeat-each=10`）。
- [ ] **Step 6**：提交 `fix(M8/P4): 收集箱在没有选中时以 replace 选第一行、动作结束时 leave，都先核“窗口的整个地址仍等于页面画出的”（inbox/address.ts 的 drawnIsTheWindows；页面画出无选中之后、路由画出用户的 Back 或链接之前列表的回答先到，replace 不再落在用户去到的那一条上）；triage 的对照与点 i-x、landing 的两格拒（H20 修复的复审次要 1–2、观察 1、4）`。

### T3 基线（spec §2.3；只出台账）

**Files**：仓库的文件 0 个。Create（台账）：`L/p4-margin.py`、`L/dead-members/`（自 `DM` 复制）、`L/t3-*`

**Interfaces：**
- Produces：T4–T10 的“前”：611、665、两片的文件名单、旧客户端的名单、`L/dead-before.tsv` 与 `--rows M8`、`t3-test-web` 的本机秒数、`t3-e2e-json` 的每条时长、余量脚本。

- [ ] **Step 1 名单**：`t3-lock-leaving`（`sh -c 'python3 -I .superpowers/sdd/M8-P4-web-pages/lock-names.py leaving pnpm-lock.yaml > .superpowers/sdd/M8-P4-web-pages/t3-lock-leaving.txt'`：随 axios 离开的包名，去掉 `(peer@ver)` 后缀、一行一个，预检时 11 个；re-113 I6、re-114 m1）；`t3-default-list`（611）；`t3-vitest-files`（`sh -c 'pnpm --filter web exec vitest list --filesOnly | wc -l'`，665）；`t3-vitest-shards`（`--shard=1/2`、`2/2` 各一次的文件名单）；`t3-old-client`（spec §2.3 的两条 grep）。
- [ ] **Step 2 死成员**：`cp -R <DM>/deadsym.mjs <DM>/domains.mjs <DM>/lib L/dead-members/`；`pnpm --filter web exec react-router typegen`；`t3-dead`（`sh -c 'node .superpowers/sdd/M8-P4-web-pages/dead-members/deadsym.mjs --tsv > .superpowers/sdd/M8-P4-web-pages/dead-before.tsv'`，stderr 的计数进台账）；`t3-dead-m8`（`node L/dead-members/domains.mjs L/dead-before.tsv --rows M8`，逐行进台账）。
- [ ] **Step 3 门禁的前**：`t3-build-web`（`make build-web`）、`t3-knip`（`make knip`）、`t3-test-web`（`make test-web`，本机秒数）。
- [ ] **Step 4 余量**：`L/p4-margin.py`（读 `A/ci-*`、`H/ci-*` 的 `summary.txt`：web 两片的作业与 Unit、e2e 两片的作业与装浏览器、Build、E2E；收 `--web <本机增量秒>`、`--e2e <片 1 增量>,<片 2 增量>`；按 spec §2.12 的两种算法印出各片的预估与对 1200、1680 秒的百分比，过八成 exit 1）；`t3-margin-dry`（增量 0，数与 spec §2.12 的底相同）；`t3-e2e-json`（`sh -c 'make build && cd e2e && PLAYWRIGHT_JSON_OUTPUT_NAME=$PWD/../.superpowers/sdd/M8-P4-web-pages/t3-e2e.json NERVE_VERSION=0.1.0-dev pnpm exec playwright test --reporter=list,json'`；一套容器，611 passed）。
- [ ] **Step 5**：`Task 3: complete (no commits; L/t3-*)`。

### 检查点 0（主控，T3 之后、T4 之前）

- [ ] `sh L/gates.sh cp0`（`gates.sh` 不读 `L/pages.txt`）；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 611 passed。

### T4 Webhook 的数据层、列表与新建（spec §2.4）

**Files**（22 个，另至多 2 个 `empty-state.json`，空态的键要改时）：
- Create（11）：`WEB/core/services/webhooks.service.ts`；`WEB/core/store/workspace/webhooks.store.ts`、`webhooks.store.test.ts`；`WEB/core/hooks/store/use-webhooks.ts`；`WH/use-webhooks-fetch.ts`；`WH/form/url-field.tsx`、`url-field.test.tsx`；`WH/form/event-switches.tsx`；`WH/secret-panel.tsx`；`WH/create-webhook-modal.test.tsx`；`WS/page.test.tsx`
- Modify（10）：`WEB/core/store/workspace/index.ts`（`webhooks`）；`WEB/core/store/root.store.test.ts`（接线一格，re-113 m8 ⑥）；`WS/page.tsx`；`WH/index.ts`；`WH/create-webhook-modal.tsx`；`WH/webhooks-list.tsx`；`WH/webhooks-list-item.tsx`；`PKG/i18n/src/locales/en/workspace-settings.json`、`zh-CN/workspace-settings.json`；根的 `.oxlintrc.json`（`swr` 限制的文件表加 `WH` 目录，加在表中间、不改已有的行，re-113 I5；`WS` 一项挪到 T5——旧详情页到 T5 改写之前仍裸用 `useSWR`，`t4-probe-ws-glob` 查出，主控的 Ruling `PR:169`）
- Delete（1）：`WH/generated-hook-details.tsx`

**Interfaces：**
- Produces：`WebhooksService`（`list`、`create`、`get`；T5、T6 加其余）；`WebhooksStore`（`fetchWebhooks(slug)`、`fetchWebhook(id)`、`webhooksOf(slug)`、`webhookById(id)`、`createWebhook(slug, body) → {webhook, secret}`（store 方法的返回：接口的 `WebhookWithSecret` 是平的，以 `const { secret, ...webhook } = answer` 解构，re-114 o5））；`useWebhooks()`；`useWebhooksFetch(slug)`；`WebhookUrlField`、`WebhookEventSwitches`、`WebhookSecretPanel`（T5 复用）。
- Consumes：`ApiClient`、`unwrap`、`ReconciledByKey`、`oneAtATime`、`useSessionSWR`、`useRouteWorkspace`、`useCopyText`、`useRefusedFocus`、`useFormRefusal`（`form-refusal.ts`，码到字段的 `taken` 表）、`followInSession`（`core/lib/in-session.ts`，照 `api-token/modal/create-token-modal.tsx:60-117` 的 `phase`）、`errorMessageKey`、`ModalCore`/`ModalTitle`。

- [ ] **Step 1 RED**：四个测试文件与 `root.store.test.ts` 的接线一格（spec §2.4 的格；新建弹窗的“关掉再开、回答才到”“换了会话、回答才到”“Escape 与点背景不关”，`WS/page.test.tsx` 的换会话）；`t4-red-web`（`pnpm --filter web exec vitest run core/store/root.store.test.ts core/store/workspace/webhooks.store.test.ts core/components/web-hooks 'app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/webhooks'`：模块不存在或格红）。
- [ ] **Step 2 改**：service、store 与接线、两个 hook、列表页与列表项、新建弹窗（密钥只在面板之内、随面板卸载的组件状态里；建的回答经 `followInSession` 与 `phase`；密钥一屏不给 `ModalCore` 传 `handleClose`）、地址框（`data-autofocus`）、五类开关、密钥一屏（复制的提示只说“密钥已复制”）、两种语言的键（只删 Webhook 自己不再用的，`copy_key` 等 API 令牌也用的留着）、`.oxlintrc.json` 的 `WH` 一行（`WS` 一行在 T5）；`WH/generated-hook-details.tsx` 删。读者核对：`t4-readers`（`git grep -n -E "GeneratedHookDetails|generated-hook-details|currentWorkspace" -- web/apps/web/core/components/web-hooks web/apps/web/app` 的前后）；`t4-i18n-readers`（删的每个旧键先 `git grep` 读者，写台账）。
- [ ] **Step 3 GREEN**：`t4-test-web`（`make test-web`）；`t4-lint-web`（`make lint-web`：关键词、翻译键、类型、oxlint 的上限、格式）；`t4-knip`；`t4-build-web`。
- [ ] **Step 4 变异**：`t4-mut-native-url`、`-aria-always`、`-secret-kept`、`-slug-key`、`-overtaken`、`-copy-order`、`-fetch-ungated`、`-shared-store`（命令跑 `root.store.test.ts`）、`-follow-anywhere`、`-secret-lifted`、`-limit-field`、`-no-title`（命令 `pnpm --filter web exec vitest run <那个测试文件>`）；`t4-mut-key-no-login` 跑两次：`-lint`（`make lint-web`，期望 `no-restricted-imports` 的 `swr` 指着 `use-webhooks-fetch.ts`，即 `WH` 一项）与 `-test`（`WS/page.test.tsx` 的换会话一格）；`WS` 一项的 lint 变异随它挪到 T5（`t5-mut-raw-swr-ws`，`PR:169`）。
- [ ] **Step 5**：提交 `feat(M8/P4): Webhook 的数据层改到生成的客户端（webhooks.service.ts、按会话分代的 webhooks.store.ts：工作区 id 为键、两份副本显示最后回答的、写一个接一个、密钥不进 store）；列表页只经路由的工作区、只在管理员时取数，加载、失败、空与列表；新建弹窗（一种规则的地址框、五类开关、被拒的显示、密钥只显示一次并经 useCopyText 复制，不再下载 CSV；标题经 ModalTitle）`。

### T5 详情页（spec §2.5）

**Files**（39 个，另至多 1 个 `webhooks-writes.store.test.ts`，store 的测试过 400 行时拆出；实施时 40 个：主控的 Ruling 加根的 `.oxlintrc.json`（`WS` 一项由 T4 挪来，`PR:169`），`WH/index.ts` 没了读者、由改变为删（`PR:180`）——新 11、改 15、删 14；store 的测试 T5 之后 253 行、T6 之后 345 行，没有拆）：
- Create（11）：`WH/detail/webhook-detail.tsx`、`webhook-status.tsx`、`webhook-owner.tsx`、`webhook-edit-form.tsx`、`active-switch.tsx`；`WH/use-route-webhook.ts`（只认属于地址的工作区的 Webhook，R10）；`WH/regenerate-secret-modal.tsx`；`WH/detail/webhook-detail.test.tsx`、`takeover.test.tsx`、`webhook-edit-form.test.tsx`；`WH/regenerate-secret-modal.test.tsx`
- Modify（15）：`WS/[webhookId]/page.tsx`；`WH/delete-webhook-modal.tsx`；`WH/webhooks-list-item.tsx`（开关）；`WH/index.ts`；`WEB/core/services/webhooks.service.ts`（`update`、`remove`、`regenerateSecret`）；`webhooks.store.ts`、`webhooks.store.test.ts`；`WEB/core/store/workspace/index.ts`（去掉旧的 `webhook`）；`WEB/core/store/router.store.ts`（`webhookId`）；`PKG/types/src/index.ts`（`:25`）；`tools/keywords.json`（`copy-hook` 的例外删、`old-webhook-urls` 加）；两份 `workspace-settings.json`；`WEB/package.json`（`check:lint` 的上限 14 → 12，re-113 m8 ③）；`PKG/utils/src/file.test.ts`（`:10` 的说明去掉 webhook 一半，re-113 o7）
- Delete（13）：`WH/form/form.tsx`、`index.ts`、`input.tsx`、`event-types.tsx`、`individual-event-options.tsx`、`toggle.tsx`、`secret-key.tsx`、`delete-section.tsx`；`WH/utils.ts`；`WEB/core/services/webhook.service.ts`；`WEB/core/store/workspace/webhook.store.ts`；`WEB/core/hooks/store/use-webhook.ts`；`PKG/types/src/webhook.ts`

**Interfaces：**
- Produces：`WebhooksStore` 的 `updateWebhook(id, change: WebhookUpdate)`（只收改了的字段）、`regenerateSecret(id) → {webhook, secret}`（store 只存 `webhook`）、`deleteWebhook(id)`；`useRouteWebhook(webhookId)`（四种答：读在外→加载；属于→交出；不属于、`webhook.not_found`、`forbidden`→“找不到”；别的失败→错误与重试；后三种不给动作，re-114 m4；T6 复用）；详情页的子树以 `webhookId` 为 key。
- Consumes：T4 的地址框、五类开关、密钥一屏；`followInSession`（换密钥的回答、删除之后的 replace 与提示、接管之后的再提示）；工作区成员的 store（所有者的名字）；`AlertModalCore`。

- [ ] **Step 1 RED**：四个新测试文件与 store 测试的写的格（spec §2.5；含“回答的 `workspace_id` 是 X”与读在外、403、500 三格，换密钥的“关掉再开”“换了会话”、store 的“换密钥的回答没有 `secret`”）；`t5-red-web`。再在 `tools/keywords.json` 写 `old-webhook-urls`（spec §2.7 的式子与样例）：`t5-red-keywords`（`node tools/keywords.mjs`：命中真的 `WEB/core/services/webhook.service.ts`，exit 1；re-113 m10 ①）。
- [ ] **Step 2 改**：`use-route-webhook.ts`、详情页与 `WH/detail/*`、换密钥与删除的弹窗、列表项的开关（发选的绝对值、在途不可按；非所有者先确认）；store 与 service 的写（经 `oneAtATime`）；删 spec §2.5 列的旧文件与 `copy-hook` 的例外（同一提交，`secret-key.tsx` 一删它即过期）；`file.test.ts:10` 的说明。读者核对：`t5-readers`（`git grep -n -P "useWebhook\b|IWebhookStore|WebhookService\b|webhookId\b|IWebhook\b|TWebhookEventTypes|getCurrentHookAsCSV|WebhookForm\b|WebhookSecretKey" -- web` 的前后；`-P`：本机的 Apple git 2.50.1 在 `-E` 里 `\b` 什么都不配，T3 查出，主控的 Ruling `PR:135`，T5 照 `-P` 跑）；`t5-old-gone`（锚在旧名上，re-114 m6：`sh -c '! git grep -n -w -E "IWebhook|IWebhookStore|TWebhookEventTypes|WebhookStore|WebhookService|useWebhook" -- web && ! git grep -n webhookId -- web/apps/web/core/store/router.store.ts && test ! -e web/apps/web/core/store/workspace/webhook.store.ts && test ! -e web/apps/web/core/services/webhook.service.ts && test ! -e web/apps/web/core/hooks/store/use-webhook.ts'`）。
- [ ] **Step 3 GREEN**：`t5-test-web`；`t5-lint-web`（oxlint 的警告 14 → 12，上限随之）；`t5-knip`；`t5-keywords`（`node tools/keywords.mjs`：例外少一个、没有过期的、`old-webhook-urls` 无命中）；`t5-build-web`。
- [ ] **Step 4 变异**：`t5-mut-no-key`、`-whole-patch`、`-empty-save`、`-no-takeover-note`、`-no-after`、`-list-switch-direct`、`-reason`、`-owner-self`、`-regenerate-direct`、`-follow-anywhere`、`-secret-kept-regenerate`、`-unqueued`、`-any-workspace`、`-forbidden-error`（主控加，`PR:67`）；`t5-mut-old-url`（命令 `node tools/keywords.mjs`）；`t5-mut-raw-swr-ws`（命令 `make lint-web`，期望 `no-restricted-imports` 指着 `WS/[webhookId]/page.tsx`，由 T4 挪来，`PR:169`）。
- [ ] **Step 5**：提交 `feat(M8/P4): Webhook 的详情页——以 id 为 key；状态、停用原因与 failing_since、密钥不可用；所有者与接管的说明（非所有者一直看得到，带当前地址，写成功后再说一次；列表开关对非所有者先确认）；改只发改了的字段、空改不发；换密钥先确认、新密钥只显示一次；删除以 replace 回列表。删旧的 webhook.store/service、表单、utils 的 CSV、IWebhook 与 router store 的 webhookId，copy-hook 的例外随之删除`。

### T6 投递记录子页与测试投递（spec §2.6）

**Files**（13 个，另至多 1 个子页的 `header.tsx`，设置的布局要它时）：
- Create（6）：`WS/[webhookId]/deliveries/page.tsx`；`WH/deliveries/deliveries-list.tsx`、`delivery-row.tsx`、`deliveries-list.test.tsx`；`WH/detail/ping-button.tsx`、`ping-button.test.tsx`
- Modify（7）：`WEB/app/routes/core.ts`；`WH/detail/webhook-detail.tsx`（测试投递与到记录的链接）；`WEB/core/services/webhooks.service.ts`（`ping`、`listDeliveries`）；`webhooks.store.ts`、`webhooks.store.test.ts`（或 T5 拆出的那份）；两份 `workspace-settings.json`

**Interfaces：**
- Produces：`WebhooksStore` 的 `fetchDeliveries(id)`、`fetchMoreDeliveries(id)`、`deliveriesOf(id)`、`pingWebhook(id) → WebhookPingAccepted`；路由 `:workspaceSlug/settings/webhooks/:webhookId/deliveries`。

- [ ] **Step 1 RED**：两个新测试文件与 store 的格；`t6-red-web`；`L/t6-route.mjs`（读 `core.ts`，核新路由在 `(workspace)/layout.tsx` 之下、文件存在）。
- [ ] **Step 2 改**：路由、子页（经 T5 的 `useRouteWebhook`，属于地址的工作区才取记录）、列表与行、ping 按钮（提示经 `followInSession`）、store 与 service。
- [ ] **Step 3 GREEN**：`t6-test-web`；`t6-route`（`node L/t6-route.mjs`）；`t6-lint-web`；`t6-knip`；`t6-build-web`。
- [ ] **Step 4 变异**：`t6-mut-cursor-at-call`、`-no-more`、`-owner-note`、`-body-html`、`-ping-note`、`-ping-409`、`-route-outside`（后者的命令是 `node L/t6-route.mjs`）。
- [ ] **Step 5**：提交 `feat(M8/P4): Webhook 的投递记录子页（/settings/webhooks/:webhookId/deliveries，由设置的门守着、以 id 为 key；游标分页、“更早的记录”、只列自己的行、不是所有者时写明；展开看请求头与正文，正文以文字显示）与详情页的测试投递（202 的提示、非所有者加一句、409 的文案）`。

### T7 删 `APIService`、`api-request-url`、`axios` 与关键词（spec §2.7）

**Files**（9 个）：
- Delete（3）：`WEB/core/services/api.service.ts`；`WEB/core/lib/api-request-url.ts`、`api-request-url.test.ts`
- Modify（6）：`WEB/core/components/inbox/modals/create-modal/create-root.files.test.tsx`；`WEB/core/store/asset/fake-assets.ts`；`WEB/package.json`；`pnpm-workspace.yaml`；`pnpm-lock.yaml`；`tools/keywords.json`

- [ ] **Step 1 RED**：先在 `tools/keywords.json` 写 `old-api-client`（带样例，含裸的 `XMLHttpRequest`）与 `workspace-address-route` 的文件表（`old-webhook-urls` 已由 T5 加）；`t7-red-keywords`（`node tools/keywords.mjs`：`old-api-client` 命中 `api.service.ts`、`api-request-url.ts`、两个探针与 `WEB/package.json`，exit 1——证规则对得上真的旧文件）。读者核对：`t7-readers`（`git grep -n -P "APIService|api-request-url|normalizeAPIRequestURL|ensureAPITrailingSlash|\baxios\b|XMLHttpRequest" -- web` 的前后；`-P`，理由同 T5 的 `t5-readers`，`PR:135`）。
- [ ] **Step 2 删与改**：三个文件；两个探针（记“改已有测试”；改写的说明里不写出 `APIService`、`XMLHttpRequest` 或带引号的 axios，`old-api-client` 也扫注释，re-114 o6）；`WEB/package.json` 的 axios；`pnpm-workspace.yaml` 的 catalog 一行与三个 override（spec §2.7、R4）；`pnpm install` 更新锁文件；两处 `why` 的文字。
- [ ] **Step 3 GREEN**：`t7-install`（`pnpm install --frozen-lockfile`）；`t7-lock`（`sh -c '! grep -n -E "axios|follow-redirects|form-data" pnpm-lock.yaml'`：含 `overrides:` 段 `:308` 的 `form-data: 4.0.6`，re-113 I6）；`t7-lock-pure`（提交之前对 HEAD，不是对索引：`sh -c '! git diff -U0 HEAD -- pnpm-lock.yaml | grep -E "^\+(\$|[^+])"'`，锁文件的差只有删掉的行；不过即停下报告主控，spec §7 的条件；re-114 m1 ②。实施时它 exit 1——pnpm 另给 14 个留下的包重算了 21 行 `optional: true`，没有版本移动——T7 停下报告；主控的 Ruling `PR:262`：`t7-lock-added` 把这 21 行记进 `L/t7-lock-added.txt`，`t7-lock-pure-2` 核加的行只许是 `optional: true` 与随之去掉 `{}` 的 `name@ver:`、恰等于那份名单、没有 version/resolution/specifier/integrity，反对照 `t7-lock-pure-control`）；`t7-lock-leaving`（提交之前：`sh -c 'git show HEAD:pnpm-lock.yaml > .superpowers/sdd/M8-P4-web-pages/t7-lock-before.yaml && python3 -I .superpowers/sdd/M8-P4-web-pages/lock-names.py check .superpowers/sdd/M8-P4-web-pages/t7-lock-before.yaml pnpm-lock.yaml .superpowers/sdd/M8-P4-web-pages/t3-lock-leaving.txt'`：`packages:` 与 `snapshots:` 两段各自的包名去掉后缀之后，改前改后之差恰是 T3 的名单、都没有新增；re-114 m1 ①）；`t7-keywords`；`t7-current-workspace`；`t7-test-web`；`t7-lint-web`；`t7-knip`（它的 `catalog` 一类会报忘删的 catalog 行）；`t7-build-web`；`t7-dead`、`t7-dead-m8`（spec §2.7，留下的逐行进台账）；`t7-m2-6`；`t7-session-keys`（`git grep -n useSessionSWR -- <本段新加的文件>` 逐个读键）。
- [ ] **Step 4 变异**：`t7-mut-axios`、`-xhr`、`-current-workspace`、`-copy`（命令 `node tools/keywords.mjs`，期望 exit 1 与那条规则的命中）。
- [ ] **Step 5**：提交 `refactor(M8/P4): 删 APIService、api-request-url 与 axios（网页最后一个 APIService 子类已在 T5 删去）——两个测试探针收掉 axios 那一条路，axios 与只经它带进的包、两个空了的 override 离开锁文件（锁文件只删不加）；关键词加 old-api-client（含裸的 XMLHttpRequest），workspace-address-route 的文件表加 Webhook 的页面`（实施的提交 `fea89b56` 把括号改为“锁文件不加包、不动版本”：照 `PR:262` 的 Ruling 之后原话不实）；之后 `t7-keywords-lines`（`sh -c 'git diff -U0 7ca1fae246ffb8dca6578fb1a71a20edefe6d0e6..HEAD -- tools/keywords.json | grep -E "^[-+]" | grep -v -E "^(\+\+\+|---) " > .superpowers/sdd/M8-P4-web-pages/t7-keywords-lines.txt'`）与 `t7-workspace-lines`（同法对 `pnpm-workspace.yaml`），主控核过；快核以它们为准（记法与快核同是 `BASE..HEAD`，re-113 m9 ①）。

### T8 调用日志页（spec §2.8）

**Files**（20 个）：
- Create（9）：`WEB/core/services/api-call.service.ts`；`WEB/core/store/user/api-call.store.ts`、`api-call.store.test.ts`；`WEB/core/hooks/store/user/use-api-calls.ts`；`WEB/core/components/settings/profile/content/pages/api-calls.tsx`；`AC/call-list.tsx`、`call-row.tsx`、`token-filter.tsx`、`call-list.test.tsx`
- Modify（11）：`PKG/types/src/settings.ts`；`PKG/constants/src/settings/profile.ts`；`PKG/constants/src/navigation.test.ts`（`:58-67`）；`WEB/core/components/settings/profile/content/pages/index.ts`；`WEB/core/components/settings/profile/sidebar/item-categories.tsx`；`WEB/core/store/user/index.ts`；`WEB/core/hooks/store/user/index.ts`；`WEB/core/store/root.store.test.ts`（接线一格补 `user.apiCalls`）；根的 `.oxlintrc.json`（`swr` 限制加 `AC` 目录与调用日志的 store、hook、页面三个文件，re-113 I5）；`PKG/i18n/src/locales/en/settings.json`、`zh-CN/settings.json`

**Interfaces：**
- Produces：`ApiCallService.list({api_token_id?, cursor?})`；`ApiCallStore`（`fetchCalls(filter)`、`fetchMoreCalls(filter)`、`callsOf(filter)`）；`useApiCalls()`；个人设置的 `api-calls` 页。
- Consumes：`ApiTokenStore` 的令牌列表——页面自己以同一个键 `useSessionSWR(["API_TOKENS"], () => fetchTokens())` 取（直开这一页时没有别人取，re-113 m6 ①），列表到之前令牌一栏只写“令牌”。

- [ ] **Step 1 RED**：两个新测试文件与 `root.store.test.ts` 接线一格的调用日志一半；`navigation.test.ts` 的期望（记“改已有测试”）；`t8-red-web`（`pnpm --filter web exec vitest run core/store/root.store.test.ts core/store/user/api-call.store.test.ts core/components/api-call` 与 `pnpm --filter @nerve/constants exec vitest run src/navigation.test.ts`）。
- [ ] **Step 2 改**：类型、常量（`PROFILE_SETTINGS` 只有 `key` 与 `i18n_label`，没有 `href`，re-113 m8 ①）、页表、图标、service、store 与接线、hook、页面与三个组件（页面自己取令牌列表；说明照契约列全不在这里的）、两种语言的键、`.oxlintrc.json` 的几行（加在表中间、不改已有的行）。
- [ ] **Step 3 GREEN**：`t8-test-web`；`t8-lint-web`；`t8-knip`；`t8-build-web`；`t8-vitest-shards`（同 T3 的两片名单，换路的文件进台账）。
- [ ] **Step 4 变异**：`t8-mut-filter-dropped`、`-filter-key`、`-more`、`-explain`、`-tab`、`-own-tokens`、`-overtaken`、`-shared-store`（命令跑 `root.store.test.ts`）；`-raw-swr-ac`、`-raw-swr-store`、`-raw-swr-hook`、`-raw-swr-page`（命令 `make lint-web`，期望 `no-restricted-imports` 指着变异的那个文件，re-114 m3）。
- [ ] **Step 5**：提交 `feat(M8/P4): 个人设置“开发者”下的调用日志页（挨着 API 令牌）——按令牌筛、游标分页、方法与路径、状态、耗时、凭据、IP、客户端与请求 id；写明记什么、不记什么、30 天与网页自己的写照记（负责人 2026-12-08）`；之后 `t8-web-files`（`sh -c 'git diff --name-only 7ca1fae246ffb8dca6578fb1a71a20edefe6d0e6..HEAD -- web/ | sort > .superpowers/sdd/M8-P4-web-pages/t8-web-files.txt'`，核其中恰是 T2、T4–T8 列的 `web/` 文件，写台账；快核的 `web-scope` 以它为准）与 `t8-oxlint-lines`（`sh -c 'git diff -U0 7ca1fae246ffb8dca6578fb1a71a20edefe6d0e6..HEAD -- .oxlintrc.json | grep -E "^[+]" | grep -v -E "^\+\+\+ " > .superpowers/sdd/M8-P4-web-pages/t8-oxlint-lines.txt'`，核只有 `+` 行、恰是 T4、T5、T8 加的路径（`WS` 一项在 T5，`PR:169`）；快核的 `oxlint-scope` 以它为准）。

### mid（主控，T8 之后、T9 之前）

- [ ] `mid-lint-web`、`mid-knip`、`mid-test-web`（`make …`，本机秒数对 `t3-test-web`）；`mid-margin`（`python3 L/p4-margin.py --web <mid 与 t3 的 test-web 之差>`），过八成即报告。红了先查根因，派修复，不重跑了事。

### T9 K12 (page)（spec §2.9）

**Files**（1–2 个）：
- Create：`E/stories/webhook/k12-webhook-pages.spec.ts`（过 400 行即按场景拆出 `k12-webhook-detail-pages.spec.ts`；实施时拆了，323 与 313 行）
- 实施中：第 5 条查出 T5 的删除后续不提示、不回列表，主控定 T9 之中先修 T5（`bd0fdade`，4 个文件：`WH/use-route-webhook.ts`、`WH/delete-webhook-modal.tsx`、`webhooks.store.ts` 与新 `WH/delete-webhook-modal.test.tsx`；见“性质与变异”的一行，`PR:333`）

- [ ] **Step 1 写**：spec §2.9 的 K12 六条（`watchPage` 在第一次导航之前；收尾：`watch.apiFailures` 恰是这条预期的失败（第 1 条的 422、409，第 5 条直开已删的 404），`oldApiRequests`、`pageErrors`、`requestsElsewhere(page, watch)`、`cspViolations` 为空，`expectQuietConsole` 的 `expected.errors` 按引擎写浏览器为预期失败报的行（re-113 m3 ①②）；数据库断言；以 SQL 摆停用的状态时注明 R8 与两条 CHECK，`secret_unavailable` 一步同改 `secret_key_id`（主控的 Ruling ⑥）；密钥一屏关掉之后核页面文字、每个 `input`/`textarea` 的值、`page.content()` 与本源的存储（照 K11 的 `storageOf` 在故事里写一个本地的帮手，re-113 I3 ③）；权限一条加“同一位管理员以另一个工作区的地址开”（re-113 I4），不写换账户一句（re-114 重要 1）；`127.0.0.1` 的字面量；夹具 `createWebhook`、`webhookReceiver`、`inviteAndAccept`、`registerOnboarded`、`holdAnswer`、`anotherTabSignsIn`、`moveWithinApp`、`answerTo`、`modalDialog`、`focusInDialog`、`refuseClipboardWrites`，不改夹具）；每个性质一句 `expect.soft`（K11 的先例）。`t9-build`（`make build`）；`t9-e2e`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test stories/webhook --project=chromium'`：K12 与 K2、K4、K5 的 API 故事都过）；`t9-m8-pages-cf`（`--config=playwright.m8-pages.config.ts --project=chromium --project=firefox`）、`t9-m8-pages-webkit`（`--project=webkit --workers=2`）；`t9-lint-web`（e2e 的类型与 lint）。
- [ ] **Step 2 变异**：`t9-mut-native-url`、`-whole-patch`、`-no-takeover-note`、`-list-switch-direct`、`-owner-note`、`-no-key`、`-route-outside`、`-access`、`-any-workspace`、`-one-list`、`-secret-stored`（命令同“性质与变异”表下的 e2e 一式，`--grep "K12 \(page\)"`；台账写明每条失败在哪一句；re-113 I2 ②③④ 换掉了 `-fetch-ungated`、`-late` 两条等价的，re-114 重要 1 去掉 `-shared-store`）。
- [ ] **Step 3 时长**：`t9-e2e-json`（这个文件的每条时长）进台账，对 spec §2.12 的估。
- [ ] **Step 4**：提交 `test(M8/P4): K12 (page)——新建（没有协议的地址与固定拒绝表的拒、键盘、密钥只显示一次与复制，关掉之后页面、输入框与浏览器的存储里都没有它）、接管（只发改了的字段、前后两次说明、列表开关先确认）、停用的样子（含密钥不可用）、投递记录与测试投递（只给所有者看）、删除与以 id 为 key 的 Back、权限（成员与另一个工作区的地址）、迟到的回答（换工作区）；页面、数据库与接收端三层断言，m8-pages 三个引擎`。

### T10 K10 (page)（spec §2.9）

**Files**（1 个）：
- Create：`E/stories/audit/k10-api-calls-pages.spec.ts`

- [ ] **Step 1 写**：`t10-ratelimit` 是只读的文档核，不实跑（re-114 m7）：`sh -c "/usr/bin/grep -n -A8 '^ratelimit:' server/configs/config.test.yaml; /usr/bin/grep -n NERVE_ENV e2e/fixtures/server.ts"` 原文进台账——e2e 的 nerve 以 `NERVE_ENV=test` 起，`ratelimit.authenticated` 每分钟 600000、突发 100000、按凭证计，约 55 个以令牌的写撞不上；分页即以令牌经接口真写（读到的配置变了才退回以 SQL 摆行并照 R8 写明，主控的 Ruling ⑥）；开页之前 `expect.poll` 等库里有这几行、比开页之前已落库的（re-113 m4 ③）；换账户一句是正的断言：换账户之后 `watch.apiRequests` 多一个 `GET /api/v0/me/api-calls`、页面列出新账户自己的行（re-114 重要 1）；收尾同 T9（第 2 条的 500 是预期的失败）。spec §2.9 的 K10 两条；`t10-build`；`t10-e2e`（`stories/audit --project=chromium`：K10 (API) 与两条新的都过）；`t10-m8-pages-cf`、`t10-m8-pages-webkit`；`t10-default-list`（`playwright test --list` 的末行；核它等于 611 加 K10、K12 (page) 的新条数，数写进 `L/t10-default-total.txt`，快核读它）；`t10-m8-pages-list`（每个引擎 K10 (page) 2、K11 (page) 1、K12 (page) 6，照实）；`t10-lint-web`。
- [ ] **Step 2 变异**：`t10-mut-filter-dropped`、`-more`、`-explain`（`--grep "K10 \(page\)"`）；换账户一句不称有 e2e 变异，它的性质由 T8 的 `t8-mut-shared-store` 在单测一级杀（re-114 重要 1）。
- [ ] **Step 3 余量**：`t10-e2e-json`（整套，同 `t3-e2e-json` 的式子；一套容器）；`t10-margin`（`python3 L/p4-margin.py --web <mid 的增量> --e2e <按文件落片的两片增量>`：新故事的本机时长 × 1.30，按 `t10-e2e-json` 与 `t3-e2e-json` 每条之差），过八成即停、报告。
- [ ] **Step 4**：提交 `test(M8/P4): K10 (page)——调用日志页列出会话与令牌的写、按令牌筛、说明的几句、分页（以令牌真写）、空、失败与重试、换账户之后新账户自己的行与一次新的列表请求；页面与数据库两层断言，m8-pages 三个引擎`。

### T11 P1b 交来的五处建单弹窗等编辑器（spec §2.10；主控可撤）

**Files**（5 个，另至多 1 个 `E/fixtures/intake-create.ts`）：
- Modify：`E/stories/collaboration/h12-project-view-layouts-page.spec.ts`、`E/stories/issue/i22-session-switch.spec.ts`、`E/stories/planning/g15-cycle-list-page.spec.ts`、`E/stories/planning/g15-module-list-page.spec.ts`、`E/stories/issue/i8-sub-issues.spec.ts`；`E/fixtures/intake-create.ts`（只在 `openCreateModal` 点 Save 之前不等编辑器时；它是 T11 唯一可改的夹具，spec §2.12 的回归表点名，re-114 m2）

- [ ] **Step 1 改**：每处第一次点 Save 之前加一句等编辑器（spec §2.10 的定位，照 `i1-create-issue.spec.ts:45`）；`openCreateModal` 读一次，照 spec §2.10 定改不改。
- [ ] **Step 2 照过**：`t11-build`；`t11-default`（五个文件默认配置 chromium）；`t11-pages-cf`、`t11-pages-webkit`（各自所在的页面配置：`h12` 在 `m7-pages`，两个 `g15` 在 `m6-pages`，`i8`、`i22` 在 `m4-detail`；三个引擎，以文件路径限到这几个文件，re-113 m8 ⑤；改了 `intake-create.ts` 时另跑它的读者 `m7-pages` 的 `collaboration/h8-intake` 两个文件，re-114 m2 ②）；`t11-lint-web`。
- [ ] **Step 3**：提交 `test(M8/P4): 五处故事在建单弹窗的描述编辑器挂上之后才点 Save（P1b §7 第 6 条：编辑器在按下与松开之间挂上时 Save 被挪走，或挂上在点击之后时有效的保存被守卫拒绝）`；之后 `t11-e2e-files`（`sh -c 'git diff --name-status 7ca1fae246ffb8dca6578fb1a71a20edefe6d0e6..HEAD -- e2e | sort > .superpowers/sdd/M8-P4-web-pages/t11-e2e-files.txt'`，主控核过；主控撤掉 T11 时由主控在 T10 之后写这份）。

### 分支 CI 1（主控，T11 之后；T11 撤则 T10 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p4 <全 SHA>`；`ci1-fetch`（`bash L/ci-fetch.sh ci1 <run>`）。核：七个作业全绿；e2e 的条数（`L/t10-default-total.txt`）；新测试在哪一片、各自的墙钟；web 两片的 Unit 一步与 e2e 两片的三步，按映像记；`python3 L/p4-margin.py` 以实测重算。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T12 文档、检查点 1 与分支 CI 2（Step 1–3 实现代理，Step 4–5 主控）

**Files**（9 个；实施时 11 个：另 spec 与 plan 的改实，主控的派单）：
- Modify：`README.md`（“前端”两条）；`docs/v0/frontend-changes.md`（§3.1 `:207` 与删除的一段）；`docs/v0/plane-diff.md`（四·行为一行）；`H1`、`H2`、`H3`、`H7`（`docs/v0/M8-open-release/handoffs/M1-closeout.md`、`M2-closeout.md`、`M3-closeout.md`、`M7-closeout.md` 的处理结果）；`D`（`:523`，与实施不符的别处照实行内改）；`SR` §1–§8

- [ ] **Step 1 余量**：`t12-margin`（以分支 CI 1 与本机的实测跑 `L/p4-margin.py`）；e2e 余量给负责人的证据（spec §7 第 1 条的三组数与 P4 的实测，按片、按映像）写进 `SR` §6。
- [ ] **Step 2 文档**：spec §2.11 的各处；`SR` §1–§8（§3 各 Task 的 `Ruling:`，§4 的证据——接管、密钥、分页、删除的名单、关键词、死成员的前后、K10 与 K12 的每条，§6 新测试的落路与余量，§7 照 spec §5 与 §7）；`D` 仍 771 行（`t12-design-lines`）。
- [ ] **Step 3 检查与提交**：`t12-doc-links`、`t12-keywords`；提交 `docs(M8/P4): P4 的阶段记录、前端改动清单（Webhook 与调用日志页、删除的旧客户端）、差异清单与 README；M1-1、M2-6、M3-02、M3-07*、M3-21* 与 M7-M8-11.5 的处理结果；设计 §14 的 P4 一行`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项门禁，再 `m8-pages` 在 chromium 与 firefox、webkit 单独 `--workers=2`）；`sh L/extra-pages.sh cp1 7ca1fae246ffb8dca6578fb1a71a20edefe6d0e6`（T2 的文件或 `intake-create.ts` 改了即补跑 `m7-pages` 里全部收集箱的页面故事 `h8`–`h11`、`h20`，T11 的五个故事改了即补跑它们所在的配置，三个引擎；re-113 m9 ③、re-114 m2，主控的 Ruling ⑦）；`bash L/cp1-quick.sh cp1`（九张收据）。检查点 1 的 HEAD 以 `git rev-parse` 记进台账（终检的基）。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2 <run>`；与 `cp1-…` 的数相符；`SR` §5 加这一行，与分支 CI 1 比；以实测重算 spec §2.12 的余量，任一片过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（2026-12-11 05:00 之前 Opus，之后 `fable`，负责人 2026-12-09），重点是 Review Focus 与“性质与变异”，另请它对着 `V` §7.7 逐条核两个 store（键、副本、写的顺序、被超过的读、换代、按权限取数），对着 `D:155` 核接管的前后与列表开关、对着 `D:139` 核密钥在页面与 store 的生命周期（弹窗面板里的组件状态、`followInSession` 与打开期、只有“关闭”能关、浏览器的存储，re-113 I3）、对着 `V:646` 核单个 Webhook 只认地址的工作区（R10），对着锁文件核删掉的包与 override，与收集箱的 `drawnIsTheWindows` 在 React Router 的过渡里是否恒成立（数据路由的 push 在途时窗口仍是旧地址，`H` 观察 1 其一）；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin`、`sh L/extra-pages.sh fin <检查点 1 的 HEAD>`（修复轮碰了 T2 的文件、`intake-create.ts` 或 T11 的故事才补跑）与 `bash L/cp1-quick.sh fin`；最终分支 CI（照 T12 Step 5）；`git merge --no-ff codex/m8-p4`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），各作业按映像记进 `SR` §9。
4. **问负责人 e2e 的余量**（spec §7 第 1 条）：以 `SR` §6 的证据与选项问；负责人的决定记进 `D` §15、`SR` §9 与 `H7` 的 M7-M8-11.5，由下一段的 T1 回填。
5. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P4-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P4 一行与 `SR` §9 合并之后的几项由下一段（P5）的 T1 回填。

**超限时的拆法**：现在 12 个 Task（T1 8、T2 8、T3 0、T4 22–24、T5 39–40（实施 40）、T6 13–14、T7 9、T8 20、T9 1–2、T10 1、T11 5–6、T12 9，都在 50 个的停线之内）。T5 不拆（re-113 m2：39 个里 13 个删除、7 个机械的改，实质的新代码是 7 个组件与 hook、4 个测试与 store 的写）。真要拆，删旧文件要跟着改写页面的那一半走（主控的 Ruling ②：改写页面而不删旧文件，`WH/form/*`、旧的 `delete-webhook-modal.tsx` 失去最后一个读者，knip 报未用；`secret-key.tsx` 一删 `copy-hook` 的例外即过期）——T5a = 详情页（`use-route-webhook.ts`、key、状态与原因、所有者与接管一段、两处开关与确认、删除框）+ 删全部旧文件、`copy-hook` 的例外与 `old-webhook-urls` + store 的 `update`/`remove`；T5b = 改的表单与换密钥（各带测试）；两段之间分支上的详情页没有改与换密钥，但每个提交都绿、没有兼容层，到 13。T4 若一次做不完，拆成 T4a（service、store 与它的测试、接线、`.oxlintrc.json`）与 T4b（列表页、新建弹窗），到 14——T4a 的 store 只由测试读，knip 若报未用的导出（它不报类成员，re-113 o1），T4a 与 T4b 合回一个提交；T9 若过 400 行已在 Task 内拆文件，不另算 Task。别的 Task 过 50 个文件或要拆，停下报告主控；拆到 16 以上照 spec §7 的“P4-1（T1–T6）、P4-2（T7–T12）”由主控定。主控撤掉 T11 时 Task 数 11，快核的 `e2e-scope` 名单不含那五个文件、`extra-pages.sh` 照它们没改不跑。
