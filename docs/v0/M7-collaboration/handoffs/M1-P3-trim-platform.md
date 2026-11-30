---
status: closed
from: M1/P3
to: M7
created: 2026-09-24
---

# 收藏与通知：实体类型收窄为联合类型，通知卡片不再显示工时

- **收藏的实体类型。** `TFavoriteEntityType`（`web/packages/types/src/favorite/favorite.ts`）是 `"project" | "view" | "cycle" | "module" | "folder"`，收藏的 `entity_type` 按它定类型。图标映射和链接映射都以它为键，去掉了兜底图标，编译器保证每种都有图标；新建文件夹写 `entity_type: "folder"`。M7 设计收藏接口时，后端的取值与这五种一致；以后新增一种可收藏的实体，要先改这个联合类型。
- **通知。** 通知卡片不再显示工时（`estimate_time`，工时已删除）。原来单独导出的"通知内容兜底映射"已并入通知卡片，不再导出。

## 关闭条件

M7 合并时：收藏的 `entity_type` 取值正好是 `project`、`view`、`cycle`、`module`、`folder`，前端的 `TFavoriteEntityType` 改用生成的类型；通知没有工时字段。

**处理结果（M7/P3c，契约的部分）：** 收藏的 `entity_type` 在契约里是 `FavoriteKind`，恰为 `project`、`view`、`cycle`、`module`、`folder`（`view` 兼指项目视图与工作区视图），生成的类型在 `@nerve/api-client`（[P3c spec](../specs/P3c-favorites.md) §2.4）。前端的 `TFavoriteEntityType` 改用生成的类型随 P7，保持 open。

**处理结果（M7/P4，通知的部分）：** 通知没有工时：契约的 `NotificationChange` 没有这个字段，新卡片的文案表也没有（`describeChange` 的单测以 `sort_order` 作“没有文字的字段”的一格，[P4 spec](../specs/P4-web-notifications.md) §2.6）；旧卡片（`workspace-notifications/sidebar/notification-card/content.tsx`）连同并进它的内容映射随 T5 删除。收藏的部分随 P7，保持 open。

**处理结果（M7/P7，前端的收藏类型）：** `TFavoriteEntityType` 与 `IFavorite`（`web/packages/types/src/favorite/`）连同桶导出在 T3 删去（`cfce958c`），收藏的类型一律用生成的 `Favorite`、`FavoriteKind`（`@nerve/api-client`）：图标映射（`workspace/sidebar/favorites/favorite-items/common/favorite-item-icon.tsx`）以 `Record<FavoriteKind, …>` 为键，链接由 `favorite-link.ts` 按种类给（[P7 spec](../specs/P7-web-favorites-recents.md) §2.3、§2.11）。两项都有了结论，`status` 在 M7 收官时改为 `closed`。

**处理结果（M7/P8）：** 两项在 M7 的最终代码上都成立，没有转交项：收藏的 `entity_type` 是契约的 `FavoriteKind`，恰为 `project`、`cycle`、`module`、`view`、`folder`（`api/modules/navigation.yaml:690`），网页只用生成的 `Favorite`、`FavoriteKind`——`git grep -n 'TFavoriteEntityType\|IFavorite\b' -- web` 没有命中；通知没有工时——`git grep -n estimate_time -- web api` 没有命中，通知变化的 `field` 里也没有它（`api/modules/notification.yaml:371-379`）。最终证据见 [P8 阶段记录](../reviews/P8-closeout-evidence-review.md#42-h1h21) §4.2 的 H2–H4、H15。本交接由收尾改为 `closed`。

逐项的结论写进该 M 的 review，然后 `status` 改为 `closed`。

来源：[M1/P3 评审记录](../../M1-frontend-trim/reviews/P3-trim-platform-review.md)第 7 节。

## 关闭（M7/closeout，2026-11-30）

两项关闭条件都已满足，见上面各段的处理结果与 [P8 阶段记录](../reviews/P8-closeout-evidence-review.md#42-h1h21) §4.2：收藏的 `entity_type` 是契约的 `FavoriteKind`，恰为 `project`、`view`、`cycle`、`module`、`folder`，网页只用生成的 `Favorite`、`FavoriteKind`（P3c、P7）；通知没有工时（P4）。收尾在 T1 的提交 `db14a042` 上以 `git grep` 再核：`TFavoriteEntityType`、`IFavorite` 在 `web` 里没有，`estimate_time` 在 `web`、`api` 里没有（收据 `t2-handoff-claims`）；本交接每个带关闭条件的节都有 M7 的结论（`t2-open-clauses-r2`）。与 [M1/P2 的交接](M1-P2-trim-content.md)一起关闭。没有转交项。原文与各段的处理结果保留不改，`status` 改为 `closed`。
