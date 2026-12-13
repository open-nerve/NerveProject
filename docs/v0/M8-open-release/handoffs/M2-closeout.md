---
status: open
from: M2/closeout
to: M8
created: 2026-09-28
---

# M2 交给 M8：接口调用日志、性能和内存的实测、部署、接口文档页

下面这些来自 [M2 设计](../../M2-auth/M2-design.md) 13.2 给 M8 的一行和"M3 及以后有 stores 的 M"一行中 M8 的部分；M0-P2、M0-P6 两份交接剩下的各一项（第 1、5 节）；以及收尾在 13.2 之外找到的几项：M2 设计 §16 中写明"M8 实测"的四项（第 2 节），River 在数据库恢复之后的重新启动（第 3 节）。

## 1. 接口调用日志挂在限流之后

- **做什么**：接口调用日志（总体设计 9.2 的 M8；差异清单第四节：记录所有写请求，不区分令牌类型，存储前去掉敏感请求头）作为按路由的中间件，挂在限流之后（M2 设计 3.6，总体设计 6.4）。
- **代码在哪**：`server/internal/platform/httpserver/api.go:121` 的 `Middlewares` 按顺序组装按路由的中间件；`httpserver.RequestID(ctx)`（`server/internal/platform/httpserver/middleware.go:62`）已导出，日志可以带上请求 ID。
- **M2 做了什么**：认证（P1）、失败闸门和限流（P2）都挂好了；这一项是 [M0-P2 交接](../../M2-auth/handoffs/M0-P2-platform-notes.md)第 2 条剩下的最后一件。
- **关闭条件**：中间件在限流之后，`API.Middlewares` 的顺序测试核对；被限流、认证失败的请求在它之前就结束、不进日志，M8 设计写明这与差异清单的"记录所有写请求"怎样对上。
- **处理结果（M8/P3a）：** 接口调用日志挂在限流之后、请求体结构检查之前：`server/internal/platform/httpserver/api.go` 的 `inOrder` 是 requestMeta → deadline → bodyLimit → authenticate → rateLimit → **recordCall** → bodyshape，`Middlewares` 的注释图随之（M8/P3a 的 T6，`c6f30f22`）；平台只交它自己知道的各项（`httpserver.Call`：方法、路由模式、转义后的路径、状态、耗时、IP、UA、请求 id，没有放体与头的字段），记不记由新模块 `audit` 定（只记有执行者的写），`bootstrap` 把它接进 `APIConfig.Calls`（T8，`56d14a55`）。顺序以行为核对：`httpserver/calls_test.go` 的 `TestTheCallLogSeesWhatPassesTheRateLimit`（没有令牌的 401、认证失败闸门的 429、平台限流的 429 都不交，请求体结构检查的 400 交），每个位置一个变异（`t6-mut-before-auth`、`-before-ratelimit`、`-after-bodyshape`，都红）；接线一级在真实的应用上再核一次（`bootstrap/call_log_test.go` 的 `TestTheCallLogSkipsWhatItCannotSee` 与 `TestAPICallsOfSessionsAndTokensAreLogged`，负例按各个请求自己的 `X-Request-Id` 断言，变异 `t9-mut-before-ratelimit`、`t9-mut-after-bodyshape`、`t9-mut-skip-429`，T9，`7e48f354`）。准确的说法（[P3a spec](../specs/P3a-api-call-log.md) R2）：在认证或平台限流处结束的 401 与 429 看不到；处理器自己答的 401（请求中途凭据失效）与模块自己的限流答的 429（改密码）在挂点之内，照记；另外看不到的是路径参数格式错的 400、未知的 `/api/` 路径、原始文件传输与没有执行者的公开写。与差异清单怎样对上：[差异清单](../../plane-diff.md)四·行为的“接口调用日志”一行改为“记会话与 PAT 的每个通过认证的写”，看不到的几类照上面写；公开写不记是对总体设计 §6.6“记录所有写请求”的偏离，写在 [M8 设计](../M8-design.md) 3.8（已告知负责人）。证据见 [P3a 阶段记录](../reviews/P3a-api-call-log-review.md) §4.3、§4.6。本条关闭。

## 2. 性能和内存的实测

M8 做 Go 进程的内存实测（总体设计 9.2：空闲时低于 50 MB）时，一并测下面几项。它们都是 M2 设计 §16 的应对里写明"M8 实测"的风险：

- **argon2 的内存**：并发上限 4 个（约 76 MiB，M2 设计 3.8）下的峰值。
- **argon2 的 CPU**：生产参数下登录、注册、修改密码的耗时；持续集成没有测过（测试环境用 m = 64 KiB、t = 1，M2/P1 评审第 7 节）。
- **常见密码名单的内存**：`server/internal/modules/identity/domain/common_passwords.txt`（33,904 行、278,161 字节）加载之后占用的内存。
- **失败闸门的并发**：认证之前的失败闸门按 IP 计数，先预留、后退回；同一个出口 IP 后同时在认证中的请求不能超过桶里当时剩下的单位（M2 设计 3.10）。实测同一 IP 的并发，看有效的调用方会不会得到 429。
- **请求体结构检查的开销**：请求体被解析三遍（codex-fixes 加了歧义扫描：歧义扫描、按表检查、生成代码解码，上限 1 MiB）。`bodyshape` 的 `TestCheckCostsAboutTheBody` 守住已知最坏的几种请求体的内存，整程序测试 `TestTheAnswerToABrokenBodyStaysSmall` 守住 400 回答的大小：报出的路径最长 256 字节，最多 16 个问题（M2 设计 3.11）。codex-fixes 的最终评审找到的三种约 1 MiB 的请求体，在路径截短之前让匿名的登录接口回答约 100 MB，`Check` 分配 18–99 MB；截短之后回答约 1.7 KB，`Check` 分配 1.4–2.0 MiB。M8 实测常见请求体的耗时。
- **每个带令牌的请求多一次数据库查询**：访问令牌查它的会话行，PAT 查它的哈希（M2 设计 6.4、§16）。
- **与负责人的事项的关系**：调高 argon2 参数之后，登录耗时能区分休眠的账户和不存在的邮箱，是否加缓解由负责人以后决定，记在[总体设计第 10 节](../../v0-design.md)。它不是 M8 的任务；M8 的 argon2 数字供负责人参考。
- **关闭条件**：M8 的 review 有每一项的数字、测法和结论；超出预期的写明处理（调参、改默认值，或登记风险）。

## 3. 部署

- **镜像设 `NERVE_ENV=prod`**（M2 设计决策点 2 的缓解，6.1）：不设时 nerve 按 dev 的默认值运行，注册开放，签名密钥是临时的（README"部署"一节的第一条）。
- **容器的停止宽限期**：默认配置下停机最坏约 41 秒（HTTP 20、调用日志 5、任务 10+1、连接池 5；M2/P3b spec 第 3 节第 7 条，调用日志 5，M8/P3a），超过 Docker 默认的 10 秒。部署文件要设 `stop_grace_period`（或调小这几个期限），否则进程在收尾中被 SIGKILL。
- **数据库恢复之后 River 能重新启动**：M2 只读过代码（M2/P3b spec 附录 A 的 E1）并用假客户端测了重试；真实的客户端只测了"数据库不可达时启动失败、`Stop` 立即结束重试"（M2/P3b 评审第 7 节）。部署核对中停一次数据库、再恢复，看定时任务恢复运行（清理任务的日志，或 `river_job` 的新行）。
- **迁移和服务分用两个数据库角色**（M2 codex-fixes，M2 设计 6.1）：部署文件这样做时，每次 `nerve migrate up` 之后以表的所有者执行 `deploy/runtime-grants.sql`（README"部署"的"迁移"一条）。部署核对在这样的环境里看：`/readyz` 200；清理任务的日志，或 `river_job` 里 `identity.cleanup_expired_sessions` 的 `completed` 行；以服务角色执行一次 `REINDEX INDEX CONCURRENTLY river_job_pkey` 成功（River 每天 00:00 UTC 的索引重建要 `MAINTAIN`）；日志里没有 `permission denied`。自动化的证明是 `server/internal/bootstrap/runtime_role_test.go`。
- **关闭条件**：镜像的环境里有 `NERVE_ENV=prod`；部署文件的停止宽限期不短于停机的最坏时间（或写明调小了哪些期限）；数据库重启的核对结果写进 M8 的 review；分用两个角色的部署按 `deploy/runtime-grants.sql` 授权，核对结果写进 M8 的 review。
- **处理结果（M8/P7b）：** 四项都有了着落。镜像的 `ENV NERVE_ENV=prod` 与示例 compose 的 `stop_grace_period: 45s`（停机最坏约 41 秒）是 M8/P7a 做的（`deploy/Dockerfile`、`deploy/compose.yaml`，P7a 的 T8、T9，`54449b2f`、`0971aa11`；检查运行的冒烟每次核 `image: ok env: NERVE_ENV=prod`）；README“部署”的“安装（示例 compose）”第 6 步让部署者在启动日志的 `configuration loaded` 里核 `env` 是 `prod`，K14 (API) 照它执行（M8/P7b 的 T6，`cff6e51d`）。数据库重启与两个角色是演练的“部署核对”（`e2e/drills/deployment-checks.spec.ts`，`test:release-drill`，T8，`25d5540b`）：照 compose 的 Postgres（`postgres:18.7` 按摘要、`C.UTF-8`）建 `nerve`（库的所有者，不是超级用户）、`nerve_runtime`、`nerve_app`，以 `nerve` `migrate up` 再执行 `deploy/runtime-grants.sql`，`serve` 以 `nerve_app` 连：`/readyz` 200、`identity.cleanup_expired_sessions` 有 `completed` 的行、`REINDEX INDEX CONCURRENTLY river_job_pkey` 以 `nerve_app` 成功、日志里没有 `permission denied`。数据库恢复之后 River 重新启动，两条路都有了证据（P7b 的修复轮 A，整分支审查的 I2）：① River 已经起好、库在它下面停 20 秒（过了 River 的领导租约 15 秒）：`docker stop` 库 → `/readyz` 503 → `docker start` → 200，River 的领导在库起来之后重新当选（`river_leader.elected_at` 晚于库起来的时刻），库起来之后 30 秒内至少两行完成的清理，nerve 一直没有退出；② M2 只读过代码的那一条（M2/P3b spec 附录 A 的 E1）——库停着时起 nerve：日志里 `jobs did not start; trying again`（River 的 `Start` 连不上库而失败，runner 隔 1 秒再试），`docker start` 库 → `/readyz` 200，库起来之后建的清理有一行完成，日志在重试之后有 `jobs started`，nerve 没有退出。时刻都取库的钟。去掉 `river_job` 的 `MAINTAIN`、去掉 `goose_db_version` 的 `SELECT`、把清理的间隔改 `1h`、把 runner 的重试改成只试一次（`server/internal/platform/jobs/jobs.go`，只在本机）四个变异各红在自己那一句。原件是 `NERVE_DRILL_EVIDENCE` 下的 `deployment-checks.json`（本机在 P7b 台账的 `fxa-evidence/`（修复轮 A）与 `fxb-evidence/`（修复轮 B，最后一次）；River 在两次停库里的日志与各个时刻见 [P7b 阶段记录](../reviews/P7b-deploy-review.md) §4.6）。演练跑的是本机 darwin 的 `bin/nerve`，P8 在 Linux runner 上以发布的程序再跑一次（负责人 2026-12-13 的硬条件）。本节关闭。

## 4. 对外接口文档页不从 CDN 加载脚本

- **做什么**：对外接口文档页的脚本和样式从本站提供，不从 CDN 加载（M2 设计 8.3：自托管的 Nerve 在没有外网时也能用，不把使用情况告诉第三方）。同一个页面的其他事项见 [M0-P3 的交接](M0-P3-public-api-docs.md)。
- **关闭条件**：文档页不请求第三方的来源；页面带 CSP 时没有违规。
- **处理结果（M8/P3b）：** 文档页 `/api-docs` 的渲染器 RapiDoc 15.0.0 从 npm 打进构建（`catalog` 钉准确版本），只在这一页懒加载，脚本、样式与字体都不从 CDN 取（M8/P3b 的 T10，`e49da734`）；它是在三个引擎里以八条出口条件、构建块的静态扫描与两层许可证选出的（T3，[P3b 阶段记录](../reviews/P3b-api-docs-review.md) §4.2）。证据是 K11 (page)（T11，`0a663ce3`）：默认配置（chromium）与 `m8-pages` 的 chromium、firefox、webkit 里，带 `webui` 的 CSP 时违规 0、到别的来源的请求 0、本机计数服务收到 0，未登录时接口请求恰 `GET /api/v0/instance` 与 `GET /api/v0/openapi.json` 各一次。离页之后（`visibilitychange`、`pagehide`、再 6 秒）的一段照 T3 的正对照写：firefox 与 webkit 的 context 监听看得见 `pagehide` 里发的请求，那一段照断言核了；chromium 的看不见（同源的 beacon 与 keepalive 都到了 nerve，监听记 0），那里只是负例的等待，防线是 CSP（`connect-src 'self'` 在 `pagehide` 里照样挡跨源）与构建块的静态扫描（文档页多出的块里 22 个地址与主机名的字面量，0 个会被请求的，`t10-static-scan`）。在 `pagehide` 里发同源请求的变异 `t11-mut-beacon` 在 firefox、webkit 失败、在 chromium 存活，与此一致。本节关闭。

## 5. e2e 的 `webhook.ts`（M0-P6 交接剩下的一项）

- **做什么**：本地的 Webhook 接收端，按 M0/P6 定下的 fixture 写法加 `e2e/fixtures/webhook.ts`：普通函数，再由 `e2e/fixtures/test.ts` 接成 Playwright fixture，全局准备也能直接调用普通函数（[M0-P6 的交接](../../M2-auth/handoffs/M0-P6-e2e-notes.md)"fixture 模式的延伸"）。
- **关闭条件**：`webhook.ts` 照这个写法加入，Webhook 的故事用它核对收到的负载和签名。
- **处理结果（M8/P2c）：** `e2e/fixtures/webhook.ts` 照这个写法加入（M8/P2c 的 T14，`18a51444`）：普通函数 `startWebhookReceiver()`（Node 的 `http` 听 `127.0.0.1:0`，记下每个请求的头与原始正文的字节，`answerNext` 给之后几次的回答状态，`received(n)` 等到至少 n 个、15 秒为限，`close()` 先断开全部连接）与 `verifyWebhookSignature(secret, header, body, now)`（`node:crypto`；头按逗号分成 `键=值`，恰一个 `t`、至少一个 `v1`、任一个对即过，`|now − t|` 超过 300 秒不过，先比长度再 `crypto.timingSafeEqual`），另导出 [P2c spec](../specs/P2c-webhook-delivery.md) §2.5 的测试向量 `webhookTestVector`；`e2e/fixtures/test.ts` 把接收端接成测试级的 fixture `webhookReceiver`（起、用、关）。Webhook 的故事 `e2e/stories/webhook/k2-webhook-delivery.spec.ts` 用它核负载与签名，三条 API 故事以 chromium 过（`t14-story`）：① 测试向量与 14 格的验签表，ping 收到 `webhook.ping`、以建时答的密钥验得过，记录接口与库里各一行；② 建、改、删一个工作项各收一次，三个签名都验得过，`data` 没有 `is_subscribed`、`sub_issues_count` 与邮箱，删除的 `data` 恰是 `{id, project_id}`；③ 接收端先答 500 再答 200：同一个投递 id 重新签名再来一次，记录两行。默认套件 605 → 608 条（`t14-list`）。验签恒真、接收端记重新序列化的正文、不比时刻三个变异各让故事红（`t14-mut-verify`、`-receiver`、`-skew`，另 6 个见 [P2c 阶段记录](../reviews/P2c-webhook-delivery-review.md) §4.8）；常量时间的比较测不出来，交整分支审查。本节关闭。

## 6. stores 按会话分代（规则在总体设计 7.7）

- **做什么**：Webhook 设置页和接口调用日志页的 stores（例如 `web/apps/web/core/store/workspace/webhook.store.ts`）、services 照 [总体设计 7.7](../../v0-design.md) 写。
- **关闭条件**：M8 领域没有模块级的带令牌 service 或客户端（`git grep -n -E '^(export )?const [A-Za-z]+ = new [A-Za-z]+Service\(' -- web/apps/web` 中没有 M8 的）；M8 新加的 SWR 键带 `loginId`。
- **处理结果（M8/P4）：** Webhook 设置页与接口调用日志页的 store、service 照 v0 7.7 写（M8/P4 的 T4–T6、T8）：`WebhooksService`（`web/apps/web/core/services/webhooks.service.ts`）与 `ApiCallService`（`api-call.service.ts`）在构造时收这一代会话的客户端，由 `core/store/workspace/index.ts`、`core/store/user/index.ts` 以这一代的 `api` 建，挂在 `workspaceRoot.webhooks`、`user.apiCalls`；旧的 `webhook.store.ts`、`webhook.service.ts` 与它们的基类 `APIService` 已删。读经 `Reconciled.fetch`（被超过的读、退役的一代的回答不写），写经 `oneAtATime`。接线一级由 `core/store/root.store.test.ts` 的一格守：换会话之后是新的两个 store、开始时没有旧值、以新会话的令牌读，旧的一代读答 `undefined`、写以 `SessionChangedError` 拒；变异 `t4-mut-shared-store`、`t8-mut-shared-store`（模块级的单例）各让它失败。关闭条件的两项：`t7-m2-6` 的式子滤到 webhook、api-call 为空（不经过滤只中 `core/hooks/use-timezone.tsx:12` 的 `timezoneService`，不是 M8 的，`t7-m2-6-unfiltered`）；本段新加的 SWR 键都经 `useSessionSWR`（键经 `sessionKey` 带 `loginId`）——`web-hooks/use-webhooks-fetch.ts` 的 `["WEBHOOKS", id, slug]`、`use-route-webhook.ts` 的 `["WEBHOOK", webhookId]`（这两处只在调用者是地址的工作区的管理员时有键）、`deliveries/deliveries-list.tsx` 的 `["WEBHOOK_DELIVERIES", webhookId]`（单个 Webhook 答“属于”之后才有键）、`api-call/call-list.tsx` 的 `["API_CALLS", filter]` 与 `["API_TOKENS"]`，本段改动的产品文件里从 `swr` 只有一处类型导入（`t7-session-keys`、T12 的 `t12-session-keys`）；根的 `.oxlintrc.json` 的 `swr` 限制加了这些取数的文件（`web-hooks`、`webhooks` 的页面与 `api-call` 三个目录，调用日志的 store、hook、页面），以后裸用 `useSWR` 即 `make lint-web` 失败，六个 lint 变异各被抓住。证据见 [P4 阶段记录](../reviews/P4-web-pages-review.md) §4.3、§4.6、§4.7。本节关闭。

来源：[M2 设计](../../M2-auth/M2-design.md) 13.2 中接收者含 M8 的各行和 §16；[M0-P2 的交接](../../M2-auth/handoffs/M0-P2-platform-notes.md)；[M0-P6 的交接](../../M2-auth/handoffs/M0-P6-e2e-notes.md)；[M2 收尾 spec](../../M2-auth/specs/closeout.md) 第 3 节。
