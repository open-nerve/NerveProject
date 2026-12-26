# M3/收尾 closeout：设计说明（spec）

| 项 | 内容 |
|---|---|
| 里程碑 | M3 工作区与项目（`docs/v0/M3-workspace-project`） |
| 日期 | 2026-10-13 |
| 状态 | 已完成（[评审记录](../reviews/closeout-review.md)）：第 3 节的各条由控制者裁定（2026-10-13，写在各条之后），第 3.2 节的四条负责人已答（2026-10-13：前三条照控制者的建议，第 4 条选 B）；预检的发现（高 0、中 2、低 11）、控制者对它们的裁定和负责人的答复由修订一轮（`dfe41b2b`，复现的记录 `7ff9f51b`，附录 A.9）写进本 spec 和计划。各 Task 的预审修复和修复轮照控制者的裁定改了代码、本稿和计划；整分支评审（0 严重、1 重要、3 次要）之后的修复轮和它的两个后续轮记在 2.1、2.5、2.8、2.9、2.13、2.14、第 3、4 节和附录 A.1–A.9；控制者的浏览器核对 C11、C12 之后的修复轮和它的三个跟进、最后一轮和它的三个跟进记在 2.17 和附录 A.1–A.8。执行中的裁定见评审记录第 3 节，各轮的发现和处理见第 4 节，C11、C12 见第 2 节 |
| 基点 | `49190525`（Merge M3/P11）；M3 从 `f8cb7c22`（M2 的修复轮合并之后）开始 |
| 上级 | [M3 设计](../M3-design.md) 第 12 节"收尾"、13.1、13.2、第 14、15 节、3.20、7.1、7.7、7.9、7.11、8.7、9.7（C11、C12）；[总体设计](../../v0-design.md) 7.7、9.4 |
| 前置交接 | P1–P11 每份 spec 的第 5 节和每份评审的第 6 节中交给收尾的各条；P8b–P11 修复轮的搁置清单；`frontend-changes.md`；M3 收到的 6 份交接（2.1） |
| 计划 | [plans/closeout.md](../plans/closeout.md)，16 个 Task |
| 原型 | `$M3TMP/closeout-proto`（`49190525` 的 `git archive` 副本），Task 0 之后逐个 Task 写成，每个 Task 之后的树存在 `$M3TMP/closeout-snap/T<n>`；工具、日志和计划的块在 `$M3TMP/closeout-tools/`。计划在另一个副本上从本 spec 和计划的提交逐 Task 复现（修订之后从修订的提交再一次），每个 Task 之后跑它的门禁，16 个都通过，最后的树与原型逐个文件相同（附录 A.9） |

`$M3TMP` 是 `/private/tmp/claude-501/-Users-xiaoruan-project-nerve-project/99d2bc1d-fdaf-4b92-a590-29b89514572b/scratchpad/nerve-m3`。

收尾按安全和行为改动看待每一处改动，不按重构看待：`ModalCore` 的重写碰到 M2–M8 的每一个弹窗，其中 31 个没有一个故事打开（附录 A.3），所以弹窗的每一条规则（后面的页面 `inert`、`aria-hidden`，Tab 走不出，请求在路上时关不掉，组字的 Escape 不关，焦点回到打开它的控件）各有一个会失败的端到端检查，在原型中由变异证明（附录 A.2）；离开工作区的入口逐个角色核对 nerve 的规则（唯一的管理员被拒绝，确认框留着，A-M2）；每一处可见的不同写进前端改动清单（W17，附录 A.8）。契约只改说明的文字（2.13 的 K24，不改形状）；Go 只改测试，浏览器核对之后的修复另改三句问题说明的文字（2.17 第 6 条）；没有新的 npm 包或 Go 模块，`@nerve/propel` 多一个对 `@nerve/utils` 的工作区内依赖（2.11），`@nerve/ui` 和 web 应用多锁文件中已有的 `jsdom`、`vitest` 开发依赖（2.17）。

---

## 1. 目标

M3 设计第 12 节给收尾的三件事，和负责人加的两件：

1. **负责人的两件**：`ModalCore` 改用 Headless UI v2 的 `Dialog` 的打开方式（P10 的缺陷 ii：弹窗打开时后面的页面照旧能操作、能读到；负责人 2026-10-10），`AlertModalCore` 的 `tabIndex={1}` 随之去掉（P11 第 3 节第 3 条）；侧边栏的工作区菜单加"离开工作区"，每个角色都有（负责人 2026-10-11："菜单加入口，收尾做"）。
2. **各 Phase 留给收尾的事**：P1–P11 的 spec 第 5 节、评审第 6 节、修复轮的搁置清单、浏览器核对和前端改动清单中写着"收尾"的每一条，逐条分诊（2.4）：收尾做（一个 Task 和它的检查）、交给一个 M（写进它的 `handoffs/M3-closeout.md`，说明为什么属于它）、不做（写明理由）。文档写着"收尾决定"的，第 3 节给出建议，由控制者裁定。
3. **收尾的文档**：M3 收到的 6 份交接逐项写结论并关闭（2.1）；13.2 写成 M4–M8 的 5 份交接（第 4 节）；3.20 逐行、差异清单按第 4 节逐列核对（2.2、2.3）；README 按 8.7；规模估计与实际的对比（附录 A.6）；第 14 节的证据（2.15、附录 A.7）。第 14 节、第 15 节和总体设计 9.4 的状态翻转在控制者的评审提交里（M2 收尾的 D1），本 spec 和计划只准备证据。

完成线在第 5 节。

---

## 2. 分诊

### 2.1 M3 收到的 6 份交接

每份交接末尾加"处理结果（M3/收尾）"一节，`status` 改为 `closed`（Task 15）。

| 交接 | 条目 | 结论 | 证据 |
|---|---|---|---|
| `M0-P3-pagination-components.md` | 分页的组件名 | M3 的列表都是集合型的，不分页（M3 设计 3.12、11.3）；`Limit`、`Cursor`、`NextCursor` 只由 M2 的 `listApiTokens` 引用；页大小的规则移到 `shared` 一事原样交给 M4 | `api/modules/identity.yaml`；`apitest` 的组件名检查随 `make test` 通过；M4 的交接第 9 节 |
| `M1-P2-trim-content.md` | 项目字段、侧边栏偏好、保留的工作区地址、个人主页 | 四项都在 M3 做到 | P4a（`api/` 里没有 `close_in`、`default_state`、`page_view`、`estimate_id`、`/sidebar-preferences/`，收尾在 `49190525` 上 `git grep` 核对）；P2、P9、W8；P1、P8a；决策点 3 的 A、P11、C10。个人主页上工作项列表的规则行交给 M4（M4 的交接第 3 节） |
| `M1-P3-trim-platform.md` | 不再读的字段、项目成员、保留地址、地址的写法 | 四项都在 M3 做到 | P4a（`git grep` 没有 `anchor`、`is_form_enabled`）；P4b 的 `addProjectMembers`、P8b 的 `join`；P1、P8a；P4a、P8b |
| `M1-P4-router-native.md` | 保留的工作区名；离开项目的顺序 | 两项都做到 | `reserved_slugs.txt` 前后端一份（P1、P8a 的 vitest 和 `bootstrap` 的 Go 测试）；P10 的离开先等接口成功（vitest、P5）；收尾的离开工作区入口经同一个命令（2.7） |
| `M1-closeout.md` | 死成员和死 prop；oxlint | 两项都做到，剩下的每一行有出处 | P11 的 `--rows M3` 产品代码 80 → 54（P11 spec 附录 A.9）；收尾在最后一个代码 Task 之后重跑 218 → 221 行，最终评审的修复轮的后续一轮之后 220 行，浏览器核对之后的修复轮和它的跟进一轮之后 227 行（附录 A.5）；误归的 41 行写进 M4、M6、M7 的交接；`always-return` 全仓清零（P11），上限再调低（web 303 → 292、`@nerve/ui` 15 → 12、`@nerve/propel` 11 → 10）；收尾改到的文件中仍有警告的 9 个：手改的 3 个改掉，其余 6 个按接收者写进 M4、M6、M7、M8 的交接（第 3 节第 2 条的裁定，Task 8 的修复轮 1 加的收藏的文件夹在内，Task 15） |
| `M2-closeout.md` | 十四节 | 十三节完成，第 12 节（页大小的规则）原样交给 M4；第 14 节的复制在 M4、M6、M7 的 M2 收尾交接中改为经 `useCopyLink`、`useCopyText` | 交接末尾的十四行表；P8a–P11 的评审；C4、C7、C8；M4 的交接第 5、9 节，M5 的交接第 1 节 |

另：M4–M8 的五份 `M1-closeout.md` 的"按规则清一类"写明 `always-return` 已由 M3/P11 全仓清零（P11 spec 第 5 节收尾一行，修复轮的 F-10）；M4、M6、M7 的 `M2-closeout.md` 的复制一节的关闭条件改为经 `useCopyLink`（`useCopyText`），并说 `copy-hook` 的例外随之删除（2.10）。

### 2.2 3.20 逐行

3.20 的 26 行都已在标出的 Phase 同步；收尾逐行找到落点（`$M3TMP/closeout-tools/inv/`，在 `49190525` 上只读核对）：总体设计的十处（1.1 的两处、3.4、3.5、3.6、4.2、5.3、6.2、6.3、6.5、7.7）都在，M2 设计 3.11 第 1 条的修订在，差异清单的 13 行见 2.3，前端改动清单 3.1、3.2 的 M3 一行和三行删除在，README 的"部署""安全""前端"三节有 8.7 的各条。核对中找到并由收尾补上的三处：

- README 中侧边栏的工作区菜单写着"切换、创建工作区、退出"：收尾加了"离开工作区"之后改为"切换、创建工作区、离开工作区、退出"（Task 3，与入口同一个提交）。
- README 的两处"（页面：P9；此前用接口）"（邀请、重新复制邀请链接）写于 P9 之前：改为"（或经接口）"（Task 16）；差异清单第四节邀请链接一行的"（页面：P9；…由 P8–P11 删除）"同样改为已发生的说法（Task 16）。
- 数据库的 `LC_CTYPE`：P7b spec 第 7 节说标签名不分大小写按数据库的 locale 折叠，部署说明写进 README 由收尾做（P7b 评审第 6 节把发布前的核对给 M8）。README 的"部署"一节加一条（Task 16），M8 的交接第 2 节核对。

"收尾"一行（总体设计 9.4 改为"已完成"）是控制者的评审提交（2.16）。

### 2.3 差异清单逐列

`$M3TMP/closeout-tools/inv/planediff.py` 把差异清单第二节 M3 的九张表与 M3 设计 4.2–4.10 逐列对照、把 4.11 的 32 行与差异清单第四节逐行对照（`logs/planediff-T16.txt`）：

- 九张表的列数都对得上（`workspaces` 14 → 10、`workspace_members` 17 → 10、`workspace_member_invites` 13 → 11、`workspace_user_properties` 14 → 10、`projects` 36 → 22 另加 `last_issue_sequence` 共 23、`project_members` 16 → 11、`project_user_properties` 15 → 11、`states` 18 → 14、`labels` 15 → 12）；设计中每个有差异的列和删除的列都在差异清单的那张表的行里，`projects`、`states` 的 `external_id`、`external_source` 由第二节"全局"一行写明（`plane-diff.md:58`）。
- 4.11 的 32 行中 31 行在第四节有同名的一行；"集合型的列表"由第三节的接口一行写明（`plane-diff.md:188`）。
- 收尾只改差异清单第四节邀请链接一行的 Phase 说法（2.2）。

### 2.4 各 Phase 留给收尾的事

来源：P1–P11 每份 spec 的第 5 节和评审的第 6 节（逐份读全，`$M3TMP/closeout-tools/read/`）、`rows.txt` 的 71 行（写着"收尾"的行，起点不是清单）、P8b–P11 的 `fix-wave-parked.md`、P9–P11 的浏览器核对、前端改动清单。"去处"一列：收尾做（Task 的编号），交给 M（交接的节），不做（理由），或第 3 节的条目（"收尾决定"的建议和规则的偏离，控制者已裁定）。

| # | 来源 | 事项 | 去处 |
|---|---|---|---|
| O1 | 负责人 2026-10-10；P10 的缺陷 ii；P11 第 3 节第 3 条、F-18 | `ModalCore` 改用 v2 的打开方式：后面的页面 `inert`、`aria-hidden`；`AlertModalCore` 的确认按钮和快捷键的搜索框不再是正的 `tabIndex`；保持 F-1、组字的 Escape；P6、P7 的删除确认框加 Tab 循环 | Task 1、2（2.5、2.6） |
| O2 | 负责人 2026-10-11；P11 第 3 节第 5 条 | 侧边栏的工作区菜单加"离开工作区"，每个角色；唯一的管理员被拒绝，确认框留着 | Task 3（2.7） |
| K1 | P9、P10、P11 的 spec 第 5 节和评审第 6 节；P9 的浏览器核对；P11 的 C9 | M3 页面上写死的英文（三份清单、`confirm-workspace-member-remove.tsx`、状态组的标题读成小写的键、设置侧边栏的标题、命令面板的占位、规模的选项、邀请页的标题、工作区菜单的角色、没有权限的页面标题、中文的"早上 晚上"） | Task 4、5、6（2.8）；收尾自己的扫描另找到的在 Task 12、13 |
| K2 | P9 第 5 节（搁置的 P6）、P10 第 5 节；P9 的存活变异 `T4f.M3a` | 角色名只有一个来源：`ROLE`、`getUserRole` 删除，五处经 `ROLE_DETAILS` 的 `i18n_title` | Task 6（2.8）；`T4f.M3a` 由 S7 的邀请页一测发现（变异 `T6.16`） |
| K3a | P11 第 5 节 | 状态、标签的颜色弹层（react-color 的 `TwitterPicker`）的十六进制输入框行内写了 `outline: none` | Task 8（2.9） |
| K3b | P11 第 5 节 | 没有名字的 27 处 propel `IconButton`（M2 1、M3 6、M4 8、M6 6、M7 6） | Task 7：在根上改，`aria-label` 必传（第 3 节第 1、4 条） |
| K3c | P11 第 5 节 | 看不到轮廓或 Tab 到不了的五处和 `member-columns.tsx:72` | M3 的四处 Task 8；`activity-filter.tsx` 交给 M4（交接第 7 节），`favorites-menu.tsx` 交给 M7（交接第 3 节） |
| K3d | P11 第 5 节 | 项目下拉框的根可以聚焦、没有名字；`issues/select/base.tsx` 同样 | 项目下拉框 Task 8；`issues/select/base.tsx` 交给 M4（交接第 7 节） |
| K3e | P11 第 5 节 | 侧边栏的两个外层手柄按钮 | 项目一行的 Task 8；收藏夹的交给 M7（交接第 3 节） |
| K3f | P11 第 5 节 | 状态的表单打开时焦点在名称上 | Task 8 |
| K3g | P10 评审第 6 节（浏览器核对） | 图标的连字（"home Launch"）和表情并进名字 | Task 7（`Logo` 的图标 `aria-hidden`） |
| K4 | P11 第 5 节、评审第 6 节 | `ButtonAvatars` 的 `showTooltip`（M3–M7 的 9 个文件 10 处，必传、没有读者） | Task 9（一次删） |
| K5 | P10 第 5 节、第 3 节第 8 条 | API 令牌弹窗和命令面板的复制经 `useCopyLink`；之后一条"复制只在 hook 里"的规则 | Task 9；规则带 20 个有期限的例外（第 3 节第 5 条） |
| K6 | P11 评审第 6 节（搁置的 B） | 五处 `error instanceof ApiError && error.problem?.code` 合成一个 `problemCode()` | Task 9 |
| K7 | P9 第 5 节（F-11） | 主题切换的 `setPromiseToast` 的失败一支与 `useRefusalToast` | Task 9（第 3 节第 6 条） |
| K8 | P9 评审第 6 节 | 关键词规则 `sign-out-toast` 的第二个写法 | Task 9（第 3 节第 7 条） |
| K9 | P10 评审第 6 节（浏览器核对） | `aria_labels.app_sidebar.*` 在两种语言中都没有定义 | Task 7：两个工作区菜单的、两个扩展侧边栏的四个键在两种语言中加上（Task 9 的 `tools/i18n-keys.mjs` 在 `49190525` 上找到的正是它们和一个日期筛选的键）；Task 7 为新的名字另加 `aria_labels` 的五个和 `sidebar` 的两个 |
| K10 | P10 第 5 节（F-11） | 输入法的 9 处守卫只查 `isComposing`：一个共用的判断加 `keyCode` 229 | Task 10（第 3 节第 8 条） |
| K11 | P10 评审第 6 节（浏览器核对） | `CustomSelect` 的按钮上按 Enter 提交外面的表单 | Task 10（第 3 节第 9 条） |
| K12 | P10 第 5 节（F-10）、P11 第 5 节 | 只读工作区的 36 处 router store 读（是否改读路由参数决定 `project-address-route` 的范围） | M3 的 19 个文件 Task 11 和规则 `workspace-address-route`（修复轮加没有项目时的设置页，20 个）；M4 4 个、M7 8 个、M8 3 个交给它们（第 3 节第 10 条） |
| K13 | P8b 评审第 6 节（PF-L5）、P9 第 5 节（PF16）、P10 第 5 节（T3-a）、P11 评审第 6 节 | 常驻的文案检查：没有读者的键（按完整的键路径）；读了却没有定义的键 | "读了却没有定义"由 Task 9 的 `tools/i18n-keys.mjs` 做，进 `make lint-web`；没有读者的键不做常驻检查（第 3 节第 11 条） |
| K14 | P10、P11 第 5 节（F-15） | `e2e/fixtures/assert/identity.ts`（485 行）拆分，`expectNoAddress` 移到 `browser.ts` | Task 14 |
| K15 | P7a 评审第 6 节（FW-a、FW-c） | `platform/jobs` 的测试：时间的余量改为期限；定期任务的测试按 `ScheduledAt` 排序 | Task 14 |
| K16 | P7a 评审第 6 节（FW-b） | 项目的 HTTP 测试中 `identifier_taken`、`name_taken` 的回答写成常量 | Task 14 |
| K17 | P7a 评审第 6 节（P12） | 故事中内联的 `createPAT(api, (await register(…` | Task 14：`registeredPAT(api, email, body)`，23 个故事（A11 的带标签的 "admin" 令牌也经它） |
| K18 | P10 评审第 6 节 | `project-member.store.test.ts:43` 的资料改用 `userOf` | Task 14 |
| K19 | P10 第 5 节（F-10） | 用 `e2ekills.py` 重查之前各 Phase 的变异记录中端到端的"发现" | 收尾做（只是核对，附录 A.2）：P9 有一个假发现，同一个变异在别的运行中真被发现 |
| K20 | P10 第 5 节 | `webui` 给嵌入的文件加 `ETag` | 交给 M8（交接第 5 节；第 3 节第 12 条） |
| K21 | P10 第 5 节 | `@nerve/ui` 下拉框的 `any`（泛型改到 13 个调用方） | 交给 M4（交接第 8 节；第 3 节第 13 条） |
| K22 | P10 第 5 节（F-2） | `projectMemberIds` 的 getter 在 M4、M7 的读者改完之后删除 | 交给 M4（交接第 8 节）、M7（交接第 4 节），最后改完读者的那一个删除 getter（第 3 节第 14 条） |
| K23 | P8a 修复轮的搁置 P11 | `Workspace.organization_size` 收紧到数据库的 CHECK | 契约的改动：交给 M5（交接第 2 节；负责人 2026-10-13 确认，3.2 第 1 条） |
| K24 | P7a 第 5 节（A1） | 契约中说到工作项的句子扫一遍 | Task 14（只改说明的文字和由它生成的文件；第 3 节第 15 条） |
| K25 | P7b 评审第 6 节（B1） | 裁定 B1（契约按模块一个文件）写进设计 | Task 16（M3 设计 5.1） |
| K26 | P7b 第 5 节、评审第 6 节 | 部署说明写数据库的 `LC_CTYPE` | Task 16（README）；M8 核对（交接第 2 节） |
| K27 | P7b 评审第 6 节 | 架构师的复现中跑 gen-same | 不做：P7b 起每个 Phase 的复现都跑（本收尾的 `gates.sh` 的 `gen-same`） |
| K28 | P11 评审第 6 节 | Firefox、Safari 中的焦点 | C11 在 WebKit 和 Firefox 中各看一遍弹窗和离开的入口；其余页面交给 M8 的发布核对（交接第 4 节；第 3 节第 16 条） |
| K29 | P11 评审第 6 节 | `isEditable`、`disabled` 可选而默认值没有用 | 不做：评审写明"不算发现" |
| K30 | P9 评审第 6 节（浏览器核对） | 打开已拒绝的邀请链接的任何人都看到"You declined this invitation." | Task 4：改为不对读者说话的一句，"This invitation was declined." / "这份邀请已被拒绝。"（负责人 2026-10-13，3.2 第 2 条；W5，变异 `T4.14`） |
| K31 | P10 评审第 6 节 | 最后一个正的 `tabIndex`（M4、M6、M7）改完之后删除 `getTabIndex` 和 tab 序号的常量 | 交给 M4、M6、M7（交接的键盘一节：M4 第 7 节、M6 第 3 节、M7 第 3 节），最后一个删去正的 `tabIndex` 的 M 删除 |
| K32 | P11 评审第 6 节 | M4–M8 各自的 `AlertModalCore` 调用方的 A-M2；它们页面上 `overflow-hidden` 下的焦点轮廓 | 交给各 M（各交接） |

收尾自己找到的（每条写明落点）：

| # | 发现 | 去处 |
|---|---|---|
| F1 | 只在打开时才挂载的弹窗，后面的页面照旧能操作：Headless UI 的 `Dialog` 在挂载之后才找到它的主树（`MainTreeProvider` 的隐藏 `span` 经回调 ref 写入状态，晚于 `Dialog` 自己的 `inert` 副作用，而后者的依赖不再变）。31 处条件挂载（`inv/condmount.tsv`） | Task 1：`ModalCore` 从挂载之后的那次渲染打开（2.5） |
| F2 | Headless UI v2 的 `Dialog` 在没有 `autoFocus` 的元素时把焦点放在弹窗自己身上：API 令牌的新建弹窗打开时焦点不在 Title 上（Plane 原来也不在） | 不改（行为与原来相同）；C11 看一遍 |
| F3 | 焦点回到带提示的图标按钮时，提示随键盘焦点打开，下一次 Escape 先关提示 | 不改（提示的规则）；S6 核对这个顺序 |
| F4 | 侧边栏渲染两份（主侧边栏和浮出的副本）；副本透明、不接指针，但不 `inert`：Tab 和读屏都走到看不见的那一份；收起的侧边栏同样 | Task 8：不显示的一份 `inert`（S8） |
| F5 | 九处 `IconButton` 嵌在菜单自己的按钮里（按钮里有按钮，两个停留点） | M3 的项目一行 Task 8；M4 3、M6 2、M7 3 交给它们（交接第 7 节、M6 第 3 节、M7 第 3 节） |
| F6 | 侧边栏项目一行的 `Disclosure.Button` 名为"Open project menu"，每一行都一样 | Task 8：删去 `Disclosure.Button` 的 `aria-label`，按钮以项目为名（`Logo` 的图标 `aria-hidden`，K3g），修复轮 1 删去这个按钮，一行只有以项目为名的链接，说出是否展开；展开箭头照旧名为打开、收起；S8 以项目的名字找到一行（变异 `T8.13`）；P1、P2 中与侧边栏的一行同名的卡片和面包屑改在页面内容中找（2.9） |
| F7 | Base UI 的 `Toast.Close` 是 `aria-hidden="true"` 而 `tabindex="0"`：Tab 能到、读屏读不到 | 交给 M8（交接第 4 节）：它在 Base UI 里，不在 nerve 的代码里 |
| F8 | `@nerve/ui` 的 `AlertModalCore` 的按钮默认值是英文（`@nerve/ui` 不依赖 i18n） | M3 的两个删除确认框和 M2 的令牌确认框传经 `t()` 的文字；其余调用方交给各 M，最后改为必传交给 M8（第 3 节第 17 条） |
| F9 | 日期都按英文格式化（首页的日期、日期筛选的弹窗、项目筛选中自定义日期的标签） | 交给 M8（交接第 3 节）：全应用一个决定 |
| F10 | 命令面板打开之后约 200 毫秒之内输入的字被清空（打开时的重置，Plane 原有） | 交给 M8（交接第 4 节） |
| F11 | 页头（每个工作区页面）的帮助菜单、账户菜单的按钮里又是按钮，帮助菜单的没有名字；通知链接没有名字、提示是英文"Inbox" | 帮助菜单、账户菜单交给 M8（交接第 4 节）；通知链接交给 M7（交接第 3 节） |
| F12 | `FilterHeader` 的展开按钮没有名字，`FilterOption` 的选中状态读屏读不到（M4 的组件，M3 的筛选也用） | Task 12 在根上改（2.9）：成员页的筛选改为弹层之后，它们是两个成员页上的停留点；展开按钮以标题为名、`aria-expanded`，选项 `aria-pressed`（P5、S7，变异 `T12.20`–`T12.22`）。原来交给 M4 |
| F13 | 收集箱、收藏夹、视图、Webhook 的页面上的英文；`app/not-found.tsx` 的英文 | 交给 M7、M8（各交接） |
| F14 | `useProjectColumns`、`useMemberColumns` 的 `content` 表头从不渲染（`thRender`） | 不做：渲染的是 `thRender`，`content` 只是表格的数据结构 |
| F15 | 默认状态的名称（新项目的 Backlog、Todo 等）是 nerve 写进数据库的英文 | 不做：是数据，不是界面的文案；负责人 2026-10-13 决定照旧用英文，不交出（3.2 第 3 条） |
| F16 | 工作区的地址（第 12 条）之外，stores 的 router getter 照旧读 router store（`joinedProjectIds`、`workspaceProjectIds`、项目筛选的 `currentWorkspace*`、成员 store 的 `workspaceMemberIds` 等） | 不做：与 P10 对项目一侧的结论相同，store 的 getter 是读者的派生，页面经路由参数；写进 2.12 |
| F17 | 设置页的手机菜单（`settings/mobile/nav.tsx`，`relative z-50`）在手机的宽度画在每个 `ModalCore` 弹窗（`z-30`）之上；命令面板改经 `ModalCore` 之后也被它盖住（预检的 L8） | Task 2：菜单的容器、弹层和按钮降到 `z-20`，页面上的元素在弹窗的层之下（2.6）；M4 页面上 `z-50` 的元素写进 M4 的交接第 7 节，全应用的层叠顺序写进 M8 的交接第 2 节（Task 15） |

### 2.5 弹窗：`ModalCore` 的重写（Task 1）

**原来的样子**（`@nerve/ui` 的 `modals/modal-core.tsx`）：`Transition.Root` 包着 `Dialog`，`Dialog` 只在打开时挂载。Headless UI 2.2.10 的 `Dialog` 在挂载时把它的"主树"之外标为 `inert`，主树由 `MainTreeProvider` 的一个隐藏 `span` 经回调 ref 找到，晚于 `Dialog` 自己的 `inert` 副作用；那个副作用的依赖不再变，所以第一次打开时后面的页面既不 `inert` 也不隐藏，只在弹窗里的另一层（下拉框、表情）开关之后才变（P10 的缺陷 ii；原型的探针 `spike/zz-spike-dialogs.spec.ts`：建项目的弹窗中表情弹层关上之后，Tab 从弹窗走进后面的侧边栏）。

**改法**：`Dialog` 一直挂载，`open` 由调用方的 `isOpen` 决定；过渡改用 `DialogBackdrop`、`DialogPanel` 的 `transition`（`data-closed`、`data-leave` 的类，时长照旧 300/200 毫秒）；面板的时长只给进入和离开（`data-enter:duration-300 data-enter:ease-out`、`data-leave:`），调用方自己的过渡照它自己的时长（M4 的工作项弹窗变宽 150 毫秒；Task 1 原来把 `duration-300 ease-out` 放在面板的基本类里，tailwind-merge 留下它，那个变宽成了 300 毫秒：最终评审的 A2，修复轮在根上改，S6 看打开之后的面板是默认的 150 毫秒，变异 `FW.6`）。`ModalCore` 自己从挂载之后的那次渲染才打开（`mounted` 状态在副作用里设为真，`open={isOpen && mounted}`）：调用方只在打开时才挂载的弹窗（31 处，`inv/condmount.tsv`，例如成员页的移出确认框）也是先挂载、后打开，`Dialog` 这时已找到主树（F1）。组字时的 Escape：面板的 `onKeyDown` 在 Escape 是组字的时阻止默认，Headless UI 的 `useEscape` 因此不关（冒泡的阶段：弹窗里的控件先拿到它，选择的列表照旧收起自己）；Task 10 把判断换成共用的 `isComposing`（2.11）；最后一轮的跟进把这个处理移到 `Dialog` 元素上，没有 `handleClose` 时 Escape 也阻止，它的第二个跟进让一个 Escape 只由最里层的弹窗决定（2.17 第 4 条）。`handleClose` 照旧可选：不传时 `ModalCore` 在 Escape 和点外面都不关（9 个调用方：M3 的建项目和邀请成员，M2 的 API 令牌的新建，其余是 M4、M6–M8 的，附录 A.3；其中 7 个由自己的 `useKeypress` 在 Escape 时关，2.17 第 4 条）。

**保持的规则，各有会失败的检查**（附录 A.2 的 `T1.*`）：

| 规则 | 检查 |
|---|---|
| 打开时后面的页面 `inert`、`aria-hidden`，关上之后都恢复 | `e2e/fixtures/dialogs.ts` 的新函数 `pageBehindHidden(page)`（主树的 `body` 子元素有 `inert` 和 `aria-hidden`）：P4（删除项目，第一次打开即隐藏）、P6、P7（删除确认框）、W7（成员页的移出确认框是条件挂载的，扣住移出的请求时仍隐藏，`T1.6`）、S6 |
| Tab 在弹窗里转 | P6、P7 的删除确认框：从取消起按 Tab，次序是删除、取消，再回到删除（`tabCycle`；原来确认按钮的 `tabIndex={1}` 让 Tab 先到它，走过最后一个就离开弹窗，`T1.2`） |
| 请求在路上时关不掉（F-1） | 已有的 `closedByEscape`、`closedByBackdropClick` 在扣住请求时（P4、P6、P7、W7，`T1.4`） |
| 组字时的 Escape 不关 | 已有的 `closedByComposingEscape`（P4 的删除项目，`T1.5`） |
| 关上之后焦点回到打开它的控件 | P4、P6：关上之后打开它的按钮有焦点 |
| Escape 和点外面关上（传了 `handleClose` 的） | 已有的 `closedByEscape`、`closedByBackdropClick`（`T1.3`） |

**弹窗之外渲染的东西**（brief 的"portals become inert"；附录 A.3）：Headless UI 只把主树标为 `inert`（`Dialog` 的 `useInertOthers` 只取主树的 `body` 子元素），`body` 的其余子元素被当作"根容器"：焦点陷阱和点外面的判断都允许它们。弹窗里打开的列表、选择器和提示经 `createPortal` 或 Base UI 的 portal 渲染成 `body` 的另一个子元素，所以照旧能点、能读。原型逐类核对（附录 A.3）：`CustomSearchSelect` 的面板（添加项目成员）、`CustomSelect` 的列表（邀请的角色、建项目的网络）、Base UI 的表情弹层（建项目）、提示的区域（`role="region"`、`aria-live`）都不 `inert`、不 `aria-hidden`，能点；弹窗留着时被拒绝的提示照旧显示并被读出（A-M2；`dialogs.ts` 的新函数 `announced` 看提示在不在 `aria-live` 的区域里）。

**W8 的一处检查跟着改**：W8 的页面版本原来在项目导航的弹窗打开时用 `getByRole` 读后面的侧边栏；后面的页面现在 `aria-hidden`，`getByRole` 读不到它，所以改为关上弹窗之后再读（检查改了，页面没有改）。

`AlertModalCore` 的确认按钮去掉 `tabIndex={1}`（`@nerve/ui` 的上限 15 → 14：它的那条 `tabindex-no-positive` 没有了）。

**弹窗的名字**（最终评审的 I1，收尾的修复轮）：Headless UI v2 的 `Dialog` 只以它的 `DialogTitle` 为名（`aria-labelledby`），普通的标题不给弹窗名字，读屏读出一个没有名字的对话框；原来只有邀请成员、快捷键和切换账户三个弹窗直接用 `DialogTitle`。`@nerve/ui` 在 `ModalCore` 旁边导出 `ModalTitle`（`modal-core.tsx`：它就是 `DialogTitle`，`h3`），弹窗的标题只有这一种写法：`AlertModalCore` 的标题经它（它的 13 个调用方，M4–M7 的在内，都有了名字），M2、M3 每个弹窗的标题经它（`ConfirmWorkspaceMemberRemove` 的移出、两处离开和邀请的删除，删除工作区，项目的删除、离开、加入、归档和恢复，项目成员的移出和添加，自定义范围，项目导航（原来是 `h2`），API 令牌的新建的两步，停用账户），三个直接用 `DialogTitle` 的也改经它。没有看得见的标题的两个以只给读屏的标题为名（`className="sr-only"`，不加第二个看得见的）：建项目的两步（"Create project"，表单的顶上是封面）和个人设置（"Settings"，各页有自己的标题）。检查（`expect(modalDialog(page)).toHaveAccessibleName(…)`）：P6 删除状态、P7 删除标签、W11 经菜单离开（访客和唯一的管理员）、W7 在成员页离开和移出、P4 删除、归档和恢复项目；打开别的弹窗的故事各加一行：W3 删除工作区（`confirmDeletion`）、W4 删除邀请、P2 加入、P5 添加成员、移出、离开（成员的确认框和访客的弹窗）、P3 自定义范围、W8 项目导航、P1 建项目、A11 新建和撤销令牌（生成之后是"Key created"）、A12 停用账户、S6 个人设置和其上的撤销确认框、A6 切换账户、W4 邀请成员（`sendInvitations`）。W11 不从成员页离开：成员页的离开由 W7 看住。M2、M3 的弹窗都有故事打开，每个都有这样一行。变异 `FW.1`（`AlertModalCore` 的标题回到普通的 `h3`，P6、P7 发现）、`FW.2`（`ConfirmWorkspaceMemberRemove` 的标题回到 `h3`，W11 发现）。M4–M8 自己的弹窗交给它们：M8 的交接第 4 节写这条规则和命令面板、Webhook 的弹窗，M4 第 7 节、M6 第 3 节、M7 第 3 节逐个列出以普通标题或没有标题的弹窗。共用的自定义日期的弹窗（`core/filters/date-filter-modal.tsx`，M4 的文件，9 个调用方，M3 的项目列表的筛选的"自定义"在内）像 `AlertModalCore` 一样在根上改（修复轮的后续一轮，再评审的裁定 4b 和 m3）：它没有看得见的标题（顶上是选种类的下拉框），以调用方给的 `title` 为名（只给读屏的 `ModalTitle`）；下拉框的那句原来是 `title` 和英文的种类名拼成的（"创建日期 after"），改为每种一个带 `{title}` 的键（`date_filter.before`、`after`、`range`："{title} before"、"{title}早于"等），范围的说明（"After:""Before:"）和两个按钮（"Cancel""Apply"）经 `t()`；它的下拉框以下标为 `key`（web 的那条 `no-array-index-key`），改为种类，web 的上限 293 → 292。S7 在项目列表的筛选中打开它，核对名字"创建日期"、下拉框的"创建日期范围"、"晚于：""早于："和"取消""应用"（变异 `FW.29`–`FW.32`），后续第二轮加上下拉框的三个选项（"创建日期早于""创建日期晚于""创建日期范围"，变异 `FW.35`；2.13）；两个日历的月份、星期和控件的名字仍是英文，归 M8 的日期的决定（M8 的交接第 3 节）；M4、M6、M7 的调用方传的 `title` 是写死的英文，交给它们（各自的交接）。

### 2.6 直接用 Headless UI 的三个弹窗（Task 2）

命令面板（`power-k/ui/modal/wrapper.tsx`）、快捷键（`power-k/ui/modal/shortcuts-root.tsx`）和切换账户（`onboarding/switch-account-modal.tsx`）原来直接用 Headless UI 的 `Dialog` 和 `Transition`，有 2.5 的同一个缺陷。三个都改经 `ModalCore`：

- 快捷键：搜索框去掉 `tabIndex={1}`（P10 的 F-18），打开时焦点照旧在搜索框上：`autoFocus` 照 Task 12 的项目筛选写明理由留着（`oxlint-disable-next-line`，第 3 节第 2、20 条），这个文件的两条警告都没有了，web 的上限 303 → 301。标题和搜索框的占位经 `t()`（已有的 `keyboard_shortcuts`，新键 `power_k.search_shortcuts`）。关闭按钮有名字（`common.close`），放在标题（修复轮之后是 `ModalTitle`）之外、标题的旁边：原来它在 `Dialog.Title` 里、没有名字，弹窗的名字是"Keyboard shortcuts"；S6 断言弹窗的名字正是标题（变异 `T2.5`：按钮回到标题里，名字多出"Close"）；
- 切换账户：退出的请求在路上时关不掉（F-1：`handleClose` 在 `switchingAccount` 时为空）；层级随 `ModalCore` `z-20` → `z-30`，宽度 `sm:w-[40rem]`（上下 `sm:my-8`）→ `sm:max-w-2xl`（附录 A.8）。邮箱两边的说明原来由两个键拼成（`description_before_email`、`description_after_email`）：Task 4 改为一个带 `{email}` 的键，经 `Translated`（它在 Task 4 才有），两个旧键在两种语言中删除（vitest `switch-account-modal.test.tsx`，变异 `T4.12`）；
- 命令面板：层级随 `ModalCore` 是 `z-30`（原来它的 `Dialog` 是 `z-50`）；web 中 `z-40` 的只有看板拖动时的删除区和右键菜单的项（M4 的页面），都不与面板同时出现；`z-50` 的页面元素见下面的"层叠的顺序"。它一直挂载、关着（`power-k/projects-app-provider.tsx:94` 照 `isPowerKModalOpen` 传 `isOpen`），第一次打开时后面的页面就 `inert`、隐藏（S6 的 `pageBehindHidden`）。离页面顶的距离随 `ModalCore` 的上方位置：原来 16 像素（640 像素以上 24 像素，`p-4 sm:p-6`），现在 40 像素（`my-10`），768 像素以上照旧 80 像素（附录 A.8）。命令面板自己的命令文字是共用的英文，不在收尾的范围里（P11 的英文范围是 M3 的页面），写进 M8 的交接第 3 节（全应用的文案）。
- API 令牌的新建弹窗原来传 `handleClose={() => {}}`，与不传相同，删去。

新的故事 S6（`e2e/stories/smoke/s6-dialogs.spec.ts`）：命令面板和快捷键列表是模态的（打开时后面的页面 `inert`、隐藏，Tab 不出去，Escape 关上，页面恢复），快捷键弹窗的名字正是它的标题；在设置弹窗上再打开撤销令牌的确认框：设置弹窗在它后面 `inert`、隐藏，Escape 只关上面的一个，焦点回到原处，然后先关那个按钮的提示（F3），再关设置弹窗。A6 核对切换账户的弹窗在退出被扣住时关不掉。

两处没有写成变异，理由写在这里：提示不经 `BaseToast.Portal`（`AppProvider` 把它渲染在 `body` 下，它本来就是 `body` 的另一个子元素，从不在主树里）；命令面板一直挂载、关着（`power-k/projects-app-provider.tsx:94`），它第一次打开时后面的页面隐藏由 S6 的 `pageBehindHidden` 断言，与别的弹窗是同一个 `ModalCore`（`T1.1` 看住它）。

**层叠的顺序**（预检的 L8，F17）：每个 `ModalCore` 弹窗是 `z-30`；弹窗里的下拉框经 portal 渲染，也是 `z-30`，靠 DOM 的次序显示在弹窗之上，所以不抬高 `ModalCore`。规则：**页面上的元素在弹窗的层（`z-30`）之下**。设置页的手机菜单（`settings/mobile/nav.tsx`，容器 `relative z-50`）在手机的宽度画在每个弹窗之上（它 `inert`、`aria-hidden`，只是看得见）；命令面板原来是 `z-50`，改经 `ModalCore` 之后也被它盖住。收尾取修法 (b)：Task 2 把菜单的容器、弹层和按钮降到 `z-20`，注释写明这条规则。条件先核对过（`$M3TMP/closeout-tools/zprobe/`）：

- `zgrep.py`（`zgrep-before.txt`、`zgrep-after.txt`）：设置页的路由和它们用到的组件目录中 `z-20` 及以上的只有标签颜色的弹层（`z-20`，在 `z-10` 的 `Popover` 之内）、页头（`z-[27]` 和它里面的 `z-30`、`z-20`）、项目页标签导航的右键菜单（经 portal，`z-30`，不在设置页上）和这个菜单的三处 `z-50`（之后是 `z-20`）。个人设置是弹窗，没有这个菜单。
- 探针 `zz-zprobe.spec.ts`（跑完删除，不在 plan 中；`before.json`、`after.json`）：在 390×844 打开 12 个设置页（工作区的 general、成员、Webhook，项目的 general、成员、状态、标签、迭代、模块、视图、收集箱、自动化）的菜单，`elementFromPoint` 在弹层的 11×11 个点和按钮的中心都落在弹层里，`z-50` 时和 `z-20` 时相同；`z-20` 及以上的其余元素（顶部的加载进度条、页头）都不与弹层重叠。
- 截图（`shots/before-*.png`、`after-*.png`）：打开的菜单之前之后相同；命令面板和成员页的邀请弹窗打开时，之前菜单的按钮画在弹窗之上，之后被弹窗盖住。

S6 不加 `elementFromPoint` 的检查：后面的页面 `inert`，`elementFromPoint` 不命中 `inert` 的元素，菜单在 `z-50` 时它在按钮的中心照旧给出弹窗，这个检查看不出缺陷（探针核对过）；证据是截图。M4 的交接第 7 节写出 M4 页面上 `z-50` 及以上的元素和这条规则，M8 的交接第 2 节的发布核对加全应用的层叠顺序（Task 15）。

### 2.7 离开工作区的入口（Task 3）

**nerve 的规则**（`POST /api/v0/workspaces/{slug}/leave`，M3 设计 9.2、P5a）：每个有效成员都能离开，访客在内；唯一的管理员离开时 nerve 拒绝（`workspace.sole_admin`，409）；是某个有其他成员的项目的唯一管理员时也拒绝（`project.sole_admin`，409），整个离开回滚。后一条没有故事从离开的入口走到，由接口一层的 Go 测试看着（P5a、P5b）：`server/internal/bootstrap/ending_test.go` 的 `TestAnEndingEndsTheMembershipsAndLeavesNoInvitation`（离开的一支得到 409 `project.sole_admin`，每张表一行不变），前一条是同一个文件的 `TestTheOnlyAdminCannotLeave`，两个问题码到 HTTP 的回答在 `workspace/adapter/http/members_test.go` 的 `TestLeaveWorkspaceRefusals`。页面经同一条拒绝的路径给出 nerve 的说法（`error-messages.ts` 把 `project.sole_admin` 映射为 `errors.project_sole_admin`），确认框留着，与 W11 的唯一管理员走的相同。

**页面**：侧边栏的工作区菜单（`workspace/sidebar/workspace-menu-root.tsx`，只在页头 `navigation/top-navigation-root.tsx` 用）加"离开工作区"一项，每个角色都有。它打开成员页离开时的同一个确认框（`ConfirmWorkspaceMemberRemove`，经新文件 `workspace/leave-workspace-modal.tsx`），经同一个命令（`useMembershipChanges` 的 `leave`）：成功之后只在发出它的会话里跟进（`followInSession`），去成员页离开之后去的地方（另一个工作区，或没有工作区时新建工作区的页面）；nerve 拒绝时确认框留着，原因在共用的拒绝提示里（A-M2）。确认框挂在菜单之外（菜单在选中一项时关上，挂在里面的确认框会跟着没有，`T3.5`）。菜单原来有一个没有调用方的"sidebar"写法，删除（216 → 205 行；之后的修复轮和 Task 11 又改到它，收尾的头上 207 行）。菜单的按钮在键盘取得焦点时显出 `@nerve/ui` 的选择框那样的内圈轮廓（Headless UI 的 `data-focus`；菜单的根裁掉按钮之外的部分，所以在边内），新建工作区、离开工作区、退出三项在方向键或指针选中时显出底色（`data-focus:bg-layer-transparent-hover`；原来只在指针悬停时，方向键选中的一项、Tab 到达的按钮都看不出来：Task 3 的实现者找到，控制者裁定在 Task 3 改），菜单中工作区的一项（`workspace/sidebar/dropdown-item.tsx`）同样：别的工作区的显出悬停的底色，当前工作区的从 `bg-layer-transparent-active` 深一级到 `selected`（原来当前的那一项选中时不变，而键盘打开菜单时先选中的正是它；控制者同样裁定在 Task 3 改）。

**A-M2 在成员页**：`useMembershipChanges` 的 `remove`、`leave` 和 `useInvitationChanges` 的删除收一个 `done`，只在成功的跟进中调用；`ConfirmWorkspaceMemberRemove` 不再自己关上。成员页的移出、离开和邀请的删除被拒绝时，确认框留着（原来关上；邀请的一行与成员的一行共用这个确认框，收尾找到）。离开的确认框的标题经 `t()`（`workspace_settings.settings.members.leave_title`）。

**确认框的对象**（Task 3 的修复轮，评审的 I1；负责人 2026-10-13 的 B，第 3.2 节第 4 条）：浏览器的后退、前进（工具栏、鼠标的侧键、Android 的返回手势）不受 `inert` 和弹窗的约束。`[workspaceSlug]` 的布局原来不以 slug 为 key，项目的两个布局不以项目为 key，从 /acme 后退到 /beta（或从一个项目后退到另一个项目的同一种页面）时其下的组件留着，开着的确认框也留着，作用于路由新指向的那一个：菜单的离开在 Beta 上问"离开工作区？"并离开 Beta，成员页的移出在 Beta 的成员页上移出，设置页的归档归档 Ops。修复轮 1 让离开和移出两个确认框各自记住打开时的工作区；它的清点（Task 3 的报告）在 M3 的弹窗中另找到 7 个同样的和 3 个靠输入名称挡住的（第 3.2 节第 4 条）。负责人选 B，在根上改一次：工作区的内容（`app/(all)/[workspaceSlug]/layout.tsx` 的 `WorkspaceContentWrapper`：页头和它的工作区菜单、`GlobalModals`、页面）以路由的 `workspaceSlug` 为 key；项目的页面（`(projects)/projects/(detail)/[projectId]/layout.tsx`）和项目的设置（`(settings)/settings/projects/[projectId]/layout.tsx`）整个返回的内容以路由的 `projectId` 为 key（项目页的标签栏和它的离开确认框在 `ProjectAuthWrapper` 之外，所以 key 在返回的根上，不只在 `Outlet` 上）。key 取自路由的参数，不取自 store；每个 key 有一句注释说明为什么（总体设计 7.7 的"状态按 id"：一次切换，后退、前进也是，不把弹窗或状态带进另一个工作区或项目）。换工作区、换项目时其下重新挂载，开着的确认框和组件的状态都不带过去。修复轮 1 的两处各自的记法撤回，菜单和成员页回到普通的状态。key 结束的是组件的状态；开关放在 store 里的弹窗在 key 之上，要由渲染它的宿主结束（修复轮 3，再评审的 I1；控制者的裁定：受范围约束的界面状态随它的 key 结束，store 持有的开关由宿主在卸载时关上）。`ProjectsAppPowerKProvider`（`(projects)/layout.tsx`、`(settings)/layout.tsx`）在工作区的 key 之下、项目的 key 之上，自己是命令面板的宿主，又渲染另外三个宿主，它们的开关都在命令面板的 store（`command-palette.store.ts`）里：M3 的 `modals/workspace-level.tsx` 的 `WorkspaceLevelModals` 渲染创建项目（`isCreateProjectModalOpen`；项目页的 Add Project、卡片列表、侧边栏的空列表、首页的没有项目、设置的没有项目、power-K、新手引导打开它），它的一个 `useLayoutEffect` 清理在它随工作区的内容卸载时、下一个工作区绘制之前关上它渲染的这一个开关（原来后退到 Beta 的项目页时这个确认框又打开，在 Beta 里创建项目：再评审的探查）；M4 的 `WorkItemLevelModals`（创建、删除工作项）和 M6 的 `ProjectLevelModals`（创建迭代、模块、视图）在项目的 key 之上，是它们的 Plane 文件，按名字交给它们（Task 15：把宿主移到项目的 key 之下或在项目的范围结束时关上开关，并在卸载时关上；接上页面时加后退的检查）。`GlobalModals` 的个人设置弹窗的开关也在 store 里，但它属于账户、不属于工作区，跟到别的工作区无害，不算 key 盖住的。命令面板（power-K，收尾的 Task 2 的弹窗）和它的快捷键列表的开关在 power-K 的 store（`power-k.store.ts`）里，原来开着时后退到别的工作区，它们在那里重新打开（修复轮 3 的探查），面板还可能显示它在前一个工作区找到的（搜索的结果、最近的页面、它的页），选中一项就在 Beta 的页面上作用于 acme。同一条规则（控制者的裁定：每个 store 持有的弹窗开关由它的宿主在卸载时关上）：`power-k/projects-app-provider.tsx` 的 `ProjectsAppPowerKProvider` 以同样的 `useLayoutEffect` 清理关上面板（`isPowerKModalOpen`）并清掉它的页（`activePage`，面板自己关上时由它的弹窗清掉，宿主卸载时弹窗已经不在），`power-k/global-shortcuts.tsx` 的 `GlobalShortcutsProvider` 关上快捷键列表（`isShortcutsListModalOpen`），注释写明这条规则。嵌套的 id（`[issueId]`、`[cycleId]`、`[moduleId]`、`[viewId]`、`browse/[workItem]`、`profile/[userId]` 等）没有 key，各 M 接上那一页时以页面自己的 id 给它的子树 key（交接写明）。M4–M8 的交接各加一句：属于一个工作区或项目的界面状态放在这些布局之下，不要放到它们之上（Task 15）。

**已经发出的请求**：切换之前已经发出的请求，切换之后照旧跟进。例如离开的请求在路上时后退到别的工作区，nerve 答应之后离开的跟进（`followInSession` 的 `navigate`）照旧执行，去成员页离开之后去的地方。这是接受的行为：请求的对象在发出时就定了（离开的是发出时的工作区），跟进只是它的结果；确认框在请求路上时关不掉（F-1），后退带走的只是确认框，不是请求。

**切换时的请求和看得到的不同**：经菜单换工作区、经侧边栏换项目、项目设置之间的移动和它们的后退，改动之前之后发出同一组请求，没有新的（W2，附录 A.4）；重新挂载带来的看得到的不同写在附录 A.8。

**测试**：两个 hook 的 vitest 照新的 `done`（成功时调用、被拒绝时不调用、换账户之后不调用）；W11 的页面版本：访客从菜单离开（键盘：按钮显出轮廓，`T3.9`；打开时先选中的当前工作区的一项深一级，`T3.12`；End、上、Enter 到达这一项，方向键选中的一项显出底色、别的不显，`T3.8`；扣住离开的回答时双击"离开"只发出一次请求，确认框的取消不可用，Escape 关不掉它，变异 `T3.7`），他的成员关系结束，页面去新建工作区；唯一的管理员从菜单离开被拒绝，原因在提示里，确认框留着，取消之后焦点回到菜单的按钮（`T3.10`：打开它的按钮在弹窗开着时重建，焦点就回不去），他的另一个工作区 Beta 的一项在方向键选中时显出底色（`T3.11`）；他从 Beta 经菜单到 acme 打开离开的确认框，后退到 Beta 时它关上、前进回来不再打开；从 Beta 的成员页经应用的链接到 acme 的成员页打开移出 gus 的确认框，一次后退两步回到 Beta 的成员页时它关上（两者看着工作区的 key：`T3.13` 去掉它，菜单的一例先失败；成员页的一例在同一个 key 下，没有自己的改法，原来的 `T3.14` 收进 `T3.13`；"前进回来不再打开"没有能单独让它失败的变异：key 一换，子树重新挂载，确认框的状态不在子树之外，后退时关上的确认框前进时只能是新的）；P3：Web 的设置的归档确认框开着，后退到 Ops 的设置（同一个布局）时关上（`T3.16`，项目设置的 key）；P8：访客在 Docs 的页头打开离开的确认框，后退到 Web 的工作项（同一个布局）时关上（`T3.17`，项目页面的 key）；W11 另从 Beta 的项目页到 acme 的（路由自己的移动）打开 Add Project 的创建确认框，后退到 Beta 的项目页时它关上（`T3.18`：宿主卸载时不关上，即修复轮 2 的样子）；又从 acme 的项目页以各自的键打开命令面板和快捷键列表，后退到 Beta 的项目页时各自关上（两个宿主，各一个检查：`T3.19` 去掉面板的宿主的清理，`T3.20` 去掉快捷键列表的）；W7：唯一的管理员在成员页离开被拒绝时确认框留着；W4：删除一个已被删除的邀请被拒绝时确认框留着。**W2（每个角色的挂载清单）**：菜单在管理员、唯一的管理员、成员、访客下都有这一项，首页的挂载清单不变，打开菜单不发请求（一次性的清单，附录 A.4；W7、W11 的页面版本看成员、唯一的管理员和访客；"打开菜单不发请求"由 S2 常驻看住：`mounts.ts` 的 `WORKSPACE_MENU`，`T3.15`）；W3（会话切换）：离开的跟进经 `followInSession`，hook 的 vitest 的"换账户之后"一行。

### 2.8 M3 页面上的英文和角色名（Task 4、5、6、12、13）

M3 页面上写死的英文都经 `t()`，en 和 zh-CN 各加同样的键（`make lint-web` 的键一致检查）。分五个 Task：工作区的页面（Task 4）、项目的弹窗和设置（Task 5）、状态和标签的设置页与角色名（Task 6）、项目列表页和它周围（Task 12）、项目设置的标题和其余页面（Task 13）。第 12、13 个 Task 由收尾自己的扫描找到（`inv/hardcoded.py`、`english2.py` 对 M3 的页面：P9–P11 的清单之外的英文）。

**一句话里带名字**：一个键是一整句，名字是占位（`{name}`），中文的语序由文案决定；名字照旧加粗。新文件 `components/common/translated.tsx`（`Translated`：把键的文字按占位切开，占位换成调用方给的节点，`Children.toArray` 给它们 key；vitest `translated.test.tsx`）。原来几处把英文的前后两半拼在名字两边。

**角色名只有一个来源**（K2）：`ROLE_DETAILS[role].i18n_title`；`@nerve/utils` 的 `ROLE`、`getUserRole`（`permission/role.ts`、`permission/index.ts`）删除。工作区成员的一列、邀请的一行、项目成员的下拉、编辑器的提及卡片（`editor/embeds/mentions/user.tsx`）、工作区菜单都经它。

**几处顺手的改动**：首页的问候原来由两个词拼成（"good"+"morning"，名字是英文语序的名和姓），中文的"good"也译作"早上"，读作"早上 下午""早上 晚上"：改为每个时段一个带 `{name}` 的键（"Good morning, {name}"、"早上好，{name}"），名字是显示名，与 Task 4 其余带名字的句子相同（S7，变异 `T4.13`）；已拒绝的邀请页的标题改为不对读者说话的一句（"This invitation was declined." / "这份邀请已被拒绝。"，负责人 2026-10-13，3.2 第 2 条；W5，变异 `T4.14`）；状态组的标题原来是小写的键（"backlog"），读屏读到的是键：改为组的名字（`STATE_GROUPS[g].i18n_label`，C9）；规模的选项和 general 页的规模经 `ORGANIZATION_SIZE_I18N_LABEL`（`@nerve/constants`）；两处装饰的图片 `alt=""`；忙时的"Leaving..."、"Joining..."改用共用的"Leaving"、"Joining"（W17）；项目卡片上访客看到的"Joined"、不是成员的人看到的"Join"按钮经 `t()`（`project_dialogs.joined`、`common.join`），设置的链接只有一个 `aria-hidden` 的图标，原来没有名字，现在以项目为名（"{name} settings"，与侧边栏的一行、"Remove X"同一个做法；`card.test.tsx`，变异 `T5.15`–`T5.17`、`T5.23`）；删除和离开项目时要输入的词只在常量 `CONFIRMATION` 里，输入框的提示和离开的不一致提示经 `{confirmation}` 说出它（原来英文的离开提示让人输入"leave project"，比对却要"Leave Project"；P4、P5，变异 `T5.20`、`T5.21`）；成员下拉框的"无"按页面上的词搜索（S7，变异 `T5.19`）；"Delete Label" → "Delete label"；邀请页、新建工作区、新手引导的标题经 `PageHead`（布局的英文 `meta` 删除）；提示区域的名字由 Base UI 的英文"Notifications"改为经 `t()`（`@nerve/propel` 的 `Toast` 收 `label`，`app/provider.tsx` 的 `AppToast`）；没有项目时的设置页的"Start your first project"只给 nerve 让建项目的人，工作区的管理员和成员（`project.create`，与首页的空状态同一个判断），原来访客也看到，点了打开建项目的弹窗，提交时被拒绝（P1：访客看不到，成员看得到；变异 `T13.13`、`T13.15`）；自动归档的自定义范围被拒绝时留着、说出原因（A-M2；P3，变异 `T13.12`），月数空着时什么都不发（`required: true`；S7，变异 `T13.14`）。

**`AlertModalCore` 的按钮**：它的默认值是英文，`@nerve/ui` 不依赖 i18n（F8）。M3 的两个删除确认框（状态、标签）照 M2 的令牌确认框传经 `t()` 的文字；其余调用方在 M4–M8（第 3 节第 17 条）。

**项目的筛选**（Task 12）：负责人和成员两个筛选原是同一个文件的两份（`lead.tsx` 是 `members.tsx` 的副本），删去 `lead.tsx`，`FilterMembers` 收 `title`；筛选的名字由 `@nerve/constants` 的 `PROJECT_FILTER_I18N_LABEL` 给下拉框和已选筛选的一栏共用；网络和创建日期的选项按页面上的名字搜索；已选筛选的一栏中每个移除按钮有名字（"移除 X"）；成员页的筛选是项目列表的筛选所用的弹层（`FiltersDropdown`，2.9），它的按钮里不再嵌一个按钮（`menuButton` 里是看起来像按钮的文字）；项目列表的筛选的按钮是弹层自己的按钮，说出是否展开，Escape 之后焦点回到它（`FiltersDropdown` 的根，2.9）。

**删除的**（W13）：`project/form-loader.tsx`（项目的包装层只在有项目时显示设置页，加载的分支走不到）、`project/settings/helper.tsx`（功能列表的开关包了一层，把每个开关都叫"Toggle project feature"，Task 13 直接用 `Switch` 并以功能为名）、两个只为 Plane 的英文写的键（`workspace_settings.token_not_copied` 等，2.10）、`@nerve/constants` 的一个没有读者的日期选项（2.10）。

**测试**：新的故事 S7（`s7-chinese.spec.ts`，5 个页面测试，Task 4 起逐 Task 加或扩展；最终评审的修复轮的后续第二轮把项目的页面和筛选的两个测试移到 `s7-chinese-project.spec.ts`，2.13）：语言是中文的管理员看工作区的首页、菜单、项目页、general 页和成员页和它们的弹窗（Task 4：问候带显示名，快捷键弹窗的名字和搜索框是中文；之后的 Task 加侧边栏等）；项目的 general、成员、状态、标签页和它们的弹窗（Task 5、6）；邀请页（Task 6，`T6.16`）；筛选项目和成员（Task 12），同一个测试在 Task 13 加项目设置的标题、自定义范围和提示；新手引导的标题（Task 13）。vitest：改为读键的 6 个文件（`fake-i18n` 给键本身），新的 `project-dialog-texts.test.tsx`（加入、离开、移出的文字）和 `switch-account-modal.test.tsx`（切换账户的那句话是一个键，邮箱在其中；Task 4），`tab-navigation-visible-item.test.tsx`、`applied-filters/root.test.tsx`、`card.test.tsx` 加的。改了英文说法的故事（P2、P3、P5、W5）照新的说法（附录 A.8）。

**修复轮**（最终评审的 A1、A12、A14、A16）：M3 的三处 `CustomSearchSelect`（项目设置的负责人和默认负责人、添加成员的成员、项目页头的项目切换）传经 `t()` 的搜索框的占位、没有匹配和加载中的文字（S7 核对前两种，变异 `FW.3`–`FW.5`）；加载中的文字在故事里到不了（三处总是传现成的选项，下拉框从不在加载），没有检查。能不能建项目只有一个判断，`IUserPermissionStore` 的 `canCreateProject(workspaceSlug)`：工作区的管理员和成员，照 nerve 的 `project.create`，没有 slug 时不能（不退回 router store）。原来 7 处各写一遍 `allowPermissions([ADMIN, MEMBER], WORKSPACE, …)`：首页的没有项目、侧边栏的项目列表、扩展侧边栏、项目列表的页头和卡片、没有项目时的设置页、命令面板的新建项目（这一处不传 slug，读 router store 的）；vitest 核对管理员、成员、访客、不是成员和没有 slug（`permissions.store.test.ts`，变异 `FW.8`；P1 的 `T13.13`、`T13.15` 改为变异这个判断）。新建项目之后功能一步的那句原来由"congrats""created"两个键拼在项目的图标和名字两边，译好的"created"还被转成小写：改为一个带 `{name}` 的键 `project_dialogs.project_created`（"Congrats! {name} created."、"恭喜！{name} 已创建。"），经 `Translated`，占位的节点是项目的图标和名字；两个旧键删除（vitest `project-feature-update.test.tsx`，变异 `FW.10`）。状态组没有状态时的那句的占位 `{groupKey}` 改名 `{group}`：它是组的名字，不是键（那一句在页面上到不了，没有检查）。中文的说法各取一种（最终评审的 A17）：成员的移出一律说"移除"，菜单、按钮之外，标题、正文和拒绝的说明也是（"移除 Bob？""确定要从工作区中移除 Bob 吗？"，原来标题、正文说"移出"）；"此操作无法撤销"（离开工作区、删除令牌的原来是"撤消"；M4 的删除草稿照旧）；忙时的按钮是"……中"，与应用中别的一样（"加入中""设为默认中""停用中""切换中"，原来"正在加入""正在设为默认""正在停用""正在切换..."；修复轮的后续一轮把 M2、M3 页面上其余的五个也改成这样，再评审的 m2："恢复中""发送中""创建中""加入中""修改中"，原来项目的恢复"正在恢复"、邀请的"正在发送邀请"、新建工作区的"正在创建工作区"、受限的项目页的加入"正在加入项目"和 M2 的修改密码"正在修改密码"；S7 扣住邀请的回答，核对按钮说"发送中"，变异 `FW.33`；中文里余下的"正在……"是提示里的整句（主题的切换）和 M4、M6、M7 页面上的）；名字两边留空格（"移除 公开"，与"删除 {name}""编辑 {name}"一样，原来"移除公开"）；自动归档的月数前的话是"工作项关闭多久后自动归档"（原来"自动归档已关闭"，读作自动归档关上了）；加入项目的确认不再复述它的按钮（"确定要加入项目 Web 吗？"，原来接着说"请点击下方的“加入项目”按钮继续"，英文也是）；添加成员的下拉框是"选择成员"（原来"选择同事"，弹窗的提示是"请选择成员"）；提示的区域名为"消息提示"（原来"通知"，与通知页同名）；英文照旧"Notifications"（再评审的裁定 5）：英文的通知页叫"Inbox"（`en/notification.json`），没有别的东西叫这个名字，它又是提示区域通常的名字（Base UI 的英文默认值），而中文把收件箱里的项叫"通知"，区域叫"通知"就读作收件箱；S7 照新的说法。

### 2.9 名字和键盘（Task 7、8）

**`IconButton` 的名字在根上必传**（K3b，P11 的教训"共用组件的毛病在根上改"）：propel 的 `IconButtonProps` 的 `"aria-label"` 是必传的 `string`，`tsc` 让每个调用方传它。应用中 35 处（Task 7 改 28 处：M2 1、M3 6、M4 8、M6 6、M7 6，另有表情回应的按钮；Task 8 的项目一行删去 1 处，修复轮把项目列表标题旁的展开箭头改为不被读出的按钮，又少 1 处），都有名字：31 处经 `t()`；收集箱上一个、下一个工作项的 4 处是写死的英文（"Previous work item""Next work item"，`inbox/content/inbox-issue-header.tsx:315`、`:322`，`inbox/content/inbox-issue-mobile-header.tsx:123`、`:130`），那是 M7 的页面，它的英文已交给 M7（F13），这 4 处写进 M7 的交接第 4 节。表情回应的按钮收 `aria-label`（提示显示它），`EmojiReactionGroup` 收 `addReactionLabel`；回应的列表以表情为 `key`（原来以下标：propel 的那条 `no-array-index-key` 没有了，`@nerve/propel` 的上限 11 → 10）。`EmojiPicker` 的 `ariaLabel` 同样必传（Task 7 的预审修复）：下面的 `Logo` 隐去图标之后，选图标的按钮只显示图标，不给名字的调用方的按钮就没有名字；M3 的两处照旧（`aria_labels.project_icon`），视图的表单经 `t("aria_labels.view_icon")`，编辑器的标注块传英文的字面量"Callout icon"（`@nerve/editor` 不依赖 i18n，M8 的交接第 3 节）。只为名字改到的 Plane 文件 27 个（M2、M4–M7 和应用侧边栏的展开按钮），其中 24 个变长（第 3 节第 1 条的裁定，附录 A.5）。

**一行重复的控件以它那一行为名**（F6，Task 5 卡片上的"{name} settings"，Task 12 已选筛选的"Remove X"）：一行一个、每行都一样的控件，名字说出它是哪一行的（项目、成员、标签……），不是每行都一样的"Options"。M3 自己的三处由 Task 8 改（它重写这几处）：侧边栏项目一行的菜单（`workspace/sidebar/projects-list-item.tsx`）以项目的名字为名（`aria_labels.projects_sidebar.project_quick_actions`，"{name} quick actions"、"{name} 的快速操作"；原来每一行都是"Toggle quick actions menu"，这个键照旧由收藏和项目页头的菜单读，S8 以"Web quick actions"找它，变异 `T8.14`），项目成员页和标签页一行的菜单（`project/settings/member-columns.tsx`、`labels/label-block/label-item-block.tsx`）以成员的显示名（与移出、离开的确认框所用的相同）、标签的名字为名（`common.item_options`，"{name} options"、"{name} 的选项"；原来成员页的没有名字，标签页的每一行都是"Options"；P5 以"max options"、S7 以"Bug 的选项"和管理员的名字找它们，变异 `T8.15`、`T8.16`）。Task 8 的预审（控制者的裁定）找到 M3 的别的一行，一并改：工作区成员页一行的菜单原来没有名字，键盘取得焦点时既看不见也没有轮廓（`PopoverMenu`，`outline-none`、`opacity-0`），改为与项目成员页一行相同的 `CustomMenu` 的省略号按钮（`common.item_options` 以成员的显示名为名，`focus-visible:opacity-100`，浏览器的焦点轮廓；"Remove""Leave"随之是菜单项），W7 由 Tab 到达 bob 的菜单，核对名字、显示和轮廓（变异 `T8.19`–`T8.21`）；邀请一行的菜单原来没有名字，以邀请的地址为名（W4，`T8.22`）；标签一行的删除、状态一行的编辑和删除以它们的东西为名（`common.delete_item` "Delete {name}"/"删除 {name}"、`common.edit_item` "Edit {name}"/"编辑 {name}"；P7 的 Docs、P6 的 Review，`T8.23`–`T8.25`）；状态的"Mark as default"是看得见文字的按钮，名字以那几个字开头，后接状态（`project_settings.states.default.mark_item` "Mark as default: {name}"/"设为默认：{name}"，WCAG 2.5.3；默认的一个和正在设为默认的一个各只有一个，照旧以文字为名；P6、S7，`T8.26`）；状态组的添加以组为名（`project_settings.states.add` "Add a state to {name}"/"向 {name} 添加状态"；P6 的 `addTo` 以它找，`T8.27`）。Task 7 只为必传的名字改到的别的 M 的几处照这条规则写进交接，每一处写明已有的名字和一个带 `{name}` 的键（M6、M7 的菜单用这里加的 `common.item_options`）：M4 第 7 节，评论的菜单（`comments/quick-actions.tsx:72`）和每条评论的"Add reaction"（`comments/card/display.tsx:138`、`comments/comment-reaction.tsx:87`），以评论的作者为名；M6 第 3 节，迭代、模块一行的菜单（`cycles/quick-actions.tsx:141`、`modules/quick-actions.tsx:135`）；M7 第 3 节，视图一行的菜单（`views/quick-actions.tsx:94`）。

**收尾的键盘清单**（P11 第 5 节，K3a–K3g，F4–F6）：

- 颜色弹层（状态的表单、标签的行内表单）经新文件 `components/common/color-picker.tsx`：react-color 的 `TwitterPicker` 的输入框样式里 `outline` 改回浏览器的（`"revert"`），键盘取得焦点时有轮廓（P6 核对）。
- 状态的表单打开时焦点在名称上（`setFocus("name")`，P6 核对）。
- 侧边栏的项目列表："+"按钮 `opacity-0` 加 `group-hover`、`focus-visible` 时显示（原来 `hidden`，Tab 到不了）；项目一行的菜单改用 `CustomMenu` 的省略号按钮和 `menuButtonOnClick`（菜单的按钮里不再嵌一个 `IconButton`，一个停留点；原来的 `actionSectionRef` 和它的点外面检测删除），行在 `focus-within` 时显示；拖动的手柄是 `span`，不是停留点；展开箭头 `tabIndex={-1}`（行的链接做同一件事）。行的链接里原来另有一个按钮（`Disclosure.Button`），名为"Open project menu"，每一行都一样（F6）；Task 8 先删去它的 `aria-label`，修复轮 1 删去这个按钮（评审的 Minor 2：链接和它是两个停留点，都以项目为名）。一行只有链接一个停留点，以项目为名（`Logo` 的图标 `aria-hidden`，K3g），在折叠的模式中带 `aria-expanded`（点链接和点展开箭头一样展开、收起项目的页面，`handleItemClick`）；`command-palette.store.ts` 的 `getIsProjectListOpen` 对没有展开、收起过的项目给 `false`（原来给 `undefined`，与它的类型 `boolean` 不符，链接就不说是否展开；只改那一行，变异 `T8.34`）。展开箭头照旧名为打开、收起，仍只给指针：它在菜单之后（看得见的和 DOM 的次序都是），做链接同样的事（`T8.5`）；评审要 S8 走"链接、展开箭头、菜单"，S8 走的是"链接、菜单"（`T8.33`）。P1、P2 中按名字找的项目卡片和页头的面包屑因此与侧边栏的一行同名，改在页面内容中找（`e2e/fixtures/project-pages.ts` 的 `pageContent`）。
- 侧边栏渲染的两份（F4；浮出的副本 2026-12-25 删除，它从来不会显示）：收起的主侧边栏、没有浮出的副本都 `inert`；从不设置的 `isHoveringTrigger` 状态和它的副作用删除（这个文件的一条 `exhaustive-deps` 没有了，web 的上限 301 → 300）。
- 侧边栏的开关（修复轮 1，评审的 Minor 1）：用键盘按侧边栏里的开关收起侧边栏，按下的按钮随侧边栏 `inert`，焦点落到页面的 `body` 上（`resizable-sidebar.tsx` 的 `inert`）。开关是一个组件（`sidebar/sidebar-toggle-button.tsx`，侧边栏里和页头各一个），带 `data-sidebar-toggle`，按下之后下一帧把焦点交给不在 `inert` 之中的那一个：收起时交给页头的，展开时交给侧边栏的（页头的那一个随之离开）。指针按下时焦点也这样交（看不见：程序给的焦点不显示轮廓，除非之前用的是键盘）。S8 用 Enter 收起，核对页头的开关有焦点，再用 Enter 展开，核对侧边栏的有焦点（`T8.32`）。这个文件原来只为 Task 7 的名字改到（第 3 节第 1 条），现在是收尾的对象（附录 A.5）。
- 工作区菜单的标题旁另有一个展开箭头，只在指针经过时显示（`opacity-0` 加 `group-hover`，没有 `focus` 的规则），做标题的按钮同样的事（`sidebar-menu-items.tsx`）：原来 Tab 停在看不见的它上，读屏读出两个同名的按钮；它改为只给指针的：`tabIndex={-1}`、`aria-hidden`，它的 `aria-label` 删除，与项目一行的展开箭头相同（Task 7 评审的裁定）。S8 核对标题只有一个按钮被读出（变异 `T8.18`），Tab 从它到菜单的第一页（`T8.17`）；S7 的两个"工作区菜单"按钮随之是一个。标题本身在修复轮的后续一轮照项目列表的标题改（见下）。
- 项目成员页一行的菜单：省略号按钮以成员为名（见上，`common.item_options`），键盘取得焦点时显示（`focus-visible:opacity-100`），菜单项经 `t()`。
- 项目下拉框：停留点是它的按钮（`tabIndex` 给 `DropdownButton`，根不再可以聚焦；Headless UI 的 `ComboboxButton` 把自己设为 `tabIndex=-1`，所以里面的按钮才是停留点，与成员下拉框相同；vitest `dropdowns/project/base.test.tsx`）。
- 侧边栏的展开按钮和工作区菜单的按钮的名字原来是没有定义的键（K9）：两种语言加上（工作区菜单的两个键在修复轮的后续一轮删除：标题以看得见的字为名，见下）。项目列表的"More"按钮也读没有定义的键（`aria_labels.app_sidebar.{close,open}_extended_sidebar`），加上之后名字"打开扩展侧边栏"与看得见的"更多"不同（WCAG 2.5.3）：删去它的 `aria-label`，名字是它看得见的文字（"更多"/"收起"），那两个键不加（S7 以"更多"找它，`T7.11`）。`Logo` 的图标连字和表情 `aria-hidden`（K3g），不并进链接的名字：S7 的一个项目是表情（`T7.7`），一个是 Material 图标，等字体加载、画出图标之后核对链接的名字（`T7.10`）；选图标的按钮由 `EmojiPicker` 必传的 `ariaLabel` 命名（见上）。

新的故事 S8（`s8-sidebar.spec.ts`）：副本隐藏时里面没有控件可到，收起时侧边栏没有；工作区菜单的展开箭头不被读出、不是停留点（修复轮的后续一轮加上它的标题以字为名、说出是否展开、Enter 收起和展开；后续第二轮加上菜单收起时副本的标题也说收起，`FW.34`，2.13）；"+"和项目一行的菜单在 Tab 到达时显示、有焦点的标记，菜单是一个停留点；项目的一行和它的菜单以项目为名（变异 `T8.13`、`T8.14`）；手柄不是停留点。Playwright 的 `getByRole` 不排除 `inert` 的元素，S8 用 `closest("[inert]")` 核对。修复轮 1：项目一行 Tab 只停一次，链接带 `aria-expanded`（`T8.33`、`T8.34`）；以键盘选菜单的"Settings"打开项目的设置；用 Enter 收起、展开侧边栏，焦点交给代替按下的开关的那一个（`T8.32`）。

**`CustomMenu` 的键盘**（Task 8 的修复轮 1，评审的 I1；控制者的裁定：在根上改 `@nerve/ui` 的 `dropdowns/custom-menu.tsx`）。原来菜单有两个打开与否：Headless UI 的 `Menu` 自己的，和 `CustomMenu` 的 `isOpen`；项只照 `isOpen` 渲染（`static`）。指针点按钮时两者都变（Headless UI 在 `pointerdown` 上，`isOpen` 在 `click` 上）；键盘上 Enter、空格、下箭头只打开 Headless UI 的（它的 `keydown` 阻止了随后的 `click`），菜单不显示，读屏只听到按钮展开了；根上的 `useDropdownKeyDown` 收不到 Headless UI 已拦下的键；项的 `Menu.Item` 是包着按钮的 `div`，Enter 点的是 `div`，什么也选不了。改为：打开与否只有 Headless UI 的 `open`（`isOpen`、`useDropdownKeyDown`、自己的两个点外面的检测、没有调用方的 `openOnHover` 和 `useCaptureForOutsideClick` 删除：Headless UI 自己在捕获阶段检测点外面）；三种按钮都是 `Menu.Button`，`tabIndex` 给按钮（根不再是停留点）；每一项是 `Menu.Item`，它的子元素就是动作的按钮；选中一项、Escape 关上菜单，焦点回到按钮（Tab 关上它，焦点从按钮往下走；点外面也关上它；一项打开的弹窗经 `ModalCore`，关上时把焦点还给打开它之前有焦点的元素，就是菜单的按钮：W7 的取消、P5 的 Escape 核对这条链在按钮上结束）。`closeOnSelect` 的约定照旧：有它时点菜单里的任何东西都关上菜单（项之外的也是，如描述版本的标题）；选中一项总关上菜单（原来没有 `closeOnSelect` 的菜单选了之后还显示，Headless UI 的状态却已关上；裁定"选中关上"）。`menuButtonOnClick` 改为在菜单打开时调用（指针或键盘），`onMenuClose` 在它关上时调用（无论什么关的），都由 `OpenChange` 在 `open` 变化之后各调用一次。`SubMenu` 放进菜单的项的元素里（在菜单之内，点它不算点外面），定位改为默认的 `absolute`、只以视口为界（`boundary: []`：原来放在 `body` 下、`fixed`；放进菜单之后 Popper 把成员表格里 `overflow: hidden` 的单元格当成裁剪的边界，向上翻；探针把一个 `SubMenu` 放进工作区成员一行的菜单，核对位置与原来相同，选它的一项关上菜单）。`@nerve/ui` 的 `hooks/use-dropdown-key-down.tsx` 没有别的调用方，删除，带走它的两条警告（`@nerve/ui` 的上限 14 → 12，原来是 Task 10 的事，2.11）。调用方（应用中 53 处，附录 A.4 逐个列出；Task 12 把成员页的筛选改为弹层之后 52 处）只改修复逼出的几行：8 个删去 `useCaptureForOutsideClick`；以 `menuButtonOnClick` 来回切换"菜单打开"的 4 个（侧边栏项目一行、标签一行，M7 的收藏的文件夹和一项）改为打开时设为真、`onMenuClose` 设为假。M3 的两处随之改（控制者 2026-10-14 对报告的裁定）：项目标签栏的菜单（`navigation/project-actions-menu.tsx`，M3 的页面）没有读者的 `isMenuActive`、`actionSectionRef`、按钮里 `span` 的 click 和 `onMenuClose` 删除（两条警告，web 的上限 300 → 298）；两个成员页表格的排序菜单（`project/member-header-column.tsx`）原来 `customButtonTabIndex={-1}`，Tab 到不了，删去它：每一列一个停留点，以看得见的列名为名，有焦点的轮廓，用键盘打开、选择（W7 从"Full name"按 Tab 到"Display name"、"Email"，以键盘选"Email"的"Z A"，carol 一行在最前，`T8.35`）。成员页的筛选（`project/dropdowns/filters/member-list.tsx`）这时用键盘打开，但它的选项是按钮、不是菜单项：上下箭头到不了，Tab 关上菜单；它该是一个弹层，交给 Task 12（它重写这个文件和筛选的根，控制者 2026-10-14；见下面"成员页的筛选"）。指针的行为照旧（附录 A.4、A.8），只有两处不同：选中一项总关上菜单；点外面时菜单在松开时消失（原来在按下时）。新的 e2e 帮手 `e2e/fixtures/menus.ts` 的 `chooseByKeyboard`（按钮有焦点时按 Enter，那一项看得见，按下箭头到它，再按 Enter）：W7 以键盘打开 bob 一行的菜单、选"Remove"，取消之后焦点回到菜单的按钮，再打开按 Escape 关上；P5 选 max 的"Remove"，Escape 关上确认框之后焦点回到按钮；P7 选 Docs 的"Edit label"；S8 选"Settings"。变异 `T8.28`（按钮上的 Enter 被拦下）、`T8.29`（项又是 `div`）、`T8.30`（Escape 被拦下）、`T8.31`（焦点回不到按钮）都由这些故事发现。P6、P7 的整页计数以名字的开头、结尾为锚（评审的 Minor 3：`/^Mark as default: /`、`/^Edit /`、`/ options$/`、`/^Delete /`）。

**成员页的筛选**（Task 12；Task 8 的修复轮 1 交来，控制者 2026-10-14）：两个成员页的角色筛选原来是 `CustomMenu`，菜单里是筛选的按钮，不是菜单项：Task 8 之后键盘能打开它，上下箭头却到不了角色，Tab 关上菜单。它改为项目列表的筛选所用的弹层（`issues/issue-layouts/filters/` 的 `FiltersDropdown`，Headless UI 的 `Popover`）：按钮是弹层自己的按钮（`menuButton` 里是看起来像按钮的文字，按钮里不再嵌一个按钮）；Enter 打开它，按钮说出展开（`aria-expanded`），Tab 走到"角色"的标题和每个角色，Enter、空格选上或取消一个，弹层留着；Escape 关上它，焦点回到按钮；Tab 走过最后一个角色时它也关上，焦点往下走（下面的根）。弹层里的停留点露出筛选共用件的两处缺陷（F12，原来交给 M4），在根上改：`FilterHeader` 的展开按钮以标题为名、说出是否展开（`aria-label`、`aria-expanded`），`FilterOption` 说出是否选中（`aria-pressed`）；项目列表的筛选和 M4、M6、M7 页面上的筛选随之有名字和状态，DOM 的结构和样子不变。项目列表的筛选的选项原来就 Tab 能到，Enter、空格能选。

**`FiltersDropdown` 的根**（Task 12 的预审，控制者 2026-10-14：在根上改，只改这一个文件，逐个列出调用方）：不传 `menuButton` 的调用方（项目列表的筛选和 M4、M6、M7 页面上的 14 个，附录 A.4）原来的按钮是一个当作 `Popover.Button` 的 `div`，里面宽、窄两个 `Button`，以容器查询 `@4xl` 显示其一（宽的有图标、标题和已选筛选的点，窄的是 `miniIcon` 或标题）：`aria-expanded` 在不能取得焦点的 `div` 上，看得见的按钮不说出是否展开；Escape 之后 Headless UI 把焦点还给那个 `div`，焦点落到 `body` 上；窄的、只有 `miniIcon` 的按钮没有名字（Task 12 的报告，探针核对过）。改为：看得见的 `Button` 就是 `Popover.Button`，以 `title` 为名（`aria-label`），宽、窄两种内容是它里面的两个 `span`（`hidden @4xl:contents`、`contents @4xl:hidden`），类名照旧（图标照 `Button` 的 `prependIcon` 给它的 `shrink-0 size-4` 和线宽 2，`relative` 只在宽的时候，与原来窄的按钮没有它相同）。样子不变：探针在项目列表的页头（1440 px 和 1000 px，已选筛选之前、之后）和工作项列表的页头（`miniIcon`，1600 px 和 1000 px）上截图，改动之前、之后逐字节相同（两边的焦点经历相同时：按钮取得焦点再失去；原来的按钮从没有取得焦点时，角上 25 个像素的颜色差 1）。弹层的关上另改一处，25 个调用方都有（`menuButton` 的也是）：Headless UI v2 的 `Popover` 在焦点移到按钮、弹层和它们之内的 portal 之外时关上弹层（Tab 走过最后一个控件，焦点留在它去的地方），焦点进弹层打开的弹窗（10 个调用方的弹层里日期的"自定义"，`DateFilterModal`）时不关，Shift+Tab 回到按钮时也不关（按钮是它的一部分）；但 `Popover.Panel` 在弹层关上时就从 Headless UI 的状态中注销（它的 `unmount`），包着它的 `Transition` 却在离开的 150 ms 里留着它，这时又打开（Escape 之后立即按 Enter，或连点按钮）用的是同一个元素，不再登记，这一次 Tab 走出之后弹层留着，盖住下面的控件，焦点落在被盖住的控件上（Task 12 的报告中"Tab 走出时弹层留着"的探针正是 Escape 之后立即再打开；预审的探针在项目列表上：立即再打开的三种（Escape 之后立即按 Enter，再等或不等 500 ms 才 Tab 走出；连点按钮三下）Tab 走出之后弹层都留着，没有再打开的五种和等离开结束才再打开的一种都关上）。改为 `Popover.Panel` 的 `unmount={false}`：弹层关上时不注销，离开结束时 `Transition` 把它移出页面（随之注销），每一次打开都在 Tab 走出时关上，关上之后弹层不在 DOM 里，弹窗照旧不关上它（探针核对过）。Task 12 原来给成员页的筛选的 `focusPanel`（Headless UI 的 `focus`：弹层打开时取得焦点，焦点离开时关上，也不受这一处影响）在焦点进弹窗时也关上，弹窗随之没了（探针核对过），删去。默认的按钮另有一处不同：原来 Tab 走出项目列表的筛选之后焦点跳到页面的第一个控件（侧边栏的工作区切换），现在到它后面的"添加项目"（探针核对过）。调用方都不改（A.4 的表）。P5 以键盘走一遍成员页的筛选：从搜索框 Tab 到"Filters"，Enter 打开（`aria-expanded` 为真），Tab 到"Roles"（说出展开），在它上面按 Enter，角色收起（说出收起），再按 Enter 又展开，Tab 到 Admin，空格选上（`aria-pressed`，列表只剩管理员，弹层留着），再按空格取消；Escape 关上，弹层不在页面里（连隐藏的也没有），焦点回到按钮（`aria-expanded` 为假）；再打开，Tab 走过 Guest 之后焦点在"Add member"上，弹层关上。S7 以"角色"找到成员页的筛选的标题的按钮；项目列表的筛选以键盘打开（"筛选"说出展开），"创建日期"的"自定义"打开的弹窗留着（`closedWithin`），Escape 关上它之后焦点回到筛选里的"自定义"，选上"公开"之后 Escape 关上筛选，焦点回到"筛选"（说出关上）；立即再打开，清空搜索，从"自定义"按 Tab，焦点在"添加项目"上，"筛选"说出关上。vitest 的 `dropdown.test.tsx` 在服务端渲染一个有 `miniIcon`、标题为"Display"的筛选：只有一个按钮，它以"Display"为名，说出关上，弹层不在页面里（测试在 Node 中跑，没有页面可点，打开它由 S7 以键盘核对）。变异 `T12.18`–`T12.28`。

**修复轮**（最终评审的 A15、A19、m3）：M3 的搜索框在键盘取得焦点时只显示光标：评审数到三个（工作区成员页、项目成员页、项目列表），修复轮另找到两个（扩展侧边栏、项目的筛选的弹层）。五个没有共用的部件，各在自己的框上加 `focus-within` 的强调色的边和外圈（`border-accent-strong`、`ring-2`，与 propel 的输入框相同）；W7、P5、S7 核对框有焦点时显出外圈（变异 `FW.11`–`FW.13`、`FW.20`、`FW.21`）。项目列表的搜索（`project/search-projects.tsx`）收起时框宽 0、透明，里面的输入框仍是 Tab 的停留点，焦点看不见；清除按钮没有名字；Escape 收起之后焦点留在看不见的框里：收起时框 `inert`，打开时先渲染再把焦点交给输入框，Escape 或清除收起之后焦点回到又显示的搜索按钮（`flushSync`，与 API 令牌弹窗的复制按钮同一个写法），清除按钮名为"Clear search"（新键 `common.search.clear`）；S7 核对收起时它不是停留点，Enter 打开、焦点在框里，Escape、清除之后焦点回到按钮（变异 `FW.14`–`FW.16`）。侧边栏项目列表的标题（`workspace/sidebar/projects-list.tsx`）原来是 `Disclosure.Button` 和旁边的展开箭头两个停留点，都名为"Close projects menu"（收起时"Open projects menu"），不以看得见的文字为名：标题改为普通的按钮，以看得见的"Projects"为名，带 `aria-expanded`（打开与否只看 `isAllProjectsListOpen`：项目的页面也打开列表，`Disclosure` 自己的打开与否不随它变）；展开箭头 `tabIndex={-1}`、`aria-hidden`，与工作区菜单的一样只给指针；两个键删除；S8 用 Enter 收起、展开列表，标题的一行只读出标题和"+"，Tab 从"+"到第一个项目（变异 `FW.17`、`FW.18`）。标签页一行（`labels/label-block/label-item-block.tsx`）的 `isMenuActive` 初值是真（Plane 原来如此），页面打开时每一行的控件都显示，到第一次点在它们之外才收起：初值改为假，点外面的检测删除，菜单关上时 `onMenuClose` 设假（2.9 的 `CustomMenu`）；P7 核对页面打开时一行的控件看不见（变异 `FW.19`）。

**修复轮的后续一轮**（再评审，控制者 2026-10-15 的裁定 4a 和 m1）：工作区菜单的标题（`workspace/sidebar/sidebar-menu-items.tsx`）照项目列表的标题改。它原来是 `Disclosure.Button`，以 `aria-label` 的"Close workspace menu"（收起时"Open workspace menu"）为名，不以看得见的"Workspace"为名；它的 `aria-expanded` 是 `Disclosure` 自己的打开与否，只在挂载时取自 `defaultOpen`，而侧边栏渲染两份（`resizable-sidebar.tsx` 的主侧边栏和浮出的副本），副本随 `local-storage` 的事件重读存下的值，它的 `Disclosure` 却不变，说出的展开与否就不对（与项目列表的标题去掉 `Disclosure` 的理由相同）。标题改为普通的按钮，以看得见的"Workspace"（`common.workspace`）为名，`aria-expanded` 取自存下的 `isWorkspaceMenuOpen`；面板是普通的 `div`；展开箭头照旧只给指针（`tabIndex={-1}`、`aria-hidden`）；`aria_labels.app_sidebar.open_workspace_menu`、`close_workspace_menu` 两种语言中删除。两个标题仍各写一份，没有合成一个组件：工作区的展开箭头只在指针经过时显示、样子不同，项目的旁边另有"+"，打开与否一个存在 `localStorage` 的 hook 里、一个在组件的状态里并随项目的页面打开，一个组件要收这几处的参数，不比两份短。S8 用 Enter 收起、展开菜单，标题的一行只读出标题，Tab 从它到菜单的第一页（变异 `FW.27`、`FW.28`，`T8.17`、`T8.18` 照旧），后续第二轮加上菜单收起时副本的标题也说收起（变异 `FW.34`：标题的 `aria-expanded` 又是它自己的状态时，副本的不变；2.13）；S7 以"工作区"找到它（`T7.5`）。标签页一行的控件：`onMenuClose` 是结束这一行的激活的唯一一处，P7 用键盘打开、关上 Docs 的菜单，焦点和指针都离开这一行之后控件又看不见（变异 `FW.26`，再评审的 m1）。

### 2.10 共用的写法和文案的检查（Task 9）

- **`showTooltip`**（K4）：`ButtonAvatars` 的 `showTooltip` 必传而没有读者，删除，10 处调用（9 个文件，M3–M7）。
- **复制只经 hook**（K5）：`core/hooks/use-copy-link.ts` 里一个不导出的 `useCopy(write, titleKey)`，导出 `useCopyLink`（原有）和新的 `useCopyText`；API 令牌弹窗（`useCopyText`，成功的提示照旧是"Success!"）和命令面板的"复制当前页面的地址"（`useCopyLink`；它的 `useCallback` 和一条 `eslint-disable` 随之删除）经它们；两条专用的失败文案删除（共用的提示）。关键词规则 `copy-hook`：web 应用的 `app/`、`core/` 中 `copy(Text|Url)ToClipboard(` 或 `navigator.clipboard` 只在这个 hook 里；20 个有期限的例外（M4 10、M6 5、M7 4、M8 1，`until` 是各 M 的收尾，第 3 节第 5 条：在那个 M 的收尾开始、规则文件的 `phase` 改为 `M<n>/closeout` 时到期，`tools/keywords.mjs` 的开头和 M1 设计 7.4 各加一句写明）；编辑器包不在范围内。
- **API 令牌弹窗的焦点**（Task 9 的预审，控制者 2026-10-14：收尾改到的 M2 弹窗，每个控件在键盘取得焦点时看得见）：令牌的复制按钮原来是 Plane 的 `outline-none`，键盘到达时看不出焦点，现在照 propel 按钮的写法（`focus-visible:outline-offset-2`，浏览器的轮廓，与弹窗的别的按钮相同）；生成之后，生成的按钮随表单消失，焦点原来落到 `body`，现在创建的成功跟进（`followInSession` 的 `done`）以 `flushSync` 渲染令牌，再把焦点移到这个按钮（`GeneratedTokenDetails` 收 `copyButtonRef`），它是接下来要用的控件。A11 核对两者（`T9.12`、`T9.13`）。
- **问题码只经 `problemCode()`**（K6）：`core/lib/api-error.ts` 加 `problemCode(error)`，五处 `error instanceof ApiError && error.problem?.code` 改用它（vitest）；`core/lib/error-messages.ts` 的 `errorMessageKey` 也经它读问题码（Task 9 的预审，控制者 2026-10-14：问题码只有一种读法），它原有的 vitest 照旧覆盖每一支（认识的码、不认识的码、没有问题的回答、连不上、别的错误）。
- **拒绝的文字只经一处**（K7）：`use-refusal-toast.ts` 导出 `useRefusalMessage`，`useRefusalToast` 和主题切换的 `setPromiseToast` 的失败一支都经它；关键词规则 `refusal-toast` 也看 `setPromiseToast(…errorMessageKey(` 的写法。
- **`sign-out-toast`**（K8）：规则加上 `{ … signOut … } = useUser()` 和 `useUser().signOut` 两种写法。解构只看一条语句（`\{[^{};=]*\bsignOut\b[^{};=]*\}`）：同一个函数里 `const signOut = useSignOut()` 之后另从 `useUser()` 取别的，正是规则要的写法，不算（评审的修复轮 1，它是规则的不命中样本）。
- **读了却没有定义的键**（K13）：新文件 `tools/i18n-keys.mjs`，进 `make lint-web`（和 knip 的入口）：web 应用的 `app/`、`core/` 与 `@nerve/constants`、`@nerve/types` 的源文件中读的键，每个在 en 中都有定义：`t("…")`、`i18nKey`、`i18n_*` 的值是完整的键（有下级键的是一个对象，在那里不是文字）；以已有顶层键开头的带点的字面量是完整的键或代码补全的前缀；模板在第一个 `${…}` 之前的部分（`` `greeting.${…}` `` 等 6 处）是有下级键的前缀。契约的问题码（`api/dist/openapi.yaml` 的 `x-problem-codes`，与 `error-messages.test.ts` 同一个来源）不是键：nerve 的码是 `<模块>.<码>`，而 `issue`、`cycle`、`module`、`view` 也是 en 的命名空间，M4 照总体设计 7.7 把新的码加进 `PROBLEM_MESSAGES` 时不该被拒绝。测试和替身不算。工具像关键词守卫那样先以自己的样本自检（一个小的语言和契约，每种读法一条命中、一条不命中，问题码一条），读不出契约的问题码时失败（评审的修复轮 1，控制者 2026-10-14）。它在 `49190525` 上第一次运行就找到 K9 的四个键和 `@nerve/constants` 的 `filter.ts` 中一个没有读者、没有定义的 `date_filters.1_month_ago`（删除）。

关键词规则的 `phase` 写 `M3/closeout`。M3 设计 7.10 的规则表原来只列 P8a、P8b 的规则：Task 9 补上 P9 的三条（`workspaces-list-fetch`、`refusal-toast`、`sign-out-toast`）、P10 的两条（`project-leave`、`project-address-route`）和 `copy-hook`，Task 11 补上 `workspace-address-route`，每个 Task 结束时表是全的。A11 核对生成之后焦点在令牌的按钮上、键盘到达时有轮廓，点击令牌复制到剪贴板并提示；S6 核对命令面板的复制。

### 2.11 输入法和选择上的 Enter（Task 10）

- **组字的判断只有一个**（K10）：`@nerve/utils` 的新文件 `keyboard.ts` 的 `isComposing(event)`：`event.isComposing` 或 `keyCode === 229`。Chromium、Firefox 在组字中的按键上 `isComposing` 为真；Safari 先结束组字，再交出 `keyCode` 229 的那个按键，只查 `isComposing` 的守卫拦不住它（P10 spec 第 5 节）。8 处守卫（`@nerve/ui` 的 `ModalCore`、`CustomSearchSelect`，`@nerve/propel` 的表情选择器，web 的 `use-keypress`、`use-dropdown-key-down`、标签的选择等；原来 9 处，`@nerve/ui` 的 `use-dropdown-key-down` 随 Task 8 删除）都经它；`@nerve/propel` 因此依赖 `@nerve/utils`（`package.json` 加 `"@nerve/utils": "workspace:*"`，`pnpm-lock.yaml` 随之多 3 行；不是新的 npm 包）。命令面板的 `handleKeyDown` 开头加同一个守卫：搜索框为空时，结束组字的 Escape 原来关上面板，面板的一页上结束组字的 Backspace 原来回到上一页。
- **关键词规则 `composing-check`**（预审的裁定，2026-10-14）：只有 `keyboard.ts` 判断按键是不是输入法的；仓库中别的 JS、TS 文件读 `.isComposing`（或解构出它，修复轮加上参数里的和嵌套的解构，最终评审的 A11）、拿 `keyCode`（修复轮加上 `which`）与 229 比较，守卫就失败。M4 的 4 处守卫（标签的选择两处、`issues/select/base.tsx`、`use-dropdown-key-down`）没有故事走到，原来只在静态上"跟着变"，现在由规则看住（`T10.11`），之后每个 M 的新守卫也一样；测试和 e2e 造事件时写的 `isComposing`、`keyCode` 是属性，不命中。规则 70 → 71 条（Task 11 之后 72 条），M3 设计 7.10 的规则表加上它。
- `@nerve/ui` 的 `use-dropdown-key-down` 原来在这里改掉两条警告；它是 `CustomMenu` 原来的键盘处理，Task 8 的修复轮 1 删除了它（2.9），`@nerve/ui` 的上限在 Task 8 就到 12。
- **`CustomSelect` 上按 Enter 打开列表**（K11）：Headless UI 的 `ListboxButton` 在 Enter 上提交所在的表单（`attemptSubmit`）；添加项目成员的弹窗中在角色上按 Enter 就立即添加了。模块级的 `openOnEnter` 在 Enter 上先 `preventDefault`（Headless UI 合并的处理器先跑调用方的，被阻止的事件不再往下），再点它自己（`currentTarget.click()`）；`CustomSelect` 的两种按钮都用它。
- **测试**：`keyboard.test.ts`（两种顺序）；`dialogs.ts` 的 `composingKey(field, key)` 两种顺序都发（Chromium、Firefox 的 `isComposing`；Safari 的 `compositionend` 之后 `keyCode` 229 的 keydown，Chromium 照 `KeyboardEventInit` 的 `keyCode` 发出，原型里探查过），`composingEscape` 是它的 Escape；S6：命令面板的搜索框中结束组字的 Escape 不关面板，面板的一页（一周的第一天）上结束组字的 Backspace 不回到上一页（平常的 Backspace 回去）；P5：角色的选择（调用方给的按钮）上按 Enter 打开它的列表，一秒之内不发请求（`sentWithin`）；W4：`sendInvitations` 以键盘选角色（`CustomSelect` 自己的按钮，邀请的表单），Enter 打开列表，一秒之内不发邀请。预审（2026-10-14）补上的：两种按钮各有一个故事按 Enter（原来只有 P5 的调用方的按钮），"不发表单"由 `sentWithin` 直接核对（原来只由之后的检查间接发现），Backspace 和关键词规则；变异 `T10.10`–`T10.13`。

在真的 Safari 中没有核对：C11 在 WebKit 中看一遍（第 3 节第 16 条）。

### 2.12 工作区的地址（Task 11）

M3 页面上只读工作区的 19 个文件不再读路由 store 的 `currentWorkspace`（K12）：新文件 `core/hooks/use-route-workspace.ts`（`useRouteWorkspace()`：路由的 slug 经调用方的工作区列表 `getWorkspaceBySlug` 找到，没有时 `null`；vitest）。改到的：首页、工作区设置的 general 和成员页、个人主页的页头和侧边栏、首页的没有项目、项目页的根、设置侧边栏的页头、工作区菜单、`workspace-details`（它自己的一处查找也是）；工作区级的权限判断写明 slug（`allowPermissions(…, WORKSPACE, slug)`）：扩展侧边栏、个人主页的页头和布局、应用的侧边栏、成员页两处、没有项目两处、卡片列表、项目页的页头、成员的列、`useMemberColumns`、`workspace-details`、项目列表、快捷操作。没有项目时的设置页（`settings/projects/page.tsx`，Task 13 的页面）原来就读路由的 slug，修复轮把它加进规则的范围（最终评审的 A13），共 20 个文件。项目页的根（`project/root.tsx`）的回调和副作用写全依赖（第 3 节第 2 条的裁定：副作用照旧只在挂载和换工作区时运行），web 的上限 298 → 296。

关键词规则 `workspace-address-route`（与项目一侧的 `project-address-route` 同一个写法）：这 20 个文件中没有 `currentWorkspace`，没有两个参数的 `WORKSPACE` 级 `allowPermissions`。M4 4 个、M7 8 个、M8 3 个文件同样只读工作区，交给它们（交接写明文件），对接时加进这条规则的范围（第 3 节第 10 条）。stores 里读 router store 的 getter 照旧（F16）：它们是读者的派生，页面的地址经路由参数，与 P10 对项目一侧的结论相同。

### 2.13 测试的整理和契约的说明（Task 14）

- **`identity.ts` 拆分**（K14）：会话的断言（`expectSignedIn`、`expectNewSession`、`expectAllSessionsRevoked`、`sessionOf` 等）移到新文件 `e2e/fixtures/assert/session.ts`（162 行），加 `sessionsOf(db, userId)`，读一个账户的会话都经它（`accountStateOf`、`expectRegistered`、`expectCreated`、`expectPasswordChanged`、`expectAllSessionsRevoked`；Task 14 的实现者在 plan 的块之外补齐后四个，`expectNewAccount` 读账户随之经 `accountOf`）；`expectNoAddress` 移到 `e2e/fixtures/browser.ts`（F-15）；`identity.ts` 485 → 321 行。故事的导入随之改。
- **`platform/jobs` 的测试**（K15）：启动的期限 `startLimit` 2 秒把"River 起来了"与"没有起来"分开；定期任务的运行按 `ScheduledAt` 排序，每两次之间 1 秒；取消的上界是 `timeout + cancelGrace`；放弃的一条不再加 500 毫秒的余量。
- **项目的 HTTP 测试**（K16）：`identifierTakenJSON`、`nameTakenJSON` 两个常量，两张表都读它们。
- **`registeredPAT(api, email, body)`**（K17）：注册一个账户并给它一个 PAT（`body` 是 `createPAT` 的，默认为空），23 个故事用它（原来内联 `createPAT(api, (await register(…)).accessToken…)`；A11 的带标签的 "admin" 令牌也经它，Task 14 的实现者补上）。
- **`userOf`**（K18）：`project-member.store.test.ts` 的资料来自它。
- **契约的说明**（K24，P7a 第 5 节的 A1）：`api/modules/project.yaml` 中说到工作项的五句（`identifier`、`default_assignee_id`、`guest_view_all_features`、两处 `archive_in`）改为说 nerve 对这些字段做什么（例如 `archive_in`："A number of months, 0–12, set for automatic archiving and kept as set; 0 for none."）。只改说明：形状、码和操作不变；`make gen` 之后 `api/dist/openapi.yaml`、`schema.gen.ts`、项目模块的 `server.gen.go` 随之变（plan 钉住它们的 SHA-256），`make gen-check` 没有差异（第 3 节第 15 条）。

**修复轮**（最终评审的 A4–A11）：
- W7 在成员 carol 的菜单上按 Escape 之后断言菜单没有了：`T8.30`（Escape 关不上菜单）由它自己的检查发现，原来由后面一步的超时（A4）。
- `chooseByKeyboard`（`e2e/fixtures/menus.ts`）断言要选的一项在菜单的项之中，再按下箭头（A5）。这是测试自己的守卫，没有变异。
- P6 断言删除状态的确认框的正文说出那个状态（"Are you sure you want to delete state In Progress?…"，变异 `FW.22`：句子不给值；A6）。
- `askToEndMembership`、`endMembership` 的 `entry` 是页面的语言中那一项的名字，一行的菜单是它唯一的菜单按钮（`aria-haspopup="menu"`），不按英文的名字找；`invitationRow` 是以地址为标题的那一行（`div.group`），不按英文的状态找；S7 用它们（A7）。
- A6（切换账户）的 `openSwitchAccount(tab, email)`：账户菜单和"Wrong e-mail address?"，`signOutThroughMenu` 和扣住登出的一步都经它（A8）。
- P5 照 P3、P6、P7 分成 API 的版本（`p5-project-members.spec.ts`）和页面的版本（`p5-project-members-page.spec.ts`，A9）。
- `x-problem-codes` 的读法仍是两份：`error-messages.test.ts` 的 `listsUnder` 和 `tools/i18n-keys.mjs` 的 `problemCodes`。web 的测试导入不了仓库的脚本（它在 web 的工作区之外，载入时就跑检查，没有类型），两处的注释各写明另一处，改一处就改两处（A10）。
- `composing-check` 加上参数里的解构（`({ isComposing }: KeyboardEvent) =>`）、嵌套的解构（`{ nativeEvent: { isComposing } } = e`）和 `which` 与 229 的比较，各有命中的样本，`why` 和 M3 设计 7.10 的一行随之（变异 `FW.23`–`FW.25`；A11）。

**修复轮的后续一轮**（再评审的 m5–m7）：
- `invite-modal.test.tsx` 删去 `@headlessui/react` 的 `Dialog.Title` 替身和它的注释：表单的标题已经是 `ModalTitle`，测试经 `fake-controls` 换掉它，那个替身不替换任何东西（与修复轮删去的 `switch-account-modal.test.tsx` 的同一个）；替身的 `children` 是 `--rows M3` 的一行，随它没有了，M3 的行 221 → 220。
- 能不能建项目的 vitest 读 `IDENTITIES`（`it.each(IDENTITIES)`，能建的是"member"那一项检查的角色，即 nerve 的 `project.create`），不再把四种身份另写一遍；修复轮那张表的三个成员（`who`、`role`、`creates`，不在 M3 的行里）没有了，`deadsym` 的死成员 992 → 988（连同上一条的 `children`）。
- 工作项页面的筛选的地址（Plane 的 `GET /api/workspaces/{slug}/projects/{id}/user-properties/`，M4 的）、它的 404 和浏览器的报错由 `e2e/fixtures/mounts.ts` 的 `workItemFilters(slug, id)` 一处给出，P2、P8、S7 经它允许（原来三份），M4 改筛选时删去它（M4 的交接第 5 节）。

**修复轮的后续第二轮**（第二次再评审的 m1、m2、m5、m7、m8）：
- S7 照 P3、P5、P6、P7 分成两个文件：工作区的页面、新手引导和邀请留在 `s7-chinese.spec.ts`，项目的页面和筛选移到新的 `s7-chinese-project.spec.ts`；两半都用的 `speakChinese`、`chineseAdmin`、`cancel` 移到新的 `e2e/fixtures/chinese.ts`，各文件只导入自己读的。测试原样移动，标题都以"S7"开头，变异的 `e2e:S7` 照旧选中两个文件的 5 个测试；测试 5 个不变，断言 114 → 117（加的是下一条的 3 个）。
- S7 打开自定义日期的下拉框，断言它的三个选项是中文（只数下拉框 `listbox` 里的：两个日历的月、年的 `select` 另有 146 个选项），Escape 只关上下拉框（变异 `FW.35`：选项又拼成"创建日期 before"）。这一段在弹窗留着的检查（`closedWithin`）之后：放在它之前时，`T12.23`（弹层拿走焦点、弹窗随它关上）让点下拉框的一步等到超时，不是由那个检查发现。
- S8 的两个标题的 Enter 一段（收起、展开、焦点留在标题上、一行读到的按钮数）是一个函数 `togglesByEnter`，调用两次；工作区菜单收起时，侧边栏供展开查看的副本的标题（两个中的第二个）也说收起（变异 `FW.34`：标题的 `aria-expanded` 是它自己的状态，挂载时读一次存下的值，像原来的 `Disclosure`）。
- `workItemFilters` 的注释引 P8b spec 第 5 节和附录 A.5（说到这个地址的两处），不是 2.12；M4 的交接第 5 节同。

`make test`（Go，42 个包）、`make lint-go` 在本 Task 跑。

### 2.14 交接和上级文档（Task 15、16）

- **Task 15**：2.1 的 6 份交接写结论、关闭；M4–M8 的 5 份 `handoffs/M3-closeout.md`（第 4 节）；M4–M8 的 5 份 `M1-closeout.md` 写 `always-return` 已清零；M4、M6、M7 的 `M2-closeout.md` 的复制一节改经 hook；M3 设计 13.2 的接收者一格链接到交接文件，表前加一句；M1 收尾交接的处理结果写上限的数（web 303 → 292（Task 15 时是 293，最终评审的修复轮的后续一轮降到 292）、ui 15 → 12、propel 11 → 10）和仍有警告的 6 个文件的接收者。M4–M8 的交接另写（第 3 节第 2、5 条的裁定，2.6）：oxlint 留下的 6 个文件（M4 第 8 节 2 个、M6 第 4 节 1 个、M7 第 4 节 2 个（Task 8 的修复轮 1 加的收藏的文件夹在内）、M8 第 4 节 `top-nav-power-k.tsx` 的 4 条）；关键词守卫的 `phase`（收尾开始时改为 `M<n>/closeout`，每个 Phase 开始时改为 `M<n>/P<k>`；M4 第 8 节、M6 第 4 节、M7 第 4 节、M8 第 1 节）；M4 第 7 节写 M4 页面上 `z-50` 及以上的元素和层叠的规则，M8 第 2 节的发布核对加全应用的层叠顺序，第 3 节写命令面板自己的文字。各 Task 的评审交来的也写进去（每一条在交接里写明来自哪个 Task）：M4 第 1 节 `platform/jobs` 测试的两处余量（Task 14）、第 4 节默认负责人照设定保留（Task 14）、第 7 节 `composing-check`（Task 10）和筛选的按钮（Task 12）；M6、M7 第 3 节筛选的按钮（Task 12）；M8 第 1 节加进 `workspace-address-route` 之前先改名 webhooks 的 `currentWorkspace`（Task 11），第 4 节命令面板和它的清除按钮的名字（Task 2）；M4 第 8 节和 M8 第 3 节 `CustomSearchSelect` 的英文默认值，M8 第 3 节命令面板的清除上下文的英文名字（Task 15 的评审）。
- **Task 16**：README（"部署"加数据库的 locale，2.2 的两处"页面：P9"）；差异清单第四节邀请链接一行；M3 设计 5.1 写裁定 B1（契约按模块一个文件：`project.yaml` 1,348 行是写明的例外，由文件名得出模块的约定在 `Makefile` 和 `apitest`；K25）；前端改动清单：3.1 的 M3 一行写收尾，输入法一行（Safari 现在也拦得住）、P11 的键盘一行（36 处 `IconButton`、侧边栏的三处、成员页的菜单）照收尾之后的事实，3.2 加 7 行"完成于 M3/收尾"（附录 A.8）。

两个 Task 只改文档，没有变异；各跑 plan 的一次性脚本 `doclinks.py`：它改的文档中每个相对链接都指向存在的文件。收尾在这些文档中加的行里的路径（完整的和简写的）由原型另外核对，都找得到（附录 A.4）。

### 2.15 第 14 节逐项（证据在评审的提交里）

证据取自原型的最终树（附录 A.1 的最后一行）；评审的提交在收尾的头上重跑这些命令，照实写进第 14 节（计划的最后一个 Task 的说明）。

| # | 第 14 节 | 命令和原型上的输出 |
|---|---|---|
| 1 | 21 个故事的页面和接口版本、S1、S2 | `make e2e`：118 个通过（副本中 117 个和 S3，附录 A.1）；W1–W12、P1–P9 在 `e2e/stories/workspace/`、`project/`，S1、S2 在 `smoke/` |
| 2 | 权限矩阵、可见性、19 个交错测试、邀请和结束的成员关系的集成测试 | `make test`：42 个包 `ok`，没有 `FAIL`；`server/internal/bootstrap/permission_matrix_*_test.go`（13 个文件）、`project_visibility_test.go`、`interleaving_*_test.go`（15 个文件）和 `reactivation_races_test.go`、`invitation_rules_test.go` |
| 3 | 约定六的增长路径与停用的交错；降为访客的交错 | 同上：`interleaving_growth_test.go`、`interleaving_shrinking_test.go`、`reactivation_races_test.go`、`interleaving_roles_test.go` |
| 4 | `apitest.Main` 两个方向 | 同上：三个模块的 `adapter/http/handler_test.go`、`apitest/main_callers_test.go` |
| 5 | `access/domain` 的判定表、操作与规则表一一对应、矩阵的行 | 同上：`access/domain` 的 `TestDecide*`、`TestEveryRuleDecidesItsCells`、`TestAnActionWithoutARowHasNoRule`；`permission_matrix_coverage_test.go` |
| 6 | 持续集成的全部门禁 | `make lint-go`：两段 `0 issues.`；`make lint-web`：`keywords: 72 rules, 23 exceptions, no hits.`，`Tasks: 54 successful, 54 total`；`make knip`；`make test-web`：`Tasks: 16 successful, 16 total`；`make gen-check`：没有差异 |
| 7 | 决策点和第 11 节 | 已勾（2026-09-29） |
| 8 | 13.1 关闭、6 份交接 `closed`、13.2 的交接 | `grep -l -E '^status: (open|done)$' docs/v0/M3-workspace-project/handoffs/*.md` 没有输出；M4–M8 各有 `handoffs/M3-closeout.md`，13.2 的五行链接到它们（Task 15） |
| 9 | 3.20、差异清单、README | 2.2、2.3；README 的 8.7 各条和 locale 一条（Task 16） |
| 10 | C1–C10 写进各 Phase 的评审 | P9 评审（C1–C5）、P10 评审（C6–C8）、P11 评审（C9、C10）的第 2 节；C11、C12 是收尾的（9.7，Task 0） |
| 11 | `domains.mjs --rows M3`；oxlint 上限 | 225 行，产品代码 54 行和误归的 41 行逐行有出处（附录 A.5）；上限 web 293、ui 12、propel 10、utils 7、constants 1 |
| 12 | M3 的页面挂载时没有旧接口、没有无权的请求 | 附录 A.7 的页面与故事的表：每一页有一个 `watchPage` 的故事，断言旧接口请求、失败的请求、页面错误为空（S2 的四个角色另断言请求的清单） |
| 13 | `await` 之后的跳转、提示先核对会话 | `make test-web`：每个修改的 hook 的 vitest 中"换账户之后兑现"的一行（P9–P11 的 `lateSettlings`；收尾的离开经 `followInSession`，2.7）；`make e2e`：W3 的会话切换 |
| 14 | 规模的对比 | 附录 A.6 |
| 15 | 总体设计 9.4 | 评审的提交 |

收尾的头上的输出写在 M3 设计第 14 节（评审的提交）：web 的门禁和 `make e2e` 在 `a3b2d00d` 上重跑，`make test`、`make lint-go` 沿用 `0c86665a` 的，`make gen-check`、第 8 条的 `grep`、oxlint 和 `deadsym` 沿用 `8345c2d5` 的（之后没有改到服务端的文件和这些交接）；与上表不同的是第 1 条 120 个（Chromium 中 118 个和 Firefox 中 A4 的 2 个）、第 6 条 `make test-web` 17 个任务（`@nerve/ui` 加了 `test`）、第 11 条 227 行和 web 的上限 292。

### 2.16 状态翻转

- **第 15 节**：收尾一行在提交 spec 和计划时改为"进行中"，带两个链接（Task 0，本提交）；"已完成"和评审的链接在评审的提交里。
- **第 14 节**：每一项的勾和证据（2.15，评审时在收尾的头上重跑的输出）在评审的提交里。
- **总体设计 9.4**：M3 改为"已完成"在评审的提交里。
- **前端改动清单 3.1**：M3 一行的"收尾合并之后改为已完成"在评审的提交里改为"已完成"。
- **9.7**：控制者的两个浏览器核对在本提交加入（Task 0）：C11 重写之后的弹窗（打开时后面的页面 `inert`、`aria-hidden`，Tab 在弹窗里转，Escape、点外面关上而请求在路上时不关，组字的 Escape 不关，焦点回到打开它的控件，弹窗里的下拉框和选择器能用，被拒绝的提示在弹窗开着时被读出；焦点在 Firefox、Safari 中也看一遍）；C12 离开工作区的入口（四种角色各离开一次，键盘能到，唯一的管理员被拒绝时弹窗留着、原因被读出，落点同 W11，跟进只在离开的会话里，中文的文案）。收尾的评审也是控制者的。

### 2.17 浏览器核对之后的修复（C11、C12）

控制者在 `1669ac62` 的副本上做了 9.7 的两个浏览器核对（2026-10-15，`$M3TMP/closeoutbrowser/notes.md`：Chromium 由 Playwright MCP 手动核对，WebKit、Firefox 跑仓库的故事和一个键盘脚本）。多数通过；没有通过的 8 条（F-A4、C11-1–C11-4、C12-1–C12-3）由一个修复轮在根上改，每条的改法是控制者 2026-10-15 的裁定（`.superpowers/sdd/closeout/browser-fix-brief.md`）。每条的检查先在 `1669ac62` 上或在它的变异上失败（附录 A.2 的 `BC.1`–`BC.22`）。三个提交：第 1 条，第 2–8 条的代码和测试，本 spec、交接和记录。

控制者读了修复轮的报告之后，跟进一轮（2026-10-15，`.superpowers/sdd/closeout/browser-fix-followup-brief.md`）改第 2 条的焦点（F1：提示显示之后才给焦点，下面第 2 条的"焦点"一项），并补修复轮的报告记下的 M3 自己的两处 C11 缺口（第 9、10 条）。检查先在 `0bacceab` 上或在它的变异上失败（附录 A.2 的 `BC.23`–`BC.32`，`BC.6`、`BC.22` 的第二个版本）。两个提交：代码和测试，本 spec、交接和记录。

跟进一轮之后的再评审（`1669ac62..baec3e28`，C0/I1/M8，`$M3TMP/closeoutbf/review.md`）认为每一条都改在根上；留下的由第二个跟进一轮补（2026-10-15，`.superpowers/sdd/closeout/browser-fix-followup2-brief.md`）：两次清扫都漏掉的一个字段，项目导航的数量（I1，第 2 条的清点）；接上 `useRefusedFocus` 的八个表单没有检查（m1，第 2 条的检查）；`keepFocusIn` 的窗口失焦的检查（m2，第 4 条）和本轮新键的中文（m3，第 3、9 条）；弹窗里被拒绝时按钮先取得一次焦点（m4，第 4 条）；`BC.19` 由点击的超时发现（m6，第 7 条）；Firefox 的说法照 A4 显示的写（m8，第 1 条）；P1 拆成两个文件（裁定 8，第 11 条）；行号的引用（m5，附录 A.2）和新手引导的样子（m7，附录 A.8）。检查先在 `baec3e28` 上或在它的变异上失败（附录 A.2 的 `BC.33`–`BC.45`，`BC.12`、`BC.13` 的第二个版本）。两个提交：代码和测试（`refresh-lock.ts`、`playwright.config.ts` 的注释在内），本 spec、交接和记录。

第二个跟进一轮之后的再评审（`baec3e28..7cab7158`，C0/I1/M3，`$M3TMP/closeoutbf2/review.md`）认为它的每一条都改在根上，每个变异在附录 A.2 写的那一行被发现；留下的由第三个跟进一轮补（2026-10-15，`.superpowers/sdd/closeout/browser-fix-followup3-brief.md`）：项目导航的数量有两种规则，它的规则和数字输入框自己的约束，Enter 把后者交给 Base UI，确认 0、离开之后数量是存下的值，却照旧 `aria-invalid`、没有提示（I1）；M2、M3 别的字段有没有同样的情形（扫描）；空着的数量不被拒绝没有检查（m1）。这三件都在第 2 条的"一种规则"一项。另有 M2 设计第 16 节说 Firefox 中的竞争在 A4 里每次都发生（m2，第 1 条），项目偏好的 PATCH 有两个辅助函数（m3，第 3 条）。检查先在 `7cab7158` 上或在它的变异上失败（附录 A.2 的 `BC.46`–`BC.52`）。两个提交：代码和测试，本 spec、M2 设计和记录。

第三个跟进一轮之后的再评审（`7cab7158..7f16d26f`，C0/I0/M2，`$M3TMP/closeoutbf3/review.md`）认为它的每一条都改在根上。控制者随后在 `7f16d26f` 上重做 9.7 的两个浏览器核对（2026-10-15，`progress.md` 的"C11/C12 re-check"：WebKit、Firefox 跑仓库的故事，Chromium、Firefox、WebKit 跑一个针对性的脚本），都照旧，只留下弹窗的焦点的一处：在留着的弹窗里按 Escape（RC-1，第 4 条的"Escape"一项）。它和再评审的两处测试的缺口由最后一轮补（2026-10-15，`.superpowers/sdd/closeout/browser-fix-final-brief.md`）：三个文字的输入框的键盘只由 `inputMode` 给出，没有检查读它（m1）；月数在 12 之上只由表单的 `max: 12` 拒绝，P3 只试了 0（m2）；这两处都在第 2 条的"一种规则"一项。检查先在 `7f16d26f` 上或在它的变异上失败（附录 A.2 的 `BC.53`–`BC.58`，后四个是再评审的探查 R.8–R.11；前两个由它的跟进删去）。两个提交：代码和测试，本 spec。

控制者读了最后一轮的报告：它在 `keepFocusIn` 里写的三种情形（失去焦点而现在能取得的取回焦点）会撤销有意的失去焦点（报告的第 1 个担心：`DateDropdown`、M4 的标签选择让自己的按钮失去焦点，编辑器在触屏上让自己失去焦点），缺口窄得多，根在上一层的 `ModalCore`。最后一轮的跟进（2026-10-16，`.superpowers/sdd/closeout/browser-fix-final-followup-brief.md`）把它改在那里（第 4 条的"Escape"一项）：`ModalCore` 在弹窗不会关上的 Escape 上阻止默认，`keepFocusIn` 回到 `7f16d26f` 的规则，三种情形和它的两行 vitest 删去；最后一轮加的检查（W7:375、W4:345，`inputmode`，13 个月）照旧。检查先在 `7f16d26f` 上或在它的变异上失败（附录 A.2 的 `BC.59`–`BC.61`；`BC.53`、`BC.54` 随三种情形删去）。两个提交：代码和测试，本 spec。

它的再评审（`7f16d26f..3dc4ca0d`，C0/I1/M2，`$M3TMP/closeoutbf4/review.md`）认为它改在根上，范围却太宽：React 把嵌在另一个弹窗里的弹窗的 Escape 也冒泡给外层，外层没有 `handleClose` 时阻止它，里层能关的弹窗就不再关上（I1）；W4、W7 的注释照旧说三种情形（m1）；处理的说明和本条说没有 `handleClose` 的弹窗不在 Escape 时关，其实 9 个中 7 个由自己的监听关（m2）。最后一轮的第二个跟进（2026-10-16，`.superpowers/sdd/closeout/browser-fix-final-followup2-brief.md`）补这三处（第 4 条的"Escape"一项；m2 说的那句在 2.5 和附录 A.3 也一并改）：一个 Escape 只由最里层的弹窗决定。检查先在 `3dc4ca0d` 上或在它的变异上失败（附录 A.2 的 `BC.62`）。两个提交：代码和测试，本 spec。

第二个跟进的窄的再评审（`3dc4ca0d..09f56d57`，C0/I0/M2，`$M3TMP/closeoutbf5/review.md`）认为认领改在根上，嵌套和先后的每种情形都对；它指出两处：认领跟着 React 的树而不跟着 DOM 的理由没有检查守住（m1：按 DOM 上最近的 `role="dialog"` 认领的变异通过全部四行），`handleClose` 这个 prop 的说明仍说不传时什么都不关（m2）。最后一轮的第三个跟进（2026-10-16，`.superpowers/sdd/closeout/browser-fix-final-followup3-brief.md`）补这两处（第 4 条的"Escape"一项）：`modal-core.test.tsx` 多弹层的一行，prop 的说明照处理的说明改；检查在那个变异上失败（附录 A.2 的 `BC.63`）。两个提交：代码和测试，本 spec。

1. **F-A4：两个 Firefox 标签页同时刷新时会话被撤销**（M2 的代码；负责人 2026-10-15 选 A）。
   - **原来**：A4 的 navigator.locks 一种在 Firefox 中 3 次都失败，nerve 记下 `refresh token reused: session revoked`，两个标签页都退出。`locks.request` 在任务的 Promise 兑现时（那个任务的微任务中）就放开锁；A4 表明，在 Firefox 中这样放开的锁可能比这个任务写的 localStorage 先到下一个标签页（这是与 A4 相符的解释，不是读了 Gecko 的源码得到的 Firefox 内部的事实；第二个跟进一轮的 m8）。那个标签页拿到锁，读到的 `nerve.auth`（`token-manager.ts:244`）还是旧的，用已经轮换掉的刷新令牌再刷新一次，nerve 把它当作重用（A5）。租约的一种通过（放开租约本身是一次 LocalStorage 的写）。
   - **改法**：`core/lib/auth/refresh-lock.ts` 的 `webLock` 在 `locks.request` 的回调里写 `try { return await task(); } finally { await sleep(0); }`：锁在任务兑现之后的下一个任务才放开（A4 中这样放开的锁排在任务的写之后）；值和拒绝原样传出。
   - **检查**：`refresh-lock.test.ts` 新加两行（假的 `LockManager`）：任务兑现、它的微任务跑完之后锁仍被持有，下一个定时器的任务之后才放开；值和拒绝照旧传出。两行在 `1669ac62` 的锁上都失败。`e2e/playwright.config.ts` 加 `firefox` 项目（`devices["Desktop Firefox"]`），只跑 A4 的页面测试（`grep: /A4 \(page\)/`）：其余故事期待 Chromium 的控制台消息和剪贴板的权限（K28，交给 M8）。修好之后 `--project=firefox --repeat-each=5` 10 次都通过。在 `1669ac62` 的锁上，navigator.locks 的一种失败在 `saveProfileStep` 等回答的超时（`fixtures/onboarding-pages.ts:12`：会话已被撤销），不是一个断言。
   - **随之改的**：持续集成装 Chromium 和 Firefox（`.github/workflows/ci.yml`）；README 的首次运行、M0 设计的 CI 一行、M2 设计 7.1 和第 16 节。变异 `BC.1`。第三个跟进一轮（再评审的 m2）：第 16 节照 A4 量到的次数说"几乎每次都发生"（`1669ac62` 的锁：控制者的核对 3 次中 3 次、修复轮的探查 10 次中 10 次、再评审 5 次中 5 次；`BC.1` 14 次中 13 次，附录 A.2）。
2. **C11-1：字段的提示是它的描述，被拒绝的字段取得焦点**。
   - **原来**：每个表单的提示是字段旁一个普通的 `span` 或 `p`，没有什么指向它。有的控件 `aria-invalid`（在 propel 的 `Field invalid` 里的），没有一个有 `aria-describedby`；nerve 拒绝之后焦点留在原处（常常在 `body` 上，见第 4 条），读屏什么也读不到。
   - **改法**（一种写法）：M2、M3 每个显示提示的字段（客户端的规则或 nerve 的拒绝），提示是 propel 的 `FieldError`（Base UI 的 `Field.Error`，`match` 时显示），放在字段的 propel `Field` 里。Base UI 把它的 id 放进控件的 `aria-describedby`，控件 `aria-invalid`。
     - 控件是 propel 的 `Input`、`TextArea`（Base UI 的控件）。新手引导的两步原来是普通的 `<input>`，改为 `FieldControl render={<input … />}`，输入框的样子不变；字段的别处差几像素（再评审的截图，附录 A.8；第二个跟进一轮的 m7）：没有提示时，新建工作区一步的地址的说明离输入框近 2 像素（它在 `Field` 里，`Field` 的 `gap-1.5` 代替外层的 `gap-2`），居中的一块随之移 1 像素；提示离输入框近 2 像素；被拒绝的字段有焦点，显出焦点的外圈，不显出红框。说明照旧放在 `Field` 里。
     - 不是 Base UI 的控件由提示的 id 描述：`@nerve/ui` 的 `CustomSelect`（API 令牌的期限、新建工作区的规模）和 `CustomSearchSelect`（添加项目成员一行的成员）多两个 prop：`describedBy`、`invalid`（按钮 `aria-invalid`）。两者共用 `dropdowns/field-button.ts` 的 `fieldButtonProps`。修复轮另给它们 `buttonRef`（`Controller` 的 `field.ref`，让 react-hook-form 能把焦点给选择），跟进一轮的焦点由 `aria-invalid` 找到字段，它没有用处了，删去（`useFieldButton` 随之是 `fieldButtonProps`）。新手引导的规模的按钮组是 `role="group"`，以标签为名、以提示为描述。
     - **焦点**（跟进一轮的 F1；修复轮原来由 react-hook-form 给：`setError(…, { shouldFocus })` 和 `shouldFocusError`，焦点事件的那一刻提示还没有渲染，见本条最后一项）：两种原因（提交时没过规则、nerve 拒绝在字段下）和登录表单只有一种写法，`core/lib/refused-focus.ts` 的 `useRefusedFocus(attempt)`。表单的元素收它给的 ref（`<form>`；工作区设置、状态和标签的表单没有 `<form>`，给包着字段的元素）。`attempt` 每次尝试变一次，别的时候不变：react-hook-form 的 `formState.submitCount`（`handleSubmit` 在最后一次 `state.next` 里给它加一，同一次交出错误；nerve 的拒绝在 `onValid` 里设下，每个表单的 `onValid` 都等到它），登录表单是 nerve 最后一次的拒绝。每次之后，元素里文档顺序第一个 `aria-invalid` 的控件取得焦点（它就是以提示为描述的那个控件）。打字时的重新校验不改 `attempt`：在别的字段加了错误也不移动焦点（新建工作区的名字给出地址时就是这样）。"已经有焦点的字段留着焦点"照这样读：第一个被拒绝的字段已经有焦点时，焦点不动，再给一次焦点什么也不做，不再发焦点事件（HTML 的聚焦步骤）。
     - react-hook-form 自己的焦点关掉：每个表单的 `useForm` 写 `shouldFocusError: false`，`setError` 不带 `shouldFocus`。`form-refusal.ts`、各 hook 和它们的测试回到 C11-1 之前（`UnderField` 和 `fake-refusal.ts` 的 `focusedUnder` 删除）。`Controller` 的 render 照旧把 `field.ref` 给输入框（react-hook-form 的写法，`setFocus` 读它；状态、标签的表单打开时就由它把焦点给名字）。
     - **时机，和为什么是副作用**：焦点要在 React 提交提示之后，还要在那次提交引起的渲染之后。propel 的 `FieldError`（Base UI 的 `Field.Error`）在它自己的布局副作用里把 id 交给 `Field`，控件的 `aria-describedby` 在随后的一次同步渲染里才有，React 在从那次提交返回之前跑完它。所以 `useRefusedFocus` 在布局副作用里排一个微任务，在微任务里给焦点；焦点事件的那一刻，控件 `aria-invalid`、以提示为描述。量过的：在布局副作用里同步地给，控件还不是被描述的（`BC.26`）；`0bacceab` 的登录表单在 `useEffect` 里给，焦点事件的那一刻同样没有描述（A2 的新检查在它上失败）。没有选 `flushSync`：`flushSync(() => setError(…))` 之后再 `setFocus` 只管 nerve 的拒绝；没过规则的错误由 `handleSubmit` 自己设下、交出，要在 `onInvalid` 里另写一份，登录表单又是第三份，第一个字段还要按文档顺序另排（`setFocus` 按名字找）。
     - propel 的 `FieldError`、`Field` 不收 `className`，提示的字号照 propel 的尺寸：原来 11 像素的（`text-11`、`caption-sm`）是 `lg`（12 像素），13 像素的是 `xl`。原来的内外边距去掉；标签一行的提示另包一层 `p-0.5 pl-8`，留在原位。提示出现时字段下方多 2–6 像素（`Field` 的 `gap-1.5`）。
   - **清点**（brief 的清单，`fw/bc-c111-inv.sh` 和第二次的 `fw/bc-msgsweep.sh`）。
     - 照上面改的：新建项目、项目设置、新建工作区、新手引导的工作区和个人资料、工作区设置、状态、标签、邀请、API 令牌、修改密码、个人资料、自动归档的月数、登录；添加项目成员一行没有选成员时的"Please select a member"是第二次扫描找到的，第一次的清点漏了它。项目导航的数量（`navigation/project-navigation-dialog.tsx`，W8 的弹窗）是第二个跟进一轮补的（再评审的 I1）：它的值是组件的状态，不经 react-hook-form，两次扫描（一次照 brief 的清单，一次找 react-hook-form 的写法）都没有找到它。照新手引导的写法：`Field invalid`（规则拒绝打的字时，提示同时显示；空着不算）包着标签和输入框，输入框是 `FieldControl render={<input … />}`（输入框的样子不变；第三个跟进一轮起是文字的输入框、数字的键盘，没有数字输入框的上下箭头，见下面的"一种规则"），提示是 `FieldError match size="lg"`（原来是 11 像素的一段 `span`，`pl-0.5`）。规则在打字时就显示，焦点本来就在这个字段上，不移动焦点。数量 `aria-invalid` 恰在提示显示时（第三个跟进一轮之前，Enter 之后不是，见"一种规则"）。
     - 第三次扫描（第二个跟进一轮，`fw/f2-dangersweep.py`：web 应用的 `.tsx` 中每一处 `text-danger`、`danger-primary`，标签的必填星号 `after:` 除外，64 处）：M2、M3 中再没有字段旁的提示是普通的一段字。M2、M3 的其余各处是必填的星号、警告的图标、菜单项（离开、移除、删除）的颜色、通知的小点、开发时的错误页，和下一项的项目设置的时区、停用账户的 `role="alert"`。M4–M8 的照它们的交接（迭代、模块、视图的名字，Webhook 的地址，工作项的标题，链接的地址）；交接没有点名的五处写在第二个跟进一轮的报告里，留给控制者：工作项详情的标题（`issues/title-input.tsx:180`）、收集箱新建的标题的长度（`inbox/modals/create-modal/issue-title.tsx:48`）、附件的错误（`issues/attachment/attachment-upload.tsx:63`，不是字段）、模块的状态选择的红字（`modules/select/status.tsx`，没有提示的字）、筛选的日期范围不完整时的红字（`rich-filters/filter-value-input/date/range.tsx:56`）。控制者裁定写进各自的交接（评审的提交）：M4 第 7 节两处（工作项的标题、筛选的日期范围），M5 第 3 节（附件），M6 第 3 节（模块的状态），M7 第 3 节（收集箱新建的标题）。
     - 不链接的：项目设置的时区的提示到不了（时区总有值）。新建工作区的规模的提示几乎到不了，照样链接。删除、离开的确认框的输入框不显示提示；停用账户的拒绝是 `role="alert"` 的一段，不在字段下。
     - M4–M8 的表单（迭代、模块、视图、工作项、链接、Webhook、稍后提醒）交给它们（第 4 节）。
   - **一种规则**（第三个跟进一轮：再评审的 I1、m1 和扫描）：字段 `aria-invalid` 恰在它的提示显示时。
     - **原来**：Base UI 1.7.0 的 `Field.Control` 在输入框上按 Enter 时取输入框自己的有效性（`field/control/FieldControl.mjs:133-135`），有 `validationMessage` 就把字段标为无效；`Field` 的 `invalid` 能强设无效，不能强设有效（`field/root/FieldRoot.mjs:88`）；之后只有字段无效、又不是 `valueMissing` 时打字才重新校验，值由状态放回时不重新校验。所以输入框自己的约束（`type="email"`、`"url"`、`"number"`，`min`、`max`、`required`、`pattern`、`minLength`、`maxLength`）与页面的规则不一致时，或值随后由状态放回时，Enter 留下一个 `aria-invalid`、没有提示的字段。项目导航的数量（`type="number" min="1" step="1"`）就是这样：打 0、Enter、Tab 之后数量是存下的 10，却 `aria-invalid`，没有提示，直到再在其中打字（再评审的探查 ZZC，三种浏览器都是；Firefox 中打字母也是，`badInput`，ZZE）。
     - **改法**：页面的规则是字段唯一的规则，输入框不带自己的约束。数量是 `type="text" inputMode="numeric"`（数字的键盘），没有 `min`、`step`；`onChange` 只留数字，规则只有 `countOf`；`blockNonDigits`（挡住 e、E、+、- 和小数点的按键）没有要挡的了，删去。数字输入框的上下箭头随之没有（应用的 CSS 没有藏起它们：探查 ZZI 在 Chromium 中取得焦点、指针经过时的截图，`fw/f3-shots/`），方向键不再一步一步改数（10 → 11）；不取得焦点、指针不经过时，数量与数字输入框逐像素相同（附录 A.8）。
     - **扫描**（`fw/f3-nativesweep.py`：web 应用的组件和页面中每个 propel 的 `Input`、`TextArea`、`FieldControl`，连同它 render 的输入框，带上面这些属性的），拿不准的在 `7cab7158` 的副本（`$M3TMP/closeout-mut/probe3`）中用 Chromium 探查（`fw/f3-probes/`）。改的三处都照数量的改法：
       - 自动归档的自定义范围的月数（`automation/select-month-modal.tsx`，`type="number"`、`min={1}`、`max={12}`）。探查 ZZG：打 0、Enter，月数 `aria-invalid`，没有提示，也没有发出 PATCH：表单没有 `noValidate`，浏览器自己的范围拦住提交，react-hook-form 的规则（1–12）不跑；1.5、Enter 同样（`stepMismatch`），Tab 之后仍是。现在是文字的输入框、数字的键盘，`onChange` 只留数字，规则只有表单的 1–12：打 0 时显示"Select a month between 1 and 12."（原来由浏览器自己的校验拦住，没有表单的提示）。
       - 登录、注册的邮箱（`account/auth-forms/password.tsx`，M2，`type="email"`）。探查 ZZF：打"abc"、Enter，焦点还在时 `aria-invalid`，没有提示（页面的提示在离开字段之后才显示）；页面接受、只有邮箱输入框拒绝的地址（带引号的名字 `"ab"@example.com`），Enter、Tab 之后 `aria-invalid`，没有提示。现在是 `type="text" inputMode="email"`（邮箱的键盘，`autoComplete="email"` 照旧）。邮箱输入框去掉地址两边的空格（ZZJ：`" abc@example.com "` 读作 `abc@example.com`），`onChange` 照样 `trim()`。Chromium 的邮箱输入框还把非 ASCII 的域名转成 punycode（ZZK：`ab@bücher.de` 读作 `ab@xn--bcher-kva.de`），它过得了页面的规则；现在照打的字，页面的规则（`checkEmailValidity`，只认 ASCII 的域名，与邀请的地址一样）拒绝它，显示提示。nerve 自己的规则收非 ASCII 的域名。**控制者的裁定**（第三个跟进一轮之后）：页面上邮箱的规则只有一种，只认 ASCII 的域名，与邀请的地址一样，web 上一致，所以它拒绝 `ab@bücher.de`；改之前只有 Chromium 把这样的地址转成 punycode 而收下，Firefox、WebKit 原来就拒绝它（第三个跟进一轮的复审核对）；nerve 收它，产品还没有发布，没有人因此进不来；web 收不收 Unicode 的域名、规范的写法在哪一边（页面还是 nerve）是 M8 的事，写在 M8 的交接第 2 节（附录 A.8）。
       - 状态的名字（`project-states/create-update/form.tsx`，`maxLength={100}`；nerve 收 1–255 个字符）。探查 ZZH：经 API 建的 120 个字符的名字，编辑时删一个字（仍超过 100，`tooLong`），Enter 之后 `aria-invalid`，没有提示，Tab 之后仍是。`maxLength` 删去，名字的规则是表单的必填和 nerve 的 1–255：超过 255 个字符时 nerve 拒绝（`too_long`），名字 `aria-invalid`、以"Too long"为描述（ZZL）。不改作 `maxLength={255}`：输入框按 UTF-16 的单位数，nerve 按字符数，一个表情是两个单位、一个字符，经 API 起的名字仍可能超过它。
       - 不改的：个人资料的邮箱（`settings/profile/content/pages/general/form.tsx`，`type="email"`）`disabled`，工作区设置的地址（`workspace/settings/workspace-details.tsx`，`type="url"`）`readOnly disabled`：取不到焦点，Enter 到不了。M2、M3 别的 Base UI 控件不带自己的约束（修改密码、登录的密码是 `password` 或 `text`）。
       - M2、M3 之外的，只记下，没有改，写在第三个跟进一轮的报告里留给控制者：Webhook 的地址（`web-hooks/form/input.tsx`，`type="url"`，在 `Field` 里，M8）有同样的情形；工作项的标题（`issues/title-input.tsx` 的 `TextArea`，`maxLength`，M4）是多行的输入框，Enter 不取有效性（`FieldControl.mjs:133` 只认输入框）；收集箱新建的标题（`inbox/modals/create-modal/issue-title.tsx`，`required`，M7）不在 `Field` 里，Base UI 不标它。控制者裁定 Webhook 的地址写进 M8 的交接第 1 节（评审的提交）；工作项的标题、收集箱新建的标题在上面第三次扫描的五处之中。
     - **检查**（四个测试在 `7cab7158` 的代码上都失败，在 W8:146、P3 page:185、A2:35、P6 page:317 的断言上：这是第三个跟进一轮的测试，最后一轮起前三个测试中 `inputmode` 的检查在这几处之前，`7cab7158` 的代码先在 W8:136、P3 page:182、A2:28 失败；之后的几处在那里到不了：清空、1.5、空格由 `BC.47`、`BC.49`、`BC.51` 看住，带引号的地址（A2:42）在 `7cab7158` 上 `aria-invalid` 由探查 ZZF 量到）：
       - W8：打 0（W8:138–140）之后 Enter、Tab：数量是存下的 10，不 `aria-invalid`，没有描述、没有提示（W8:143–148）；清空：不 `aria-invalid`，没有提示（W8:150–152，m1：再评审的探查 R.2 去掉"空着不算"，原来没有检查发现它）。
       - P3 page：自定义范围打 0、Enter：月数以"Select a month between 1 and 12."为描述、`aria-invalid`（P3 page:183–186）；打 13、Enter 同样（P3 page:187–190）；打 1.5 读作 15（P3 page:191–192）。
       - A2：注册页打"abc"、Enter：焦点还在时不 `aria-invalid`（A2:35）；Tab 之后 `aria-invalid`、以"Email is invalid"为描述（A2:37–38）；带引号的地址 Enter、Tab 之后不 `aria-invalid`（A2:42）；两边的空格去掉（A2:45）。
       - P6 page：经 API 建的 120 个字符的状态名，编辑，End、Backspace、Enter、Tab 之后不 `aria-invalid`（P6 page:317）。
       - 最后一轮（第三个跟进一轮之后的再评审的 m1、m2）：手机的键盘只由 `inputMode` 给出（`type="number"`、`"email"` 原来自己给出），读它的检查各一处：数量 `inputmode` 是 `numeric`（W8:136），月数也是（P3 page:182），登录、注册的邮箱是 `email`（A2:28）。月数在 12 之上只由表单的 `max: 12` 拒绝（数字输入框的 `max={12}` 原来在它之前拦住），打 13 的那一处就是它的检查（P3 page:187–190）：去掉 `max: 12`，13 发给 nerve，nerve 拒绝（`MaxArchiveIn` 为 12），原因在提示里，不在字段下。四处在 `7f16d26f` 上都通过（属性和规则本来就对），由再评审的探查 R.8–R.11 看住，它们原来都存活。
     - 变异 `BC.46`–`BC.52`，最后一轮的 `BC.55`–`BC.58`（附录 A.2）。
   - **检查**：被拒绝之后，字段取得焦点、`aria-invalid`，`toHaveAccessibleDescription` 是提示。
     - 7 个故事（行号是焦点的那一行，描述的在它之后；第三个跟进一轮之后的）：P1（标识已被占用，P1 page:148）、W1（地址已被占用，经 `refused`，W1:108）、P6（状态名，P6 page:167）、P7（标签名，P7 page:156）、W4（邀请的两行，第一行取得焦点，W4:310）、A7（当前密码错误、新密码太常见，A7:60、66）、S7（添加成员一行没有选成员，S7 project:161）。这 7 处在改之前都失败。
     - 每个表单一处（第二个跟进一轮的 m1）：接上 `useRefusedFocus` 的 16 个元素中原来没有检查的 8 个各加一处，被拒绝之后字段取得焦点、以提示为描述（行号是焦点的那一行）。四处跟在故事已经引出的拒绝之后：项目设置（标识已被占用，P3 page:80）、个人资料（名字里有网址，A8:109）、新手引导的个人资料（同上，A10:77）、新手引导的邀请（一行空着提交，W1:240）。另外四处由故事里已有的一步加一次填写或点击引出：工作区设置（名字空着提交，W3:273）、API 令牌（没有选期限就生成，期限的选择取得焦点，A11:54）、自动归档的自定义范围（月数空着提交，P3 page:196）、新手引导的新建工作区（nerve 的检查拒绝保留的地址 `settings`，W1:215）；所以没有要写"为什么不"的。这 8 处在 `baec3e28` 上都通过（接线本来是对的），每一处由去掉那个表单的 ref 的变异看住（`BC.34`–`BC.41`，前四个是再评审的探查 Q.4–Q.7）。项目导航的数量（I1）：W8 打 0，数量 `aria-invalid`、以"Minimum value is 1"为描述（W8:139–140），在 `baec3e28` 上失败（`aria-invalid` 为空），变异 `BC.33`；第三个跟进一轮另加 Enter、Tab 和清空之后的检查（上面的"一种规则"）。
     - 取得焦点的那一刻（跟进一轮）：`e2e/fixtures/browser.ts` 的 `recordFocuses` 在页面里听 `focusin`，记下目标的 `aria-invalid` 和描述（`aria-describedby` 指向的元素的文字），故事断言最后一次记下的。P1（空着提交时名字的规则 P1 page:109，标识已被占用 P1 page:149）、A7（当前密码错误 A7:61、新密码太常见 A7:67）、A2（注册时密码太常见，登录表单，A2:73）、W4（新加的一行空着提交时地址的规则，W4:336；也断言没有发出邀请）。P1 的标识、W4 的邀请被弹窗里按下的按钮发出、被 nerve 拒绝：第二个跟进一轮起这两处扣住回答，回答之后记下的焦点整个只有被拒绝的字段（P1 page:149、W4:311；第 4 条）。在 `0bacceab` 上 P1、A7 失败：焦点事件的那一刻 `aria-invalid` 为空、描述为空（P1 的标识一处另在去掉名字一处的一次中量到）；A2 失败：`aria-invalid` 已有，描述为空。
     - vitest：`project/create/common-attributes.test.tsx`（jsdom：`Field invalid` 加 `FieldError` 把它的 id 放进输入框的 `aria-describedby`、显示提示；跟进一轮的表单照新建项目的写法，`shouldFocusError: false` 和 `useRefusedFocus`，焦点事件的监听记下那一刻的 `aria-invalid` 和描述，nerve 的拒绝在 `handleSubmit` 的 `onValid` 里设下）：两行在 `0bacceab` 的写法（react-hook-form 的焦点）上都失败，那一刻 `aria-invalid` 为 null、描述为空。`lib/refused-focus.test.tsx` 4 行：没过规则时第一个字段（文档顺序），nerve 以别的顺序说出的拒绝的第一个，没有被拒绝的和打字时的重新校验都不移动焦点，第一个已经有焦点时不再发焦点事件。
     - 变异 `BC.2`、`BC.5`、`BC.6`（第二个版本）、`BC.21`、`BC.22`（第二个版本）、`BC.23`–`BC.29`、`BC.32`–`BC.41`、`BC.46`–`BC.52`；`BC.3`、`BC.4` 删去（附录 A.2）。
   - **修复轮留给控制者的一点**（已由跟进一轮的 F1 改）：在 jsdom 中量到，react-hook-form 的 `setError(…, { shouldFocus })` 在 React 渲染提示之前就把焦点给了字段，`handleSubmit` 的 `_focusError` 也是：焦点事件的那一刻，字段还不是 `aria-invalid`、还没有描述，读屏可能读不到提示。控制者裁定这是真的，改法见上面的"焦点"和"时机"两项。
3. **C11-2：自动归档的"Customize time range"是列表的一项**。
   - **原来**：它是 `CustomSelect` 列表里的一个 `<button>`。列表取得焦点，方向键只在选项之间移动，Tab 关上列表，键盘打不开选月数的弹窗。
   - **改法**：它是 `CustomSelect.Option`，值是哨兵 `CUSTOM_RANGE`（`automation/auto-archive-automation.tsx`）：选它打开弹窗，选别的保存月数；月数的项以值为 key。
   - **`CustomSelect` 的 Enter**（brief 之外，K11 在根上的修法）：`openOnEnter` 原来对按钮 `click()`。指针打开过列表之后，Headless UI 的按钮把前面没有指针的 click 当作指针的那一下，忽略它，Enter 就打不开。现在给按钮空格的 `keydown`，Headless UI 照它打开列表。
   - **清扫**（M2、M3 的列表和菜单里不是选项或菜单项的控件，`fw/bc-listsweep.py`）。
     - 项目页头的"更多"菜单（`navigation/tab-navigation-overflow-menu.tsx`）也是这样：每个标签页是一个菜单项里的链接，"显示""设为默认"的按钮在项里面，方向键到不了，按钮只在指针经过时显示（在 `Tooltip` 里）。现在每个标签页是一个以链接渲染的菜单项，每个动作是一个以它的标签页为名的菜单项（"Show Views""Set Views as default""Clear Views as default"），方向键到达时显示；菜单的按钮名为"More tabs"。propel 的 `MenuItem` 为此多 `render`、`title` 和方向键选中时的底色；新加三个动作的键和菜单按钮的键，`tab_navigation.show` 删除。
     - 照旧的：工作区菜单（链接包着项）、切换账户的下拉框（它就是项）、`CustomMenu` 自己、`CustomSearchSelect` 的 `footerOption`（没有调用方）。
     - M4、M6、M7 的几处写进交接（第 4 节）。
   - **检查**：P3（键盘打开选择，方向键到"Customize time range"，Enter 打开弹窗，Escape 之后焦点回到选择的按钮）；P8（"More tabs"，Enter，方向键到 Views 的链接，"Show Views""Set Views as default"取得焦点时不透明，回到 Views，Enter 去 `/views`；改之前在没有名字的按钮上超时）；`tab-navigation-overflow-menu.test.tsx` 改写，在 `1669ac62` 的组件上两行都失败。S7 照新的项改；第二个跟进一轮起 S7 的项目一半以中文的"更多标签页"打开它，"显示视图""取消视图的默认"在其中，方向键到模块的"显示模块""将模块设为默认"（S7 project:84–102，m3；`fixtures/api.ts` 的新函数 `changeProjectPreferences` 把模块和视图放进"更多"，视图是默认的标签页）。第三个跟进一轮（再评审的 m3）：P8 原来另有一个自己的 `change`，报出回答（`{ status, preferences }` 或 `{ status, code, errors }`，被拒绝的几次要它），`changeProjectPreferences` 却断言 200；现在 `fixtures/api.ts` 只有一个 `changeProjectPreferences`，照 P8 的写法（同 `changeProject`）报出回答，P8 导入它，P8 的检查意思不变，S7 自己断言 200（S7 project:48，同它前面的 `changeProject`，S7 project:44）。变异 `BC.7`–`BC.10`、`BC.44`（再评审的探查 Q.3：zh 的"显示"留在英文）。
4. **C11-3：弹窗开着时焦点不落到页面上**。
   - **原来**：用键盘提交的弹窗，按下的按钮在请求在路上时 `disabled`（F-1），浏览器把焦点交给 `body`，被拒绝之后焦点也留在那里。下一次 Tab 会回到弹窗，读屏却留在文档上。Chromium、Firefox 是这样；WebKit 在键盘按下时也是。
   - **改法**：`@nerve/ui` 的 `modals/keep-focus.ts` 的 `keepFocusIn(dialog)`，`ModalCore` 在弹窗打开时接上。
     - 弹窗里的一个 `focusout`，`relatedTarget` 为 `null`，之后 `document.activeElement` 是 `body`（或 `null`）时，把焦点给弹窗：Headless UI 的 `Dialog` 元素，`tabIndex -1`，以标题为名，加 `outline-none`。
     - 那个控件重新可用、焦点仍在弹窗上时，焦点还给它（`MutationObserver` 看它的 `disabled`）。这期间页面给了别的控件焦点（例如被拒绝的字段），就不动。窗口失去焦点不改 `activeElement`，不算。
     - **Escape**（最后一轮和它的跟进，控制者在 `7f16d26f` 上的核对 RC-1）：Headless UI 的 `Dialog` 在 `window` 上听 `keydown`，每个默认没有被阻止的 Escape 先让有焦点的元素失去焦点，再请求关上（`@headlessui/react` 2.2.10：`dist/hooks/use-escape.js` 跳过默认已被阻止的；`dist/components/dialog/dialog.js` 的回调：`preventDefault`，`document.activeElement.blur()`，再 `close`）。弹窗留着时（请求在路上，或没有 `handleClose`，如邀请的弹窗），`keepFocusIn` 把这也当作控件被禁用，三种浏览器中都量到两处缺口：
       - (a) 请求在路上时按 Escape，失去焦点的是弹窗自己：它被当作那个控件，等着还给按下的按钮的一下被去掉（`stopWaiting()`），改看弹窗自己的 `disabled`，被拒绝之后焦点留在弹窗上，不回到按钮（控制者的探查 `$M3TMP/closeoutbrowser/src2/e2e/c11/alert-probe.mjs`：删除标签的确认框，没有 Escape 时回到"Delete"，有 Escape 时不回）；
       - (b) 能用的控件被 Escape 失去焦点（例如邀请的弹窗里的一个地址，弹窗没有 `handleClose`，留着）：焦点给弹窗，等那个控件重新可用，永远等不到，用户丢了位置。
       - 根在上一层（最后一轮的跟进）：弹窗没有 `handleClose` 时，Headless UI 的关上什么也不做，它的失去焦点只拿走焦点。F-1 的写法让 `ModalCore` 知道这一刻：它没有 `handleClose`（M2、M3 每个有忙的状态的弹窗传 `handleClose={busy ? undefined : handleClose}`，11 个调用方和 `AlertModalCore` 的 `isSubmitting ? undefined : handleClose`；建项目（自己的 `useKeypress` 在 Escape 时关）、邀请成员（不关）不传。一直不传的 9 个中 7 个由自己的 `useKeypress` 在 Escape 时关，只有邀请成员和 API 令牌的新建不关；第二个跟进的 m2）。所以 `ModalCore` 在没有 `handleClose` 时也阻止 Escape 的默认，同组字的 Escape 一样（2.5），一个处理、一段说明写两个理由：Headless UI 既不让焦点失去，也不请求关上，焦点留在原处（(b) 的地址），请求在路上时等着的还焦点不被打扰（(a)）。调用方自己的监听照旧可以在这个 Escape 上关上弹窗：`useKeypress` 在 `document` 上听，不看默认是否已被阻止。
       - 处理在 `Dialog` 元素上，不在 `DialogPanel` 上：按钮在请求在路上时禁用，`keepFocusIn` 把焦点给的是弹窗元素自己，它在面板之外，这时按的键不经过面板。`Dialog` 上的 `onKeyDown` 渲染在弹窗元素上，照旧在弹窗里的控件之后（冒泡；经 portal 打开的列表也经 React 的树到它），选择的列表照旧先收起自己。弹窗里 Base UI 的弹层照旧在 Escape 时关上，平常的 Escape 到不了 `ModalCore`：弹层自己的 `onKeyDown`（`useDismiss` 给弹层的 props）关上它并停止传播（propel 的表情选择器用的 `@base-ui-components/react` 1.0.0-beta.3 `esm/floating-ui-react/hooks/useDismiss.js:381`、`:103-104`）；`useDismiss` 也在 `document` 上听，不看默认是否已被阻止（`@base-ui/react` 1.7.0 `floating-ui-react/hooks/useDismiss.mjs`，beta.3 同样）；表情选择器在自己的 `onKeyDown` 里也关上，在 `Dialog` 之前。组字的 Escape 不同：弹层的处理（`useDismiss.js:82`）和表情选择器的（`emoji-picker.tsx:125`）都让它过去，它经 React 的树冒泡到渲染弹层的 `ModalCore`，由那个弹窗认领、阻止（第三个跟进说明这一点，再评审的 m1）。
       - 最里层的弹窗拥有一个 Escape（第二个跟进，再评审的 I1）：React 让 `keydown` 经它的树冒泡，portal 也算，所以放在另一个弹窗的子元素里的弹窗，它的 Escape 也经过外层的处理。外层没有 `handleClose`（一直，或忙时）时阻止这个 Escape，里层有 `handleClose`、是 Headless UI 的最上一层，却不再关上。M4 的代码里今天就有（还没有故事打开它们）：工作项弹窗（`issues/issue-modal/base.tsx`，没有 `handleClose`）里的"Save this draft?"（`issues/confirm-issue-discard.tsx`），描述的编辑器在每次 Escape 时再要这个确认，键盘关不掉它；工作项弹窗和收集箱新建的弹窗里的父工作项选择。现在第一个看到一个原生 Escape 的 `ModalCore` 处理认领它（模块级的 `WeakSet<Event>`，`claimedEscapes`），之后的不再管它；React 由里向外冒泡，认领的就是最里层的弹窗。不用 DOM 上的 `closest('[role="dialog"]')`：Base UI 的弹层也带 `role="dialog"`，渲染在弹窗元素之外，表情选择器里组字的 Escape（上一项：它到得了 `ModalCore`）就不再被阻止，Headless UI 让搜索框失去焦点，回到 RC-1 的 (b)（建项目和 M7 的视图的表单都有表情选择器）；`modal-core.test.tsx` 的弹层的一行守住它（第三个跟进）。
       - `keepFocusIn` 不变，是 `7f16d26f` 的规则：失去焦点到 `body` 的控件把焦点给弹窗，重新可用时晚一个微任务还给它（m4），窗口失焦的守卫和 `stopped` 照旧。最后一轮在 `keepFocusIn` 里写的三种情形（失去焦点而现在能取得的取回）删去：它不只管 Escape，也会撤销有意让控件失去焦点的（`DateDropdown` 选了日期之后、M4 的标签选择关上时让自己的按钮失去焦点，编辑器在触屏上点图片时让自己失去焦点）。现在只有弹窗不关的 Escape 不再让焦点失去，这些照 `7f16d26f`。
       - 能关的弹窗照旧在 Escape 时关上，嵌在不能关的弹窗里的也是（第二个跟进起）：失去焦点的控件把焦点给弹窗（微任务中），弹窗随后关上，Headless UI 把焦点还给打开它的控件（S6、W11、S7，`modal-core.test.tsx` 的嵌套的一行）；组字的 Escape 照旧不关（S6、P1、P4 的 `closedByComposingEscape`）。
     - 还给控件的那一下晚观察者的回调一个微任务，停下之后不还（第二个跟进一轮的 m4）。被拒绝时，使按钮重新可用的那次提交也给出错误：React 在变更阶段去掉 `disabled`，观察者的回调随之排进微任务；`useRefusedFocus` 的微任务到布局阶段才排，排在它之后。原来回调里就还焦点，按钮先取得一次焦点，被拒绝的字段再取得（再评审在 Chromium、Firefox 中量到：Create project → 弹窗 → Create project → `#identifier`；读屏可能两次都读）。现在回调再排一个微任务，同一次提交排下的焦点先给，`activeElement` 不再是弹窗，就不还；没有字段被拒绝时（例如 W7 唯一管理员的离开），焦点照旧回到按钮。
     - 焦点在 `focusout` 派发完之后的微任务中给。在 `focusout` 里同步地给时，得到焦点的元素被移除（弹窗关上）之后 Chromium 不再把按键交给页面：整套运行时 S6、W11、S7 因此失败，在一个普通的页面上也复现（`fw/bc4-keys-probe.spec.ts`）。
   - **检查**：`keep-focus.test.ts` 5 行，`@nerve/ui` 的第一个 vitest（jsdom；包加 `test` 脚本，开发依赖加 `jsdom`、`vitest`）。W7 唯一管理员的离开改由键盘发出：扣住请求时按钮"Leaving"禁用，焦点在弹窗里（`focusInDialog`，`e2e/fixtures/dialogs.ts` 的新函数）；409 之后焦点在"Leave"上。改之前失败在 W7:370。变异 `BC.11`–`BC.13`。第二个跟进一轮：`keep-focus.test.ts` 7 行，多同一次提交的先后（页面在控件重新可用之后排下的焦点先给，控件不先取得）和停下之后不还两行，在 `baec3e28` 的 `keepFocusIn` 上都失败（先记下按钮）；窗口失焦的一行等观察者跑完再断言（m2，再评审的探查 Q.1 由它发现）。P1 的标识、W4 的邀请被拒绝时扣住回答，弹窗取得焦点之后才记，回答之后记下的焦点只有被拒绝的字段（P1 page:149、W4:311），在 `baec3e28` 上两处都先记下按钮（`{ id: "", invalid: null }`）。变异 `BC.45`（还焦点不晚一个微任务）、`BC.42`（窗口失焦也算失去焦点），`BC.12`、`BC.13` 的第二个版本。最后一轮（Escape）：W7 唯一管理员的离开在扣住请求时按 Escape：弹窗留着，焦点在弹窗里（W7:371–372），409 之后焦点照旧在"Leave"上（W7:375）；W4 空着提交之后，在那一行的地址上按 Escape：表单留着，焦点仍在那个地址上（W4:344–345）。它的跟进：`keep-focus.test.ts` 回到 `7f16d26f` 的 7 行，多最后一轮的一行（失去焦点之后、微任务之前页面给了别的元素焦点时，那个元素留着焦点：微任务里的 `lostToNothing`），共 8 行；最后一轮的三种情形的两行随它删去。`@nerve/ui` 加 `modal-core.test.tsx` 3 行（jsdom 渲染 `ModalCore` 和 Headless UI 的 `Dialog`；jsdom 没有 Web Animations，`getAnimations` 由 `vi.spyOn` 给空的，Headless UI 在测试中自己的替身每次调用都警告）：没有 `handleClose` 时在字段上按 Escape，焦点留在字段上，`keydown` 到 `document` 时默认已被阻止（Headless UI 在 `window` 上听，在 `document` 之后）；弹窗元素自己有焦点（按钮在请求在路上时禁用）时按 Escape，按钮重新可用时焦点回到按钮；有 `handleClose` 时 Escape 调用它。在 `7f16d26f` 的代码上（`ModalCore` 换回 `7f16d26f` 的，`keepFocusIn` 已是它的）前两行失败在焦点的断言上（`modal-core.test.tsx:96`、`:117`），W7 失败在 W7:375，W4 失败在 W4:345（附录 A.2 的"最后一轮的跟进的运行"）。变异 `BC.59`（没有 `handleClose` 时不阻止）、`BC.60`（处理在面板上）、`BC.61`（每个 Escape 都阻止）；`BC.53`、`BC.54` 删去。第二个跟进：`modal-core.test.tsx` 多嵌套的一行（共 4 行）：有 `handleClose` 的弹窗放在没有的弹窗的子元素里，在里层的字段上按 Escape，里层的 `handleClose` 被调用一次；在 `3dc4ca0d` 的代码上失败（`modal-core.test.tsx:150`，被调用 0 次）。W4、W7 的注释改说 `ModalCore` 在 Headless UI 的 `Dialog` 之前拦下 Escape（再评审的 m1），断言和行数不变。变异 `BC.62`（每个弹窗都处理冒泡到它的每个 Escape）；`BC.59`、`BC.61`、`T1.5`、`T10.4` 照新的文字加版本，`BC.60` 换成新的处理的文字（第三个跟进改正这一句）。第三个跟进：`modal-core.test.tsx` 多弹层的一行（共 5 行）：没有 `handleClose` 的弹窗的子元素里，一个带 `role="dialog"` 的弹层经 portal 渲染到 `body`（如 Base UI 的弹层），在它的输入框上按 Escape，`keydown` 到 `document` 时默认已被阻止：弹层在 DOM 上在弹窗元素之外，在 React 的树里仍是这个弹窗的。按 DOM 上最近的 `role="dialog"` 认领时它失败（`modal-core.test.tsx:173`，再评审的探查变异 P.1），在头上通过；另外四行在 P.1 下都通过。`handleClose` 的说明改说不传时 `ModalCore` 在 Escape 和点外面都不关，调用方自己的监听照旧可以在 Escape 时关（再评审的 m2）。变异 `BC.63`（按 DOM 认领）。
5. **C11-4：弹窗里打开的列表不让后面的页面露出来**。
   - **原来**：弹窗里一个 Headless UI 的 `Listbox`、`Combobox`、`Menu` 打开时，后面的页面不再 `inert`、`aria-hidden`，三种浏览器都是。这些列表默认 `modal`：弹窗不再是 Headless UI 的最上一层，它的 `useInertOthers` 停下，列表自己的只标 `body` 之下的元素。指针仍被背景挡住，读屏却读得到后面的页面。
   - **改法**：`ModalCore` 提供一个"在弹窗里"的 context，`@nerve/ui` 导出 `useInsideModal`。`CustomSelect`（`Listbox.Options`）、`CustomMenu`（`Menu.Items`）和 M4 的 `DateDropdown`（`dropdowns/date.tsx` 的 `Combobox.Options`，一行，写进 M4 的交接）在弹窗里 `modal={false}`；弹窗外不变。`CustomSearchSelect` 原来就 `modal={false}`。
   - **量过的**（`fw/bc5-probe-before.log`、`bc5-probe-after.log`；把 context 强设为假，就是 `1669ac62` 的行为）：建项目的网络、添加成员的角色、自定义日期的弹窗的下拉框（都是 `CustomSelect`）打开时后面的页面露出来，修好之后不露。负责人和成员的列表（`CustomSearchSelect`）、表情选择器（Base UI 的弹层）原来就不露。
   - **检查**：列表开着时 `pageBehindHidden`：A11（令牌弹窗的期限列表 A11:59，日期 A11:65）和 W4（邀请的角色列表，`sendInvitations`）。两处改之前都失败。变异 `BC.14`–`BC.16`。
6. **C12-1：用户读到的话不说"his"**。
   - en 的 `project_sole_admin` 改为"…and that admin's membership cannot end while it has other members…"，zh 改为"这位管理员的成员关系也不能结束"。
   - nerve 的问题说明：`workspace/domain/errors.go`、`project/domain/errors.go`，`project/domain/member.go` 的"is not one the account's workspace role allows"；引用它们的 Go 测试和 W9、P5 的断言随之。契约的例子没有引用它们（`make gen-check` 没有差异）。
   - en、zh 和 nerve 给用户的字符串中没有别的带性别的词（`fw/bc-c121.py`）。plan、各 Phase 的 spec、M3 设计的行文、zh 的"他们"、内部的 `fmt.Errorf` 和测试的注释照旧：是历史或内部的。变异 `BC.17`、`BC.18`。
7. **C12-2：zh 说"工作区"**：`accessibility.json` 的"工作区徽标""打开工作区切换器"（原来"工作空间"，别处 66 处都说"工作区"）。zh 的语言文件和 web 的源文件中不再有"工作空间"。S7 以中文的名字打开工作区切换器，点之前先断言它以这个名字看得见（S7:38；第二个跟进一轮的 m6：`BC.19` 由这个断言在 5 秒内发现，原来是点击等到测试的超时）。变异 `BC.19`。
8. **C12-3：首页的问候只用一个时区**。
   - **原来**：`home/user-greetings.tsx` 以浏览器的时区算时段、日期和星期，以账户的 `user_timezone` 显示时钟（控制者看到"早上好"配"Thursday, Oct 15 19:50"，而 UTC 还是 10 月 14 日）。
   - **改法**：四者都经一个 `inZone` 读账户的时区；没有设时区时照 `Intl` 用浏览器的（`timeZone: undefined`）。英文的格式照旧（日期的本地化交给 M8，F9）。
   - **检查**：vitest `user-greetings.test.tsx`。进程的时区由 `vi.stubEnv("TZ", "UTC")` 固定（`process.env` 被关键词守卫 `frontend-env` 拦住）；取一个在 UTC 和账户的时区中时段、日期都不同的时刻，问候、日期、星期和时钟都跟账户的时区。变异 `BC.20`。

9. **F2：邀请弹窗一行的移除按钮有名字**（跟进一轮；修复轮的报告记下的 M3 自己的 C11 缺口）。
   - **原来**：`workspace/invite-modal/fields.tsx` 一行的移除是一个只有图标的按钮，没有名字（邀请成员的弹窗和新手引导的邀请一步都用它）。
   - **改法**：照 2.9 一行的控件以那一行为名。有地址时是"Remove {地址}"（`common.remove_item`，已选筛选的移除用的同一个键，zh"移除 {地址}"），一行还没有地址时是"Remove invitation {n}"（新键 `workspace_settings.settings.members.modal.remove_row`，zh"移除第 {n} 个邀请"）；地址随输入（`useWatch`）。
   - **检查**：W4 被拒绝的两行之后加一行：三行的按钮各以地址或位置为名，按 erin 那一行的移除去掉它，其余两行留着，空的一行改名为"Remove invitation 2"（W4:323–330）。改之前（F1 已改、F2 还没有改的树上）失败在这一段的第一个断言（没有这个名字的按钮）。第二个跟进一轮起 S7 的邀请弹窗加一行，核对中文的"移除第 2 个邀请"，按它移除那一行（S7:113–117，m3）。变异 `BC.30`、`BC.43`（再评审的探查 Q.2：zh 的 `remove_row` 留在英文）。
10. **F3：新手引导的组织规模的按钮说出选了哪个**（跟进一轮；同上）。
   - **原来**：`onboarding/steps/workspace/create.tsx` 的规模按钮（修复轮放进 `role="group"`）是切换按钮，却不说出是否选中，只有样子不同。
   - **改法**：每个按钮 `aria-pressed`，选中的为 `true`。
   - **检查**：W1 的新手引导一个：选之前六个都不按下，选"2-10"之后只有它按下（W1:205–208）。改之前（同一棵树上）失败在 W1:205（六个按钮都没有 `aria-pressed`）。变异 `BC.31`。
11. **P1 拆成两个文件**（第二个跟进一轮；再评审的裁定 8，照 P3、P5、P6、P7）：`p1-create-project.spec.ts` 留 API 测试和它的辅助函数（`availability`、`read`、`notAllowed`），新的 `p1-create-project-page.spec.ts` 是三个页面测试和 `EMOJIBASE`，逐字移动（`fw/f2-split-p1.py`；`fw/f2-samebody.py` 核对每个测试和辅助函数在新文件里一字不差）。拆之前 4 个测试、69 个 `expect`、336 行代码，拆之后 1 + 3 个测试、18 + 51 个 `expect`、148 + 188 行（`fw/f2-count.py`）；之后页面一半多第 4 条的 2 个 `expect`（按钮禁用、弹窗取得焦点），头上是 53 个、190 行。两个文件没有共用的本地辅助函数，fixture 不变；标题照旧以"P1 (API)""P1 (page)"开头，`e2e:P1` 选中两个文件的 4 个测试（`playwright test --list`）。本 spec 写页面测试的行号作"P1 page:N"。W1（420 行）照旧一个文件（裁定 8；附录 A.5）。

依赖：`@nerve/ui` 加 `jsdom`、`vitest` 两个开发依赖和 `test` 脚本，web 应用加 `jsdom`（都取 catalog 的版本，锁文件中已有，没有新的 npm 包；`pnpm-lock.yaml` 只多这几行，`pnpm install --frozen-lockfile --offline` 通过）。

---

## 3. 与设计的差异和建议（控制者已裁定，2026-10-13）

每一条写明事实、建议和理由，以及不照建议时的退路。第 1–3 条是规则的偏离，第 4–16 条是文档写着"收尾决定"的建议，第 17–22 条是交给 M4–M8 的决定和收尾自己的取舍。控制者 2026-10-13 的裁定（`$M3TMP/closeout-architect-rulings.md`）写在每条之后，预检（`$M3TMP/closeout-preflight/preflight.md`）对裁定的补充一并写进。

1. **`IconButton` 和 `EmojiPicker` 的名字必传让 27 个只为使用方改到的 Plane 文件改动，其中 24 个变长**（规则的偏离：只为使用方改到的 Plane 文件不变长）。Task 7 把 propel 的 `IconButton` 的 `aria-label` 改为必传（第 4 条），`tsc` 让每个调用方给名字。设置的 2 个（个人设置的弹窗 59 → 67，M2；工作区和个人设置共用的移动导航 55 → 56，Task 2 的层级另加一行注释，那是收尾的对象，2.6）、M4 的 11 个（评论的卡片 179 → 186、描述的版本弹窗 186 → 193、活动的排序 22 → 31、编辑器标注块的图标按钮 104 → 105 等）、M6 的 6 个、M7 的 4 个 Plane 文件（视图的表单 308 → 309 在内）和应用侧边栏的展开按钮（`sidebar/sidebar-toggle-button.tsx` 28 → 31：原来记在收尾的对象里，预检指出它也只为名字改到）共多 88 行；另 3 个同样只加名字而不变长（M4 的 `activity-filter.tsx`，M7 的通知的筛选菜单和页头选项的一项）。每个只加经 `t()` 的名字（`aria-label`；评论和工作项的回应另传 `addReactionLabel`，评论卡片的 `EmojiReactionButton` 收 `aria-label`），多数还要 `useTranslation` 的导入和取 `t` 的一行，oxfmt 把带名字的元素拆成多行（附录 A.5 逐个列出）。`EmojiPicker` 的 `ariaLabel` 同样必传（Task 7 的预审修复，控制者 2026-10-14）：`Logo` 隐去图标的表情和连字之后（K3g，第 4 条），选图标的按钮里没有别的文字，不给名字的调用方的按钮就没有名字（原来以所选的表情为名）。M3 的两处（项目的表单、新建项目的页头）原来就传 `aria_labels.project_icon`；视图的表单（M7）经 `t("aria_labels.view_icon")`；编辑器标注块（M4）传英文的字面量"Callout icon"，`@nerve/editor` 不依赖 i18n，它的名字都是英文，交给 M8 的交接第 3 节。**建议：接受。** 名字是这些文件自己的行为（读屏原来读不到这些按钮），在根上改是 P11 的教训（共用组件的毛病在根上改），在每个 M 各补一遍就是同一个规则的几份实现，而新加的 `IconButton` 没有名字时 `tsc` 就拦住。**退路**：`aria-label` 留为可选，只给 M2、M3 的 7 处名字，其余 21 处写进各 M 的交接，再加一条关键词规则看住"没有名字的 `IconButton`"，例外带各 M 的期限。 **裁定：接受**（控制者 2026-10-13：在根上改共用组件是 P10、P11 立下的做法，退路是同一个规则在每个 M 各写一份再加守卫；条件是每个使用方的差异只加名字、`useTranslation` 的导入、`t` 的一行和 oxfmt 对那个元素的重排，预检逐个文件核对过 25 个；附录 A.5 记为写明的例外，列出 25 个文件和理由。Task 7 的预审修复照同样的条件加 2 个（名字是 `EmojiPicker` 的 `ariaLabel`），共 27 个，控制者 2026-10-14 裁定）。
2. **收尾改到的 8 个文件仍有 oxlint 警告**（规则的偏离：手改的文件结束时 0 条）。手改的 4 个：`navigation/top-nav-power-k.tsx`（Task 4 只改搜索的占位；4 条：两条 `exhaustive-deps`、可点击的 `div` 的 `click-events-have-key-events`、`prefer-tag-over-role`）、`power-k/ui/modal/shortcuts-root.tsx`（Task 2；2 → 1 条，剩搜索框的 `no-autofocus`）、`project/root.tsx`（Task 11 只改读工作区的三行；2 条 `exhaustive-deps`）、`@nerve/propel` 的 `emoji-reaction.tsx`（Task 7 加 `aria-label`；1 条 `no-array-index-key`）。只为 `IconButton` 的名字或 `showTooltip` 改到的 4 个：`description-versions/modal.tsx`（1 条 `tabindex-no-positive`，M4 的 `getTabIndex`）、`activity-filter.tsx`（2 条，可点击的 `div`）、`module-card-item.tsx`（5 条，P11 已交给 M6）、通知的筛选菜单（1 条 `no-map-spread`）。**建议**：后 4 个照 P11 的裁定 Q6 看待（同一个规则下改到的调用方，修它们会改 M4–M7 页面的 DOM 和副作用的时机，而无从核对），写进 M4、M6、M7 的交接（评审的提交加一行）；前 4 个在收尾的修复轮改掉：`project/root.tsx` 的两个副作用补上依赖（`isArchived`、`updateDisplayFilters`；它是 M3 的项目页，P4、S7 看着），快捷键的搜索框照 Task 12 的项目筛选写明 `autoFocus` 的理由（`oxlint-disable-next-line` 加理由），`emoji-reaction.tsx` 以表情为 key；`top-nav-power-k.tsx` 的四条改的是每个页面的页头（可点击的 `div` 改按钮改 DOM 和样式），交给 M8 的可访问性一节，与页头的帮助菜单、账户菜单一起改。**退路**：全部 8 个交给各自的 M（附录 A.5 的清单照抄进交接）。**裁定**（控制者 2026-10-13）：照建议，时间改为现在：手改的 3 个在修订中改掉，不留给修复轮（修复轮是给评审的发现的，计划写的文件里已知的警告是计划的事）；其余 5 个现在就写进交接。
   - `project/root.tsx`（Task 11）写全依赖：回调 `[clearAllFilters, clearAllAppliedDisplayFilters, isArchived, updateDisplayFilters, workspaceSlug]`，副作用 `[isArchived, updateDisplayFilters, workspaceSlug]`（原来是 `[pathname]`）。裁定的条件是说明依赖变时副作用做什么，预检的分析：`updateDisplayFilters` 是 `project_filter.store.ts` 的箭头字段，构造时经 `makeObservable` 包一次，引用不变；`ProjectRoot` 在项目列表和归档两个布局下各自挂载，归档的切换是一次跳转（卸载一个、挂载另一个），一次挂载之中 `isArchived` 不变，`pathname` 只随 slug 变。所以副作用照旧在挂载和换工作区时运行，不多取数、不多写 store；回调的依赖只改它的身份，并去掉一个陈旧的 `isArchived`。P4 的归档路径（列表 → 归档 → 恢复 → 列表）和 S7 的归档页看着它；行为不变，没有 W17 的行。web 的上限 298 → 296。
   - 快捷键的搜索框（Task 2）：`autoFocus` 照 Task 12 的项目筛选写明理由（`oxlint-disable-next-line`），抑制随之多一条（第 20 条）。
   - `emoji-reaction.tsx`（Task 7）以表情为 key，`@nerve/propel` 的上限 11 → 10。
   - 交出的 5 个由 Task 15 写进交接（不是评审的提交）：`description-versions/modal.tsx`、`activity-filter.tsx` 给 M4（第 8 节），`module-card-item.tsx` 在 M6（第 4 节，P11 已交给它），通知的筛选菜单给 M7（第 4 节），`top-nav-power-k.tsx` 给 M8（第 4 节：四条警告，与页头的帮助菜单、账户菜单一起改）。Task 8 的修复轮 1 加一个（控制者 2026-10-14）：只为 `CustomMenu` 改到的收藏的文件夹（`workspace/sidebar/favorites/favorite-folder.tsx`，2 条 `no-shadow`）给 M7（第 4 节）。
   - 上限：web 303 → 301（Task 2）→ 298（Task 8：侧边栏的 `exhaustive-deps`、修复轮 1 项目标签栏的菜单的两条）→ 296（Task 11）→ 293（Task 12）→ 292（最终评审的修复轮的后续一轮：自定义日期的下拉框的 `no-array-index-key`，2.5），`@nerve/ui` 15 → 14（Task 1）→ 12（Task 8：`use-dropdown-key-down` 删除，2.9），`@nerve/propel` 11 → 10（Task 7）。
3. **Task 的切分：16 个**（brief 的上限是约 16 个、每个约 1,500 行）。原型原来是 15 个 Task；写计划时第 12 个（收尾的扫描找到的英文）量出 1,733 行块，加上说明会超过约 1,500 行，所以在原型中把它分成两个：Task 12（项目列表页、侧边栏、标签栏的英文）和 Task 13（项目设置的标题、功能的开关、自动归档、没有项目的设置页、新建工作区和新手引导的标题、提示的区域），各自的树都跑过门禁（附录 A.1）。之后的 Task 依次后移。最长的 Task 14 是 1,361 行（附录 A.9）。**建议：接受**（P11 第 3 节第 1 条的先例）。 **裁定：接受**（在上限上，不超过；P11 第 3 节第 1 条的先例）。
4. **K3b：`IconButton` 的名字在根上必传**（P11 第 5 节写"收尾决定"）。见第 1 条。另有三处随之：表情回应的按钮收 `aria-label`（提示显示它），图标的连字和表情 `aria-hidden`（K3g），选图标的按钮因此只显示图标，`EmojiPicker` 的 `ariaLabel` 同样必传（Task 7 的预审修复，第 1 条）。**建议：接受**（Task 7）。 **裁定：接受。**
5. **K5：`copy-hook` 规则现在就加，带 20 个有期限的例外**。复制只经 `useCopyLink`、`useCopyText`；M4 10 个、M6 5 个、M7 4 个、M8 1 个文件还自己复制，各是 `until: "M4/closeout"` 等的例外（不是"M4"：已有的例外写 M 的名字，在那个 M 开始时到期；这一条要在各 M 的收尾之前改完）。**建议：接受**（Task 9）；**退路**：规则等最后一个 M 改完再加，交接写明。 **裁定：接受**，条件是守卫的说明在加第一个这种例外的 Task 里写明这种写法和何时到期，接收的 M 的交接写明例外的文件和到期的时刻。Task 9 在 `tools/keywords.mjs` 的开头和 M1 设计 7.4 各加一句：`until` 为 `M<n>/closeout` 的例外在规则文件的 `phase` 改为 `M<n>/closeout` 时到期，每个 M 的收尾开始时改它（每个 Phase 开始时改为 `M<n>/P<k>`）。这句话要防的陷阱：M3 的 P1–P11 中 `phase` 一直是 `M2/closeout`，Task 9 才改为 `M3/closeout`，不改 `phase` 的 M 的例外不会到期。M4 第 8 节、M6 第 4 节、M7 第 4 节、M8 第 1 节写明各自的例外的文件、"收尾开始时把 `tools/keywords.json` 的 `phase` 改为 `M<n>/closeout`"和"每个 Phase 开始时改为 `M<n>/P<k>`"（Task 15）；M3 设计 7.10 的规则表补全（2.10）。
6. **K7：拒绝的文字只有一处**。主题切换的 `setPromiseToast` 的失败一支改经 `useRefusalMessage`，`refusal-toast` 规则也看这种写法。**建议：接受**（Task 9）。 **裁定：接受。**
7. **K8：`sign-out-toast` 规则的第二个写法**。加上解构和直接取 `signOut` 的两种。**建议：接受**（Task 9）。 **裁定：接受。**
8. **K10：组字的判断只有一个，含 `keyCode` 229**。`@nerve/utils` 的 `isComposing`，`@nerve/ui`、`@nerve/propel`、web 的 9 处守卫都经它（`@nerve/ui` 的 `use-dropdown-key-down` 随 Task 8 删除，余 8 处，2.11）；`@nerve/propel` 因此依赖 `@nerve/utils`（工作区内的依赖，`pnpm-lock.yaml` 多 3 行，不是新的 npm 包）。M4 的 Enter 守卫在静态上跟着变（同一个判断），由关键词规则 `composing-check` 看住（预审的裁定，2.11）。**建议：接受**（Task 10）。**退路**：各包各写一份判断（三份同一个规则）。 **裁定：接受。**
9. **K11：`CustomSelect` 上按 Enter 打开列表，不提交表单**。**建议：接受**（Task 10；W17）。 **裁定：接受。**
10. **K12：只读工作区的地址经路由**。M3 的 19 个文件改用 `useRouteWorkspace()`（修复轮加没有项目时的设置页，规则看住 20 个），新的关键词规则 `workspace-address-route` 看住它们；M4 4 个、M7 8 个、M8 3 个文件交给它们（交接写明文件和"对接时加进规则的范围"）；stores 的 router getter 不改（F16）。**建议：接受**（Task 11）。 **裁定：接受**（交接写明每个文件和"对接时加进规则的范围"）。
11. **K13：文案的常驻检查只做"读了却没有定义"**。`tools/i18n-keys.mjs` 进 `make lint-web`（它找到的一类正是 K9 的缺陷，不需要基线）。"没有读者的键"按完整的键路径：原型量出 en 的 1,330 个键中 73 个（`49190525`）、80 个（收尾之后：多的 7 个经模板读，如 `greeting.*`）没有一个源文件写出全名（收尾的头上，修复轮的后续一轮之后：1,338 个键中 76 个，`inv/orphanbase.py`；`i18norphans.py` 没有新的孤儿键），其中 57 个是命令面板的模板读的；做成常驻检查要先给这 80 个一个白名单，而 `i18norphans.py` 逐 Phase 的核对（收尾之前之后没有新的孤儿键）已够。**建议：接受，不加没有读者的常驻检查**；`deadsym` 照旧是一次性的工具。 **裁定：接受。**
12. **K20：嵌入的文件的 `ETag` 交给 M8**。它是 Go 的改动，有没有用要在发布的性能核对时量（每个标签页一次 HEAD 和一次下载）。**建议：交给 M8**（交接第 5 节）。**退路**：收尾加一个小的 Go Task（`webui` 的处理和它的测试）。 **裁定：交给 M8**（要在发布的性能核对时量，那里是它的去处）。
13. **K21：`@nerve/ui` 下拉框的 `any` 交给 M4**。改成泛型要改 13 个调用方，多数在 M4–M7 的页面上，那里的故事还没有。**建议：交给 M4**（交接第 8 节）。 **裁定：接受。**
14. **K22：`projectMemberIds` 的 getter 交给 M4、M7**，最后改完读者的那一个删除它。**建议：接受**（M4 第 8 节、M7 第 4 节）。 **裁定：接受。**
15. **K24：契约中说到工作项的五句只改说明的文字**（brief："收尾不改契约，除非某一项证明需要"）。P7a 的裁定 A1 要扫一遍：`project.yaml` 的五个字段的说明原来说"工作项会怎样"（M4 才有工作项），改为说 nerve 对字段做什么。形状、码、操作都不变，`api/dist/openapi.yaml`、`schema.gen.ts`、项目模块的 `server.gen.go` 随 `make gen` 变（计划钉住 SHA-256），`make gen-check` 没有差异。**建议：接受**（Task 14）。 **裁定：接受。**
16. **K28：Firefox、Safari 中的焦点**。收尾的弹窗和离开的入口在 C11、C12 中由控制者在 WebKit 和 Firefox 中各看一遍（9.7 的两行写明）；其余页面交给 M8 的发布核对（交接第 4 节）。原型中只有 Chromium：Safari 的组字顺序由合成的事件核对（2.11）。**建议：接受**。 **裁定：接受。**
17. **`AlertModalCore` 的英文默认值交给 M8**（F8）。`@nerve/ui` 不依赖 i18n；M2、M3 的三个确认框传经 `t()` 的文字，M4–M7 的调用方由各 M 照做（交接写明），最后一个改完之后把这几个 prop 改为必传、删去默认值（M8 的交接第 3 节）。**建议：接受**。**退路**：现在就改为必传，M4–M7 的 9 个调用方传经 `t()` 的文字（它们的 Plane 文件变长，同第 1 条）。 **裁定：接受**（退路要多改 9 个 Plane 文件，而它们的文字 M4–M7 对接时会重写）。
18. **日期的本地化交给 M8**（F9）。首页的日期、日期筛选、自定义日期的标签都按英文格式化，是全应用的一个决定。**建议：交给 M8**（交接第 3 节）。 **裁定：接受。**
19. **页面上的其余可访问性交给各 M**：Base UI 的 `Toast.Close` Tab 能到、读屏读不到（F7，M8）；页头的帮助菜单、账户菜单的按钮里有按钮（F11，M8）；通知链接没有名字、提示是英文（F11，M7）；嵌套在菜单按钮里的 8 个 `IconButton`（F5，M4、M6、M7）；命令面板打开之后约 200 毫秒之内的输入被清空（F10，M8）。**建议：接受**（各交接写明文件和改法）。 **裁定：接受。**
20. **`project/dropdowns/filters/root.tsx` 的 `autoFocus` 写明理由留着**（Task 12）：下拉框打开时焦点在它的搜索框上，像组合框那样；这一条 `jsx-a11y/no-autofocus` 用 `oxlint-disable-next-line` 加理由（删除的 `lead.tsx` 带走了同样的一条；快捷键的搜索框照它多一条（第 2 条的裁定），命令面板的一条 `eslint-disable` 随 Task 9 删除，抑制的总数照旧 181，附录 A.4）。**建议：接受**。**退路**：去掉 `autoFocus`（打开筛选之后要再按一次 Tab 才到搜索框）。 **裁定：接受**（组合框的写法）；快捷键的搜索框照它（第 2 条的裁定）。
21. **README 现在写数据库的 `LC_CTYPE`**（K26）。P7b 的 spec 说由收尾写进部署说明，P7b 的评审把发布前的核对交给 M8；收尾写一条（Task 16），M8 照发布的部署文件核对。**建议：接受**。 **裁定：接受。**
22. **不做的**：K27（P7b 起每个复现都跑 gen-same）；K29（P11 的评审写明不算发现）；F14（`content` 表头只是表格的数据）；F2、F3（行为与原来相同，C11 看一遍）。**建议：接受**。 **裁定：接受。**

### 3.2 给负责人的（负责人 2026-10-13 已答：前三条照控制者的建议，第 4 条选 B）

1. **`Workspace.organization_size` 收紧到数据库的取值**（K23；P8a 修复轮的搁置 P11）：数据库的 CHECK 只收前端的六个选项，契约是任意字符串；收紧是契约的改动（响应引用一个 `OrganizationSize` 的枚举）。收尾不改契约，交给下一个改 `workspace.yaml` 的 M（M5 的交接第 2 节，它改工作区的图标）。请负责人确认这个去处，或另定。**负责人 2026-10-13：确认交给 M5**，M5 的交接第 2 节照旧。
2. **已拒绝的邀请链接对谁都说"You declined this invitation."**（K30；P9 的浏览器核对）：任何打开这个链接的人（不只是被邀请的人）都看到"你已拒绝"。nerve 的回答只说邀请已被拒绝，不说是谁打开的；页面的说法是产品问题（例如"这个邀请已被拒绝"）。**负责人 2026-10-13：改为不对读者说话的一句，收尾做。** `workspace_invitation.declined.title` 两种语言改为"This invitation was declined." / "这份邀请已被拒绝。"（Task 4，邀请页的英文在它里面；W5 照新的说法，变异 `T4.14`），说明的一句不变；W17 的一行（附录 A.8）和前端改动清单的收尾一行写明。
3. **默认状态的名称是英文的数据**（F15）：新项目的六个默认状态（Backlog、Todo、In Progress、Done、Cancelled 和分诊用的 Triage，`project/domain/state.go` 的 `DefaultStates`）由 nerve 以英文写进数据库，中文的用户看到英文的状态名。要不要按建项目的人的语言起名是产品问题。**负责人 2026-10-13：照旧用英文**：它们是用户会改名的数据，按语言起名要建项目的契约带上语言的信号。不改，不交出。
4. **确认框跟着后退、前进进入别的工作区或项目**（Task 3 的修复轮，评审的 I1 和它的清点；2.7）：浏览器的后退、前进不受弹窗的约束，布局不以工作区、项目为 key，开着的确认框留在原地、作用于路由新指向的那一个。M3 的弹窗中这样的有 9 个：菜单的离开工作区、成员页的移出和离开、邀请成员、新建项目（侧边栏、工作区级的弹窗、扩展侧边栏三个入口）、项目导航的设置（工作区级），添加项目成员、项目成员的移出和离开、设置页的归档、自动归档的月数（项目级）；另有 3 个靠输入名称挡住、只在名称相同时出错的：删除工作区、删除项目、页头的离开项目。**A**：每个确认框各自记住打开时的工作区或项目（修复轮 1 对离开、移出的做法），9 处各一个状态的形状、一次渲染时的重置、一个检查和一个变异，名称挡住的 3 处另算；M4–M8 的每个新弹窗都要记得照做，没有结构上的保证。**B**：在根上改一次，工作区的内容以 slug、项目的页面和设置以项目为 key，3 个 key 盖住这 12 个中开关是组件状态的（新建项目只有侧边栏和扩展侧边栏的入口是）和以后放在 key 之下的；新建项目由命令面板的 store 打开的入口（工作区级的弹窗：项目页的 Add Project、卡片列表、power-K 等）由它的宿主 `WorkspaceLevelModals` 卸载时的清理结束（修复轮 3，控制者的裁定）；代价是切换时其下重新挂载（量过：没有新的请求，附录 A.4；看得到的不同在附录 A.8）。**负责人 2026-10-13：B**，在根上改一次；修复轮 1 的两处各自的记法撤回；M4–M8 的交接写明界面状态放在 key 之下（Task 3 的修复轮 2）；store 持有的开关由宿主在卸载时关上（工作区级的弹窗、命令面板、快捷键列表），M4、M6 在项目的 key 之上的宿主按名字交出（修复轮 3）。

---

## 4. 交给 M4–M8 的

M3 设计 13.2 的每一行，连同各 Phase 的 spec 第 5 节、评审第 6 节交给后面的 M 的各条和收尾找到的，写进接收者的 `handoffs/M3-closeout.md`（Task 15）。每一节写做什么、为什么在这个 M、关闭条件和来处；13.2 的接收者一格链接到它。

| M | 文件 | 节 |
|---|---|---|
| M4 | [`docs/v0/M4-issue-core/handoffs/M3-closeout.md`](../../M4-issue-core/handoffs/M3-closeout.md) | 1 事件与删除工作区的连带（`platform/jobs` 测试的两处余量在内）；2 加锁的约定和方案 E；3 权限规则和错误码（个人主页的工作项列表在内）；4 状态、标签和项目的数据（默认负责人照设定保留在内）；5 显示设置与旧的 service；6 stores、会话和页面的取数（工作项详情 store 的弹窗开关、它们的数据和浮出的工作项由宿主结束，修复轮和它的后续一轮）；7 工作项页面的键盘、下拉框和弹窗（`ModalCore` 重写之后逐个核对、弹窗的名字（修复轮；自定义日期的弹窗的调用方传的英文的标题，后续一轮）、正的 `tabIndex`、嵌套的按钮、`issues/select/base.tsx`、`activity-filter.tsx`、筛选的按钮的故事、`composing-check`、`z-50` 及以上的页面元素和层叠的规则；浏览器核对之后的修复交来的：字段的提示是它的描述、被拒绝的字段取得焦点，弹窗里的列表读 `useInsideModal`（`DateDropdown` 已改），列表里不是选项的控件，2.17）；8 地址、复制、文案和留下的行（`workspace-address-route` 的 4 个文件、`copy-hook` 的 10 个例外、误归的 16 行、`@nerve/ui` 下拉框的 `any`、`rich-filters` 的 `CustomSearchSelect` 不传文字、`projectMemberIds`、oxlint 留下的 2 个文件、守卫的 `phase`）；9 页大小的规则移到 `shared`（M2 收尾交接第 12 节，原样） |
| M5 | [`docs/v0/M5-files/handoffs/M3-closeout.md`](../../M5-files/handoffs/M3-closeout.md) | 1 图标、封面和头像；2 `organization_size`（3.2 第 1 条）；3 附件的确认框和弹窗 |
| M6 | [`docs/v0/M6-cycles-modules/handoffs/M3-closeout.md`](../../M6-cycles-modules/handoffs/M3-closeout.md) | 1 取数和 stores；2 数据（误归的 8 行）；3 键盘、弹窗和下拉框（筛选的按钮的故事、弹窗的名字在内；迭代、模块的表单的提示，弹窗里的列表，添加已有工作项的列表里的链接，2.17）；4 地址、复制（5 个例外）、oxlint 和守卫的 `phase` |
| M7 | [`docs/v0/M7-collaboration/handoffs/M3-closeout.md`](../../M7-collaboration/handoffs/M3-closeout.md) | 1 接口和挂载时的取数；2 stores 和会话（误归的 17 行）；3 键盘、弹窗和下拉框（收藏的菜单和手柄、通知的链接、筛选的按钮的故事、弹窗的名字；视图、稍后提醒、收藏夹的表单的提示，查重的列表，稍后提醒的列表里的 AM、PM，2.17）；4 地址（8 个文件）、复制（4 个例外）、文案和其余（收集箱的四个英文名字、`projectMemberIds`、通知的筛选菜单和收藏的文件夹的 oxlint、守卫的 `phase`） |
| M8 | [`docs/v0/M8-open-release/handoffs/M3-closeout.md`](../../M8-open-release/handoffs/M3-closeout.md) | 1 Webhook（事件、页面、3 个文件的地址和之前先改名的 `currentWorkspace`、1 个复制的例外、守卫的 `phase`、表单的地址的提示）；2 发布之前的核对（表情的数据、README、locale、大列表的性能、全应用的层叠顺序）；3 全应用的文案（日期、`not-found`、propel、`AlertModalCore` 和 `CustomSearchSelect` 的默认值、命令面板自己的文字、`@nerve/editor` 写死的英文名字，标注块的"Callout icon"在内）；4 可访问性（`Toast.Close`、页头和它的搜索的 oxlint、Firefox 和 Safari（持续集成只在 Firefox 中跑 A4 的页面测试和为什么，2.17）、命令面板的输入、M4–M8 的弹窗的名字、命令面板和它的清除按钮的名字、已有焦点的字段再被拒绝时提示不再读出（再评审的裁定 7））；5 嵌入的文件加 `ETag` |

第 3 节第 2 条交出的 5 个文件由 Task 15 写进交接（控制者的裁定：现在写，不在评审的提交里）：`description-versions/modal.tsx`、`activity-filter.tsx` 给 M4（第 8 节），`module-card-item.tsx` 在 M6（第 4 节，P11 已交给它），通知的筛选菜单给 M7（第 4 节），`top-nav-power-k.tsx` 给 M8（第 4 节）；Task 8 的修复轮 1 加的第 6 个，只为 `CustomMenu` 改到的收藏的文件夹（2 条 `no-shadow`），给 M7（第 4 节）。

---

## 5. 验收标准（完成线）

- [ ] 计划的 16 个 Task 都已提交；每个 Task 之后 `make lint-web`、`make knip`、`make test-web`、`make build`、`make e2e` 通过（Task 14 另有 `make gen-check`、`make lint-go`、`make test`），worktree 中 `make e2e` 118 个全部通过（`49190525` 是 110 个；浏览器核对之后的修复起另有 Firefox 中 A4 的 2 个，共 120 个，2.17）。
- [ ] 弹窗：`ModalCore` 是 Headless UI v2 的打开方式，打开时后面的页面 `inert`、`aria-hidden`（条件挂载的也是），Tab 在弹窗里转，F-1、组字的 Escape、焦点回到打开它的控件照旧；`AlertModalCore` 和快捷键的搜索框没有正的 `tabIndex`；命令面板、快捷键、切换账户经 `ModalCore`；页面上的元素在弹窗的层之下（设置页的手机菜单 `z-20`，2.6）；P4、P6、P7、W7、S6 的检查和变异 `T1.*`、`T2.*` 都被发现（附录 A.2）。
- [ ] 离开工作区：侧边栏的工作区菜单每个角色都有这一项，经成员页的确认框和命令；唯一的管理员被拒绝时确认框留着，取消之后焦点回到菜单的按钮；双击只发一次请求，请求在路上时确认框关不掉；菜单的按钮和方向键选中的一项（工作区和三个操作）在键盘下看得见；W11、W7、W4 的页面版本。
- [ ] 2.4 的每一条有去处：收尾做的有 Task 和检查，交出去的在接收者的交接里，不做的有理由，"收尾决定"的有第 3 节的裁定。
- [ ] 6 份收到的交接 `status: closed`，各有"处理结果（M3/收尾）"；M4–M8 各有 `handoffs/M3-closeout.md`，13.2 的五行链接到它们。
- [ ] 3.20 逐行、差异清单逐列核对过（2.2、2.3）；README 按 8.7 和 locale 一条；前端改动清单的收尾七行（附录 A.8）。
- [ ] 各包的 oxlint 上限照新的条数（web 292、ui 12、propel 10）；手改的文件结束时 0 条（`top-nav-power-k.tsx` 交给 M8），第 3 节第 2 条交出的 6 个文件写在接收者的交接里；抑制照旧 181 条。
- [ ] 计划在新的副本上从本 spec 和计划的提交（修订之后的那一个）逐 Task 复现，每个 Task 之后门禁通过，最后与原型逐个文件相同（附录 A.9）。
- [ ] 控制者的 C11、C12 和收尾的评审（评审的提交里第 14、15 节、9.4 和前端改动清单 3.1 的状态翻转，2.16）。

---

## 6. 风险

- **31 个弹窗没有故事打开**（都是 M4–M8 的：M4 9 个、M5 1 个、M6 9 个、M7 10 个、M8 2 个，附录 A.3）。重写只改 `ModalCore` 自己，调用方的 props 不变；Headless UI v2 的行为（主树之外的 `body` 子元素是根容器、焦点陷阱和点外面允许它们）对所有调用方一样，原型在 M3 的页面上逐类核对了弹窗里的四种 portal。工作项的大弹窗（下拉框、日期、编辑器）在 M4 对接时逐个核对（交接第 7 节）；C11 也在 M3 的页面上看一遍。**退路**：某个调用方在 M4–M8 中发现问题时，在那个调用方修，不回退 `ModalCore`（回退就回到缺陷 ii）。
- **Safari 和 Firefox 只由合成的事件和 C11 核对**：真实的输入法、真实的 Safari 焦点的差异可能还有（M8 的发布核对）。
- **条件挂载的修法依赖 Headless UI 的内部顺序**（`MainTreeProvider` 的回调 ref 晚于 `Dialog` 的副作用）：升级 Headless UI 之后，W7 的 `pageBehindHidden`（变异 `T1.6`）会先失败。
- **`copy-hook` 的例外有期限**：各 M 的收尾之前要改完它们的文件，否则关键词守卫失败；交接写明。到期靠各 M 照时改规则文件的 `phase`（守卫的说明和交接写明）。
- **页面上的层叠**：页面上的元素在弹窗的层（`z-30`）之下是一条约定，没有常驻的检查；M4 页面上的 `z-50` 元素写进 M4 的交接，M8 的发布核对全应用看一遍（2.6）。
- **Firefox 中 A4 守的是一个竞争**（2.17 第 1 条）：刷新锁又在任务兑现时放开时，A4 的 navigator.locks 一种在 Firefox 中 14 次失败 13 次（附录 A.2 的 `BC.1`），所以一次通过不证明锁没有退回；锁的时机由 `refresh-lock.test.ts` 的两行确定地看住。
- **翻译的质量**：新加的中文由收尾写，S7 只核对页面读的是键、是中文；用词由 C11、C12 和评审看一遍。

---

## 附录 A：原型的验证记录（2026-10-13）

### A.1 方法与门禁

- 原型 `$M3TMP/closeout-proto` 是 `49190525` 的 `git archive` 副本（`$M3TMP/closeout-tools/base-49190525.tar`，`pnpm install --frozen-lockfile` 之后）。Task 0（M3 设计第 15 节的收尾一行和 9.7 的 C11、C12，本提交）先写进副本，`T0` 是它之后的树。每个 Task 由一个脚本从上一个快照写出（`edit/T<n>.py`，共用 `sub.py`），照仓库的格式化（oxfmt）排版，存一份快照（`$M3TMP/closeout-snap/T1`…`T16`）。计划的块由快照之间的差异写出（`mkblocks.py`：16 个 Task，0 个问题；它把每个 Task 的块依次应用到上一个快照，与那个 Task 的快照逐字节比较）。代码或测试改过时，从改动的那个 Task 起重新写出之后的每个快照（`rerun.sh`）。原型中途把原来的第 12 个 Task 分成 Task 12、13（第 3 节第 3 条），之后的脚本、快照和变异的编号各加一（`edit/renumber_scripts.py`、`renumber_mutants.py`）。预检之后的修订（2026-10-13）改的是 Task 2–5、7–12、15、16 的脚本（`amend/a_t*.py` 改写 `edit/T<n>.py`），从 Task 2 起重新写出之后的每个快照（`chain.sh`）。重写时 `restore.py` 不动生成的文件，原型中是 Task 14 生成的那一份，于是一度被带进 `T2`–`T13` 的快照；`amend/fixgen.py` 把 `T1` 的放回，之后 `gensha.py` 的表与第一轮相同（只有 Task 14 改生成的文件，钉住的三个 SHA-256 不变）。
- 每个 Task 的树上跑它的门禁（`gates.sh`）：`make lint-web`、`make knip`、`make test-web`、`make build`、`make e2e`；Task 14 另有 gen-same（`make gen` 的输出与树中的生成文件相同，即 `make gen-check` 的核对）、`make lint-go`、`make test`；Task 15、16 只改文档，跑 `make lint-web` 和 plan 的 `doclinks.py`（A.4）。`49190525` 上：`make lint-web`（69 条规则、3 个例外）、`make knip`、`make test-web` 通过，`make e2e` 110 个中 109 个通过（S3 在副本中失败：它读构建的提交，副本不是 git 仓库；P11 附录 A.1 的 F4）。
- 最终原型上（修订之后，`logs/a-final.summary`、`a-final-build.summary`）：gen-same 0 处差异；`make lint-go` 两段 `0 issues.`；`make lint-web` 通过（关键词守卫 71 条规则、23 个例外、没有命中，turbo 54 个任务；Task 10 的预审之后 72 条，多 `composing-check`）；`make knip` 通过；`make test-web` 通过（16 个任务；web 应用 113 个测试文件、982 个测试，`49190525` 上 106 个测试文件、965 个测试）；`make build` 通过；`make test` 42 个包 `ok`、没有 `FAIL`；`make e2e` 118 个中 117 个通过（S3，F4）。
- 端到端的反复：收尾写的或改了检查的 14 个故事（S6、S7、S8、W4、W7、W8、W11、P1、P4–P7、A6、A11）在最终原型上各跑 3 次（`repeat.sh`，`logs/repeat-final3.log`）：36 个测试 108 次都通过（`repeat.sh` 的退出码 0）。修订之后，brief 点名的 S6、S8、W5、W11、P4 再各跑 3 次（`logs/repeat-a-final3.log`：10 个测试 30 次都通过），修订改了检查的 S7、P1、P2 也各 3 次（`logs/repeat-a-changed3.log`：12 个测试 36 次都通过）。

| Task | 改到的文件 | web 的测试文件 / 测试 | 端到端 | oxlint 上限（web / ui / propel） | 关键词守卫（规则 / 例外） |
|---|---|---|---|---|---|
| `T0` | – | 106 / 965 | 110 | 303 / 15 / 11 | 69 / 3 |
| 1 | 9 | 106 / 965 | 110 | 303 / 14 / 11 | 69 / 3 |
| 2 | 14 | 106 / 965 | 112 | 301 / 14 / 11 | 69 / 3 |
| 3 | 18 | 106 / 965 | 112 | 301 / 14 / 11 | 69 / 3 |
| 4 | 39 | 108 / 968 | 113 | 301 / 14 / 11 | 69 / 3 |
| 5 | 27 | 109 / 971 | 114 | 301 / 14 / 11 | 69 / 3 |
| 6 | 30 | 109 / 972 | 115 | 301 / 14 / 11 | 69 / 3 |
| 7 | 39 | 109 / 972 | 115 | 301 / 14 / 10 | 69 / 3 |
| 8 | 17 | 110 / 973 | 116 | 298 / 12 / 10 | 69 / 3 |
| 9 | 38 | 110 / 977 | 116 | 298 / 12 / 10 | 70 / 23 |
| 10 | 22 | 110 / 977 | 116 | 298 / 12 / 10 | 71 / 23 |
| 11 | 24 | 111 / 979 | 116 | 296 / 12 / 10 | 72 / 23 |
| 12 | 34 | 113 / 982 | 117 | 293 / 12 / 10 | 72 / 23 |
| 13 | 37 | 113 / 982 | 118 | 293 / 12 / 10 | 72 / 23 |
| 14 | 40（另有生成的 3 个） | 113 / 982 | 118 | 293 / 12 / 10 | 72 / 23 |
| 15 | 20 | 113 / 982 | 118 | 293 / 12 / 10 | 72 / 23 |
| 16 | 4 | 113 / 982 | 118 | 293 / 12 / 10 | 72 / 23 |

（测试数按 vitest 自己的计数，`it.each` 的每一行算一个（`vitestcounts.py`），只算 web 应用；`@nerve/utils` 另有 Task 10 的 `keyboard.test.ts`。一个文件可以由几个 Task 改到，所以改到的文件之和 410 大于 303：收尾改到 303 个文件（改 275 个、新建 23 个、删除 5 个），另有 Task 14 由 `make gen` 重新生成的 3 个。端到端的数是 `make e2e` 的测试数，副本中其中的 S3 失败（F4）。`@nerve/utils` 7、`@nerve/constants` 1 的上限不变。）

**收尾的头上**（各 Task 的修复轮、最终评审的修复轮和它的两个后续轮之后，worktree 中）：web 应用 115 个测试文件、991 个测试（修复轮加 `project-feature-update.test.tsx` 和 `permissions.store.test.ts` 的 5 个；修复轮之前 114 个、985 个；后续一轮让能不能建项目的 4 行读 `IDENTITIES`，数目不变）；`make e2e` 118 个都通过（S3 在仓库中通过；修复轮把 P5、后续第二轮把 S7 各拆成两个文件，测试数不变）；关键词守卫 72 条规则、23 个例外，`tools/i18n-keys.mjs` 读到 1,291 个键（修复轮之前 1,289，修复轮之后 1,287；后续一轮删去工作区菜单的 2 个、加上自定义日期的弹窗的 6 个）；oxlint 的上限 web 292（后续一轮从 293 调低）、ui 12、propel 10、utils 7、constants 1，修复轮和两个后续轮手改的文件都是 0 条。分支从 `49190525` 到头改到 361 个文件（改 322 个、新建 33 个、删除 6 个；文档在内），另有 Task 14 由 `make gen` 重新生成的 3 个；原型的 303 个之外多的是各 Task 的修复轮、最终评审的修复轮和它的两个后续轮改到的（后续第二轮新建 `s7-chinese-project.spec.ts` 和 `e2e/fixtures/chinese.ts`）。

**浏览器核对之后的修复之后**（2.17，worktree 中，`fw/bc-gates.sh`）：`make lint-go` 两段 `0 issues.`；`make test` 42 个包 `ok`、没有 `FAIL`；`make gen-check` 没有差异；`make lint-web` 通过（关键词守卫 72 条规则、23 个例外、没有命中；`tools/i18n-keys.mjs` 读到 1,294 个键：多"更多"菜单的 4 个，少 `tab_navigation.show`；turbo 54 个任务）；`make knip` 通过；`make test-web` 17 个任务（`@nerve/ui` 加了 `test`）：web 应用 117 个测试文件、1,000 个测试（多 `common-attributes.test.tsx`、`user-greetings.test.tsx` 和刷新锁、拒绝时的焦点、"更多"菜单的行），`@nerve/ui` 1 个文件、5 个测试；`make build` 通过；`make e2e` 120 个都通过：Chromium 118 个，Firefox 2 个（A4 的两个页面测试，2.17 第 1 条）。oxlint 的上限不变（web 292、ui 12、propel 10、utils 7、constants 1，e2e 0），本轮改到的文件都是 0 条。

**跟进一轮之后**（2.17 的跟进，worktree 中第 2 个提交之后，`fw/fu-gates.sh`）：`make lint-go` 两段 `0 issues.`；`make test` 42 个包 `ok`、没有 `FAIL`；`make gen-check` 没有差异；`make lint-web` 通过（关键词守卫 72 条规则、23 个例外、没有命中；`tools/i18n-keys.mjs` 读到 1,295 个键：多邀请一行的移除的 `remove_row`；turbo 54 个任务）；`make knip` 通过；`make test-web` 17 个任务：web 应用 118 个测试文件、1,002 个测试（多 `refused-focus.test.tsx` 的 4 个；新建项目、个人资料的测试中只看 `shouldFocus` 的 2 个随 C11-1 之前的写法回去），`@nerve/ui` 1 个文件、5 个测试；`make build` 通过；`make e2e` 120 个都通过：Chromium 118 个，Firefox 2 个。oxlint 的上限不变（web 292、ui 12、propel 10、utils 7、constants 1，e2e 0），本轮改到的文件都是 0 条。

**第二个跟进一轮之后**（2.17 的第二个跟进，worktree 中第 2 个提交之后，`fw/fu-gates.sh final2`）：`make lint-go` 两段 `0 issues.`；`make test` 42 个包 `ok`、没有 `FAIL`；`make gen-check` 没有差异；`make lint-web` 通过（关键词守卫 72 条规则、23 个例外、没有命中；`tools/i18n-keys.mjs` 读到 1,295 个键，不变：数量的提示用原有的 `navigation_count_minimum`；turbo 54 个任务）；`make knip` 通过；`make test-web` 17 个任务：web 应用 118 个测试文件、1,002 个测试（不变），`@nerve/ui` 1 个文件、7 个测试（`keep-focus.test.ts` 多 2 行）；`make build` 通过；`make e2e` 120 个都通过：Chromium 118 个，Firefox 2 个（P1 拆成两个文件，测试数不变）。oxlint 的上限不变（web 292、ui 12、propel 10、utils 7、constants 1，e2e 0），本轮改到的文件都是 0 条。

**第三个跟进一轮之后**（2.17 的第三个跟进，worktree 中第 2 个提交之后，`fw/fu-gates.sh final4`）：`make lint-go` 两段 `0 issues.`；`make test` 42 个包 `ok`、没有 `FAIL`；`make gen-check` 没有差异；`make lint-web` 通过（关键词守卫 72 条规则、23 个例外、没有命中；`tools/i18n-keys.mjs` 读到 1,295 个键，不变：本轮没有新键；turbo 54 个任务）；`make knip` 通过；`make test-web` 17 个任务：web 应用 118 个测试文件、1,002 个测试（不变：本轮的检查都在端到端的故事里），`@nerve/ui` 1 个文件、7 个测试；`make build` 通过；`make e2e` 120 个都通过：Chromium 118 个，Firefox 2 个（检查加在已有的测试里，测试数不变）。oxlint 的上限不变（web 292、ui 12、propel 10、utils 7、constants 1，e2e 0），本轮改到的 11 个文件都是 0 条。

**最后一轮之后**（2.17 的最后一轮，第 1 个提交 `c88bf7d9` 的代码，worktree 中；2.15 的命令各自单独、一个接一个跑，`fw/f4-gates.sh`，每个的输出在 `.superpowers/sdd/closeout/final-gates/` 中的一个文件里，`final-gates.md` 逐条列出它们的要点，评审的提交引用它）：`make lint-go` 两段 `0 issues.`；`make test` 42 个包 `ok`、没有 `FAIL`，2.15 第 2–5 条点名的测试文件都在（`permission_matrix` 的 13 个、`interleaving` 的 15 个，调用 `apitest.Main` 的三个模块的 `handler_test.go`，`access/domain` 的 `TestDecide*` 两个和那两个规则表的测试；`fw/f4-testfiles.py`）；`make gen-check` 没有差异；`make lint-web` 通过（关键词守卫 72 条规则、23 个例外、没有命中；`tools/i18n-keys.mjs` 读到 1,295 个键，不变；turbo 54 个任务）；`make knip` 通过；`make test-web` 不用缓存（`TURBO_FORCE=true`，turbo 的完整输出）17 个任务、0 个缓存：web 应用 118 个测试文件、1,002 个测试（不变），`@nerve/ui` 1 个文件、10 个测试（`keep-focus.test.ts` 多 3 行：2.17 第 4 条的两行和微任务里的检查的一行，附录 A.2 的 `BC.42`），`@nerve/utils` 7 个文件、68 个测试，`@nerve/editor` 5 个、35 个，`@nerve/i18n` 2 个、12 个，`@nerve/services` 1 个、11 个，`@nerve/constants` 1 个、10 个；`make e2e` 120 个都通过：Chromium 118 个，Firefox 2 个（检查加在已有的测试里，测试数不变）；2.15 第 8 条的 `grep` 没有输出；`deadsym` 死的 prop 359、成员 1,000、导出 2，`domains.mjs --rows M3` 227 行（附录 A.5）。oxlint 的上限不变（web 292、ui 12、propel 10、utils 7、constants 1，e2e 0），本轮改到的 7 个文件都是 0 条。

**最后一轮的跟进之后**（它的第 1 个提交 `0c86665a` 的代码，worktree 中；同上，`fw/f5-gates.sh`，输出照旧在 `.superpowers/sdd/closeout/final-gates/` 中，代替最后一轮的，`final-gates.md` 重写）：`make lint-go` 两段 `0 issues.`；`make test` 42 个包 `ok`、没有 `FAIL`，2.15 第 2–5 条点名的测试文件都在（同上）；`make gen-check` 没有差异；`make lint-web` 通过（关键词守卫 72 条规则、23 个例外、没有命中；`tools/i18n-keys.mjs` 读到 1,295 个键，不变；turbo 54 个任务）；`make knip` 通过；`make test-web` 不用缓存 17 个任务、0 个缓存：web 应用 118 个测试文件、1,002 个测试（不变），`@nerve/ui` 2 个文件、11 个测试（`keep-focus.test.ts` 8 行，`modal-core.test.tsx` 3 行），别的包同上；`make e2e` 120 个都通过：Chromium 118 个，Firefox 2 个；2.15 第 8 条的 `grep` 没有输出；`deadsym` 不变（附录 A.5）。oxlint 的上限不变（web 292、ui 12、propel 10、utils 7、constants 1，e2e 0），本轮改到的 4 个文件都是 0 条。

**最后一轮的第二个跟进之后**（它的第 1 个提交 `8345c2d5` 的代码，worktree 中；`fw/f6-gates.sh`，输出照旧在 `.superpowers/sdd/closeout/final-gates/` 中，代替跟进的，`final-gates.md` 重写）：服务端没有改动，`make lint-go`、`make test` 和 2.15 第 2–5 条点名的 Go 测试文件沿用 `0c86665a` 的输出（文件不动，`status.txt` 里那三行注明沿用）；重跑的是：`make gen-check` 没有差异；`make lint-web` 通过（关键词守卫 72 条规则、23 个例外、没有命中；`tools/i18n-keys.mjs` 读到 1,295 个键，不变；turbo 54 个任务）；`make knip` 通过；`make test-web` 不用缓存 17 个任务、0 个缓存：web 应用 118 个测试文件、1,002 个测试（不变），`@nerve/ui` 2 个文件、12 个测试（`keep-focus.test.ts` 8 行，`modal-core.test.tsx` 4 行：多嵌套的一行），别的包同上；`make e2e` 120 个都通过：Chromium 118 个，Firefox 2 个；2.15 第 8 条的 `grep` 没有输出；`deadsym` 不变（附录 A.5）。oxlint 的上限不变（web 292、ui 12、propel 10、utils 7、constants 1，e2e 0），本轮改到的 4 个文件都是 0 条。

**最后一轮的第三个跟进之后**（它的第 1 个提交 `a3b2d00d` 的代码，worktree 中；`fw/f7-gates.py`，输出照旧在 `.superpowers/sdd/closeout/final-gates/` 中，`final-gates.md` 重写）：只改了一个测试文件和一段注释，重跑的是 `make lint-web`、`make knip`、`make test-web`（不用缓存）和 `make e2e`；`make lint-go`、`make test` 和 2.15 第 2–5 条点名的 Go 测试文件照旧沿用 `0c86665a` 的输出，`make gen-check`、2.15 第 8 条的 `grep`、oxlint 的输出和 `deadsym` 沿用 `8345c2d5` 的（文件不动，`status.txt` 里那几行注明沿用）。`make lint-web` 通过（关键词守卫 72 条规则、23 个例外、没有命中；`tools/i18n-keys.mjs` 读到 1,295 个键，不变；turbo 54 个任务）；`make knip` 通过；`make test-web` 不用缓存 17 个任务、0 个缓存：web 应用 118 个测试文件、1,002 个测试（不变），`@nerve/ui` 2 个文件、13 个测试（`keep-focus.test.ts` 8 行，`modal-core.test.tsx` 5 行：多弹层的一行），别的包同上；`make e2e` 120 个都通过：Chromium 118 个，Firefox 2 个。`@nerve/ui` 的 oxlint 12 条，等于上限，本轮改到的 2 个文件都是 0 条（`fw/f7-ox-ui.log`）。

### A.2 变异

**收尾的头上**（最终评审的修复轮和它的两个后续轮之后，`fw/a2count.py`；浏览器核对之后的修复另加 22 个、它的跟进一轮删去 2 个又加 10 个、第二个跟进一轮又加 13 个、第三个跟进一轮又加 7 个、最后一轮又加 6 个、它的跟进删去 2 个又加 3 个、第二个跟进又加 1 个、第三个跟进又加 1 个，见本段之后的表和下文这八轮的表和运行。本节的行号都是头上的（最后一轮的第三个跟进之后），由 `bc9-run`、`bc8-run`、`bc7-run`、`bc6-run`、`bc5-run` 或 `bc4-run` 再跑过的照它们的日志；只有删去的 `BC.3`、`BC.53`、`BC.54` 的是当时的）：`mutants_closeout.py` 256 个变异：Task 1 6 个、2 7 个、3 19 个、4 14 个、5 23 个、6 16 个、7 11 个、8 35 个、9 16 个、10 13 个、11 6 个、12 28 个、13 15 个、14 12 个（Task 14 的实现者为它在 plan 的块之外改道的三处读法写的探查 `P14.1`–`P14.3` 成为 `T14.10`–`T14.12`），修复轮 35 个（`FW.1`–`FW.25`，后续一轮的 `FW.26`–`FW.33`，后续第二轮的 `FW.34`、`FW.35`）；比下面原型的 146 个多的是各 Task 的预审、修复轮加的和修复轮的。修复轮之后的 246 个全部在头上的一个新副本（`$M3TMP/closeout-mut/fw`，未变异的基线：`make build`、端到端 117 个通过和 S3（F4）、vitest 通过）中各在自己的检查上跑一次（`fw-run/results.json`，日志 `fw-run/logs/`）：246 个都被发现，没有存活的；写的每个检查都让它失败，`T9.11` 的 `check:sync` 照旧是写明的对照（下文）。`e2ekills.py` 核对端到端的 234 次发现：2 次是容器启动的超时（`T12.23` 的 P5、S7，`T14.7` 的 A3），在同一个副本中重跑（`fw-rerun/`）都由断言发现，之后 0 个可疑；副本跑完与跑前逐文件相同。后续一轮在它的头上的新副本（`$M3TMP/closeout-mut/fw2`，基线：`make build`，S7、S8、P5、P7、W7 的 12 个测试通过）中跑它的 8 个和检查改了的 9 个（`T7.5`、`T8.17`、`T8.18`、`T8.28`、`T8.29`、`T9.11`、`T12.23`、`FW.17`、`FW.18`；`fw2-run/`）：17 个都由断言发现，`e2ekills.py` 核对 16 次，0 个可疑，副本复原。后续第二轮在它的头上的新副本（`$M3TMP/closeout-mut/fw3`，基线：`make build`，S7、S8、W7、P3、P5、P6、P7 的 19 个测试和三个 vitest 文件通过）中跑它的 2 个和等级含 S7 或 S8 的 97 个（它把 S7 拆成两个文件、把 S8 的两段合成一个函数；`fw3-run/`）：99 个都被发现，`e2ekills.py` 核对 104 次，0 个可疑，副本复原。其中 `T12.23` 在 S7 上的一次是点自定义日期的下拉框的超时（弹窗随弹层关上，下拉框的一段在弹窗留着的检查之前），它由 P5 的断言发现，没有算作可疑；把那个检查移到下拉框的一段前面以后（2.13），S7 的筛选的测试中在它和它之后发现的 20 个在同一个副本中重跑（`fw3-rerun/`，基线：S7、P3、P5 的 12 个测试和两个 vitest 文件通过）：20 个都被发现（`T12.23` 由那个检查，S7 project:224），`e2ekills.py` 核对 23 次，0 个可疑，副本复原。其中 `T13.4` 的端到端一层和 `T13.5`–`T13.7`，与 `fw3-run` 中的 `T6.11`、`T8.16` 一样，死在以改掉的文字为名的定位的点击或填写超时上（在 `fw-run` 中也是）：不是断言，但定位以变异改掉的文字为名，那一步本身就是检查；`e2ekills.py` 不看测试的超时。修复轮和它的两个后续轮的数是这五次合起来的（后一次的一行代替前一次的，`fw/mergeresults.py`）：只有端到端的 177 个、只有 vitest 的 39 个、只有静态的 21 个、vitest 和端到端的 11 个、只有 Go 的 5 个、静态和端到端的 3 个。浏览器核对之后的修复（2.17）加 22 个（`BC.1`–`BC.22`），它的运行（下文"**两次运行**"起的两段）并进来之后共 278 个（`fw/bcmerge.py`、`fw/a2count.py`），都被发现：只有端到端的 188 个、只有 vitest 的 42 个、只有静态的 21 个、vitest 和端到端的 18 个、只有 Go 的 6 个、静态和端到端的 3 个。它的跟进一轮删去 `BC.3`、`BC.4`，加 `BC.23`–`BC.32`，给 `BC.6`、`BC.22` 第二个版本，它的两次运行（下文"**跟进一轮的两次运行**"一段）并进来之后共 286 个（`fw/fumerge.py`、`fw/a2count.py`），都被发现：只有端到端的 196 个、只有 vitest 的 42 个、只有静态的 21 个、vitest 和端到端的 18 个、只有 Go 的 6 个、静态和端到端的 3 个。第二个跟进一轮加 `BC.33`–`BC.45`，给 `BC.12`、`BC.13` 第二个版本，它的运行（下文"**第二个跟进一轮的运行**"一段）并进来之后共 299 个（`fw/f2merge.py`、`fw/a2count.py`），都被发现：只有端到端的 207 个、只有 vitest 的 43 个、只有静态的 21 个、vitest 和端到端的 19 个、只有 Go 的 6 个、静态和端到端的 3 个。第三个跟进一轮加 `BC.46`–`BC.52`，它的运行（下文"**第三个跟进一轮的运行**"一段）并进来之后共 306 个（`fw/fu3merge.py`、`fw/a2count.py`），都被发现：只有端到端的 214 个、只有 vitest 的 43 个、只有静态的 21 个、vitest 和端到端的 19 个、只有 Go 的 6 个、静态和端到端的 3 个。最后一轮加 `BC.53`–`BC.58`，它的运行（下文"**最后一轮的运行**"一段）并进来之后共 312 个（`fw/f4merge.py`、`fw/a2count.py`），都被发现：只有端到端的 218 个、只有 vitest 的 43 个、只有静态的 21 个、vitest 和端到端的 21 个、只有 Go 的 6 个、静态和端到端的 3 个。最后一轮的跟进删去 `BC.53`、`BC.54`（它们改的三种情形没有了），加 `BC.59`–`BC.61`，给 `T1.5` 第三个、`T10.4` 第二个版本，它的运行（下文"**最后一轮的跟进的运行**"一段）并进来之后共 313 个（`fw/f5merge.py`、`fw/a2count.py`），都被发现：只有端到端的 218 个、只有 vitest 的 43 个、只有静态的 21 个、vitest 和端到端的 22 个、只有 Go 的 6 个、静态和端到端的 3 个。第二个跟进加 `BC.62`，给 `BC.59`、`BC.61` 第二个、`T1.5` 第四个、`T10.4` 第三个版本，`BC.60` 换成新的处理的文字，它的运行（下文"**第二个跟进的运行**"一段）并进来之后共 314 个（`fw/f6merge.py`、`fw/a2count.py`），都被发现：只有端到端的 218 个、只有 vitest 的 44 个、只有静态的 21 个、vitest 和端到端的 22 个、只有 Go 的 6 个、静态和端到端的 3 个。第三个跟进加 `BC.63`，它的运行（下文"**第三个跟进的运行**"一段）并进来之后共 315 个（`fw/f7merge.py`、`fw/a2count.py`），都被发现：只有端到端的 218 个、只有 vitest 的 45 个、只有静态的 21 个、vitest 和端到端的 22 个、只有 Go 的 6 个、静态和端到端的 3 个。按 `mutants_closeout.py` 的类别（一个变异可以被几层发现；315 个）：

| 类别 | 变异 | 静态 | vitest | Go | 端到端 | 存活 |
|---|---|---|---|---|---|---|
| 文案（`i18n`） | 73 | 2 | 23 | 1 | 49 | 0 |
| 名字（`names`） | 39 | 2 | 6 | 0 | 34 | 0 |
| 被拒绝时（`refusal`） | 34 | 0 | 6 | 0 | 32 | 0 |
| 键盘（`keyboard`） | 32 | 2 | 1 | 0 | 32 | 0 |
| 英文的说法（`english`） | 23 | 0 | 6 | 0 | 17 | 0 |
| 焦点（`focus`） | 21 | 0 | 2 | 0 | 20 | 0 |
| 弹窗（`modal`） | 19 | 0 | 10 | 0 | 16 | 0 |
| 键（`keys`） | 16 | 4 | 2 | 0 | 12 | 0 |
| 测试的整理（`tests`） | 12 | 0 | 1 | 5 | 6 | 0 |
| 规则（`rules`） | 10 | 10 | 0 | 0 | 0 | 0 |
| 地址（`route`） | 9 | 0 | 3 | 0 | 7 | 0 |
| 共用的写法（`helpers`） | 7 | 0 | 5 | 0 | 3 | 0 |
| 请求在路上（`held`） | 3 | 0 | 0 | 0 | 3 | 0 |
| oxlint 的上限（`lint`） | 3 | 3 | 0 | 0 | 0 | 0 |
| 入口的门（`gate`） | 3 | 0 | 0 | 0 | 3 | 0 |
| 弹窗里的列表（`portal`） | 3 | 0 | 0 | 0 | 3 | 0 |
| 手机的键盘（`keypad`） | 3 | 0 | 0 | 0 | 3 | 0 |
| 组字（`ime`）、取数（`fetch`）、能不能建项目（`permissions`）、没有项目时的设置页的地址（`address`）、刷新的锁（`session`） | 5 | 1 | 2 | 0 | 3 | 0 |
| 合计 | 315 | 24 | 67 | 6 | 243 | 0 |

修复轮的 25 个各在它的那一步的副本中先跑过一次（`fw-s1`–`fw-s4`，都由断言发现、副本复原），之后在上面的整个记录中再跑：弹窗的名字（`FW.1`、`FW.2`，P6、P7、W11）、`CustomSearchSelect` 的文字（`FW.3`–`FW.5`，S7）、`ModalCore` 的时长（`FW.6`，S6）、帮助菜单的一项（`FW.7`，S6）、能不能建项目（`FW.8`，vitest）、没有项目时的设置页进规则（`FW.9`，关键词守卫）、功能一步的那句（`FW.10`，vitest）、五个搜索框的焦点和项目列表的搜索（`FW.11`–`FW.16`、`FW.20`、`FW.21`，W7、P5、S7）、侧边栏项目列表的标题（`FW.17`、`FW.18`，S8）、标签一行的控件（`FW.19`，P7）、删除状态的确认框说出状态（`FW.22`，P6）、`composing-check` 的三种写法（`FW.23`–`FW.25`，关键词守卫）。`T8.30` 由 W7 自己的检查发现（W7:281，原来是后一步的超时），`T13.13`、`T13.15` 改为变异能不能建项目的判断，照旧由 P1 发现。

后续一轮的 8 个（再评审的裁定 4a、4b 和 m1–m3）：标签一行的菜单关上时不再结束这一行的激活（`FW.26`，P7 page:231）；工作区菜单的标题不说出是否展开、又以自己的标签为名（`FW.27`、`FW.28`，S8:26，经工作区菜单的调用 :64）；自定义日期的弹窗没有名字、下拉框的那句又拼成、范围的说明和按钮又是英文（`FW.29`–`FW.32`，S7 project:218–222）；邀请的忙时的按钮又是"正在发送邀请"（`FW.33`，S7:121）。检查改了的老的行：`T7.5` 删去的是工作区菜单的标题的中文（改为删去 `common.workspace` 的中文，它的那两个键已经没有了；S7:50），`T9.11` 照新的 `accessibility.json` 改名 `toggle`（那一行之后不再有逗号），`T8.17`、`T8.18`（S8:70，S8:35 经 :64）、`T8.28`、`T8.29`（P7 的新检查之后，P7 page:226、:236，和 P5、S8）、`T12.23`（S7 project:224）、`FW.17`、`FW.18`（S8:26、:35，经项目列表的调用 :76）都在自己的检查上被发现。S7、S8 的位置是头上的（S7 的照第三个跟进一轮的 `bc5-run`）：S7 是 `s7-chinese.spec.ts`，S7 project 是 `s7-chinese-project.spec.ts`；S8 的两个标题的检查在函数 `togglesByEnter` 里（S8:26–35），写函数里的那一行和它的调用。

后续第二轮的 2 个（第二次再评审的 m1、m2）：副本的工作区菜单的标题的 `aria-expanded` 又是它自己的状态，挂载时读一次存下的值，之后只随自己的点击变（`FW.34`，S8:67，工作区菜单的调用的 `whileClosed` 里）；自定义日期的下拉框的选项又拼成"创建日期 before"（`FW.35`，S7 project:228）。

浏览器核对之后的修复的 22 个（2.17；每个在哪里被发现，行号是头上的，删去的 `BC.3` 的是第 2 个提交之后的）：

| 变异 | 第几条 | 变成什么 | 被发现在 |
|---|---|---|---|
| `BC.1` | 1 | 刷新锁的 `await sleep(0)` 去掉，锁又在任务兑现时放开 | `refresh-lock.test.ts` 的"兑现之后仍持有"；Firefox 的 A4（A4:131，见下段） |
| `BC.2` | 2 | 新建项目的标识的提示又是一个普通的 `div` | `common-attributes.test.tsx`；P1 page:149 |
| `BC.3` | 2 | 新建项目被拒绝时不给焦点（跟进一轮删去：它改的 `setError` 的 `shouldFocus` 没有了，不给焦点由 `BC.23` 看住） | `use-create-project.test.ts`；P1:305 |
| `BC.4` | 2 | 新建项目的名字的输入框不收 `Controller` 的 `ref`（跟进一轮删去：焦点不再经 `ref`，去掉它什么也不改；没过规则时的焦点由 `BC.23`、`BC.32` 看住） | `common-attributes.test.tsx`（没过规则时焦点） |
| `BC.5` | 2（M2） | 修改密码的当前密码的提示又是一个普通的 `div` | A7:61 |
| `BC.6` | 2 | 被拒绝的每个字段都给焦点（最后一个留着），不只是第一个；第二个版本（跟进一轮）：`useRefusedFocus` 给最后一个 `aria-invalid` 的控件 | `use-create-project.test.ts`；第二个版本 `refused-focus.test.tsx` |
| `BC.7` | 3 | 选"Customize time range"不打开弹窗 | P3 page:177 |
| `BC.8` | 3 | `CustomSelect` 的 Enter 又是 `click()` | P3 page:223 |
| `BC.9` | 3 | "更多"菜单的标签页的项不是链接 | `tab-navigation-overflow-menu.test.tsx`；P8:284 |
| `BC.10` | 3 | 动作的项在方向键到达时不显示 | P8:297 |
| `BC.11` | 4 | 不听 `focusout` | `keep-focus.test.ts`；W7:370 |
| `BC.12` | 4 | 控件重新可用时不还焦点；第二个版本（第二个跟进一轮）：删去晚一个微任务还焦点的那一块 | `keep-focus.test.ts`；W7:375（两个版本） |
| `BC.13` | 4 | 在 `focusout` 里同步地给弹窗焦点；第二个版本（第二个跟进一轮）：同上，要改的文字带上它的下一行（还焦点也以 `queueMicrotask(() => {` 开头） | `keep-focus.test.ts`；S6:60（之后的按键不到页面；两个版本） |
| `BC.14` | 5 | `ModalCore` 不提供"在弹窗里" | A11:59，W4:243（经 `sendInvitations`） |
| `BC.15` | 5 | `CustomSelect` 的列表在弹窗里又是 `modal` | W4:243 |
| `BC.16` | 5 | `DateDropdown` 的列表在弹窗里又是 `modal` | A11:65 |
| `BC.17` | 6 | en 的 `project_sole_admin` 又说"his" | P5 page:215 |
| `BC.18` | 6 | nerve 的项目唯一管理员的问题说明又说"his" | Go 的 `TestLeaveProject` |
| `BC.19` | 7 | zh 又是"打开工作空间切换器" | S7:38（点之前的断言，第二个跟进一轮的 m6；原来是点击等到测试的超时） |
| `BC.20` | 8 | 问候的时段又按进程的时区 | `user-greetings.test.tsx` |
| `BC.21` | 2 | 添加成员一行的成员选择不以提示为描述 | S7 project:163 |
| `BC.22` | 2 | `useFieldButton` 不把选择的按钮交给表单（没过规则时焦点不到选择上）；第二个版本（跟进一轮）：值被拒绝时选择的按钮不 `aria-invalid`（`fieldButtonProps`），焦点同样不到它上面 | S7 project:161（两个版本） |

**两次运行**。第一次在第 2 个提交（修改之前的 `92c86a6f`）的新副本 `$M3TMP/closeout-mut/bc` 中（基线：`make build`；17 个故事的 49 个测试通过，Firefox 中 A4 的两个在内；5 个 vitest 文件的 27 个测试通过），跑 `BC.1`–`BC.20` 和等级的故事是本轮改到的（P1、P3、P5–P8、W1、W4、W7、W9、W10、W12、A4、A7、A11、S6、S7）148 个老的（`bc-run/`）：跑了 163 个，都被发现，`e2ekills.py` 核对 181 次，0 个可疑，副本复原。另 5 个（`T1.1`、`T1.6`、`T10.8`–`T10.10`）要改的文字被本轮改了（`ModalCore` 的 `Dialog` 一个 prop 一行，`CustomSelect` 的 Enter 和 `describedBy`），照 P11 的写法加第二个版本，在第二次运行中跑。`BC.1` 的 `e2e:A4` 这一次存活（它的 vitest 发现它）：同一个副本中由 `mut.py` 再跑 3 次都被发现（`bc-rerun-bc1/`），探查（`fw/bc1-probe.sh`，Firefox 中 navigator.locks 的一种各 10 次）中这个变异和 `1669ac62` 的锁各 10 次都失败。所以 Firefox 中的这个竞争不是每一次都出现（这个变异 14 次中 13 次）；发现它的是测试自己等保存的回答的超时（A4:131 经 `saveProfileStep`，`fixtures/onboarding-pages.ts:12`：会话已被撤销，页面没有发出保存），`e2ekills.py` 不把它算作可疑，但它不是一个断言。第二次运行之前，第二次的清扫找到添加项目成员一行漏掉的提示（2.17 第 2 条），在第 2 个提交中修好（修改之后的那一版），加 `BC.21`、`BC.22`。

第二次在修改之后的第 2 个提交（`b100d99d`）的新副本 `closeout-mut/bc2` 中（基线：`make build`；P1、P3–P7、S7、W4、W7 的 26 个测试和 6 个 vitest 文件通过），跑 102 个（`bc2-run/`，`fw/bc2rows.py`）：有第二个版本的 5 个和 `FW.4`（添加成员一行的缩进变了，也给第二个版本）；改到本轮改的文件、或读本轮改的 vitest 文件，而等级的故事不在第一次运行中的 10 个（`T1.3`、`T1.5`、`T10.4`：`ModalCore`，P4；`T4.4`、`T9.5`：工作区设置；`T9.11`：zh 的 `accessibility.json`；`T9.16`：API 令牌的表单；`T12.3`："更多"菜单，也给第二个版本；`T14.4`、`T14.5`：项目的 `errors.go`）；等级含 S7 的全部（S7 的项目一半多了添加成员的检查）；改到 `CustomSelect`、`CustomSearchSelect`、添加成员的弹窗的；`BC.21`、`BC.22`。102 个都被发现（`T9.11` 的 `check:sync` 照旧是写明的对照）；`e2ekills.py` 核对 103 次，1 个可疑：`T6.8` 在 S7 上的一次是容器启动的超时，在同一个副本中重跑（`bc2-rerun/`），由 S7 project:131 的断言发现；副本复原。有第二个版本的几个在新的文字上被发现：`T1.1`（P4:253）、`T1.6`（W7:350）、`T10.8`、`T10.9`（P5 page:146、147）、`T10.10`（W4:243）、`T12.3`（`tab-navigation-overflow-menu.test.tsx`）、`FW.4`（S7 project:167）。

跟进一轮（2.17 的跟进）的 10 个（行号是头上的；P1 的页面测试在第二个跟进一轮移到 P1 page）：

| 变异 | 第几条 | 变成什么 | 被发现在 |
|---|---|---|---|
| `BC.23` | 2（F1） | 新建项目的表单不把元素交给 `useRefusedFocus`（没有 ref）：没过规则、被拒绝都不给焦点 | P1 page:108 |
| `BC.24` | 2（F1） | 新建项目被拒绝时 `setError` 又带 `shouldFocus`：焦点在提示渲染之前 | P1 page:149（取得焦点的那一刻；第二个跟进一轮起是回答之后的整个记录） |
| `BC.25` | 2（F1） | 邀请的表单又开着 react-hook-form 的焦点（`shouldFocusError`）：空着的一行在提示之前取得焦点 | W4:336（同上） |
| `BC.26` | 2（F1） | 在布局副作用里同步地给焦点，不等 React 返回：控件还没有描述 | `common-attributes.test.tsx`；P1 page:109（同上） |
| `BC.27` | 2（F1） | 每次渲染之后都给焦点，不只是每次尝试之后：打字时焦点被别的字段拿走 | `refused-focus.test.tsx` |
| `BC.28` | 2（F1，M2） | 登录表单不把元素交给 `useRefusedFocus`：nerve 拒绝密码时不给焦点 | A2:72 |
| `BC.29` | 2（F1，M2） | 修改密码时当前密码错误，`setError` 又带 `shouldFocus` | A7:61（取得焦点的那一刻） |
| `BC.30` | 9（F2） | 邀请一行的移除又没有名字 | W4:323 |
| `BC.31` | 10（F3） | 规模的按钮都不按下（`aria-pressed` 总是假） | W1:207 |
| `BC.32` | 2（F1） | 新建项目的表单又开着 react-hook-form 的焦点：空着提交时名字在提示之前取得焦点 | P1 page:109（取得焦点的那一刻） |

**跟进一轮的两次运行**。第一次在第 1 个提交（修改之前的 `57deaf51`）的新副本 `$M3TMP/closeout-mut/bc3` 中（基线：`make build`；A2、A7、A11、P1、P3、P5、P6、S7、W1、W4、W7、W11 的 38 个测试和 6 个 vitest 文件的 30 个测试通过），跑 45 个（`bc3-run/`，`fw/fu-bc3rows.py`）：`BC.23`–`BC.31`；修复轮留下的 C11-1 的 `BC.2`、`BC.5`、`BC.6`、`BC.21`、`BC.22`；等级的故事是本轮改到的（P1、A2、A7、W1、W4）或 vitest 文件是本轮改到的；改到本轮改的文件的。43 个被发现，`e2ekills.py` 核对 49 次，0 个可疑，副本复原。存活的 2 个是 `BC.24`、`BC.29`：那一版连 C11-1 给输入框的 `Controller` 的 `ref` 也删去了（焦点不经它，以为用不着），没有 `ref`，react-hook-form 的 `shouldFocus` 什么也不做，这两个变异什么也不改，`shouldFocusError: false` 在那些表单里也是空的。`ref` 是 react-hook-form 的写法（`setFocus` 读它），关掉早给的焦点的是 `shouldFocusError: false` 和不带 `shouldFocus`，所以放回那些 `ref`（新建项目的名字和标识、修改密码的三个、API 令牌的标题、状态的描述；选择的 `buttonRef` 照样删去：它是为让 react-hook-form 能聚焦选择而加的一个 prop 和合并 ref 的回调），修改第 1 个提交（`e9814ee1`），加 `BC.32`。第二次在修改之后的提交的新副本 `closeout-mut/bc3b` 中（基线：`make build`；A7、P1、P6 的 8 个测试和 `common-attributes.test.tsx` 通过），跑 7 个（`bc3b-run/`，`fw/fu-bc3brows.py`）：`BC.24`、`BC.29`、`BC.32` 和改到放回 `ref` 的四个文件的 `T8.2`、`T9.16`、`BC.2`、`BC.5`。7 个都被发现（`BC.24`、`BC.29`、`BC.32` 都在取得焦点的那一刻的断言上），`e2ekills.py` 核对 7 次，0 个可疑，副本复原。两次的行由 `fw/fumerge.py` 并进上面的记录（后一次的一行代替前一次的，`BC.3`、`BC.4` 删去）。

第二个跟进一轮（2.17 的第二个跟进）的 13 个（行号是头上的）：

| 变异 | 第几条 | 变成什么 | 被发现在 |
|---|---|---|---|
| `BC.33` | 2（I1） | 项目导航的数量的提示又是一个普通的 `span`：数量 `aria-invalid`，不以提示为描述 | W8:140 |
| `BC.34` | 2（m1，探查 Q.4） | 项目设置的表单不把元素交给 `useRefusedFocus`：标识被拒绝时不给焦点 | P3 page:80 |
| `BC.35` | 2（m1，Q.5，M2） | 个人资料的表单同样：名字被拒绝时不给焦点 | A8:109 |
| `BC.36` | 2（m1，Q.6，M2） | 新手引导的个人资料一步同样 | A10:77 |
| `BC.37` | 2（m1，Q.7） | 新手引导的邀请一步同样：规则拒绝的一行不取得焦点 | W1:240 |
| `BC.38` | 2（m1） | 工作区设置包着字段的元素不收 ref：名字空着提交时不给焦点 | W3:273 |
| `BC.39` | 2（m1） | API 令牌的表单同样：没有期限时期限的选择不取得焦点 | A11:54 |
| `BC.40` | 2（m1） | 自动归档的自定义范围的表单同样：月数空着提交时不给焦点 | P3 page:196 |
| `BC.41` | 2（m1） | 新手引导的新建工作区一步同样：nerve 拒绝的地址不取得焦点 | W1:215 |
| `BC.42` | 4（m2，Q.1） | `keepFocusIn` 把每个 `relatedTarget` 为空的 `focusout` 都当作失去焦点，窗口失焦也算（两处 `lostToNothing` 去掉） | `keep-focus.test.ts`（窗口失焦的一行；最后一轮起另有"微任务之前页面给了别的元素焦点"的一行，它的跟进之后两行都发现它） |
| `BC.43` | 9（m3，Q.2） | zh 的 `remove_row` 留在英文 | S7:115 |
| `BC.44` | 3（m3，Q.3） | zh 的 `show_tab` 留在英文 | S7 project:87 |
| `BC.45` | 4（m4） | 还焦点不晚一个微任务：被拒绝时按下的按钮先取得一次焦点 | `keep-focus.test.ts`（同一次提交的先后）；P1 page:149，W4:311（回答之后的焦点整个只有被拒绝的字段） |

**第二个跟进一轮的运行**。在第 1 个提交（`a53adaea`）的新副本 `$M3TMP/closeout-mut/bc4` 中（基线：`make build`；A8、A10、A11、P1、P3、P5、P6、S6、S7、W1、W3、W4、W7、W8、W11 的 49 个测试和 7 个 vitest 文件的 26 个测试通过），跑 131 个（`bc4-run/`，`fw/f2-bc4rows.py`）：`BC.33`–`BC.45`；等级的端到端含 P1（它拆成两个文件）或本轮加了检查的故事（P3、S7、W1、W3、W4、W8、A8、A10、A11）的；`BC.11`–`BC.13`、`BC.19`；改到 `keep-focus.ts` 或项目导航的弹窗的。131 个都被发现，`e2ekills.py` 核对 149 次，0 个可疑，副本复原。`BC.43`、`BC.44` 在 `check:sync` 和 `tools/i18n-keys.mjs` 上存活，这是写明的对照，同 `T9.11`：键都在，两者看不到 zh 的值留在英文（再评审的探查 Q.2、Q.3 就是这样漏过的），发现它们的是 S7 的断言。`BC.19` 由点之前的断言发现（S7:38），不再是点击的超时（m6）。`BC.12`、`BC.13` 要改的文字被本轮改了，照 P11 的写法加第二个版本，在新的文字上被发现（上面的表）。`BC.1` 没有再跑：`refresh-lock.ts` 本轮只改注释，它要改的文字照旧恰好出现一次（`fw/f2-applies.py`：299 个都适用于头上）。这一次的行由 `fw/f2merge.py` 并进上面的记录（代替之前的一行）。

第三个跟进一轮（2.17 的第三个跟进，第 2 条的"一种规则"）的 7 个（行号是头上的）：

| 变异 | 第几条 | 变成什么 | 被发现在 |
|---|---|---|---|
| `BC.46` | 2（I1） | 项目导航的数量又是 `type="number" min="1" step="1"`：Enter 把数字输入框自己的范围交给 Base UI | W8:136（最后一轮起 `inputmode` 的检查在前：这一行也去掉 `inputMode`；确认 0、离开之后数量 `aria-invalid` 的检查在它之后，W8:146） |
| `BC.47` | 2（m1，探查 R.2） | 空着的数量也算被拒绝（`countRefused = !countValid`） | W8:151 |
| `BC.48` | 2（扫描） | 自定义范围的月数又是 `type="number"`、`min={1}`、`max={12}` | P3 page:182（最后一轮起 `inputmode` 的检查在前；浏览器自己的范围拦住提交、没有表单的提示的检查在它之后，P3 page:185） |
| `BC.49` | 2（扫描） | 月数不只留数字：1.5 是一个半月 | P3 page:192 |
| `BC.50` | 2（扫描，M2） | 登录、注册的邮箱又是 `type="email"` | A2:28（最后一轮起 `inputmode` 的检查在前；Enter 之后焦点还在时 `aria-invalid` 的检查在它之后，A2:35） |
| `BC.51` | 2（扫描，M2） | 邮箱不去掉地址两边的空格 | A2:45 |
| `BC.52` | 2（扫描） | 状态的名字又有 `maxLength={100}` | P6 page:317 |

**第三个跟进一轮的运行**。在第 1 个提交（`8a481172`）的新副本 `$M3TMP/closeout-mut/bc5` 中（基线：`make build`；A2、P3–P8、S7、W8 的 24 个测试和 4 个 vitest 文件的 11 个测试通过），跑 113 个（`bc5-run/`，`fw/f3-bc5rows.py`）：`BC.46`–`BC.52`；等级的端到端含 W8、P8、S7（P8 的辅助函数移进 `fixtures/api.ts`，S7 的项目一半改为自己断言 200）或本轮加了检查的故事（P3、P6、A2）的；改到本轮改的四个代码文件的。113 个都被发现，`e2ekills.py` 核对 119 次，0 个可疑，副本复原。`BC.43`、`BC.44` 在 `check:sync` 和 `tools/i18n-keys.mjs` 上照旧存活（写明的对照）。本轮改了的故事里的行号照这一次的日志（上面各表）。这一次的行由 `fw/fu3merge.py` 并进上面的记录（代替之前的一行）。

最后一轮（2.17 的最后一轮：第 4 条的"Escape"一项，第 2 条的"一种规则"的 m1、m2）的 6 个（行号是头上的）：

| 变异 | 第几条 | 变成什么 | 被发现在 |
|---|---|---|---|
| `BC.53` | 4（RC-1 (a)） | 弹窗自己失去焦点（请求在路上时的 Escape）当作被禁用的控件：等着的还焦点被去掉，被拒绝之后焦点留在弹窗上（跟进删去：它改的三种情形没有了，(a) 由 `BC.59`、`BC.60` 看住） | `keep-focus.test.ts`（弹窗自己失去焦点的一行）；W7:375 |
| `BC.54` | 4（RC-1 (b)） | 能用的控件失去焦点（留着的弹窗里的 Escape）焦点给弹窗，等它重新可用，永远等不到（跟进删去：同上，(b) 由 `BC.59` 看住） | `keep-focus.test.ts`（能取得焦点的控件的一行）；W4:345 |
| `BC.55` | 2（m1，再评审的探查 R.8） | 项目导航的数量没有 `inputMode`：手机给字母的键盘 | W8:136 |
| `BC.56` | 2（m1，R.9） | 自定义范围的月数没有 `inputMode` | P3 page:182 |
| `BC.57` | 2（m1，R.10，M2） | 登录、注册的邮箱没有 `inputMode`：手机的键盘没有 @ | A2:28 |
| `BC.58` | 2（m2，R.11） | 月数没有表单的上限 `max: 12`：13 不再被页面拒绝，发给 nerve，nerve 的拒绝在提示里，不在字段下 | P3 page:189 |

**最后一轮的运行**。在第 1 个提交（`bb359571`，之后修改为 `c88bf7d9`，见下）的新副本 `$M3TMP/closeout-mut/bc6` 中（基线：`make build`；A11、A2、P1、P3、P5、P7、S6、S7、S8、W11、W4、W7、W8 的 35 个测试，两个 vitest 文件的 20 个测试和 `keep-focus.test.ts` 的 9 个测试通过；`fw/f4-mut.sh`）：
- 先跑 `7f16d26f` 的 `keepFocusIn`（`fw/f4_before.py`：整个 `keep-focus.ts` 换回 `7f16d26f` 的）：两行新的 vitest 失败，W7 失败在 W7:375，W4 失败在 W4:345，`e2ekills.py` 核对 2 次，0 个可疑。
- 再跑 48 个（`bc6-run/`，`fw/f4-bc6rows.py`）：`BC.53`–`BC.58`；改到 `keep-focus.ts` 的（`BC.11`–`BC.13`、`BC.42`、`BC.45`；有第二个版本的照它们在头上的文字）；等级的端到端含 W4、W8、A2、P3、W7 的（本轮加了检查的故事）。47 个被发现，`e2ekills.py` 核对 57 次，0 个可疑，副本复原。存活的是 `BC.42`：本轮起失去焦点而现在能取得的取回焦点，窗口失焦时失去焦点的元素仍有焦点，取回是空操作，两处 `lostToNothing` 去掉之后窗口失焦的那一行照旧通过。`BC.42` 改的仍是真的行为：失去焦点之后、微任务之前页面给了别的元素焦点时，微任务里的 `lostToNothing` 让那个元素留着焦点，去掉它焦点被拿回去。所以 `keep-focus.test.ts` 加这一行（共 10 行），第 1 个提交修改为 `c88bf7d9`（只多这一行），这个文件同步到 `bc6`。
- 在同一个副本中重跑改到 `keep-focus.ts` 的 7 个（`bc6-rerun/`，`fw/f4-rerun.sh`；基线：`keep-focus.test.ts` 的 10 个测试通过）：7 个都被发现，`BC.42` 由新的那一行发现，`e2ekills.py` 核对 13 次，0 个可疑，副本复原；之后副本与 `c88bf7d9` 的代码逐文件相同（`fw/f4-samecode.py`，文档除外）。

48 个都被发现。`BC.46`、`BC.48`、`BC.50` 把 `inputMode` 也去掉，最后一轮起先由 `inputmode` 的检查发现（W8:136、P3 page:182、A2:28），一种规则的检查在它们之后（W8:146、P3 page:185、A2:35）。本轮改了的故事里的行号照这两次的日志（上面各表）。这两次的行由 `fw/f4merge.py` 并进上面的记录（后一次的一行代替前一次的）。

最后一轮的跟进（2.17 第 4 条的"Escape"一项的根：`ModalCore` 在弹窗不关的 Escape 上阻止默认，在 `Dialog` 元素上）的 3 个（行号是头上的）：

| 变异 | 第几条 | 变成什么 | 被发现在 |
|---|---|---|---|
| `BC.59` | 4（RC-1） | 没有 `handleClose` 时不阻止 Escape（条件只剩组字的）：Escape 让字段失去焦点，焦点给弹窗；请求在路上时让弹窗自己失去焦点，等着的还焦点被去掉 | `modal-core.test.tsx`（字段的一行、弹窗元素的一行）；W7:375，W4:345 |
| `BC.60` | 4（RC-1） | Escape 的处理在面板上，不在弹窗元素上：请求在路上时弹窗元素自己有焦点，按的键不经过面板，等着的还焦点被去掉 | `modal-core.test.tsx`（弹窗元素的一行）；W7:375 |
| `BC.61` | 4（RC-1） | 每个 Escape 都阻止：有 `handleClose` 的弹窗也不在 Escape 时关上 | `modal-core.test.tsx`（有 `handleClose` 的一行，第二个跟进起嵌套的一行也是）；P4:255，S6:73 |

**最后一轮的跟进的运行**。在跟进的第 1 个提交（`0c86665a`）的新副本 `$M3TMP/closeout-mut/bc7` 中（基线：`make build`；A11、P1、P4–P7、S6、S8、W11、W4、W7 的 25 个测试，三个 vitest 文件的 25 个测试和 `@nerve/ui` 的两个文件的 11 个测试通过；`fw/f5-mut.sh`）：
- 先跑 `7f16d26f` 的 `ModalCore`（`fw/f5_before.py`：整个 `modal-core.tsx` 换回 `7f16d26f` 的；`keepFocusIn` 已是它的）：`modal-core.test.tsx` 的前两行失败（:96、:117），W7 失败在 W7:375，W4 失败在 W4:345，`e2ekills.py` 核对 2 次，0 个可疑。
- 再跑 62 个（`bc7-run/`，`fw/f5-bc7rows.py`）：`BC.59`–`BC.61`；改到 `keep-focus.ts` 或 `modal-core.tsx` 的（`BC.11`–`BC.13`、`BC.42`、`BC.45`，`T1.1`、`T1.3`、`T1.5`、`T1.6`、`T10.4`、`FW.6`、`BC.14`；有几个版本的照它们在头上的文字）；等级的端到端含 W7、W4、S6、W11、A11 的。62 个都被发现，`e2ekills.py` 核对 73 次，0 个可疑，副本复原，之后与 `0c86665a` 的代码逐文件相同（`fw/f5-samecode.py`，文档除外）。

`T1.5`、`T10.4` 要改的文字被本轮改了（判断移到 `Dialog` 上，多了 `!handleClose`），照 P11 的写法加版本：`T1.5` 的第三个版本只去掉组字的一半（`!handleClose` 留着），`T10.4` 的第二个版本把 `isComposing` 换成 `nativeEvent.isComposing`；两者都由 P4 的组字的 Escape 发现（P4:254）。`BC.42` 照旧由窗口失焦的一行发现（`keepFocusIn` 回到 `7f16d26f` 的规则），最后一轮加的一行也发现它。这一次的行由 `fw/f5merge.py` 并进上面的记录（代替之前的一行，`BC.53`、`BC.54` 删去）。

第二个跟进（2.17 第 4 条的"Escape"一项：一个 Escape 只由最里层的弹窗决定）的 1 个（行号是头上的）：

| 变异 | 第几条 | 变成什么 | 被发现在 |
|---|---|---|---|
| `BC.62` | 4（再评审的 I1） | 每个 `ModalCore` 都处理冒泡到它的每个 Escape，嵌套的弹窗的也是：不能关的弹窗阻止放在它的子元素里的、有 `handleClose` 的弹窗的 Escape，里层不再关上（认领的检查去掉） | `modal-core.test.tsx`（嵌套的一行，:150） |

**第二个跟进的运行**。在它的第 1 个提交（`8345c2d5`）的新副本 `$M3TMP/closeout-mut/bc8` 中（基线：`make build`；P1、P4、S6、W4、W7 的 12 个测试和 `@nerve/ui` 的两个文件的 12 个测试通过；`fw/f6-mut.sh`）：
- 先跑 `3dc4ca0d` 的 `ModalCore`（`fw/f6_before.py`：整个 `modal-core.tsx` 换回 `3dc4ca0d` 的）：嵌套的一行失败（`modal-core.test.tsx:150`，里层的 `handleClose` 被调用 0 次），`e2ekills.py` 核对 1 次，0 个可疑。
- 再跑 11 个（`bc8-run/`）：`BC.62`、`BC.59`–`BC.61`、改到 `keep-focus.ts` 的（`BC.11`–`BC.13`、`BC.42`、`BC.45`），和要改的文字被本轮改了的 `T1.5`、`T10.4`。11 个都被发现，`e2ekills.py` 核对 18 次，0 个可疑，副本复原，之后与 `8345c2d5` 的代码逐文件相同（`fw/f6-samecode.py`，文档除外）。

被发现的地方与上面的表相同，只多一处：`BC.61` 的阻止也拦下里层的 Escape，嵌套的一行也发现它。`BC.60` 把处理整个移到面板上，`mut.py` 在每一处改动各自选版本，两处改动配不上跟进的文字，所以它只有本轮的文字（跟进的那一版在 `bc7-run` 中跑过）。这一次的行由 `fw/f6merge.py` 并进上面的记录（代替之前的一行）。

第三个跟进（2.17 第 4 条的"Escape"一项：认领跟着 React 的树，不跟着 DOM）的 1 个（行号是头上的；它是窄的再评审的探查变异 P.1）：

| 变异 | 第几条 | 变成什么 | 被发现在 |
|---|---|---|---|
| `BC.63` | 4（窄的再评审的 m1） | 按 DOM 认领（`closest('[role="dialog"]')`）：弹窗只处理最近的 `role="dialog"` 是它自己的元素的 Escape，经 portal 渲染到弹窗元素之外、带这个角色的弹层的 Escape 不被阻止，到 Headless UI 时没有被阻止 | `modal-core.test.tsx`（弹层的一行，:173） |

**第三个跟进的运行**。在它的第 1 个提交（`a3b2d00d`）的新副本 `$M3TMP/closeout-mut/bc9` 中（基线：`make build`；`@nerve/ui` 的两个文件的 13 个测试通过；`fw/f7-mut.sh`）：`BC.63`（`bc9-run/`）被发现在弹层的一行的断言上（`modal-core.test.tsx:173`，`expected false to be true`），`modal-core.test.tsx` 的另外四行通过；`e2ekills.py` 核对 1 次，0 个可疑；副本复原，之后与 `a3b2d00d` 的代码逐文件相同（`fw/f7-samecode.py`，文档除外）。这一次的行由 `fw/f7merge.py` 并进上面的记录。

下面是原型上的记录（最终原型，修订之后）。

`mutants_closeout.py`：146 个变异（第一轮 136 个，修订加 10 个：`T2.5`、`T2.6`、`T3.7`、`T4.11`–`T4.14`、`T7.8`、`T8.13`、`T11.5`），每个只改一处或几处（Task 15、16 只改文档，没有变异）。`mut.py` 在最终原型上、在它写的每个检查上各跑一次（修订之后由 `amend/mutrun.sh` 重跑，`mut-results.json`，日志 `mut-logs-final/`）：146 个都被发现，没有存活的；每个写的每个检查都让它失败（`T9.11` 的 `check:sync` 是写明的对照，见下）。按发现它的层：只有端到端的 87 个、只有 vitest 的 30 个、只有静态的 11 个、只有 Go 的 5 个、vitest 和端到端的 10 个、静态和端到端的 3 个。按 Task 的表：Task 1 6 个、2 6 个、3 7 个、4 14 个、5 14 个、6 16 个、7 8 个、8 13 个、9 11 个、10 9 个、11 5 个、12 17 个、13 11 个、14 9 个。每个变异另在它自己的 Task 的快照上跑过（每个 Task 写完时，端到端在内；`mut-results-t<n>.json`，合并为 `mut-results-pertask.json`；修订改过的 Task 2–5、7–12 的变异由 `amend/mutrun.sh` 在新的快照上重跑，`logs/a-mut-pertask.log`）：146 个都在自己的 Task 的树上被发现，没有只由之后的 Task 才发现的（`mut-results-from.json` 为空）。每个变异要改的文字在它的 Task 的快照上和最终原型上都恰好出现一次（`mutcheck.py`：146 个都适用；有两处要改的文字在之后的 Task 中变了（`T1.5` 的组字判断由 Task 10 换成 `isComposing`，`T4.5` 的工作区由 Task 11 改读路由），它们照 P11 的写法给出两个版本的旧文字和新文字）。`e2ekills.py` 逐个核对端到端和 vitest 的 142 个"发现"，每一个是断言的失败，不是超时、容器或构建的失败：修订之后的最终运行 0 个可疑（`logs/a-mutrun.log`；第一轮的最终运行中 `T8.4` 在 S8 上的一次"发现"是容器启动的超时，重跑之后由 S8 的断言发现，超时的日志留在 `logs/T8.4-e2e.container-failure.log`）。

`T9.11`（侧边栏读的一个键在两种语言中都改了名）在 `check:sync`（两种语言的键一致）上存活，这是写明的对照：两种语言仍一致，键一致的检查看不到它，发现它的是新的 `tools/i18n-keys.mjs`（K13）。plan 的表只列发现它的检查。

按缺陷类别（一个变异可以被几层发现）：

| 类别 | 变异 | 静态 | vitest | Go | 端到端 | 存活 |
|---|---|---|---|---|---|---|
| 弹窗：后面的页面 `inert`、隐藏，焦点回来，Escape 和点外面（2.5、2.6） | 5 | 0 | 0 | 0 | 5 | 0 |
| 请求在路上时关不掉、只发一次（F-1） | 3 | 0 | 0 | 0 | 3 | 0 |
| 组字的 Escape | 1 | 0 | 0 | 0 | 1 | 0 |
| Tab 的次序和弹窗的名字：没有正的 `tabIndex`，菜单的项，快捷键的关闭按钮 | 5 | 2 | 0 | 0 | 5 | 0 |
| 被拒绝时弹窗留着（A-M2） | 3 | 0 | 2 | 0 | 3 | 0 |
| 入口的门：每个角色都有离开 | 1 | 0 | 0 | 0 | 1 | 0 |
| 文案：P9–P11 的清单和修订加的（2.8） | 51 | 2 | 18 | 0 | 33 | 0 |
| 文案：收尾的扫描找到的（Task 12、13） | 23 | 0 | 6 | 0 | 17 | 0 |
| 名字 | 8 | 1 | 3 | 0 | 7 | 0 |
| 键盘取得焦点时看得见；停留点（2.9） | 10 | 0 | 1 | 0 | 9 | 0 |
| 输入法和选择上的 Enter（2.11） | 9 | 0 | 2 | 0 | 9 | 0 |
| 共用的写法（2.10） | 7 | 0 | 5 | 0 | 3 | 0 |
| 规则：关键词守卫、`tools/i18n-keys.mjs` | 6 | 6 | 0 | 0 | 0 | 0 |
| oxlint 的上限：写明理由的抑制、依赖、key（第 3 节第 2 条） | 3 | 3 | 0 | 0 | 0 | 0 |
| 工作区的地址（2.12） | 2 | 0 | 2 | 0 | 1 | 0 |
| 测试的整理（2.13） | 9 | 0 | 1 | 5 | 3 | 0 |
| 合计 | 146 | 14 | 40 | 5 | 100 | 0 |

- **弹窗的 5 个和请求在路上的 3 个**：`Dialog` 只在打开时挂载（`T1.1`，P4 第一次打开时后面的页面不隐藏）、条件挂载的弹窗在挂载的那次渲染就打开（`T1.6`，W7 扣住移出的请求时后面的页面不隐藏：F1 的修法由它看住）、忽略 `handleClose`（`T1.3`）、快捷键弹窗不理 Escape 和背景（`T2.3`，S6）、离开的确认框挂在菜单里（`T3.5`，W11：菜单关上时它跟着没有）；确认框和切换账户的弹窗在请求路上时被 Escape 关上（`T1.4`、`T2.4`）；离开的确认框的按钮在请求路上时不禁用，双击发两次（`T3.7`，W11）。
- **键盘的 5 个、焦点的 10 个、名字的 8 个**：确认按钮和快捷键的搜索框回到 `tabIndex={1}`（`T1.2`、`T2.1`，P6、P7、S6 的 Tab 循环，也由 oxlint 的上限）、快捷键的关闭按钮没有名字或回到标题里（`T2.2`、`T2.5`，S6 断言弹窗的名字）、离开一项是菜单之外的按钮（`T3.4`）；颜色弹层的轮廓、状态表单的焦点、侧边栏的"+"、项目一行的菜单和手柄、副本和收起的侧边栏不 `inert`、成员页一行的菜单、项目下拉框的根（`T8.*`，S8、P6、P5 和 `base.test.tsx`）；项目页的搜索、表情并进链接的名字、筛选的移除按钮、功能的开关（`T7.1`、`T7.7`、`T8.7`、`T12.13`、`T12.16`、`T13.3`、`T13.4`）、侧边栏项目一行的名字（`T8.13`，S8）。
- **文案的 74 个**（P9–P11 的清单和修订加的 51 个，收尾的扫描 23 个；修订加的 4 个：快捷键弹窗的英文 `T4.11`、切换账户的两个半句 `T4.12`、问候的名和姓 `T4.13`、已拒绝的邀请页的旧说法 `T4.14`）：每个把一处写回英文、把占位放错、读没有定义的键或删去一个语言的键，由 S7（中文的页面）、改为读键的 vitest、`check:sync`（`T7.5`：一种语言少了键）或 `tools/i18n-keys.mjs`（`T9.11`）发现。
- **oxlint 的 3 个**（第 3 节第 2 条的裁定）：快捷键的搜索框的 `autoFocus` 不写理由（`T2.6`）、表情回应以下标为 key（`T7.8`，propel 的上限）、项目页的根的副作用只依赖地址（`T11.5`）：各让 oxlint 的条数超出上限，`make lint-web` 失败。
- **被拒绝时弹窗留着的 3 个、入口的门 1 个**：成员页的确认框在 nerve 回答之后关上（`T3.1`，W4、W7、W11）、离开不论 nerve 怎样回答都关上（`T3.2`）、邀请的删除同样（`T3.6`）；菜单只给管理员这一项（`T3.3`，W7、W11）。
- **Task 13 的预审和修复轮 1 加的 4 个**（上表的数由文档一轮重数）：自动归档的自定义范围被拒绝时关上（`T13.12`，P3：另一个项目管理员被降为成员之后，弹窗过了离开的过渡仍在）、空的月数不再被规则拦住，发出没有月数的范围（`T13.14`，S7：空的"更新"之后要看到范围的提示）；没有项目时的设置页的门：又给工作区的访客（`T13.13`，P1 的访客看不到按钮）、只给管理员（`T13.15`，P1 的成员看得到按钮）。
- **输入法和 Enter 的 10 个**：`isComposing` 漏掉 Safari 的顺序或组字中的按键（`T10.1`、`T10.2`，`keyboard.test.ts`、P1）、各处守卫不经它、命令面板的空搜索框上组字的 Escape 关上面板（S6）、`CustomSelect` 上的 Enter 提交表单（`T10.8`、`T10.9`，P5）；组字的 Escape 关上弹窗（`T1.5`，P4）。
- **共用的写法 7 个、规则 6 个、地址 2 个**：`useCopy` 的写法和失败、`problemCode`、`useRefusalMessage`（vitest、A11、S6）；`copy-hook`、`refusal-toast`、`sign-out-toast` 和 `workspace-address-route`（两个）各有一个违反它的写法（关键词守卫），页面读一个没有定义的键（`T12.17`，`tools/i18n-keys.mjs`）；`useRouteWorkspace` 不给工作区或读 router store 的（`T11.1`、`T11.2`，vitest，前者也由 W3）。
- **测试整理的 9 个**（Task 14）：`jobs` 的期限和排序（`T14.1`–`T14.3`，Go 的 `platform/jobs`）、两个常量（`T14.4`、`T14.5`，Go 的项目 HTTP 测试）、移动之后的断言照旧失败（`expectNoAddress` 由 P9、`expectSignedIn` 由 A3、`sessionsOf` 由 A12，`T14.6`–`T14.8`）、`userOf`（`T14.9`，store 的测试）。`registeredPAT` 只是把 23 个故事的同一段写法收进一个函数，由那些故事的通过核对。
- **K19**（之前各 Phase 的端到端"发现"，`inv/k19.sh` 对 P8a–P11 的变异记录跑 `e2ekills_any.py`，`logs/k19.txt`）：P10、P11 的 0 个可疑；P9 逐 Task 的记录中 `T4.2` 在 W5 上的"发现"是容器启动的超时，同一个变异在 P9 的最终和修复轮的记录中由 W5 的断言真被发现，另由 vitest 发现；P8a、P8b 的日志目录是空的（记录只有结果），无从核对。之前的结论不变。
- **W18（每个新的 vitest 都能失败）**：`w18closeout.py` 把收尾新加的 23 个 web 的测试（标题在 `T0` 的同一个文件中没有的，`it.each` 按标题算一个；修订加了 `switch-account-modal.test.tsx` 的一个）对照每个变异的 vitest 日志：19 个被某个变异的运行失败（新的一个由 `T4.12`）。其余 4 个（成员页的移出、离开在成功时关上确认框的两行，`useRouteWorkspace` 的"没有时为 null"，`isComposing` 的"其余的按键不是输入法的"）另写探查变异 `W18.1`–`W18.4`（`mutants_w18.py`，只在最终原型上跑，不在 plan 的表中）：每个都让它守着的测试失败（`logs/mut-w18.log`，日志在 `mut-logs-w18/`）；之后 23 个测试都至少被一个变异或探查失败（修订之后重跑：`logs/a-mut-w18.log`、`a-w18closeout.txt`）。W3 的探查 `W3.1`–`W3.3`（确认框的 `done` 在 `followInSession` 的核对之外调用：成员页的移出、离开，邀请的删除）：每个都让那个 hook 的"换账户之后"的两行（被回答、被拒绝）和"被拒绝时确认框留着"的一行失败（`logs/mut-w18.log`）。

### A.3 弹窗的清单和 portal 的清扫

`inv/dialogs.py`（每个 `<ModalCore>`、`<AlertModalCore>` 元素、它的 props 和所属的 M，在 `49190525` 和最终原型上各跑一次，`inv/dialogs.tsv`、`dialogs-T16.tsv`）加上直接用 Headless UI 的三个，读故事得出哪个故事打开它：

- `49190525`：52 个弹窗：`ModalCore` 的调用方 36 个、`AlertModalCore` 13 个（另有 `alert-modal.tsx` 自己的一个），直接用 Headless UI 的 `Dialog` 3 个。调用方传的 props 都在 `isOpen`、`handleClose`、`position`、`width`、`className` 之内（`AlertModalCore` 的是 `handleClose`、`handleSubmit`、`isSubmitting`、`isOpen`、`title`、`content`、`primaryButtonText`、`secondaryButtonText`），`ModalCore` 的 props 不变，所以调用方不用改。不传 `handleClose` 的 8 个（建项目、邀请成员、工作项、迭代、模块、视图、收集箱的新建、Webhook 的新建）和传一个什么都不做的函数的 API 令牌的新建（Task 2 删去，与不传相同），`ModalCore` 在 Escape 和点外面都不关，照旧（其中 7 个由自己的 `useKeypress` 在 Escape 时关，只有邀请成员和 API 令牌的新建不关；最后一轮的第二个跟进的 m2，2.17 第 4 条）。
- 最终原型：命令面板、快捷键和切换账户改经 `ModalCore`（Task 2），52 个都经 `ModalCore`（39 个调用方）或 `AlertModalCore`（13 个）。离开工作区的入口复用成员页的确认框（`leave-workspace-modal.tsx` 只是把它挂在菜单之外），不是新的弹窗。
- 由故事打开的：`49190525` 上 18 个（M2 的 4 个、M3 的 14 个），收尾之后 22 个（S6 打开个人设置、命令面板和快捷键，A6 照旧打开切换账户，S7 打开 M4 的文件里共用的自定义日期的弹窗：项目列表的筛选的"自定义"，Task 12 起）。**没有故事打开的 30 个都是 M4–M8 的**：M4 8 个、M5 1 个、M6 9 个、M7 10 个、M8 2 个，逐个写进各自的交接（第 4 节，M4 第 7 节等）。
- 条件挂载（`inv/condmount.py`，`condmount.tsv`）：110 处使用中 31 处只在打开时才挂载（例如成员页的移出确认框、项目卡片的加入和归档、建项目、日期筛选的 9 处），都由 F1 的修法覆盖，W7 的 `pageBehindHidden` 在条件挂载的那一个上核对（`T1.6`）。

| # | 文件（`web/apps/web/core/components/` 之下） | 种类 | M | 打开它的故事 | 弹窗里经 portal 渲染的 |
|---|---|---|---|---|---|
| 1 | `account/deactivate-account-modal.tsx` | `ModalCore` | M2 | A12、W9 | – |
| 2 | `api-token/delete-token-modal.tsx` | `AlertModalCore` | M2 | A11、S6 | – |
| 3 | `api-token/modal/create-token-modal.tsx` | `ModalCore` | M2 | A11 | `CustomSelect`、`DateDropdown`、提示 |
| 4 | `settings/profile/modal.tsx` | `ModalCore` | M2 | S6（收尾之前没有） | `CustomSelect`；令牌的两个弹窗在它上面打开 |
| 5 | `onboarding/switch-account-modal.tsx` | 直接用 `Dialog` → `ModalCore` | M2 | A6 | – |
| 6 | `automation/select-month-modal.tsx` | `ModalCore` | M3 | P3 | – |
| 7 | `labels/delete-label-modal.tsx` | `AlertModalCore` | M3 | P7 | – |
| 8 | `navigation/project-navigation-dialog.tsx` | `ModalCore` | M3 | W8 | – |
| 9 | `project-states/options/delete.tsx` | `AlertModalCore` | M3 | P6 | – |
| 10 | `project/add-project-members-modal.tsx` | `ModalCore` | M3 | P5 | `CustomSearchSelect`、`CustomSelect` |
| 11 | `project/archive-restore-modal.tsx` | `ModalCore` | M3 | P4 | – |
| 12 | `project/confirm-project-member-remove.tsx` | `ModalCore` | M3 | P5 | – |
| 13 | `project/create-project-modal.tsx` | `ModalCore`（没有 `handleClose`） | M3 | P1 | 表情选择器（Base UI）、`CustomSelect`、成员下拉框、提示 |
| 14 | `project/delete-project-modal.tsx` | `ModalCore` | M3 | P4 | – |
| 15 | `project/join-project-modal.tsx` | `ModalCore` | M3 | P2 | – |
| 16 | `project/leave-project-modal.tsx` | `ModalCore` | M3 | P5 | – |
| 17 | `workspace/confirm-workspace-member-remove.tsx` | `ModalCore` | M3 | W7、W11（收尾起也经菜单） | – |
| 18 | `workspace/delete-workspace-modal.tsx` | `ModalCore` | M3 | W3 | – |
| 19 | `workspace/members/invite-modal.tsx` | `ModalCore`（没有 `handleClose`） | M3 | W4 | `CustomSelect`（每行的角色） |
| 20 | `power-k/ui/modal/wrapper.tsx` | 直接用 `Dialog`（`z-50`）→ `ModalCore` | 共用 | S6（收尾之前没有） | cmdk 的列表（不经 portal） |
| 21 | `power-k/ui/modal/shortcuts-root.tsx` | 直接用 `Dialog` → `ModalCore` | 共用 | S6（收尾之前没有） | – |
| 22–30 | `core/description-versions/modal.tsx`、`core/filters/date-filter-modal.tsx`、`issues/archive-issue-modal.tsx`、`issues/confirm-issue-discard.tsx`、`issues/delete-issue-modal.tsx`、`issues/issue-detail/links/create-update-link-modal.tsx`、`issues/issue-modal/base.tsx`、`issues/parent-issues-list-modal.tsx`、`issues/workspace-draft/delete-modal.tsx` | `ModalCore` 7、`AlertModalCore` 2 | M4 | `date-filter-modal.tsx`：S7（项目列表的筛选的"自定义"，Task 12 起）；其余没有 | 日期选择器；工作项的弹窗里有各种下拉框、编辑器；`confirm-issue-discard` 在工作项的弹窗上打开；三处正的 `tabIndex`（两个 `tabIndex={1}`，一个 `baseTabIndex`） |
| 31 | `issues/attachment/delete-attachment-modal.tsx` | `AlertModalCore` | M5 | 没有 | – |
| 32–40 | `core/modals/existing-issues-list-modal.tsx`、`cycles/archived-cycles/modal.tsx`、`cycles/delete-modal.tsx`、`cycles/modal.tsx`、`cycles/transfer-issues-modal.tsx`、`modules/archived-modules/modal.tsx`、`modules/delete-module-modal.tsx`、`modules/links/create-update-modal.tsx`、`modules/modal.tsx` | `ModalCore` 7、`AlertModalCore` 2 | M6 | 没有 | 日期范围、项目和成员的下拉框、`CustomSelect`；三处正的 `tabIndex`（两个 `tabIndex={1}`，一个 `baseTabIndex`） |
| 41–50 | `inbox/modals/create-modal/modal.tsx`、`inbox/modals/decline-issue-modal.tsx`、`inbox/modals/delete-issue-modal.tsx`、`inbox/modals/select-duplicate.tsx`、`inbox/modals/snooze-issue-modal.tsx`、`views/delete-view-modal.tsx`、`views/modal.tsx`、`workspace-notifications/.../snooze/modal.tsx`、`workspace/views/delete-view-modal.tsx`、`workspace/views/modal.tsx` | `ModalCore` 6、`AlertModalCore` 4 | M7 | 没有 | 下拉框、编辑器、日历、筛选 |
| 51–52 | `web-hooks/create-webhook-modal.tsx`、`web-hooks/delete-webhook-modal.tsx` | `ModalCore`、`AlertModalCore` | M8 | 没有 | – |

**portal 的清扫**：弹窗里经 portal 渲染的有三类：(a) `createPortal` 到 `body`（`CustomSelect` 的列表、`CustomSearchSelect` 的面板、`DateDropdown`、日期范围、`CustomMenu` 的子菜单）；(b) Base UI 的 portal（表情选择器的弹层、propel 的提示和菜单、提示的区域）；(c) `#context-menu-portal`（右键菜单，不在弹窗里）。每一个都是 `body` 的另一个子元素，在主树之外。Headless UI v2 的 `Dialog` 只把主树的 `body` 子元素标为 `inert`、`aria-hidden`（`useInertOthers`），`body` 的其余子元素被当作根容器，焦点陷阱和点外面的判断都允许它们。原型的探针（`spike/zz-spike-dialogs.spec.ts`、`zz-probe-cond.spec.ts`、`zz-probe-toast.spec.ts`，跑完删除，不在 plan 中；日志 `logs/e2eone-spike-base.log`、`e2eone-spike-v2.log`、`e2eone-probe.log`）：

- 改之前：第一次打开时 `body` 的子元素都不变（缺陷 ii）；主树只在弹窗里的另一层 Headless UI 开关之后才 `inert`；建项目的弹窗中表情弹层关上之后，Tab 从弹窗走进后面的侧边栏（29 次 Tab 中都在外面）。
- 改之后：主树的 `body` 子元素从第一次打开起 `inert`、`aria-hidden`；(a) 的面板和列表、(b) 的表情弹层和提示的区域（`role="region"`、`aria-live="polite"`）都不 `inert`、不 `aria-hidden`，能点；弹窗留着时被拒绝的提示照旧显示并在 `aria-live` 的区域里（`announced`）；取消关上，之后没有 `inert`，焦点回到打开它的按钮；表情弹层关上之后 Tab 在建项目的弹窗里转（29 次都在里面）。条件挂载的探针在改之后、加 `mounted` 之前仍看到后面的页面没有隐藏（F1），加了之后隐藏。
- brief 列的其余几种：**嵌套的弹窗**由 S6 核对（设置弹窗上的撤销确认框，2.6）；**导航关上的弹窗**：P4 的归档在 nerve 归档之后跳到项目列表，之后以 `getByRole` 找到侧边栏（树是 `aria-hidden` 时 `getByRole` 找不到它）：弹窗随跳转关上时，Headless UI 撤去 `inert`、`aria-hidden`；**`initialFocus`**：没有调用方传它（`ModalCore` 没有这个 prop），F2；**关上时卸载内容的弹窗**：`Dialog` 在 `open` 为假时照旧卸载面板（不用 `unmount={false}`），与原来的 `Transition.Root` 一样，表单的状态照旧随关上丢弃；**过渡的时长**照旧 300/200 毫秒，`closedWithin`、`transitionsEnded` 等的期限不变，用它们的故事照旧通过。
- 写成故事的：P1（建项目的表情弹层、网络的选择）、P5（添加成员的搜索面板和角色）、W4（邀请的角色）在弹窗里照旧能选，W11、W7、W4 的被拒绝的提示由 `announced` 核对；S6 的嵌套弹窗（设置弹窗上的撤销确认框）。M4–M8 的弹窗里的下拉框（日期、编辑器、工作项的各种下拉框）是同两类 portal，在各 M 对接时逐个核对（交接写明）。
- **浏览器核对之后**（2.17 第 4、5 条）：上面的清扫看的是弹窗里的列表能用、自己不 `inert`，没有看列表开着时后面的页面。Headless UI 的列表默认 `modal`，在弹窗里打开时弹窗不再是最上一层，后面的页面不再 `inert`、`aria-hidden`；量过的三个 `CustomSelect`（建项目的网络、添加成员的角色、自定义日期的弹窗的下拉框）是这样，`CustomSearchSelect`（负责人、成员）和表情选择器原来就不是。`ModalCore` 现在提供 `useInsideModal`，`CustomSelect`、`CustomMenu` 和 M4 的 `DateDropdown` 在弹窗里 `modal={false}`（A11、W4 断言列表开着时 `pageBehindHidden`）；M4–M7 的弹窗里的别的列表照交接读它。`ModalCore` 另在弹窗打开时接上 `keepFocusIn`：弹窗里的控件把焦点丢给 `body` 时（按钮在请求在路上时禁用）焦点给弹窗，控件重新可用时还给它（W7）。Escape 时 Headless UI 先让有焦点的元素失去焦点，再请求关上，除非 `keydown` 的默认已被阻止：弹窗没有 `handleClose` 时（请求在路上，或 Headless UI 不该关它，如邀请的弹窗），`ModalCore` 在 `Dialog` 元素上阻止它，Headless UI 两件都不做，焦点留在原处，等着的还焦点照旧（最后一轮的跟进，2.17 第 4 条，W7、W4）；调用方自己的 `useKeypress` 照旧可以在这个 Escape 上关上弹窗（建项目）。一个 Escape 只由最里层的弹窗决定（第二个跟进），所以能关的弹窗照旧关上，嵌在不能关的弹窗里的也是，焦点回到打开它的控件。上面的表中"打开它的故事"一列不变。

### A.4 缺陷类的清扫

P8 的 web 清扫 W1–W20，按收尾改到的页面和弹窗收窄（brief）；不适用的写明为什么。

- **W1（旧接口回到挂载路径）**：收尾不加请求，也不改取数的路径。S2 的四个角色的请求清单照旧通过；A.7 的每一页由一个 `watchPage` 的故事断言没有旧接口的请求。
- **W2（每个角色的挂载清单）**：侧边栏的工作区菜单（`w2/zz-w2-menu.spec.ts`，跑完删除，不在 plan 中；`w2/before.json`、`after.json`）：五个账户（acme 的管理员即创建者、第二个管理员、成员、访客；solo 的唯一的管理员）各在自己的浏览器中打开工作区的首页，再打开工作区菜单，在 `T0` 和最终原型上各跑一次。首页的挂载清单之前之后相同，五个角色一样（`instance`、`me`、`me/profile`、`me/workspaces/{slug}/preferences`、`workspaces`、`workspaces/{slug}/members`、`workspaces/{slug}/projects?archived=false`、`workspaces/{slug}/states` 和登录的 `auth/refresh`），没有 400 以上的回答，没有发往别处的请求；打开菜单不发任何请求（之前之后都是）。唯一的不同是菜单的项：每个角色都多了"Leave workspace"（之前：工作区、新建工作区、退出；之后：工作区、新建工作区、离开工作区、退出）。W7、W11 的页面版本另以 `watchPage` 断言打开菜单之后没有失败的请求、旧接口和页面错误。**常驻**（Task 3 的修复轮，评审的 M2）：一次性的清单之外，"打开菜单不发请求"由 S2 看住：挂载清单所在的 `e2e/fixtures/mounts.ts` 加 `WORKSPACE_MENU`（空），S2 的四个角色（管理员即唯一的管理员、成员、访客、不是项目成员的成员）各在最后一页打开工作区菜单，断言此后的请求正是它（变异 `T3.15`：打开时再取一次工作区列表）。**切换**（Task 3 的修复轮 2，负责人的 B；一次性的探查 `zz-r2-switch.spec.ts`，不在 plan 中，跑完删除，`$SCRATCH/r2-probe/`）：管理员有 acme（项目 Web、Ops）和 Beta（项目 Docs），在改动之前（`e6c79afc` 的代码）和之后各跑一次，记下每一次切换之后的全部请求（等到 1.5 秒没有请求、再等 3 秒，越过 SWR 两秒的去重，免得重新挂载的重新校验被盖住）。经菜单从 acme 的首页换到 Beta 的首页：`PATCH me/profile`（菜单记下最后打开的工作区），`workspaces/{beta}/members`、`me/workspaces/{beta}/preferences`、`workspaces/{beta}/projects?archived=false`、`workspaces/{beta}/states`（工作区的包装层，在 key 之外）；后退到 acme 的首页：acme 的同样四个。经侧边栏从 Web 的工作项换到 Ops 的（手风琴和标签两种导航各一次）：`projects/{ops}`、`me/projects/{ops}/preferences`、`projects/{ops}/labels`、`projects/{ops}/members`、`projects/{ops}/states` 和 M4 的 `/api/workspaces/{acme}/projects/{ops}/user-properties/`（答 404，M4 的交接第 5 节）；后退到 Web 的：Web 的同样六个。项目设置之间（`moveWithinApp`，P3 的写法）从 Web 的 general 到 Ops 的：Ops 的五个项目的请求和 `timezones`；后退到 Web 的：Web 的五个和 `timezones`。每一次之前之后同一组请求，次数相同，没有新的（只有一次的 404 的回答与请求的先后不同）：工作区的包装层在 key 之外，项目的包装层的请求原来就随项目换了 key。
- **W3（会话切换）**：离开、移出和邀请的删除的跟进（关上确认框、去别处、提示）都在 `followInSession` 的 `done` 里（2.7）；两个 hook 的 vitest 的"换账户之后"的行（`lateSettlings`，每个修改各两行）在 `done` 改法之后照旧通过，W3 的探查（A.2）让它们失败；端到端的会话切换在 P9 的 W3。
- **W4（取数经 `useSessionSWR`）、W5（按权限取数）、W6（一个接一个）、W7（`sessionGuard()`）、W10、W11（状态、标签的顺序）、W15（保留名单）、W16（取数失败）、W19（M6、M7 的取数）**：不适用，收尾不改取数、stores 的写入和保留名单；T7、T9 在 M4–M7 的文件中只加名字或删去 `showTooltip`。
- **W8（落点）**：经菜单离开之后去成员页离开之后去的地方：W11 的访客（没有别的工作区）到新建工作区的页面；唯一的管理员被拒绝时留在原页（W11）。
- **W9（权限 store）**：工作区级的权限判断写明 slug（Task 11 的 19 个文件和修复轮加的没有项目时的设置页；关键词规则 `workspace-address-route` 看住两个参数的写法）；`T11.3`、`T11.4`。
- **W12（`as`、`any`、`!`）**：`castsall.py` 对收尾改到的每个源文件：没有新的 `as`、`any`、`!`；`e2e/fixtures/assert/session.ts:67` 的 `as SessionRow` 是从 `identity.ts` 移来的（Task 14，原来在 `identity.ts:68`）。抑制（`oxlint-disable`、`@ts-expect-error` 等，`suppressions.py`，`logs/a-suppressions.txt`）181 → 181：删除的 `lead.tsx` 和命令面板的 `eslint-disable` 各少一条，项目筛选和快捷键的搜索框的 `autoFocus` 各多一条带理由的（第 3 节第 2、20 条）。
- **W13（删除的代码）**：删去的 6 个文件（`project/form-loader.tsx`、`project/settings/helper.tsx`、`project/dropdowns/filters/lead.tsx`、`@nerve/utils` 的 `permission/role.ts`、`permission/index.ts`，Task 8 的修复轮 1 删去的 `@nerve/ui` 的 `hooks/use-dropdown-key-down.tsx`）、`CustomMenu` 的 `isOpen`、`openOnHover`、`useCaptureForOutsideClick`、侧边栏项目一行的 `Disclosure.Button`、`ROLE`、`getUserRole`、工作区菜单的"sidebar"写法、`isHoveringTrigger`、`actionSectionRef`、`showTooltip`、8 个没有读者、只为 Plane 的英文写的或被一整句代替的键（切换账户的两个半句由 Task 4 删去）：`git grep`（副本中 `grep -r`）没有读者，`make knip` 通过。
- **W14（文案表）**：拒绝的文字只经 `useRefusalMessage`（K7）、问题码只经 `problemCode()`（K6）。
- **组字的判断和选择上的 Enter**（Task 10 的预审，控制者 2026-10-14）：仓库的 JS、TS 文件中只有 `keyboard.ts` 读 `.isComposing`、与 229 比较（`git grep`），关键词规则 `composing-check` 从此看住（M4 的 4 处守卫没有故事走到，由规则发现，`T10.11`）。`CustomSelect` 在 web 中的 20 处调用（`t10-selects.py`）：调用方给按钮的 6 处、它自己的按钮的 14 处。在表单里的：自己的按钮的有创建工作区的规模、项目的表单、创建项目的属性、邀请成员的角色（M3），模块的表单的状态（M6，`modules/form.tsx` 经 `modules/select/status.tsx`），日期筛选的自定义弹窗（`core/filters/date-filter-modal.tsx` 经 `date-filter-select.tsx`，M4）和通知的稍后提醒（M7）；调用方给按钮的有添加项目成员的角色（M3）和 API 令牌表单的有效期（M2，`api-token/modal/form.tsx`）；P5 在前一种、W4 在后一种的按钮上按 Enter，各断言列表打开、一秒之内不发请求（`T10.8`–`T10.10`、`T10.12`）。命令面板的守卫在 Escape 之外也拦 Backspace（S6，`T10.13`）。
- **W17（看得到的不同）**：A.8。
- **W18**：A.2。
- **W20（可空的字段）**：`useRouteWorkspace()` 可以是 `null`，调用它的 10 个文件都处理（`tsc`；页面在没有工作区时不渲染或给 `undefined`）。
- **文档的核对**：Task 15、16 各跑 plan 的 `doclinks.py`：它们改的 23 个文档中每个相对链接都指向存在的文件（本 spec 和 plan 在本提交里，逐 Task 复现时在副本中核对，A.9）。另对收尾在它改的 24 个文档（这 23 个和 Task 9 的 M1 设计）中加的行（`inv/addedpaths.py`，`T0` 到 `T16` 的差异，`amend/docsweep.py`，`logs/a-addedpaths.txt`）：392 行中的相对链接、以仓库顶层目录开头的路径 38 个、简写的 `.ts`、`.tsx` 路径 170 个都找得到，只有 `peek-overviews.tsx`（M3 设计 13.2 和 M7 的交接写它已随"最近"小部件删除）是历史。这些文档原有的行中还有不在的路径（已删去的文件的记录，构建和本地的产物，如 README 的 `config.local.yaml`、前端改动清单的 `keys.generated.ts`），是它们记下的历史，不改；所以 `inv/links.py`、`shortpaths.py` 的整篇核对是原型的清扫，不是 Task 的检查。
- **交接的清扫**（brief）：2.1 的每个结论写明证据（提交、测试、评审的节）；13.2 的五行各链接到一个接收者的 `M3-closeout.md`，每行的每一项在那个文件的某一节（第 4 节的表）；仍在生效的文档中写于之前的将来时的句子：README 的两处"（页面：P9；此前用接口）"、差异清单邀请链接一行的 Phase 说法由 Task 16 改为已发生的说法（2.2），M1 收尾交接的 oxlint 一句照收尾之后的事实（第 3 节第 2 条）。
- **Go 的清扫 19、36、45、46、50**（Task 14 只改测试）：19、36 不适用（没有新的方法或路径）；45：改过的 `jobs` 测试和项目 HTTP 测试的常量各有变异让它们失败（`T14.1`–`T14.5`）；46：`jobs` 的测试的每个等待有期限（`startLimit` 2 秒、`timeout + cancelGrace`、定期任务每两次之间 1 秒）；50：改过的测试的注释与代码逐句核对。
- **注释与代码一致**：每个 Task 新写或改动的注释、JSDoc 与它描述的代码逐句核对；交接和前端改动清单的行与最终的代码核对（Task 15、16）。
- **`CustomMenu` 的调用方**（Task 8 的修复轮 1，评审的 I1 的条件：逐个列出应用中的调用方，它传的 prop，读或控制打开与否，对它的变化；依赖原来私有的 `isOpen` 的在调用方改，或写明理由）。`t8r1-audit.py` 列出修复之前每个 `<CustomMenu>` 的 prop 和那个文件里的 `CustomMenu.*` 子元素：53 个文件各一处（Task 12 之后 52 个），没有调用方读 `isOpen`（它是私有的）。对每一个都一样的，表中不重复：按钮用键盘打开（Enter、空格、上下箭头），上下箭头在项之间移动，Enter、空格选中，选中、Escape 关上菜单，焦点回到按钮，Tab、点外面也关上它（原来键盘打开的菜单不显示）；`menuButtonOnClick` 在打开时调用（原来每次点按钮），`onMenuClose` 在每次关上时调用；点外面时菜单在松开时消失（原来在按下时）；菜单打开时页面的别处 `inert`、不能滚动，照旧（Headless UI 的 `modal`，原来指针打开时也是；浏览器核对之后，在弹窗里的菜单不是 `modal`，由弹窗隐藏后面的页面、锁住滚动，2.17 第 5 条）。别的 M 的文件只改修复逼出的几行（控制者 2026-10-14）：工作项的 4 个快捷操作和草稿的快捷操作只删去 `useCaptureForOutsideClick`（没有它 `tsc` 不过；草稿的那一个由 oxfmt 把余下的 prop 并为一行），收藏的两个只把切换改为打开时设真、关上时设假（各 +1 行：`menuButtonOnClick` 只在打开时调用之后，只留切换的那一行，点按钮关上就不再切回"关上"）；`command-palette.store.ts` 只改 `getIsProjectListOpen` 的一行（`?? false`，侧边栏项目一行的链接读它，Minor 2）。收藏的文件夹原有的 2 条警告不是修复所迫，留着，写进 M7 的交接（A.5）。M3 的页面上的两处另改（控制者 2026-10-14 对报告的裁定）：项目标签栏的菜单没有读者的状态和两条警告删除（web 的上限 300 → 298）；两个成员页表格的排序菜单原来 `customButtonTabIndex={-1}`，删去它，Tab 到达（W7，`T8.35`）。成员筛选的选项不是菜单项，交给 Task 12，它改为弹层（2.9）。指针在这些文件里的行为照旧：打开、点按钮关上、选中一项（它们都有 `closeOnSelect`，收藏的两个除外，它们选中一项也关上了，见表）、点外面关上、`SubMenu` 的位置和打开。

| 调用方（`web/apps/web/` 下） | 传的 prop（修复之前） | `CustomMenu.*` 子元素 | 读或控制打开与否 | 对它的变化（键盘之外） |
|---|---|---|---|---|
| `app/(all)/[workspaceSlug]/(projects)/profile/[userId]/header.tsx` | `maxHeight`、`className`、`placement`、`customButton`、`customButtonClassName`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `app/(all)/[workspaceSlug]/(projects)/profile/[userId]/mobile-header.tsx` | `maxHeight`、`className`、`placement`、`customButton`、`customButtonClassName`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/cycles/(detail)/mobile-header.tsx` | `maxHeight`、`className`、`placement`、`customButton`、`customButtonClassName`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/cycles/(list)/mobile-header.tsx` | `maxHeight`、`className`、`customButton`、`customButtonClassName`、`closeOnSelect`（`placement` 只在一行注释里） | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/modules/(detail)/mobile-header.tsx` | `maxHeight`、`className`、`placement`、`customButton`、`customButtonClassName`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/modules/(list)/mobile-header.tsx` | `maxHeight`、`className`、`customButton`、`customButtonClassName`、`closeOnSelect`（`placement` 只在一行注释里） | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/comments/quick-actions.tsx` | `customButton`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/core/description-versions/dropdown.tsx` | `label`、`noBorder`、`noChevron`、`placement`、`optionsClassName`、`disabled`、`closeOnSelect` | 没有（自己的元素） | 不读 | 只有键盘的（上文） |
| `core/components/cycles/quick-actions.tsx` | `customButton`、`placement`、`closeOnSelect`、`maxHeight`、`buttonClassName` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/inbox/content/inbox-issue-header.tsx` | `customButton`、`customButtonClassName`、`placement` | MenuItem 4 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/inbox/content/inbox-issue-mobile-header.tsx` | `customButton`、`customButtonClassName`、`placement` | MenuItem 7 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/inbox/inbox-filter/sorting/order-by.tsx` | `customButton`、`placement`、`maxHeight`、`closeOnSelect` | MenuItem 2 | 不读 | 只有键盘的（上文） |
| `core/components/inbox/modals/create-modal/issue-properties.tsx` | `customButton`、`placement`、`className`、`customButtonClassName`、`tabIndex` | MenuItem 2 | 不读 | `tabIndex` 给按钮，根不再是停留点（原来根和按钮两个）；按钮里嵌着调用方的 `<button>`（原来如此，M7）；选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/issues/attachment/attachment-list-item.tsx` | `ellipsis`、`closeOnSelect`、`placement`、`disabled` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/issues/issue-detail-widgets/relations/quick-action-button.tsx` | `customButton`、`placement`、`disabled`、`maxHeight`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/issues/issue-detail-widgets/sub-issues/issues-list/list-item.tsx` | `placement`、`ellipsis` | MenuItem 4 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/issues/issue-detail-widgets/sub-issues/quick-action-button.tsx` | `customButton`、`placement`、`disabled`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/issues/issue-detail/links/link-item.tsx` | `ellipsis`、`buttonClassName`、`placement`、`closeOnSelect`、`disabled` | MenuItem 2 | 不读 | 只有键盘的（上文） |
| `core/components/issues/issue-detail/parent/root.tsx` | `ellipsis`、`optionsClassName` | MenuItem 1 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/issues/issue-layouts/calendar/quick-add-issue-actions.tsx` | `placement`、`menuButtonOnClick`、`onMenuClose`、`className`、`customButtonClassName`、`customButton` | MenuItem 2 | `menuButtonOnClick` 只设打开、`onMenuClose` 设关上 | 照旧；键盘打开时也调用；选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/issues/issue-layouts/filters/header/mobile-layout-selection.tsx` | `maxHeight`、`className`、`placement`、`customButton`、`customButtonClassName`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/issues/issue-layouts/kanban/headers/group-by-card.tsx` | `customButton`、`placement` | MenuItem 2 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/issues/issue-layouts/list/headers/group-by-card.tsx` | `customButton` | MenuItem 2 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/issues/issue-layouts/quick-action-dropdowns/all-issue.tsx` | `ellipsis`、`customButton`、`portalElement`、`placement`、`menuItemsClassName`、`maxHeight`、`useCaptureForOutsideClick`、`closeOnSelect` | SubMenu 1、MenuItem 2 | 不读 | 指针的 click 切换的"激活"底色（看板、日历的卡片给的 `customActionButton`）在键盘打开时不显示（M4）；`useCaptureForOutsideClick` 删去（Headless UI 自己在捕获阶段检测点外面）；`SubMenu`：位置和指针的打开照旧；它的触发项键盘点不开（原来也是，M4） |
| `core/components/issues/issue-layouts/quick-action-dropdowns/archived-issue.tsx` | `ellipsis`、`customButton`、`portalElement`、`placement`、`menuItemsClassName`、`maxHeight`、`useCaptureForOutsideClick`、`closeOnSelect` | MenuItem 1 | 不读 | 指针的 click 切换的"激活"底色（看板、日历的卡片给的 `customActionButton`）在键盘打开时不显示（M4）；`useCaptureForOutsideClick` 删去（Headless UI 自己在捕获阶段检测点外面） |
| `core/components/issues/issue-layouts/quick-action-dropdowns/cycle-issue.tsx` | `ellipsis`、`placement`、`customButton`、`portalElement`、`menuItemsClassName`、`maxHeight`、`useCaptureForOutsideClick`、`closeOnSelect` | SubMenu 1、MenuItem 2 | 不读 | 指针的 click 切换的"激活"底色（看板、日历的卡片给的 `customActionButton`）在键盘打开时不显示（M4）；`useCaptureForOutsideClick` 删去（Headless UI 自己在捕获阶段检测点外面）；`SubMenu`：位置和指针的打开照旧；它的触发项键盘点不开（原来也是，M4） |
| `core/components/issues/issue-layouts/quick-action-dropdowns/issue-detail.tsx` | `ellipsis`、`placement`、`customButton`、`portalElement`、`menuItemsClassName`、`maxHeight`、`closeOnSelect` | SubMenu 1、MenuItem 2 | 不读 | `SubMenu`：位置和指针的打开照旧；它的触发项键盘点不开（原来也是，M4） |
| `core/components/issues/issue-layouts/quick-action-dropdowns/module-issue.tsx` | `ellipsis`、`placement`、`customButton`、`portalElement`、`menuItemsClassName`、`maxHeight`、`useCaptureForOutsideClick`、`closeOnSelect` | SubMenu 1、MenuItem 2 | 不读 | 指针的 click 切换的"激活"底色（看板、日历的卡片给的 `customActionButton`）在键盘打开时不显示（M4）；`useCaptureForOutsideClick` 删去（Headless UI 自己在捕获阶段检测点外面）；`SubMenu`：位置和指针的打开照旧；它的触发项键盘点不开（原来也是，M4） |
| `core/components/issues/issue-layouts/quick-action-dropdowns/project-issue.tsx` | `ellipsis`、`placement`、`customButton`、`portalElement`、`menuItemsClassName`、`maxHeight`、`closeOnSelect` | SubMenu 1、MenuItem 2 | 不读 | 指针的 click 切换的"激活"底色（看板、日历的卡片给的 `customActionButton`）在键盘打开时不显示（M4）；`SubMenu`：位置和指针的打开照旧；它的触发项键盘点不开（原来也是，M4） |
| `core/components/issues/issue-layouts/spreadsheet/columns/header-column.tsx` | `customButtonClassName`、`customButtonTabIndex`、`className`、`customButton`、`onMenuClose`、`placement`、`closeOnSelect` | MenuItem 3 | `onMenuClose`（表格给的 `onClose`） | 照旧（每次关上都调用）；`customButtonTabIndex={-1}`：Tab 到不了（原来如此） |
| `core/components/issues/issue-modal/components/default-properties.tsx` | `customButton`、`placement`、`className`、`customButtonClassName`、`tabIndex` | MenuItem 2 | 不读 | `tabIndex` 给按钮，根不再是停留点（原来根和按钮两个）；按钮里嵌着调用方的 `<button>`（原来如此，M4）；选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/issues/relations/issue-list-item.tsx` | `placement`、`ellipsis` | MenuItem 4 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/issues/workspace-draft/quick-action.tsx` | `ellipsis`、`placement`、`menuItemsClassName`、`maxHeight`、`useCaptureForOutsideClick`、`closeOnSelect` | MenuItem 1 | 不读 | `useCaptureForOutsideClick` 删去（Headless UI 自己在捕获阶段检测点外面） |
| `core/components/labels/label-block/label-item-block.tsx` | `ellipsis`、`ariaLabel`、`menuButtonOnClick`、`useCaptureForOutsideClick` | MenuItem 1 | `menuButtonOnClick` 切换 `isMenuActive`（菜单打开时一行显示菜单） | 打开时设真、加 `onMenuClose` 设假；`useCaptureForOutsideClick` 删去；`isMenuActive` 的初值是真（原来如此），修复轮改为假、删去点外面的检测（最终评审的 m3，2.9）；选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/modules/dropdowns/order-by.tsx` | `customButton`、`placement`、`maxHeight`、`closeOnSelect` | MenuItem 3 | 不读 | 只有键盘的（上文） |
| `core/components/modules/quick-actions.tsx` | `customButton`、`placement`、`closeOnSelect`、`buttonClassName` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/navigation/project-actions-menu.tsx` | `customButton`、`className`、`customButtonClassName`、`placement`、`ariaLabel`、`useCaptureForOutsideClick`、`closeOnSelect`、`onMenuClose` | MenuItem 4 | 按钮里的 `span` 的 click 切换 `isMenuActive`，`onMenuClose` 设假；没有读者 | `useCaptureForOutsideClick` 删去；它在 M3 的页面上（项目的标签栏，控制者 2026-10-14），没有读者的 `isMenuActive`、`actionSectionRef`、`span` 的 click 和 `onMenuClose` 删除（2 条警告） |
| `core/components/project/dropdowns/filters/member-list.tsx` | `customButton`、`placement` | 没有（自己的元素） | 不读 | 菜单里是筛选的按钮，不是菜单项：键盘能打开它了，上下箭头却到不了筛选，Tab 关上菜单（原来键盘打不开）；它该是一个弹层（Popover），交给 Task 12：Task 12 起是 `FiltersDropdown` 的弹层，不再是 `CustomMenu` 的调用方（2.9） |
| `core/components/project/dropdowns/order-by.tsx` | `className`、`customButton`、`placement`、`closeOnSelect` | MenuItem 3 | 不读 | 只有键盘的（上文） |
| `core/components/project/member-header-column.tsx` | `customButtonClassName`、`customButtonTabIndex`、`className`、`customButton`、`placement`、`closeOnSelect` | MenuItem 3 | 不读 | `customButtonTabIndex={-1}` 删去：两个成员页表格的排序菜单是 Tab 的停留点，以列为名（看得见的列名），用键盘打开、选择（W7，`T8.35`；原来 Tab 到不了） |
| `core/components/project/settings/member-columns.tsx` | `ellipsis`、`ariaLabel`、`buttonClassName`、`optionsClassName`、`placement` | MenuItem 1 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/views/filters/order-by.tsx` | `customButton`、`placement`、`className`、`maxHeight`、`closeOnSelect` | MenuItem 2 | 不读 | 只有键盘的（上文） |
| `core/components/views/quick-actions.tsx` | `customButton`、`placement`、`closeOnSelect`、`buttonClassName` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/workspace/settings/invitations-list-item.tsx` | `ellipsis`、`ariaLabel`、`placement`、`closeOnSelect` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/workspace/settings/member-columns.tsx` | `ellipsis`、`ariaLabel`、`buttonClassName`、`placement` | MenuItem 1 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/workspace/sidebar/favorites/favorite-folder.tsx` | `customButton`、`menuButtonOnClick`、`className`、`customButtonClassName`、`placement`、`ariaLabel` | MenuItem 2 | `menuButtonOnClick` 切换 `isMenuActive`（菜单打开时显示菜单） | 打开时设真、加 `onMenuClose` 设假（+1 行）；原来点外面关上之后仍是"打开"，下一次点按钮切成"关上"；它原有的 2 条 `no-shadow` 不是修复所迫，留着，写进 M7 的交接；选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/workspace/sidebar/favorites/favorite-items/common/favorite-item-quick-action.tsx` | `customButton`、`menuButtonOnClick`、`className`、`customButtonClassName`、`placement`、`ariaLabel` | MenuItem 1 | `menuButtonOnClick` 经 `onChange` 切换上层的 `isMenuActive` | 打开时 `onChange(true)`、加 `onMenuClose` 时 `onChange(false)`（+1 行）；点外面关上之后不再留着"打开"；选中一项关上菜单（原来选了之后还显示，直到点别处） |
| `core/components/workspace/sidebar/help-section/root.tsx` | `customButton`、`menuButtonOnClick`、`onMenuClose`、`placement`、`maxHeight`、`closeOnSelect`（`customButtonClassName` 只在一行注释里） | MenuItem 2 | `menuButtonOnClick` 只设打开、`onMenuClose` 设关上 | 照旧；键盘打开时也调用。"Keyboard shortcuts"一项原来没有 `onClick`，动作在项里面的另一个按钮上（按钮里有按钮），Enter 只关上菜单：修复轮把 `onClick` 和文字放到项上，里面的按钮删除，键盘选它打开快捷键的列表（S6，变异 `FW.7`） |
| `core/components/workspace/sidebar/projects-list-item.tsx` | `ellipsis`、`buttonClassName`、`menuButtonOnClick`、`className`、`placement`、`ariaLabel`、`useCaptureForOutsideClick`、`closeOnSelect`、`onMenuClose` | MenuItem 4 | `menuButtonOnClick` 切换 `isMenuActive`，`onMenuClose` 设假（菜单打开时一行显示菜单和展开箭头） | 打开时设真（原来点按钮来回切换，键盘打开时不知道）；`useCaptureForOutsideClick` 删去 |
| `core/components/workspace/sidebar/user-menu-root.tsx` | `className`、`customButton`、`menuButtonOnClick`、`onMenuClose`、`placement`、`maxHeight`、`optionsClassName`、`closeOnSelect` | MenuItem 3 | `menuButtonOnClick` 只设打开、`onMenuClose` 设关上 | 照旧；键盘打开时也调用 |
| `core/components/workspace/views/default-view-quick-action.tsx` | `ellipsis`、`placement`、`closeOnSelect`、`buttonClassName` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/workspace/views/quick-action.tsx` | `ellipsis`、`placement`、`closeOnSelect`、`buttonClassName` | MenuItem 1 | 不读 | 只有键盘的（上文） |
| `core/components/workspace/views/view-list-item.tsx` | `ellipsis` | MenuItem 2 | 不读 | 选中一项关上菜单（原来选了之后还显示，直到点别处） |

- **`FiltersDropdown` 的调用方**（Task 12 的预审，控制者 2026-10-14 的条件：逐个列出调用方，它传的 prop，受不受影响，变了什么；别的 M 的文件不改，除非修复逼出一行）。`t12-fd-audit.py` 列出每个 `<FiltersDropdown>` 和它自己的 prop：25 个文件各一处（M3 3、M4 7、M6 8、M7 7），没有调用方传 `disabled`、`tabIndex`。对 15 个不传 `menuButton` 的都一样的（"按钮的变化"）：看得见的按钮就是弹层的按钮，以 `title` 为名，说出是否展开（原来 `aria-expanded` 在包着它的 `div` 上），Escape 关上之后焦点回到它（原来落在 `body` 上），指针点开之后焦点在它上面（Headless UI 在按下时不让浏览器移动焦点，点击时把焦点交给它的按钮；原来那是不能取得焦点的 `div`，焦点留在原处），Tab 走出弹层之后焦点到按钮后面的控件（项目列表上原来跳到页面的第一个控件），宽、窄两种样子不变（2.9 的探针）；传 `menuButton` 的 10 个的按钮原来就是弹层的按钮，不变。对 25 个都一样的（"弹层的变化"）：在离开的过渡中又打开的弹层，Tab 走出时也关上（原来这一次留着，盖在有焦点的控件上）；别的时候 Headless UI 本来就在焦点走出时关上它，进它打开的弹窗时不关（10 个调用方的弹层里有日期的"自定义"，`DateFilterModal`，S7 走项目列表的那一个），照旧。没有一个调用方的文件改动。

| 调用方（`web/apps/web/` 下） | M | 按钮 | 传的 prop（`children` 之外） | 弹层打开的弹窗 | 对它的变化 |
|---|---|---|---|---|---|
| `app/(all)/[workspaceSlug]/(projects)/profile/[userId]/mobile-header.tsx` | M4 | `menuButton` | `title`、`placement`、`menuButton` | 没有 | 弹层的变化（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/cycles/(detail)/header.tsx` | M6 | 默认 | `miniIcon`、`title`、`placement` | 没有 | 按钮的变化（上文）；窄的只有图标的按钮以标题（"Display"）为名（原来没有名字）；弹层的变化（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/cycles/(detail)/mobile-header.tsx` | M6 | `menuButton` | `title`、`placement`、`menuButton` | 没有 | 弹层的变化（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/issues/(list)/mobile-header.tsx` | M4 | `menuButton` | `title`、`placement`、`menuButton` | 没有 | 弹层的变化（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/modules/(detail)/header.tsx` | M6 | 默认 | `miniIcon`、`title`、`placement` | 没有 | 按钮的变化（上文）；窄的只有图标的按钮以标题（"Display"）为名（原来没有名字）；弹层的变化（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/modules/(detail)/mobile-header.tsx` | M6 | `menuButton` | `title`、`placement`、`menuButton` | 没有 | 弹层的变化（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(detail)/[viewId]/header.tsx` | M7 | 默认 | `title`、`placement` | 没有 | 按钮的变化（上文）；弹层的变化（上文） |
| `app/(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/views/(list)/mobile-header.tsx` | M7 | `menuButton` | `icon`、`title`、`placement`、`menuButton`、`isFiltersApplied` | 创建日期的"自定义" | 弹层的变化（上文） |
| `app/(all)/[workspaceSlug]/(projects)/workspace-views/header.tsx` | M7 | 默认 | `title`、`placement` | 没有 | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/cycles/archived-cycles/header.tsx` | M6 | 默认 | `icon`、`title`、`placement`、`isFiltersApplied` | 开始、结束日期的"自定义" | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/cycles/cycles-view-header.tsx` | M6 | 默认 | `icon`、`title`、`placement`、`isFiltersApplied` | 开始、结束日期的"自定义" | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/inbox/inbox-filter/root.tsx` | M7 | `menuButton` | `title`（空）、`placement`、`menuButton` | 日期的"自定义" | 弹层的变化（上文） |
| `core/components/issues/archived-issues-header.tsx` | M4 | 默认 | `title`、`placement` | 没有 | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/issues/filters.tsx` | M4 | 默认 | `miniIcon`、`title`、`placement` | 没有 | 按钮的变化（上文）；窄的只有图标的按钮以标题（"Display"）为名（原来没有名字）；弹层的变化（上文） |
| `core/components/issues/issue-detail-widgets/sub-issues/display-filters.tsx` | M4 | `menuButton` | `placement`、`menuButton` | 没有 | 弹层的变化（上文） |
| `core/components/issues/issue-detail-widgets/sub-issues/filters.tsx` | M4 | `menuButton` | `placement`、`menuButton` | 开始、截止日期的"自定义" | 弹层的变化（上文） |
| `core/components/modules/archived-modules/header.tsx` | M6 | 默认 | `icon`、`title`、`placement`、`isFiltersApplied` | 开始、目标日期的"自定义" | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/modules/module-view-header.tsx` | M6 | 默认 | `icon`、`title`、`placement`、`isFiltersApplied` | 开始、目标日期的"自定义" | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/profile/profile-issues-filter.tsx` | M4 | 默认 | `title`、`placement` | 没有 | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/project/dropdowns/filters/member-list.tsx` | M3 | `menuButton` | `placement`、`menuButton` | 没有 | Task 12 新的调用方（2.9，原来是 `CustomMenu`）；弹层的变化（上文）；P5、S7 |
| `core/components/project/filters.tsx` | M3 | 默认（`menuButton` 是 `filterMenuButton` 或 `null`，唯一的调用方 `project/header.tsx` 不传 `filterMenuButton`） | `icon`、`title`、`placement`、`menuButton`、`isFiltersApplied` | 创建日期的"自定义" | 按钮的变化（上文）；弹层的变化（上文）；S7 |
| `core/components/projects/mobile-header.tsx` | M3 | `menuButton` | `icon`、`title`、`placement`、`menuButton`、`isFiltersApplied` | 创建日期的"自定义" | 弹层的变化（上文） |
| `core/components/views/form.tsx` | M7 | 默认 | `title` | 没有（它在视图的弹窗里） | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/views/view-list-header.tsx` | M7 | 默认 | `icon`、`title`、`placement`、`isFiltersApplied` | 创建日期的"自定义" | 按钮的变化（上文）；弹层的变化（上文） |
| `core/components/workspace/views/form.tsx` | M7 | 默认 | `title` | 没有（它在视图的弹窗里） | 按钮的变化（上文）；弹层的变化（上文） |

### A.5 文件的大小、Plane 文件的变长、oxlint 和死成员

- **文件的行数**（约 400 行；`sizes.py`，`logs/a-sizes.txt`）：收尾写的文件中最长的是 `s7-chinese.spec.ts` 318 行、`s6-dialogs.spec.ts` 132 行、`e2e/fixtures/dialogs.ts` 163 → 206 行、`assert/session.ts` 162 行；`assert/identity.ts` 485 → 321 行。超过约 400 行的：`p5-project-members.spec.ts` 392 → 411 行（Task 8 的一行的菜单和修复轮 1 的键盘选择、Task 10 加的 Enter 一段，在约 400 上下）；`p1-create-project.spec.ts` 396 → 415 行（Task 5、8 的找卡片，Task 13 的功能开关的名字和没有项目时的设置页：成员看得到建项目，访客看不到，在约 400 上下，照旧一个文件）；`p3-project-settings.spec.ts` 398 → 449 行之后在 Task 13 的修复轮 1 照 P6、P7 拆开：API 的测试留在原文件（136 行），页面的四个测试移到新的 `p3-project-settings-page.spec.ts`（330 行），测试原样移动，各文件只导入自己读的；原来就超过的 `tools/keywords.json` 2,390 → 2,662 行、两种语言的 `common.json` 528 → 542 行、生成的文件和 `project.yaml`（行数不变）；Plane 的 `workspace/sidebar/projects-list-item.tsx` 452 → 430 行，`@nerve/ui` 的 `dropdowns/custom-menu.tsx` 492 → 420 行（Task 8 的修复轮 1）。

  收尾的头上（最终评审的修复轮和它的两个后续轮之后，`wc -l`）：`p5-project-members.spec.ts` 到修复轮之前是 459 行（各 Task 的修复轮加的检查），修复轮照 P3、P6、P7 把它拆开：API 的测试留在原文件（194 行），页面的测试移到新的 `p5-project-members-page.spec.ts`（295 行），测试原样移动，各文件只导入自己读的（最终评审的 A9）。`s7-chinese.spec.ts` 到后续第二轮之前是 438 行（修复轮之前 362，修复轮加中文页面上 `CustomSearchSelect` 的文字、五个搜索框的焦点、项目列表的搜索的停留点和清除按钮、项目列表标题的按钮，到 415；后续一轮加工作区菜单的标题、自定义日期的弹窗和邀请的忙时的按钮），后续第二轮照 P3、P5、P6、P7 把它拆开（第二次再评审的 m5，2.13）：工作区的页面、新手引导和邀请的 3 个测试留在原文件（151 行），项目的页面和筛选的 2 个移到新的 `s7-chinese-project.spec.ts`（266 行，含后续第二轮加的自定义日期的下拉框的选项），两半共用的 `speakChinese`、`chineseAdmin`、`cancel` 移到新的 `e2e/fixtures/chinese.ts`（43 行）。在约 400 上下、照旧一个文件的：`p1-create-project.spec.ts` 423 行（修复轮之前 415，修复轮加建项目的弹窗的名字）；`p3-project-settings-page.spec.ts` 331 行、`p3-project-settings.spec.ts` 136 行、`p7-labels-page.spec.ts` 328 行、`s6-dialogs.spec.ts` 153 行；原来就超过的 `tools/keywords.json` 2,670 行、两种语言的 `common.json` 549 行（后续一轮加自定义日期的弹窗的 8 行）。浏览器核对之后的修复（2.17）：`p1-create-project.spec.ts` 423 → 429 行、`p3-project-settings-page.spec.ts` 331 → 352 行、`s7-chinese-project.spec.ts` 266 → 270 行、`e2e/fixtures/dialogs.ts` 206 → 215 行；`w1-create-workspace.spec.ts` 400 行、`a11-api-tokens.spec.ts` 398 行，在约 400 上下，照旧一个文件；新文件都短（`keep-focus.ts` 51 行和它的测试 93 行，`field-button.ts` 28 行，`common-attributes.test.tsx` 106 行，`user-greetings.test.tsx` 59 行）。跟进一轮：`p1-create-project.spec.ts` 429 → 441 行（两段取得焦点的那一刻的记录），在约 400 上下，照旧一个文件（S7 在 438 行时拆开过，跟进一轮没有拆，留给再评审）；`w1-create-workspace.spec.ts` 400 → 406 行，`w4-invite-members.spec.ts` 346 → 375 行，`a7-change-password.spec.ts` 119 → 128 行，`a2-sign-up-refused.spec.ts` 137 → 145 行，`e2e/fixtures/browser.ts` 171 → 202 行；新文件 `refused-focus.ts` 36 行和它的测试 158 行；`field-button.ts` 28 → 15 行，`common-attributes.test.tsx` 106 → 136 行。第二个跟进一轮：`p1-create-project.spec.ts` 441 行照 P3、P5、P6、P7 拆开（再评审的裁定 8，2.17 第 11 条）：API 的测试和它的辅助函数留在原文件（183 行），三个页面测试和 `EMOJIBASE` 移到新的 `p1-create-project-page.spec.ts`（270 行，含本轮加的回答之后的焦点的检查）；`w1-create-workspace.spec.ts` 406 → 420 行（新手引导的邀请、新建工作区两处 m1），照裁定 8 照旧一个文件；`a11-api-tokens.spec.ts` 398 → 403 行、`w3-workspace-settings.spec.ts` 394 → 399 行，在约 400 上下；原来就超过的 `e2e/fixtures/api.ts` 404 → 423 行（`changeProjectPreferences`）；`w4-invite-members.spec.ts` 375 → 386 行、`s7-chinese-project.spec.ts` 270 → 304 行、`s7-chinese.spec.ts` 151 → 159 行、`p3-project-settings-page.spec.ts` 352 → 361 行、`w8-navigation-preferences.spec.ts` 176 → 180 行、`a8-update-me.spec.ts` 147 → 150 行、`a10-onboarding-profile.spec.ts` 182 → 186 行；`keep-focus.ts` 51 → 56 行和它的测试 93 → 118 行。第三个跟进一轮：原来就超过的 `e2e/fixtures/api.ts` 423 行不变（`changeProjectPreferences` 换成 P8 报出回答的写法，P8 自己的 `change` 删去）；`p6-states-page.spec.ts` 317 → 334 行、`p3-project-settings-page.spec.ts` 361 → 370 行、`a2-sign-up-refused.spec.ts` 145 → 163 行、`w8-navigation-preferences.spec.ts` 180 → 192 行、`s7-chinese-project.spec.ts` 304 → 305 行、`p8-project-preferences.spec.ts` 349 → 343 行；产品的四个文件：项目导航的弹窗 168 → 163 行、自定义范围的弹窗 125 → 128 行、登录表单 303 → 307 行、状态的表单 163 行不变。最后一轮：`w7-member-management.spec.ts` 390 → 393 行、`w4-invite-members.spec.ts` 386 → 390 行，在约 400 上下，照旧一个文件；`p3-project-settings-page.spec.ts` 370 → 376 行、`w8-navigation-preferences.spec.ts` 192 → 194 行、`a2-sign-up-refused.spec.ts` 163 → 165 行；`keep-focus.ts` 56 → 71 行（说明写出三种情形）和它的测试 118 → 148 行。最后一轮的跟进：`keep-focus.ts` 71 → 56 行（回到 `7f16d26f` 的）和它的测试 148 → 127 行，`modal-core.tsx` 123 → 127 行，新文件 `modal-core.test.tsx` 128 行。最后一轮的第二个跟进：`modal-core.tsx` 127 → 140 行（认领的 `WeakSet` 和它的说明，处理的说明写出阻止的和照旧能关的）和它的测试 128 → 151 行（嵌套的一行）；`w4-invite-members.spec.ts` 390 行、`w7-member-management.spec.ts` 393 行不变（只改注释的措辞）。最后一轮的第三个跟进：`modal-core.tsx` 140 → 143 行（`handleClose` 的说明从一行写成三行）和它的测试 151 → 175 行（弹层的一行和 `createPortal` 的导入）。浏览器核对的修复轮（`b100d99d`）另改到的两个原来就超过或接近的文件：`p5-project-members-page.spec.ts` 295 → 300 行（C12-1：唯一的管理员被拒绝时核对拒绝的全文），`@nerve/ui` 的 `dropdowns/custom-menu.tsx` 420 → 424 行（读 `useInsideModal`，C11-4）。
- **变长的 Plane 文件**（brief：只为使用方改到的不变长；`planegrow.py`，`logs/a-planegrow.txt`）：98 个变长（Task 7 的预审修复加的 2 个在内）。74 个是收尾的对象（行为改在它们里面：弹窗、离开的入口、文案、名字和键盘、地址、组字的守卫、层叠），例如 `delete-label-modal.tsx` 57 → 63、`mark-as-default.tsx` 46 → 54、项目的筛选（Task 12）。收尾的头上（最终评审的修复轮之后；`T0` 的提交 `fb5490c5` 到头的 `git diff --name-status`，`T0` 的快照里有 Plane 的版权头的 TS 文件，`fw/planegrow_branch.py`）：改到 196 个 Plane 文件，113 个变长、41 个不变、42 个变短。变长的 113 个中 90 个是收尾的对象（各 Task 的修复轮、最终评审的修复轮和它的后续一轮改的行为在内，如项目列表的搜索 `project/search-projects.tsx`，后续一轮的自定义日期的弹窗 `core/filters/date-filter-modal.tsx` 139 → 143 和它的下拉框 `date-filter-select.tsx` 67 → 69）；21 个只为名字（下表的 24 个中，设置页的手机菜单（2.6）、应用侧边栏的展开按钮（2.9）和个人设置的弹窗（修复轮给它只给读屏的标题，2.5）之后都是收尾的对象）；2 个只为 `CustomMenu`（收藏的文件夹和一项，下文）。浏览器核对之后的修复（2.17，`fw/bc-planegrow.txt`）之后：改到 205 个 Plane 文件，128 个变长、35 个不变、42 个变短；多变长的 15 个和原来就变长、本轮又改的都是本轮的对象，行为改在它们里面（表单的提示和焦点、propel 的菜单、`@nerve/ui` 的选择和 `ModalCore`、M4 的 `DateDropdown` 的一行，裁定点名它），例如新手引导的工作区一步 198 → 234、`modal-core.tsx` 79 → 123、`create-workspace-form.tsx` 156 → 174（都从 `T0` 算起）；没有只为使用方改到而变长的。跟进一轮之后（`fw/fu-planegrow.txt`）：改到 208 个 Plane 文件，131 个变长、36 个不变、41 个变短。多改到、变长的 3 个是 F1 的对象（表单的元素交给 `useRefusedFocus`）：`projects/create/root.tsx` 86 → 91、新手引导的邀请一步 89 → 90、成员页的邀请弹窗 64 → 66；别的在本轮变长或变短的都在原来的对象里（如邀请的一行 `invite-modal/fields.tsx` 127 → 137，F2；`api-token/modal/form.tsx` 255 → 250、登录表单 310 → 303）。第二个跟进一轮之后（`fw/f2-planegrow.txt`）：改到 208 个 Plane 文件，132 个变长、36 个不变、40 个变短。多变长的一个是 I1 的对象：项目导航的弹窗 `navigation/project-navigation-dialog.tsx` 161 → 168（跟进一轮之后 157；数量的 `Field`、`FieldControl`、`FieldError`），从变短的移到变长的。第三个跟进一轮之后（`fw/fu3-planegrow.txt`）：同样是改到 208 个 Plane 文件，132 个变长、36 个不变、40 个变短；本轮改的四个原来就变长，都是本轮的对象（一种规则）：项目导航的弹窗 161 → 163（第二个跟进一轮之后 168）、自定义范围的弹窗 `automation/select-month-modal.tsx` 112 → 128（125）、登录表单 `auth-forms/password.tsx` 287 → 307（303）、状态的表单 `project-states/create-update/form.tsx` 143 → 163（不变）。最后一轮没有改到 Plane 的文件（`keep-focus.ts` 是收尾新建的，五个故事是 nerve 的），这些数不变。最后一轮的跟进改到 `modal-core.tsx`，它原来就变长，是本轮的对象（Escape 的处理移到 `Dialog` 元素上）：从 `T0` 算起 79 → 127（最后一轮之后 123）；改到 208 个 Plane 文件、132 个变长、36 个不变、40 个变短，不变（`fw/f5-planegrow.txt`）。第二个跟进又只改到 `modal-core.tsx`（最里层的弹窗认领 Escape）：从 `T0` 算起 79 → 140（跟进之后 127）；别的数不变（`fw/f6-planegrow.txt`，与 `fw/f5-planegrow.txt` 只差这一行）。第三个跟进又只改到 `modal-core.tsx`（`handleClose` 的说明）：从 `T0` 算起 79 → 143（第二个跟进之后 140）；别的数不变（`fw/f7-planegrow.txt`，与 `fw/f6-planegrow.txt` 只差这一行）。

  **写明的例外**（第 3 节第 1 条，控制者 2026-10-13 裁定，2026-10-14 加 `EmojiPicker`）：propel 的 `IconButton` 的名字和 `EmojiPicker` 的 `ariaLabel` 在根上必传，`tsc` 让每个调用方给名字，27 个 Plane 文件只为此改到（Task 7，2 个在它的预审修复中）：24 个变长、共 +88 行，3 个不变长。理由：名字是这些按钮自己的行为（读屏原来读不到它们），在共用组件的根上改一次，新加的没有名字的 `IconButton` 由 `tsc` 拦住；在每个 M 各补一遍是同一个规则的几份实现。允许的改动：名字（`aria-label`；评论和工作项的回应另传 `addReactionLabel`，评论卡片的 `EmojiReactionButton` 收 `aria-label`；视图的表单和编辑器的标注块给 `EmojiPicker` 传 `ariaLabel`，标注块的是英文的字面量，`@nerve/editor` 不依赖 i18n）、`useTranslation` 的导入、取 `t` 的一行和 oxfmt 对那个元素的重排；预检逐个文件核对过 25 个，预审修复的 2 个各只加 `ariaLabel` 一行，没有别的改动。应用侧边栏的展开按钮原来记在收尾的对象里，预检指出它也只为名字改到，记在这里：

| M | 文件（行数：之前 → 之后） |
|---|---|
| M2、设置 | `settings/profile/modal.tsx` 59 → 67（修复轮的弹窗的名字另加两行，到 69，那是收尾的对象，2.5）；`settings/mobile/nav.tsx` 55 → 56（名字；Task 2 的层级另加一行注释，到 57，那是收尾的对象，2.6） |
| 共用 | 应用侧边栏的展开按钮 `sidebar/sidebar-toggle-button.tsx` 28 → 31（Task 8 的修复轮 1 把焦点的交接放进它，它随之是收尾的对象，31 → 37，2.9） |
| M4 | `comments/card/display.tsx` 179 → 186、`comments/comment-reaction.tsx` 91 → 94、`comments/quick-actions.tsx` 101 → 106、`core/description-versions/modal.tsx` 186 → 193、`issue-activity/sort-root.tsx` 22 → 31、`issue-detail-quick-actions.tsx` 165 → 171、`reactions/issue.tsx` 145 → 148、`quick-action-dropdowns/issue-detail.tsx` 338 → 342、`peek-overview/header.tsx` 238 → 244、`rich-filters/filters-toggle.tsx` 90 → 93、编辑器标注块的图标按钮 `web/packages/editor/src/extensions/callout/logo-selector.tsx` 104 → 105；不变长：`issue-activity/activity-filter.tsx` 67 → 67 |
| M6 | 迭代的页头 252 → 253、模块的页头 246 → 249、`cycles-view-header.tsx` 132 → 133、`cycles/quick-actions.tsx` 182 → 184、`module-view-header.tsx` 193 → 194、`modules/quick-actions.tsx` 173 → 177 |
| M7 | `views/form.tsx` 308 → 309、`views/quick-actions.tsx` 132 → 136、`views/view-list-header.tsx` 124 → 127、通知的页头选项 86 → 88；不变长：通知的筛选菜单 `workspace-notifications/sidebar/filters/menu/root.tsx` 43 → 43、页头选项的一项 `…/header/options/menu-option/root.tsx` 93 → 93 |

  Task 8 的修复轮 1 只为 `CustomMenu` 改到的别的 M 的文件（附录 A.4）：工作项的 4 个快捷操作各少一行，草稿的快捷操作 69 → 62，`command-palette.store.ts` 209 → 209；收藏的文件夹 299 → 300、收藏的一项 56 → 57 变长（加 `onMenuClose` 的一行），照第 3 节第 1 条的写法写明为例外：差异只是修复逼出的那一行。M3 的项目标签栏的菜单 98 → 87、成员表格的表头 128 → 127 变短（收尾的对象）。

  只为 `showTooltip`（Task 9）改到的 9 个文件都变短或不变（Task 9 改到的 Plane 文件中变长的是主题切换 91 → 92，它是 K7 的对象，和创建令牌的弹窗 115 → 120，生成之后它把焦点移到令牌，预审的裁定；令牌的那一块 77 → 65 变短）。
- **oxlint**（`oxsnapfiles.py`，`logs/ox-final-amend.txt`）：上限 web 303 → 292（Task 2 快捷键的两条：`tabindex-no-positive` 改掉、`no-autofocus` 写明理由；Task 8 侧边栏的 `exhaustive-deps`和修复轮 1 项目标签栏的菜单的两条（可点击的 `span`）；Task 11 项目页的根的 2 条 `exhaustive-deps`；Task 12 两个筛选文件的 3 条；最终评审的修复轮的后续一轮：自定义日期的下拉框的 `no-array-index-key`）、`@nerve/ui` 15 → 12（Task 1 `AlertModalCore` 的 `tabindex-no-positive`；Task 8 的修复轮 1 删除 `use-dropdown-key-down`，带走它的 2 条）、`@nerve/propel` 11 → 10（Task 7 表情回应的 `no-array-index-key`），各等于条数。收尾改到的文件中仍有警告的 6 个，照第 3 节第 2 条的裁定由 Task 15 写进接收者的交接：

| 文件 | 改它的 Task | 条数 | 规则 | 交给 |
|---|---|---|---|---|
| `navigation/top-nav-power-k.tsx` | 4（手改，只改搜索的占位） | 4 | `exhaustive-deps` 2、`click-events-have-key-events`、`prefer-tag-over-role` | M8 第 4 节（与页头的帮助菜单、账户菜单一起改） |
| `core/description-versions/modal.tsx` | 7（名字） | 1 | `tabindex-no-positive` | M4 第 8 节 |
| `issue-activity/activity-filter.tsx` | 7（名字） | 2 | `click-events-have-key-events`、`no-static-element-interactions` | M4 第 8 节 |
| `modules/module-card-item.tsx` | 9（`showTooltip`） | 5 | `consistent-function-scoping`、可点击的 `div` 4 | M6 第 4 节（P11 已交） |
| 通知的 `filters/menu/root.tsx` | 7（名字） | 1 | `no-map-spread` | M7 第 4 节 |
| `workspace/sidebar/favorites/favorite-folder.tsx` | 8（修复轮 1，`CustomMenu` 的打开、关上） | 2 | `no-shadow` 2 | M7 第 4 节（控制者 2026-10-14） |

- **死成员和死 prop**（M1 收尾计划附录 A 的 `deadsym.mjs`、`domains.mjs`，`dead/run.sh`，副本经 `fakegit` 列出文件）：`deadsym`（修订之后重跑，`dead/run2.py`，`dead/a-final.*`）：死的 prop 362 → 368、成员 975 → 987、导出 2 → 2（修订多的一行是 `switch-account-modal.test.tsx` 的替身的 `children`，它在测试里，不在 M3 的行中）（之前的数是 P11 修复轮之后的，P11 spec 附录 A.9）。`--rows M3` 218 → 225（`inv/deadcmp.py`，`dead/final.m3` 对 P11 的）：产品代码的 54 行和按路径误归的 41 行与 P11 附录 A.9 的逐行相同（收尾没有加也没有删）；测试文件中的行 123 → 130，新的 7 行是新测试的列和替身的 props（`delete.test.tsx` 的 `label`，`card.test.tsx` 的 `children`、`label`，`project-dialog-texts.test.tsx` 的 `buttons`、`dialog`、`open`、`sentences`），测试自己读它们。Task 15 在收尾的最后一个代码 Task（Task 14 的修复轮 1，`d7d060df`）之后在 worktree 中重跑：死的 prop 362、成员 989、导出 2；`--rows M3` 221 行，产品代码和误归的 95 行与上面的逐行相同；测试文件中的行 126：Task 12 的修复轮 1 把 `delete.test.tsx`、`card.test.tsx` 各自的 tooltip 替身合成 `fake-controls.ts` 的一个，两个替身的 `label`、`children` 四行随之没有（`delete.test.tsx` 的 `children` 是 P11 就有的一行），新测试的行剩 `project-dialog-texts.test.tsx` 中 `it.each` 的四列。收尾的头上（最终评审的修复轮和它的后续一轮之后，副本 `closeout-mut/fw2`，`dead/f2-head.*`）：死的 prop 361、成员 988、导出 2（修复轮删去 `switch-account-modal.test.tsx` 的替身的 `children`，prop 少 1；修复轮那张能不能建项目的表加了 3 个成员，后续一轮让它读 `IDENTITIES`，又没有了；后续一轮删去 `invite-modal.test.tsx` 的替身，它的 `children` 少 1）；`--rows M3` 220 行，比 Task 15 的 221 行只少 `invite-modal.test.tsx` 的那一行，产品代码和误归的 95 行逐行相同。浏览器核对之后的修复（2.17；修改之后的第 2 个提交的副本 `closeout-mut/bc2`，`dead/bc-head.*`，`fw/bcdead.py` 不计行号对比）：死的 prop 359、成员 993、导出 2。prop 少 2：propel 菜单的 `ariaLabel`、`MenuItem` 的 `onClick` 现在有调用方（"更多"菜单）。成员多 5：少的 3 个是 `fake-controls.ts` 的菜单替身原来的 `children`、`preventDefault`、`stopPropagation`；多的 8 个是 `form-refusal.ts` 的 `UnderField` 选项的 `shouldFocus`（交给 react-hook-form 的 `setError`，它读）、菜单替身新的 `render`，和新测试的替身与列（`common-attributes.test.tsx` 的 `ResizeObserver` 替身的 `observe`、`unobserve`、`disconnect`，Base UI 在运行时读它们；`user-greetings.test.tsx` 的 `greeting`、`line`；"更多"菜单测试的 `to`）。`--rows M3` 223 行：多的 3 行是 `ResizeObserver` 替身的三个成员，`use-create-workspace.test.ts` 的三行只换了行号，产品代码和误归的 95 行逐行相同。跟进一轮（修改之后的第 1 个提交的副本 `closeout-mut/bc3b`，`dead/fu-head.*`，`fw/fudead.py`）：死的 prop 359、成员 1,000、导出 2。成员多 7：少 `form-refusal.ts` 的 `UnderField` 选项的 `shouldFocus`（删去）；多的 8 个是新测试的记录的列（`common-attributes.test.tsx` 的 `invalid`、`description`，类型和对象各一行；`refused-focus.test.tsx` 的 `invalid`、`description` 和表单的值 `first`、`second`），测试自己读它们。`--rows M3` 227 行：多的 4 行是 `common-attributes.test.tsx` 的那 4 行，产品代码和误归的 95 行逐行相同。第二个跟进一轮（第 1 个提交的副本 `closeout-mut/bc4`，复原之后，`dead/fu2-head.*`，`fw/f2dead.py`）：死的 prop 359、成员 1,000、导出 2，`--rows M3` 227 行；不计行号与跟进一轮的逐行相同，没有少的也没有多的。第三个跟进一轮（第 1 个提交的副本 `closeout-mut/bc5`，复原之后，`dead/fu3-head.*`，`fw/f3dead.py`）：死的 prop 359、成员 1,000、导出 2，`--rows M3` 227 行；不计行号与第二个跟进一轮的逐行相同，没有少的也没有多的。最后一轮（第 1 个提交 `c88bf7d9` 的副本 `closeout-mut/bc6`，复原之后，`dead/fin-head.*`，`fw/f4dead.py`）：死的 prop 359、成员 1,000、导出 2，`--rows M3` 227 行；不计行号与第三个跟进一轮的逐行相同，没有少的也没有多的。最后一轮的跟进（第 1 个提交 `0c86665a` 的副本 `closeout-mut/bc7`，复原之后，`dead/fu4-head.*`，`fw/f5dead.py`）：死的 prop 359、成员 1,000、导出 2，`--rows M3` 227 行；不计行号与最后一轮的逐行相同，没有少的也没有多的。最后一轮的第二个跟进（第 1 个提交 `8345c2d5` 的副本 `closeout-mut/bc8`，复原之后，`dead/fu5-head.*`，`fw/f6dead.py`）：死的 prop 359、成员 1,000、导出 2，`--rows M3` 227 行；不计行号与跟进的逐行相同，没有少的也没有多的。第三个跟进只加一行测试、改一段注释，没有重跑，沿用第二个跟进的（`final-gates/deadsym-domains.txt`）。

### A.6 规模：7.11 的估计与实际

**怎样量**（M2 收尾附录 B 的数法）：`f8cb7c2`（M3 开始）到 `49190525`（P11 的合并），`git diff --numstat --find-renames` 和 `--name-status` 在 worktree 中各一次（`$M3TMP/closeout-tools/measure/numstat.tsv`、`namestatus.tsv`），`f8cb7c2` 的 `git archive` 解开到 `measure/m3start/`；`measure/measure.py`：删掉的文件全算"删除"，新文件全算"新增"，改动的文件取 `min(+, −)` 为"重写"，其余为删除和新增；生成的文件、语言文件和包的清单另列；web 的文件按 7.11 的文件组归类（脚本里写明每组的路径规则）。收尾自己的改动另量（`inv/closeoutsize.py`，`T0` 到 `T16`）。

**前端**（`web/`，不含生成的文件、语言文件和清单）：

| 文件组 | 7.11 的行 | 文件 | 删除 | 重写 | 新增 | 净 | 7.11 估计的删除 / 重写 / 新增 |
|---|---|---|---|---|---|---|---|
| services | 695 | 13 | 567 | 10 | 256 | −311 | 600 / – / 350 |
| stores | 3,415 | 17 | 1,121 | 1,130 | 198 | −923 | 1,700 / 400 / 700 |
| store 的 hooks | 102 | 0 | 0 | 0 | 0 | 0 | 20 / 40 / – |
| wrappers | 371 | 2 | 189 | 56 | 0 | −189 | 80 / 150 / – |
| 顶层页面 | 475 | 4 | 242 | 95 | 53 | −189 | 250 / 150 / 50 |
| 设置页的路由 | 1,737 | 13 | 45 | 80 | 46 | +1 | 100 / 300 / – |
| 项目列表和归档的路由 | 142 | 0 | 0 | 0 | 0 | 0 | – / 50 / – |
| 工作区的组件 | 5,838 | 32 | 641 | 376 | 608 | −33 | 450 / 900 / 100 |
| 项目的组件 | 5,639 | 38 | 692 | 510 | 471 | −221 | 350 / 1,000 / 100 |
| 状态、标签的组件 | 2,243 | 21 | 349 | 474 | 152 | −197 | 50 / 500 / – |
| 设置的组件 | 482 | 7 | 35 | 98 | 7 | −28 | – / 100 / – |
| 新手引导的两步 | 911 | 6 | 610 | 73 | 49 | −561 | 300 / 200 / 50 |
| 成员、项目下拉框 | 865 | 7 | 245 | 149 | 11 | −234 | – / 200 / – |
| 类型 | 319 | 3 | 187 | 2 | 0 | −187 | 250 / – / – |
| 常量 | 251 | 1 | 50 | 2 | 0 | −50 | 60 / – / – |
| **组内小计** | 23,485 | **164** | **4,973** | **3,055** | **1,851** | **−3,122** | 约 4,200 / 4,000 / 1,350 |
| 组外 | – | 288 | 7,508 | 1,420 | 1,602 | −5,906 | 400 / 700 / 150 |
| 测试（vitest） | – | 117 | 12 | 47 | 12,197 | +12,185 | 新增 3,000 |
| **合计** | | **569** | **12,493** | **4,522** | **15,650** | **+3,157** | 约 4,600 / 4,700 / 1,500 + 测试 3,000 |
| 另列：生成的 `schema.gen.ts` | | 1 | 0 | 360 | 2,360 | +2,360 | 约 2,500 |
| 另列：语言文件 | | 20 | 150 | 66 | 162 | +12 | |
| 另列：包的清单 | | 6 | 0 | 5 | 6 | +6 | |

- 组外的 288 个文件中 59 个是删去的图片（`app/assets/cover-images` 58 个、`empty-state` 1 个，−4,622 行是 SVG 的文本行；预设的封面随 M5 的封面上传加回，M3 设计 13.2），其余是跟随类型和 store 的使用方、`promise(always-return)` 的清零、首页"最近"的删除、`@nerve/ui` 的下拉框、新的 `lib/`（`reconciled.ts`、`in-session.ts`、`form-refusal.ts`、`error-messages.ts`）和 `auth-layout`。
- 改到的文件 569 个，7.11 估约 380（330–430）：组内 164 个（估约 175），组外 288 个（估约 180，多出的是封面图片和 M1 收尾交接的清理），测试 117 个（估约 25）。
- **测试**是新增的大头（12,197 行，估 3,000，约 4 倍）：P8a–P11 的 hook 和 store 的测试按会话、权限和拒绝逐行写（`lateSettlings` 等），每个修改一张表。

**后端**：

| 项 | 7.11 的估计 | 实际 |
|---|---|---|
| 生产代码（不含生成的代码） | 约 12,000 行（10,000–15,400） | 170 个文件，+12,002 / −476，净 11,526 行：`project` 5,657、`workspace` 4,561、`identity` +422 / −218、`access` 364、`bootstrap` +293 / −44、`httpserver` +258 / −189、`shared` 191、`postgres` 177、`cmd` 76 |
| 测试 | 约 24,000 行（20,000–31,000） | 253 个文件，+43,271 / −422，净 42,849 行（1.8 倍；权限矩阵和交错测试） |
| 手写的 SQL | 约 1,500 行（查询约 1,200，迁移约 300） | 1,200 行（查询 896，迁移 304；授权 3） |
| 接口描述 | 约 2,200 行（`workspace.yaml` 约 950，`project.yaml` 约 1,250） | 2,219 行（`workspace.yaml` 871，`project.yaml` 1,348）；`identity.yaml` +46 / −8 |
| 生成的 Go | – | 27 个文件，净 9,950 行 |

**端到端**：故事 30 个文件，+6,644 / −71（21 个故事和 S1、S2 的页面版本；估约 2,900，约 2.3 倍：页面版本的键盘、请求在路上和会话的检查）；fixture 13 个文件，+1,962 / −13（估约 1,400）。测试数：`f8cb7c2` 49 个，`49190525` 110 个（估多约 50 个，实多 61 个），收尾之后 118 个。本机 `make e2e`：110 个约 29 秒，118 个约 34 秒。

**收尾自己**（`T0` 到 `T16`，修订之后，`logs/a-closeoutsize.txt`）：287 个文件（不含生成的 3 个和语言文件 16 个），+3,670 / −1,646，净 +2,024：web 应用 162 个文件 +1,175 / −1,071，它的测试 27 个 +558 / −82，web 的包 20 个 +131 / −103（另有 `keyboard.test.ts` +25），e2e 的故事 37 个 +779 / −141、fixture 6 个 +253 / −177，Go 的测试 3 个 +38 / −25，`tools/` 3 个 +305 / −10（`keywords.json` 的三条规则和 20 个例外、`i18n-keys.mjs`、`keywords.mjs` 的说明），文档 24 个 +392 / −28；语言文件 16 个 +348 / −24。

**收尾的头上**（`T0` 的提交 `fb5490c5` 到最终评审的修复轮和它的两个后续轮之后的头，`git diff --numstat`，`fw/branchsize.py`）：342 个文件（不含生成的 3 个和语言文件 19 个），+16,702 / −9,598，净 +7,104：web 应用 197 个文件 +1,575 / −1,410，它的测试 33 个 +689 / −105，web 的包 24 个 +293 / −351（另有 `keyboard.test.ts` +25），e2e 的故事 41 个 +1,916 / −656、fixture 10 个 +405 / −227，Go 的测试 3 个 +38 / −25，`tools/` 3 个 +449 / −10，`Makefile`、`knip.jsonc`、`pnpm-lock.yaml`、`api/` 的说明各 1 个，文档 26 个 +11,298 / −6,805；语言文件 19 个 +388 / −44。比原型的 287 个多的是各 Task 的修复轮、最终评审的修复轮和它的两个后续轮改到的，文档另算进 spec、plan 在 `T0` 之后的每一次修订。浏览器核对之后的修复（2.17）之后（`fw/bc-numstat-t0.txt`，本 spec 的这一次修改在内）：386 个文件（不含生成的 3 个和语言文件 20 个），+18,152 / −10,089，净 +8,063：web 应用 210 个文件 +2,127 / −1,763，它的测试 43 个 +1,028 / −173，web 的包 28 个 +450 / −361（另有包的测试 2 个 +118：`keyboard.test.ts`、`keep-focus.test.ts`），e2e 的故事 41 个 +2,037 / −667、fixture 10 个 +416 / −227、`playwright.config.ts` +7 / −1，Go 的代码 3 个 +5 / −5（三句问题说明）和测试 12 个 +71 / −58，`tools/` 3 个 +449 / −10，`.github/workflows/ci.yml` +4 / −3，`Makefile`、`knip.jsonc`、`pnpm-lock.yaml`（+12）、`api/` 的说明各 1 个，文档 28 个 +11,417 / −6,812；语言文件 20 个 +398 / −48。跟进一轮之后（`fw/fu-numstat-t0.txt`，本 spec 的这一次修改在内）：381 个文件（不含生成的 3 个和语言文件 20 个），+18,481 / −10,087，净 +8,394：web 应用 209 个文件 +2,205 / −1,769，它的测试 38 个 +1,159 / −161（回到 C11-1 之前的 4 个产品文件和 `fake-refusal.ts`、5 个测试与 `T0` 相同，不再算在内），web 的包 28 个 +431 / −357（另有包的测试 2 个 +118），e2e 的故事 42 个 +2,109 / −675、fixture 10 个 +447 / −227，文档 28 个 +11,453 / −6,812；语言文件 20 个 +400 / −48；别的同上。第二个跟进一轮之后（`fw/fu2-numstat-t0.txt`，本 spec 的这一次修改在内）：383 个文件（不含生成的 3 个和语言文件 20 个），+18,901 / −10,307，净 +8,594：web 应用 209 个文件 +2,227 / −1,781（项目导航的弹窗、刷新锁的注释），它的测试 38 个 +1,159 / −161（不变），web 的包 28 个 +436 / −357（`keep-focus.ts`；另有包的测试 2 个 +143），e2e 的故事 43 个 +2,426 / −883（多 P1 的页面一半，`p1-create-project.spec.ts` 拆出的行在原文件中算作删除）、fixture 11 个 +466 / −227（多 `api.ts`），文档 28 个 +11,485 / −6,812；语言文件 20 个 +400 / −48；别的同上。第三个跟进一轮之后（`fw/fu3-numstat-t0.txt`，本 spec 的这一次修改在内）：383 个文件（不含生成的 3 个和语言文件 20 个），+19,030 / −10,347，净 +8,683：web 应用 209 个文件 +2,249 / −1,801（项目导航的弹窗、自定义范围的弹窗、登录表单、状态的表单），e2e 的故事 43 个 +2,497 / −903，文档 28 个 +11,521 / −6,812；fixture 11 个照旧 +466 / −227（`changeProjectPreferences` 换了写法，行数不变）；别的同上。最后一轮之后（`fw/f4-numstat-t0.txt`，本 spec 的这一次修改在内）：383 个文件（不含生成的 3 个和语言文件 20 个），+19,121 / −10,347，净 +8,774：web 的包 28 个 +451 / −357（`keep-focus.ts`；另有包的测试 2 个 +173），e2e 的故事 43 个 +2,514 / −903（W4、W7、W8、P3 的页面一半、A2），文档 28 个 +11,550 / −6,812；别的同上。最后一轮的跟进之后（`fw/f5-numstat-t0.txt`，本 spec 的这一次修改在内）：384 个文件（不含生成的 3 个和语言文件 20 个），+19,237 / −10,347，净 +8,890：web 的包 28 个 +440 / −357（`modal-core.tsx`；`keep-focus.ts` 回到最后一轮之前；另有包的测试 3 个 +280，多 `modal-core.test.tsx`），文档 28 个 +11,570 / −6,812；别的同上。最后一轮的第二个跟进之后（`fw/f6-numstat-t0.txt`，本 spec 的这一次修改在内）：384 个文件（不含生成的 3 个和语言文件 20 个），+19,291 / −10,348，净 +8,943：web 的包 28 个 +453 / −357（`modal-core.tsx`；另有包的测试 3 个 +303，`modal-core.test.tsx` 多嵌套的一行），文档 28 个 +11,588 / −6,813（附录 A.3 的一行是 `T0` 之后第一次改）；e2e 的故事照旧 +2,514 / −903（W4、W7 只改注释的措辞，行数不变）；别的同上。最后一轮的第三个跟进之后（`fw/f7-numstat-t0.txt`，本 spec 的这一次修改在内）：384 个文件（不含生成的 3 个和语言文件 20 个），+19,330 / −10,348，净 +8,982：web 的包 28 个 +456 / −357（`modal-core.tsx` 的 `handleClose` 的说明；另有包的测试 3 个 +327，`modal-core.test.tsx` 多弹层的一行），文档 28 个 +11,600 / −6,813；别的同上。

**对 M4 以后的估算**：后端的生产代码与估计相符（11,526 对约 12,000，M2 校准过的按用例估有效）；测试照旧是估得最差的（前端 4 倍、后端 1.8 倍、故事 2.3 倍），M4 起前端的测试按"每个修改一张会话、权限、拒绝的表"估；组外的清理（M1 收尾交接的规则、跟随类型的使用方）不随领域的文件数，单列。

### A.7 第 14 节第 12 条：每一页的挂载

`inv/watchpages.py`（`logs/watchpages-T16.txt`）在最终原型的故事中找每个 `watchPage` 之后打开的页面，按 M3 的页面归类；S2 另以一个循环在四个角色下打开 M3 的每一页并断言请求的清单；P6、P7 的页面以变量打开（状态、标签的设置页），也有 `watchPage`。每一行的故事断言旧接口的请求、失败的请求和页面错误为空（`[watch.apiFailures, watch.oldApiRequests, watch.pageErrors]`）：

| 页面 | `watchPage` 的故事 |
|---|---|
| `/`（根，落点） | S2、S5 |
| `/create-workspace` | W1、S7 |
| `/onboarding` | A5、A10、W1、S7 |
| `/workspace-invitations?…`（邀请链接） | W5 |
| `/{slug}`（首页） | W8、W11、S7（W11 经故事里的帮手 `opened` 打开它，`watchpages.py` 认不出，它照旧 `watchPage`） |
| `/{slug}/projects` | P1、P2、P5、S6、S7、S8 |
| `/{slug}/projects/archives` | P4、S7 |
| `/{slug}/projects/{project}/…`（项目的包装层） | P2、P8、S2、S7（修复轮：项目页头的项目切换） |
| `/{slug}/settings`（general） | W3、W4、S7 |
| `/{slug}/settings/members` | W4、S7 |
| `/{slug}/settings/projects`（没有项目） | P1、S7 |
| `/{slug}/settings/projects/{project}`（general） | P2、P3、P4、S2、S7 |
| `…/{project}/members` | P3、S7 |
| `…/{project}/features/…` | P3、S7 |
| `…/{project}/states` | P6（变量）、S7 |
| `…/{project}/labels` | P7、S7 |
| `…/{project}/automations` | P3、S7 |
| `/{slug}/profile/{user}` | P9 |

### A.8 W17：看得到的不同

每一处看得到的不同写进前端改动清单（Task 16）：3.1 的 M3 一行写收尾做了什么，"输入法组字时的 Escape"一行和"共用组件的键盘焦点"一行照收尾之后的事实，3.2 加 7 行"完成于 M3/收尾"：弹窗、离开工作区、M3 页面上的文案、名字和键盘、输入法和选择上的 Enter、工作区的地址、共用的写法。

英文的说法改了的（`inv/englishchanges.py`、`literalkeys.py` 对 en 的值和故事中的字面量，`logs/englishchanges.txt`、`literalkeys.txt`；故事照新的说法改）：

| 原来 | 现在 | 在哪里 |
|---|---|---|
| "Leaving..."、"Joining..."、"Removing..." | "Leaving"、"Joining"、"Removing" | 离开、加入项目和移出项目成员的按钮忙时（P2、P5；Task 5） |
| "Are you sure you want to remove member- X?"（工作区、项目的成员页） | "Are you sure you want to remove X? …" | 两个成员页的移出（W7、P5；Task 4、5） |
| "Are you sure you want to leave the project - "Web" ? All of…" | "Are you sure you want to leave the project Web? All of…" | 离开项目的弹窗（Task 5） |
| 没有权限的页面、"Workspace not found"的页面没有自己的标签页标题（照旧是之前的） | "Oops! You are not authorized to view this page"、"Workspace not found" | 这两页（Task 4） |
| 装饰的图片读作"Workspace Logo""Project cover image""Workspace creation disabled""No projects yet" | `alt=""`，不被读出 | 工作区 general 页的标志（Task 4）、项目设置的封面（Task 5）、新建工作区被关闭时和没有项目的设置页的图（Task 13） |
| 新建工作区的页面标题"Create Workspace"（布局的 `meta`） | "Create your workspace"（`PageHead`，与页面的标题一样） | 新建工作区（W1；Task 13） |
| 命令面板离页面顶 16 像素（640 像素以上 24 像素，`p-4 sm:p-6`） | 40 像素（`ModalCore` 的上方位置 `my-10`），768 像素以上照旧 80 像素 | 命令面板（Task 2，2.6） |
| 命令面板复制当前页的地址之后，提示的标题是"Current page URL copied to clipboard." | 标题"Link copied!"，那句是说明（与别处复制链接的提示一样，`useCopyLink`） | 命令面板（S6；Task 9） |
| "Delete Label" | "Delete label" | 删除标签的确认框 |
| "…the state- X" | "…the state X" | 删除状态的确认框的正文（P6） |
| 状态组的标题读小写的键（"backlog"） | 组的名字（"Backlog"、"Canceled"…） | 状态设置页（P6；C9） |
| "General Settings" | "General settings" | 项目设置 |
| "{name} settings - Cycles" 等 | "{name} - Cycles" 等 | 项目设置各页的标题 |
| 已选筛选的标签"Access""created_at" 和下划线的键 | "Network""Created date" 和筛选的名字 | 项目列表的已选筛选（Task 12） |
| "No members" | "No Member Yet" | 项目卡片的成员（Task 12） |
| "Enter Months"；"Submit"、"Submitting..." | "Enter months"；"Update"、"Updating" | 自动归档的自定义范围（P3） |
| "No projects yet" | "No project" 和一句说明 | 设置的项目页（没有项目时，Task 13） |
| 没有项目时的设置页也向工作区的访客提供"Start your first project"（打开建项目的弹窗，提交时 nerve 拒绝） | 工作区的访客不再看到这个按钮，只看到说明；管理员和成员照旧 | 设置的项目页（P1；Task 13 的预审） |
| 每个开关都叫"Toggle project feature" | 以功能为名（"Cycles"…） | 项目的功能（P1、P3） |
| 已选筛选的移除按钮没有名字 | "Remove X" | 项目列表（Task 12） |
| 成员页的筛选是一个菜单：键盘打开之后上下箭头到不了角色，Tab 关上它 | 一个弹层，与项目列表的筛选相同（宽 300 px）：按钮说出是否展开，Tab 从按钮走到"Roles"和每个角色，Enter、空格选上，弹层留着；Escape 关上它，焦点回到按钮，Tab 走出也关上它 | 两个成员页（P5、S7；Task 12，Task 8 交来） |
| 不传 `menuButton` 的筛选：看得见的按钮不说出是否展开，Escape 关上之后焦点落在 `body` 上，指针点开之后焦点留在原处，Tab 走出弹层之后焦点跳到页面的第一个控件（项目列表上是侧边栏的工作区切换），窄的只有图标的按钮没有名字 | 按钮说出是否展开，Escape 之后焦点回到它，指针点开之后焦点在它上面，Tab 走出之后焦点到按钮后面的控件（"添加项目"），以标题为名（"Display"…）；宽、窄的样子不变（探针的截图逐字节相同） | 项目列表（S7）和 M4、M6、M7 页面上的 14 处（A.4 的表；Task 12 的预审） |
| 筛选的弹层在离开的过渡中（关上之后的 150 ms）又打开时，Tab 走出之后它留着，盖在有焦点的控件上 | 这时也关上，焦点留在它去的地方；它打开的弹窗（日期的"自定义"）照旧不关上它 | 应用中 25 处筛选（A.4 的表；P5、S7；Task 12 的预审） |
| 筛选的标题旁的展开按钮没有名字，选项不说出是否选中 | 展开按钮以标题为名、说出是否展开，选项说出是否选中（DOM 的结构和样子不变） | 项目列表、两个成员页的筛选，和 M4、M6、M7 页面上的筛选（Task 12，F12） |
| 项目卡片上设置的链接没有名字（只有图标） | "{name} settings"（"Web settings"） | 项目列表的卡片（Task 5） |
| 离开项目的提示"Enter 'leave project'"（照它输入会被拒绝）；"…by typing the 'Leave Project'." | "Enter “Leave Project”"；"…by typing “Leave Project”." | 离开项目的弹窗（P5） |
| "Enter 'delete my project'" | "Enter “delete my project”" | 删除项目的弹窗（P4） |
| "Token copied to clipboard." 之外的专用失败文案 | 共用的失败提示 | API 令牌、命令面板的复制（Task 9） |
| API 令牌弹窗里令牌的复制按钮在键盘取得焦点时看不见（`outline-none`） | 有浏览器的轮廓，与弹窗的别的按钮相同（propel 按钮的 `focus-visible:outline-offset-2`） | API 令牌的弹窗（A11；Task 9 预审的裁定） |
| 生成令牌之后焦点落在 `body` 上（生成的按钮随表单消失） | 焦点在令牌的复制按钮上 | API 令牌的弹窗（A11；Task 9 预审的裁定） |
| 首页的问候由"Good"和"morning"等拼成，名字是名和姓 | 每个时段一个带 `{name}` 的句子（"Good morning, {name}"），名字是显示名 | 首页（中文的"good"也译作"早上"，原来读作"早上 下午""早上 晚上"，现在是"下午好，{name}"等；S7） |
| "You declined this invitation." | "This invitation was declined." | 已拒绝的邀请页（W5；负责人 2026-10-13，3.2 第 2 条） |
| 侧边栏项目一行是两个停留点：链接和其中都叫"Open project menu"的按钮 | 一个：以项目为名的链接，折叠的模式中说出是否展开 | 侧边栏（S8；F6；Task 8 的修复轮 1） |
| 侧边栏项目一行的菜单都叫"Toggle quick actions menu" | 以项目为名（"Web quick actions"） | 侧边栏（S8；Task 7 评审的裁定） |
| 项目成员页一行的菜单没有名字，标签页一行的菜单都叫"Options" | 以成员、标签为名（"max options"、"Bug options"） | 项目成员页（P5）、标签页（S7；Task 7 评审的裁定） |
| 工作区成员页一行的菜单没有名字，键盘取得焦点时看不见、没有轮廓；邀请一行的菜单没有名字 | 以成员、邀请的地址为名（"bob options"、"erin@… options"），成员的菜单在键盘取得焦点时显示、有轮廓 | 工作区成员页（W7、W4、S7；Task 8 预审的裁定） |
| 状态一行的"Edit""Delete""Mark as default"、标签一行的"Delete"、状态组的"Add"，每一行都一样 | "Edit Review""Delete Review""Mark as default: Review""Delete Docs""Add a state to Started" | 状态、标签设置页（P6、P7、S7；Task 8 预审的裁定） |
| 工作区菜单的标题旁有两个同名的按钮（"Close workspace menu"），一个只在指针经过时看得见，却是 Tab 的停留点 | 一个：展开箭头只给指针，不被读出、不是停留点 | 侧边栏（S7、S8；Task 7 评审的裁定） |
| 工作区菜单的标题名为"Close workspace menu"（收起时"Open workspace menu"），不以看得见的"Workspace"为名；浮出的副本说出的展开与否可以不对 | 标题以看得见的"Workspace"（"工作区"）为名，照存下的值说出菜单是否展开，两份一样 | 侧边栏（S7、S8；再评审的裁定 4a） |
| 项目列表的"More"按钮以没有定义的键为名（读屏读出键名） | 以它看得见的文字为名（"More"、"Hide"） | 侧边栏（S7；Task 7） |
| 视图和编辑器标注块的选图标按钮以所选的表情为名（没有选表情时没有名字） | "View icon"、"Callout icon"（`Logo` 隐去表情之后，`EmojiPicker` 的 `ariaLabel` 必传） | 视图的表单（M7）、编辑器的标注块（M4；Task 7 的预审修复） |
| 快捷键弹窗的关闭按钮在标题里、没有名字（弹窗的名字是"Keyboard shortcuts"） | 关闭按钮在标题旁，名为"Close"；弹窗的名字照旧是"Keyboard shortcuts" | 快捷键弹窗（S6；Task 2） |
| 三处 `CustomSearchSelect`（项目设置的负责人和默认负责人、添加成员的成员、项目页头的项目切换）的"Search""No matches found""Loading..."（组件的英文默认值，中文的页面上也是） | 经 `t()`：英文是"Search""No matches found""Loading"，中文是"搜索""未找到匹配项""加载中" | 这三处（S7；最终评审的 A1） |
| 页头帮助菜单的"Keyboard shortcuts"：Enter 只关上菜单（动作在项里面的另一个按钮上，按钮里有按钮） | 项就是动作，Enter 打开快捷键的列表 | 页头（S6；最终评审的 A3） |
| 弹窗被读出时没有名字：标题是普通的 `h3`（项目导航的是 `h2`），Headless UI v2 的 `Dialog` 只以 `DialogTitle` 为名 | 以标题为名（"Delete state""Leave workspace?""Archive Web"…）；建项目、个人设置以只给读屏的标题为名（"Create project""Settings"）；项目导航的标题是 `h3` | `AlertModalCore` 的确认框（M4–M7 的在内）和 M2、M3 的每个弹窗（2.5；P1–P7、W3、W4、W7、W8、W11、A6、A11、A12、S6；最终评审的 I1） |
| 自定义日期的弹窗没有名字；它的下拉框读作"创建日期 after"（标题和英文的种类拼成），"After:""Before:""Cancel""Apply"在中文的页面上也是英文 | 以筛选的标题为名（"创建日期"）；每种一句："Created date range"、"创建日期范围"等，"晚于：""早于：""取消""应用" | 项目列表的筛选的"自定义"和 M4、M6、M7 页面上的 8 处（标题由调用方给，那 8 处的是英文；S7；再评审的裁定 4b 和 m3） |
| 忙时的按钮"正在恢复""正在发送邀请""正在创建工作区""正在加入项目""正在修改密码" | "恢复中""发送中""创建中""加入中""修改中"，与别的忙时的按钮一样 | 恢复项目、邀请成员的弹窗，新建工作区，受限的项目页，修改密码（M2；S7 核对"发送中"；再评审的 m2） |
| "Delete State" | "Delete state"（与"Delete label"一样的大小写） | 删除状态的确认框（P6；最终评审的 A17） |
| "…remove the label from all the work item and from any views where the label is being filtered upon." | "…remove the label from every work item and from the views that filter by it." | 删除标签的确认框（最终评审的 A17） |
| "Are you sure you want to join the project {name}? Please click the 'Join Project' button below to continue." | "Are you sure you want to join the project {name}?" | 加入项目的弹窗（最终评审的 A17） |
| 新建项目之后功能一步的那句由"congrats""created"两个键拼成，中文是"恭喜！Web 已创建."（英文的句点） | 一个带 `{name}` 的键，项目的图标和名字在句中："Congrats! Web created."、"恭喜！Web 已创建。" | 新建项目的弹窗（`project-feature-update.test.tsx`；最终评审的 A14） |
| M3 的搜索框在键盘取得焦点时只显示光标 | 框显出强调色的边和外圈（与 propel 的输入框相同） | 两个成员页、项目列表、扩展侧边栏、项目的筛选的搜索（W7、P5、S7；最终评审的 A15） |
| 项目列表的搜索收起时，宽 0、透明的输入框仍是 Tab 的停留点；清除按钮没有名字；Escape、清除收起之后焦点留在看不见的框里 | 收起时框 `inert`；清除按钮名为"Clear search"（"清除搜索"）；收起之后焦点回到搜索按钮 | 项目列表（S7；修复轮做 A15 时找到） |
| 侧边栏"Projects"的标题和旁边的展开箭头是两个停留点，都叫"Close projects menu"（收起时"Open projects menu"） | 一个：标题以看得见的"Projects"为名，说出列表是否展开；展开箭头只给指针，不被读出、不是停留点 | 侧边栏（S8；最终评审的 A19） |
| 标签页一行的控件（菜单、删除）在页面打开时都显示，到第一次点在它们之外 | 指针在一行上、焦点在一行里或它的菜单开着时才显示 | 标签设置页（P7；最终评审的 m3） |
| "…its only admin cannot leave it, nor can his membership end while it has other members…"（工作区、项目唯一的管理员）；"…is not one his workspace role allows"（添加项目成员的角色） | "…its only admin cannot leave it, and that admin's membership cannot end while it has other members…"；"…is not one the account's workspace role allows"；zh 的"他的成员关系"是"这位管理员的成员关系" | 项目的 `project_sole_admin` 文案和 nerve 的三句问题说明（P5、W9；2.17 第 6 条） |
| 项目页头的"更多"菜单的按钮没有名字；标签页一项里的按钮"Show""Set as default""Clear default"（只在指针经过时显示，方向键到不了；默认的一项的按钮一直显示，带 tooltip） | 按钮名为"More tabs"；每个动作是一个以标签页为名的菜单项："Show Views""Set Views as default""Clear Views as default"（`tab_navigation.show` 删除） | 项目页头（P8；2.17 第 3 条） |
| 被拒绝的字段在提示渲染之前取得焦点（react-hook-form 给的；登录表单在 `useEffect` 里给）：焦点事件的那一刻字段还不 `aria-invalid`、没有描述 | 被拒绝的字段在提示显示之后取得焦点：那一刻它已经 `aria-invalid`、以提示为描述；第一个被拒绝的字段已经有焦点时焦点不动 | M2、M3 的每个表单（P1、A7、A2、W4；2.17 第 2 条，跟进一轮的 F1） |
| 邀请一行的移除按钮没有名字 | "Remove {地址}"；还没有地址时"Remove invitation {n}"（"移除第 {n} 个邀请"） | 邀请成员的弹窗、新手引导的邀请一步（W4；2.17 第 9 条） |
| 新手引导的组织规模的按钮不说出选了哪个 | 切换按钮，选中的一个按下（`aria-pressed`） | 新手引导的新建工作区一步（W1；2.17 第 10 条） |
| 项目导航的数量没过规则时（打 0）只有红框和它下面一段 11 像素的"Minimum value is 1"，读屏读不到 | 数量 `aria-invalid` 恰在提示显示时，以提示为描述（第三个跟进一轮起，确认 0、离开之后不再留着 `aria-invalid`）；提示 12 像素（`FieldError` 的 `lg`），比原来低 2 像素（`Field` 的 `gap-1.5`）、左移 2 像素（没有 `pl-0.5`）；没有提示时逐像素相同（再评审的截图 `$M3TMP/closeoutbf2/shots/`：606×61 中 0 个像素不同；第三个跟进一轮的文字输入框在不取得焦点、指针不经过时也是，`fw/f3-shots/` 的截图与数字输入框的逐字节相同） | 项目导航的弹窗（W8；2.17 第 2 条，第二个跟进一轮的 I1） |
| 弹窗里被拒绝时，按下的按钮重新可用就先取得一次焦点，被拒绝的字段再取得 | 被拒绝的字段直接取得焦点，按钮不先取得；没有字段被拒绝时焦点照旧回到按钮 | M2、M3 弹窗里的表单（P1、W4；2.17 第 4 条，第二个跟进一轮的 m4） |
| 新手引导的两步是普通的 `<input>` | propel 的 `Field` 里的 `FieldControl`，输入框的样子不变。没有提示时：个人资料一步逐像素相同；新建工作区一步的地址的说明（"You can only edit the slug of the URL"）离输入框近 2 像素（`Field` 的 `gap-1.5` 代替外层的 `gap-2`），居中的一块随之移 1 像素。提示离输入框近 2 像素；被拒绝的字段有焦点，显出焦点的外圈（`focus:ring-2`），不显出红框（`focus:border-transparent`） | 新手引导的个人资料、新建工作区两步（2.17 第 2 条；再评审在 `1669ac62` 和 `baec3e28` 上的截图，`$M3TMP/closeoutbf/shots/`，第二个跟进一轮的 m7） |
| 项目导航的数量、自动归档的自定义范围的月数是数字输入框（`type="number"`）：取得焦点、指针经过时显示上下箭头（Chromium，探查 ZZI 的截图），方向键一步一步改数（10 → 11）；月数不是 1–12 的整数（0、13、1.5）时浏览器自己的校验拦住提交，react-hook-form 的规则不跑，Enter 之后月数 `aria-invalid`、没有页面的提示 | 文字的输入框、数字的键盘（`inputMode="numeric"`）：没有上下箭头，方向键不改数，只收数字（打 1.5 读作 15）；月数不在 1–12 中时显示表单的提示"Select a month between 1 and 12."，月数 `aria-invalid`、以它为描述 | 项目导航的弹窗（W8）、自动归档的自定义范围（P3；2.17 第 2 条的"一种规则"，第三个跟进一轮） |
| 登录、注册的邮箱是邮箱输入框（`type="email"`）：打了不像地址的字、按 Enter，焦点还在时就 `aria-invalid`（页面的提示在离开字段之后才显示）；只有邮箱输入框拒绝的地址（带引号的名字）离开之后也 `aria-invalid`、没有提示；Chromium 把非 ASCII 的域名转成 punycode（`ab@bücher.de` 读作 `ab@xn--bcher-kva.de`），它过得了页面的规则 | 文字的输入框、邮箱的键盘（`inputMode="email"`，`autoComplete="email"` 照旧），地址两边的空格照旧去掉（`onChange` 的 `trim()`）；字段 `aria-invalid` 恰在页面的提示显示时；非 ASCII 的域名照打的字，页面的规则（`checkEmailValidity`，只认 ASCII 的域名，邀请的地址也是）拒绝它，显示"Email is invalid"（探查 ZZK；nerve 自己的规则收它。控制者的裁定：web 上只有这一种规则，与邀请的地址一样；改之前 Firefox、WebKit 原来就拒绝它，只有 Chromium 转成 punycode 收下；产品还没有发布，没有人因此进不来；web 收不收 Unicode 的域名、规范的写法在页面还是 nerve，交给 M8，M8 的交接第 2 节） | 登录、注册（A2；M2；2.17 第 2 条的"一种规则"） |
| 状态的名字最多打 100 个字符（nerve 收 255 个）；经 API 起的更长的名字编辑之后按 Enter，名字 `aria-invalid`、没有提示 | 不限字数：超过 255 个时 nerve 拒绝，名字 `aria-invalid`、以"Too long"为描述（探查 ZZL） | 状态设置页（P6；同上） |

删去的 en 键：`afternoon`、`evening`、`good`、`morning`、`onboarding.switch_account.description_before_email`、`description_after_email`（同一句的两半，现在是一个键）、`workspace_settings.token_not_copied`、`power_k.miscellaneous_actions.copy_current_page_url_toast_error`；修复轮删去顶层的 `congrats`、`created`（功能一步的那句的两半）和 `aria_labels.projects_sidebar.open_projects_menu`、`close_projects_menu`（侧边栏项目列表的标题以看得见的文字为名）；修复轮的后续一轮删去 `aria_labels.app_sidebar.open_workspace_menu`、`close_workspace_menu`（工作区菜单的标题以看得见的文字为名）；浏览器核对之后的修复删去 `tab_navigation.show`（"更多"菜单的动作以标签页为名，2.17 第 3 条）。

行为的不同（都在 3.2 的 7 行里）：弹窗打开时后面的页面不能操作、不被读出；Tab 在确认框里转；三个直接用 Headless UI 的弹窗改经 `ModalCore`：命令面板的层级 `z-50` → `z-30`，现在在提示、tooltip、表情的弹层和右键菜单之下（它们经 portal 渲染在主树之外，`z-50` 及以上），与别的弹窗一样，M4 页面上 `z-50` 的元素会画在它之上（交给 M4，2.6）；设置页的手机菜单 `z-50` → `z-20`，在每个弹窗之下（原来画在弹窗之上，2.6）；切换账户的层级 `z-20` → `z-30`、宽度 `sm:w-[40rem]`（上下 `sm:my-8`）→ `sm:max-w-2xl`；快捷键的关闭按钮在标题旁、有名字（原来在标题里，没有名字）；只在打开时才挂载的弹窗现在有打开的过渡（原来立即出现）；成员页的移出、离开和邀请的删除被拒绝时确认框留着；工作区菜单的"离开工作区"；工作区菜单的按钮在键盘取得焦点时显出内圈的轮廓，方向键选中的一项（工作区和三个操作）与指针悬停时一样显出底色，当前工作区的一项选中时深一级（原来都看不出；指针悬停在当前工作区的一项上时现在也深一级）；换工作区、换项目（后退、前进也是）时工作区的内容、项目的页面和设置重新挂载，开着的确认框关上，命令面板和快捷键列表也是（原来留着，确认框跟过去，作用于那个工作区或项目；负责人的 B 和控制者的裁定，2.7）；随之经菜单换工作区之后焦点在 `body` 上，像一次页面的加载（原来回到菜单的按钮；控制者裁定接受，全应用的焦点交给 M8 的交接第 4 节），经项目页头的项目切换（`navigation/project-header.tsx`）换项目之后也是（原来回到切换的按钮；页头在项目的 key 之下，随之重新挂载），窄屏（768 px 以下）上每一次重新挂载都把开着的侧边栏收起（`sidebar/sidebar-wrapper.tsx` 挂载时的副作用），所以手机上的后退会关上它，侧边栏的"Projects"一节重新展开（它的开关是组件的状态，写进 `localStorage` 却不读回；"Workspace"一节、每个项目的展开、侧边栏的收起和宽度在 `localStorage` 或 store 里，照旧留着），侧边栏和页面的滚动回到顶上（新的元素）；换项目时侧边栏在 key 之上，不变，项目的页头和页面重新挂载；`CustomSelect` 的两种按钮上的 Enter 打开列表、不提交表单（表单里的选择框上原来立即提交：添加项目成员、邀请成员的弹窗，新建工作区、项目的表单和新建项目的属性，API 令牌的表单（M2），模块的表单、日期筛选的自定义弹窗和通知的稍后提醒（M4、M6、M7），附录 A.4）；Safari 的组字顺序；命令面板的一页上结束组字的 Backspace 不回到上一页；侧边栏的副本、收起时 `inert`；侧边栏的"+"、项目一行的菜单在键盘取得焦点时显示，一行的菜单一个停留点，手柄不是停留点；侧边栏项目一行的菜单、两个成员页和邀请、标签页一行的菜单，状态、标签一行的按钮和状态组的添加以它那一行为名；工作区成员页一行的菜单与项目成员页的一样是菜单（原来是一个弹层，里面的"Remove""Leave"是按钮，现在是菜单项，方向键在其中移动，打开时页面的别处不能操作，Escape 关上它，与项目成员页的菜单相同）；工作区菜单的标题旁只给指针的展开箭头不被读出、不是停留点，标题以看得见的字为名、说出菜单是否展开（修复轮的后续一轮）；项目下拉框的停留点是按钮；状态的表单打开时焦点在名称上；颜色弹层的输入框有焦点的轮廓；图标的连字和表情不并进名字，选图标的按钮以它的用途为名（项目的照旧，视图的、编辑器标注块的是新的）；`CustomMenu`（应用中 52 处）用键盘打开（Enter、空格、上下箭头）、选择（Enter、空格），Escape 关上，焦点回到菜单的按钮（原来按 Enter 菜单不显示），选中一项总关上菜单（原来没有 `closeOnSelect` 的菜单选了之后还显示，直到点别处），点外面时菜单在松开时消失（原来在按下时），传 `tabIndex` 的两处（工作项表单和收集箱新建的父项菜单，M4）原来根和按钮两个停留点，现在只是按钮（附录 A.4）；侧边栏的开关按下之后焦点交给代替它的开关（原来落在 `body` 上）；侧边栏项目一行一个停留点；两个成员页表格的排序菜单是 Tab 的停留点，有焦点的轮廓（原来 Tab 到不了；Task 8 的修复轮 1，2.9）；两个成员页的筛选是弹层（原来是菜单），Tab 从按钮走到角色的标题；筛选的弹层（应用中 25 处）在离开的过渡中又打开时，Tab 走出也关上（原来留着），不传 `menuButton` 的 15 处的按钮说出是否展开、Escape 之后焦点回到它（原来落在 `body` 上）、指针点开之后焦点在它上面（原来留在原处）、Tab 走出弹层之后焦点到它后面的控件（项目列表上原来跳到页面的第一个控件），窄的只有图标的 3 处以标题为名；筛选的展开按钮和选项说出展开、选中（Task 12，2.9）。浏览器核对之后的修复（2.17）：M2、M3 的表单的提示是字段的描述，字段 `aria-invalid`，被拒绝的第一个字段取得焦点（原来焦点留在原处），提示的字号是 propel 的（原来 11 像素的现在 12 像素），提示出现时字段下方多 2–6 像素；自动归档的"Customize time range"是列表的一项（原来是列表里键盘到不了的按钮）；`CustomSelect` 上的 Enter 在指针打开过列表之后也打开它（原来不开）；项目页头的"更多"菜单每个动作一个菜单项，方向键到达时显示（原来只在指针经过时显示）；弹窗里按下的按钮在请求在路上时禁用，焦点给弹窗，按钮重新可用时还回去（原来落在 `body` 上）；弹窗里的列表开着时后面的页面照旧隐藏（原来露出来）；首页的时段、日期、星期与时钟同按账户的时区（原来前三者按浏览器的）；zh 的"工作空间"两处改为"工作区"。它的第二个跟进一轮：项目导航的数量的提示是它的描述（提示 12 像素，低 2 像素、左移 2 像素）；弹窗里被拒绝时焦点直接给被拒绝的字段，按下的按钮不先取得一次；新手引导的新建工作区一步没有提示时地址的说明近 2 像素（m7，上表）。它的第三个跟进一轮：字段 `aria-invalid` 恰在它的提示显示时，输入框不再带自己的约束：项目导航的数量、自动归档的月数是文字的输入框、数字的键盘，没有上下箭头，方向键不改数，只收数字，月数在 1–12 之外时显示表单的提示（原来浏览器自己的校验拦住提交）；登录、注册的邮箱是文字的输入框、邮箱的键盘，非 ASCII 的域名由页面的规则拒绝（原来 Chromium 转成 punycode 之后通过）；状态的名字不再限 100 个字符（上表）。

### A.9 计划的块和逐 Task 复现

- **块的核对**：`mkblocks.py` 从 `T0` 起把每个 Task 的块依次应用，与那个 Task 的快照逐字节相同（16 个 Task，0 个问题）；`compose_plan.py` 核对每个有块的文件只给一次、文件结构的表列出计划改到的每个文件。Task 14 的生成文件不写成块，计划钉住 `make gen` 之后它们的 SHA-256 和行数（`gensha.py check`：只有 Task 14 改生成的文件，`49190525` 的与 Task 1–13 的相同）。
- **最终评审的修复轮**（`c086951b` 起的提交）和它的后续一轮（再评审之后，`c093e4b8` 起的两个提交）、后续第二轮（第二次再评审之后，`a4aa1143` 起的两个提交，只改测试和文档）记在本 spec（2.1、2.5、2.8、2.9、2.13、2.14、第 3、4 节，附录 A.1、A.2、A.3、A.4、A.5、A.6、A.8 中写"修复轮""后续一轮"和"后续第二轮"的地方），不写成 plan 的块：plan 的块照旧是各 Task 的；plan 只改了与事实不符的几句文字和文件结构的表中的几行（最终评审的 B5）。前端改动清单中"（收尾的修复轮改）"的标记都已兑现，没有留下。
- **plan 的大小**：plan 共 13,122 行（修订之后；第一轮 12,760 行）：Task 1 之前（目标、约束、一次性的脚本、文件结构）228 行；各 Task 一节（"其中代码块"是代码块中的行，`plansize.py`）：

| Task | plan 行数 | 其中代码块 | 文件 |
|---|---|---|---|
| 1 | 360 | 284 | 9 |
| 2 | 679 | 586 | 14 |
| 3 | 835 | 729 | 18 |
| 4 | 1,130 | 954 | 39 |
| 5 | 1,101 | 963 | 27 |
| 6 | 1,045 | 895 | 30 |
| 7 | 849 | 681 | 39 |
| 8 | 604 | 495 | 17 |
| 9 | 1,115 | 943 | 38 |
| 10 | 474 | 356 | 20 |
| 11 | 647 | 525 | 24 |
| 12 | 1,154 | 990 | 34 |
| 13 | 817 | 650 | 37 |
| 14 | 1,361 | 1,164 | 40 |
| 15 | 611 | 522 | 20 |
| 16 | 112 | 72 | 4 |

  写 plan 之前的核对（brief 的"Phase size"）：按 13 组估出 13–14 个 Task、约 13,500 行，每个在约 1,450 行之内，在约 16 个、每个约 1,500 行之内，不拆。原型中实测 16 个 Task、12,760 行（修订之后 13,122 行，每个在约 1,500 行之内）；原来的第 12 个 Task（收尾的扫描找到的英文）量出 1,733 行块，加上说明会超过约 1,500 行，所以分成 Task 12、13（第 3 节第 3 条）；最长的 Task 14 是 1,361 行（代码块 1,164 行）。修订之后 `compose_plan.py` 另拒绝两种 plan：说明里一行像块的选择（以 `^` 开头）却不在 `@@BLOCKS …@@` 里（第一轮的 Task 3–8、12、13 正是这样，选择印成了说明，Step 1 空着，块都落在 Step 2 下：预检的 A-M1），和没有内容的一步；`amend/guarddemo.py` 核对第一轮的说明在 Task 3 被拒绝、加一个空的步被拒绝、现在的说明通过（`logs/a-guard-demo.txt`），`amend/stepcheck.py` 列出每一步给的文件：Task 1–13 的 Step 1 给它的非测试的 web 文件，Step 2 给其余的（`logs/a-stepcheck.txt`）。
- **逐 Task 复现（第一轮）**：`replay.py` 在本 spec 和 plan 的第一个提交 `fb5490c5` 的 `git archive` 副本上（`base-commit.tar` 解开到 `$M3TMP/closeout-replay`，`pnpm install --frozen-lockfile` 之后；plan 的一次性脚本 `doclinks.py` 照 plan 写到 `$M3TMP/closeout-plan/`），照 plan 逐个 Task 执行：写入块（`planapply.mjs`），核对 Go 的模块文件不变、`pnpm-lock.yaml` 与那个 Task 的快照相同，再执行这个 Task 的每个 `Run:`。副本不是 git 仓库，所以 `make lint-web` 照它的写法分三步运行（关键词守卫经 `kwreal.py` 运行仓库自己的 `tools/keywords.mjs`，`fakegit` 照 `git ls-files` 列出副本的文件；`tools/i18n-keys.mjs`；turbo 的四个检查），`make gen-check` 由 gen-same 代替（`make gen` 之前之后生成的文件逐字节相同），`make e2e` 只有 S3 因为读不到提交而失败，由脚本单独认出（F4）。16 个 Task 都通过（`replay-logs/summary.txt`）：

| Task | 写入的文件 | 检查 |
|---|---|---|
| 1 | 9 | `make lint-web`（69 条规则、3 个例外、没有命中；turbo 54 个任务）、`make knip`、`make test-web`（16 个任务）、`make build` 通过；`make e2e` 109 个通过（S3 除外） |
| 2–8 | 11、18、36、27、30、38、15 | 同 Task 1；`make e2e` 111、111、112、113、114、114、115 个通过 |
| 9 | 35 | 关键词守卫 70 条规则、23 个例外；`tools/i18n-keys.mjs` 读到的 1,261 个键都有定义；其余同上，115 个 |
| 10 | 20 | `pnpm install --frozen-lockfile` 通过；其余同 Task 9，115 个 |
| 11–13 | 22、34、37 | 71 条规则、23 个例外；读到的键 1,261、1,275、1,277 个；`make e2e` 115、116、117 个 |
| 14 | 40 | `make gen` 之后三个生成文件的 SHA-256 和行数与表相同；gen-same：39 个生成文件 0 处差异；`make lint-go` 两段 `0 issues.`；`make test` 42 个包 `ok`、没有 `FAIL`；其余同 Task 13，117 个 |
| 15、16 | 20、4 | `make lint-web` 同上；`doclinks.py` 每个文件 `0 broken`，`broken: 0` |

  这一次复现用的 plan 是本 spec 第一个提交中的那一版（12,760 行，SHA-256 `2df6ca8a6346d890…`）。最后的副本与原型逐文件相同：`treediff.mjs closeout-replay closeout-proto`（原型在 `T16`，放进同一个提交的 spec 和 plan），3,255 个文件对 3,255 个，0 处差异（`logs/replay-all.log`）。本 spec 的第二个提交只改本 spec（本节的复现结果，2.4 的 K9 一行和 2.8 的 S7 的测试数），plan 不变。
- **修订之后的复现**：同样的做法，在修订的提交 `dfe41b2b` 的 `git archive` 副本上（`base-commit.tar`；第一轮的副本、日志和 `base-commit-fb5490c5.tar` 移到 `$M3TMP/closeout-v1/`）。16 个 Task 都通过（`replay-logs/summary.txt`，`replay-logs/replay-all.log`）：

| Task | 写入的文件 | 检查 |
|---|---|---|
| 1 | 9 | `make lint-web`（69 条规则、3 个例外、没有命中；turbo 54 个任务，oxlint 的条数各等于上限）、`make knip`、`make test-web`（16 个任务）、`make build` 通过；`make e2e` 109 个通过（S3 除外） |
| 2–8 | 14、18、39、27、30、39、17 | 同 Task 1；`make e2e` 111、111、112、113、114、114、115 个通过 |
| 9 | 38 | 关键词守卫 70 条规则、23 个例外；`tools/i18n-keys.mjs` 读到的 1,261 个键都有定义；其余同上，115 个 |
| 10 | 20 | `pnpm install --frozen-lockfile` 通过；其余同 Task 9，115 个 |
| 11–13 | 24、34、37 | 71 条规则、23 个例外；读到的键 1,261、1,275、1,277 个；`make e2e` 115、116、117 个 |
| 14 | 40 | `make gen` 之后三个生成文件的 SHA-256 和行数与表相同；gen-same：39 个生成文件 0 处差异；`make lint-go` 两段 `0 issues.`；`make test` 42 个包 `ok`、没有 `FAIL`；其余同 Task 13，117 个 |
| 15、16 | 20、4 | `make lint-web` 同上；`doclinks.py` 每个文件 `0 broken`，`broken: 0` |

  这一次复现用的 plan 是修订的提交中的那一版（13,122 行，SHA-256 `71bcc9ddfd853970…`）。最后的副本与原型逐文件相同：`treediff.mjs closeout-replay closeout-proto`（原型在 `T16`，放进同一个提交的 spec 和 plan），3,256 个文件对 3,256 个，0 处差异（多的一个是 Task 4 的 `switch-account-modal.test.tsx`）。修订的第二个提交只改本 spec（本节的复现结果，2.6 的探针的路径和 `zgrep` 的一句），plan 不变。
