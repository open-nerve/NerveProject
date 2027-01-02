# P7 运行时覆盖与敏感证据核对

## 分母

`node --test tools/parity.test.mjs` 34/34。`node tools/parity.mjs` 登记 165 项，其中 137 对、28 项有明确理由，带期限的临时理由为零。[综合检查](../../../../tools/mcp-coverage.mjs)从 Git 只读 P1 快照 `79bf193a2`。将 27 条原期限分别代入 M8/P8、M8/closeout 与 M9/P7 都检出 27 条不可接受登记。旧故事、旧例外、表外项按原值对照。`tools/keywords.json` 仅新增一条本人同意跳转的精确例外。阶段值始终保持 M9/P7。

[基线守卫](../../../../server/internal/bootstrap/mcp_catalog_test.go)按原始 169 个操作逐名核对 153 个工具主归属与 16 个保留项，83 个原生权限动作差集为空。原生专用包括注册及个人会话生命周期 8 项、PAT 3 项、领取邀请 3 项和开放接口文档、原 API 调用日志。另增本人同意和连接管理 6 项、审批及领取 5 项、目的地准备和本人历史 2 项。协议、内部端口和各受限分支分别见 [协议核对](P7-protocol.md)、[原生边界](P1-business.md)与[目录](../tool-catalog.md)。完整 43 项、日常最多 12 项。`TestBranchExamples` 用 [134 组合同](../../../../server/internal/modules/mcp/domain/testdata/branches.json)逐一检查正例、拒绝伪造主体和合法结果。

## 反例

- 移除分支或原始 operationId、重复主归属与伪造角色码都被基线守卫发现。删除新增接口的分类、遗漏第三端、以其他读冒充预定工具、PAT 代为执行、跳过或漏断言由 [覆盖测试](../../../../tools/mcp-coverage.test.mjs)检查。P6 的旧报告只有总断言次数，首次检查直接拒绝 L1。敏感报告增加的字段仅限渠道枚举和固定非负计数。附加文本、污染字段、负数均在发布检查前拒绝。
- 在 L10 专用副本完成第三端的两次建单核对，按实际返回 ID 让管理员另订阅第二项。再次调用 `expectCreatedIssue`，实际命中第三次并失败。检查报告为唯一一条 L10 失败、common=3，敏感产物检查退出 0。移出变异副本，按相同夹具重建，单独项目 87 项通过，其中 82 项受控用例。随机标识不用于业务比对。按相同项目键、成员角色、编号、时区和相对日期断言，保留归属、活动数、订阅及状态。会话和真实租期使用隔离实例的实际时钟，绝对时刻不跨副本比较。
- `pnpm --filter @nerve/e2e exec playwright test --project=selftests mcp-artifacts.spec.ts` 另核对故意失败、取消、普通相邻用例和项目隔离。`node --test tools/mcp-*.test.mjs` 覆盖报告、内嵌附件、损坏压缩包、取消、过期报告及 [CI](../../../../.github/workflows/ci.yml) 上传条件。未实际上传。见 [P2 隔离说明](P2-artifacts.md)。

## 按故事复核

同一个 L 编号的两个路径分别链接 UI 和原生调用文件。数字依次为三端共同断言进入次数、真实目标调用次数及本组全部 Playwright 断言次数。工具计数只统计名称符合预期并通过 HTTP 应答、结构与文本一致性检查的调用，含预期拒绝。共同断言必须随整条测试通过。没有把一次调用折算成一次写成功。前四项外部协议从页面或 API 版观察，统计挑战、成功换码和受限访问，不虚构第三个工具。业务接口使用 PAT，登录、同意、审批、连接历史和机密领取按原协议使用本人会话。受限结果与原生效果分别对照各项的阶段评审。

| 页面 / 原生 | 身份与对应意图 | 共同断言 | 页面 | API | MCP | 调用 | 全部断言 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| [L1](../../../../e2e/stories/mcp/l1-add-application-page.spec.ts) / [API](../../../../e2e/stories/mcp/l1-add-application-api.spec.ts) | 申请人发现与注册 | `expectClientBinding` | 2 | 2 | 协议 | 2 | 182 |
| [L2](../../../../e2e/stories/mcp/l2-consent-page.spec.ts) / [API](../../../../e2e/stories/mcp/l2-consent-api.spec.ts) | 本人同意和拒绝 | `expectConsentOutcome` | 6 | 5 | 协议 | 2 | 163 |
| [L3](../../../../e2e/stories/mcp/l3-connection-control-page.spec.ts) / [API](../../../../e2e/stories/mcp/l3-connection-control-api.spec.ts) | 原账号多连接 | `expectConnectionVersion` | 5 | 6 | 协议 | 11 | 216 |
| [L4](../../../../e2e/stories/mcp/l4-membership-page.spec.ts) / [API](../../../../e2e/stories/mcp/l4-membership-api.spec.ts) | 成员退出与重加 | `expectTargetEpoch` | 5 | 7 | 协议 | 13 | 177 |
| [L5](../../../../e2e/stories/mcp/l5-connection-scope-page.spec.ts) / [API](../../../../e2e/stories/mcp/l5-connection-scope-api.spec.ts) | 两授权 get_context | `expectConnectionScope` | 1 | 1 | 1 | 10 | 411 |
| [L6](../../../../e2e/stories/mcp/l6-project-directory-page.spec.ts) / [API](../../../../e2e/stories/mcp/l6-project-directory-api.spec.ts) | 目录成员 find_people | `expectEligibleCandidates` | 1 | 1 | 1 | 12 | 437 |
| [L7](../../../../e2e/stories/mcp/l7-visible-work-page.spec.ts) / [API](../../../../e2e/stories/mcp/l7-visible-work-api.spec.ts) | 受限成员 find_issues | `expectVisibleIssueSet` | 1 | 1 | 3 | 12 | 516 |
| [L8](../../../../e2e/stories/mcp/l8-issue-context-page.spec.ts) / [API](../../../../e2e/stories/mcp/l8-issue-context-api.spec.ts) | 项目访客 get_issue | `expectIssueContext` | 1 | 1 | 2 | 6 | 256 |
| [L9](../../../../e2e/stories/mcp/l9-operation-decision-page.spec.ts) / [API](../../../../e2e/stories/mcp/l9-operation-decision-api.spec.ts) | 本人审批 batch_update_issues | `expectOperationDecision` | 3 | 3 | 3 | 6 | 448 |
| [L10](../../../../e2e/stories/mcp/l10-create-issue-page.spec.ts) / [API](../../../../e2e/stories/mcp/l10-create-issue-api.spec.ts) | 成员 create_issue | `expectCreatedIssue` | 2 | 2 | 2 | 4 | 210 |
| [L11](../../../../e2e/stories/mcp/l11-edit-and-note-page.spec.ts) / [API](../../../../e2e/stories/mcp/l11-edit-and-note-api.spec.ts) | 成员 update_issue | `expectIssueEditAndNote` | 2 | 2 | 3 | 3 | 207 |
| [L12](../../../../e2e/stories/mcp/l12-discussion-page.spec.ts) / [API](../../../../e2e/stories/mcp/l12-discussion-api.spec.ts) | 成员 discuss_issue | `expectDiscussionState` | 1 | 1 | 1 | 2 | 269 |
| [L13](../../../../e2e/stories/mcp/l13-issue-graph-page.spec.ts) / [API](../../../../e2e/stories/mcp/l13-issue-graph-api.spec.ts) | 跨目标 relate_issues | `expectIssueGraph` | 2 | 3 | 4 | 2 | 192 |
| [L14](../../../../e2e/stories/mcp/l14-issue-lifecycle-page.spec.ts) / [API](../../../../e2e/stories/mcp/l14-issue-lifecycle-api.spec.ts) | 管理员 archive_or_delete_issue | `expectIssueLifecycle` | 5 | 5 | 5 | 6 | 258 |
| [L15](../../../../e2e/stories/mcp/l15-intake-page.spec.ts) / [API](../../../../e2e/stories/mcp/l15-intake-api.spec.ts) | 投稿者 submit_intake | `expectIntakeState` | 3 | 3 | 4 | 1 | 210 |
| [L16](../../../../e2e/stories/mcp/l16-triage-page.spec.ts) / [API](../../../../e2e/stories/mcp/l16-triage-api.spec.ts) | 受理人 triage_intake | `expectTriageOutcome` | 2 | 2 | 3 | 1 | 191 |
| [L17](../../../../e2e/stories/mcp/l17-draft-publication-page.spec.ts) / [API](../../../../e2e/stories/mcp/l17-draft-publication-api.spec.ts) | 草稿本人 manage_drafts | `expectDraftPublication` | 3 | 3 | 4 | 3 | 220 |
| [L18](../../../../e2e/stories/mcp/l18-planning-effects-page.spec.ts) / [API](../../../../e2e/stories/mcp/l18-planning-effects-api.spec.ts) | 规划人 transfer_cycle | `expectPlanningEffects` | 1 | 1 | 1 | 2 | 163 |
| [L19](../../../../e2e/stories/mcp/l19-notifications-page.spec.ts) / [API](../../../../e2e/stories/mcp/l19-notifications-api.spec.ts) | 收件人 update_notifications | `expectInboxState` | 3 | 3 | 3 | 3 | 336 |
| [L20](../../../../e2e/stories/mcp/l20-personal-navigation-page.spec.ts) / [API](../../../../e2e/stories/mcp/l20-personal-navigation-api.spec.ts) | 视图用户 use_view | `expectPersonalNavigation` | 1 | 1 | 1 | 2 | 301 |
| [L21](../../../../e2e/stories/mcp/l21-file-placement-page.spec.ts) / [API](../../../../e2e/stories/mcp/l21-file-placement-api.spec.ts) | 文件交接 attach_file | `expectFilePlacement` | 10 | 14 | 12 | 2 | 916 |
| [L22](../../../../e2e/stories/mcp/l22-project-setup-page.spec.ts) / [API](../../../../e2e/stories/mcp/l22-project-setup-api.spec.ts) | 管理员 start_project | `expectProjectSetup` | 2 | 2 | 2 | 1 | 128 |
| [L23](../../../../e2e/stories/mcp/l23-project-lifecycle-page.spec.ts) / [API](../../../../e2e/stories/mcp/l23-project-lifecycle-api.spec.ts) | 项目管理 manage_project | `expectProjectLifecycle` | 3 | 3 | 3 | 1 | 205 |
| [L24](../../../../e2e/stories/mcp/l24-workspace-lifecycle-page.spec.ts) / [API](../../../../e2e/stories/mcp/l24-workspace-lifecycle-api.spec.ts) | 新账号 manage_workspace | `expectWorkspaceLifecycle` | 1 | 1 | 1 | 2 | 128 |
| [L25](../../../../e2e/stories/mcp/l25-members-and-invites-page.spec.ts) / [API](../../../../e2e/stories/mcp/l25-members-and-invites-api.spec.ts) | 角色管理员 manage_members | `expectMembershipAndInvites` | 1 | 1 | 1 | 1 | 240 |
| [L26](../../../../e2e/stories/mcp/l26-webhook-page.spec.ts) / [API](../../../../e2e/stories/mcp/l26-webhook-api.spec.ts) | 订阅管理员 manage_webhook | `expectHookOwnership` | 3 | 3 | 3 | 12 | 609 |
| [L27](../../../../e2e/stories/mcp/l27-connection-history-page.spec.ts) / [API](../../../../e2e/stories/mcp/l27-connection-history-api.spec.ts) | 原授权 get_operation | `expectConnectionHistory` | 1 | 1 | 1 | 4 | 510 |

## 最终复验

[候选与各次结果](P7-automated-acceptance-review.md)记录构建和每次失败。本表来自 `3e362f2ee` 同一批程序，页面操作脚本仅修订 L22 选取时区的等待条件。最后一次 `make e2e` 复验 940/940（共 65007 次 Playwright 断言），其中 82 条受控记录、8099 次断言，未通过或空断言均为 0。L1–L27 映射表由 `node tools/mcp-coverage.mjs <独立报告>` 生成，逐项核对文件和角色。页面、原生、工具的共同断言分别命中 71、78、64 次，另按故事核对目标协议或工具调用共 126 次。首四项的协议由前两版实际触发。

单独再核对浏览器专属项目，`--browsers` 检查通过。Chromium、Firefox、WebKit 各有 54 条受控记录，三组合计 162/162。L1–L4 每项每浏览器一条，L21 和 L26 各四条，其他各两条。轮询与分支可使总断言数小幅波动，门禁逐项要求正确渠道、正数计数和相应结果。原生 API、业务 MCP 与网页登录态的断言不能互相填补。
