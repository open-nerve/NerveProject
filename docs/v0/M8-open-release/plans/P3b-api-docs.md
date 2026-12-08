# M8 / P3b plan：对外接口文档

> **给执行的代理**：照项目的 SDD 节奏以 subagent-driven-development 逐 Task 执行（每个 Task 一个新的实现代理，实现代理不带 `model`、继承主模型；每个 Task 之后主控读它的收据与 diff，照 P1a–P3a 的做法；全部 Task 之后一次只读的整分支审查，审查者是 `fable`）；步骤用 `- [ ]` 勾选。实现代理先读 `L/implementer-brief.md`。状态：起草（2026-12-08），待预检。

**Goal：** 把 K11（`D:42`）做全：契约的根补 `servers` 与顶层 `security`，以 `api/redocly.yaml` 的规则（全开、逐条关并写理由）lint 打包后的文档、进 `make gen-check-web`；`make gen-web` 把打包后的文档转成 `server/internal/platform/apidoc/openapi.json`，入库、`go:embed`；instance 模块的公开操作 `GET /api/v0/openapi.json` 原样答这些字节，带由内容得出的 `ETag`、`If-None-Match` 答 304；渲染器在第一件自己的 Task 里以三个引擎的证据选定，网页的 `/api-docs` 在 app 壳之内、登录的包装层之外，渲染器单独成块、“试用”关着、不请求第三方、不违反 CSP、不存令牌，帮助菜单加“API 文档”，`api-docs` 进工作区地址的保留名单；契约测试不再把默认值写回请求，契约里 24 个带默认值的参数各有一格“省略即走服务端默认”，目录守卫让以后加的默认值自动要一格；另做 P3a 交来的 T1（文档回填）与 T2（`Writer.Stop` 两次、`Start` 在 `Stop` 之后、清理任务两处返回的格、一个模块出错时清理任务记 ERROR 而成功）。

**Architecture：** 契约：`api/openapi.yaml` 的根、`api/redocly.yaml` 的规则、`api/modules/instance.yaml` 的 `getOpenApiDocument`；生成：`Makefile` 的 `gen-web`（多一行转换）、`lint-api`、`gen-check-web`；平台：新包 `PF/apidoc`（`embed.go` 的 `OpenAPI()`），`AT` 的写作规则（顶层两条、出站项的 `security`）、`validateRequest` 的 `SkipSettingDefaults`、`Operation.Defaults()`；模块：`IN/app/get_api_document.go`（`ETag`）、`IN/adapter/http/api_document.go`（原字节、304），`IN/module.go` 的 `Deps.APIDocument`；bootstrap：`route` 把 `apidoc.OpenAPI()` 交给 instance；网页：`app/routes/core.ts` 的 `api-docs`、`app/(all)/api-docs/page.tsx` 与懒加载的渲染器、帮助菜单的一项、保留名单；e2e：K11 的两条与 `playwright.m8-pages.config.ts`。

**Tech Stack：** Go 1.27（`embed`、`crypto/sha256`）、kin-openapi v0.149.0（`openapi3filter.Options.SkipSettingDefaults`、`openapi3.NewLoader`）、oapi-codegen v2.8.0 的严格服务器（回答对象是接口）、redocly CLI 2.53.3（bundle、lint 的 `all` 规则集）、openapi-typescript、React Router 8.3 的 SPA 分块、React 19.2、Vite、vitest、knip、oxlint、Playwright 三个引擎、PostgreSQL 18 的 testcontainers。

**Spec：** [P3b spec](../specs/P3b-api-docs.md)（§2 是合同，§3 的 R1–R13 是裁定，§7 是给负责人的）；设计 [M8 设计](../M8-design.md) §2 的 K11、§3.9、§5、§6.4、§7、§10、§12。缩写同 spec（`D`、`BS`、`MOD`、`IN`、`AU`、`PF`、`HS`、`AT`、`AD`、`WEB`、`R03`、`L`、`PR`、`SR`、`SRa`、`A`、`H0`、`H2`、`H7`）。台账 `L` = `.superpowers/sdd/M8-P3b-api-docs/`。

## Global Constraints

**设计原文**（逐字，出处为 `D` 的行）：
- 段规（`:444`）：“每段先 spec、plan、预检，再逐 Task 实现，结束 deep-review 与修复复审；每段约 16 Task 以内，超限在实施前拆分。”“拆开的段共用一个号”——P3a、P3b 都是 `M8/P3`，`tools/keywords.json` 的 phase 不改。
- 契约的文件（`:198`）：“字节由 `make gen` 把打包后的 `api/dist/openapi.yaml` 转成 JSON，写进 `server/internal/platform/apidoc/openapi.json`，入库、由 `make gen-check` 守住、`go:embed` 嵌入”。
- 契约补齐（`:199`）：“`servers: [{url: "/"}]`……顶层 `security` 默认 `bearer`，逐操作的写法保留……`redocly lint` 的规则在 P3b 逐条跑出命中数再定启用哪些，启用的进 `make gen-check`。”
- 文档页（`:201`）：“在现有 CSP 不改的前提下工作……出口条件……CSP 违规 0、第三方请求 0、文档页的块 gzip 之后不超过 600 KiB（起草人的数）、全部操作与 `webhooks:` 的负载可见、键盘可用、‘试用’关掉或不把令牌存进浏览器、许可证与 AGPL 相容……四个都不过，则写一个最小的自写页面……CSP 不放宽。”
- 默认值（`:202`）：“方法不对仍答 404（P3-2 进 v0 之后的清单）。契约测试不再把契约的默认值写回请求（M7-M8-06.1，P3b）：文档公开的默认值要由服务端自己兑现。”
- 变异（`:364`）：“每个安全与可见的性质至少有一个能让它失败的变异。”
- 上报（`:5`）：“架构回归、跨模块协同调整或意外高风险发现，先提交已完成工作，再用大白话上报。”

**负责人的规矩**（主控的简报 `L/spec-brief.md`）：不改 CI 的预算、超时或作业结构，要动就写成 spec §7 的问题；不放宽 CSP、不请求第三方、不把令牌存进浏览器；每个守卫要有能让它失败的变异，接线一级的性质要有接线一级的守卫；合并用 `--no-ff`；一次只跑一套起容器的测试；不碰别的项目的容器；不 stash、clean、reset --hard、force push、checkout/restore 文件；实现代理不带 `model`，审查者是只读的 `fable`；每段至多 16 个 Task；代码与测试文件超过 400 行先拆再加；后端照端口与适配器，前端没有兼容层、类型来自 OpenAPI；本机 WebKit 单独以 `--workers=2` 跑；代码注释引“M8 P3b spec §…”“M8 P3b spec R…”；处理结果标“（M8/P3b）”。

**硬规则**（`R03` §3）：`plane/`、`refer/` 只读、不在其内跑 git；不停、不重建、不重启已有的容器，自己起的临时容器用可识别的名字（`p3b-probe-…`）、用完删掉；不全局安装、不加 Go 模块；npm 包只加 T10 照 T3 的裁定定下的渲染器（spec §2.9，经 `pnpm-workspace.yaml` 的 `catalog`），别的不加；主目录 HEAD 永远是 `main`；还原变异只经 `mutate.py`；要全 SHA 用 `git rev-parse`；`gh` 只做只读的调用，推送与等 CI 是主控的。

**本段的纪律**：
- **验证**：T2、T5–T8 先写测试、留 RED，再改、GREEN；T9（`limit` 的 17 格与目录守卫）、T11（e2e）写在实现之后，证明是下表的变异；T10 的 web 单测先写、RED（模块或项不存在），再写页面与菜单。每个守卫至少一个能让它失败的变异（写明改哪个文件、哪一格失败）；只有竞态才能杀死的变异不算。每个提交都绿：T5、T7 的 GREEN 各跑 `make gen-check` 与整个 `./internal/archtest/...`；T5、T7、T8、T9 跑整个 `./internal/platform/httpserver/apitest/...`；T10 跑 `make lint-web`、`make knip`、`make test-web` 与 `make build-web`。
- **证据**：每次检查经 `python3 L/run-check.py <标签> <命令…>`（worktree 根目录，同一标签不重用），变异经 `python3 L/mutate.py <标签> <文件> <旧> <新> … -- <命令…>`（旧串恰出现一次，先以 `grep -c` 核、写台账；打印 `restored=yes`）。标签 `t<N>-…`、`cp0-…`、`mid-…`、`ci1-…`、`ci2-…`、`cp1-…`、`rv-…`、`fin-…`。“应为空”的检查包成 `sh -c '! …'`。
- **生成物与变异**：`mutate.py` 只复原它改的那一个文件，所以变异的命令不跑 `make gen*`（会重写别的生成物）。契约一侧的变异改 `api/dist/openapi.yaml` 本身，只跑读它的 `make lint-api` 与 `go test ./internal/platform/httpserver/apitest/...`、`./internal/platform/apidoc/...` 或组合测试；Go 的生成码的变异改 `gen/*.gen.go` 本身。
- **探针不入库**：T3 的渲染器探针只在仓库之外的临时副本里（spec §2.3），本 worktree 的 `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml` 与 `web/apps/web/package.json` 到 T10 之前不变；提交之前 `git status --porcelain` 不含 `probe`。
- **回归的边界**：既有断言不改，除了 spec §2.12 的总表点名的（`AT/rules_cases_test.go:216` 一格、`workspace/domain/reserved_test.go:82-90` 的名单、`BS/expire_logs_test.go:196` 只随签名加一参），逐个记台账（`改已有测试`）；别的断言要变，先停下报告。T8 之后经 `CheckRequest` 的 74 处测试不带默认值地发请求：本机三路（T9 之后）有红，即是依赖写回的测试或没兑现的默认——前者照本条报告，后者是产品缺陷，照 spec §2.8 修或报告。新测试放新文件（spec 点名的文件名）；超过 400 行的代码与测试文件只做不加净行的改动（本段范围内的都在 400 之内：`AU/app/writer_test.go` 394 不改，`AT/rules_test.go` 369 只加一行与改说明）。契约的 YAML、`api/dist` 与翻译的 JSON 不按 400 行拆（P2b–P3a 的先例：`api/modules/webhook.yaml` 1008 行、`issue.yaml` 3402 行照加），只加 spec 点名的说明与键。
- **范围**：只动各 Task 列的文件；`web/` 只 T5、T7 的 `schema.gen.ts` 与 T10 列的；`e2e/` 只 T11 的三个；`.github/`、`turbo.json`、`tools/` 不动（`tools/keywords.json` 也不动）；`Makefile` 只 T5、T6 点名的几行；`pnpm-workspace.yaml` 只 `catalog` 一行（T10）。快核的七项（spec §2.12）。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；本机的代理 TUN（组合测试只用 `127.0.0.1`）；e2e 装浏览器的镜像慢；本机 WebKit 的 WindowServer 注销只重跑没跑到的配置；别的红先查根因，不重跑了事。
- **提交**：详细中文，前缀 `feat/fix/test/refactor/docs(M8/P3)`，结尾 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`；检查过了再提交（不与检查串在一条命令里），用显式路径 `git commit -F <msg> -- <paths>`（新文件先 `git add`）。实现代理不推送、不合并。

## Review Focus

1. **文档的字节就是契约**（R3、R5、R6；T6、T7、T11）：`openapi.json` 由 redocly 从 dist 转出、两次逐字节相同、与 dist 的对象相等；Go 的格以 kin 载两者比；处理器原样写出、不经 `json.Encoder`；bootstrap 交的就是 `apidoc.OpenAPI()`；e2e 比到仓库里的文件。钉：`AD/apidoc_test.go`、`IN/adapter/http/api_document_test.go`、`BS/api_document_test.go`、K11 (API) 与 `t6-mut-hand-edit`、`t6-mut-not-listed`、`t7-mut-reencode`、`t7-mut-wiring-bytes`、`t11-mut-api-bytes`。
2. **`ETag`、304 与缓存**（R4；T7）：强校验器是字节的 SHA-256，同一构建不变；`If-None-Match` 弱比较、`*`、列表、坏项；`Cache-Control: no-store` 照 `/api/` 的规矩（不开例外，告知负责人）；不压缩。钉：用例与处理器的格、接线一级一格与 `t7-mut-etag-const`、`t7-mut-ignore-inm`、`t7-mut-strong-only`、`t7-mut-cache`。
3. **公开而且只公开这一个**（T7）：`security: []`、`PublicOperations` 与契约一致；未登录 200。钉：`TestPublicOperationsAreTheContractsPublicOperations`、`TestServesTheAPIDocumentPublicly` 与 `t7-mut-not-public`。
4. **契约补齐与 lint**（R1、R2；T5）：根的 `servers` 与 `security` 只在根；出站项必写 `security: []`（根有了默认的 `bearer` 之后不写即要令牌）；规则全开、逐条关有理由、命中的照改；lint 进 `gen-check-web`；生成码只多注释。钉：`AT/rules_top_test.go`、`rules_cases_test.go`、`t5-lint`、`t5-make-wiring` 与 `t5-mut-*`。
5. **契约测试不写默认值，24 个默认各有一格**（R10；T8、T9）：`SkipSettingDefaults`；每格两句（发出的请求没有这个参数、回答是默认的结果）与对照（显式默认相同、非默认不同）；目录守卫与契约逐个相等。钉：`AT/apitest_defaults_test.go`、`BS/contract_defaults_*_test.go` 与 `t8-mut-*`、`t9-mut-*`。
6. **文档页不越界**（R7、R8；T3、T10、T11）：CSP 不放宽、带着 `webui` 的 CSP 量出 0 违规；没有第三方请求；不经带令牌的客户端、不读会话、不写浏览器存储；“试用”关着；块 gzip 之后 ≤ 600 KiB，登录页的块不变；三个引擎。钉：`L/t3-renderers.md`、K11 (page) 与 `t11-mut-*`、`t10-mut-try-it`。
7. **入口与保留名单**（R9；T10）：路由在 app 壳之内、登录的包装层之外；`api-docs` 在 `[app]` 段；帮助菜单以新标签页打开；中英文的键。钉：`navigation.test.ts`、`reserved_test.go`、`root.test.tsx` 与 `t10-mut-*`、`t11-mut-auth-wrapper`。
8. **P3a 交来的修**（R11；T2）：第二次 `Stop` 不挂、`Stop` 之后的 `Start` 不起循环；`:93`、`:102` 的返回带着错；`Work` 记 ERROR 而成功、`Execute` 照旧返回合起来的错。钉：`writer_stop_test.go`、`expire_logs_share_test.go` 的两个新子格、`expire_logs_worker_test.go` 与 `t2-mut-*`。

## 性质与变异

| 性质 | 核法（收据） | 变异（标签）→ 失败处 | 变异改的文件 | Task |
|---|---|---|---|---|
| 写入器停两次、停后起 | `t2-audit-app`（RED `t2-red-writer`） | `t2-mut-stop-twice`（去掉 `Stop` 的“已停即等 `done` 或 ctx”，第二次照旧往 `w.stop` 发）→ 起过的停两次一格（2 秒的保险）；`t2-mut-unstarted-done`（没起过的一路不关 `done`）→ 没起过的停两次一格；`t2-mut-start-after-stop`（去掉 `Start` 的已停判断）→ 停后起一格（`started`） | `AU/app/writer.go` | T2 |
| 清理的两处返回带着错 | `t2-boot`（`-run 'ExpireLogs'`，RED 不适用：已有代码，新子格写好即过，证明是变异） | `t2-mut-expire-93`（`if !read.Before(until) {` 之后那一句改 `return deleted, nil`，旧串连同上一行以保唯一）→ 新子格一（第二个一直满、1 秒的预算）；`t2-mut-expire-102`（`ctx.Err() == nil {` 之后那一句同改）→ 新子格二（50 毫秒的预算） | `BS/expire_logs.go` | T2 |
| 清理任务记 ERROR 而成功 | `t2-boot`（RED `t2-red-worker`：签名与行为） | `t2-mut-work-returns`（`Work` 改回 `return err`）→ `TestExpireLogsWorkerLogsAModulesErrorAndSucceeds` 的答 nil；`t2-mut-work-silent`（不记）→ 同一测试的 ERROR 一句 | `BS/expire_logs.go` | T2 |
| 根的 `servers` 与 `security` | `t5-apitest`（RED `t5-red-top`） | `t5-mut-servers`（dist 删根的 `servers`）→ `t5-lint` 的 `no-empty-servers` 与 `topLevel`；`t5-mut-security-top`（dist 删根的 `security`）→ `topLevel` | `api/dist/openapi.yaml` | T5 |
| 出站项必写 `[]` | `t5-apitest`（RED `t5-red-outbound`：改过的一格先红） | `t5-mut-outbound-security`（出站规则改回 `op.Security != nil && len(*op.Security) > 0`）→ `rules_cases_test` 的“security left out”一格 | `AT/rules_outbound_test.go` | T5 |
| lint 的规则与说明 | `t5-lint`（`make lint-api`，RED `t5-red-lint`：先配规则、未改说明时 48 处命中） | `t5-mut-param-desc`（dist 删一个参数的 `description`）→ `parameter-description`；`t5-mut-op-desc`（dist 删一个 `webhooks:` 项的 `description`）→ `operation-description`；`t5-mut-mime`（`api/redocly.yaml` 去掉 `allowedValues`）→ `response-mime-type` | `api/dist/openapi.yaml`、`api/redocly.yaml` | T5 |
| lint 接进门禁 | `t5-make-wiring` | `t5-mut-lint-wiring`（`gen-check-web` 不依 `lint-api`）→ `t5-make-wiring` | `Makefile` | T5 |
| 嵌入的就是打包的契约 | `t6-apidoc`（RED `t6-red`：包不存在） | `t6-mut-hand-edit`（改 `openapi.json` 里一个说明的文字）→ “嵌入的就是打包的契约”一格；`t6-mut-shared`（`OpenAPI` 交出包里的切片）→ 拷贝一格 | `AD/openapi.json`、`AD/embed.go` | T6 |
| 生成接进门禁 | `t6-make-wiring`、`t6-gen-twice` | `t6-mut-not-listed`（`GEN_WEB_OUT` 去掉这个路径）→ `t6-make-wiring` | `Makefile` | T6 |
| `ETag` 由内容得出 | `t7-instance`（RED `t7-red-app`） | `t7-mut-etag-const`（`ETag` 取常量）→ 用例“换一个字节即不同”一格与接线一格的 `ETag` | `IN/app/get_api_document.go` | T7 |
| 原字节、304 | `t7-instance`（RED `t7-red-http`） | `t7-mut-reencode`（200 改用生成的 `GetOpenAPIDocument200JSONResponse`，经 `json.Encoder`）→ 处理器与接线两格的字节；`t7-mut-ignore-inm`（不看 `If-None-Match`）→ 304 各格；`t7-mut-strong-only`（不去 `W/`）→ 弱的那格；`t7-mut-cache`（处理器设 `Cache-Control: no-cache`）→ 接线一格（平台在处理器之前设，处理器的 `Set` 会盖掉它） | `IN/adapter/http/api_document.go` | T7 |
| 公开、接线（接线一级） | `t7-boot`（RED `t7-red-boot`） | `t7-mut-not-public`（`PublicOperations` 去掉它）→ `TestServesTheAPIDocumentPublicly` 的 200 与 `TestPublicOperationsAreTheContractsPublicOperations`；`t7-mut-wiring-bytes`（`route` 交 `[]byte("{}")`）→ `TestServesTheAPIDocumentPublicly` 的字节；`t7-mut-empty-doc`（`New` 不判空）→ `IN/module_test.go` | `IN/adapter/http/handler.go`、`BS/app_serve.go`、`IN/module.go` | T7 |
| 契约测试不写默认值 | `t8-apitest`（RED `t8-red-apitest`） | `t8-mut-write-defaults`（`Options` 去掉 `SkipSettingDefaults`）→ `apitest_defaults_test.go` 两格与 T8 的 7 格的“发出的请求没有这个参数” | `AT/apitest.go` | T8 |
| 工作项列表的字符串默认 | `t8-boot` | `t8-mut-sub-issue`（`ListFilters{SubIssues: true}` 去掉 `SubIssues: true`）→ 三格；`t8-mut-archived`（`ListQuery` 的默认加 `Archived: true`）→ `listIssues` 的 `archived` 一格 | `MOD/issue/domain/list_query.go` | T8 |
| 通知的字符串默认 | `t8-boot` | `t8-mut-tab`（`filter.go:88` 的 `TabAll` 换成另一个页签）→ `tab` 一格；`t8-mut-notif-archived`（`:107` 的 `Archived` 改为“没给即真”）→ `archived` 一格；`t8-mut-snoozed`（`Snoozed` 同改）→ `snoozed` 一格 | `MOD/notification/domain/filter.go` | T8 |
| `limit` 的默认 | `t9-boot` | `t9-mut-page-default`（`DefaultPageSize = 50` 改 49）→ 17 格；`t9-mut-one-limit`（`webhook/app/list_deliveries.go` 把 `nil` 的 `limit` 换成 20）→ 只 `listWebhookDeliveries` 一格；`t9-mut-write-defaults`（同 `t8-mut-write-defaults`）→ 17 格的“发出的请求没有 `limit`” | `internal/shared/page.go`、`MOD/webhook/app/list_deliveries.go`、`AT/apitest.go` | T9 |
| 每个默认都有一格（目录守卫） | `t9-boot`、`t9-apitest` | `t9-mut-catalog-drop`（表里删一行）→ `TestEveryContractDefaultHasAServerCase`；`t9-mut-dist-default`（dist 给一个没有默认的查询参数加 `default`）→ 同一测试；`t9-mut-defaults-in`（`Defaults()` 跳过 `in: query` 的参数）→ `operations_defaults_test.go` 与目录守卫 | `BS/contract_defaults_limit_test.go`、`api/dist/openapi.yaml`、`AT/operations.go` | T9 |
| 帮助菜单的一项 | `t10-test-web`（RED `t10-red-web`） | `t10-mut-menu-href`（`"/api-docs"` 改 `"/api-doc"`）→ `root.test.tsx`；`t10-mut-new-tab`（`"_blank"` 改 `"_self"`）→ `root.test.tsx` | `WEB/core/components/workspace/sidebar/help-section/root.tsx` | T10 |
| 保留名单 | `t10-test-web`、`t10-reserved` | `t10-mut-reserved`（`[app]` 去掉 `api-docs`）→ `navigation.test.ts` 与 `TestFileNamespacePreservesReservedNames` | `server/internal/modules/workspace/domain/reserved_slugs.txt` | T10 |
| 文档页的选项 | `t10-test-web` | `t10-mut-try-it`（打开“试用”，照 T3 定的渲染器的属性或参数）→ `page.test.tsx` 与 K11 (page) 的“没有试用的控件” | `WEB/app/(all)/api-docs/page.tsx`（或 T10 建的渲染器模块） | T10、T11 |
| 页面不越界（e2e） | `t11-e2e`、`t11-m8-pages-*` | `t11-mut-third-party`（页面加 `<link rel="stylesheet" href="https://example.invalid/x.css">`）→ 第三方一句；`t11-mut-inline-script`（页面以 `eval("1")` 跑一句）→ CSP 违规一句；`t11-mut-store-token`（页面 `localStorage.setItem("p3b-probe","x")`）→ 存储一句；`t11-mut-auth-wrapper`（页面包进 `AuthenticationWrapper`）→ 未登录的一半（被带去登录页、看不到操作）；`t11-mut-bloat`（页面静态 import 一个让块过 600 KiB 的模块，T11 照实挑）→ 大小一句 | `WEB/app/(all)/api-docs/page.tsx` | T11 |
| K11 (API) 的字节（接线到程序） | `t11-e2e` | `t11-mut-api-bytes`（同 `t7-mut-wiring-bytes`，再 `make build`）→ K11 (API) 的逐字节一句 | `BS/app_serve.go` | T11 |

T1、T3、T4、T12 不加守卫，没有变异（T3 是证据，T4 是基线）。T2 的 `:93`、`:102` 两条的旧串在文件里出现三次（`return deleted, errors.Join(errs...)`），以上一行连同它作锚。

## Tasks

12 个 Task（设计估约 8 个，`D:455`；T1、T2 是 P3a 交来的，T3 是渲染器的证据）。检查点 0、T9 之后的本机三路、分支 CI 1 由主控做，不另算 Task；T1 可由主控派实现代理；T3 做完即停、等主控的 Ruling（T4–T9 不依赖它，主控可以照常往下派）；T12 的 Step 4–5 是主控的。

### T1 P3a 的回填与本段阶段记录的骨架（只改文档，可派实现代理）

**Files**（5 个）：
- Modify：`SRa`（`docs/v0/M8-open-release/reviews/P3a-api-call-log-review.md`：状态行 `:3`、`:8`、§1 的表与 `:35`、§4.7 `:144`、§4.8 `:169`、§5 的作业表两行与出处、“占期限”各一句、§6 `:224`、§7 第 6 条之后的观察 1、第 10 条 `:256`、§8、§9 `:274` 与第 3–7 条）；`D`（`:521`）；`docs/v0/M8-open-release/specs/P3a-api-call-log.md`（`:3`、§4 的 A1–A11）；`docs/v0/M8-open-release/plans/P3a-api-call-log.md`（`:3`）
- Create：`docs/v0/M8-open-release/reviews/P3b-api-docs-review.md`（`SR` 骨架）

**Interfaces：** 无。

- [ ] **Step 1 基线**：`git rev-parse HEAD 18466e08^1 18466e08^2`；`t1-install`（`pnpm install --frozen-lockfile`）；`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P3b-api-docs/bin`）；`t1-default-list`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --list'`）末行 609；`t1-pa-verify`（`python3 .superpowers/sdd/M8-P3b-api-docs/archive.py verify /Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P3a-integration-20261208`）的文件数与成员数（`manifest.json` 记 members 4328，主控记的文件数 3452）。
- [ ] **Step 2 重核**：`t1-pa-numbers`（台账脚本 `L/t1-pa-numbers.py`：读 `A/fin-*-receipt.json` 14 张的 `exit_code`、`inputs_unchanged`、`head`；以 `/usr/bin/grep -H 'ok .*internal/bootstrap'` 逐个读 `A/fin-test-shard0/1/2.log`；`A/fin-build-e2e.log` 的 “609 passed”；`A/ci-fin/`、`A/ci-main/` 的 `summary.txt` 与 `jobs.json`（七个作业的结论、HEAD、映像、秒数，bootstrap 以 `/usr/bin/grep -H` 逐个作业日志读）；`A/review-limited.md` 的结论与 §3.7 的表；`A/progress.md` 末五行）。与 spec §2.1 或 `PR` 的起草核对不符，以原件为准、写台账。
- [ ] **Step 3 回填**（spec §2.1 第 1–4 项）：`SRa` 各处、`D:521`（行内，`wc -l` 前后都 770）、P3a spec 与 plan 的抬头。README `:207` 不在本 Task（T2 随次要 3 改）。
- [ ] **Step 4 `SR` 骨架**：九节（spec §2.1 第 5 项）。
- [ ] **Step 5 检查与提交**：`t1-doc-links`（`python3 L/doc-links.py`）0 断；`t1-keywords`（`node tools/keywords.mjs`）过；`t1-design-lines`（`wc -l docs/v0/M8-open-release/M8-design.md` 770）；提交 `docs(M8/P3): P3a 的收尾回填（限定复审的次要 4 与观察 1；阶段记录 §9 第 3–7 条：限定复审、终检、最终分支 CI、合并、main CI 与归档，§5 的两行，设计 §14 的 P3a 一行完成，P3a spec 与 plan 的抬头）；P3b 阶段记录的骨架`。

### T2 P3a 交来的两处代码与一格（spec §2.2）

**Files**（9 个）：
- Modify（7）：`AU/app/writer.go`；`BS/expire_logs.go`、`expire_logs_share_test.go`、`expire_logs_test.go`（`:196` 只随签名加一参）、`app_serve.go`（`:36` 的 `expireLogsJob` 加 `w.logger`）；`README.md`（`:207`）；`SRa`（§7 第 8、10 条，§9 `:287` 的指向）
- Create（2）：`AU/app/writer_stop_test.go`；`BS/expire_logs_worker_test.go`

**Interfaces：**
- Produces：`Writer.Stop` 可调多次、`Start` 在 `Stop` 之后什么也不做；`expireLogsJob(uc *expireLogs, interval time.Duration, logger *slog.Logger) jobs.Job`；`expireLogsWorker.Work` 记 ERROR `expire logs failed`（带删了的行数与错）、答 nil。

- [ ] **Step 1 RED**：`writer_stop_test.go` 的三格（spec §2.2 第 1 项；2 秒的保险以 `select` 等完成，不睡）；`expire_logs_worker_test.go` 的 `TestExpireLogsWorkerLogsAModulesErrorAndSucceeds`（假存储、假钟，不起库；以 `slog` 的测试 handler 收日志）；`expire_logs_share_test.go` 的两个新子格（spec §2.2 第 2 项的数）。`t2-red-writer`（`go test -count=1 -run 'Stop' ./internal/modules/audit/app`：起过的停两次在保险上失败，没起过的停两次同，停后起的 `started` 为真）、`t2-red-worker`（`go test -count=1 -run 'ExpireLogsWorker' ./internal/bootstrap`：签名不对，build failed；记作 RED）；两个新子格写好即过（今天的代码对），记 `t2-share-new`。记“改已有测试”：`expire_logs_share_test.go`（加子格）、`expire_logs_test.go:196`（签名）。
- [ ] **Step 2 改**：`writer.go` 的 `Stop`、`Start`、`NewWriter` 的说明（spec §2.2 第 1 项）；`expire_logs.go` 的 `Work`、`expireLogsJob`、`:59-62` 的说明（第 3、4 项）；`app_serve.go:36`；`README.md:207` 与 `SRa` 的三处（第 4 项）。
- [ ] **Step 3 GREEN**：`t2-audit-app`（`go test -count=1 ./internal/modules/audit/...`）；`t2-audit-race`（`go test -count=20 -race ./internal/modules/audit/app`）；`t2-boot`（`go test -p=1 -count=1 -v -run 'ExpireLogs|AllPeriodicJobsRun|RunStops' ./internal/bootstrap`）；`t2-scan`（同 `t2-boot` 的命令另加 `-run 'CallLog|Purge'`）。
- [ ] **Step 4 变异**：`t2-mut-stop-twice`、`-unstarted-done`、`-start-after-stop`（命令 `go test -count=1 -run 'Stop' ./internal/modules/audit/app`）；`t2-mut-expire-93`、`-expire-102`、`-work-returns`、`-work-silent`（命令 `go test -p=1 -count=1 -run 'ExpireLogs' ./internal/bootstrap`）。
- [ ] **Step 5**：`t2-lint-go`；`t2-doc-links`；提交 `fix(M8/P3): P3a 限定复审交来的三处——写入器第二次 Stop 不再挂住（等第一次收完或自己的 ctx）、Stop 之后的 Start 什么也不做；cleanup.expire_logs 一个模块出错时任务记 ERROR 而成功（健康模块的清理不再被 River 的退避拉疏），Execute 照旧返回合起来的错，两处提前返回各有子格；README 的授权一条补 GET /me/api-calls 答 500 与清理的 ERROR`。

### T3 渲染器的证据与选择（spec §2.3；只出台账，做完即停）

**Files**：仓库的文件 0 个。Create（台账）：`L/t3-renderers.md`、`L/t3-*`（收据、日志、每个候选的 `pnpm why` 与 `licenses` 的输出、探针页与探针故事的原文副本）。

**Interfaces：**
- Produces：主控的 Ruling（`PR`）：选定的包与版本、加载方式（web component 或 React 组件、懒加载的边界）、“试用”与凭据的关法、找操作与 `webhooks:` 项的定位法（T11 用）、量到的块大小（T10、T11 的对照）。

- [ ] **Step 1 副本**：每个候选一份（`redoc`、`swagger-ui`、`scalar`、`rapidoc`）：`sh -c 'mkdir /private/tmp/claude-501/p3b-render-<候选> && git archive --format=tar <HEAD 的全 SHA> | tar -x -C /private/tmp/claude-501/p3b-render-<候选>'`（`t3-<候选>-copy`）；以下各步在副本里，收据仍由本 worktree 的 `run-check.py` 记（命令以 `sh -c 'cd <副本> && …'` 写）。
- [ ] **Step 2 装与建**：`pnpm install --frozen-lockfile`、`pnpm licenses list --prod --filter web --json`（前）、`pnpm --filter web add <包>@<版本>`、同一命令（后）与 `pnpm why`；探针页、`probe-openapi.json`、探针故事（spec §2.3）；`git init -q` 后 `node tools/keywords.mjs`（`t3-<候选>-keywords`）；`make build`（`t3-<候选>-build`，时长进表）。
- [ ] **Step 3 量**：`t3-<候选>-chromium`、`-firefox`（`--project=…`）、`-webkit`（单独，`--workers=2`）；探针故事把七条与另记的数写进附件 JSON；一次只跑一个候选的一个引擎。
- [ ] **Step 4 删**：`rm -rf /private/tmp/claude-501/p3b-render-<候选>`（`t3-<候选>-rm`）；全部做完之后 `t3-clean`（`sh -c '! ls -d /private/tmp/claude-501/p3b-render-* 2>/dev/null'`）与 `t3-worktree-same`（`git diff --quiet -- package.json pnpm-lock.yaml pnpm-workspace.yaml web/apps/web/package.json && test -z "$(git status --porcelain)"`）。
- [ ] **Step 5 表与停**：`L/t3-renderers.md`（候选 × 引擎 × 七条与另记的各项，每格带收据标签；选法与理由；都不过或只有一个超 600 KiB 而别的六条都过时照 spec §2.3 的停法写明）；`Task 3: complete (no commits; L/t3-*)`；报告主控，停。

### T4 基线（spec §2.4；只出台账）

**Files**：仓库的文件 0 个。Modify（台账）：`L/t12-margin.py`；Create（台账）：`L/t4-defaults.py`、`L/t4-chunks.py`、`L/t4-*`

**Interfaces：**
- Produces：T5–T11 的“前”：顶层名、几个包的名单、`t4-calls-json`、操作数、默认值的目录（T9 的守卫对它）、lint 逐条的命中（T5 对它）、构建的块（T10 对它）、609；照 P3a 的样本算余量的脚本。

- [ ] **Step 1 名单**（逐个，一套容器）：`t4-go-list`（`sh -c 'cd server && go test -list . ./internal/bootstrap'`，起草时 868）；`t4-pkg-list`（`go test -list . ./internal/platform/httpserver/apitest ./internal/modules/instance/... ./internal/modules/audit/app ./internal/modules/workspace/domain`）；`t4-calls-json`（spec §2.4 的命令）。
- [ ] **Step 2 契约**：`t4-defaults`（`python3 L/t4-defaults.py`：以 PyYAML 读 dist，数操作与 `webhooks:` 项——起草时 168 与 24——并列出每个带默认值的参数与请求体属性——参数 24、请求体 0，表进台账，对 spec §2.8）；`t4-lint-all`、`t4-lint-recommended`（`sh -c 'pnpm exec redocly lint api/dist/openapi.yaml --extends=all --format=json'` 与 `recommended`，按规则计数；66 条规则逐条列出，对 spec §2.5 的表）。
- [ ] **Step 3 网页**：`t4-build-web`（`make build-web`）、`t4-chunks`（`python3 L/t4-chunks.py web/apps/web/build/client/assets`）；`t4-test-web-list`（`pnpm --filter web exec vitest list --filesOnly` 的文件数）；`t4-default-list`（609）。
- [ ] **Step 4 余量脚本**：`L/t12-margin.py` 的样本换成 spec §2.12 的 P3a 数（先以 `A/ci-*/summary.txt` 与 `A/fin-test-shard*.log` 逐个重核），`OTHER_PACKAGES` 第 0 路 25 秒，注释与用法改为 `t4-calls-json` 与 `t9`/`t11-calls-json`；`t4-margin-dry`（`python3 L/t12-margin.py L/t4-calls-json.log L/t4-calls-json.log`：增量 0，三路的数照 spec §2.12 的底）。
- [ ] **Step 5**：`Task 4: complete (no commits; L/t4-*)`。

### 检查点 0（主控，T4 之后、T5 之前）

- [ ] `sh L/gates.sh cp0`（`gates.sh` 不读 `L/pages.txt`）；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读）与 `cp0-build-e2e` 的 609 passed。

### T5 契约补齐与 lint（spec §2.5）

**Files**（至多 18 个）：
- Modify（11）：`api/openapi.yaml`（根的两项；22 个 `webhooks:` 项的 `description`）、`api/modules/identity.yaml`（`getMe`、`getProfile` 的说明，`token_id` 的说明）、`api/modules/asset.yaml`（`draft_id`、组件 `AssetID` 的说明）、`api/modules/issue.yaml`（草稿三个操作的说明与其余参数的说明，见 `t4-lint-all` 的指针）、`api/modules/webhook.yaml`（`WebhookURL`）、`api/redocly.yaml`、`Makefile`（`lint-api` 与 `gen-check-web` 的依赖）、`README.md`（“接口与代码生成”）、`AT/rules_test.go`（一行与说明）、`AT/rules_outbound_test.go`、`AT/rules_cases_test.go`（`:216` 一格）
- Create（1）：`AT/rules_top_test.go`
- 生成（至多 6）：`api/dist/openapi.yaml`、`web/packages/api-client/src/schema.gen.ts`、`MOD/{identity,asset,issue,webhook}/adapter/http/gen/server.gen.go`（只多注释；没变的不算）

**Interfaces：**
- Produces：`ruleCheck.topLevel()`；`make lint-api`；`gen-check-web` 带 lint。

- [ ] **Step 1 RED**：`rules_top_test.go` 的 `topLevel` 与它的反例、`rules_cases_test.go:216` 改为违规（记“改已有测试”）；`t5-red-top`、`t5-red-outbound`（`go test -count=1 ./internal/platform/httpserver/apitest/...`：根没有两项、出站规则还许不写）；`api/redocly.yaml` 先配好规则（spec §2.5 的表），`t5-red-lint`（`make lint-api` 之前先 `make gen-web`；命中 `no-empty-servers` 1、`operation-description` 27、`parameter-description` 21）。
- [ ] **Step 2 改**：根的两项（R1）；48 处说明与 `WebhookURL` 一句；出站规则与 `security` 的说明；`Makefile`；README；`make gen`（`t5-gen`）。
- [ ] **Step 3 GREEN**：`t5-lint`（`make lint-api`，0 个问题）；`t5-apitest`（`go test -count=1 ./internal/platform/httpserver/apitest/...`）；`t5-make-wiring`（`sh -c 'make -n gen-check-web | grep -q "redocly lint api/dist/openapi.yaml"'`）；`t5-gen-comments-only`（`L/t5-gen-comments.py`：`git diff -U0` 里 `*.gen.go` 与 `schema.gen.ts` 改动的行去掉注释行之后为空）；`t5-build`（`sh -c 'cd server && go build ./... && go vet ./internal/modules/...'`）；`t5-archtest`；`t5-contract-boot`（`go test -p=1 -count=1 -run 'PublicOperationsAre|APIRoutesAre|NeedATokenAnswer401|ProblemResponseDeclares|ParametersThatDoNotBind|BodiesThatBreak' ./internal/bootstrap`）；`t5-lint-web`（`make lint-web`）。
- [ ] **Step 4 变异**：`t5-mut-servers`、`-security-top`、`-param-desc`、`-op-desc`（命令 `sh -c 'make lint-api; a=$?; cd server && go test -count=1 -run "AuthoringRules|TopLevel" ./internal/platform/httpserver/apitest; b=$?; test $a -eq 0 -a $b -eq 0'`，各写明哪一半失败）、`-mime`（`make lint-api`）、`-outbound-security`（apitest）、`-lint-wiring`（`t5-make-wiring` 的命令）。
- [ ] **Step 5**：`t5-lint-go`；提交 `feat(M8/P3): 契约的根补 servers（相对的 /）与顶层 security（默认 bearer，逐操作的写法照旧）；webhooks: 的项必写 security: []；redocly lint 以 all 起、逐条关掉与 nerve 惯例冲突的并写明理由，补 27 个操作与 21 个参数的说明，进 make gen-check-web；WebhookURL 说明主机名的 _ 与 --（P2b 第 13 条）`；之后 `t5-gen-check`（`make gen-check`）。

### T6 `openapi.json` 的生成与 `platform/apidoc`（spec §2.6）

**Files**（5 个）：
- Modify：`Makefile`（`GEN_WEB_OUT`、`gen-web` 的转换一行与 `##` 说明）、`README.md`（“接口与代码生成”一句）
- Create：`AD/openapi.json`（生成）、`AD/embed.go`、`AD/apidoc_test.go`

**Interfaces：**
- Produces：`apidoc.OpenAPI() []byte`（交拷贝）。

- [ ] **Step 1 RED**：`apidoc_test.go`（spec §2.6 的格，含“嵌入的就是打包的契约”）；`t6-red`（`go test -count=1 ./internal/platform/apidoc/...`：包不存在或没有 `openapi.json`）。
- [ ] **Step 2 改**：`Makefile`、`embed.go`、`make gen-web`（`t6-gen`）、README。
- [ ] **Step 3 GREEN**：`t6-apidoc`；`t6-gen-twice`（`sh -c 'make gen-web && cp server/internal/platform/apidoc/openapi.json <台账>/t6-first.json && make gen-web && cmp server/internal/platform/apidoc/openapi.json <台账>/t6-first.json'`）；`t6-json-equals-dist`（`python3 L/t6-json-equals-dist.py`：以 `json` 读 `openapi.json`、以本机已有的 PyYAML 读 dist，比对象相等；与 `AD` 的 kin 一格互为旁证，台账脚本不入库）；`t6-make-wiring`（`sh -c 'make -n gen-web | grep -q "apidoc/openapi.json" && make -p -n gen-check-web | grep "^GEN_WEB_OUT" | grep -q "apidoc/openapi.json"'`）；`t6-archtest`；`t6-build`。
- [ ] **Step 4 变异**：`t6-mut-hand-edit`（`server/internal/platform/apidoc/openapi.json` 里一个说明的文字，命令 `go test -count=1 ./internal/platform/apidoc/...`）、`-shared`（`embed.go`）、`-not-listed`（`Makefile`，命令同 `t6-make-wiring`）。
- [ ] **Step 5**：`t6-lint-go`；提交 `feat(M8/P3): make gen-web 把打包后的契约转成 server/internal/platform/apidoc/openapi.json（redocly，两空格缩进，与 dist 同源同义，两次逐字节相同），入库、gen-check-web 守、go:embed；apidoc.OpenAPI 交拷贝，Go 的格以 kin 的载入器核嵌入的就是打包的契约`；之后 `t6-gen-check`。

### T7 `GET /api/v0/openapi.json`（spec §2.7）

**Files**（至多 16 个）：
- Modify（5）：`api/modules/instance.yaml`、`api/openapi.yaml`（`paths` 一行）、`IN/module.go`（`Deps.APIDocument`、`New` 判空）、`IN/adapter/http/handler.go`（`UseCases.GetAPIDocument`、`PublicOperations`）、`BS/app_serve.go`（`route` 的 `APIDocument: apidoc.OpenAPI()`）
- Create（6）：`IN/app/get_api_document.go`、`get_api_document_test.go`；`IN/adapter/http/api_document.go`、`api_document_test.go`；`IN/module_test.go`；`BS/api_document_test.go`
- 生成（至多 5）：`IN/adapter/http/gen/server.gen.go`、`bodyshape.gen.go`（没变的不算）、`api/dist/openapi.yaml`、`schema.gen.ts`、`AD/openapi.json`

**Interfaces：**
- Consumes：`apidoc.OpenAPI()`（T6）。
- Produces：`app.NewGetAPIDocument(body []byte) *app.GetAPIDocument`、`Execute() Document{Body []byte; ETag string}`；处理器的 `GetOpenAPIDocument`；`instance.Deps.APIDocument []byte`。

- [ ] **Step 1 RED**：用例、处理器、模块与接线一级的格（spec §2.7）；`t7-red-app`、`t7-red-http`（`go test -count=1 ./internal/modules/instance/...`：类型与方法不存在）、`t7-red-boot`（`go test -p=1 -count=1 -run 'ServesTheAPIDocument' ./internal/bootstrap`：404）。
- [ ] **Step 2 改**：契约、`make gen`（`t7-gen`）、用例、处理器、模块、`route`。
- [ ] **Step 3 GREEN**：`t7-instance`（`go test -count=1 ./internal/modules/instance/...`）；`t7-boot`（`go test -p=1 -count=1 -v -run 'ServesTheAPIDocument|ServesTheInstance|PublicOperationsAre|APIRoutesAre|NeedATokenAnswer401|ProblemResponseDeclares|ParametersThatDoNotBind|PermissionMatrixCovers|SecurityHeaders|OnlyPagesHave|OnlyAPIResponses' ./internal/bootstrap`）；`t7-apitest`；`t7-apidoc`；`t7-archtest`；`t7-lint-api`（`make lint-api`：新操作的说明、头参数的说明都在）；`t7-lint-web`。
- [ ] **Step 4 变异**：`t7-mut-etag-const`、`-reencode`、`-ignore-inm`、`-strong-only`、`-cache`、`-not-public`、`-wiring-bytes`、`-empty-doc`（命令照各自的格：模块包或 `-run 'ServesTheAPIDocument|PublicOperationsAre'`）。
- [ ] **Step 5**：`t7-lint-go`；提交 `feat(M8/P3): GET /api/v0/openapi.json——instance 的公开操作，字节由 bootstrap 从 platform/apidoc 交来、原样写出、不压缩；ETag 是字节的 SHA-256，If-None-Match（弱比较、*、列表）对上答 304；Cache-Control 照 /api/ 的规矩是 no-store`；之后 `t7-gen-check`。

### T8 契约测试不写默认值与字符串默认的格（spec §2.8）

**Files**（3 个）：
- Modify：`AT/apitest.go`（`validateRequest` 的 `Options`）
- Create：`AT/apitest_defaults_test.go`；`BS/contract_defaults_filters_test.go`

**Interfaces：**
- Produces：`stringDefaultCases`（`BS`，包级的表：一行一个（operationId，参数，默认值），子测试按行取自己的准备与断言，取不到即失败；T9 的守卫读它）。

- [ ] **Step 1 RED**：`apitest_defaults_test.go` 两格；`contract_defaults_filters_test.go` 的两个顶层测试（spec §2.8 的 T8 一段；每格先以 `newRequest` 建请求、经 `CheckRequest`、再发给应用，断言请求里没有那个参数，再断言回答；对照两次）；`t8-red-apitest`（`RawQuery` 被写进 `limit=50`）、`t8-red-boot`（`go test -p=1 -count=1 -run 'WithoutSubIssueOrArchived|WithoutTabArchivedOrSnoozed' ./internal/bootstrap`：请求里有 `sub_issue=true` 等）。
- [ ] **Step 2 改**：`SkipSettingDefaults: true`（一行注释引 M7-M8-06.1 与 spec R10）。
- [ ] **Step 3 GREEN**：`t8-apitest`；`t8-boot`（同 RED 的命令加 `-v`；墙钟进台账）；`t8-scan`（`go test -p=1 -count=1 -run 'Issue.*List|ListIssues|Notification|Search|Intake|Draft|Webhook.*Deliver|ApiCalls|ApiTokens|Activit|DescriptionVersion|Comment|Attachment' ./internal/bootstrap`，以及 `go test -count=1 ./internal/modules/...`——经 `CheckRequest` 的模块处理器测试）。红了：照“回归的边界”判是依赖写回的测试还是没兑现的默认，后者照 RED/GREEN 修，修法改变客户端看得到的回答即停下报告主控。
- [ ] **Step 4 变异**：`t8-mut-write-defaults`（命令：apitest 包与 `t8-boot`）、`-sub-issue`、`-archived`、`-tab`、`-notif-archived`、`-snoozed`（`t8-boot` 的命令）。
- [ ] **Step 5**：`t8-lint-go`；提交 `test(M8/P3): 契约测试不再把契约的默认值写回请求（SkipSettingDefaults，M7-M8-06.1）；工作项三个列表的 sub_issue、archived 与通知的 tab、archived、snoozed 省略时各走服务端的默认，各带显式默认与非默认的对照`。

### T9 `limit` 的 17 格与目录守卫（spec §2.8）

**Files**（4 个）：
- Modify：`AT/operations.go`（`Operation.Defaults()`）
- Create：`AT/operations_defaults_test.go`；`BS/contract_defaults_limit_test.go`；`BS/contract_defaults_catalog_test.go`

**Interfaces：**
- Consumes：`stringDefaultCases`（T8）。
- Produces：`apitest.Default{In, Name string; Value any}`、`(Operation) Defaults() []Default`；`limitDefaultCases`（包级的表）。

- [ ] **Step 1 写**：`Defaults()` 与它的格（`operations_defaults_test.go`：真契约上 `listIssues` 的三个、一个没有默认的操作为空）；`TestListsWithoutALimitAnswerAPageOfFifty`（一个世界，种法照 spec §2.8 的 T9 一段，哪些用 SQL 写台账并在测试的说明里写明绕过了什么；每个操作一个子测试：请求里没有 `limit`、50 行、非空的 `next_cursor`）；`TestEveryContractDefaultHasAServerCase`（契约的全部（操作，参数，默认）与两张表的并相等）。`t9-apitest`；`t9-boot`（`go test -p=1 -count=1 -v -run 'WithoutALimit|EveryContractDefault' ./internal/bootstrap`）；`t9-repeat`（同一命令 `-count=3`，全过；墙钟进台账）。
- [ ] **Step 2 变异**：`t9-mut-page-default`、`-one-limit`、`-write-defaults`、`-catalog-drop`、`-dist-default`、`-defaults-in`。
- [ ] **Step 3 落路与余量**：`t9-go-list`（顶层名 = `t4-go-list` + 6：T2 的 1 个、T7 的 1 个、T8 的 2 个、T9 的 2 个）；`t9-calls-json`；`L/t9-buckets.md`（六个新名字与 `TestExpireLogsGoOnPastAModulesError` 的两个新子格的桶与路，对 spec §2.12）；`t9-margin`（`python3 L/t12-margin.py L/t4-calls-json.log L/t9-calls-json.log`）：任一路过八成即停下报告主控。
- [ ] **Step 4**：`t9-lint-go`；提交 `test(M8/P3): 17 个列表省略 limit 各答 50 行与下一页的游标；apitest 的 Operation 交出契约的默认值，目录守卫要契约里每个带默认值的参数都有一格（M7-M8-06.1）`。

### 本机三路（主控，T9 之后、T10 之前）

- [ ] 全量 Go 在本机跑一次：`python3 L/run-check.py mid-test-shard<k> make test-shard SHARD=<k> SHARDS=3`（k = 0、1、2，逐个，一套容器）；台账记三路 bootstrap 的秒数（以 `/usr/bin/grep -H` 逐个文件读），与 `cp0-test-shard*` 并列（经 `CheckRequest` 的旧测试从此不带默认值地发请求，这一次是它们的全量证据）；`mid-margin`（以 `cp0` 与 `mid` 的三路之差当增量，手算一次 spec §2.12 的两种算法），过八成即报告。红了先查根因，派修复，不重跑了事。

### T10 `/api-docs` 页与帮助菜单（spec §2.9；照 T3 的裁定）

**Files**（12–14 个，照渲染器）：
- Modify（9）：`WEB/app/routes/core.ts`；`WEB/package.json`；`pnpm-workspace.yaml`（`catalog` 一行）；`pnpm-lock.yaml`；`WEB/core/components/workspace/sidebar/help-section/root.tsx`；`web/packages/i18n/src/locales/en/common.json`、`zh-CN/common.json`；`server/internal/modules/workspace/domain/reserved_slugs.txt`、`reserved_test.go`（`:82-90` 的名单）
- Create（3–5）：`WEB/app/(all)/api-docs/page.tsx`、`page.test.tsx`；`help-section/root.test.tsx`；照渲染器：懒加载的渲染器模块（如 `WEB/app/(all)/api-docs/renderer.tsx`）、web component 的 JSX 声明（如 `WEB/app/(all)/api-docs/renderer.d.ts`）

**Interfaces：**
- Consumes：T3 的 Ruling；`paths`（`@nerve/api-client` 的生成类型，T7 之后有 `"/api/v0/openapi.json"`）。

- [ ] **Step 1 RED**：`root.test.tsx`、`page.test.tsx`；`reserved_test.go` 的名单加 `api-docs`（记“改已有测试”）；`t10-red-web`（`pnpm --filter web exec vitest run core/components/workspace/sidebar/help-section app/\(all\)/api-docs`：模块或菜单项不存在）、`t10-red-reserved`（`go test -count=1 ./internal/modules/workspace/domain`）。
- [ ] **Step 2 改**：`pnpm-workspace.yaml` 的 `catalog` 与 `pnpm --filter web add <包>@catalog:`（`t10-install`；锁文件只多渲染器与它的依赖，`t10-lock-diff` 记 `git diff --stat pnpm-lock.yaml` 与新增的包名）；路由、页面、渲染器模块、菜单、两种语言的键、保留名单；`pnpm --filter web exec react-router typegen`。
- [ ] **Step 3 GREEN**：`t10-test-web`（`make test-web`）；`t10-reserved`；`t10-lint-web`（`make lint-web`：关键词、翻译键、类型、oxlint 的上限 14 不变、格式）；`t10-knip`（`make knip`）；`t10-build-web`（`make build-web`）与 `t10-chunks`（`python3 L/t4-chunks.py …`，对 `t4-chunks`：登录页加载的块逐字节不变、多出的只是文档页的块；gzip −9 之和进台账）；`t10-licenses`（`pnpm licenses list --prod --filter web --json` 与 T3 的差相同）；`t10-keywords`。
- [ ] **Step 4 变异**：`t10-mut-menu-href`、`-new-tab`、`-try-it`（`pnpm --filter web exec vitest run …`）、`-reserved`（`sh -c 'pnpm --filter web exec vitest run app/routes/navigation.test.ts; a=$?; cd server && go test -count=1 ./internal/modules/workspace/domain; b=$?; test $a -eq 0 -a $b -eq 0'`）。
- [ ] **Step 5**：提交 `feat(M8/P3): 网页的 /api-docs——在 app 壳之内、登录的包装层之外，渲染器 <包>@<版本> 单独成块（试用关着，文档从同源的 /api/v0/openapi.json 取，不带令牌）；帮助菜单加“API 文档”（新标签页）；api-docs 进工作区地址的保留名单`；之后 `t10-web-files`（`sh -c 'git diff --name-only 18466e0828ec1d4d3a533d00831917d95d1c4c22 -- web/ | sort > .superpowers/sdd/M8-P3b-api-docs/t10-web-files.txt'`，核其中恰是本 Task 列的 `web/` 文件加 `schema.gen.ts`，写台账；快核的 `web-scope` 以它为准）。

### T11 K11 的 e2e 与 `m8-pages`（spec §2.10）

**Files**（3 个）：
- Create：`e2e/stories/apidocs/k11-api-docs.spec.ts`、`e2e/playwright.m8-pages.config.ts`
- Modify：`e2e/package.json`（`test:m8-pages` 一行）

- [ ] **Step 1 写**：两条故事（spec §2.10；`watchPage` 在第一次导航之前，`requestsElsewhere`、`cspViolations`、`expectQuietConsole` 不放宽；定位法照 T3 的 Ruling；大小写进附件）；配置与脚本；`L/pages.txt` 起草时已写 `m8-pages`（`final.sh` 从此能找到它的配置）。`t11-build`（`make build`）；`t11-e2e`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test stories/apidocs --project=chromium'`）；`t11-m8-pages-cf`（`sh -c 'cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test --config=playwright.m8-pages.config.ts --project=chromium --project=firefox'`）、`t11-m8-pages-webkit`（`--project=webkit --workers=2`）；`t11-default-list`（611）；`t11-m8-pages-list`（每个引擎 1 条）；`t11-lint-web`（e2e 的类型与 lint）。
- [ ] **Step 2 变异**：`t11-mut-third-party`、`-inline-script`、`-store-token`、`-auth-wrapper`、`-bloat`（命令 `sh -c 'make build && cd e2e && NERVE_VERSION=0.1.0-dev pnpm exec playwright test stories/apidocs --project=chromium --grep "K11 \(page\)"'`）、`-api-bytes`（同上，`--grep "K11 \(API\)"`）。每条之后 `make build` 回到入库的代码之前，确认 `restored=yes` 再下一条。
- [ ] **Step 3 余量**：`t11-calls-json`（同 `t9-calls-json`；T10、T11 没有新的 Go 测试，增量应为 0，作核）；e2e 两条的墙钟进台账，按两片算 spec §2.12 的 e2e 余量。
- [ ] **Step 4**：提交 `test(M8/P3): K11 的 e2e——K11 (API) 不登录取 openapi.json（与仓库里的逐字节相同、ETag 与 304、no-store）；K11 (page) 未登录开 /api-docs（webui 的 CSP 之下 0 违规、没有第三方请求、全部操作与 webhooks: 的负载、键盘、浏览器存储为空、块的大小）与从帮助菜单打开；playwright.m8-pages.config.ts 三个引擎`。

### 分支 CI 1（主控，T11 之后）

- [ ] 推送准确的 HEAD（`git rev-parse`），`sh L/wait-run.sh codex/m8-p3b <全 SHA>`；`ci1-fetch`（`L/ci-fetch.sh ci1`）。核：七个作业全绿；三路的“……中的 n 个”之和等于 `t9-go-list` 的数；新测试在 `-v` 日志里的墙钟与所在的路；web (1) 的 “Generated code” 一步里有 lint 的输出；e2e 的 611。`SR` §5 记这一行。红了先查根因；任一作业越过期限的八成先报告。

### T12 文档、检查点 1 与分支 CI 2（Step 1–3 实现代理，Step 4–5 主控）

**Files**（8 个）：
- Modify：`README.md`（“前端”的文档页一条、“部署”的 `openapi.json` 一句）；`docs/v0/plane-diff.md`（三·接口差异一行）；`docs/v0/frontend-changes.md`（§3.1 一行）；`H0`、`H2`（§4）、`H7`（-06）的处理结果；`D`（`:522`，与实施不符的别处照实行内改）；`SR` §1–§8

- [ ] **Step 1 余量**：`t12-margin`（以 `t4-calls-json` 与 `t11-calls-json` 跑 `L/t12-margin.py`；与 `mid-…` 的实测并列）。
- [ ] **Step 2 文档**：spec §2.11 的各处；`SR` §1–§8（§3 各 Task 的 `Ruling:`，§4 的证据——渲染器的表、lint 的前后、默认值的 24 格、块的大小与许可证，§6 新测试的落路与余量，§7 照 spec §5）；`D` 仍 770 行（`t12-design-lines`）。
- [ ] **Step 3 检查与提交**：`t12-doc-links`、`t12-keywords`；提交 `docs(M8/P3): P3b 的阶段记录、差异清单（接口文档）、前端改动清单与 README（文档页、openapi.json）；P3-1、M2-4 与 M7-M8-06.1 的处理结果；设计 §14 的 P3b 一行`。
- [ ] **Step 4 检查点 1**：`sh L/final.sh cp1`（七项门禁，再 `m8-pages` 在 chromium 与 firefox、webkit 单独 `--workers=2`）；`bash L/cp1-quick.sh cp1`（七张收据）。
- [ ] **Step 5 分支 CI 2**：推送准确的 HEAD，`wait-run.sh`，`L/ci-fetch.sh ci2`；与 `cp1-…` 的数相符；`SR` §5 加这一行，与分支 CI 1 比；以实测重算 spec §2.12 的余量，任一路过八成照 spec §7 报告。

## 之后：整审、修复与集成（主控）

1. 一次只读的整分支 deep-review（`fable`），重点是 Review Focus 与“性质与变异”，另请它对着 oapi-codegen 生成的严格服务器重核 R5 的原字节（自写的回答类型与生成的 304 类型、`ResponseErrorHandlerFunc` 的路）、对着 kin-openapi 的 `openapi3filter` 重核 R10（`SkipSettingDefaults` 之后请求与体都不变），以及文档页的块与渲染器带进的依赖（许可证、是否在运行时取远端的东西）；原文在 `L/review-whole-branch.md`，结论进 `SR` §9；同时跑 `sh L/gates.sh rv-gate`（HEAD 与检查点 1 不同时）。
2. 修复轮：Critical/Important 各有 RED/GREEN；Minor 记台账、主控裁定；之后一次限定复审。
3. 终检：`final.sh fin` 与 `bash L/cp1-quick.sh fin`；最终分支 CI（照 T12 Step 5）；`git merge --no-ff codex/m8-p3b`（主目录在 main），推送后 `git ls-remote` 核；main CI 照实核（不以分支 CI 代替），各作业按映像记进 `SR` §9。
4. 归档 `archive.py create`/`verify` 到 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P3b-integration-<日期>`；删 worktree 与本地分支，远端分支核过已含于 main 之后删；设计 §14 的 P3b 一行与 `SR` §9 合并之后的几项由下一段（P4）的 T1 回填。

**超限时的拆法**：现在 12 个 Task（T1 5、T2 9、T3 0、T4 0、T5 至多 18、T6 5、T7 至多 16、T8 3、T9 4、T10 12–14、T11 3、T12 8，都在 50 个的停线之内）。T5 若一次做不完，拆成 T5a（根、写作规则、出站）与 T5b（lint 的规则、说明与 `make`），到 13；T7 若一次做不完，拆成 T7a（用例、处理器、契约与生成物）与 T7b（模块的 `Deps` 与接线一级），到 14；T9 若种数据过大，拆成 T9a（目录守卫与 `Defaults()`）与 T9b（17 格），到 15。别的 Task 过 50 个文件或要拆，停下报告主控；拆到 16 以上照 spec §7 的“P3b-1（T1–T9）、P3b-2（T10–T12）”由主控定。T3 都不过而改自写页面时，T10 的 Files 与 Steps 由主控照 spec §2.3 改写，Task 数不变。
