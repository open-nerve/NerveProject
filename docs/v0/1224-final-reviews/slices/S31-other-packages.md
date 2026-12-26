# S31 其余前端包

## 1. 范围与读法

被审的树是 `6aa1afaa`，范围是 `web/packages/` 下除 `editor` 之外的 11 个包：`api-client`、`constants`、`hooks`、`i18n`、`propel`、`shared-state`、`tailwind-config`、`types`、`typescript-config`、`ui`、`utils`。清单 413 个源文件、29877 行，测试 19 个文件、2238 行。

- **源码全读**（约 323 个文件、17350 行，逐行读过）：
  - `utils` 65 个文件 3972 行（`work-item-filters/configs/filters/` 的 `module.ts`、`priority.ts` 是对着 `cycle.ts`、`label.ts` 的全量 diff 读的）；
  - `shared-state` 18 个文件 1850 行；
  - `ui` 54 个文件 2884 行；
  - `constants` 38 个文件 2179 行、`types` 40 个文件 1270 行（常量表读了结构与每一项的键，值没有逐个核对界面）；
  - `hooks` 8 个、`api-client` 4 个（不含生成的 `schema.gen.ts`）、`tailwind-config` 3 个、`typescript-config` 5 个；
  - `i18n` 的机制 15 个文件约 440 行（`scripts/sync-check.ts`、`constants/`、`core/`、`hooks/`、`provider/`、`types/` 与配置）；
  - `propel` 的逻辑部分约 63 个文件 3600 行：`button`、`icon-button`、`calendar`、`card`、`charts`、`context-menu`、`emoji-icon-picker`（两份图标名单除外）、`emoji-reaction`、`empty-state` 的组件与注册表、`menu`、`pill`、`popover`、`scrollarea`、`spinners`、`tab-navigation`、`toast`、`tooltip`、`utils`、`animated-counter`；`icons/` 里读了 `index.ts`、`icon-wrapper.tsx`、`type.ts`、`priority-icon.tsx`、`cycle/helper.tsx`、`cycle/cycle-group-icon.tsx`、`module/module-status-icon.tsx`、`state/helper.tsx`、`state/state-group-icon.tsx`、`state/progress-circle.tsx`。
- **略看、没有逐行读**（约 90 个文件、12500 行，照准则属数据）：
  - `i18n/src/locales/` 的 36 个语言文件 5698 行：没有逐行读；用脚本对拍了 en 与 zh-CN 的 1887 个键、ICU 占位符、值相同的项，再按词查了几种叫法（见 S31-09）；
  - `propel/src/empty-state/assets/` 下三个目录的 28 个插图文件 4844 行：只看了导出名与注册表的对应；
  - `propel/src/icons/` 其余约 23 个图标文件约 740 行：只看文件名与签名；
  - `emoji-icon-picker/lucide-icons.tsx`（321 行）、`material-icons.tsx`（608 行）只看开头；`styles/react-day-picker.css`（313 行）没读。
- **测试**（19 个文件 2238 行，读约 1080 行、48%）：全读 `api-client/test/client.test.mjs`（235 行）、`utils` 的 `project.test.ts`、`work-item/base.test.ts`、`keyboard.test.ts`、`next-path.test.ts`、`auth.test.ts`、`datetime.test.ts`、`i18n/src/core/set-language.test.ts`；读了一部分 `utils/src/planning.test.ts`（1–200 行）、`string.test.ts`（44–95 行）、`ui/src/dropdowns/select-contract.test.tsx`（1–104 行）、`ui/src/modals/modal-core.test.tsx`（88–175 行）、`headlessui-transition.test.tsx`（1–60 行）；其余 6 个（`file.test.ts`、`constants` 三份、`i18n/src/constants/language.test.ts`、`keep-focus.test.ts`）只看了用例名。
- **跟出切片读过的**（只为确认本片函数的调用方，不在这里评价）：`web/apps/web/core` 里 `work-item-filters/filters-hoc/base.tsx`、`use-view-update.ts`（60–130 行）、`hooks/use-page-filter-expression.ts`、`core/sidebar/use-page-row-choices.ts`、`cycles/active-cycle/use-enter-filtered.ts`、`project/dropdowns/order-by.tsx`、`store/project/project.store.ts`（170–200 行）、`lib/wrappers/authentication-wrapper.tsx`（50–100 行）、`inbox/content/header/status-chip.tsx`、`workspace/settings/workspace-details.tsx` 的表单几行、`hooks/use-platform-os.tsx`、`hooks/work-item-filters/use-work-item-filters-config.tsx` 的 `isEnabled`/`label` 各行；后端的 `workspace/domain/workspace.go:164-180`（`checkName`）与 `project/adapter/postgres/queries/projects.sql:54`（列表的次序）。
- **文档**：`v0-design.md:145`（时间用 RFC 3339 UTC、日期用 `YYYY-MM-DD`）；M1 设计 §3.10（`@makeplane/propel` 保留为第三方依赖）；M8 设计 §14 的交接表（`M8-design.md:636-720`：M1-4、M1-6、M3-10 至 M3-16）；M3 收尾 spec 的 C12-3 与 F9；M7 P4 spec `:171`（日历日经 `getDate` 的裁定）、P5a spec `:190`、R10、R13。另按关键词在 `docs/v0` 里查了 `renderFormattedDate`、`validateWorkspaceName`、日期本地化、未翻译、接收/收集。
- **跑过的**：没有跑任何已有的测试文件。为定论跑过几条一次性的探针：在 `web/packages/utils` 下用 `node --input-type=module -e` 调已安装的 `date-fns`、`lodash-es`、`tailwind-merge` 与这个包已有的 `dist/index.js`（不是我构建的，时间晚于检出）；另有两个只读的 Python 脚本（查包的导出有没有使用方、对拍两种语言文件）放在会话的临时目录里，不在仓库内。没有往源码树里写任何文件。照实说明：准则对前端只写了“可跑单个已有的测试文件”，这些探针不是测试文件，记在这里供复核者判断。
- **静态扫描**：`findings.tsv` 里本片 58 条。`no-cycle` 两条（`utils/rich-filters/operations/transformation/core.ts:14` 与 `shared.ts:9`）成立，见 S31-07；`complexity` 四条里 `work-item/base.ts:76` 的 30 是 14 个 `??` 的一张表，没有代价，`menu.tsx:36` 见 S31-10；`no-console` 18 条里 12 条在富筛选，属 S31-10；`max-lines-per-function` 的 17 条里 13 条是插图；`no-array-index-key` 三条的列表都不重排，没有代价；`no-explicit-any` 九条没有真实的代价。`clones.txt` 的三条（`cn`、`card` 的两份）成立，见 S31-04。

## 2. 结论

这一片分两种质地。Nerve 自己重写过的部分是好的：`utils` 的 `planning.ts`、`string.ts` 的邮箱规则、`url.ts`，`ui` 的 `ModalCore`、三个下拉框与右键菜单，`i18n` 的机制与对拍脚本，`api-client` 对契约的核对，都有清楚的注释、对着后端的测试，包之间的依赖方向也是单向无环的（`api-client ← types ← constants ← utils ← shared-state / propel ← ui`）。没有找到阻塞。

要紧的三件事都在从 Plane 原样带来、没有被重写过的工具函数里。第一，`renderFormattedDate` 把带时刻的时间戳按 UTC 日显示，又常与按本地时区算的 `renderFormattedTime` 拼在一起，东八区每天 0 点到 8 点、美洲每天傍晚之后，接口调用记录、Webhook 投递、评论与动态、令牌、表格的“创建于”等十几处的日期差一天（S31-01，重要）。第二，项目列表“按创建时间降序”根本没有排（S31-02）。第三，页面对工作区名字的校验比后端严得多，“研发部（上海）”“R&D”这样的名字在页面上建不了，经接口起了这种名字的工作区在设置页什么都存不了（S31-03）。三处恰好都没有直接的单测（S31-08）。

结构上，同一个东西有几份的情况比较多（`cn`、`Card`、`usePlatformOS`、四个角色枚举、三套组件库里的菜单与浮层，S31-04、S31-05），富筛选的 store 还带着 Plane 企业版留下的空壳抽象（S31-07）。它们不挡发布，但已经在让应用一侧写绕行的代码。在这一片上继续迭代是可以的；动日期、筛选、角色之前先看 S31-01、S31-04、S31-07 列的位置。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S31-01 | 重要 | 缺陷 | 高 | `renderFormattedDate`/`getDate` 把带时刻的时间戳按 UTC 日读，与本地时刻拼在一起；十几处界面每天有几小时日期差一天，“今天创建”的筛选与暂缓剩余天数同根因 |
| S31-02 | 一般 | 缺陷 | 高 | `orderProjects` 的 `-created_at` 按 `!p.created_at` 排，等于不排；项目列表“创建时间 降序”显示的是服务器的手动次序 |
| S31-03 | 一般 | 缺陷 | 高 | `validateWorkspaceName` 比后端的规则严得多：含标点的名字页面上建不了，经接口起的这种名字让设置页整张表单存不了 |
| S31-04 | 一般 | 架构 | 高 | 同一个东西的几份：`cn` 两份、`Card` 两份、`usePlatformOS` 三份、角色枚举四个（两个同名）、`TIssuePriorities` 三处、`CORE_EXTENSIONS` 一份已死且已漂移、状态组颜色两张值不同的表 |
| S31-05 | 一般 | 架构 | 中 | 三套组件库并存，菜单、右键菜单、浮层、提示各有两份；键盘、输入法、弹窗内的修正只在 `@nerve/ui` 的那一份上 |
| S31-06 | 一般 | 性能 | 高 | `useTranslation()` 每次渲染返回新的 `t`；应用里 17 处把 `t` 放进依赖数组的记忆全部失效，其中三处每次渲染重挂副作用 |
| S31-07 | 一般 | SOLID | 中 | 富筛选的 store 与工具带着只剩 AND 一种分组的空壳抽象；读方法包在 `action` 里、没有“标记已保存”的方法，应用一侧已在绕行 |
| S31-08 | 一般 | 测试 | 高 | 出错的三处都没有直接的单测，应用的测试把 `renderFormattedDate` 替掉了；`shared-state` 与 `utils/rich-filters` 约 3000 行没有包内的测试 |
| S31-09 | 轻微 | 清理 | 高 | zh-CN 里同一个功能三种叫法（收集、收集箱、接收），“迭代”与“周期”一处不一致 |
| S31-10 | 轻微 | 清理 | 高 | 清理项合并：`cn` 里名实相反的校验函数与匹配不到的两个组、恒真恒假的守卫、没人读的字段与 prop、与 Base UI 不同步的本地开合状态、被转义坏的类名、放松的 tsconfig 等 |

### S31-01 `renderFormattedDate` 把时间戳按 UTC 日读，与本地时刻拼在一起

- **位置**：`web/packages/utils/src/datetime.ts:19-38`（`renderFormattedDate`）、`:187-207`（`getDate`，`:193` 取串的前 10 个字符）、`:85-100`（`renderFormattedTime`，`:87` 的 `new Date(date)`）、`:111-143`（`findTotalDaysInRange`、`findHowManyDaysLeft`）；`web/packages/utils/src/project.ts:45-49`（项目“创建时间”筛选）。调用方在别的切片，列在 `cross_slice_hints`。
- **现状与证据**：`getDate` 是为日历日（`YYYY-MM-DD`）写的：取串的前 10 个字符，读成本地那一天的 0 点（注释 `:181-186`，M7 P4 spec `:171` 也是照日历日裁定的）。但 `renderFormattedDate` 也被拿来显示时刻。后端的时刻是 RFC 3339 的 UTC（`v0-design.md:145`），前 10 个字符是 **UTC 的日期**；同一行里的时刻却用 `renderFormattedTime`，它走 `new Date()`，是本地时刻。传 `Date` 对象时 `getDate` 原样返回（`:191`），又是本地日：同一个函数对同一时刻的两种写法给出两个日期。
  - 探针（`TZ=Asia/Shanghai`）：时刻 `2026-12-23T23:30:00Z`，日期一半得 `Dec 23, 2026`，时刻一半得 `07:30`；真实的本地时刻是 12 月 24 日 07:30。
  - 探针（`TZ=Pacific/Pago_Pago`，UTC−11）：刚建的项目，本地是 12 月 23 日 21:54，显示为 `Dec 24, 2026 21:54`，“创建时间：今天”的筛选不含它（`shouldFilterProject` 答 false）。
  - 探针（`TZ=Asia/Shanghai`，当时本地 12 月 24 日 16:54）：暂缓到明天 0 点与暂缓到后天 0 点，`findHowManyDaysLeft` 都答 1；到大后天答 2。本地的 0 点在 UTC 是前一天的 16 点，前 10 个字符少一天。
- **触发条件与后果**：浏览器时区不是 UTC 的用户，在“本地日 ≠ UTC 日”的那几个小时里（东八区每天 0 点到 8 点，美国西部每天 16 点之后）产生或查看的时刻，日期显示差一天，时刻却是对的，读的人没有办法发现。受影响的界面：接口调用记录、Webhook 的投递记录与停用起点、评论与动态的时间提示、令牌的创建与到期时间、表格的“创建于”“更新于”两列、项目卡片与项目表单的“创建于”、成员加入日期、收集箱列表的日期。同根因的还有：项目列表“今天/昨天创建”的筛选漏掉或错放这几个小时里建的项目；视图列表按创建日的筛选；收集箱“还剩 N 天”对东半球的用户少算一天。接口调用记录与投递记录是排查问题用的，日期错一天的代价最实在。
- **建议**：让 `getDate` 只把恰好是 `YYYY-MM-DD` 的串当日历日（已有 `isInDateFormat`，`:209-212`），带时刻的串走 `new Date(串)` 读成本地时刻；或者另立一个显示时刻的函数，把十几处调用改过去，`renderFormattedDate` 的参数类型收窄成日历日。`findHowManyDaysLeft` 改用 `differenceInCalendarDays`（`work-item/base.ts:35` 已经这样用）。补上带时刻的串在东、西两个时区下的单测。工作量：小到中（函数本身一小时内，逐处核对调用方半天）。
- **裁定核对**：`getDate` 读日历日是有裁定的（M7 P4 spec `:171`，re-93 m15），不动。日期的本地化（英文月份、`calculateTimeAgo` 的英文）登记在 v0 之后（M8 设计 §14 的 M3-10），那是格式与语言，不是差一天。收集箱日期预设“本地日发成 UTC 日”已登记（M7 P5a R10、P2b R8），是筛选的取值，不是这里的显示。按 `renderFormattedDate`、时区、差一天在 `docs/v0` 里查过，没有“时刻的日期按 UTC 显示”的裁定；M3 收尾的 C12-3 反而把首页问候里“日期与时钟不在一个时区”当缺陷修过。

### S31-02 `orderProjects` 的 `-created_at` 不排序

- **位置**：`web/packages/utils/src/project.ts:73`；同函数 `:65-78`。
- **现状与证据**：`if (orderByKey === "-created_at") orderedProjects = sortBy(projects, [(p) => !p.created_at]);`。`created_at` 总有值，键全是 `false`，稳定排序原样返回。别的降序都是“升序再 `toReversed()`”（`:71`、`:75`），这一行不是。探针：三个项目按 1 月、3 月、2 月建，`created_at` 得 `1,3,2`，`-created_at` 得 `1,2,3`（输入的次序）。这个值到得了：项目列表的排序菜单选“创建时间”再点 Descending，发出的就是 `-created_at`（`web/apps/web/core/components/project/dropdowns/order-by.tsx:81`），`project.store.ts:198` 把它交给 `orderProjects`。
- **触发条件与后果**：工作区的项目页选“创建时间、降序”，列表显示的是服务器给的次序，即手动次序再按名字（`server/internal/modules/project/adapter/postgres/queries/projects.sql:54`），与创建时间无关；菜单上却打着“创建时间”的勾。
- **建议**：改成 `sortBy(projects, [(p) => Date.parse(p.created_at)]).toReversed()`，升序那一行也按时刻比（`planning.ts:126-128` 的注释说明了时刻的串不是字典序）。补一条七种取值各排一次的单测。工作量：小。
- **裁定核对**：查了 M3 设计与 P10 spec 里项目列表的排序，没有相关裁定；这是 Plane 原有的写法。

### S31-03 页面对工作区名字的校验比后端严得多

- **位置**：`web/packages/utils/src/validation.ts:26`（`COMPANY_NAME_REGEX`）、`:48-70`（`validateWorkspaceName`）、`:80-83`（`hasInjectionRiskChars`）。使用方：`web/apps/web/core/components/workspace/use-create-workspace.ts:146`、`workspace/settings/workspace-details.tsx:199`。
- **现状与证据**：后端的规则是：非空、至多 80 个字符（按 rune）、不含 NUL、是合法的 UTF-8、至少一个字母或数字、不含网址（`server/internal/modules/workspace/domain/workspace.go:164-180`，M3 设计 `:1465`）。页面的规则是：只许字母、数字、空白、`_`、`-`，另外点名拒绝 `< > ' " { } [ ] * ^ ! # %`，长度按 UTF-16 的 `length`。探针：`Acme, Inc.`、`R&D`、`研发部（上海）`、`Tom’s team`、`A.I. Lab` 都被拒，回答是写死的英文句子 `Workspace name can only contain letters, numbers, spaces, hyphens, and underscores`。文件头说这是“防 XSS、SQL 注入、模板注入”（`:8-14`），而名字在页面上经 React 转义、在后端经参数化查询，这层拦截没有安全上的作用。
- **触发条件与后果**：
  1. 在页面上建工作区或改名，名字里有逗号、句点、`&`、括号（全角的也算）、撇号等，被页面拒绝，后端本来是收的。中文的“××公司（研发）”就过不去。
  2. 经接口（脚本、别的客户端）建了这种名字的工作区之后，页面的工作区设置是一张表单，名字、规模、时区一起提交（`workspace-details.tsx:74-88`、`:295`），名字这一栏校验不过，改规模或时区也存不了，除非先把名字改掉。
  3. 提示是英文，不经 `t()`（这一点已登记，见下）。
- **建议**：删掉 `validation.ts`，页面只做“非空、至多 80、至少一个字母或数字”，其余交给后端的 422，页面已有把字段错误译成话的路（`use-create-workspace.ts` 的 `FIELD_ERROR_MESSAGES`）。若要留前端校验，照邮箱的做法给一份两边共用的样例（`api/testdata/email-address.json`，`utils/src/string.test.ts:79-85`）。工作量：小。
- **裁定核对**：查了 M3 设计（`:489`、`:1465`）与 P9 spec（`:78`、`:423` 只把 `validation.ts` 列为改过的文件），没有“页面比后端严”的裁定。未翻译的英文字面量登记在 v0 之后（M8 设计 §14 的 M1-6），所以第 3 点不单独报；这里报的是规则不一致。

### S31-04 同一个东西的几份

- **位置**：
  - `cn`：`web/packages/utils/src/common.ts:11-65` 与 `web/packages/propel/src/utils/classname.tsx:13-66`，55 行相同；`web/packages/ui/src/utils/classname.tsx:7` 再转出一次。应用里三个入口都有人用（`@nerve/utils` 190 处、`@nerve/ui` 2 处、`@nerve/propel/utils` 2 处）。
  - `Card`：`web/packages/ui/src/card/card.tsx`、`helper.tsx` 与 `web/packages/propel/src/card/card.tsx`、`helper.tsx`，除一行 import 外逐字相同；各有一个外部使用方（`modules/module-card-item.tsx:15`、`app/error/dev.tsx:12`）。
  - `usePlatformOS`：`web/packages/hooks/src/use-platform-os.tsx:9-40`（state 加 effect，首帧 `isMobile` 恒为 false）、`web/packages/ui/src/hooks/use-platform-os.ts:7-12`（每次渲染读 UA）、应用里的 `core/hooks/use-platform-os.tsx:36-38`（模块加载时算一次）。使用方 1、1、54。
  - 角色：`EUserPermissions` 在 `web/packages/constants/src/user.ts:14-19` 与 `web/packages/types/src/enums.ts:7-13` **同名各一个**，再加 `types/src/project/projects.ts:7-11` 的 `EUserProjectRoles`、`types/src/workspace.ts:7-11` 的 `EUserWorkspaceRoles`，四个枚举都是 20、15、5，对应契约里的一个 `WorkspaceRole: 5 | 15 | 20`。
  - `TIssuePriorities`：`constants/src/issue/common.ts:17`、`types/src/issues.ts:18`、`propel/src/icons/priority-icon.tsx:11`。
  - `CORE_EXTENSIONS`：`web/packages/utils/src/editor/common.ts:13-54` 是 `web/packages/editor/src/constants/extension.ts:7` 的拷贝，没有任何使用方（editor 内 45 个文件用的都是自己的那份），并且已经少了 `UNIQUE_ID` 一项。
  - 颜色表：`propel/src/icons/state/helper.tsx:18-26` 的 `STATE_GROUP_COLORS` 与 `constants/src/state.ts:29-57` 的 `STATE_GROUPS.*.color` 是同一个概念的两张表，五个值里四个不同（待办 `#60646C` 对 `#d9d9d9`）；`propel/src/icons/cycle/helper.tsx:14-21` 与 `constants/src/cycle.ts:18-39` 的四个值相同。
- **现状与证据**：见上；`clones.txt` 报了 `cn` 与 `card` 的三段。`propel` 已经依赖 `@nerve/utils`（`emoji-icon-picker/emoji-picker.tsx:9` 用它的 `isComposing`），`cn` 却另抄了一份。
- **代价**：下一次改 `cn` 的合并规则（比如设计令牌加一个字号或一种文字颜色，要进 `isCustomFontSize` 或 `CUSTOM_TEXT_COLORS`）要改两处，漏一处时 propel 里的组件与别处合并出的类名不同，没有测试会红。角色的四个枚举已经让应用写了绕行：`web/apps/web/core/store/user/permissions.store.ts:19` 的 `ETempUserRole = TUserPermissions | EUserWorkspaceRoles | EUserProjectRoles` 带着一条 TODO；两个同名的 `EUserPermissions` 在 TS 里是两个不相容的类型，导错包时报的是“同名类型不能互相赋值”。`CORE_EXTENSIONS` 的那份已经证明了拷贝会漂移。状态组的颜色有两个出处，改一处时图标与图表的颜色分家。
- **建议**：`propel` 的 `cn` 改为从 `@nerve/utils` 转出，删掉 `ui` 的 `Card`（或 propel 的，留一份）；`@nerve/hooks` 与 `ui` 内部的 `usePlatformOS` 都换成应用里那种模块级常量的写法并只留在 `@nerve/hooks`；角色只留一个枚举（或直接用契约的 `WorkspaceRole`），其余三个删除；`TIssuePriorities` 只留 `types` 的；删掉 `utils` 的 `CORE_EXTENSIONS`；颜色表让图标读 `constants` 的。都是纯机械的替换。工作量：中（角色枚举牵涉约 430 处引用，其余各一小时内）。
- **裁定核对**：M1 设计 §3.10 只裁定了 `@makeplane/propel` 作为第三方依赖保留，不涉及工作区内几个包之间的重复。负责人的要求里有“没有兼容层、类型来自 OpenAPI”，四个角色枚举与它相背。没有查到保留这些重复的裁定。

### S31-05 三套组件库并存，同一种控件有两份

- **位置**：`web/packages/ui/src/dropdowns/custom-menu.tsx`（44 个使用方）对 `web/packages/propel/src/menu/menu.tsx`（1 个：`navigation/tab-navigation-overflow-menu.tsx:13`）；`web/packages/ui/src/dropdowns/context-menu/root.tsx`（9 个）对 `web/packages/propel/src/context-menu/context-menu.tsx`（1 个）；`web/packages/ui/src/popovers/popover.tsx`（4 个）对 `web/packages/propel/src/popover/root.tsx`（4 个，另有两个表情选择器在包内用）；`web/packages/propel/src/tooltip/root.tsx`（7 个）对 npm 的 `@makeplane/propel/components/tooltip`（58 个）；`web/packages/propel/src/pill/pill.tsx`（2 个）对 `@makeplane/propel/components/pill`（6 个）。
- **现状与证据**：应用同时从三处取界面组件：npm 上的 `@makeplane/propel` 0.3.0（图标 352 处、输入框、提示等）、工作区里的 `@nerve/propel`（Base UI 一系）、工作区里的 `@nerve/ui`（Headless UI 加 popper 一系）。Nerve 对键盘、输入法与弹窗的修正都做在 `@nerve/ui` 的那一份上，并且有测试：`custom-menu.tsx:86-91`、`:100-105` 的输入法判断，`:106` 的 `modal={!insideModal}`，`context-menu/root.tsx:40-44`、`:71-77` 的焦点归还与键盘打开，`modals/modal-core.tsx:96-100` 的 Escape 归属。`@nerve/propel` 的 `Menu` 没有这些，还留着一份与 Base UI 的开合不同步的本地 `isOpen`（`menu.tsx:60-82`，见 S31-10），它的 `TMenuProps` 有 28 个 prop，唯一的使用方传了 6 个（含 `children`）。
- **代价**：下一次要加一个带菜单或浮层的地方时，有两到三个同名的组件可选，选到 `@nerve/propel` 的那份就没有输入法、弹窗内不抢顶层这些保证，并且类型上、测试上都不会提醒。修一个菜单的行为（比如 M3-16 一类的可及性修正）要先弄清修的是哪一份、另一份要不要跟。
- **建议**：定一条规则并写进 `web/packages/ui` 的说明：菜单、右键菜单、选择框、弹窗只用 `@nerve/ui` 的；把 `@nerve/propel` 的 `Menu`、`ContextMenu` 各自唯一的使用方迁到 `@nerve/ui`，然后删掉这两份与 `Card`；`Tooltip`、`Pill` 两份里选一份。不必一次做完，先迁只有一两个使用方的。工作量：中。
- **裁定核对**：M1 设计 §3.10 保留 npm 的 `@makeplane/propel`，§3.10 末与 `:692` 说“需要改设计令牌时再评估并入源码”；没有关于 `@nerve/propel` 与 `@nerve/ui` 之间分工的裁定。M8 设计 §14 的 M3-11 至 M3-16 登记的是这些组件的文字与可及性，不是它们的重复。把握取“中”：两套底层库并存也可能是有意的过渡，文档里没有写。

### S31-06 `useTranslation()` 每次渲染返回新的 `t`

- **位置**：`web/packages/i18n/src/hooks/use-translation.ts:39-50`（`:46-47` 的内联箭头函数）。
- **现状与证据**：react-i18next 的 `t` 在语言不变时是稳定的，这里每次渲染都包一个新的箭头函数再返回。应用里单行写出的依赖数组中有 17 处含 `t`（`useCallback`、`useMemo`、`useEffect`），全部每次渲染失效；其中 `web/apps/web/core/hooks/use-refusal-toast.ts:46` 的 `useJoinRefusalWarning` 以 `[t]` 记忆，它与同文件 `useRefusalToast`（应用里 84 处调用，每次返回新函数）的返回值又进了别处的依赖数组，不稳定就这样传开。读到的三处副作用：
  - `web/apps/web/core/components/issues/issue-layouts/calendar/day-tile.tsx:118`：日历每个格子的拖放目标每次渲染注销再注册一次；
  - `web/apps/web/core/components/issues/issue-layouts/list/list-group.tsx:138-187`：列表每个分组的拖放目标同样（依赖里有 `t` 与 `warnRefusal`）；
  - `web/apps/web/core/components/work-item-filters/filters-hoc/use-view-update.ts:125`：`onViewUpdate` 每次是新的，`:126-129` 的 `useMemo` 随之失效，`updateViewOptions` 每次是新对象，`filters-hoc/base.tsx:82-103` 的 `useLayoutEffect` 于是在父组件每次渲染时都跑一遍 `getOrCreateFilter`（写一次 MobX 的 `expressionOptions`）与 `setCurrent`（多一次渲染）。
- **代价**：没有读出错误的行为：应用里用 ref 挡住了重复的提示（`workspace-notifications/root.tsx:125-134`、`inbox/content/root.tsx:146-160` 的 `said`），`use-view-update.ts:69-72` 的注释也写明拿到的是“每次渲染都是新的”函数而用 ref 存它。代价是白做的渲染与副作用、调用方各写一份的防护，以及一个陷阱：下一次有人写 `useEffect(() => { 取数或提示 }, [t])`，它会每次渲染都跑。视图页的那条链离死循环只差“父组件也观察 `expressionOptions`”一步。
- **建议**：`useTranslation` 里用 `useCallback` 把包装函数固定在 react-i18next 的 `t` 上，返回值用 `useMemo`。五行之内。工作量：小。
- **裁定核对**：`use-translation.ts:15-20` 的注释说明了包装的理由（挡住 ICU 返回对象），没有提稳定性；`docs/v0` 里没有相关裁定。

### S31-07 富筛选的 store 带着空壳抽象，应用一侧已在绕行

- **位置**：`web/packages/shared-state/src/store/rich-filters/filter.ts`（541 行）、`filter-helpers.ts`（257 行）、`config-manager.ts`、`work-item-filters/adapter.ts`、`filter.store.ts`；`web/packages/utils/src/rich-filters/` 下的 `types/shared.ts:22-41`、`operations/transformation/shared.ts:19-25`、`operations/transformation/core.ts:14`、`operations/traversal/core.ts:32-39`、`operations/comparison.ts:54`；`web/packages/constants/src/rich-filters/option.ts:12-17`。
- **现状与证据**：这套代码来自 Plane，原本要支持 AND、OR、NOT 三种分组与企业版的自定义属性；裁剪之后只剩 AND，骨架没有收：
  - 只有一个分支的分派：`processGroupNode` 的 handlers 只有 `onAndGroup`（`types/shared.ts:12-30`）；`transformGroup` 只是转给 `transformGroupWithChildren`，并因此让 `transformation/core.ts` 与 `shared.ts` 互相导入（扫描的两条 `no-cycle`）；`FilterInstanceHelper._addConditionByOperator` 是一个 case 的 `switch`（`filter-helpers.ts:226-238`）；`restructureExpressionForOperatorChange` 名为重组，实际只改一个字段（`:206-215`）。
  - 没有人读或走不到的东西：`configOptions`、`TConfigOptions`、`DEFAULT_FILTER_CONFIG_OPTIONS`（写入 `config-manager.ts:83`，全仓库没有读者）；`TreeTraversalMode.GROUPS`；`comparison.ts:54` 的 `child.child`（NOT 分组的形状）；`adapter.ts:175` 放行 `customproperty_` 前缀；`filter.store.ts:21` 的 `showOnMount` 没有任何调用方传。
  - 职责：`FilterInstance` 同时管表达式、与初值的比较、筛选条的显隐、保存与更新视图的选项与回调、配置的注册表；541 行里接口把每个成员声明一遍、类再用 `IFilterInstance<P, E>["x"]` 引一遍，加上逐成员的 JSDoc，实际逻辑约 200 行。
  - 两处已经让应用绕行：读方法 `findConditionsByPropertyAndOperator`、`findFirstConditionByPropertyAndOperator` 被包在 `action` 里（`filter.ts:317-336`），而 MobX 的 action 不追踪依赖，在 observer 的渲染里调用它不会订阅表达式，`web/apps/web/core/components/core/sidebar/use-page-row-choices.ts:17-21` 因此自己用 `allConditions.find` 重写了一遍并在注释里说明。store 没有“把当前表达式记为已保存”的方法（`_resetInitialFilterExpression` 是私有的，`:523-525`），`resetExpression` 又总是通知 `onExpressionChange`（`:301-309`），`web/apps/web/core/hooks/use-page-filter-expression.ts:27`、`:44-57` 于是一边用 ref 挡回调、一边 `runInAction` 直接写 `filter.initialFilterExpression`。
- **代价**：下一次要给筛选加一种运算（比如“不属于”）或一种字段类型时，读懂“加一个条件”要穿过 `filter.store.ts → filter.ts → filter-helpers.ts → utils/…/manipulation/core.ts → factories/nodes/core.ts` 五个文件，其中两层只是转手；容易错成在 observer 里调 `findFirst…` 而界面不更新，或者在确认回来时调 `resetExpression` 而触发再存一次。
- **建议**：分两步，行为不变。第一步删空壳：`processGroupNode`、`transformGroup`（消掉循环）、`TreeTraversalMode`、`configOptions` 一组、`customproperty_`、`showOnMount`、`FilterInstanceHelper` 并回 `FilterInstance`（显隐留一个字段即可）。第二步补两个方法：读方法去掉 `action` 包装（或改 `computedFn`），加一个公开的 `markSaved()`，`resetExpression` 加一个不通知的选项，然后把应用的两处绕行换掉。工作量：中（一天之内；应用里有 11 个测试文件引用到这套 store 或它的工具函数，可以兜住大部分）。
- **裁定核对**：查了 M4 设计与 P13 的 spec、M6 P3b、M7 P6b 里筛选的部分，裁定的是筛选的词、存储格式与页面行为，没有关于这套 store 的结构的裁定。总体设计 §6.1、§6.3 明确不要过度设计。把握取“中”：我没有读应用里全部的使用方（属 S24），绕行只确认了上面两处。

### S31-08 出错的三处都没有直接的单测；富筛选约 3000 行没有包内的测试

- **位置**：`web/packages/utils/src/project.test.ts`（23 行）、`datetime.test.ts`（24 行）；`web/packages/shared-state/package.json:14-21`（没有 `test` 脚本）；`web/packages/utils/src/rich-filters/`（21 个文件 1202 行，没有测试文件）。
- **现状与证据**：
  - `project.test.ts` 只测 `projectIdentifierSanitizer`，`orderProjects`、`shouldFilterProject` 没有用例（S31-02 因此留到现在）。
  - `datetime.test.ts` 的三条都是日历日；`renderFormattedDate` 对带时刻的串、`renderFormattedTime`、`findHowManyDaysLeft`、`calculateTimeAgo`、`formatDateRange` 没有用例。
  - `validateWorkspaceName` 没有用例，也没有像邮箱那样与后端共用的样例。
  - 应用一侧的组件测试把 `renderFormattedDate` 整个替掉（`web/apps/web/core/components/api-call/call-list.test.tsx:36`、`web-hooks/deliveries/deliveries-list.test.tsx:43`，都写成 ``(at) => `date(${at})` ``），所以 S31-01 在两层测试里都看不见。
  - `shared-state` 的 1850 行与 `utils/rich-filters` 的 1202 行（其中遍历、变换、比较等树操作约 850 行）没有包内的测试，只经应用里 11 个组件与 store 的测试间接走到。
  - `satisfiesDateFilter`、`generateCalendarData`、`sortBySelectedFirst`、`joinUrlPath`、`getIconForLink` 没有直接的用例。
- **代价**：这一片里读出的三个缺陷都落在没有直接用例的函数上，不是巧合。下一次改 `getDate` 或 `orderProjects` 时没有东西报红；富筛选的树操作要改（S31-07）时，只能靠应用层的大测试定位到某个纯函数。
- **建议**：先补与 S31-01 至 S31-03 的修复一起的用例（时刻在 `TZ` 东、西两个时区下的日期；七种项目次序；工作区名字对着后端的规则）。`planning.test.ts:125` 已有“在西区时区跑”的写法可以照搬。富筛选补一份针对 `removeNodeFromExpression`、`sanitizeAndStabilizeExpression`、`deepCompareFilterExpressions` 与适配器往返的表驱动测试即可，不必追覆盖率。工作量：中。
- **裁定核对**：没有相关裁定。替身用量偏大的总体情况属 S34，不在这里展开。

### S31-09 zh-CN 里同一个功能三种叫法

- **位置**：`web/packages/i18n/src/locales/zh-CN/common.json:289`、`navigation.json:19`、`errors.json:73-76`、`project.json:223-224`、`power-k.json:78`（“收集”）；`inbox.json:29`、`:58-61`、`:73-74`、`:80`（“收集箱”）；`project-settings.json:112-116`、`empty-state.json:57`、`:65`（“接收”）；`project.json:312`（“迭代”，别处 83 处都是“周期”）。
- **现状与证据**：英文都是 Intake。侧栏与错误提示叫“收集”，收集箱页面里叫“收集箱”，项目设置里开关它的那一项叫“接收”“启用接收”，空状态里是“记录接收请求”。归档项目的确认框说“工作项、迭代、模块”，而导航与页面都叫“周期”。
- **代价**：用户在侧栏看到“收集”，到项目设置里找不到同名的开关；错误提示说“此项目未开启收集”，设置里要开的却是“接收”。
- **建议**：定一个词（文档里一直用“收集箱”），把十几处值改齐；`project.json:312` 的“迭代”改“周期”，或反过来全改“迭代”。可以给对拍脚本加一张禁用词表。工作量：小。
- **裁定核对**：M8 设计 §14 的 M1-6 登记的是“没有未翻译的文字”，M3 收尾的 C12-2 曾把“工作空间”统一成“工作区”，是同一类修正的先例；这几个词没有登记。两种语言的键、占位符已由 `scripts/sync-check.ts` 守着，我用脚本对拍的 1887 个键没有缺失，值与英文相同的只有邮箱占位符、URL、Webhook 等 6 项，都合理。

### S31-10 清理项（合并）

- **`cn` 的配置读起来与做的事相反**（`utils/src/common.ts:12-13`、`:42-63`，propel 的那份相同）：`isCustomTypography` 的正则前有一个 `!`，对排版类返回 false；`custom-typography`、`custom-text-color` 两个组因此匹配不到它们名字说的东西，`text-primary` 实际落在 tailwind-merge 自带的 `text-color` 组里。探针：现在用到的组合（`text-13` 配 `text-primary`、排版类配颜色、两个颜色互相覆盖）结果都对；但标准字号会被当成颜色，`cn("text-sm", "text-primary")` 得 `text-primary`。代码里目前没有人用 `text-sm` 这一类（查过，用到的十个数字字号都在表里），所以不出错。建议把函数改名并删掉两个空组，补三四条断言。
- **守不住的守卫**：`datetime.ts:197` 的 `isNumber(year)` 对 NaN 也是 true，`getDate("abc")` 返回 Invalid Date 而不是 undefined；`:157` 的 `if (!parsedTime)` 挡不住 Invalid Date，`calculateTimeAgo("not-a-date")` 抛 `RangeError`；`ui/src/header/header.tsx:62` 的 `variant === undefined` 恒假（上下文的默认值是 null）；`shared-state/.../config-manager.ts:194` 的三元对常量判真；`hooks/src/use-local-storage.tsx:10` 同一个条件写了两遍。
- **算了没人读的**：`utils/src/calendar.ts:56-67` 给每个格子算 `week`、`is_current_week`、`is_today`，应用只读 `is_current_month`；其中 `getWeekNumberOfDate`（`datetime.ts:170-179`）按 24 小时整除，在有夏令时的时区会差一。`types/src/charts/index.ts` 的 `customTooltipContent`、两个 `strokeColor`、`xAxis.dy` 没有被 `AreaChart` 读。
- **用不到的 prop 与状态**：`propel/src/tooltip/root.tsx:36-53`、`emoji-icon-picker/emoji-picker.tsx:31-46`、`emoji-reaction/emoji-reaction-picker.tsx:41-55` 里 `position`/`placement` 有默认值，`side`、`align` 两个 prop 永远走不到；`Tooltip` 的 `renderByDefault` 没有读者。`propel/src/menu/menu.tsx:60-82` 的本地 `isOpen` 只在点按钮时翻转，Escape、点外面、选中一项关掉菜单时不变，下一次点击会在菜单打开的同时调 `onMenuClose`（唯一的使用方没有传它，今天没有后果）；`menu/types.ts` 里 `className`、`input`、`chevronClassName`、`onOpen`、`placement`、`useCaptureForOutsideClick`、`closeOnSelect`、`portalElement` 八个 prop 没有被读。`ui/src/dropdowns/helper.tsx:19` 的 `maxHeight` 许 `xl`、`2xl`，只有 `CustomSearchSelect` 认；`CustomMenu` 收到 `2xl`（`workspace/sidebar/user-menu-root.tsx:64`）时不设上限。
- **坏掉的类名**：`propel/src/toast/toast.tsx:139` 的 `ease-&lsqb;cubic-bezier(…)&rsqb;` 是被 HTML 转义过的方括号，这条缓动不生效。`propel/src/calendar/root.tsx:24` 的 `weekStartsOn={props.weekStartsOn}` 与后面的 `{...props}` 重复。`ui/src/breadcrumbs/breadcrumbs.tsx:50-56` 在 `map` 里返回没有 key 的 Fragment。
- **筛选的两处小行为**：`utils/src/rich-filters/operations/comparison.ts:35` 比较多选的值时不排序，把一个选项取消再选回来（`["a","b"]` 变 `["b","a"]`）会让 `hasChanges` 为真、“更新视图”亮起（探针确认）；`shared-state/.../filter.ts:499-506` 的 `updateView` 在 `await` 之后、action 之外写 observable，且等待期间用户又改了条件时会把没存的改动记成已保存。`utils/src/filter.ts:44-45` 的 `last_7_days` 用 `>= -7`，含第 8 天。
- **放错包的**：`constants/src/rich-filters/option.ts` 整个文件是 store 的类型；`constants` 里还有函数 `filterActivityOnSelectedFilters`（`issue/filter.ts:296-303`）、`getRandomLabelColor`（`label.ts:20-23`）；`utils` 依赖 React 与图标库（`get-icon-for-link.ts`、`rich-filters/factories/configs/shared.ts:50-51`）。`constants/src/issue/filter.ts:29-40` 用 `[pageType: string]`、`[layoutType: string]` 做索引，`workspace_issues.layoutOptions.list` 这种不存在的项在类型上看不出来。
- **残留**：`types/src/search.ts` 是只有文件头的空文件，仍被 `index.ts:19` 转出；`types/src/index.ts:13` 的 TODO 指向 Plane 的一条分支；`types/src/view-props.ts:100` 的 `layout?: any`；富筛选里 12 处 `console.*`（`filter.ts:481`、`:492`、`:504`，`adapter.ts:42`、`:105`、`:193`、`:199` 等）把不该发生的情形吞成一句日志。
- **放松的类型检查**：`utils`、`ui`、`propel`、`shared-state` 四个包的 `tsconfig.json` 把基线的 `noUnusedLocals`、`noImplicitReturns`、`exactOptionalPropertyTypes`（各包不全相同）关掉了，正是逻辑最多的四个包。
- **建议**：都是顺手可改的，随 S31-04、S31-07 的整理一起做。工作量：合计中。
- **裁定核对**：oxlint 清零与各包上限登记在 v0 之后（M8 设计 §14 的 M1-4），`console.*` 与 `any` 属于它，这里只列有具体后果的几处；`tsconfig` 的放松不在那一条里。`AlertModalCore`、`CustomSearchSelect` 的英文默认值（M3-13、M3-14）、propel 里的英文（M3-11、M3-12）、`Toast.Close` 的可及（M3-16）已登记，不重复。

## 4. 架构与 SOLID

**边界与依赖方向。** 11 个包的依赖是单向无环的，我按实际的 import 数过：`api-client` 不依赖任何包；`types` 只依赖 `api-client`；`constants` 依赖前两者；`utils` 依赖前三者加 npm 的图标；`shared-state` 依赖 `constants`、`types`、`utils`；`propel` 同上；`ui` 在最上，依赖 `propel` 与 `utils`；`hooks`、`i18n` 独立。没有向上的导入。这是这一片最值得保留的一点。

**各包的职责是否名副其实。** `api-client`、`i18n`、`hooks`、`tailwind-config`、`typescript-config` 名副其实。`types` 里有运行时的值（七个枚举与 `WORK_ITEM_FILTER_PROPERTY_KEYS` 等八个常量），`constants` 里有类型与函数，`utils` 里有 React 组件的映射与筛选配置的工厂：三个包的分法是 Plane 的习惯，界线是“大致如此”。代价目前不大，因为依赖方向没有乱；但“这个类型该放哪”已经产生了两处同名的重复（S31-04）。负责人的要求是“类型来自 OpenAPI”：`types` 里与契约对应的东西大多已经改成从 `@nerve/api-client` 引（`IssueChange`、`TIssueRelationTypes` 等），剩下的是界面的类型，合理；角色的四个枚举是没有收干净的一处。

**未用的导出。** 我用脚本对每个包的导出在全部前端源码里查过使用方：除 `utils` 的 `CORE_EXTENSIONS`（S31-04）与 `propel` 的 `TModuleStatus` 之外，没有零使用的导出。约 100 个导出只在包内使用却从包的入口转了出去（富筛选的内部函数、`ui` 的 props 类型），没有实际的代价。要留意的是 knip 的门禁不查工作区包入口的导出，`CORE_EXTENSIONS` 就是这样留下来的（交 S36）。

**开闭。** `api-client/src/index.ts:35-63` 手抄了契约里“哪些路径、哪些参数是逗号分隔”的两张表，但 `test/client.test.mjs:191-235` 读真实的契约、对每个 GET 的每个数组参数各发一次请求来核对，漏改会红。这是“手抄的表配一个从源头推的守卫”的好例子，别处可以照搬。`constants/src/issue/filter.ts:108-128` 的 `withoutOwn` 从项目页的选项推出迭代页、模块页的选项，不抄第二遍，也有测试。

**接口隔离。** `ui/src/dropdowns/helper.tsx:10-27` 的 `IDropdownProps` 被三个组件共用，各自只认其中一部分（`maxHeight` 的两个值、`input`、`defaultOpen`、`onOpen`），见 S31-10。`propel` 的 `TMenuProps` 是更明显的一例（S31-05）。

**过度设计。** 富筛选一组，见 S31-07。`i18n` 相反，恰到好处：`use-translation.ts` 一个包装、`set-language.ts` 一个函数、`sync-check.ts` 一个脚本，各有注释说明为什么这样。

**值得保留的做法。** `utils/src/string.ts:61-135` 的邮箱规则与后端共用一份样例；`utils/src/planning.ts` 开头写明“状态是后端的、日期是日历日”，函数都是纯的；`ui/src/modals/modal-core.tsx` 与 `keep-focus.ts` 把“为什么这样处理焦点与 Escape”写在代码旁边并有测试钉住；`ui/src/dropdowns/select-contract.typecheck.tsx` 用 `@ts-expect-error` 钉住三个选择框的类型契约。

## 5. 测试

**有价值的。**
- `api-client/test/client.test.mjs`：只换掉传输层，URL 的拼法是真的；后半段对着契约逐参数核对（见第 4 节）。
- `utils/src/string.test.ts` 的 rule P 一段、`auth.test.ts`：对着后端的规则与样例，注释里写了后端文件的位置。
- `utils/src/planning.test.ts`：459 行，按函数分组，有“在 UTC 以西的时区跑”一条，名字读得懂。
- `ui` 的 `keep-focus.test.ts`、`modal-core.test.tsx`、`select-contract.test.tsx`：测的是行为（焦点在哪、Escape 归谁、`0` 与空串能不能被选中），不是实现。
- `constants` 的三份：把“侧栏有哪几项”“迭代页的选项是项目页去掉自己的”这些产品事实钉住，属于有意的快照，量小。
- `i18n/src/core/set-language.test.ts`：用真实的 i18next 实例与真实的语言文件，测了“先发的后到”的时序；为了扣住读取，它伸手到 `i18nInstance.services.backendConnector.backend.read`（i18next 的内部），升级 i18next 时可能要跟着改，文件头已写明意图。

**可以商量的。** `ui/src/modals/headlessui-transition.test.tsx`（173 行）测的是第三方库 Headless UI 的 `Transition` 在开发与生产两种构建下的行为，不是本仓库的代码；作为升级依赖时的哨兵有它的用处，但放在 `ui/modals` 下、名字又像是 `ModalCore` 的测试，建议文件头写明它守的是哪一次升级的哪一个行为。

**缺的。** 见 S31-08：`orderProjects`、带时刻的 `renderFormattedDate`、`findHowManyDaysLeft`、`validateWorkspaceName`，以及 `shared-state` 与 `utils/rich-filters` 的包内测试。`hooks` 的四个 hook 与 `propel` 没有任何测试；其中 `useOutsideClickDetector`（17 个使用方）与 `useLocalStorage`（约 8 个）值得各有几条。

**脆、重复、空转的。** 读过的部分里没有看到空转的断言或只测实现的用例。

## 6. 核过、没有问题的

- **`isValidNextPath` 与登录后的跳转**（`utils/src/url.ts:26-73`）：怀疑校验的是 trim 之后的串、用的却是原串。唯一的调用方先 `.trim()` 再校验、再用同一个值（`authentication-wrapper.tsx:56`、`:62`），并且走的是路由内的 `<Navigate>`。控制字符、`//`、反斜杠都挡了，有测试。
- **`cn` 对现在用到的类名**：见 S31-10 第一条，实际组合的结果都对。
- **筛选配置的英文标签**（`utils/src/work-item-filters/configs/filters/*.ts` 里的 `label: "Cycle"` 等）：怀疑中文界面露出英文。`createFilterConfig({ id, label: "…", ...params })` 里调用方的 `label` 在后，`use-work-item-filters-config.tsx` 的每一项都传了译好的 `label`，英文只是到不了界面的默认值。
- **筛选配置只注册不注销**（`config-manager.ts:135-152`）：怀疑换布局后旧的属性仍可选。调用方每次都给出全部属性并用 `isEnabled` 开关，`allAvailableConfigs` 按它过滤。
- **`findFirstConditionByPropertyAndOperator` 不追踪依赖**：只在 store 自己的 action 里用（`filter.store.ts:167`），应用的渲染里没有调它（见 S31-07）。
- **`updateFilterExpressionFromConditions` 对空条件静默返回**（`filter.store.ts:127-142`）：唯一的调用方总是传一个带值的条件（`use-enter-filtered.ts:47`）。
- **适配器解析失败时返回 null 再把空表达式通知出去**（`adapter.ts:36-45`、`filter.ts:301-309`）：外部表达式只由 `core/lib/issue-filters.ts:258-273` 生成，形状总是 `{and: [{单个键}]}`，解析不会失败。后端不存这种表达式（`plane-diff.md:240`，存的是 Nerve 自己的词），不存在“接口写入了页面读不懂的 OR”这种情形。
- **`csvListPaths`、`csvKeys` 是手抄的**（`api-client/src/index.ts:35-63`）：有对着契约的测试，见第 4 节。
- **`sync-check.ts` 与语言文件**：两种语言 18 个命名空间、1887 个键一一对应，没有一个键既是叶子又是前缀；ICU 占位符一致（脚本报的 8 条差异都是中文不需要复数分支）。
- **界面上的英文**（`CustomSearchSelect`、`AlertModalCore` 的默认文字，表格与成员列的 A/Z、New/Old，日历的月份与星期，表情与图标选择器的 Emoji/Icon/HEX，`Spinner` 的 Loading…）：都读到了，都在已登记的范围里（M8 设计 §14 的 M1-6、M3-10 至 M3-14），不报。
- **`ContextMenu` 每个实例一个全屏的 fixed 层**（`ui/src/dropdowns/context-menu/root.tsx:98-105`）：每个实例常驻一个全屏的层与全部菜单项，为的是打开前量尺寸；关着时 `inert` 且 `pointer-events-none`，不参与命中与可及树，行为上没有问题。工作项的每一行各挂一个（`issue-layouts/quick-action-dropdowns/project-issue.tsx:123`），只有表格布局按可见渲染，一页一百行就是一百个全屏层与几百个按钮；我没有量它的代价。一百行首绘的性能已登记在 v0 之后（M8 设计 §14 的 M5-06j），不当发现报，作为线索交 S22。
- **`ModalCore` 的 Escape 与嵌套**、**`keepFocusIn`**：逐行推过，各情形都有测试对应。
- **`shouldHighlightIssueDueDate`**（`utils/src/work-item/base.ts:24-39`）：用的是 `differenceInCalendarDays` 与日历日，没有 S31-01 的问题；“今天到期也标红”是 Plane 的原意。
- **`csvDownload` 点击后立刻撤销 Blob 地址**（`utils/src/file.ts:27-40`）：注释说明了依据，有测试；我没有在真实的 WebKit 上核过，记在这里，不当发现报。
- **`tailwind-config/index.css` 里与 propel 同名的 `scrollbar-sm/md/lg`**：注释写明了依赖的次序与失效时的现象，是有意的。

## 7. 复核

复核者没有看审查过程。先只看第 3 节各条的位置，从代码自己推了一遍，再对照审查者的说法。“重要”一条（S31-01）核了；“一般”七条都核了，其中三条缺陷与性能类的（S31-02、S31-03、S31-06）前两条跑了探针；“轻微”两条（S31-09、S31-10）没有核。

跑过的：没有跑任何已有的测试文件，没有往仓库里写任何文件。探针与审查者是同一种做法：在 `web/packages/utils` 下用 `node --input-type=module -e` 调这个包已有的 `dist/index.js`（2026-12-24 15:50 的构建，不是我构建的；核过里面 `getDate`、`findTotalDaysInRange`、`orderProjects`、`COMPANY_NAME_REGEX` 的文本与 `6aa1afaa` 的源码一致），用 `TZ` 换时区。这不是准则第 2 节写明的“单个已有的测试文件”，照实记在这里。计数用 `grep` 与一段只读的 Python，输出不落盘。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S31-01 | 成立 | 重要 | 跑 | 见下面“S31-01” |
| S31-02 | 成立 | 一般 | 跑 | `web/packages/utils/src/project.ts:73` 的键是 `!p.created_at`，全为 `false`，`sortBy` 是稳定排序，原样返回。探针：按 1 月、3 月、2 月建的 A、B、C，`created_at` 得 A,C,B，`-created_at` 得 A,B,C（输入的次序），`-name` 得 C,B,A。到得了：默认次序就是 `created_at`（`web/apps/web/core/store/project/project_filter.store.ts:126`），在默认上点 Descending 发出的正是 `-created_at`（`project/dropdowns/order-by.tsx:81`），经 `project.store.ts:198` 进 `orderProjects`；输入的次序是服务器的 `ORDER BY u.sort_order NULLS LAST, p.name`（`server/internal/modules/project/adapter/postgres/queries/projects.sql:54`）。`web/apps` 与 `web/packages` 里没有一个测试文件提到 `orderProjects`。没有查到裁定。只错一个列表的次序，不碰数据，维持“一般” |
| S31-03 | 成立 | 一般 | 跑 | 探针：`Acme, Inc.`、`R&D`、`研发部（上海）`、`Tom’s team`、`A.I. Lab`、`A/B`、`北京·上海` 都被 `validation.ts:61-63` 拒绝，`O'Reilly` 被 `:57-59` 拒绝；45 个增补平面的字（45 个 rune、UTF-16 长 90）被 `:53` 按长度拒绝，后端按 rune 数是收的。后端的规则照 `server/internal/modules/workspace/domain/workspace.go:164-180` 读，与它写的一致。设置页确是一张表单：名字的 `validate` 在 `workspace/settings/workspace-details.tsx:199`，提交只有 `:295` 的 `handleSubmit(onSubmit)` 一处，名字不过时 `onSubmit` 不会被调，规模与时区一起存不了。按 `validateWorkspaceName`、`validation.ts` 在 `docs/v0` 里查过，只有 M3 P9 计划 `:84` 删 `validateSlug` 的一行，没有“页面比后端严”的裁定。改个名字就能绕开，不碰数据，维持“一般” |
| S31-04 | 成立 | 一般 | 读、计数 | 逐项对过：两份 `cn` 用 `diff` 比，除一个空行外逐字相同（`utils/src/common.ts` 65 行、`propel/src/utils/classname.tsx` 66 行），“改合并规则要改两处”数下来就是两处；四个角色枚举的值都是 20、15、5，`constants/src/user.ts:14` 与 `types/src/enums.ts:7` 同名，`web/apps/web/core/store/user/permissions.store.ts:19` 的 `ETempUserRole` 与 TODO 在；`utils/src/editor/common.ts:13` 的 `CORE_EXTENSIONS` 在 editor 之外没有使用方，`diff` 出来比 editor 的那份少 `UNIQUE_ID`；两张状态组颜色表的值不同（`propel/src/icons/state/helper.tsx:21-25` 对 `constants/src/state.ts:29` 起）。`Card`、`usePlatformOS`、`TIssuePriorities` 三项没有逐个比 |
| S31-05 | 成立 | 一般 | 读、计数 | 使用方数过：从 `@nerve/ui` 取 `CustomMenu` 的非测试文件 44 个，取 `@nerve/propel/menu` 的 1 个（`navigation/tab-navigation-overflow-menu.tsx:13`）；`@nerve/ui` 的 `ContextMenu` 9 个，`@nerve/propel/context-menu` 1 个（`navigation/tab-navigation-visible-item.tsx:12`）。`ui/src/dropdowns/custom-menu.tsx:86-91`、`:100-106` 有输入法判断与 `modal={!insideModal}`，`propel/src/menu/menu.tsx` 与 `context-menu.tsx` 里 `grep` 不到这两样，`menu.tsx:60-82` 的本地 `isOpen` 在。“28 个 prop”没有逐个数。没有查到两个包之间分工的裁定；它自己取的“中”把握合适 |
| S31-06 | 成立 | 一般 | 读、计数 | `web/packages/i18n/src/hooks/use-translation.ts:45-49` 每次渲染返回一个新对象、里面一个新的箭头函数，没有 `useCallback`、`useMemo`。依赖数组含 `t` 的，我连跨行的一起数到 18 处（它写 17，差的一处不影响结论）。副作用的三处读过，`calendar/day-tile.tsx:78-118` 的拖放目标确以 `t` 为依赖；另有同类的第四处它没有列：`issue-layouts/kanban/kanban-group.tsx` 的拖放目标（依赖数组起于 `:164`，含 `t` 与 `warnRefusal`）。没有读出错误的行为，是白做的注销与注册，定“一般”合适 |
| S31-07 | 成立 | 一般 | 读 | 两处绕行都对得上：`shared-state/src/store/rich-filters/filter.ts:317-336` 的两个读方法包在 `action(...)` 里，`:176-177` 又在 `makeObservable` 里标成 `action`，MobX 的 action 不追踪依赖；全仓库只有 `work-item-filters/filter.store.ts:167` 一处在 store 内部调它，应用里的 `core/sidebar/use-page-row-choices.ts:17-21` 自己用 `allConditions.find` 重写并在注释里点了那个方法的名字。`_resetInitialFilterExpression` 是私有的（`:523-525`），`resetExpression` 末尾总是 `_notifyExpressionChange`（`:301-309`），`hooks/use-page-filter-expression.ts:27`、`:44-57` 用 ref 挡回调并 `runInAction` 直接写 `initialFilterExpression`。“加一个条件要穿过五个文件”数过：`filter.store.ts` → `filter.ts:343`（`addCondition`）→ `filter-helpers.ts:226-238`（单 case 的 `switch`）→ `utils/src/rich-filters/operations/manipulation/core.ts:27` → `factories/nodes/core.ts:37`，是五个；`types/shared.ts:12-30` 的 `processGroupNode` 确只有 `onAndGroup` 一个分支。没人读的那几样（`configOptions`、`TreeTraversalMode.GROUPS`、`child.child`、`customproperty_`、`showOnMount`）没有逐个 `grep` |
| S31-08 | 成立 | 一般 | 读、计数 | `web/apps` 与 `web/packages` 的测试文件里 `grep` 不到 `validateWorkspaceName`、`orderProjects`、`shouldFilterProject`、`findHowManyDaysLeft` 中的任何一个；`project.test.ts` 只有 `projectIdentifierSanitizer`，`datetime.test.ts` 三条都是日历日或 `Date` 对象；`api-call/call-list.test.tsx:36-37` 与 `web-hooks/deliveries/deliveries-list.test.tsx:43-44` 把 `renderFormattedDate`、`renderFormattedTime` 两个都替掉了；`shared-state/package.json:14-21` 没有 `test` 脚本，包内与 `utils/src/rich-filters/` 下 `find` 不到测试文件。代价是实的：S31-01 至 S31-03 三条我都跑出来了，三条都落在这些没有用例的函数上 |
| S31-09 | 未核 | 轻微 | — | 轻微不核 |
| S31-10 | 未核 | 轻微 | — | 轻微不核 |

### S31-01

- **怎么跑的**：`TZ` 分别取 `Asia/Shanghai`、`America/Los_Angeles`、`UTC`，对同一个串调 `renderFormattedDate` 与 `renderFormattedTime`，再与 `Date` 的本地读数比。
  - 上海：`2026-12-23T23:30:00Z` 得 `Dec 23, 2026` 与 `07:30`，本地真实的时刻是 12 月 24 日 07:30；带微秒的 `…23:30:00.123456Z` 一样。同一时刻以 `Date` 对象传进去得 `Dec 24, 2026`。
  - 洛杉矶：`2026-12-24T01:10:00Z` 得 `Dec 24, 2026` 与 `17:10`，本地真实的时刻是 12 月 23 日 17:10。
  - UTC：四个串都对。
  - 同根因的两处也跑了。项目“创建时间”的筛选（`shouldFilterProject`，`project.ts:45-49`）：上海本地今天 0:30 与 7:30 建的项目，“今天”答 false、“昨天”答 true；洛杉矶本地今天 16:30 与 23:30 建的项目显示成明天的日期，“今天”“昨天”都答 false。暂缓的剩余天数（`findHowManyDaysLeft`，探针时上海是 12 月 24 日 17:07）：暂缓到明天、后天、大后天的本地 0 点，得 1、1、2；洛杉矶得 1、2、3。
- **上游有没有挡**：没有。接口的时刻一律是 UTC、以 `Z` 结尾（`server/internal/platform/postgres/pool.go:47-53` 把 `timestamptz` 的扫描时区定为 UTC；`v0-design.md:145`）。调用方把接口给的串原样传进来，中间没有换算：`api-call/call-row.tsx:33`、`:45`，`web-hooks/deliveries/delivery-row.tsx:51`、`:63`，`web-hooks/detail/webhook-status.tsx:37-41`，`comments/card/display.tsx:127`，`issue-activity/activity/actions/helpers/activity-block.tsx:51`，`api-token/token-list-item.tsx:32`、`:69`，表格的 `created-on-column.tsx:26`、`updated-on-column.tsx:26`，`workspace/settings/useMemberColumns.tsx:113`，`inbox/sidebar/list-item.tsx:86`，`project/card.tsx:215`。躲开了的只有传 `Date` 的那几处：`workspace-notifications/card/item.tsx:108` 写的是 `renderFormattedDate(new Date(till))`，同目录 `sentence.tsx:24-26` 的注释也写明 `getDate` 读的是日历日。可见这个函数的性质在 M7 是知道的，M8 新写的调用记录与投递记录两页没有照着做。
- **审查者没有写到的一处旁证**：建令牌的同一个流程里，到期时间先后显示成两个日期。表单的预览传的是 `Date`（`api-token/modal/form.tsx:100`、`:218`），得本地日；建成之后的那一屏传的是接口回的串（`generated-token-details.tsx:57`），得 UTC 日。
- **只是显示与筛选，不写错数据**：把带时刻的串交给 `getDate`、`renderFormattedPayloadDate` 的，除显示之外只有 `views/view-list-order.ts:58` 与 `utils/src/project.ts:46` 两处，都是页面一侧的筛选，没有哪一处把读错的日子写回去。所以不到“阻塞”。
- **裁定**：没有。`M7-collaboration/specs/P4-web-notifications.md:171` 裁定的是日历日经 `getDate`；`M8-design.md:672` 的 M3-10 与它的出处 `M8-open-release/handoffs/M3-closeout.md:43` 登记的是按英文格式化（月份、星期、日历的 locale、相对时间），不是日子差一天；`M8-open-release/specs/P4-web-pages.md:123`、`:151` 对这两页只写“时刻”。`M3-workspace-project/specs/closeout.md:442-444` 的 C12-3 把“日期与时钟不在一个时区”当缺陷修过，与它引的一致。
- **对审查者的一处细化**：它写项目的筛选“漏掉”这几个小时里建的项目。东半球是错放进“昨天”，西半球才是“今天”“昨天”都不含；结论不变。
- **级别**：维持“重要”。试过往下压：这只是显示；对东八区，出错的是本地 0 点到 8 点产生的时刻，人在这段时间里做事的不多。压不下去的理由有三条。其一，西半球的窗口是本地 16 点到午夜（夏令时 17 点起），落在工作时间里。其二，调用记录与投递记录记的是令牌与 Webhook 的活动，不分昼夜，而这两页正是拿来对时间排查问题的，同一格里日期与时刻互相矛盾。其三，涉及十几处界面，条件是“浏览器不在 UTC”，不是少见的条件。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的“重要”或“阻塞”级的缺陷。
