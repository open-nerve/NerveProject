# M9 P2 敏感故事的测试隔离与上传门禁

2027-01-01 · [P2 T1 前四项](../plans/P2-oauth-connections.md#L33) · [P2-A6 与审查 11](../specs/P2-oauth-connections.md#L81)

本次只用本机临时页面和四类唯一虚构标记模拟回调、邀请、密钥及正文。未创建账号或 OAuth 授权，未接入真实 Agent，未上传测试数据。以下是首条敏感故事前的隔离证据，真实 L1–L4 另由 T8 验收。

## 从失败样本到修正

1. [故障样本](../../../../e2e/selftests/mcp-artifacts.spec.ts) 在临时目录生成子运行。原配置的故障路径实际生成截图、trace、整库和断言上下文，四类标记在终端可见，检查器分别拒绝此轮的 trace、数据库和内嵌报告。首次试验发现 Playwright 默认 HTML 和输出目录可落回最近的包根。已显式分配子进程独用路径，重跑清除了初试生成的本地合成产物。每个子运行结束清理私有目录。测试始终只断言命中布尔值，不能把子进程的原文带到外层。
2. [默认配置](../../../../e2e/playwright.config.ts) 中 `mcp` 仅接管 `stories/mcp/` 的 spec，沿用原先的 S3 启动依赖。普通项目明确排除该目录，保留 F18 和 compose 的原忽略项。[三浏览器配置](../../../../e2e/playwright.browsers.config.ts) 用 `mcp-chromium`、`mcp-firefox`、`mcp-webkit` 只跑页面。结果在 `test-results-mcp/<browser>`，与普通项目分开。每个项目的 worker 独用从模板克隆的数据库，数据库名含随机后缀，嵌套运行的相同 worker 编号也不会重用。
3. 原配置额外生成的 `error-context.md` 会包含断言和页面快照。只关 trace 和截图仍会留下原文。[专用 worker](../../../../e2e/fixtures/mcp-privacy.ts) 在源头关闭标准输出、页面快照及测试附件，失败时在默认产物记录器之前清除断言载荷。项目禁用 trace、视频、截图。[服务](../../../../e2e/fixtures/server.ts) 的标准流直接丢弃，私有文件使用临时路径。[整库和日志附件](../../../../e2e/fixtures/own-world.ts) 在敏感项目不生成，[私有库](../../../../e2e/fixtures/db.ts) 也拒绝直接 dump。[首个报告器](../../../../e2e/fixtures/mcp-reporter.ts) 在终端和 HTML 报告器前清理步骤、注释、附件和错误原文，保留状态与断言计数。
4. [浏览器检查器](../../../../tools/browsers.mjs) 的旧分母只取名为 chromium 的项目。新检查通过 [Playwright 列举器](../../../../e2e/fixtures/browser-list.ts) 读取配置实际的 browserName 或设备默认浏览器，同时核对采集选项和专属路径。私有临时配置实列页面、API 各一次，三浏览器仅页面各一次。另用遗漏 WebKit、同名项目实际跑 Chromium、混用普通项目、默认未收集四类反例验证拒收。
5. [CI](../../../../.github/workflows/ci.yml#L162) 将运行、重试和分片绑定到本轮编号，只有故事失败且未取消时执行检查。[检查器](../../../../tools/mcp-artifacts.mjs) 校验本轮完成状态，递归检查真实报告、测试目录、内嵌 ZIP、嵌套 ZIP 及 gzip。损坏归档、符号链接、命中标记、超预算、取消和其他轮次均不能发布。只在完成后创建本轮唯一候选目录并复查。CI 只允许上传校验成功步骤返回的路径，缺路径、跳过、中断或取消都不上传。候选目录只含一份按白名单生成的 `run.json`，含运行编号、状态、故事编号或普通用例分类、浏览器及断言计数。完整普通故障诊断留在本机。标记扫描用于回归检测，上传内容约束由字段白名单承担。

## 复验

```bash
export PATH="$PWD/bin/local/node24/bin:$PATH"
node --test tools/browsers.test.mjs tools/mcp-artifacts.test.mjs
node tools/workflows.mjs
pnpm --filter @nerve/e2e check:types
pnpm --filter @nerve/e2e exec playwright test --list
node tools/browsers.mjs
export NERVE_E2E_ARTIFACT_RUN=123-1-1
pnpm --filter @nerve/e2e exec playwright test --project=selftests mcp-artifacts.spec.ts
node tools/mcp-artifacts.mjs
```

- 红灯包括原配置的明文回显、错误上下文与附件，专属测试项缺失，旧检查器没有私有项目覆盖逻辑。修正后脚本单测 4/4 通过，3 个 workflow 的结构检查、E2E 类型检查及变更文件 lint 通过。
- 原始默认范围本轮列出 852 项、237 个文件。浏览器守卫共计 632 个页面故事，530 个覆盖三浏览器，102 个沿用既有说明。这是 L1–L4 尚未落地时的数字，临时合成样本不计入正式故事分母。
- 指定命令在本机运行 7/7 通过，其中原 S3 依赖 5 项、自测 2 项。合成故障轮包含同次运行的普通失败，普通 worker 检查不到前一个敏感 worker 的标记表。原有普通 trace 和数据库附件存在。故障及实际 SIGINT 取消轮的终端、报告、原始文件和嵌套归档检查均无虚构标记，取消轮没有候选目录。完成的脱敏样本通过本地候选检查。GitHub 托管环境未实际执行上传。
- T8 开始，故事从 `../../fixtures/test` 导入 `test, expect`，使用现有 `db`、`nerve`、`nerveWith` 和 `page`。标题只放静态 L 编号、版本与业务意图。不得在顶层代码、标题中带入测试数据，不自行捕获截图或附加日志，不覆盖默认报告器和采集策略。P6、P7 重验故障样本、真实文件分配和同一检查器。
