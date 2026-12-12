# M8 / P6：完整的对等验收（阶段记录）

> 状态：进行中（2026-12-12）。T1–T11 做完（§1 的表，分支 HEAD `0890b8db`），T12 的 Step 1–3 照台账写 §1–§8（分支 CI 1：48905620813 在 `0890b8db` 七个作业全绿——attempt 1 的 e2e (2) 红在装浏览器一步（runner 镜像自带的 `packages.microsoft.com` 源答 403），照 C4 重跑一次即过，§5）；检查点 1、分支 CI 2、整分支审查与集成由主控。T1 做完 P5 的回填：P5 阶段记录的状态行与 `:8`、§5 的检查点 1 一行与作业表的末三行（分支 CI 2 48652026858、最终分支 CI 48667860607、合入后的 main CI 48673620241）与它们的出处、核、占期限与判别、§6 的三次实测、§9 的引言、新写的 §9.3 限定复核、§9.4 终检与最终分支 CI、§9.5 合并、main CI 与归档；P5 spec 的状态行、§2.4 第 3 项之后的一行（限定复核 N1）、§4 的 A1–A15 勾上并带出处，P5 plan 的抬头与 `:131` 之后的一行（N1）；设计 §14 的 P5 一行（`D:524`）完成；phase 改 `M8/P6`；建本记录的骨架（§8 的 T1）。
>
> - **文档**：[P6 spec](../specs/P6-parity.md)、[P6 plan](../plans/P6-parity.md)，预检 [re-117](../../../reviews/re-117-M8P6预检.md)（修正后可执行，严重 0、重要 8、次要 17、观察 10，逐条见 re-117 §6）与限定复核 [re-118](../../../reviews/re-118-M8P6预检复核.md)（修正后可执行，严重 0、重要 1、次要 10、观察 5，不需负责人，逐条见 re-118 §6）；负责人 2026-12-12 定 spec §7 的两问（Q1、Q2 都取推荐，设计 §15 J）；主控的 Ruling（K14、K16 的 `until`、`F18 (API)`、F4 经 F9、K12 归纯界面、G18 的改写、投递读作“任务”、re-118 的规则 3 两句）都在 `PR`。
> - **基线与分支**：基线 main `8439bdcf`（P5 的合并，`8439bdcfc80bb2c9d08e7a58e19809660ab3fe13`，父 `8308569d`、`f8ccba41`，树与 `f8ccba41` 相同；main CI 48673620241 attempt 1 全绿），分支 `codex/m8-p6`；设计的修订、spec 与 plan 的提交 `bca4577c`（起草，`bca4577ca4666eca89a6a6b2d1eff769fa32096c`）、`f6225391`（re-117 的修正与负责人的两问，`f6225391da86731f4d0ed77842782da324a32e4f`）、`d7a0de7a`（re-118 的修正，`d7a0de7a7a79eb5a6937558d8c96598f94bdc14d`）。
> - **台账**：`.superpowers/sdd/M8-P6-parity/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 的 P5 回填与 §8 的 T1；T2–T11 只写台账；T12 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、mid 与分支 CI 1 在内）；检查点 1 与分支 CI 2 由主控（T12 的 Step 4–5）回填 §5、§6；整分支审查、修复轮与限定复核、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）照前几段的做法由下一段的 T1 回填（同 P5 由本段的 T1 补记）。
> - **缩写**：同 spec（`D`、`V`、`E`、`ES`、`EA`、`SV`、`BS`、`WEB`、`L`、`PR`、`TP` = `tools/parity.json`；`SR5` = P5 阶段记录 [P5-correctness-review.md](P5-correctness-review.md)，`A` = P5 的归档台账）。

## 1. 方法与范围

照 `D:458`、`:470` 与 spec §1：把 K17（`D:48`）做全——分母（M2–M8 设计“## 2. 用户故事”一节的表，138 个编号）的每个编号要么有页面与接口两版、调 `pairs` 点名的同一个断言函数，要么在 `TP` 里写明理由（命令行、任务、纯界面，与负责人 2026-12-12 定的两个闭名单类：收尾与发布、横切的规则）；`tools/parity.mjs` 守住，放进 `make lint-web`；另做 P5 交来的 T1（回填、限定复核的 N1、phase）与 T2（N2 与 `reactivate-member --slug`）。

做法同 P5：每个 Task 由主控派一个实现代理（简报 `L/implementer-brief.md`），照 plan 的步骤做，最后以明确的路径提交；台账只追加，每一条检查经 `L/run-check.py` 留收据（命令、秒数、exit、HEAD、输入前后的哈希），每一个变异经 `L/mutate.py`（旧串恰一处、跑完还原、`restored=yes`），作废的收据不删、以新标签重跑。主控在每个 Task 之后读台账与提交，写“T<n> 收”一行与它的 Ruling。T3 由主控自跑（只出台账）；检查点 0 在 T3 之后、mid 在 T8 之后（`L/gates.sh`）、分支 CI 1 在 T11 之后；检查点 1 与分支 CI 2 是 T12 的 Step 4–5（主控）。本段没有加依赖、没有迁移，`web/`、`api/` 一个字没动，没有动 CI 的预算、期限与作业结构。补的版本没有一处暴露页面与接口落库的差（§4.5–4.7），spec §2.4 末段的“停下报告”没有撞上。

| Task | 做什么（spec 节） | 提交 | 文件，行 | 台账 |
|---|---|---|---|---|
| 起草 | spec 与 plan；预检 re-117 的修正与负责人 2026-12-12 的两问；限定复核 re-118 的修正 | `bca4577ca4666eca89a6a6b2d1eff769fa32096c`、`f6225391da86731f4d0ed77842782da324a32e4f`、`d7a0de7a7a79eb5a6937558d8c96598f94bdc14d` | 3 +510 −4；4 +632 −278；3 +290 −28 | `PR:5–41` |
| T1 | P5 的回填、phase、本记录的骨架（§2.1） | `6c5f23412d22f23cf207ae26c176a9852fde95df` | 6 +139 −23 | `PR:43–57` |
| T2 | 限定复核的 N2 与 `reactivate-member --slug`（§2.2） | `fea881b957f1e215f45de0504addf6cde0a16642`、`494a6eddac309c5b715647e3c35c2c1a27788432` | 2 +2 −2；3 +19 −5 | `PR:58–76` |
| T3 | 基线（主控自跑，只出台账）与检查点 0（§2.3） | — | 0 | `PR:77–79` |
| T4 | 机械检查（§2.5） | `7e27417a5b97e15943caef2b85ba0dcf58a0af19` | 7 +995 −19 | `PR:81–113` |
| T5 | 改标签的对（§2.6） | `0d014afea5985f38e02f970d30df69b20437150d` | 11 +94 −105 | `PR:115–144` |
| T6 | F1、F3 的页面版（§2.7） | `a16cc896e868c4dfe0baa7f9f1612a106e313cd7` | 7 +142 −15 | `PR:146–172` |
| T7 | F2 的两版（§2.7） | `fb17dfb1abadc342dd4210a21397a96e782a1107` | 5 +124 −8 | `PR:174–198` |
| T8 | F13、F14 的页面版（§2.7）；之后 mid（主控） | `0656cb07693eccfec18bc51e6be864eec93cfe40` | 7 +196 −23 | `PR:200–228` |
| T9 | F18 的接口版（§2.8） | `e5c816713fec51fb5f302a7fb73a267c55a80435` | 6 +162 −29 | `PR:230–253` |
| T10 | G14、G18 的页面版（§2.9） | `279d80e954559a7026b509d860a0ab2455da4200` | 3 +226 −13 | `PR:255–279` |
| T11 | Webhook 的对（§2.10） | `0890b8db66438f44085f75e3e196a4494c9d4e55` | 6 +412 −60 | `PR:281–320` |
| T12 | 本记录 §1–§8、设计 `:23`、`:458`、`:470`、`:525`，spec 与 plan 照实施改实（§2.11） | 本记录所在的提交 | 4 个文件 | `PR:322` 起 |

起草与 T1–T11 合起来（`8439bdcf..0890b8db`，14 个提交，`t12-diff-totals`）：55 个文件 +3532 −201（新 21、改 34）。`e2e/` 33 个 +1330 −148：故事 28 个 +1156 −145（新 11——W9 移出的页面一格、F1、F3、F13、F14 的页面版、F2 的两版、`F18 (API)`、G14、G18 的页面版与 `k1-webhooks.spec.ts`；改 17——改标签、改调抽出的断言与加的格），`fixtures/assert/` 2 个 +171（`storage.ts` 加五个函数、新 `webhook.ts`），三个 Playwright 配置各一行；`tools/` 6 个 +911 −16（新 `parity.mjs`、`parity-read.mjs`、`parity.json`、`phase.mjs`，改 `keywords.mjs` 与 `keywords.json` 的 phase）；`server/` 5 个 +21 −7（产品只 `reactivate_member.go` +8，测试 4 个 +13 −7）；`docs/` 9 个 +1264 −26；`Makefile` +4 −2、`knip.jsonc` +2 −2。`web/`、`api/`、`server/migrations`、`.github`、`turbo.json`、各 `package.json` 与锁文件都没动。

## 2. 设计条目 → Task

| 条目 | 做法 | spec 节 / Task | 提交 | 验证 |
|---|---|---|---|---|
| P5 交来的回填（`SR5` §9 的引言、`A/progress.md:528`、`:532`） | `SR5`、P5 spec 与 plan、`D:524` 的回填；phase `M8/P6`；本记录的骨架 | §2.1 / T1 | `6c5f2341` | `t1-p5-numbers` 等（§8 的 T1） |
| 限定复核的 N2 | `_, own := ownLockOrder[tag]`：照键判一个标签在不在名单 | §2.2 / T2 | `fea881b9` | `t2-locks`，变异与对照（`-old`） |
| 限定复核的观察 ③ | `reactivate-member` 对不像 slug 的参数答“没有这个工作区”、不查 | §2.2 / T2 | `494a6edd` | RED `t2-red-app`、`t2-red-pg`，两个变异 |
| 基线 | 628、普查复核、各配置的 `--list`、本机三路、余量的底 | §2.3 / T3 | — | `t3-*`；检查点 0 |
| K17 的分母（`D:48`、`:470`） | 138 个编号逐个有去处（§4.2） | §2.4 / T3–T11 | — | `t3-census`、`t12-parity` |
| 机械检查（`D:458`、`:470`） | `tools/parity.mjs`、`parity-read.mjs`、`parity.json`、`phase.mjs`，进 `make lint-web` | §2.5 / T4 | `7e27417a` | 自检的样本，33 个变异 |
| 改标签的对 | W9、G17（经 G5、G12）、H18（经 W3）、F4（经 F9） | §2.6 / T5 | `0d014afe` | `t5-configs-list`，四个变异 |
| 补的版本：文件 | F1、F3 的页面版（T6），F2 的两版（T7），F13、F14 的页面版（T8），`F18 (API)`（T9） | §2.7、§2.8 / T6–T9 | `a16cc896`、`fb17dfb1`、`0656cb07`、`e5c81671` | 每对一个工具一级、每个新故事一个性质一级的变异 |
| 补的版本：规划 | G14、G18 的页面版 | §2.9 / T10 | `279d80e9` | 四个变异 |
| 补的版本：Webhook | K1、K6、K9 的接口版；K12 的页面三格标上 K1/K9、K6、K7 | §2.10 / T11 | `0890b8db` | 八个变异 |
| 文档 | `D` 的数照实、本记录 §1–§8、spec 与 plan 改实 | §2.11 / T12 | 本记录所在的提交 | §8 的检查 |

交来的（spec §5）都在本段做完：P5 的 §9.3–9.5、§5、§6 与状态、P5 spec 的 A1–A15 与限定复核的 N1（T1）；N2 与观察 ③（T2）。

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定；起草与预检的处置照 re-117 §6、re-118 §6 与 `PR` 里主控的 Ruling。

- **起草、预检与负责人**（`PR:17–18`、`:31–32`、`:41`）：负责人 2026-12-12 的 Q1（G20、H21、K17、K19 归“收尾与发布”，闭名单写死在工具里、两边都核）与 Q2（G17、H18 以已有故事里调同一个数据库断言的格成对，H18 只核工作区的删除盖章；H19 归只许它自己的“横切的规则，由 Go 测试逐格核”，删去给 H13 加 `expectIssuePage` 的计划）；主控的局部裁定：K14、K16 照 K13、K15 `until: "M8/P8"`，F18 补 `F18 (API)`，F4 经 F9 的 `[local]` 与 `[s3]` 成对、`F4 (browser)` 不动，K12 归纯界面（re-117 I7 ②），G18 照 I1 改写（迭代关着时 Sprint 页不列工作项是 M6 定下、G15 (page) 已验的，不是页面与接口的差），投递维持“任务”、告知负责人（m14 ①）。修订收时：① K6 (page) 不设停用原因——`:228` 的格是开着的 Webhook，设原因会改回归界外的既有断言，“接管保留原因”只在 `K6 (API)` 核，两版共用 `webhookRowOf` 的所有者与修改者；② F3 的性质变异只能落 `transfer.go:103` 的 HTTP 映射（本地存储三处拒覆写），只红 409 一句。re-118：规则 3 拆成 (a)(b) 两句（今天都是 0 处，复核的探针为据）；R5 改写、`pairs` 不加 `why`（H18 的范围写在 spec §2.6 与本记录 §4.4）；K6 (API) 由 alice 换密钥接管回来，SQL 设的原因用 `failures`。
- **负责人 2026-12-12 的发布时机**（T4 进行时，`PR:86`）：GitHub 的 `release` Environment 不急着建；这一版全部跑完之后负责人要亲自仔细冒烟，另有新的后续迭代计划。主控：P7a 照做 `release.yml` 与 Environment 的闸（代码里），不请负责人建；要 Environment 的（P8 的草稿预演、收尾的打标签与发布）等负责人冒烟与放行之后；其余照常推进；收尾时给负责人一份本机运行与冒烟的指引（§7）。
- **T1**（P5 的回填，spec §2.1）：
  - 数都以 `A` 的原件重核（新台账脚本 `L/t1-p5-numbers.py`，照 `A/t1-p4-numbers.py` 改写；`summary.txt` 另以 `L/ci-summary.py` 重算，`t1-ci-summary-ci2`、`-fin`、`-main` 逐字相同），与 spec §2.1 的起草核对逐个相同。唯一不符是第 1 项照 `A/progress.md:496` 写的“`extra-pages.sh cp1` 十二个配置”：原件 `A/cp1-extra.out` 与 `cp1-x-*` 的收据是五组 × 两次 = 十次，都 exit 0（P5 的 `extra-pages.sh` 五行；P4 的六行才是十二次）——`SR5` §5 照原件写。主控在“T1 收”（`PR:57`）认这是自己在 P5 台账里的笔误、spec 抄了它；spec §2.1 第 1 项由 T12 改为“五组、十次”（§8）。
  - 引文按所在文件自己的缩写写：`SR5` 里 P5 的台账是 `L`、台账的行是 `PR:<n>`（`A` 在那里是 P4 的归档），所以写 `PR:528`、`L/ci-ci2/`，不照抄 spec 的 `A/progress.md:528`，P6 台账的脚本写“P6 台账的 `t1-p5-numbers`”；N1 的两行在 P5 spec 与 plan 里引 `SR` §9.2（那里 `SR` 即 P5 的阶段记录），并写“修复轮的 M1、M2 之后”——`writesOnIssues` 是 M1 删的。
  - `SR5` 里本段新写的几处用“限定复核”（P5 台账与本 spec 的叫法）；`SR5` 已有的“限定复审”指 P4 的那一次，不改。
  - P5 spec §4 的出处照实写几处与条文不同的：A4 的“20 个写的锁序表”在 `SR5` §4.3 按 `waits`/`mode` 分组写，逐行的 20 行表在 P5 台账的 `t3-lock-census.md`；A13 条文写“四个变异”，台账里是六个计划内、一个另加与一个台账之外的探针；A14 的 (b) `leave` T14 没有试，主控留在单测一级。条文一字不改。
  - `SR5` §5 的作业表之后另加“分支 CI 2、最终分支 CI 与合入后的 main CI”一条（出处、映像、核、三次的占期限与判别，同 P5 的 T1 在 `SR4` §5 的做法），在第 1 项的范围之内；其中照实写：最终分支 CI 的 e2e (2) 1236 秒（58.9%）比 `t14-margin` 以最慢为底的估 1215 秒多 21 秒，仍在八成之下，同树的 main 958 秒。
- **T2**（`PR:66`、`:72`、`:74`）：守卫在用例里、找账户之后（`reactivate_member.go:63-71` 的次序不变），只拒 `SlugInvalid`，`SlugReserved` 照旧去查；没有新的帮手（单一调用处）；`lockAndDecide` 的三处 `LockWorkspaceBySlug`（HTTP 的 `{slug}`）不动（R10 的邻居，§7）。偏离（主控接受）：两个测试的文档注释各补一句新情形；每次起容器之前另加 `t2-wait-*`；`t2-go` 跑整个 `./internal/modules/workspace/...`；嵌套变异的内层标签 `t2-mut-empty-catalog-old-inner`（判据看内层的收据）。
- **T3 与检查点 0**（主控自跑，`PR:77–79`）：`t3-e2e-json` exit 1——global setup 里 S3 起不来（`e2e/fixtures/s3.ts:81` 的 “S3 data plane did not become ready”，create-bucket 在约 60 秒里没回答）。查因：同一 HEAD `494a6edd` 半小时后 `cp0-build-e2e` 628 passed；`s3.ts:81` 到期时丢掉最后一次的错误，看不到更深的因；本机代理的 TUN（utun1024 198.18.0.1）开着、Docker Desktop 在跑。判为疑似环境，交 P8 的偶发清单两件（§7）：这次的现象，与“`s3.ts` 到期时不带最后一次的错误”的诊断缺口。基线要每条的时长、门禁不出 JSON，以 `t3-e2e-json-2` 重跑一次（628 passed，5.0 分）。`t3-go-shards` 照 plan 的式子只算 `TestWorkspacesReactivateMemberErrors`（第 1 路）；spec §2.3 另列的 `TestReactivateMemberRefusals` 在 `workspace/app` 包（非 bootstrap 的包只在第 0 路），spec 照改（§8）。
- **T4**（`PR:90–92`、`:111`、`:113`）：
  - `CLOSEOUT` 搬进 `tools/phase.mjs` 但不导出（只有 `parsePhase` 读它；导出了即 knip 的未用导出，探针 `t4-probe-closeout-export`），与 plan T4 Interfaces 的“导出四个”差一个，plan 照改（§8）。
  - `READ`、`MODIFIERS`、`KEYWORDS` 写成 `Set`（oxlint 的 `unicorn/prefer-set-has`）。
  - 规则 3 另有两种响亮的失败：“a test whose title the tool cannot read”（裸调用的首参里没有字面量或首参不闭合）与 “the tool cannot read it”（字符串、模板、注释、正则不闭合）——简报“读不了的都要响亮地失败”；今天 0 处，样本有一条 `test(title, …)`。spec §2.5 规则 3 照补一句（§8）。
  - 汇总用中文（spec 点名的“P6 之前已成对的 92 个不核”是中文），失败的句子用 spec 写的英文；规则 7 的“至多一处”跨 `pairs`、`reasons`、`outside` 核（所以 `-pair-not-two` 另报 “F1 is in tools/parity.json twice”）；样本的非分母一节用它自己的标题（`-design-heading` 落在真的 M0 设计）；`-stale` 另报过期理由的类不合（准确，留着）。
  - `t4-anchors-plan` exit 1 只因 T2 已把两处 N2 的锚改成照键判（预期）。
  - 台账 `PR:93`、`:109` 把 `t3-lint-web` 与 `t4-lint-web` 的秒数写反了：收据是 `t3-lint-web` 5.71、`t4-lint-web` 3.90、`t4-final-lint-web` 3.70 秒（mid 的主控照收据算，`PR:228`）；本记录照收据。
- **T5**（`PR:121–124`、`:142`）：两个 W9 文件的文件头说明照 W3 两个文件互指的写法写（说明不是断言，移出的测试体逐字节相同、`diff` 为空）；G17 的工具变异要两个页面文件同改（嵌套），对照 `t5-mut-g17-shared-one` 只改一个 exit 0；页面配置照简报另跑 `m6-pages`（G5、G12 的页面文件）与 `m5-content`（F9 的页面文件），W3、W9 的页面文件不在任何页面配置里、只跑默认配置。
- **T6–T11 的共同次序**：plan 把 `t<N>-lint-web` 排在改 `TP` 之前，工具在那时当然报新补的编号“its reason is stale; delete it”（exit 2，正说明工具认出了两版），改 `TP` 之后以 `-2`（T7 `-3`）重跑 exit 0（主控每次接受）；新故事文件带版权行与说明对的注释（`EA/webhook.ts` 照 `assert/` 的邻居不带）。
- **T6**（`PR:169`）：F1 (page) 的 `Content-Disposition` 以 `page.waitForResponse` 读 `/static/local/` 的那一笔 GET，字节由浏览器自己的下载（`files.downloaded`，F8 (page) 同法）核；F3 (page) 的 409 写成一句 soft 的 `[status, code]`；重放的签名地址取 `contentFilesPage` 的 `files.calls("PUT", …)`（即 `page.on("request")` 记的），改发 `nerve.baseURL`；`t6-mut-f3-replay` 的命令跑 `files/f3-publication`（两版都选中），才看得到两版的 409；两个新故事 `info.setTimeout(60_000)`。
- **T7**（`PR:178–180`、`:195`）：两版的上限都读 `GET /api/v0/instance` 的 `file_size_limit`（今天 5242880，超限即多一字节），不写死——页面拒的依据就是这个回报的值；`expectIssueAssets` 取 `issue_id` 下的全部行（工作项、评论、描述的），按名字、再按 id 排；篡改签名一格的“什么也没存”以确认答 409 `asset.object_missing` 观察，`expectIssueAssets` 的 `uploaded: false` 另核行。变异照实：`t7-mut-f2-limit-server` 下服务端答 500 而不是 201（本地存储的签发 `ValidateUpload` 另有一道上限，准备的事务回滚、不留行），所以只红 413 一句；`t7-mut-f2-signature` 在 403 一句之后另红确认与 `expectIssueAssets` 两句（变异真把字节存下了），之前的句子不红。新文件的一处折行由 `oxfmt` 定格式（`t7-lint-web-3`），之后 `t7-e2e-after` 在定稿上复跑。
- **T8**（`PR:223`）：F13 (page) 的移出项目是所有者经 `DELETE /api/v0/project-members/{id}`（接口版原有的成员自己 `leave` 不动）；“403”一格写成两句——nerve 的回答 `[403, "forbidden"]` 与页面行内的话；`finish()` 之外另 soft 核 `watch.apiFailures` 恰是两笔预期的失败（P4 `expectEnded` 的写法）。F14 (page) 的“新的取内容的授权”是 `GET /api/v0/assets/{id}/content`，答 `[404, "asset.not_found"]`；评论与两个附件由所有者经接口建，页面只删；`expectCommentFileStamp` 的查询照原样、只折行。`t8-mut-f13-guest-write` 在点名的句子之后另红页面版的 `finish()`（放行的上传之后页面的规范重读去读描述的版本，访客读不得，`403 GET …/description-versions`）；`t8-mut-f14-stamp` 下页面版的 `by_deleter` 仍真（作者即删除者），红在 `original_stamp`。
- **mid**（主控，`PR:228`）：F 的真新故事六条在 chromium 合计 9.6 秒；plan 给的 web 输入 `t4-lint-web − t3-lint-web` 是负数（3.70 − 5.71，turbo 缓存的波动），Ruling（主控）改用对等工具自身的耗时 0.4 秒（`--web 0.4`，T11 之后同）。
- **T9**（`PR:235`、`:250`）：`expectStoredFiles` 把页面版原来一句 `toMatchObject({ sha, bound: true, deleted: false })` 分成 `sha` 一句与 `bound`、`deleted` 一句（查询与期望值不变），使 `t9-mut-f18-sha` 落在 `sha` 一句；抽出之后先是全部行的库与磁盘、再是经接口读回（同样的句子与期望）；两个配置的正则写成 `(?:-api)?`；接口版 `info.setTimeout(120_000)`、不 `attach`，项目封面直接上传（预设不是文件）。`t9-mut-f18-sha` 之前没有别处先失败（`Metadata.Validate` 只核形状，存储的读也不核哈希）。
- **T10**（`PR:276`）：G18 (page) 用五个浏览器——管理员的功能页在他自己的浏览器，成员的三次载入（开着时的列表、关着时的列表、再打开之后的 Sprint 页）各在一个新浏览器（同一个浏览器里载入第二个文档，Firefox 约十秒后报根预载的字体未用，`cycle-pages.ts` 的 `openCyclesList` 与 `planning-list-pages.ts` 的 `loadedAnew` 的说明），关着时的 Sprint 页在测试自己的页，好在 `goto` 之外取 `GET /cycles/{id}` 的回答；`seenBy` 自己的收尾不核 `requestsElsewhere`、`cspViolations`，它的两格另加文件内的 `nothingElsewhere`，夹具一字不改。Sprint 是管理员的草稿（接口版的已结束、草稿、归档目录不在页面版里），所以关着时“不给任何改”是开关所致；关之前不开 Sprint 的页（否则 `t10-mut-g18-page-gate` 会先红在那一格）；“不给任何改”写成两句。G14 (page) 的 Sprint 是 mem 自己的草稿，只核迭代一半（spec §2.9 第 1 项）。
- **T11**（`PR:287`、`:318`）：`EA/webhook.ts` 的四个函数都是读、回值，两版各以自己的期望比（两版比的字段不同，R7 的“期望相同处写成 `expect…`”不适用）；`webhookRowOf` 回一行（主键，没有即抛），`k12-webhook-pages.spec.ts` 原 `:206` 一处取原先比的八个字段另成对象再 `toEqual`（`callers` 由 SQL 的 `owner_id = $2` 改在 JS 里比，同一个比较），`ownedBy` 仍回一行的数组，期望一字不改；`K4, K7 (API)` 加了格、标题不改（K12 的三格也只改编号）；K9 (API) 的四个建与四个改各以 `Promise.all` 并发（oxlint 的 `no-await-in-loop`；拒在任何锁之前）。变异照实：`t11-mut-k6-no-takeover`、`-k9-admit` 在页面版的点名句子之后另有 90 秒的超时；`-k1-unsealed` 另红 K6, K12 (page) 的 `secretSealedOf`（页面版的换密钥也经它）。落片的增量脚本第一次按文件读不到 `pageFileStory` 注册的条目（`t11-e2e-inc` exit 1），改按标题之后 `t11-e2e-inc-2` exit 0。
- **T12**（`PR:326–329`）：文件 4 个（plan 列 2 个，主控的派单另点名 spec 与 plan 的改实，照 P5 的 T15 的先例）；本记录照收据写 lint-web 的秒数（§3 的 T4）；超过 400 行的三个测试文件交 P8（§7）；负责人 2026-12-12 的发布时机只在本记录记、交 P7a 改 `D:459`，本段不改那一行（P7a 的设计范围）。

## 4. 证据

### 4.1 P5 交来的

**P5 的回填**（T1，spec §2.1）：见 §8 的 T1 与 §3 的 T1。

**限定复核的 N2**（T2，spec §2.2 第 1 项）：`BS/project_write_locks_test.go:143` 与 `BS/planning_write_locks_test.go:383` 改为 `func(tag string) bool { _, own := ownLockOrder[tag]; return own }`（照键判；405 → 405、388 → 388 行）；`t2-locks` 三个测试都过。`t2-mut-empty-catalog`（`planning_write_locks_test.go:322` 的资产目录改 `nil`）只红纯单元一格的 ②（`:374`：目录为空而契约有四个写），`TestWritesOnAProjectAreEachShape` 与 `TestEachWriteOnAProjectSharesItsWorkspaceFirst` 照过——照键判时 `asset` 仍被排除；对照 `t2-mut-empty-catalog-old`（嵌套，内层另把 `:143` 改回 `!= nil`，内层收据 exit 1）另红 `project_write_locks_test.go:182`（`createAsset` 漏进 `writesOnAProject`）与 `:282` 的 `t.Fatalf`——两条之差即 N2 守住的性质（`PR:62–64`）。

**观察 ③**（T2，spec §2.2 第 2 项、R10）：`reactivate_member.go` 在 `LockWorkspaceBySlug` 之前加 `if domain.CheckSlug(slug) == domain.SlugInvalid { return domain.ErrSlugNotFound }` 与五行说明（104 → 112 行）。RED：`t2-red-app` 只新两行失败（`"acm\xe9"`、`"acme\x00"` 多一笔 `LockWorkspaceBySlug`），`t2-red-pg` 只新两个子格失败（Postgres 答 `invalid byte sequence for encoding "UTF8"`，SQLSTATE 22021）；GREEN `t2-go`、`t2-pg`（新两格答 “No workspace has this slug.”）、`t2-lint-go`、`t2-shard1`（第 1 路 303 个，名单 cksum 同 P5，0 个 `--- FAIL`）。变异：`t2-mut-slug-passes`（守卫恒假）恰红两个包新加的两行；`t2-mut-slug-refuses-all`（恒真）红 app 原有十行里的八行（活着的恰 “no such account”“the account's lock failed”：账户先找）与 bootstrap 的 “never a member”“the commit refused”——守卫不多拒存得下的 slug（`PR:65–70`）。

### 4.2 基线与普查

- **数**（T3，主控，`PR:77–79`）：默认套件 628 条（210 个文件，`t3-default-list`）；各配置的 `--list` 末行（`L/t3-configs-list.txt`）：默认 628 / 210、`m5-content` 63 / 3、`m5-demo` 3 / 1、`m6-pages` 135 / 24、`m8-pages` 48 / 8；`TestWorkspacesReactivateMemberErrors` 桶 56、第 1 路（`t3-go-shards`）；`t3-lint-web` 5.71 秒；默认整套 628 passed（`t3-e2e-json-2`，5.0 分，每条时长在 `L/t3-e2e.json`；第一次见 §3 的 T3）；余量的底与起草的干跑相同（`t3-margin-dry`）。
- **普查**（`t3-census`，`L/census.mjs`，与 `draft-census` 的 JSON 逐字相同）：514 个故事标题（`ES/` 下 501）；分母 138（M2 17、M3 21、M4 22、M5 18、M6 20、M7 21、M8 19）：两版 92、只有接口版 12（I21、F1、F3、F13–F15、G14、G18、K2、K4、K5、K7）、只有页面版 9（W9、P9、I22、F16–F18、G19、H20、K12）、只有不带标签的标题 7（A13、A14、A16、A17、W10、W12、F4）、没有标题 18（F2、G16、G17、G20、H18、H19、H21、K1、K3、K6、K8、K9、K13–K17、K19）；表外 17（C2–C4、C6–C10、C12、S1–S8）。F1 的 `e2e/drills/` 与 G18 的 `e2e/acceptance/` 不算版本（R3）。T4 的工具读出的 514 个标题与 138 行与它逐条相同（`t4-census-cmp`）。
- **工具的输出**（`t12-parity`，`node tools/parity.mjs`，0.31 秒，在 T12 改过文档的工作树上，日志 sha256 与 `t11-parity` 相同 `ca17278b…`）：“分母 138（M2 17、M3 21、M4 22、M5 18、M6 20、M7 21、M8 19），表外 17（登记来处、不计）。”“两版 108；本段的对 16 个，两版的文件都导入并用到点名的断言；P6 之前已成对的 92 个不核（M8 设计 §12 的 P6）。”“理由 30：命令行 5、任务 9、纯界面 7、收尾与发布 4、横切 1；带 until 的：M8/P8 4（K13 K14 K15 K16）。”——138 = 108 + 30，与 spec §2.4 的“之后”逐个相同。
- **逐 Task 的数**（各 `t<N>-parity` 与 `t<N>-configs-list`）：

| 之后 | 两版 | 本段的对 | `until: "M8/P7"` | 理由（含 `until`） | `TP` 行 | 默认的 `--list` | 页面配置的变化 |
|---|---|---|---|---|---|---|---|
| T4 | 92 | 0 | 16 | 46 | 374 | 628 / 210 | — |
| T5 | 96 | 4 | 12 | 42 | 355 | 628 / 211 | — |
| T6 | 98 | 6 | 10 | 40 | 345 | 630 / 213 | `m5-content` 63 → 69 |
| T7 | 99 | 7 | 9 | 39 | 340 | 632 / 215 | `m5-content` 72 |
| T8 | 101 | 9 | 7 | 37 | 330 | 634 / 217 | `m5-content` 78 |
| T9 | 102 | 10 | 6 | 36 | 325 | 634 / 217 | `m5-demo` 3 → 6 |
| T10 | 104 | 12 | 4 | 34 | 315 | 636 / 219 | `m6-pages` 135 → 141 |
| T11 | 108 | 16 | 0 | 30 | 295 | 639 / 220 | `m8-pages` 48 不变 |

  理由里有类的 26 个各 Task 都不变（命令行 5、任务 9、纯界面 7、收尾与发布 4、横切 1），`until: "M8/P8"` 4 个（K13–K16）。`L/t11-default-total.txt` = “Total: 639 tests in 220 files”（spec §2.13 的估计恰相同：+11 条、+10 个文件——W9 的页面文件与九个新文件）；`m8-pages` 的末行与 `t3` 相同（新 `k1-webhooks.spec.ts` 被 `grep` 排除，`t11-configs-list`）。
- **检查点 0**（主控，`494a6edd`）：九张收据都 exit 0，bootstrap 296.679 / 465.383 / 528.812 秒，`cp0-build-e2e` 628 passed（4.8 分）（§5）。

### 4.3 检查的工具

- **文件**（T4，`7e27417a`，`PR:85–110`）：`tools/parity-read.mjs` 377 行（读设计、标题与导入，规则 1–3 与自检的样本）、`tools/parity.mjs` 220 行（入口：读 `TP`、规则 4–7、输出）、`tools/phase.mjs` 17 行（`PHASE_RE`、`CLOSEOUT`、`parsePhase`、`comparePhase` 从 `keywords.mjs:23-37` 原样搬来，导出三个）、`tools/parity.json`（T4 时 374 行，T11 之后 295）；只用 Node 的内置模块。`keywords.mjs` 224 → 210 行，改为导入；`t4-keywords-before` 与 `t4-keywords` 的输出逐字节相同（“84 rules, 2 exceptions, no hits.”）。`Makefile` 的 `lint-web` 在 `node tools/i18n-keys.mjs` 之后加 `node tools/parity.mjs`，说明与帮助文字各加半句（`L/t4-makefile-lines.txt` 6 行）；`knip.jsonc:10` 的 `entry` 加 `tools/parity.mjs`（`L/t4-knip-lines.txt` 4 行）。读者：四个名字在 `keywords.mjs` 前 11 处 → 后在 `phase.mjs` 定义、`keywords.mjs` 导入三个（`PR:84`）。
- **登记**（`TP`）：`pairs` 每条 `{ id, assert }`；`reasons` T4 时 46 条——命令行 5（A13、A16、A17、W10、W12）、任务 9（A14、I21、F15、G16、K2、K3、K4、K5、K8）、纯界面 7（P9、I22、F16、F17、G19、H20、K12）、收尾与发布 4（G20、H21、K17、K19）、横切 1（H19），`until: "M8/P7"` 16（本段要补或改标签的）、`until: "M8/P8"` 4（K13–K16）；`outside` 17，C4、C10、C12、S6–S8 带 `"class": "ui"`。
- **RED 与 GREEN**：`TP` 先是三个空数组，`t4-red-registry` exit 1、68 处 = 46 个“lacks … and has no reason”（恰是 spec §2.4 的“其余 46 个”）+ 17 个“in no design's §2 table and not in "outside"”（恰是表外 17）+ 5 个闭名单的“is not closeout / crosscut”；写好 `TP` 之后 `t4-parity` exit 0（0.34 秒）。`t4-census-cmp`：工具读出的 514 个标题（文件、编号、页面 / 接口 / 别的）与 `t3-census.json` 逐条相同，分母 138 连行号相同；`lacks` 的三种恰是 census 的 9、12、7 + 18；以 `[A-Z]\d+` 开头的字面量 780 个，被读的调用的首参里 519 个、别处 261 个，被读的调用 539 个（538 个裸调用与 `h8-intake-close-page.spec.ts:104` 体内的 `test.skip`），与 re-118 的探针相同，规则 3 的 (a)(b) 今天都是 0 处；读一遍约 75 毫秒。
- **自检的样本**：spec §2.5 规则 1 列的每一种——普通的、标题在下一行的 `pageFileStory(`、“, ” 的合并、范围、模板、三元式的两个、`test.describe`、`S3 fixture: `、`test.skip("X9 …"`、体内的 `test.skip(条件, …)`、被注释的、连字符；四个规则 3 (b) 不报的反例；五段导入（多行、`import type`、行内的 `type`、`as`、导入而没用到）；另有一条 `test(title, …)`。读错即 “parity: reads its samples wrongly”。
- **变异**（33 条，`L/t4-mutations.py` 逐条调 `mutate.py`，结果 `L/t4-mutations.txt`；都 exit 1、`restored=yes`，点名的那一句都在，`PR:96–104`）：样本 6（`-wrapper`、`-merged`、`-ternary`、`-comment`、`-title-shape`、`-type-import`，都 “reads its samples wrongly”，下一行是读错的那一类）；分母 4（`-design-row`、`-dup`、`-count`、`-heading`）；标题 4（`-title-outside` 落 (b)、`-title-hyphen` 落 (a)、`-skip`、`-extend`）；来处 4（`-title-unknown`、`-outside`、`-outside-class`、`-outside-shape`）；理由 10（`-reason-missing`、`-lacks`、`-stale`、`-class-ui`、`-task-page`、`-closeout-other`、`-closeout-missing`、`-crosscut-other`、`-crosscut-missing`、`-until-expired`）；对 2（`-pair-not-two`、`-pair-same-file`：A12 两版同在 `a12-deactivate.spec.ts`）；登记 2（`-registry-dup`、`-why`）；阶段 1（`-phase-compare`：parity 的 20 个 `until` 与 keywords 的两个例外都到期，两个工具都 exit 1）。各自的输出行在 `PR:97–104`，失败处的摘要在 §4.8。
- **门禁**：`t4-final-lint-web`（parity 三行汇总在 keywords、i18n-keys 之后，turbo 50 个任务成功，根的 `//#check:lint` 与 `//#check:format` 也查 `tools/`）、`t4-final-knip`、`t4-final-keywords` 都 exit 0；`t4-scope`：`Makefile`、`knip.jsonc` 自 `8439bdcf` 的差恰是两份记下的行。

### 4.4 改标签的对

- **做法**（T5，`0d014afe`，`PR:117–141`）：只改标题里的编号与标签，断言不改；W9 的页面一格（`w9-deactivation.spec.ts:268-331`）原样移到新 `w9-deactivation-page.spec.ts`（移出前后逐字节相同，新文件只多八行导入与三行说明，77 行），接口文件 331 → 262 行；`w3-workspace-settings.spec.ts` 403 → 403（同一行里改标题）；`TP` 的四条 `until` 删去、`pairs` 加四条。
- **每一格由哪一句核**（`PR:124`；`pairs` 点名的函数）：
  - **W9**（`workspace:expectMembership`）：接口版 `w9-deactivation.spec.ts` 经命令重新激活与再停用之后的成员关系（`:237`、`:241`、`:242`、`:260`），页面版 `w9-deactivation-page.spec.ts:53`（被拒之后仍是活的管理员）、`:65`（停用之后结束）。
  - **G17**（`progress:expectCountedInDatabase`）：`g5-cycle-progress.spec.ts:151`、`g5-cycle-progress-page.spec.ts:123`、`g12-module-progress.spec.ts:124`、`g12-module-progress-page.spec.ts:140`——walt 是 acme 的管理员兼 Web 只看自己的访客，计数只算他看得见的（G5 两版与 G12 (page) 是两个，G12 (API) 是一个 Plan），即 G17 行的“访客读到的计数只算他能看见的工作项”与“工作区管理员兼访客”两格；整个矩阵仍是 Go 的 `TestPermissionMatrix`。
  - **H18**（`workspace:expectWorkspaceDeleted`）：`w3-workspace-settings.spec.ts:303` 与 `w3-workspace-settings-page.spec.ts:98`。**这一格的范围只是工作区删除的盖章**（spec §2.6 第 3 项、R5，负责人 Q2）：删除**工作区**时，工作区之下每张表的行（`EA/catalog.ts` 以目录读的 `workspaceTables`，`furnish` 给 M7 的通知、视图、收藏、最近访问、收集箱各造了行）与工作区同一时刻、同一人盖上删除（异步的表 15 秒内）。它不是设计 H18 行写的“立即不可见”的全部，也只是三种删除里的一种：项目与工作项的删除、60 天的清理（I21 的任务）由 Go 的删除组合测试与 I21 核。`pairs` 只有 `id` 与 `assert`，这个范围不写进 `TP`（re-118 m7）。
  - **F4**（`storage:assetRows`）：F9 两版各经 `fileStory`、`pageFileStory` 注册 `[local]` 与 `[s3]` 两份、跑同一段断言（`f9-comment-assets.spec.ts:52` 起、`f9-comment-files-page.spec.ts:182`），即 F4 行的前半句“local 和真实 S3 兼容服务通过同一契约”；`F4 (browser)` 作浏览器一半的补充，标签不动、不算版本（R11）。
- **选中不变**：`t5-configs-list` 对 `t3`：默认 628 条、文件 210 → 211（W9 的新文件），别的配置条数与文件数都相同；`t5-configs-select`：默认的 chromium 选中改过的十二条，`m6-pages` 三个引擎各选 `G5, G17 (page)`、`G12, G17 (page)`（`grep` 的 `G\d+ \(page\)` 认 `G17 (page)`），`m5-content` 三个引擎各选 `F4, F9 (page)` 的 `[local]`，别的十个配置一条也不选。
- **跑**：`t5-e2e`（十个故事文件，默认 chromium，19 passed = 14 + `s3-fixture` 5）；`m6-pages` chromium 与 firefox 4、webkit 2，`m5-content` 2 / 1，都过（`PR:132–136`）。
- **变异**（工具一级，改标签不改行为、没有性质一级的）：`t5-mut-w9-shared`、`-g17-shared`（嵌套，内层 exit 1；只改一个的对照 `-one` exit 0：G12 (page) 那一对还在）、`-h18-shared` 各恰一句 “<编号>: no page version's file imports … as a value and uses it”；`-f4-label`（页面标题改回 `F9 (page):`）→ “F4 lacks page versions and has no reason”与 “F4 is in "pairs" but lacks page versions”（`PR:128–131`）。

### 4.5 文件的对

- **断言**（`EA/storage.ts` 86 → 180 行，五个新函数）：`expectStoredAsset`（T6：`entity_type`、名字、大小、已上传、已绑定）、`expectIssueAssets`（T7：工作项下全部行的名字、大小、已上传）、`assetCountOf` 与 `expectCommentFileStamp`（T8：`f13` 原样的全表计数；`f14` 原样的三列查询，`by_admin` 改名 `by_deleter`）、`expectStoredFiles`（T9：按 id 的定稿键、sha256、已绑定、未删与磁盘上的字节，返回读到的行）；F3、F14 的接口版改调已有的 `assetRows`（同一个 `to_jsonb` 查询）。
- **对与点名的函数**：

| 编号 | `pairs` | 接口版 | 页面版（新） | 本机秒数（默认 chromium；页面配置的 chromium / firefox / webkit） |
|---|---|---|---|---|
| F1 | `storage:expectStoredAsset` | `f1-upload.spec.ts`（13 个情形各加一句） | `f1-upload-page.spec.ts` | 1.5；`m5-content` 1.6 / 2.3 / 2.4 |
| F3 | `storage:assetRows` | `f3-publication.spec.ts`（`rows()` 改调） | `f3-publication-page.spec.ts` | 1.5；1.6 / 2.3 / 2.4 |
| F2 | `storage:expectIssueAssets` | 新 `f2-refusals.spec.ts`（local） | `f2-refusals-page.spec.ts` | 接口 0.12、页面 1.6；1.7 / 2.1 / 1.8 |
| F13 | `storage:assetCountOf` | `f13-permissions.spec.ts`（加访客的一格） | `f13-permissions-page.spec.ts` | 2.1；2.2 / 3.0 / 2.5 |
| F14 | `storage:expectCommentFileStamp` | `f14-deletion.spec.ts`（查询搬走） | `f14-deletion-page.spec.ts` | 2.0；2.1 / 2.7 / 2.4 |
| F18 | `storage:expectStoredFiles` | 新 `f18-default-deployment-api.spec.ts` | `f18-default-deployment.spec.ts`（已有，`stored()` 改调） | 只在 `m5-demo`：接口 0.66 / 0.65 / 0.51，页面 13.3 / 14.8 / 14.9 |

- **共用的性质**（两版都过、落库相同）：F1 上传经确认、行已上传已绑定、名字与大小照选的（页面版另核 `Content-Disposition: attachment` 与下载的字节）；F3 重放的 PUT 答 409 `asset.object_exists`、`assetRows` 前后相同（页面版另核页面下载的仍是第一份字节）；F2 超限的附件不留行（接口版 413 `asset.too_large`，页面版在选时即说太大、“Upload file” 禁用、没有准备的请求），长度不符与篡改的签名什么也不存；F13 降为访客之后他在工作项上的上传被拒 403 `forbidden`、`assetCountOf` 不变（接口版为此加的一格排在 `:67` 之后、`:68` 之前，都用 `expect.soft`），离开项目之后下载答 404；F14 删评论给它的文件盖上与评论同一时刻、同一人的删除，新的取内容的授权 404，工作项自己的附件不变；F18 默认的 prod 部署里六种文件在重启前后键、哈希、绑定与磁盘上的字节都相同。
- **页面版的收尾**：`contentFilesPage` 的 `finish()` 之外每条都加 `requestsElsewhere` 与 `expectQuietConsole`（F13 带 `failedLoads(browserName, 403, 404)`：chromium、webkit 两行，firefox 无；别的不带预期行）；三个引擎的控制台都稳，没有一处放宽夹具。
- **F3 与 F18 的说明**（spec §2.11）：F3 的性质变异 `t6-mut-f3-replay` 红的是两版的 409 一句，点名的 `assetRows` 由工具一级的 `t6-mut-f3-shared` 证两版都导入并用到；F3 的“不能替换已发布的字节”由 Go 核（`SV/modules/asset/adapter/local/seal_test.go:82`、`object_test.go:152`：重放的 `Put` 答 `ErrObjectExists`）。`F18 (API)` 是 `deploymentTest`，默认配置照 `defaultDeployment` 排除它，只在 `m5-demo`（本机、三个项目，不进 CI）；`m5-demo` 3 → 6 条、1 → 2 个文件（`t9-configs-list`）。
- **变异**：每对一个工具一级的（`t6-mut-f1-shared`、`-f3-shared`、`t7-mut-f2-shared`、`t8-mut-f13-shared`、`-f14-shared`、`t9-mut-f18-shared`：各恰一句 “<编号>: no page version's file imports …”）；性质一级的 7 条见 §4.8。

### 4.6 规划的对

- **G14 (page)**（`g14-delete-planning-page.spec.ts` 74 行，`pairs`：`issue-planning:expectCycleRows`）：mem 在 Web 的迭代列表上以行的菜单删掉自己的 Sprint（删的流程 G3 (page) 已核，这一版新加落库的后果）：`DELETE /api/v0/cycles/{id}` 204、提示、Sprint 不在、Next 照在；Fix the login 仍在、在删除的那一刻被移出 Sprint、移出者是他（`expectCycleRows`），多一条他在那一刻的 `cycleLeft("Sprint")`（`expectPlanningActivity`）、`lastWrite` 是那一刻；Next 里的 Plan 不动；收尾 `expectListPageQuiet`。删模块的一半页面一侧不核，接口一侧 G14 (API) 已核。
- **G18 (page)**（`g18-cycles-switch-page.spec.ts` 149 行，`pairs`：`planning:expectCycles`）：管理员在 Web 的功能页关掉迭代（`PATCH /api/v0/projects/{id}` 答 200、体恰 `{ cycle_view: false }`）；成员重新载入迭代列表，说已关、不读、没有 Sprint 的菜单；Sprint 的页按地址打开：`GET /api/v0/cycles/{id}` 200、侧栏的标题照出，工作项的位置画 “Cycles is not enabled for this project.”、不列工作项、不读工作项与偏好，日期按钮禁用、菜单只给读；`expectCycles` 不变；管理员再打开，成员的 Sprint 页列出 Fix the login、给改，`expectCycles` 照旧。“关着时迭代页不列工作项”是 M6 定下、G15 (page) 已验的画法（spec §2.9），不是页面与接口的差；五个浏览器的做法见 §3 的 T10。
- **跑**：默认 chromium 两版四个文件 9 passed（G14 (page) 0.89 秒、G18 (page) 2.3）；`m6-pages` chromium / firefox / webkit：G14 (page) 0.96 / 2.1 / 1.8、G18 (page) 2.6 / 3.7 / 4.1（spec 估的各 8–12 秒之下）；控制台都静（`PR:261–262`）。两个新文件由 `m6-pages` 的 `testMatch` 与 `grep` 按名字选到（`t10-configs-select`），`m6-acceptance` 照旧只选主控的 `G18 (acceptance)`。
- **变异**：`t10-mut-g14-shared`、`-g18-shared` 各恰一句；性质一级的 2 条见 §4.8。

### 4.7 Webhook 的对

- **断言**（新 `EA/webhook.ts` 77 行）：`webhookRowOf(db, id)`（`url`、`owner_id`、`updated_by_id`、五类开关、`is_active`、`disabled_reason`、是否软删）、`webhooksOf(db, slug)`（这个工作区未删的 Webhook 的 id 与地址，按地址）、`secretSealedOf(db, id, secret)`（`k12-webhook-pages.spec.ts` 的 `sealedOnly` 原样搬来）、`deliveryLogsOf(db, webhookId)`（`owner_id`、`response_status`，按时刻）。已有的三个文件改调（`sealedOnly`、`:206-210` 的行查询、`ownedBy`、`k2-webhook-delivery.spec.ts:157-159`），期望一字不改（`t11-existing` 照过）。
- **接口版**（新 `k1-webhooks.spec.ts` 281 行，只在默认配置：`m8-pages` 的 `grep` 只取页面版；地址都是 IP 字面量，不经 DNS）：
  - **K1 (API)**（`pairs`：`webhook:secretSealedOf`）：alice 以 PAT 建、列、取、改、换密钥、删；建与换密钥的回答带 `nrv_whs_` 的密钥、只此一次，库里只有密文；bob（成员）六步各 403 `forbidden`，olga（不是成员）列与建 404 `workspace.not_found`、取改换删 404 `webhook.not_found`，被拒之后库不变（`webhookRowOf`、`webhooksOf`）；大写 `HTTP:` 的重复地址建与改都 409 `webhook.url_taken`。没有 `webhook.url_unresolvable` 一格（P2b R16：由 Go 的 `BS/webhook_management_test.go` 核）。K1 一行的“访客 403”由 Go 的 `BS/permission_matrix_webhook_test.go` 核（re-118 o1、o3）。
  - **K6 (API)**（`pairs`：`webhook:webhookRowOf`）：以 SQL 把 alice 的 Webhook 设为停用、原因 `failures`（同时设 `consecutive_failures` 与 `failing_since`）；bob 升为管理员之后改一类开关——所有者与修改者是 bob、原因照旧；alice 换密钥——所有者与修改者回到 alice、原因照旧（换密钥也是接管）。
  - **K9 (API)**（`pairs`：`webhook:webhooksOf`）：`169.254.169.254`、`168.63.129.16`、`10.0.0.1`、`127.0.0.2` 在建与改时都 422 `webhook.url_not_allowed`，建之后不多一行，改之后原来的行不变。
- **页面版**（改标签，只加不改）：`K1, K9, K12 (page):`（两处被拒之后各加一句 `webhooksOf` 不多一行）、`K6, K12 (page):`（不设停用原因，§3 的 ①：两版共用所有者与修改者，页面版的原因前后都是空）、`K7, K12 (page):`（轮询之后加一句 `deliveryLogsOf` 是 alice 的一行、200）。`m8-pages` 的 `--list` 与 `t3` 相同（48 / 8）。
- **K7 的两版共用**（`pairs`：`webhook:deliveryLogsOf`）：测试投递写一行、记下所有者、200；“每行只给那一行的所有者”两版都核：接口版 `K4, K7 (API)` 加第二个管理员读记录得空（`[200, []]`，标题不改），页面版今天就有（bob 的记录页 “No deliveries yet.”）。K7 的性质变异 `t11-mut-k7-log-owner` 红的是两版“第二个管理员得空”的句子，点名的 `deliveryLogsOf` 由工具一级的 `t11-mut-k7-shared` 证两版都导入并用到（spec §2.11）。
- **跑**：`t11-e2e`（四个文件默认 chromium，17 passed）；整套 chromium 里 K1 / K6 / K9 (API) 0.09 / 0.06 / 0.02 秒；`m8-pages` chromium / firefox / webkit：`K1, K9, K12 (page)` 6.9 / 5.4 / 7.3、`K6, K12 (page)` 4.4 / 5.0 / 5.0、`K7, K12 (page)` 1.6 / 2.6 / 2.4。四个点名的函数两版都过，没有差（`PR:295`）。
- **数与余量**（T11 Step 4）：默认 639 / 220（`L/t11-default-total.txt`）；整套 639 passed（4.7 分，0 个失败、0 个 flaky，`t11-e2e-json`）；落片与 `t11-margin` 见 §6。`t11-cp1-parity`：`pairs` 16 条恰是 spec §2.13 的名单，`until` 恰 K13–K16 的 `M8/P8`。

### 4.8 各 Task 的 RED、GREEN 与变异

计划内的变异共 67 个（T2 4、T4 33、T5 4、T6–T11 工具一级 12 与性质一级 14），都失败在所指的那一处、`restored=yes`；exit 0 的三张写明：`t2-mut-empty-catalog-old` 与 `t5-mut-g17-shared` 的外层是嵌套的 `mutate.py` 的退出码（判据看各自内层 `-inner` 的 exit 1），`t5-mut-g17-shared-one` 是对照。改产品的 14 条都在命令里先 `make build`，还原之后的重建（`t6-rebuild-*` 等）都 exit 0、`git diff --quiet -- server web` 为空；改 `web/` 的三条重打了前端。

| Task | RED（旧代码上） | GREEN | 变异 → 失败处 |
|---|---|---|---|
| T2 | `t2-red-app`、`t2-red-pg`：各只新两行 | `t2-locks`、`t2-go`、`t2-pg`、`t2-lint-go`、`t2-shard1` | `empty-catalog` → 只纯单元 ②；`-old`（嵌套）→ ② 与 `:182`、`:282`；`slug-passes` → 两个包新加的两行；`slug-refuses-all` → app 十行里八行、bootstrap 两格 |
| T4 | `t4-red-registry`：68 处 | `t4-parity`、`t4-census-cmp`、`t4-final-lint-web`、`-knip`、`-keywords` | 样本 6 → “reads its samples wrongly”；`design-row` → H22 无去处、H21 不在分母；`-dup` → H21 在两份设计；`-count` → 有编号的设计 6 份；`-heading` → M0 §9 一节没读；`title-outside` → (b)；`-hyphen` → (a)；`skip` → 不跑的测试；`extend` → 没教给工具的测试对象；`title-unknown` → H27 没有来处；`outside` → S9 没有标题、S5 没登记；`-class` → C4 没有类；`-shape` → 只许 S、C；理由 10 条各自那一句；`pair-not-two` → F1 缺页面版；`-same-file` → A12 两版在一个文件；`registry-dup`、`-why`；`phase-compare` → 两个工具的到期 |
| T5 | 无：改标签不改行为，证明是变异 | `t5-parity`、`t5-e2e`、`m6-pages`、`m5-content` 三个引擎、`t5-configs-list` | `w9`、`g17`（嵌套）、`h18-shared` → 各自那个编号；`f4-label` → F4 缺页面版 |
| T6 | 无：故事写在产品之后，证明是变异（T7–T11 同） | `t6-api`、`t6-e2e`、`-m5-content-cf`、`-webkit`、`t6-e2e-after` | `f1-shared`、`f3-shared` → 各自的编号；`f1-no-complete`（`upload-session.ts:178`）→ F1 (page) `:34` “File uploaded.”，再 `:35` 的 `expectStoredAsset`；`f3-replay`（`transfer.go:103` 答 204）→ 只有两版的 409 一句（页面 `:47`、接口 `:43`） |
| T7 | — | `t7-e2e`、`-m5-content-*`、`t7-e2e-after` | `f2-shared`；`f2-limit-server`（`asset.go:65`）→ 只 F2 (API) `:31` 的 413（答 500）；`f2-limit-web`（`upload-session.ts:87`）→ F2 (page) `:31-33` 的提示与 `:34` 的禁用；`f2-signature`（`token.go:76`）→ F2 (API) `:48-50` 的 403，再 `:51-53` 的确认与 `:54` 的 `expectIssueAssets` |
| T8 | — | `t8-api`、`t8-e2e`、`-m5-content-*`、`t8-e2e-after` | `f13-shared`、`f14-shared`；`f13-guest-write`（`asset_access.go:166`）→ F13 (API) `:82-84` 的 403、`:85` 的 `assetCountOf`、原 `:80` 的确认 403，F13 (page) `:57` 的 403、`:58` 的行内的话、`:59` 的 `assetCountOf`，之后 `finish()`；`f14-stamp`（`deletion_events.go:18`）→ 两版的 `expectCommentFileStamp`（接口 `:26`、页面 `:52`） |
| T9 | — | `t9-m5-demo-cf`、`-webkit`、`t9-m5-demo-after` | `f18-shared`；`f18-sha`（`publication.go:19` 写 64 个 `0`）→ 两版都停在 `EA/storage.ts:107` 的 sha 一句，重启之前 |
| T10 | — | `t10-e2e`、`-m6-pages-cf`、`-webkit`、`t10-e2e-after` | `g14-shared`、`g18-shared`；`g14-keep-membership`（`membership_events.go:39`）→ 两版的 `expectCycleRows`（页面 `:62`、接口 `:91`）；`g18-page-gate`（`planning-page-layout-root.tsx:93` 翻转）→ G18 (page) 恰 `:102` 与 `:134` 两句 |
| T11 | — | `t11-existing`、`t11-e2e`、`-m8-pages-cf`、`-webkit`、`t11-e2e-json` 639 | `k1`、`k6`、`k9`、`k7-shared`；`k1-unsealed`（`views.go:48`）→ 恰四句 `secretSealedOf`：K1 (API) `:85`、`:132`，K1, K9, K12 (page) `:219`，K6, K12 (page) `:291`；`k6-no-takeover`（`webhook.go:134`）→ K6 (API) `:233`、`:236`，K6, K12 (page) 说接管的三句与 `:273`；`k9-admit`（`locks.go:92`）→ K9 (API) `:276`、`:277`、`:279`，K1, K9, K12 (page) `:152`、拒的四句与 `:154`；`k7-log-owner`（`logs.sql.go:99`，保留 `$2`）→ K4, K7 (API) `:166`，K7, K12 (page) `:109`、`:110`，没有 42P18 |

T1、T3、T12 不加守卫。T4 的变异的输出行逐条在 `PR:97–104`。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（主控，T3 之后、T4 之前） | `494a6edd` | `sh L/gates.sh cp0` 九张收据都 exit 0、`inputs_unchanged`：`cp0-gen-check` 8.3 秒、`cp0-lint-go` 5.3、`cp0-test-shard0` 433.0、`-shard1` 471.4、`-shard2` 540.1、`cp0-lint-web` 3.7、`cp0-knip` 4.9、`cp0-test-web` 128.9、`cp0-build-e2e` 293.7（628 passed，4.8 分）；bootstrap 296.679 / 465.383 / 528.812 秒（`/usr/bin/grep -H` 逐个文件读；三路 878 个中的 224 / 303 / 351，名单 cksum 同 P5，`PR:78`） | — |
| mid（主控，T8 之后、T9 之前） | `0656cb07` | `sh L/gates.sh mid` 九张都 exit 0：`mid-gen-check` 5.8、`mid-lint-go` 2.1、`-shard0` 426.8、`-shard1` 494.2、`-shard2` 536.3、`mid-lint-web` 3.7、`mid-knip` 2.7、`mid-test-web` 119.3、`mid-build-e2e` 292.2（634 passed，4.8 分）；bootstrap 293.013 / 487.025 / 529.778 秒（对检查点 0 −3.7 / +21.6 / +1.0；两者之间没有改 `server/`）；`mid-e2e-json` 634 passed；`mid-margin` 都在八成之下（`PR:228`） | — |
| 分支 CI 1（主控，T11 之后） | `0890b8db` | — | 48905620813：attempt 1 六个作业 success，e2e (2) 在装浏览器一步红（56 秒；`packages.microsoft.com` 答 403，外部的源，不是代码），主控照 C4 `gh run rerun --failed` 一次，attempt 2 的 e2e (2) success（931 秒），整个 run success；bootstrap 337.770 / 700.828 / 593.777 秒；web 345 个文件 / 3887 条与 344 / 3602；e2e 327 passed（12.5 分）与 317 passed（13.9 分）（`PR:335–336`） |
| 检查点 1 与分支 CI 2（主控，T12 的 Step 4–5） | 〔主控回填〕 | 〔主控回填〕 | 〔主控回填〕 |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；前四行照 `SR5` §5（原件在 P5 的归档台账 `A/ci-ci1`、`ci-ci2`、`ci-fin`、`ci-main`）——P5 的分支 CI 1、2，最终分支 CI（`f8ccba41`，与本段的基线 `8439bdcf` 同树）与合入后的 main CI，作本段的比较，也是 `L/p6-margin.py` 的四个样本。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 48635136147（P5 的分支 CI 1，`bdc515b7`） | 689 / 36 / 70 / 552 / 317.896，20261129.29.1 | 764 / 734 / 702.557，20261129.29.1 | 700 / 667 / 635.381，20261129.29.1 | 472 / 3 / 67 / 352 / 4 / 10，20261129.29.1 | 648 / 623，20261129.29.1 | 1099 / 27 / 50 / 970，20261129.29.1 | 911 / 42 / 34 / 780，20261129.29.1 |
| 48652026858（P5 的分支 CI 2，`248161ae`） | 701 / 36 / 74 / 554 / 319.912，20261129.29.1 | 721 / 683 / 659.382，20261129.29.1 | 621 / 582 / 558.614，20261129.29.1 | 484 / 3 / 72 / 365 / 4 / 12，20261129.29.1 | 447 / 421，20261129.29.1 | 888 / 35 / 34 / 777，20261129.29.1 | 1056 / 26 / 43 / 938，20261129.29.1 |
| 48667860607（P5 的最终分支 CI，`f8ccba41`） | 722 / 41 / 83 / 566 / 323.983，20261129.29.1 | 832 / 797 / 762.782，20261129.29.1 | 656 / 625 / 598.449，20261129.29.1 | 709 / 5 / 99 / 554 / 7 / 19，20261129.29.1 | 630 / 608，20261129.29.1 | 863 / 38 / 34 / 741，20261129.29.1 | 1236 / 25 / 52 / 1109，20261129.29.1 |
| 48673620241（P5 合入后的 main，`8439bdcf`，本段的基线） | 838 / 51 / 100 / 656 / 355.754，20261129.29.1 | 694 / 663 / 639.650，20261129.29.1 | 627 / 593 / 569.582，20261129.29.1 | 443 / 3 / 64 / 340 / 4 / 10，20261129.29.1 | 625 / 603，20261129.29.1 | 1203 / 259 / 35 / 861，20261129.29.1 | 958 / 37 / 34 / 836，20261129.29.1 |
| 48905620813（分支 CI 1，T11 之后，`0890b8db`；e2e (2) 是 attempt 2） | 772 / 43 / 85 / 609 / 337.770，20261129.29.1 | 761 / 731 / 700.828，20261129.29.1 | 652 / 620 / 593.777，20261129.29.1 | 690 / 4 / 99 / 539 / 6 / 19，20261129.29.1 | 438 / 401，20261129.29.1 | 856 / 26 / 32 / 754，20261129.29.1 | 931 / 21 / 33 / 837，20261129.29.1（attempt 1：56 秒，装浏览器 11 秒 failure，Build 与 E2E 没跑） |

- **出处**：原件 `L/ci-ci1/`（attempt 1）与 `L/ci-ci1b/`（attempt 2）的 `jobs.json`、作业日志与 `summary.txt`（主控取，`PR:335–336`）：run 48905620813，`head_sha` 都是 `0890b8db…`；attempt 1 的七个作业六个 `conclusion` success、e2e (2)（150413145780）failure；attempt 2 只重跑 e2e (2)（150419746881，success），另六个作业照 attempt 1 记（`jobs.json` 的时刻相同）。表里的 e2e (2) 取 attempt 2，别的取 attempt 1。bootstrap 的三个数逐个从各自的作业日志读（server (0) 150407650526、(1) 150407650483、(2) 150407650150，`/usr/bin/grep -H`）。
- **映像**：七个作业与重跑的 e2e (2) 都是 20261129.29.1，与上面四行和余量的四个样本相同。
- **核**：三路的抬头是 878 个中的 224、303、351，名单 cksum `1373432518 8668`、`620350697 11564`、`119073986 13489`（4 个 CPU）——与期望相同（T2 没有新的顶层测试）；三路的日志都是 `ok … bootstrap`；两次的 14 份作业日志都没有 `--- FAIL`。web (1) 345 个文件 / 3887 条，web (2) 的 web 应用 344 个 / 3602 条（另有 api-client 2 / 12、constants 3 / 28、utils 9 / 112、ui 4 / 33、editor 15 / 147，只在第 2 片跑），与 P5 的最终分支 CI、main 相同（本段不加单测）。e2e 327 passed（12.5 分）+ 317 passed（13.9 分，attempt 2）= 644 = 639 + 5，与 `t11-shard-lists` 的 327 / 317 相同；没有 failed、flaky。web (1) 的 Lint 一步里有 `parity.mjs` 的三行汇总，与 `t12-parity` 逐字相同（`L/ci-ci1/job-150407650569.log`）。
- **attempt 1 的红与重跑**：e2e (2) 在 “Install the Playwright browsers”（`pnpm exec playwright install --with-deps --only-shell chromium firefox`）一步 11 秒即失败、作业 56 秒：`--with-deps` 的 `apt update` 取 runner 镜像自带的 `packages.microsoft.com` 源，00:39:04 答 `403 Forbidden`（`L/ci-ci1/job-150413145780.log:309-310`），`apt` 报 “Failed to fetch … 403 Forbidden” 与 “is no longer signed”（`:329-330`），安装退出码 100（`:331-332`）；Build 与 E2E 没跑，没有一条测试跑到。约一秒之前（00:39:03）同一个 run 的 e2e (1) 取同一个源成功（`L/ci-ci1/job-150413145736.log:304`，`Get:6 … InRelease`），之后全部测试过。判为外部的源对那台 runner 的一次性拒绝，不是代码。照负责人 2026-12-10 的 C4（在线装浏览器，环境原因只重跑一次），主控以 `gh run rerun --failed` 重跑一次；attempt 2 的 e2e (2) 在 00:55:12 取同一个源成功（`L/ci-ci1b/job-150419746881.log:303`），931 秒、317 passed，整个 run success（`PR:335–336`）。
- **占期限**：server 作业 772 / 761 / 652 秒占 25 分钟的 51.5% / 50.7% / 43.5%，bootstrap 占 `go test` 1200 秒的 28.1% / 58.4% / 49.5%，web 690 / 438 秒占 25 分钟的 46.0% / 29.2%，e2e 856 / 931 秒占 35 分钟的 40.8% / 44.3%。都在八成之下；最高是第 1 路的 bootstrap 58.4%（`t11-margin` 估的至多 69.3% 之内）。
- **判别**（照 `SR4` §5 的判别法：同映像，对 P5 的四次；同树的 `f8ccba41` 与 `8439bdcf` 两次之差即 runner 的快慢）：
  - **server**：三路作业 772 / 761 / 652 秒都在 P5 四次的 689–838、694–832、621–700 之内；bootstrap 337.770 / 700.828 / 593.777 秒都在 317.896–355.754、639.650–762.782、558.614–635.381 之内，同树的两次第 1 路差 123.1 秒（762.782 对 639.650），本段的第 1 路落在两者之间。本段在 server 上只加第 1 路两个子格（本机路内约 0.3 秒）与第 0 路两行（毫秒级），看不出。
  - **web**：web (1) 作业 690 秒、Unit 539 秒在 P5 四次的 443–709、340–554 之内、近慢端；Lint 一步 99 秒等于四次的最慢（64–99），本段只多 `parity.mjs` 约 0.3 秒——同树的两次 web (1) 差 266 秒（709 对 443），是 runner 的快慢。web (2) 438 秒、Unit 401 秒比四次的最快（447、421）还快（本段不加单测）。
  - **e2e**：e2e (1) 作业 856 秒比四次的最快 863 还快 7 秒，E2E 一步 754 秒在 741–970 之内；e2e (2)（attempt 2）931 秒、E2E 一步 837 秒在 911–1236、780–1109 之内。本段的增量本机第 1 片 10.0 秒、第 2 片 5.1 秒（× 1.3 约 13、7 秒），同树的两次 e2e (2) 差 278 秒——淹在 runner 的快慢里。
  - 结论：七个作业的快慢都在 P5 四次之内或更快，是 runner 的快慢，不是代码；attempt 1 的红在任何测试之前，是外部的源。

## 6. 新测试的落路与余量

- **server**：T2 的两行在 `TestWorkspacesReactivateMemberErrors` 的表里（桶 56、bootstrap 第 1 路，`t3-go-shards`；单跑 1.58 秒、路内 0.28 秒，`PR:71`），app 的两行在 `TestReactivateMemberRefusals`（`workspace/app` 包，只在第 0 路，毫秒级）；N2 不加时间。没有新的顶层测试：三路仍是 878 个中的 224 / 303 / 351、名单 cksum 不变（`t2-shard1`、检查点 0、mid）。
- **web**：本段不加单测。`make lint-web` 多一个 `node tools/parity.mjs`（每次 0.30–0.35 秒：`t4-parity` 0.34 … `t11-parity` 0.33）；本机 `make lint-web` 的秒数随 turbo 的缓存波动（`t3-lint-web` 5.71、`t4-lint-web` 3.90、`t4-final-lint-web` 3.70、T5–T11 的 5.69–6.67、`cp0` 与 `mid` 3.7），比不出工具的那 0.3 秒；mid 与 T11 之后照主控的 Ruling 以 0.4 秒作 web 的增量（`PR:228`）。
- **e2e**：新故事 11 条在默认配置（chromium）里；CI 的 `--shard` 以文件为单位（`t11-shard-lists`：第 1 片 327 条 104 个文件、第 2 片 317 条 119 个文件）。F 的六条（F1、F2 ×2、F3、F13、F14）落第 1 片，G14、G18 的页面版与 `k1-webhooks.spec.ts` 的三条落第 2 片。增量（`t11-e2e-inc-2`，`t11-e2e.json` 的每条对 `t3-e2e.json` 的同一个故事；改过的文件里只计增长）：第 1 片 10.0 秒（五个页面版 1.52 + 1.83 + 1.50 + 2.45 + 2.62、F2 (API) 0.09），第 2 片 5.1 秒（G14 (page) 0.91、G18 (page) 3.40、K1 / K6 / K9 (API) 0.09 / 0.06 / 0.02，增长的 K5 (API) 0.35、W3 的三条 0.24、`K4, K7 (API)` 0.04），合 15.1 秒（spec 估的 60–110 秒之下）。`F18 (API)` 只在 `m5-demo`（本机，不进 CI）；页面配置只在本机跑（`m5-content` 63 → 78、`m5-demo` 3 → 6、`m6-pages` 135 → 141、`m8-pages` 48 不变）。e2e 维持 C4（负责人 2026-12-10）。
- **余量**（`L/p6-margin.py`，样本是 P5 的四次 CI，都在映像 20261129.29.1；两种估法取较大的；八成为停线）：

| 何时 | 增量（server 三路 / web / e2e 两片，秒） | 最高 | 收据 |
|---|---|---|---|
| T3 的底 | 0,0,0 / 0 / 0,0 | 第 1 路 bootstrap 832（69.3%）；server 作业至多 902（60.1%）；web 至多 760（50.7%）；e2e (1) 1203（57.3%）、(2) 1236（58.9%） | `t3-margin-dry` |
| mid | 0.2,0.2,0 / 0.4 / 9.7,9.7 | 第 1 路 bootstrap 832（69.3%，底）；server 作业至多 902（60.2%）；web 至多 761（50.7%）；e2e (1) 1216（57.9%）、(2) 1249（59.5%） | `mid-margin` |
| T11 之后 | 0.2,0.2,0 / 0.4 / 10.0,5.1 | 第 1 路 bootstrap 832（69.3%，底）；server 作业至多 902（60.2%）；web (1) 754（50.3%）、(2) 761（50.7%）；e2e (1) 1216（57.9%）、(2) 1243（59.2%）；15.1 秒全落一片也只到 e2e (2) 1256（59.8%） | `t11-margin` |
| 分支 CI 1 的实测（48905620813） | （实测） | 第 1 路 bootstrap 700.828 秒（58.4%）；server 作业至多 772（51.5%）；web 至多 690（46.0%）；e2e 至多 931（44.3%，e2e (2) 的 attempt 2） | `L/ci-ci1/summary.txt`、`L/ci-ci1b/summary.txt` |
| 分支 CI 1 之后（主控） | 0.2,0.2,0 / 0.4 / 10.0,5.1 | 与 T11 之后逐字相同（样本仍是 P5 的四次）：第 1 路 bootstrap 至多 69.3%（底）、e2e (2) 1243（59.2%） | `t12-margin-ci1` |

都在八成之下：实测最高是第 1 路的 bootstrap 58.4%，在估计的至多 69.3% 之内；本段不动 CI 的预算、期限与作业结构（spec §2.13）。最高的第 1 路 bootstrap 69.3% 是今天的底（P5 合入后的 main 639.650 秒 × 1.30），本段在那一路只加约 0.3 秒。

## 7. 交给 P7–P8 与收尾

- **给 P7a、P7b、P7c**：
  - K13–K16 在 `TP` 里 `until: "M8/P8"`，到期是 P8 的第一个提交（phase 改 `M8/P8`）。P7a 加 K13 的 `GET /instance` 的版本、提交与源码的接口版，P7c 加帮助菜单的页面版（标题 `K13 (API)`、`K13 (page)`，两版在不同的文件、从 `EA/` 导入 `pairs` 点名的同一个函数），之后删条目、加进 `pairs`；K14（发布物）、K16（内存实测）由做它的那一段补版本或照命令行、任务、纯界面归类——“收尾与发布”是闭名单，不收它们，三类都不合时是给负责人的问题；P7b 定 K15 的演练（是 `nerve` 子命令与脚本即照“命令行”）。工具与登记的用法见 §4.3；登记改动之后 `make lint-web` 即核。
  - **负责人 2026-12-12 的发布时机**（`PR:86`）：P7a 照做 `release.yml` 与 Environment `release` 的闸（代码里），不请负责人建 Environment；`D:459`（§12 的 P7a 一行）写的“主控请负责人在 GitHub 上建 Environment `release` 并设自己为必须的审批人”由 P7a 的 spec 照此改实；要 Environment 的步骤（P8 的草稿预演、收尾的打标签与发布）等负责人冒烟与放行之后；收尾时给负责人一份本机运行与冒烟的指引。
  - **预检提的邻居**（spec R10、§5）：HTTP 的 `{slug}` 路径参数原样交到查询（`/workspaces/%FF`；`lockAndDecide` 的三处 `LockWorkspaceBySlug`，T2 没动，`PR:66`、`:72`），可能与观察 ③ 同一类（不是 UTF-8 的字节到 Postgres 答数据库错误而不是“没有”）；本段不看，交 P7 或 v0 之后。
- **给 P8**：
  - K17 的证据是 `node tools/parity.mjs` 在最终候选上 exit 0 且 `TP` 没有 `until` 条目；发布前清单加一行“`TP` 没有 `until`”。以后新加的故事编号（含 v0 之后）照同一个工具：标题要么成对、要么登记理由；新的收尾行要进闭名单，须负责人同意。
  - 页面配置与 `m5-demo` 只在本机跑（R3）：本段补的 F 页面版（`m5-content`）、`F18` 两版（`m5-demo`）、G14、G18 的页面版（`m6-pages`）在发布前清单的“全部页面配置本机一次跑完”里。
  - **偶发清单两件**（T3，§3）：① `t3-e2e-json` 的 global setup 里 S3 起不来（`e2e/fixtures/s3.ts:81` 的 “S3 data plane did not become ready”，create-bucket 在约 60 秒里没回答；同一 HEAD 半小时后整套 628 passed；本机代理的 TUN 开着；疑似环境，重跑一次即过）；② 诊断缺口：`s3.ts:81` 在到期时只抛一句固定的话、丢掉最后一次尝试的错误（`createBucket` 的循环在 `left <= 0` 时不带它），看不到更深的因——验收：到期的错误带上最后一次的原因（如 `cause`），以一格单测或一次有意的超时核。
  - **超过 400 行的文件**（都早于 P6，P6 只做净行 0 的改）：`BS/project_write_locks_test.go` 405 行（P5 的 T4 由 426 减到 405；本段 T2 改 `:143`，净行 0）、`ES/workspace/w3-workspace-settings.spec.ts` 403 行（T5 只改 `:32` 的标题）；plan 点名不碰的 `ES/collaboration/h9-intake-list-page.spec.ts` 408 行同类。交 P8 的整理：拆到 400 行以内，或写明不拆的理由。
  - **`packages.microsoft.com` 会拒 runner**（分支 CI 1 的 attempt 1，§5）：runner 镜像自带这个 apt 源，e2e 装浏览器一步的 `playwright install --with-deps` 经它 `apt update`，源答 403 即装浏览器失败、整个 e2e 作业红（`L/ci-ci1/job-150413145780.log:309-332`）；同一秒另一台 runner 取得到，重跑一次即过。记进 P8 的偶发清单；装浏览器一步要不要改（例如不经这个源），照 C4 要负责人定，本段不改。
- **v0 之后**（`D:437` 的清单）：已成对的 92 个的“同一组断言”。今天 23 个过得了规则 6（有共同的 `EA/` 函数，其中有 `storage:imageHTML`、`issue:byId` 这样不是断言的），40 个两版在同一个文件，29 个没有共用的导入（H2–H17 除 H1、F5–F8、K10、K11、K18 等）；照本段的文件一级、点名函数的规则逐个改写，验收：`pairs` 收进全部两版的编号、工具照过（spec §5）。
- **告知负责人**（spec §7；随本段的报告以大白话写）：
  - **分母与表外**（R2）：照设计取各 M 设计 §2 的故事表（138 个）；S1–S8 冒烟与 C 号的浏览器核对不在分母里，登记来处、不计；只有页面版的 6 个表外编号（C4、C10、C12、S6–S8）带 `ui` 的类，工具核。设计 2026-12-02 的 87 / 8 / 14 / 18 + 5 是按标题普查、含 S 与 C 的数，按分母是 92 / 12 / 9 / 7 / 18；P6 之后两版 108、命令行 5、任务 9、纯界面 7、收尾与发布 4、横切 1、之后的阶段 4。
  - **G17、H18、H19**：照负责人的 Q2 做了；H18 的那一对只核**工作区**删除的盖章，不说过头（§4.4）。
  - **`reactivate-member --slug`**（R10）：本段修了——不像 slug 的参数（不是 UTF-8、含 NUL 等）答 “No workspace has this slug.”、不查；谓词是 `domain.CheckSlug`，比 P5 的 `StorableEmail` 严，因 `workspaces.slug` 列上的约束，对存着的行等价。
  - **投递读作“任务”**（预检 m14 ①，主控定维持）：K2、K3、K4、K5、K8 归“任务”。设计 `:470` 的括号是“没有用户的写”，而这些投递都由用户的写触发；本段读作“用户的写不是它的主体”（触发的写是各自故事的，投递本身没有页面或接口可调）；用户看得见的投递记录（K7）成对。
  - **K12 归纯界面**（预检 I7 ②，主控定）：K12 一行与 G19、H20 同形（键盘与焦点、换会话与迟到的回答）；新的接口测试只标 `K1 (API)`、`K6 (API)`、`K9 (API)`，K12 的页面三格标上 K1/K9、K6、K7，作那三个编号的页面版。
  - **余量**：T11 之后本机估计至多 69.3%（第 1 路 bootstrap，今天的底，本段在那一路只加约 0.3 秒）、e2e (2) 59.2%；分支 CI 1 实测最高是第 1 路 bootstrap 700.828 秒（58.4%），作业至多 772 秒（server (0)，51.5%），都在八成之下；本段不动 CI。
  - **分支 CI 1 重跑了一次**：第一次（attempt 1）六个作业绿，e2e 的第 2 片在装浏览器一步就失败了（56 秒，一条测试也没跑）——装浏览器时要从 runner 镜像自带的微软软件源（`packages.microsoft.com`）取索引，那个源对这台机器答了 403 拒绝；约一秒之前同一个 run 的第 1 片取同一个源是好的、全部测试过。这是外部的源一次性的拒绝，不是本段的代码。照负责人 2026-12-10 定的 C4（在线装浏览器，环境原因只重跑一次），主控只重跑了失败的那一个作业，第二次全绿（317 条全过，这次源正常）。以后若这个源常拒，装浏览器一步要不要改由负责人定（给 P8 的一条）。
  - **发布的时机**：负责人 2026-12-12 的话已照记（上面给 P7a 的一条）：`release` Environment 先不建，这一版全部跑完之后负责人亲自冒烟、放行之前不走要 Environment 的步骤。
- **有条件才要负责人**（spec §7）：没有撞上——补的版本没有一处暴露页面与接口落库的差（T6–T11 每对的点名函数两版都照过）、没有要改用户可见行为或跨模块的修根因、没有加依赖、e2e 没有因本段红（`t11-e2e-json` 639 passed）、本机余量在八成之下（至多 69.3%）、分支 CI 1 实测至多 58.4%；分支 CI 1 的一次重跑是 C4 允许的环境原因（外部的源），没有再红。

## 8. 文档

- **T1**：`SR5`（326 → 353 行）的状态行与 `:8`、§5 的检查点 1 一行与作业表的末三行及其后一条、§6 余量表的三行实测、§9 的引言、新写的 §9.3–9.5；P5 spec（461 → 462 行）的状态行、§2.4 第 3 项之后一行（N1）、§4 的 A1–A15 勾上并带出处（条文一字不改）；P5 plan（273 → 274 行）的抬头与 `:131` 之后一行（N1）；设计 `:524`（行内改，772 行不变，`t1-design-lines`）；`tools/keywords.json` 的 phase `M8/P5` → `M8/P6`；本记录的骨架——这些在 T1 的提交 `6c5f23412d22f23cf207ae26c176a9852fde95df`。数都由 `t1-p5-numbers` 从 `A` 的原件重算（31 张 `cp1-*`、10 张 `cp1b-*` 与 23 张 `fin-*` 收据及 `cp1-*.out`、`fin-*.out`，`cp1`、`fin` 三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`cp1-*`、`fin-*` 的 e2e 日志，`ci-ci2`、`ci-fin`、`ci-main` 的 `summary.txt`、`jobs.json` 与作业日志，限定复核的结论、N1、N2 与三条观察，`progress.md:496-532`，清单，合并的 git 事实），`summary.txt` 以 `t1-ci-summary-ci2`、`-fin`、`-main` 重算逐字相同，档案 `t1-p5-verify`（2889 个文件、2932 个成员）。检查：`t1-keywords`、`t1-doc-links`、`t1-tables`、`t1-design-lines`。
- **T2–T11 随各自的提交**：没有改文档；代码里的说明——`reactivate_member.go` 守卫的五行说明与两个测试的文档注释各一句（T2）、两个 W9 文件的文件头（T5）、`k12-webhook-pages.spec.ts` 文件头加 `k1-webhooks.spec.ts`（T11）、新故事文件的版权行与说明对的注释（T6–T11）、`Makefile` 与 `knip.jsonc` 的说明（T4）。
- **T12**（本记录所在的提交，4 个文件；plan 的 T12 列两个，主控的派单另点名 spec 与 plan 的改实，`PR:324`、`:327`）：
  - 本记录 §1–§8（87 → 277 行）；spec 296、plan 236 行不变（都是行内改）；
  - 设计（行内改，772 行不变，`t12-design-lines`）：`:23` 的“对等”一条末尾补 P6 之后的数；`:458` 的 P6 一行补“补成 16 对”的实数与本记录的链接；`:470` 补“P6 之前已成对的按分母是 92 个”、F18 补了接口版与实施的一句；`:525` §14 的 P6 一行（进行中，链到 spec、plan 与本记录）；
  - spec：状态行；§2.1 第 1 项的“十二个配置”改为五组、十次（主控的笔误，`PR:57`）；§2.3 的 `t3-go-shards` 只算 bootstrap 的一个、`t3-e2e-json` 重跑一次；§2.5 的两个文件的实际行数、`CLOSEOUT` 不导出、规则 3 另两种响亮的失败；§2.6 第 1 项 W9 的行数与文件头；§2.7 的 `EA/storage.ts` 行数、F1 的字节经浏览器的下载、F2 的上限读 `GET /instance` 与篡改一格的“什么也没存”、F2 与 F13 的变异照实、F13 (page) 的两句与移出项目的写法、F14 (page) 的授权地址；§2.8 的 `sha` 一句；§2.9 第 2 项 G18 (page) 的五个浏览器与草稿；§2.10 四个读的函数、`K4, K7 (API)` 的标题不改；§2.13 余量的实测与 web 的增量；
  - plan：抬头；T4 的 Interfaces（`phase.mjs` 导出三个）；T3 Step 2 的重跑；mid 的 web 输入（主控的 Ruling）；T12 的 Files（4 个）；“超限时的拆法”的实施数；“性质与变异”表不改，实际的失败处在 §4.8。
  - 检查：`t12-diff-totals`、`t12-parity`、`t12-doc-links`、`t12-keywords`、`t12-tables`、`t12-design-lines`、`t12-lint-web`、`t12-diff-check`；补齐分支 CI 1 之后重跑 `t12-parity-2`、`t12-doc-links-2`、`t12-keywords-2`、`t12-tables-2`、`t12-design-lines-2`、`t12-diff-check-2`，都 exit 0。

## 9. 审查与集成

（整分支审查（`fable`，负责人 2026-12-09）、修复轮与限定复核、终检与最终分支 CI 在本段写；合并、main CI 与归档照前几段的做法由下一段的 T1 回填，连同设计 §14 的 P6 一行。）
