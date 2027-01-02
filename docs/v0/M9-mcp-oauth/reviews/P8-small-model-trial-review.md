# M9 收尾整改与自动化验收

[总设计](../M9-design.md) · [原始发现](M9-tool-guidance-review.md) · [P7 历史签收](P7-automated-acceptance-review.md) · [合并前复审及后续修复](P8-small-model-trial-review-r2.md)

负责人明确取消真机验证，改用自动化验收。本轮从 P7 的 `e6e0da2f6` 与后续引导修订起步。沿用授权、业务和数据隔离约束，不注册真实宿主，不读取封存题和用户凭证，不重置开发库。历史熟悉样本不计分。

## 1. OAuth 接入连续性

**定位**　旧环境已经清理。历史记录可证重新授权前后工具集合不同，17:41 UTC 前后尚有成功调用，17:46:18 宿主报未登录，未取得业务响应。两次宿主配置重载相隔 624 秒（17:36:08、17:46:32），重载时间不能当换码时间。缺失原同意选择、令牌到期时间、刷新交互和服务端拒绝记录，无法唯一归因到临时授权、刷新失败、撤权或客户端状态。不能把环境停止当作撤销试验。

- [签发与续期](../../../../server/internal/modules/identity/app/exchange.go)的临时模式换码后授权和访问令牌均只剩 600 秒，无刷新令牌。持续模式有相同的访问期限，另有轮换刷新令牌，7 天闲置及 30 天绝对上限。[Codex 0.179.0 的可用性判断](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/rmcp-client/src/oauth.rs#L383-L393)提前 30 秒检查，临近到期需有刷新凭证和发行方绑定。临时连接最早约第 570 秒在宿主侧失去可用状态，此时服务端仍可接受旧令牌。与记录吻合，无法证明当时选择了哪种方式。
- 修复可复现的错误分类。客户端登记、凭证和授权查询、资源入口以及发出结果前的复核原来有路径把临时失败当凭证拒绝。保留无凭证发现，确定无效返回 [Bearer invalid_token](https://www.rfc-editor.org/rfc/rfc6750#section-3.1)，临时查询故障返回服务不可用或超时，无重新登录质询，不泄露底层错误。失去权限时禁止返回旧结果。结果不明必须查原回执，禁止自动重放写入或已消费的刷新令牌。
- 服务端 `tools/list` 与 `get_context` 按当前授权重建。历史上同会话可见旧 11 项，服务端报告 26 项，旧清单含后来不可用的 `use_view`。目录和连接失效分开处理。无状态传输不能强制已打开的会话重新注入工具。授权页区分请求截止、临时、持续和宿主刷新，默认持续关闭。上下文给出访问和授权截止，计划按授权上限截断。重新授权后由宿主刷新目录，旧引用和待确认单不跨授权。
- 无桌面登录由原进程接收手动回调，浏览器所在机器的回环不可达与令牌到期分开排查。使用自动发现时避免再手动附加同一资源参数。[客户端登录](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/rmcp-client/src/perform_oauth_login.rs#L995-L1005)和 [SDK 授权请求](https://github.com/modelcontextprotocol/rust-sdk/blob/3a03a8418e431cea9329c0956e4f680c99e6047b/crates/rmcp/src/transport/auth.rs#L1976)都有添加路径。保持单一精确资源约束。

**反例和验收**　[固定时钟 HTTP](../../../../server/internal/bootstrap/mcp_connection_lifetime_test.go)验证 570 秒、600 秒、刷新轮换、重启与重放撤族。[双协议目录](../../../../server/internal/bootstrap/mcp_directory_replacement_test.go)构造 11 → 26 → 同权限 26，核对 56 动作、分页、并行连接、旧令牌、旧引用与未提交操作。该夹具复现可见集合差异，不推断宿主内部缓存原因。[存储故障](../../../../server/internal/modules/identity/app/exchange_failures_test.go)与[资源入口](../../../../server/internal/bootstrap/oauth_resource_failure_test.go)区分确定拒绝和依赖异常。身份、传输、MCP 应用、架构和定向 bootstrap 测试通过，授权页 55 项、翻译 19 项、类型及静态检查通过。

## 2. 以自动化替代 P8 真机验收

自动化评价客户端拿到目录后能否按既定步骤安全办事，不测模型能否自行理解自然语言。旧合同两套盲题、252 次、首选正确率、真机回调和人工耗时均取消，正式模型样本仍为零。不得把脚本覆盖率换算成模型成绩。

| 原编号 | 本轮通过条件及证据 |
|---|---|
| A1 | 使用 [exchangeRig](../../../../server/internal/bootstrap/oauth_exchange_test.go) 和 [pgtest](../../../../server/internal/platform/postgres/pgtest/pgtest.go) 独立数据库，合成用户及临时密钥，运行非 short 集成测试。保留原试用停止及环境处理事实 |
| A2 | 真实路由的发现、同意、换码、续期与目录替换见第 1 节。主动撤销后同用户及客户端重新授权，新目录和读取可用，旧访问及刷新凭证、旧操作引用均被拒绝，原操作零提交 |
| A3 | [三档配对](../../../../server/internal/bootstrap/mcp_consumer_path_test.go)在两个协议各用三份相同新种子、同角色同授权配置，过滤目录只减不增。日常 12 项按 Daily 与 Expanded 裁剪，业务 26 项用固定协作工具集合，完整 43 项。另用[目录矩阵](../../../../server/internal/modules/mcp/app/catalog_budget_test.go)检查逐项撤权和示例 |
| A4 | 缺优先级权限在协议层拒绝，不能产生下一步。原计划在批准前零写，按服务端提供的 next 确认一次，重复续办不重复写。[故障恢复](../../../../server/internal/bootstrap/mcp_recovery_http_test.go)覆盖未知提交和部分提交。审批与消歧另见第 3 节 |
| A5 | 三档每个首参和续办参数均校验线上目录 Schema 及所选子集的服务端分支，独立检查优先级、评论数、工作项数。首次错误、额外写入、缺终态均直接失败 |
| A6 | 2025-11-25 和 2026-07-28 两协议各三档，每档四条常规路径，共 24 条路径。已知编号读、带键单改、带键改并留言、无键建单后确认各用 1、1、1、2 次业务调用，合计 30 次。目录分页单列，不把身份和查库观察算作业务调用 |
| A7 | 保留问题、修正与回归证据，按本轮构建复跑，检查授权失效、临时资源和 9 条登记。第 4、5 节记录整改和最终签收 |

**自审**　最初手写缺权测试把非法字段当作业务拒绝，实测已在协议层以 HTTP 400 / -32602 拒绝，改为断言该返回与独立零写。三档比较固定同一权限上限，在客户端筛选线上目录。仅过滤工具名不能模拟紧凑档，额外用同一授权投影复核分支和字段。实际授权变更另用双协议目录用例验证。压缩仅去掉与外层完全相同的属性定义，保留分支属性名、必填、互斥和禁止额外属性，避免拆开嵌套对象的关联约束。引导修订后的完整与日常输入 Schema 分别从 205,526、36,423 字节降至 145,626、29,621 字节（加入第 3 节续填前）。P7 基线 174,118、30,852 字节作为回归上限。单项撤权 1,045 组，44,761 张卡片，144,181 条示例，去重后 743 份 Schema、2,677 条示例校验通过。该口径只计算各输入 Schema 含示例的紧凑 JSON 字节，不推断宿主 token 消耗或模型选择质量。

## 3. 补全与权限继承

**消歧**　[输入合同](../../../../server/internal/modules/mcp/app/choice_ref.go)覆盖 W.create、W.update、W.batch、W.children、W.submit、W.edit_intake、D.add、T.accept、B.create、B.update 的候选字段。仅当同一项目既开放写字段又能读取对应候选时，才公布续填参数。可安全内联的简单更新继续使用直接参数，其余请求只给选中行的单次入口。候选不完整或无法发放引用时按原路径澄清，禁止猜选。纯读取与其他歧义仍按原工具返回的定位方式处理。

- 受控引用绑定原账号、客户端、授权版本、权限范围、工具与动作。服务端确定替换位置，调用者不能提交路径、替换请求键、拼接选择或扩大目标。一次性取回后按原参数走 `Bind`、原生计划、审批与事务。只补上输入，不代表已审批或已提交。受理后的补丁、子项数组和多项目须重新验权，继续消歧不得延长首次期限。
- [00081](../../../../server/migrations/sql/00081_mcp_choices.sql)独立保存 ID、密文与时间，最多五分钟且不晚于授权截止。每组仅一行，原子删除并返回。未选择不占用请求键或写入工作项。过期时拒绝使用，后台分批清理，恢复时清空。拒绝复用后若执行结果不明，先核对原回执或交本人确认，不能自动重发。
- [分支及恶意混参](../../../../server/internal/modules/mcp/app/choice_ref_test.go)与[真实 HTTP 路由](../../../../server/internal/bootstrap/mcp_choice_test.go)覆盖密文、跨连接、跨工具、篡改、过期、确认、审批、重复提交和原生落库。数据库独立检查原留言、负责人和变更次数。测试均使用合成数据。

**语言**　经鉴权从账号读取 en 或 zh-CN，每个请求独立选择语言，不由调用方提供。协议引导、卡片、字段、示例、参数错误和结果提示保留原授权投影，业务字段及用户内容不翻译。前端原有权限标签与解释仍双语并列。自审发现连接详情另建查询丢失语言，已修复并[逐工具比对](../../../../server/internal/bootstrap/mcp_connection_language_test.go)。[卡片对照](../../../../server/internal/modules/mcp/app/card_language_test.go)覆盖完整、日常、受限目录和字段约束。加入续填后中文完整与日常分别 147,447 和 30,350 字节，英文分别 145,341 和 30,017 字节。单项撤权矩阵在两种语言均检查说明，原示例计数不变。

**同意页**　全选只包含当前范围内的普通动作及已经勾选的敏感动作，新增敏感动作另行确认。改选项目时重新按只读默认值勾选，持续访问和未来项目独立选择。[替换比较](../../../../web/apps/web/core/components/settings/profile/connections/choices.tsx)按选中的原连接展示工作区和项目增减、全区选择、未来只读、期限和动作，区分原授权上限与当前生效权限。已不可见目标在界面隐藏内部 ID。相同动作仍须核对项目变更，不根据动作并集预测全部项目的写入权。保留旧连接另建时不显示替换。日常预设是同意页勾选的起点，日期、迭代、模块、排序共用 W.schedule，多目标关系仍须批准。日常测试档另行裁剪，不能用工具个数证明授权。

**验收**　同意页与连接组件 59 项、翻译 19 项通过。身份、MCP 各包、迁移、受影响的 OAuth 与 MCP bootstrap 测试通过。测试阶段对权限变化和重连均使用隔离授权。未接入真实账号。

**规划权限复审**　[写入校验与候选可见范围](../../../../server/internal/modules/mcp/app/plan_visibility.go)已分开。原生写入需要完整词典核验精确目标，但不能用该词典提示迭代或模块名称。未授权读取时，零匹配与多个隐藏匹配不会产生不同的候选提示。移除旧目标时同样不回显隐藏名称。显示归档目标另需归档读权，预览绑定实际读取权限，撤权后不能继续沿用。见[应用反例](../../../../server/internal/modules/mcp/app/plan_visibility_test.go)及[跨授权 HTTP 对照](../../../../server/internal/bootstrap/mcp_plan_visibility_test.go)。

**目录复审**　初次只检查写字段，缺少读取权限时仍可能展示无法使用的 `choice_ref`。改成逐项目同时投影可写字段和可读词典，不能用甲项目的写权限搭配乙项目的读权限。读工具在另一页时仍可识别。[十个分支测试](../../../../server/internal/modules/mcp/app/choice_scope_test.go)还覆盖日常模式与没有项目的草稿。

## 4. 到期登记处理

[P7 登记](P7-automated-acceptance-review.md)中，P1 继承 8 条，P2 增加同意与审批定位 1 条。下表列出移除前的次数。每一处均在原调用位置消除例外原因。

| 原调用位置 | 原命中数 | 处理 |
|---|---:|---|
| [lib/connection-request.ts](../../../../web/apps/web/core/lib/connection-request.ts) | 1 | 经共享存储更新标签页定位值 |
| [components/home/user-greetings.tsx](../../../../web/apps/web/core/components/home/user-greetings.tsx) | 1 | 使用账户时区与日期工具 |
| [components/workspace-notifications/card/snooze-time.ts](../../../../web/apps/web/core/components/workspace-notifications/card/snooze-time.ts) | 1 | 按语言格式化通知时间 |
| [components/breadcrumbs/project.tsx](../../../../web/apps/web/core/components/breadcrumbs/project.tsx) | 6 | 局部变量改名，保留显式项目 ID |
| [components/issues/issue-detail-widgets/sub-issues/title-actions.tsx](../../../../web/apps/web/core/components/issues/issue-detail-widgets/sub-issues/title-actions.tsx) | 2 | 局部变量改名，保留显式项目 ID |
| [components/navigation/project-header.tsx](../../../../web/apps/web/core/components/navigation/project-header.tsx) | 5 | 局部变量改名，保留显式项目 ID |
| [components/project/confirm-project-member-remove.tsx](../../../../web/apps/web/core/components/project/confirm-project-member-remove.tsx) | 2 | 局部变量改名，保留显式项目 ID |
| [components/project/project-feature-update.tsx](../../../../web/apps/web/core/components/project/project-feature-update.tsx) | 4 | 局部变量改名，保留显式项目 ID |
| [components/project/settings/features-list.tsx](../../../../web/apps/web/core/components/project/settings/features-list.tsx) | 2 | 局部变量改名，保留显式项目 ID |

**自审与验收**　[标签页存储](../../../../web/packages/hooks/src/site-storage.ts)的读写异常返回失败，不跨标签取值或回退到内存。新定位先清除旧值，[业务入口](../../../../web/apps/web/core/lib/connection-request.ts)仍限制字段、请求五分钟和审批十分钟。只保留定位值、期限和已绑定的登录标识。账户时区、午夜与本地时间格式由[日期测试](../../../../web/packages/utils/src/datetime.test.ts)覆盖。项目组件六处共 21 次同名命中均保留原查询来源。

[检查脚本](../../../../tools/mcp-coverage.mjs)从 P1 提交 `79bf193a2` 读取原登记逐条比对。P7 仍按当时的九条检查，P8 及收尾必须消除这九条。其余 41 条保持原样。续期、改永久、替换登记、删除历史项或改变次数都会使[反例测试](../../../../tools/mcp-coverage.test.mjs)失败。90 条规则均保留。

## 5. 最终复验

**构建与口径**　2027-01-02（UTC+8），分支 `m9-mcp-oauth`，在 `e6e0da2f634ca83ac25f019da5359303b57bcb43` 上带本轮改动构建，`0.1.0-dev`，`modified=true`。下列用例有交集，不相加。使用隔离的本地进程、数据库和合成身份。未进行真实宿主登录、外部投递或正式试题测试。

| 文件 | SHA-256 |
|---|---|
| 普通程序 `bin/nerve` | `09a442e83babe7fd2a131edeef1a99fde3663c0f06d834eb0d6da3f29839e4a3` |
| 隔离程序 `bin/mcpfixture` | `cda8fd78f328d707fe65269e3c0b433ff30da330bf23193035171e01fd6a099f` |

| 检查 | 实测 |
|---|---|
| [运行分支](../../../../tools/mcp-branches.mjs) | 临时 Go overlay 观测实际渲染成功的响应。136 个分支均有正例，844 次正例、231 次其他状态。328 份响应给出可匹配的下一步，包括候选行中的建议。每次拒绝伪造的调用者参数 |
| L1–L27 专属项目 | `1798833108-8-1`，87/87。含存储夹具 5 项、受控 82 项。8,068 次断言，页面、原生 API、委托工具分别命中共同断言 71、78、64 次。L1–L4 有 28 次协议检查，后续业务故事有 98 次工具调用 |
| 三浏览器专项 | `1798833191-8-1`，162/162。Chromium、Firefox、WebKit 各 54 项，分别 6,496、6,496、6,489 次断言。两轮均先检查[受控产物](../../../../tools/mcp-artifacts.mjs)，再逐故事核对三个渠道。进入 `M9/closeout` 后用原报告复核通过 |
| 变更回归与检查 | 两个 Go 模块 lint 均为 0。隔离重新生成和比对 Go、SQL 访问代码与 API 合同，无差异。前端 lint 50/50、Knip、仓库工具自测 578 项、翻译键 2,193 个通过。原生 169 个操作及 83 个权限动作保持基线，业务映射 165 项中 137 项配对、28 项有既有原因，无到期项 |
| `make test-web` | 18/18 任务通过，8 组 Vitest 共 981 个文件、13,672 项。包含授权、替换、语言、日期、定位值和项目组件 |
| F18 默认部署 | 页面和 API 各跑三个浏览器，6/6 通过。每项均使用普通构建，验证重启前后文件保留 |
| [升级和恢复演练](../../../../e2e/drills/m9-upgrade-restore.spec.ts) | 从 `70221767f` 对应基线升级至迁移 81，10/10 步通过。故意遗漏撤销的反例被检出。恢复前加入一条候选占位密文，恢复后清零，旧凭证、审批与租约失效。未授权投递为 0 |
| `make -j3 test` | 三路通过，bootstrap 1,174 个测试分为 295、417、462 项。包含构建边界、迁移、实际 HTTP 鉴权、工作项、同名续填、终态、权限和清理回归 |
| 默认端到端 | `1798833845-8-1`，940/940，耗时 15.2 分钟。包含 82 条受控记录，8,072 次断言。轮询次数会改变总数，逐故事要求不变。受控产物与三端检查均通过 |

### 失败、修复及复验

- **数据库分类。** 首次全量 Go 检查发现，单次选择的 [ConsumeChoice](../../../../server/internal/modules/mcp/adapter/postgres/queries/choices.sql) 会删除密文，遗漏了[写方法登记](../../../../server/internal/shared/sharedtest/reads_test.go)。补入写集合并复验架构约束与全部三路。
- **浏览器与负载。** 首轮 F18 有 5 项通过，WebKit 因主机缺少全局运行库未能启动。按 P7 的无界面环境指定用户目录的 GLES、EGL 与 GIO，并关闭仅识别系统安装的 Playwright 主机预检。在实际 WebKit 页面检查交互后复跑全部用例。未跳过浏览器和业务断言。前端编辑器一次在高并发下超过原 5 秒，降低测试并发后单包和全量均通过，保留原超时和用例。
- **默认套件首次并行。** 与 Go 容器测试并跑时，5 个 H1/H11 页面在控制台记录 `ERR_NETWORK_CHANGED`，另一个收件箱失败和取消自检约一分钟后未见启动标记。主动停止本批次，109 通过、6 失败、4 中断、821 未执行，缺失完整的受控报告，整批不计通过。待 Go 退出并回收其测试容器后，复跑同样构建和 4 个浏览器 worker。之前的 6 个失败与 4 个中断均通过，收件箱自检耗时 6.6 秒。结果支持环境干扰，未单凭耗时定性。未改断言和超时配置。

### 收尾结论

P8-A1 至 A7 按[修订规格](../specs/P8-small-model-trial.md#本次执行与验收)通过。四项整改均已完成。19 份交接均关闭。临时数据库、受控授权、原始运行副本和本轮跟踪文件已清理，原有测试报告目录已恢复。脱敏的运行计数、三端比对、构建摘要与恢复结论仅在本机 `bin/local/m9/p8-closeout-1798833845/` 留存，不入库，不含令牌、回调或业务正文。

[部署与恢复](../../../../README.md#委托恢复步骤)、[行为差异](../../plane-diff.md#十七连接续期与同名消歧m9-p8)、[前端改动](../../frontend-changes.md#324-授权勾选替换核对与标签页隔离m9-p8)、[页面说明](../../web-pages.md#授权范围和连接有效期m9-p8)已回填。无新增 REST 路由或角色动作。升级需先执行迁移 00081 并重放匹配版本的运行时授权脚本。未迁移开发库，未发布或推送。

**结论边界**　已验证服务器与受控客户端的有效期、续期、故障分类、权限、调用及恢复。旧试用缺少原始换码与刷新证据，无法认定某一次掉线的唯一原因。外部宿主是否热更新工具、模型自然语言选用准确率和人工耗时没有本轮实测结论。
