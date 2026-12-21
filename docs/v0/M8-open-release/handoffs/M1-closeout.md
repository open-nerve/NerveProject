---
status: open
from: M1/closeout
to: M8
created: 2026-09-25
---

# M1 收尾留下的清理：死成员和死 prop、oxlint、包的 license 字段、AGPL 的验收、中文覆盖

M1 收尾把 knip、tsc 看得见的死代码和包导出都删完了（[收尾 spec](../../M1-frontend-trim/specs/closeout.md)）。下面几项留给后续各 M，做法都是"谁改谁清"：本 M 重写或修改到的代码，在本 M 结束时不再带着它们。

## 死成员和死 prop

类型检查器能找出两类 knip 和 tsc 都不报的死代码：没有代码读取的对象成员（store、service 的方法和属性，接口和类型的字段），和没有调用方传入的组件 prop。M1 收尾结束时，web 里一共 1350 个（成员 898、prop 452），属于本 M 领域（Webhook）的有 **6 个**（成员 6、prop 0）。

M1 没有删它们（[收尾 spec](../../M1-frontend-trim/specs/closeout.md) 第 4 节）：
- 本 M 按总体设计 7.2 重写这一领域的 types、services、stores 和相关组件，大部分会随重写消失，M1 先删一遍等于做两遍；
- 每一处都要判断：对象经展开传入、按另一个类型写入、交给第三方库回调的成员，脚本也会列出（例如 `ui` 表格的列对象 `thRender`、`tdRender`，由 `useProjectColumns` 写入）；删掉一个 prop 还要收掉读它的分支。

- **怎样列出**：在仓库根目录先 `pnpm --filter web exec react-router typegen`，再 `node deadsym.mjs --tsv > dead.tsv`、`node domains.mjs dead.tsv --rows M8`。三个脚本的全文在 [M1 收尾计划](../../M1-frontend-trim/plans/closeout.md)的附录 A（`lib/program.mjs` 放在 `deadsym.mjs` 旁边的 `lib/` 下）。每行是 `member` 或 `prop`、文件和行号、名称；领域按文件路径划分（附录 A 中 `domains.mjs` 的 `DOMAINS`，取第一个匹配）。
- **怎样处理**：本 M 改到一个文件时，删掉其中列出的死成员和死 prop，连同只为它们存在的代码；确认是误报的不删。
- **关闭条件**：本 M 合并时，`domains.mjs … --rows M8` 列出的每一行都已消失，或者写进本 M 的 review（文件、名称、谁在读或传它）。
- **处理结果（M8/P4）：** Webhook 这一领域由 M8/P4 照总体设计 7.2、7.7 重写（T4–T6）。`--rows M8` 前 6 行（都是 `web/apps/web/core/store/workspace/webhook.store.ts` 的成员：`getWebhookById` 两处、`webHook` 两处、`secretKey` 两处，与 M7 收尾留下的逐行相同，P4 台账的 `t3-dead-m8`）随 T5 删去这个文件全部消失（`t7-dead-m8`）；之后列出 8 行，都在 P4 新写的文件里，逐行判为误报、不删，与各 M 已有的几类同一种——`vi.mock` 的替身的 props 类型（5 行）、测试里交给路由模块的 `RouteProps` 的 `params`（2 行）、交给 lodash 的 `maxBy` 以字符串键读的 `answeredAt`（1 行）；T12 在提交 `4809af5d` 上重跑（`t12-dead`、`t12-dead-m8`）仍是这 8 行。另：`domains.mjs` 的 M8 一式（`/webhook…`）不认 `web-hooks/` 这个目录名，P4 在 `core/components/web-hooks/` 与 `core/components/api-call/` 新写的测试与地址框另有 12 行被归到 `--rows shared`，同样都是误报（同上的替身与 `RouteProps`，以 `toEqual` 整个比或交给 `JSON.stringify` 的对象的键，交给 react-hook-form 的 `validate`）；`shared` 另少了旧 `api.service.ts` 的 2 行（`t12-dead-new`）。20 行都在 [P4 阶段记录](../reviews/P4-web-pages-review.md) §4.6 逐行写了文件、名称、谁在读或传它。本节的关闭条件在 P4 时满足；M8 之后的段再改这一领域时，收尾之前以同样的命令重核一次。

## 不属于某个领域的死成员和死 prop

共享的部分（`packages/propel`、`ui`、`types` 的通用类型、`utils`、`constants`、`hooks`、`i18n`，web 的通用组件、侧边栏、命令面板等）在 M1 收尾结束时有 **287 个**（成员 104、prop 183），列出方法同上，把 `--rows M8` 换成 `--rows shared`。M2–M7 改到这些文件时照上面的做法清掉；剩下的由 M8 在发布之前清完。

- **关闭条件**：发布之前，`domains.mjs … --rows shared` 列出的每一行都已消失，或者写进 M8 的 review（文件、名称、谁在读或传它）。

## 包的 `license` 字段

来自 Plane 的 13 个 `package.json`（web 应用和 12 个 `@nerve/*` 包）写的是 `"license": "AGPL-3.0"`，这是 SPDX 已经废弃的标识；Nerve 自己的根目录、`api-client`、`e2e` 写的是 `AGPL-3.0-only`，与根目录的 `LICENSE` 一致。它和版本号（M1/P5 的交接）是同一批发布元数据，M8 定版本号时一起改为 `AGPL-3.0-only`。

- **关闭条件**：`git grep -n '"license": "AGPL-3.0"' -- '*package.json'` 没有输出。
- **处理结果（M8/P7c，M1-3）：** 来自 Plane、写着 `AGPL-3.0` 的 `package.json`（`web/apps/web` 与 `web/packages/` 的 constants、editor、hooks、i18n、propel、shared-state、tailwind-config、types、typescript-config、ui、utils；P7c 的 T2 普查是 12 个，本节写的 13 个多数了一个）改为 `AGPL-3.0-only`（M8/P7c 的 T6，`6b64297c`）；关闭条件的 `git grep` 没有输出，锁文件与第三方声明不变；`tools/keywords.json` 的 `package-license` 挡回退与误改（仓库自己的 `package.json` 里任何不是 `AGPL-3.0-only` 的 `license`，在 `make lint-web` 与 CI）。证据：[P7c 阶段记录](../reviews/P7c-measure-agpl-review.md) §4.5。本节关闭。

## oxlint 的清理（M1 设计 7.3）

M1 结束时 oxlint 警告共 694 个（web 565、editor 65、ui 25、utils 18、propel 16、hooks 3、constants 1、i18n 1），按包、按规则的表在 [收尾 spec](../../M1-frontend-trim/specs/closeout.md) 3.3 和 [收尾 review](../../M1-frontend-trim/reviews/closeout-review.md)。
- **谁改谁清**：本 M 改到的文件，在本 M 结束时没有 oxlint 警告；
- **按规则清一类**：另外按规则集中清掉至少一类，优先能机械修复的（`eslint(no-shadow)`；`eslint(no-unneeded-ternary)` 已由 M2/P5 全仓清零，见 [M2/P5 评审](../../M2-auth/reviews/P5-web-account-review.md)第 2 节；`eslint-plugin-promise(always-return)` 已由 M3/P11 全仓清零，见 [M3/P11 spec](../../M3-workspace-project/specs/P11-web-states-labels-and-cleanup.md) 2.9）；
- **清零**：发布之前全部清零，然后 `.oxlintrc.json` 把警告改为错误、各包的上限删除（总体设计 7.6 的原始要求）；
- 上限随之调低（`tools/lint-cap.mjs` 要求警告数等于上限）。
- **关闭条件**：本 M 的 review 写明改到的文件的警告数（为 0）、清掉的规则和各包上限的变化；发布之前 oxlint 没有警告，警告即错误。
- **处理结果（M8/P4，谁改谁清的一段）：** P4 改到的 90 个 web 文件没有 oxlint 警告——web 余下的 12 条都在 P4 没碰的文件里；Webhook 的两条（`core/store/workspace/webhook.store.ts:101` 的 `no-accumulating-spread`、`core/components/web-hooks/form/input.tsx:32` 的 `no-autofocus`）随 T5 删这两个文件清掉，新的地址框以 `data-autofocus` 代替 `autoFocus`；web 的上限 14 → 12（`web/apps/web/package.json` 的 `check:lint`，P4 台账的 `t3-oxlint-web`、`t5-oxlint-web`）。没有按规则清一类，也没有清零（不在 P4 的范围）。见 [P4 阶段记录](../reviews/P4-web-pages-review.md) §4.4。本节继续。

## AGPL 的三项义务和发往第三方的请求

Codex 对整个 M1 的对抗评审（[报告](../../M1-frontend-trim/reviews/M1-codex-adversarial-review.md)的 Important 3）指出，公开部署的验收还没有覆盖 AGPL-3.0 的三项具体义务：
- **第 5(a) 条**：修改过的作品要带着显著的修改说明和相关日期。README 有版权和许可证，[前端改动清单](../../frontend-changes.md)按类别记录了改动，但 M1 改过的 web 文件没有逐个的"修改及日期"标识，也没有文档说明集中的说明是否足够；
- **第 5(d) 条**：有交互界面的，界面上要显示适当的法律声明；原程序的界面本来没有这种声明时有例外；
- **第 13 条**：通过网络与运行版本交互的用户，要能取得这个运行版本的对应源码。帮助菜单打开仓库，但不能证明运行的是哪个提交，也不包括 `@makeplane/propel` 的对应源码（[M1/P5 的交接](M1-P5-brand.md)）。

另外有两类请求发往第三方的 jsDelivr（M1 之前就是这样）：
- 表情选择器（`web/packages/propel/src/emoji-icon-picker/emoji/emoji.tsx` 的 `EmojiPicker.Root`，来自 `frimousse` 0.3.0）没有传 `emojibaseUrl`、`emojiVersion`，`frimousse` 于是从 `https://cdn.jsdelivr.net/npm/emojibase-data@latest` 取表情数据，版本不固定；
- 标注块的默认图标是 `https://cdn.jsdelivr.net/npm/emoji-datasource-apple/img/apple/64/1f4a1.png`（`web/packages/editor/src/extensions/callout/utils.ts:19`）。

条款怎样适用（例如集中的修改说明是否足够、5(d) 对原版界面的例外）是法律解读，由负责人在本 M 定。
- **时点**：任何对外的网络部署之前，最迟本 M 发布；propel 的对应源码（M1/P5 的交接）也按这个时点，不只看本 M 的排期。
- **关闭条件**：
  - 三条逐项验收，结论写进本 M 的 review，负责人的解读写明；
  - 页面上的源码入口指向运行的提交，并能取得完整的对应源码（含 propel）；
  - jsDelivr 的两类请求改为自托管的固定版本，或者明确告知用户并接受，写进 review。
- **处理结果（M8/P7c，M1-5）：** 三条逐项验收，负责人的解读（2026-12-03，[M8 设计](../M8-design.md) §15 E）写进[前端改动清单](../../frontend-changes.md) 1.7 与 README“版权”：第 5(a) 条以 `NOTICE`、前端改动清单与 git 历史的集中说明为足够；第 5(d) 条适用原程序界面没有法律声明的例外（Plane 的界面没有），不另加；第 13 条——帮助菜单在“API 文档”之后加“源代码”，新标签页（`noopener,noreferrer`）打开 `GET /api/v0/instance` 的 `source_url`：配置 `instance.source_url` 的模板（默认 `https://github.com/open-nerve/NerveProject/tree/{commit}`）换上运行的提交，提交不明时回落到仓库首页，改了代码再部署的设成自己的源码（M8/P7c 的 T7、T8，`2cc29385`、`c4052ce4`、`ab117904`；K13 的接口版与页面版调同一个断言）；完整的对应源码含 propel（[M1/P5 的交接](M1-P5-brand.md)的处理结果）。jsDelivr 的两类：表情数据（M3/P10，下面一节）与标注块的默认图标（M4 改为原生表情，[M4 交接](M4-closeout.md#M8-06) M8-06）都已不请求第三方；P7c 以三层核：CSP（不放宽）、`tools/keywords.json` 的 `web-absolute-urls`（网页的源码与公开文件里新的 `http(s)://`、`ws(s)://` 与不带协议的 `//主机` 要么在允许的主机里、要么带理由登记；范围见 [P7c spec](../specs/P7c-measure-agpl.md) §2.6）与一次以构建的路由清单为准的全应用巡检（46 个有路径的路由、51 站，每页没有发往别处的请求、没有 CSP 违规，在默认套件，T10 `152dd7ba`）；构建产物的主机普查里 18 个主机都不会被请求。证据：[P7c 阶段记录](../reviews/P7c-measure-agpl-review.md) §4.6–§4.8。本节关闭。

## 界面文字的中文覆盖

M1 收尾的浏览器核对看到 zh-CN 界面上有英文（[收尾 spec](../../M1-frontend-trim/specs/closeout.md) 2.10 的 I2）。来源是 Plane 原有的、没有经过 `t()` 的英文字面量：`web/apps/web` 的 `.tsx` 里粗略找到约 457 处，最多的是工作项、项目、模块、导览、收集箱、迭代，例如 "First day of the week"、"Search commands..."、活动迭代卡片上各状态组的 "Completed"、"3 Work items"。另一种来源（zh-CN 的值与英文相同）已在收尾里译完，剩下的是不用翻译的 URL、ID、Webhooks 和示例邮箱。
- **谁改谁接**：M2–M7 把改到的界面文字接入 `t()`，中英文一起写；
- **关闭条件**：本 M 发布之前 zh-CN 界面上没有未翻译的界面文字，核对的方法（脚本或浏览器核对）写进本 M 的 review。

来源：[M1 收尾 spec](../../M1-frontend-trim/specs/closeout.md)第 4 节、第 8 节，2.9 的 Important 3、2.10 的 I2。

## 处理结果（M3/P10）

- **发往 jsDelivr 的请求：表情选择器的数据**（完成）：表情选择器不再请求 jsDelivr，数据是 Nerve 自己提供的固定版本。`emojibase-data` 15.3.2 是 web 应用的开发依赖（版本由 `pnpm-workspace.yaml` 的 catalog 固定）；构建时一个 Vite 插件（`web/apps/web/emojibase.ts`）把 `en/data.json`、`en/messages.json` 写到 `/assets/emojibase/15.3.2/en/`，Nerve 和其余的资源一起嵌入、提供它们；`EmojiPicker.Root` 传 `emojibaseUrl`（`EMOJIBASE_URL`，`web/packages/propel/src/emoji-icon-picker/emoji/emoji.tsx`）。一个 vitest（`web/apps/web/emojibase.test.ts`）核对选择器的地址与构建写出的地址和版本一致；P1、P3 的页面版本打开表情选择器，没有发往别处的请求（`requestsElsewhere`），没有 CSP 违规（[M3/P10 spec](../../M3-workspace-project/specs/P10-web-project-pages.md) 2.1）。

关闭条件中"jsDelivr 的两类请求改为自托管的固定版本"一项至此做完一半：剩下标注块的默认图标（`web/packages/editor/src/extensions/callout/utils.ts:19`）。本节的其余各项不变，状态保持 `open`。

来源：[M3/P10 spec](../../M3-workspace-project/specs/P10-web-project-pages.md) 第 7 节。
