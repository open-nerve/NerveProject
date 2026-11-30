---
status: closed
from: M1/P2
to: M7
created: 2026-09-23
---

# 收藏、最近访问与通知：已删除功能的实体类型

M1/P2 删掉了文档页、便签、仪表盘等功能。M7 设计收藏、最近访问和通知的接口时，按下面几点处理：

- **收藏和最近访问**：不再有 `page` 类型。首页的最近访问只显示工作项和项目（P2 评审附录 6.2 的浏览器探测验证过"有数据"和"空状态"）。
- **首页接口**：首页的最近访问目前读取 Plane 的 `…/recent-visits/`，由 M7 替换。首页其余部分已经固定，不再有组件开关和快捷链接接口，M7 不需要提供它们。
- **通知**：通知里的实体不再出现已删除功能的类型，例如文档页、便签、估算相关的字段变更。前端的预览和"全部已读"已由附录 6.4 的探测验证：它发送 `POST …/mark-all-read/`，请求体为 `{"snoozed": false, "archived": false}`。

## 关闭条件

M7 合并时：收藏和最近访问的接口没有 `page` 类型；首页的最近访问改用新接口；通知的实体没有已删除功能的类型。

**处理结果（M7/P3c，收藏的部分）：** 收藏的 `entity_type` 只有 `project`、`cycle`、`module`、`view`、`folder`，没有 `page`（[P3c spec](../specs/P3c-favorites.md) §2.3、§2.4）。最近访问的接口随 P3d、首页随 P7，保持 open。

**处理结果（M7/P3d，最近访问的接口）：** 最近访问的 `entity_type`（`RecentVisitKind`）只有 `issue`、`project`，没有 `page`（[P3d spec](../specs/P3d-recents.md) §2.4）。“首页的最近访问目前读取 Plane 的 `…/recent-visits/`”已过时：首页小部件随 M3/P8a 的 `5c128973` 删除，首页今天只有空状态（`web/apps/web/core/components/home/home-body.tsx`），没有最近访问的读者；首页的“最近”随 P7 读新接口 `GET /workspaces/{slug}/recent-visits`。保持 open。

**处理结果（M7/P4，通知的部分）：** 通知卡片只渲染契约的字段：`describeChange` 按 `NotificationChange` 的 `(field, verb)` 给文案，契约的 `field` 里没有文档页、便签、估算等已删除功能的字段，以后多出的字段只说“更新了工作项”（[P4 spec](../specs/P4-web-notifications.md) §2.6、R11）。全部已读发生成的 `NotificationMarkAllRead`（`POST /api/v0/workspaces/{slug}/notifications/mark-all-read`，`tab`、`archived`、`snoozed`，“全部”页签选了类型时加 `type` 数组），不再是 Plane 的 `POST …/mark-all-read/` 与 `{"snoozed": false, "archived": false}`（§2.2、R9）；旧的预览 hook 与旧数据层随 T5 删除。首页的最近访问随 P7，保持 open。

**处理结果（M7/P7，首页的最近访问）：** 首页的“最近”读新接口 `GET /api/v0/workspaces/{slug}/recent-visits`（`core/components/home/widgets/recents/`；筛选“全部”不带查询，“工作项”“项目”带 `entity_type`），只有工作项与项目两种行，筛选没有“页”（[P7 spec](../specs/P7-web-favorites-recents.md) §2.9）；首页其余部分不加（没有快速链接、便签与小部件管理，R13）。H17 (page) 三种引擎核三种筛选的查询、两种行与空态。三项都有了结论，`status` 在 M7 收官时改为 `closed`。

**处理结果（M7/P8）：** 三项在 M7 的最终代码上都成立，没有转交项。收藏的 `FavoriteKind` 恰为 `project`、`cycle`、`module`、`view`、`folder`（`api/modules/navigation.yaml:690`），最近访问的 `RecentVisitKind` 恰为 `issue`、`project`（`:795`），都没有 `page`；首页的“最近”读 `GET /api/v0/workspaces/{slug}/recent-visits`（P7）；通知变化的 `field` 只有工作项的字段、评论、链接、附件、关联与提及（`api/modules/notification.yaml:371-379`），没有文档页、便签与估算。全部已读的地址与请求体是 P4 写的那一份，不再是附录 6.4 探测到的 Plane 的形状。最终的接口与页面证据（H2–H4、H15、H17 的 Go 用例与页面故事）见 [P8 阶段记录](../reviews/P8-closeout-evidence-review.md#42-h1h21) §4.2。本交接由收尾改为 `closed`。

逐项的结论写进该 M 的 review，然后 `status` 改为 `closed`。

来源：[M1/P2 评审记录](../../M1-frontend-trim/reviews/P2-trim-content-review.md)第 7 节。

## 关闭（M7/closeout，2026-11-30）

三项关闭条件都已满足，见上面各段的处理结果与 [P8 阶段记录](../reviews/P8-closeout-evidence-review.md#42-h1h21) §4.2：收藏与最近访问的接口没有 `page` 类型（P3c、P3d）；首页的“最近”改读新接口 `GET /api/v0/workspaces/{slug}/recent-visits`（P7）；通知变化的 `field` 没有文档页、便签、估算等已删除功能的字段（P4）。收尾在 T1 的提交 `db14a042` 上再核：契约的 `FavoriteKind` 恰为 `project`、`cycle`、`module`、`view`、`folder`，`RecentVisitKind` 恰为 `issue`、`project`（收据 `t2-handoff-claims`）；本交接每个带关闭条件的节都有 M7 的结论（`t2-open-clauses-r2`）。与 [M1/P3 的交接](M1-P3-trim-platform.md)一起关闭。没有转交项。原文与各段的处理结果保留不改，`status` 改为 `closed`。
