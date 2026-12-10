# M8 / P5：正确性、安全与负责人的取舍（阶段记录）

> 状态：进行中（2026-12-10）。T1 做完 P4 的回填：P4 阶段记录的状态行、§5 的作业表三行（最终分支 CI 第一次 48461827367 的红、第二次 48470089973、合入后的 main CI 48473953391）与它们的出处、核与占期限、§7 第 3 条的一句（限定复审 F1）、§9.2 末段（F3）、§9.3 限定复审、§9.4 终检与最终分支 CI（含红之后编辑器等待的两个提交 `41d18a6b`、`f939de55`）、§9.5 合并、main CI 与归档、§9 末负责人 2026-12-10 对 e2e 余量的决定；P4 spec 的状态行、§2.10 与 §2.12 的 `e2e-scope` 一句、回归表加一行、§4 的 A1–A11 勾上并带出处，P4 plan 的抬头；设计 §14 的 P4 一行（`D:523`）完成、§15 C4（`D:594`）加负责人维持的一句；`H7` 的 M7-M8-11.5 关闭；phase 改 `M8/P5`；建本记录的骨架（§8 的 T1）。
>
> - **文档**：[P5 spec](../specs/P5-correctness.md)、[P5 plan](../plans/P5-correctness.md)，预检 [re-115](../../../reviews/re-115-M8P5预检.md)（修正后可执行，严重 0、重要 6、次要 17、观察 10，逐条见 re-115 §6）与限定复核 [re-116](../../../reviews/re-116-M8P5预检复核.md)（修正后可执行，严重 0、重要 2、次要 4、观察 7，逐条见 re-116 §6）；负责人 2026-12-10 定 spec §7 的问题 1、2（都取 (c)）；主控确认 R3、R7，主控对 re-115 m4 ② 与 re-116 重要 1、2 的 Ruling 都在 `PR`。
> - **基线与分支**：基线 main `8308569d`（P4 的合并，`8308569d171e043eec91d1e7a3282aaba2399387`，父 `7ca1fae2`、`f939de55`，树与 `f939de55` 相同；main CI 48473953391 attempt 1 全绿），分支 `codex/m8-p5`；设计的修订、spec 与 plan 的提交 `2d49a685`（起草，`2d49a685fe9b08e1c7a2ec101c58621f9d1803af`）、`0dfaf05b`（re-115 的修正与负责人的问题 1、2，`0dfaf05b85dbf4203693dfea0ba030973b47743b`）、`f733b01c`（主控对 re-115 m4 ② 的 Ruling，`f733b01ca252203842006412886dda0bb3ece686`）、`166533eb`（re-116 的修正，`166533eb6df23da210e2dc424056298fd030c3e9`）。
> - **台账**：`.superpowers/sdd/M8-P5-correctness/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P4 回填与 §8 的 T1；T2–T14 只写台账；T15 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、mid 与分支 CI 1 在内）；检查点 1 与分支 CI 2 由主控回填 §5、§6；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）照前几段的做法由下一段的 T1 回填（同 P4 由本段的 T1 补记）。
> - **缩写**：同 spec（`SR4` = P4 阶段记录 [P4-web-pages-review.md](P4-web-pages-review.md)，`A` = P4 的归档台账，`H3`、`H6`、`H7` = M3、M6、M7 的收尾交接，`RR` = react-router 8.3.0 的 `dist/development/lib/`）。

## 1. 方法与范围

（T15 写。）照 `D:457` 与 spec §1：把 K18（`D:49`）做全——自动归档越过失败的项目、表外的分组不让版式抛错、邮箱一种规则、登录之后不跟随别人的 `next_path`、自动保存的两种竞态、§15 D 的三件；`planning`、`asset` 的每个写各有锁序测试；另做 P4 交来的 T1（回填、C4 的决定、phase）与 T2（限定复审的 F2、O1），和 P4 交给本段自己的一件（数据路由在途的导航与 POP → POP，限定复审 F1，T11）。15 个 Task；Task 与提交的表、全 SHA 与各目录的合计由 T15 写。

## 2. 设计条目 → Task

spec §1 的表：`D:457` 的条目与交来的 → 本段的做法、节与 Task、提交、验证（T15 写）。交接 17 行：M3-08、M3-09（`H3:33-34`）；M6-14、M6-18（`H6`）；M7-M8-07.4、-17.2、-19.1、-19.2、-19.3、-24.1、-24.2、-24.3、-26.1、-26.2、-26.3、-26.4、-27.1（`H7`）；P4 交来的回填与 C4（T1）、限定复审的 F2 与 O1（T2）、F1（T11）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定（T15 写），起草与预检的处置照 re-115 §6、re-116 §6 与 `PR` 里主控的 Ruling（R3、R7 的确认，re-115 m4 ②，re-116 重要 1 的 (a) 与重要 2）。T1 先记：

- **T1**（P4 的回填，spec §2.1）：
  - 数都以 `A` 的原件重核（新台账脚本 `L/t1-p4-numbers.py`，照 `A/t1-pb-numbers.py` 与 `A/t1-merge-facts.py` 改写成一份档案；`summary.txt` 另以 `L/ci-summary.py` 重算，`t1-ci-summary-fin`、`-fin2`、`-main`），与 spec §2.1 的起草核对逐个相同。唯一不符是第 3 项的“P5 的 `L/extra-pages.sh` 不列规划的页”：它确实没有 P4 的 `g15-module` 一行，但版式一行在 T13 改 `issue-layouts/` 时按 `planning/` 目录跑 `m6-pages`，拆出的新文件在内（re-115 §3.10 已记）——`SR4` §9.5 照脚本写。
  - 引文按所在文件自己的缩写写：`SR4` 里 P4 的台账是 `L`、台账的行是 `PR:<n>`（`A` 在那里是 P3b 的归档），所以 F3 一句写 `L/fx-test-web.log` 与 `PR:467`，不照抄 spec 的 `A/progress.md:467`；P4 spec 里 P4 的阶段记录是 `SR`，§2.10 的一句写 `SR` §9.4。
  - P4 spec §2.10 加的一句照实写“五个故事文件里的七处”（`h20-intake-keys` 1、`h10-intake-accept` 3、`h10-intake-embed` 1、`h20-intake-pages` 1、`g15-module` 1，`A/progress.md:486`、`:500`），不写 spec §2.1 第 6 项的“五处”。
  - P4 spec §4 的出处照实写两处与条文不同的跑法：A1 的 K11 在 P4 的 T1 只跑了默认配置的 chromium（主控的派法），三个引擎在检查点 1；A2 的页面故事照 P4 主控的派法跑的是全部收集箱的页面故事、chromium 重复五次，不是“H20 与 chromium 重复十次”（`A/progress.md:93`）。条文一字不改。
  - `SR4` 另改两处，都在第 2、3 项的范围之内、留着即是新的不实：§9 的引言（原写“由下一段的 T1 回填”）与 §5 的作业表之后加“最终分支 CI 与合入后的 main CI”一条（出处、映像、核与三次的占期限，spec 的“占期限各补一句”）；§9.2 的 F3 一句另记最终分支 CI 的 web 两片 3856 + 3560 = 7416（与实现者看到的数相同，`A/ci-fin`）。

## 4. 证据

（T15 照台账写；§4.1 的 P4 回填由 T1 写。）

### 4.1 P4 交来的

**P4 的回填**（T1，spec §2.1）：见 §8 的 T1 与 §3 的 T1。

**限定复审的 F2 与 O1**（T2，spec §2.2：landing 与删除框的两句说明；删除之后“在不在它的页上”照 `matchPath` 不分大小写、`end: true`；RED `t2-red-o1`、两个变异）。T15 写。

**F1**（数据路由在途的导航与 POP → POP）：见 §4.9 的 T11。

### 4.2 基线

（T3，spec §2.3：619、web 的测试文件数与两片名单、bootstrap 的顶层测试名单与三个新测试的路（`t3-shards`）、起草三份核对的复核（`t3-lock-census`、`t3-email-census`、`t3-callers`）、`t3-test-web`、`t3-e2e-json`、余量的底（`t3-margin-dry`）；检查点 0（`gates.sh cp0`）。T15 写。）

### 4.3 锁序

（T4，spec §2.4、R2：`planning` 16 个写与 `asset` 4 个写的目录（行、`waits`、`mode`、`planningTables`）、完整性先于数据库、四种性质、整个应用之下的写闸门与两个偏好、资产的链与两事务的写、`ownLockOrder` 与纯单元一格、`writesOnAProject` 净行不增；各新顶层测试的秒数与路；五个变异。T15 写。）

### 4.4 逐项目提交

（T5，spec §2.5、R3：`shared.EachProject`（一个项目一个事务、越过失败、至多五条带 id、`ctx`）；冻结的纯搬移、自动归档与截断描述版本；帮手三格、任务一级三格与四个变异。T15 写。）

### 4.5 邮箱

（T6，spec §2.6、R4：规则 P 在原始输入上——ASCII 修剪、要求 ASCII、只折 `A–Z`；`NormalizeEmail` 的 13 个调用方；`api/testdata/email-address.json` 两边读；邀请框与钩子同一个修剪；契约的一句；回归表点名的旧测试；六个变异。T15 写。）

### 4.6 通知的已归档

（T7，spec §2.7、R5：两条 SQL 的同一条规则、两者同真 422 与错误次序、网页的 `matches` 与说明、契约的 422 清单；四个变异。T15 写。）

### 4.7 已归档项目的状态与两个 store

（T8、T9，spec §2.8、§2.9、R6、R7：`listStates` 只去掉过滤、授权不变、工作区的列表仍不含；状态 store 的回落守护、两份取新的、浮层的格、首页“最近”的 (c)（`useArchivedMemberProjects` 与每个项目一个的 `ArchivedProjectStates`，1 + N）；`.oxlintrc.json` 的两行；变异。T15 写。）

### 4.8 聚焦重取

（T10，spec §2.10：`FOCUS_READS` 两个名字、类型与运行时两层、两个 hook 传字面量、`V` §7.7 的一句、H7 (page) 的翻转；四个变异。T15 写。）

### 4.9 导航与自动保存

（T11、T12，spec §2.11、§2.12、R8、R10：挪到数据路由的 8 个文件（断言不改，`landing.test.tsx` 两格例外）；实证的 (a)–(f) 在两种路由配置上的 RED 与 GREEN、`L/t11-signals.md`；`router-now.ts` 的 `idle`、`settledAt`、`useRouterNow`、`useRouterChange`；自动保存的 `transient` 与干净的判断、它的次序不变量、19.3 的普查；变异。T15 写。）

### 4.10 M6-14 与 M3-09

（T13，spec §2.13、R9：表外分组不抛、七处断言删去；退出照旧带 `next_path`，登录之后由应用的路由判工作区的页、新账户进不去的不跟随（负责人的 (c)），`followedNextPath` 与 `useLanding`；a6、i22 照过；变异。T15 写。）

### 4.11 e2e

（T14，spec §2.14：K18 (API) 与 K18 (page) 在默认配置与 `m8-pages` 的三个引擎；在途导航的一条在真的应用上扣住路由模块（`E/fixtures/route-modules.ts`），WebKit 先实跑（`t14-pending-webkit-probe`）；数据库断言、相对时钟；默认套件的数（`L/t14-default-total.txt`）；e2e 的变异各失败在那一句。T15 写。）

### 4.12 各 Task 的 RED、GREEN 与变异

T2、T4–T13 的 RED、GREEN、变异，T14 的变异（plan 的“性质与变异”，各带改的文件与失败处；只能由 lint 杀死的写明）；T1、T3、T15 不加守卫。（T15 写。）

## 5. 门禁、检查点与 CI

（检查点 0（T3 之后）、mid（T8 之后）、分支 CI 1（T14 之后）、检查点 1 与分支 CI 2；照 `SR4` §5 的表按作业与各自的映像记：server 三路的 Generated code、Lint、Test、bootstrap，web (1) 的 Generated code、Lint、Unit、Unused code、Build，web (2) 的 Unit，e2e 两片的装浏览器、Build、E2E；前两行取 `SR4` §5 的 P4 最终分支 CI 第二次 48470089973 与合入后的 main CI 48473953391（`f939de55` 与本段的基线 `8308569d` 同树）作本段的比较；以 `SR4` §5 的判别法分 runner 与代码；快核十项（`L/cp1-quick.sh`）与 `L/extra-pages.sh`。T15 与主控写。）

## 6. 新测试的落路与余量

（T3 的底、mid 与 T13、T14 之后当场以 `L/p5-margin.py` 重算，分支 CI 1、2 与最终分支 CI 的实测（各作业、按映像）；三个新顶层测试落第 1 路（`L/shard-of.py`）与它们的秒数；web 两片（新的单测文件由 vitest 的 `--shard` 分）与 e2e 两片（K18 落在哪一片）。e2e 维持 C4（负责人 2026-12-10）。T15 写。）

## 7. 交给 P6–P8 与收尾

（T15 写，照 spec §5：17 行交接的处理结果（写进 `H3`、`H6`、`H7`）；别处同族的“回答之后导航”21 处交 v0 之后；状态的写在已归档项目上的服务端的拒、自动保存在别的重挂之后的页头状态；给 P6（K18 两版的配对）、P8（余量的验收）；spec §7 告知负责人的各项与有条件才要负责人的情形。）

## 8. 文档

- **T1**：`SR4`（461 → 490 行）的状态行、§5 的作业表三行与“最终分支 CI 与合入后的 main CI”一条、§7 第 3 条（`:386`）的一句、§9 的引言、§9.2 末段（F3）、§9.3–9.5 与 §9 末负责人对 e2e 余量的决定；P4 spec（306 → 307 行）的状态行、§2.10 末一句、§2.12 的 `e2e-scope` 一句、回归表加一行、§4 的 A1–A11 勾上并带出处（条文一字不变）；P4 plan（274 行不变）的抬头；设计 `:523` 与 `:594`（行内改，771 行不变，`t1-design-lines`）；`H7`（445 → 447 行）M7-M8-11.5 之后的处理结果；`tools/keywords.json` 的 phase `M8/P4` → `M8/P5`；本记录的骨架——这些在 T1 的提交（SHA 由 T15 写进 §1）。数都由 `t1-p4-numbers` 从 `A` 的原件重算（22 张 `fin-*` 收据，三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`fin-build-e2e` 的 619 passed、`fin-m8-pages` 与 `-webkit`、`fin-x-intake` 与 `-webkit`，`ci-fin`、`ci-fin2`、`ci-main` 的 `summary.txt`、`jobs.json` 与作业日志，限定复审的结论与 F1–F3、O1，`progress.md` 的末行，清单，合并与编辑器等待两个提交的 git 事实），`summary.txt` 以 `t1-ci-summary-fin`、`-fin2`、`-main` 重算逐字相同，档案 `t1-p4-verify`（3824 个文件、4764 个成员）。检查：`t1-keywords`、`t1-doc-links`、`t1-design-lines`、`t1-tables`、`t1-diff-check`、`t1-scope`。
- 其余（T15：README、`docs/v0/frontend-changes.md`、`docs/v0/plane-diff.md`、`V` §7.7、M2 与 M3 设计的几句、三份交接的 17 行处理结果、`D:524` 与实施不符的别处，本记录 §1–§8）。

## 9. 审查与集成

（整分支审查（2026-12-11 05:00 之前 Opus、之后 `fable`，负责人 2026-12-09）、修复轮与限定复审、终检与最终分支 CI 在本段写；合并、main CI 与归档照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P5 一行。）
