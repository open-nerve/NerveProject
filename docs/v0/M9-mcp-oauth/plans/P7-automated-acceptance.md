# M9 / P7 实施计划 · 自动验收与小模型试用准备

**阶段结论**　[验收记录](../reviews/P7-automated-acceptance-review.md) · 43 个工具、136 个分支、27 组三端核对及部署演练通过，题本已封存，等待切换模型

> **给执行者**　使用 `superpowers:subagent-driven-development` 或 `superpowers:executing-plans` 逐 Task 处理。39 个步骤已核对，逐项证据和首次失败见阶段评审。**本计划的最后一步是停止并向负责人交接，不能自动开始 P8。**

**Goal**　从同一候选版本取得可复查的协议、业务、权限、恢复和性能证据，冻结尚未试跑的小模型题本。

**Architecture**　受控浏览器、原生 API 客户端与独立 OAuth/MCP 测试客户端面对独立数据副本。数据库、文件与隔离接收器提供判据。故事检查和工具分支检查分别守住覆盖，真正的宿主接入和模型体验留给 P8。

**Tech Stack**　Go、PostgreSQL、Playwright、Node、Docker Compose、仓库 Make 目标及 M8 演练夹具。

**Spec**　[P7 交付合同](../specs/P7-automated-acceptance.md) · [R01–R12 与盲测规则](../acceptance.md) · [P6 交接](P6-admin-audit.md)。

## Global Constraints

- 输入为 P1 的同机基线、P2–P6 的阶段评审与实际测试、最终构建的入口和授权配置。每次运行绑定提交、构建摘要、测试种子、时区、运行环境和测试客户端版本。脚本不得向真实 Agent、生产环境或真实第三方发送请求。
- 先验一次性实例、数据库、卷、网络和存储目录归属。测试使用合成数据，逐套启动，完成后只清本次创建的资源。禁止运行全局重置、停止其他服务、修改原开发库、发布镜像或把私密测试记录提交进仓库。
- 在测试副本做可恢复的负向验证。每项必须能发现预期缺陷，再验证正确版本通过。故障注入只在测试构建、夹具或进程边界生效，不给生产接口添加测试开关。每次执行保留实际命令与输出摘要。测试资产按任务复核提交，失败要记录首次结果与恢复后的复验，不能只保留最后的绿灯。
- 如果修复改变了业务、测试协议或工具目录，重新绑定候选提交并重验受影响阶段，最终全量核验只使用同一候选版本。未运行、环境阻断、条件跳过与已通过分栏展示。

## Review Focus

1. 登记表全绿但第三端没有调用工具、共用断言没有执行或原 API 走错凭证。T1、T3。
2. 同一账号在两授权间出现缓存、错误、审批或 next 泄露。T2、T4。
3. 写入已经成功，断线后模型只看到错误，旧租约或新请求可能重复提交。T5。
4. 数据库与文件恢复成功，旧授权、批准和待发外部效果也被一同恢复。T6。
5. 仅测默认关闭配置、把成功重试计作初次成功、提前给模型看答案或提前注册。T7、T8、T9。

## Tasks

### T1 核对输入与实际覆盖清单 · P7-A1

**路径**　`docs/v0/M9-mcp-oauth/`、`tools/parity.json`、`tools/keywords.json`、`server/internal/platform/apidoc/openapi.json`、`server/internal/modules/access/domain/rules.go`，以及 P1 交付的登记表和覆盖检查。

- [x] 确认 P6 已提交 L22–L27 配对，首次进入推进至 M9/P7。核对 27 条均已列入 pairs。运行 `node --test tools/parity.test.mjs` 和 `node tools/parity.mjs`，检查全部故事的两版文件与实际断言导入，任何残留临时理由都阻断。若原分母未变，总分母应为 138 加 27。
- [x] 审查 12 逐项对比基线和候选的阶段值、故事分母与例外期限。用 P1 登记快照在内存重演回拨至 M8/P8 和 M8/closeout，两组均须检出 27 条跨里程碑期限。当前值保持 M9/P7 或已到达的更晚阶段。任何 M8 发布回归只在独立基线进行，禁止通过改回旧阶段或删登记让检查通过。
- [x] 在测试副本分别去掉一个工具分支、一条实际断言、第三端执行证据、一个新增 API 的分类。确认各自的守卫或证据检查能定位遗漏。恢复后核对基线 169、83 及各自新增差集，目录 43、日常档上限 12，同时列明可信页面和受限分支。
- [x] 为每个故事建一行证据索引，含协议或工具调用、两版文件、共用断言、实际触发次数、角色与结果。记录候选构建标识与 P1 对照环境。保留索引供 T2–T9 逐项补充。

### T2 独立客户端核对授权与双协议 · P7-A2

**路径**　`server/internal/bootstrap/` 的 MCP 与 OAuth 集成测试、`server/internal/modules/identity/`、`server/internal/modules/mcp/` 及 P2、P3 独立报文夹具。扩展拟增 `server/internal/bootstrap/mcp_interop_test.go`，复用原夹具。

- [x] 以无令牌请求拿资源挑战，逐一验证预注册、CIMD、DCR 开与关。登录账号切换、拒绝、回调不匹配、错误资源或发行方、错误 PKCE、错误 Origin 均应在相应阶段止步。用错误受众、PAT 和 session JWT 访问 MCP 验拒绝。不得在证据文件中保留真实码或令牌值。
- [x] 审查 03 用独立样本逐字段核对 `code_challenge`、`code_challenge_method=S256`、`code_verifier`、发行方元数据声明和两种合法回调的 `iss`。仅发缩写字段、重复关键参数不能签码，客户端拒绝错误发行方。核对错误回调从未收到请求。
- [x] 分开执行 2026-07-28 与 2025-11-25 的发现或初始化、枚举、分页和调用。交叉发送不相容的头体，核对协议错误、授权挑战、业务拒绝和未知工具的不同结果。分别验证取消、限流、刷新与并发重放、程序重启、模拟客户端未支持某注册方式时的明确反馈。
- [x] 跑 `go -C server test ./internal/modules/identity/... ./internal/modules/mcp/... ./internal/bootstrap -run 'Test.*OAuth|Test.*MCP' -count=1`，按实际命中用例保存脱敏报文与状态迁移。断言发现与请求路径没有落到 SPA，也没有通过内部调用绕过 HTTP 校验。

### T3 跑齐 L1–L27 三端效果 · P7-A1–A3

**路径**　`e2e/stories/mcp/`、`e2e/fixtures/assert/`、`e2e/fixtures/` 的认证、数据库和存储夹具，P2 的 `e2e/selftests/mcp-artifacts.spec.ts`、`tools/mcp-artifacts.mjs`、`e2e/playwright.config.ts`、`.github/workflows/ci.yml` 及 `server/internal/bootstrap/permission_matrix_test.go`。

- [x] 审查 11 先复验 P2 的专属项目、worker、库与产物隔离。运行 `pnpm --filter @nerve/e2e exec playwright test --project=selftests mcp-artifacts.spec.ts`，私有子运行分别在回调、邀请链接、一次性密钥和业务正文显示后故意失败或取消，再使同轮普通故事失败。检查原始 trace、截图、整库快照未从敏感路径产生，脱敏断言和日志不含各自的虚构标记。
- [x] 用 P2 的允许字段检查器核验实际报告和待上传目录，覆盖压缩附件和嵌套 trace。向私有副本植入虚构标记、破坏压缩包或中断检查，均应阻断上传。核对 CI 只能取本轮已验证的目录，取消不上传。自检失败先修夹具，清理隔离副本，禁止以未过滤证据继续验收。

- [x] 固定种子与时钟，在三个测试副本分别执行。先验证对象映射和基数一致，故意让第三份多出一次订阅或一条事件，证明比较器能报差异。丢弃该负向副本后从相同种子重建。
- [x] 按 L1–L4、L5–L8、L9–L14、L15–L21、L22–L27 分组。页面证据包括实际可达操作和拒绝提示。API 版核实凭证类型和业务状态。MCP 版保存授权摘要、受限目录、最小请求序列及回执。对跨步骤流程比较同一批最终行与副作用，异步结果限时轮询到可判定。
- [x] 审查 09、10 核对原生 PAT 结果和本人会话专用交接分别走对入口。用错误凭证尝试领取并模拟轮换后丢响应，确保拒绝、无第二次轮换和秘密回显。让未引导账号从零工作区登录返回，缺规模先问，核对三端 `organization_size` 与唯一建区结果、重新同意前数据不可读。
- [x] 运行 `make e2e`，核对专属项目中的 27 对和默认配置覆盖的旧故事均实际执行，另核每项第三端用例。对照 [M8 规则](../../../../tools/parity.mjs#L13)复核共用断言。额外限制注明产品原因和拒绝证据。默认排除的 F18 和 compose 分别由 T9 与 T6 验证，取得独立报告前保留缺口。

### T4 覆盖角色分歧与所有 R 项 · P7-A2、P7-A3

**路径**　`server/internal/bootstrap/permission_matrix_coverage_test.go`、`web/apps/web/core/store/user/access-rules.test.ts`、[P7 复审映射](../specs/P7-automated-acceptance.md#24-复审问题逐项销项)。

- [x] 角色种子含未加入的工作区管理员、项目管理员、普通成员、受限与不限本人项的不同访客、已退出成员。就同一目标分别以整区、项目子集、只读及刻意少一个字段权限的授权调用。先证删掉一端关系校验、放宽一个动作会触发失败。
- [x] 对同一账号创建两条受控连接和不同隐藏数据副本。检查候选、历史、分页、计数、文件、审计、错误、示例和下一步。重放旧引用与已裁剪字段应失败。对每个可执行 next 在相同身份下校验 Schema，目标变化或授权到期要重判，禁止将校验 next 误作执行批准。
- [x] 审查 02、05、06 按[集成反例表](../specs/P7-automated-acceptance.md#24-复审问题逐项销项)验证 I/İ 有无隐藏项目双副本、跨键跨连接移除后高角色重加、删宿主或移文件时逐项缺权。分别增加精确可读、合法恢复、完整授权、批准后新增附件的对照，核实原生差异和拒绝后的对象、文件、事件。
- [x] 逐项完成 R01–R12，包括多目标部分失败和视图、日期、编号、默认值、收集箱、个人设置、存储和投递。将 `NOT_COMPARED` 的 11 项逐条关联实际 UI 行为。运行 `go -C server test ./internal/bootstrap -run 'TestPermissionMatrix|TestThePermissionMatrixCoversEveryOperation|Test.*MCP' -count=1` 与 `make test-web`，把业务只读和 UI 明示写出的固有差别分开。

### T5 在事务窗口复现撤销、重试和接管 · P7-A4

**路径**　`server/internal/bootstrap/transactions.go`、`server/internal/bootstrap/events.go`、`server/internal/modules/mcp/` 的 P4 操作单测试及 `server/internal/modules/asset/app/duplicate.go` 等涉事务用例。在拟增 `server/internal/bootstrap/mcp_recovery_test.go` 中落 `TestMCPRecovery` 和 `TestMCPRevokeWhileWaiting`。

- [x] 为授权复核前、获取业务锁后、提交确认前、提交成功但客户端断线、外部复制后建可控的测试同步点。以屏障安排撤权和提交的两种顺序，观察锁等待与提交结果。避免用固定等待时间假定谁先获得锁。
- [x] 审查 01、04 用 REST 降权和同浏览器换号分别与已批准的独立客户端续办竞争。控制权限保护取得前及末次复核后、提交前两个位置，断言降权或换号先提交则零业务写，持保护的原业务先提交则仅一份回执。另测换号事务回滚、跨设备登录、持续授权与失效的旧审批。
- [x] 分别让进程停止、旧租约失效、新执行者接管、客户端换 RPC id。核对原键重放、同键异参、有意同文不同键、无键、待批准、审批 10 分钟和高风险验证 5 分钟的临界值。核实失效的执行者不能提交，已发评论和已消费草稿不能再写。
- [x] 审查 07 停住原事务再启动两个恢复者，确认恢复须等旧事务结束后复核回执，纯查不推进操作，未证明未提交时不续办。另验领租即崩溃、外部效果无法确认、项目已建但初始化审批过期。逐例核对提交数和给 Agent 的唯一安全下一步。
- [x] 审查 08 从本人交接发起 1001 条全标读。在第一批提交后分别令第二批失败、撤权、他处标读，区分本次实际 1000 条与他人操作。另验跳锁和掉线，以原批次回执核对，不按剩余数推算或重发。
- [x] 跑 `go -C server test ./internal/bootstrap -run 'Test.*MCP.*Recovery|Test.*MCP.*Revok' -count=1` 及前序文件复制、受理、结转、发布和投递测试，核对测试实际命中。按窗口记录数据库提交、步骤、业务事件、最终可读回执。外部投递按现有队列语义判定，不承诺互联网恰好一次。

### T6 升级、停用、回退和恢复演练 · P7-A6

**路径**　`server/migrations/sql/`、`deploy/`、`e2e/fixtures/{compose,drill}.ts`、`e2e/stories/release/compose-backup-restore.spec.ts`、`e2e/drills/k15-backup-restore.spec.ts`。新增场景明确接入相应 Playwright 配置，不能仅新增未被 testMatch 捕获的文件。

- [x] 从 P1 对应的旧构建建立测试用业务库、文件、PAT 与仅向假端点投递的订阅，留完整快照。分别试空库新装和这份业务库升级。检查运行角色读写、索引和后台清理可用，迁移后功能关闭时旧业务保持可用。
- [x] 用合成凭证预置授权码、访问与刷新凭证、待批和已批操作、已提交回执、租约及排队事件。关闭入口并断开授权，检验没有签发和执行。以成套副本回退旧版本并验证可读。另将关停前快照恢复到新库和新目录，启动时禁投递、禁签发与 MCP 执行，按恢复手册失效旧交互后再开放。
- [x] 使用 `make dist` 和 `make image ARCH=amd64` 或原生 arm64 生成本地演练材料，指定相同版本与提交。只在隔离实例设置 `NERVE_RELEASE_IMAGE`、`NERVE_RELEASE_PROGRAM`、独立 `NERVE_DRILL_EVIDENCE`，执行 `pnpm --filter @nerve/e2e test:release-compose` 与 `pnpm --filter @nerve/e2e test:release-drill`。验证旧凭据、待办和租约失效，新授权可用，旧业务及文件校验值不变，未批准外发为零。不得把备份、口令和恢复用密钥放进报告。

### T7 运行预算与原服务对照 · P7-A5

**路径**　P1 性能样本、`e2e/drills/k16-memory.spec.ts`、`e2e/fixtures/measure.ts`、`Makefile` 的 build、test-scale 与镜像目标。

- [x] 按 P1 相同主机、架构、版本参数、数据规模和冷热状态，分别测旧构建、候选关闭 MCP、候选启用 MCP。以编号读、跨项目列表、更新加留言的分步耗时做前后对照，补测简报、单项更新、批量预览及并发撤权，记录样本数、错误数、p50、p95、数据库往返与等待、构建产物字节数。区分完整协议开销和同构建原接口变化。
- [x] 注入慢依赖和超预算返回。验证 15 秒请求预算、读聚合最多 3、取消后不占连接、批量最多 20 个独立目标。检查 UTF-8 字节预算、游标、截断标志与纯文本下一步，另测标题、正文、评论、候选等含提示注入内容时的输出隔离。
- [x] 使用 T6 对应本地镜像和独立 `NERVE_MEASURE_EVIDENCE` 运行 `pnpm --filter @nerve/e2e test:release-measure`，保留 M8 预热与 60、180、600 秒原始指标。另为启用 MCP 的隔离实例重复相同采样并标识配置，避免只测默认关闭版本。解释 RssAnon 与原目标差异，超出观察目标或退化时说明归因与复验结果。

### T8 冻结 P8 试题和环境清单 · P7-A7

**路径**　[盲测规则](../acceptance.md#盲测任务族与验收门槛)、[P8 设计](../specs/P8-small-model-trial.md)，受控的题本、判分资料和环境清单各自分开。

- [x] 审查 14 分开封存熟悉题、首轮和独立复测题。两套正式题逐套绑定 L 编号、初态、三种措辞、角色、人工选择、判据和变体种子。每套检查 15+8+7 个不同意图、完整档至少 90 次。四类常规任务各至少 2 个意图、6 次，预先列出日常 p90 分母。
- [x] 对照[出题约束](../specs/P7-automated-acceptance.md#26-给-p8-的未执行试题与隔离方案)标记每套至少 6 个三档共同意图、各档至少 18 次的配对顺序和可复用条件。冻结主分母、分档统计与无终态计数。用副本删掉一类任务、复用披露过的题或移除一档配对，确认出题检查均能拒绝。
- [x] 仅做格式、跨套去重、泄题、种子可复现性和对照难度检查。冻结各套版本、题数和独立判分资料，明确备用题用过后须另封全新同层题。禁止强模型预答、调用真实 Agent、登录真实宿主、读取或重置用户数据库。
- [x] 检查命名空间、回环端口、测试连接名、数据库卷、假接收器、撤销及清理清单。只交付隔离方案和待运行清单。P8 真实环境的创建、注册、授权和使用等待负责人确认。

### T9 整体复核并停在模型切换之前 · P7-A1–A7

- [x] 在最终候选依次核对 `make gen-check`、`make lint`、`make knip`、`make test`、`make test-web`、`make build` 和 `make e2e`，确认无未提交的生成差异。按 P2 T1 对照 `node tools/browsers.mjs` 与 Playwright 收集清单，全部 M9 页面须计入三浏览器检查，专属项目不可遗漏。T6、T7 的演练不由普通 e2e 替代。对上次通过后有变更的部分按新构建重验。
- [x] 审查 13 保存默认运行的独立脱敏报告后，在同一候选构建另跑 `pnpm --filter @nerve/e2e test:m5-demo`。按 [F18 配置](../../../../e2e/playwright.m5-demo.config.ts#L7)核对 `f18-default-deployment.spec.ts` 与 `f18-default-deployment-api.spec.ts` 在 Chromium、Firefox、WebKit 的 6 项命中及重启前后 `expectStoredFiles` 断言，单独留存脱敏结果。环境缺失、过滤、跳过、报告被覆盖或未执行均退回重跑，不能用静态检查替代。
- [x] 逐项复核 `tools/keywords.json` 的 8 条 M9 收尾例外。列出到期处理、测试和责任，运行 `node tools/keywords.mjs` 与 `node tools/parity.mjs`。核对 [M9 进度](../M9-design.md)、三份差异与清单文档、验收项、未决事项和受限分支相互一致。
- [x] 写 `reviews/P7-automated-acceptance-review.md`，按 P7-A1–A7 附真实证据，逐项对应 R01–R12 和审查 01–14。未通过就退回修复。清理一次性资源，保留脱敏摘要。通过后发出[换模型通知](../acceptance.md#4-真机试用的硬停点)，首次交接明确尚无真实注册和试用。若从 P8 回来重验，如实保留旧结果与清理状态，重新等待确认。
- [x] **结束本阶段并停止。** 只有负责人明确回复已切换本会话到普通能力模型，才能进入 [P8 计划](P8-small-model-trial.md)。不得因计划连续、已授权本机测试、等待超时或自动检查通过而越过停点。
