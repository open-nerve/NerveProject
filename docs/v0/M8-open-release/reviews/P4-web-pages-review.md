# M8 / P4：网页的 Webhook 与调用日志页（阶段记录）

> 状态：已完成（2026-12-10）。合并 `8308569d`（`--no-ff`），main CI 48473953391 attempt 1 七个作业全绿（§9.5）；检查点 1（`77c6bbf8`）全过、分支 CI 2（48452522690）七个作业全绿（§5）；整分支审查可以合并（Critical 0、Important 0、Minor 6），修复轮六个提交（§9.1–9.2）；限定复审修复都接受、可进终检（0/0/3/1，§9.3）；终检 `fin` @ `60c41699` 22 张收据都 exit 0，最终分支 CI 第一次 48461827367 红在 e2e (1) 的 M7 H20 (page)（接受弹窗的描述编辑器还没挂上，不是 P4 的产品回归），编辑器等待的两个只改 `e2e/` 的提交（`41d18a6b`、`f939de55`）之后第二次 48470089973 全绿（§9.4）。§5 的三行、§9.2 末段（F3）、§9.3–9.5、§7 第 3 条的一处与本节末负责人 2026-12-10 对 C4 的决定由 P5 的 T1 照归档台账回填（2026-12-10）；限定复审的 F1 进 P5 spec §2.11，F2、O1 由 P5 的 T2 做。T1–T11 与 T12 的 Step 1–3 做完（§1）：12 个 Task 照 plan、不拆，另两个提交是主控的裁定——T2 的默认套件查出的 I14 (page) 的竞态（`aac2f578`）与 T9 的 K12 第 5 条查出的 T5 的删除之后的修（`bd0fdade`）。T1 做完 P3b 与 H20 修复的回填、phase 改 `M8/P4`（§4.1、§8）；T2 收集箱的三格与选第一行的守卫；T3 只出台账；T4–T6 Webhook 的数据层、列表、新建、详情、投递记录与测试投递；T7 删 `APIService`、`api-request-url`、`axios`，关键词加 `old-api-client`；T8 个人设置的调用日志页；T9、T10 K12 (page)、K10 (page) 进 `m8-pages`；T11 五处故事等编辑器。检查点 0（`aac2f578`）与 mid（`e26cce7c`）全过，分支 CI 1（48441204242 @ `4809af5d`）七个作业全绿、都在八成之下（最高是 server (1) 的 bootstrap 占 `go test` 期限的 65.1%、e2e (1) 54.7%，§5）。默认套件 611 → 619 条（202 → 205 个文件），web 应用的测试文件 665 → 677 个，web 的 oxlint 上限 14 → 12；后端、契约、生成物与 CI 不动。检查点 1、分支 CI 2、整分支审查、修复轮由主控写（§5、§9.1–9.2），之后的由 P5 的 T1 回填（§9.3–9.5）。
>
> - **文档**：[P4 spec](../specs/P4-web-pages.md)、[P4 plan](../plans/P4-web-pages.md)，预检 [re-113](../../../reviews/re-113-M8P4预检.md)（修正后可执行，严重 0、重要 6、次要 11、观察 10，逐条见 re-113 §6，主控的 Ruling ①–⑧ 在 `PR` 的“预检 re-113”一行）与复核 [re-114](../../../reviews/re-114-M8P4预检复核.md)（修正后可执行，严重 0、重要 1、次要 7、观察 8，逐条见 re-114 §6，主控的 Ruling 在 `PR` 的“复核 re-114”一行）。实施之后 T12 照台账里主控的 Ruling 把 spec 与 plan 改实（§8）。
> - **基线与分支**：基线 main `7ca1fae2`（H20 修复的合并，`7ca1fae246ffb8dca6578fb1a71a20edefe6d0e6`，父 `9df9f240`、`a8c620db`，树与 `a8c620db` 相同；`9df9f240` 是 P3b 的合并，`9df9f240ad044ee796781fa7ae6842cbf2e4ef92`，父 `18466e08`、`abae1d95`；main CI 48354918600 attempt 1 全绿），分支 `codex/m8-p4`；设计的修订、spec 与 plan 的提交 `a632bd8d`（起草，`a632bd8da892fbba75f93322d5b388d37d7b0309`）、`ea5c2c6e`（re-113 的修正，`ea5c2c6e0cf12269b5f49833cd36b14490ba45a7`）、`854a522f`（re-114 的修正，`854a522f215e94f21d586589602f8a9b1f9a93a2`）。
> - **台账**：`.superpowers/sdd/M8-P4-web-pages/progress.md`（ignored，随阶段归档）；下文的收据标签都在台账里，`PR:<n>` 是台账的行。
> - **谁写哪一节**：T1 写本骨架、§3 的 T1、§4.1 与 §8 的 T1；T2–T11 只写台账；T12 的 Step 1–3 照台账写 §1–§8（§5 的检查点 0、mid 与分支 CI 1 在内）；检查点 1 与分支 CI 2 由主控回填 §5、§6；整分支审查、修复轮与限定复审、终检与最终分支 CI 写 §9；合并之后的几项（合并、main CI、归档）由下一段（P5）的 T1 回填（同 P3b 由本段的 T1 补记）。
> - **缩写**：同 spec（`SRb` = P3b 阶段记录 [P3b-api-docs-review.md](P3b-api-docs-review.md)，`A` = P3b 的归档台账，`H` = H20 修复的归档台账，`H1`、`H2`、`H3`、`H7` = M1、M2、M3、M7 的收尾交接）。

## 1. 方法与范围

照 `D:456` 与 spec §1：把 K12（`D:43`）与 K10 的页面一半（`D:41`）做全——Webhook 的列表、新建（一种规则的地址框、五类开关、密钥只显示一次与复制）、详情（以 id 为 key、只认属于地址的工作区的、改只发改了的字段、启用开关与列表上对非所有者的确认、换密钥、删除、停用原因、`failing_since`、密钥不可用、所有者与接管之前与之后的提示）、投递记录子页（游标分页、只列自己的行）与测试投递；个人设置“开发者”下的调用日志页（按令牌筛、游标分页、字段与“记什么、不记什么”的说明）；Webhook 的 store 与 service 改写到生成的客户端与 `V` §7.7 之后删去 `APIService`、`api-request-url`、`axios`、`IWebhook` 与 router store 的 `webhookId`，关键词加 `old-webhook-urls` 与 `old-api-client`；另做 P3b 与 H20 修复交来的 T1（文档回填、K11 的一句、phase）与 T2（收集箱的三格与选第一行的守卫），和 P1b 交来的五处等编辑器（T11）。T2、T4–T8 先写测试、留 RED，再改、GREEN；T9、T10 写在实现之后，以变异为证；每个安全与可见的性质至少一个能让它失败的变异（`D:364`，plan 的“性质与变异”）：75 条，`t*-mut-*` 的收据都 exit ≠ 0（§4.9）。后端、契约、生成物与 CI 不动；默认 e2e 611 → 619 条。

**Task 与提交**（全 SHA 由 `git rev-parse` 取，表里是前 8 位；增删照 `git diff --shortstat --minimal <父> <提交>`）：

| Task | 做了什么 | 提交 | 文件 | 增 / 删 | 台账 |
|---|---|---|---|---|---|
| 起草 | 设计的内联修订两处、spec 与 plan | `a632bd8d` | 3 | +548 −2 | PR:5–17 |
| 预检 re-113 的修正 | re-113 入库与它的修正（spec、plan） | `ea5c2c6e` | 3 | +324 −146 | PR:18–31 |
| T1 | P3b 与 H20 修复的回填、K11 的一句、phase；本记录的骨架 | `b484e0de` | 8 | +159 −48 | PR:33–53 |
| 复核 re-114 的修正 | re-114 入库与它的修正（spec、plan，re-113 一格） | `854a522f` | 4 | +191 −60 | PR:54–67 |
| T2 Step 0 | `content/root.test.tsx` 的夹具抽到 `fake-detail-region.tsx`（纯搬移） | `8f4aee2b` | 2 | +185 −161 | PR:71–77 |
| T2 | `drawnIsTheWindows` 与选第一行、`leave` 的守卫；`inbox/root.test.tsx` 的夹具搬家；triage、landing、root 的格 | `e4cd96e5` | 6 | +189 −34 | PR:78–99 |
| I14（主控派，T2 之后） | I14 (page) 两条故事在结束弹窗的内容之前等附件的读 | `aac2f578` | 1 | +25 −25 | PR:101–116、135 |
| T3 | 基线；只出台账 | — | — | — | PR:118–135 |
| 检查点 0（主控） | — | — | — | — | PR:136 |
| T4 | Webhook 的数据层、接线一格、列表页、新建弹窗、地址框、五类开关、密钥一屏、`swr` 限制的 `WH` 一项 | `5ed0a364` | 22 | +1739 −282 | PR:138–169 |
| T5 | 详情页、`use-route-webhook`、接管、开关、换密钥、删除；删旧的数据层、表单、`IWebhook`、`webhookId`；`copy-hook` 的例外、`old-webhook-urls`、`swr` 限制的 `WS` 一项、oxlint 的上限 | `250c9806` | 40 | +1826 −1088 | PR:171–213 |
| T6 | 投递记录子页与测试投递 | `cd3a0afd` | 13 | +1026 −28 | PR:215–243 |
| T7 | 删 `APIService`、`api-request-url`、`axios`；两个探针；锁文件；`old-api-client` 与 `workspace-address-route` 的文件表 | `fea89b56` | 9 | +82 −286 | PR:245–285 |
| T8 | 调用日志页、接线一格的另一半、`navigation.test.ts`、`swr` 限制的四项 | `e26cce7c` | 20 | +936 −20 | PR:287–319 |
| mid（主控） | — | — | — | — | PR:320 |
| T5 的修复（T9 查出） | 删除之后的提示与回到列表不系在弹窗挂着上；在这里删掉的即“找不到” | `bd0fdade` | 4 | +208 −19 | PR:322–347、397 |
| T9 | K12 (page) 六条（两个文件） | `bfd8046a` | 2 | +636 −0 | PR:349–373、397 |
| T10 | K10 (page) 两条 | `82c30a2e` | 1 | +183 −0 | PR:375–397 |
| T11 | 五处故事等编辑器 | `4809af5d` | 5 | +20 −0 | PR:399–416 |
| 分支 CI 1（主控） | — | — | — | — | PR:417、430 |
| T12 Step 1–3 | 余量、文档、spec 与 plan 的改实、本记录 §1–§8；Step 4–5（检查点 1、分支 CI 2）是主控的 | 本提交（全 SHA 由主控记进台账） | 11 | +410 −67 | PR:419 起 |

全 SHA：起草 `a632bd8da892fbba75f93322d5b388d37d7b0309`；re-113 的修正 `ea5c2c6e0cf12269b5f49833cd36b14490ba45a7`；T1 `b484e0de3ee11437f2fe33cc5c50665610e53128`；re-114 的修正 `854a522f215e94f21d586589602f8a9b1f9a93a2`；T2 `8f4aee2bf6c63a307425cd32dec1a8ba02ad962c`、`e4cd96e5f36b10aee6324ce51d0e6156684eb252`；I14 `aac2f5780fe2771de6f2296cd2169aa166ca5715`（T3 的基线、检查点 0 的 HEAD）；T4 `5ed0a364108a69d309b87c9da1622e2ef23ea6c6`；T5 `250c9806b58059b073e854078b7b17df7ee93486`；T6 `cd3a0afd7a32d28790d5c6404050fb4774c872ac`；T7 `fea89b56ae1dee16fc002c60292f56eedb7309ee`；T8 `e26cce7cbbcb0f44799674a6bb954c34507b2a09`（mid 的 HEAD）；T5 的修复 `bd0fdade817d886b40d3fadb1e3b3e91ee914864`；T9 `bfd8046ad9bdbef0e61267b7b3d38986bbba3014`；T10 `82c30a2ec8820d97fcb3a893c0daa50ba90ecc14`；T11 `4809af5db5cf9869a6d3dcba99c48c90eb510382`（分支 CI 1 的 HEAD）。

`7ca1fae2..4809af5d` 合计（`--minimal`）16 个提交、114 个文件 +7972 −1894：`web/` 90 个（+5973 −1689；测试与测试夹具 24 个 +3259 −240，web 应用的 `package.json` 与四份文案 JSON 5 个 +309 −44，产品代码 61 个 +2405 −1405）、`e2e/` 10 个（+869 −27）、`docs/` 9 个（+1009 −46，含入库的 re-113、re-114）、`tools/keywords.json` 1 个（+93 −13）、`README.md` 1 个（+1 −1，T1）、`pnpm-workspace.yaml` 1 个（−4）、`pnpm-lock.yaml` 1 个（+21 −114）、根的 `.oxlintrc.json` 1 个（+6）；`server/`、`api/`、`Makefile`、`.github/`、`turbo.json`、根的 `package.json` 0 个。`web/` 的 90 个恰是 `L/t8-web-files.txt`（T8 之后 89 个，主控在修复之后重记，PR:397），`e2e/` 的 10 个恰是 `L/t11-e2e-files.txt`。

## 2. 设计条目 → Task

spec §1 的表：`D:456` 的条目 → 本段的做法、节与 Task、提交、验证。交接 5 行与段间交来的各条在表末（spec §5）；五行的处理结果见 §7 第 1 条。

| 设计的条目（`D:456`） | 节 / Task | 提交 | 验证（本记录） |
|---|---|---|---|
| （P3b、H20 修复交来，必做）文档的回填、K11 的一句、phase | §2.1 / T1 | `b484e0de` | §4.1、§8 的 T1：数逐个对 `A`、`H` 的原件，没有不符 |
| （H20 修复交来，必做）收集箱的三格与选第一行的守卫 | §2.2 / T2 | `8f4aee2b`、`e4cd96e5` | §4.1 的 T2：确定性的 RED/GREEN；5 个变异；收集箱的 41 条页面故事三个引擎 |
| （T2 的默认套件查出，主控派）I14 (page) 的竞态 | §2.12 的回归表 / T2 之后 | `aac2f578` | §4.1 的 I14：附件的读延迟 300、1500 毫秒时旧故事红、新故事绿 |
| 基线 | §2.3 / T3 | —（台账） | §4.2：611、665、旧客户端、随 axios 离开的 11 个包、死成员、oxlint 14、余量的底；检查点 0（§5） |
| Webhook 的数据层、列表与新建 | §2.4 / T4 | `5ed0a364` | §4.3：4 个新测试文件 32 格与接线一格；13 个变异 |
| 详情页 | §2.5 / T5 | `250c9806`、修复 `bd0fdade` | §4.4：4 个新测试文件 36 格与 store 3 格，16 个变异；修复的 3 格与 3 个变异 |
| 投递记录与测试投递 | §2.6 / T6 | `cd3a0afd` | §4.5：2 个新测试文件 18 格与 store 3 格；8 个变异 |
| 删 `APIService`、`api-request-url`、`axios`；关键词 | §2.7 / T7 | `fea89b56` | §4.6：锁文件、关键词的 RED 与 4 个变异、M1-1 与 M2-6 的核 |
| 调用日志页 | §2.8 / T8 | `e26cce7c` | §4.7：2 个新测试文件 13 格、接线一格的另一半、`navigation.test.ts`；12 个变异 |
| K12 (page)、K10 (page) | §2.9 / T9、T10 | `bfd8046a`、`82c30a2e` | §4.8：默认配置与 `m8-pages` 三个引擎；619；e2e 的变异 11 + 3 |
| （P1b 交来，建议）建单弹窗等编辑器 | §2.10 / T11 | `4809af5d` | §4.8：五个文件默认配置与所在的页面配置三个引擎 |
| 文档、检查点 1 | §2.11 / T12 | 本提交 | §8；检查点 1 与分支 CI 2 由主控记（§5） |
| M1-1（`H1`“死成员和死 prop”） | §2.7 / T7、T12 | `250c9806`、`fea89b56` | §4.6：前 6 行全消失；之后 M8 的 8 行与另 12 行（`domains.mjs` 归 `shared`）逐行判为误报 |
| M2-6（`H2` §6） | §2.4、§2.7、§2.8 / T4、T7、T8 | `5ed0a364`、`fea89b56`、`e26cce7c` | §4.3、§4.6、§4.7：接线一格与两个 `-shared-store`、`t7-m2-6`、`t7-session-keys`、`t12-session-keys`、`swr` 限制的六项 |
| M3-02（`H3` §1 的“页面”与“地址的输入框”） | §2.4、§2.5、§2.7 / T4、T5、T7 | `5ed0a364`、`250c9806`、`fea89b56` | §4.3、§4.4、§4.6：`useFormRefusal`、`useCopyText` 与 `copy-hook` 的例外、`workspace-address-route`、一种规则的地址框 |
| M3-07*（`H3` §2，Webhook 一半） | §2.5 / T5、T9 | `250c9806`、`bfd8046a` | §4.4、§4.8：`t5-mut-no-key`、K12 删除一条的 Back 与 `t9-mut-no-key` |
| M3-21*（`H3` §4，Webhook 一半） | §2.4、§2.5 / T4、T5 | `5ed0a364`、`250c9806` | §4.3、§4.4、§4.8：`ModalTitle`、`t4-mut-no-title`、K12 的 `toHaveAccessibleName` |
| P1b §7 第 4 条（e2e 两片的余量，11.5） | §2.12 / T3、T10、T12 | — | §6；§7 第 11 条的问题（主控收尾时问负责人） |
| P1b §7 第 5 条（web 两路加 P4 的单测） | §2.12 / T3、mid、T8 | — | §6：本机 `make test-web` 108.8 → 98.5 秒，增量取 0；两片的名单与分支 CI 1（§5） |
| P1b §7 第 6 条（五处等编辑器） | §2.10 / T11 | `4809af5d` | §4.8 |
| P2b §7 第 14 条（只发改了的字段、空改不接管、接管的提示带地址） | §2.5 / T5 | `250c9806` | §4.4：`webhook-edit-form.test.tsx`、`takeover.test.tsx`，K12 接管一条与 `t9-mut-whole-patch` |
| P2b §7 第 15 条（地址框的说明） | §2.4 / T4 | `5ed0a364` | 框下一句（`form.url_hint`：只收 http、https，只含 ASCII，路径与查询里百分号编码，主机名里的 `_` 与第 3、4 位的 `--` 不收，有些地址 nerve 不收），§4.3 |
| P2c §7 第 3 条（非所有者的 ping、`limit_reached`、只列自己的行） | §2.4–§2.6 / T4–T6 | `5ed0a364`、`cd3a0afd` | §4.3（`limit_reached` 是提示、表单留着）、§4.5（ping 对非所有者加一句、记录只给所有者看） |
| P2c §7 第 10 条（H5 (page) 的归档慢） | — / P8 | — | §7 第 6 条 |
| P2d §7 第 2 条（`failing_since` 不写倒计时、`backlog`、停用后排着的、被放弃的投递没有记录） | §2.5、§2.6 / T5、T6 | `250c9806`、`cd3a0afd` | §4.4（状态的五种与 `failing_since` 一句、停用后排着的一句）、§4.5（页头说明的一句） |
| P2d §7 第 10 条（e2e 余量那次决定） | §2.12、§7 / T12 | — | §6 的证据；§7 第 11 条 |
| P3a §7 第 3 条（调用日志页） | §2.8、R6 / T8 | `e26cce7c` | §4.7：按令牌筛、说明照契约列全、499、`ip` 为空写“—” |
| P3b §7 第 2 条（`m8-pages`） | §2.9 / T9、T10 | `bfd8046a`、`82c30a2e` | §4.8：`m8-pages` 不改，K10、K12 (page) 照标题与文件名即进（`t10-m8-pages-list`：每个引擎 K10 2、K11 1、K12 6）；契约不改，lint 与目录守卫不涉及 |

## 3. 实施中的裁定

各 Task 台账里的 `Ruling:` 与主控的裁定，照台账逐条（实现代理的偏离与主控的收在各 Task 的末尾）；起草、预检与复核的处置照 re-113 §6、re-114 §6。

- **起草、预检与复核**（PR:3–31、54–67）：起草估 12 个 Task、须负责人决定的只有 P4 之后的 e2e 余量（PR:15、17）。re-113 修正后可执行（0/6/11/10）；Ruling（主控，PR:18）：I1 `inbox/root.test.tsx` 的夹具改挂 jsdom 历史上的 `BrowserRouter`、断言不改；I2 打不死的变异换掉、三条只有格的 store 性质各加变异；I3 密钥的回答照 API 令牌的先例经 `followInSession` 与每次打开的 `phase`，密钥只在弹窗的组件状态里，e2e 加输入框的值与存储；I4 详情与投递记录页核 `workspace_id`；I5 新的取数文件进 `.oxlintrc.json` 的 `swr` 限制；I6 锁文件的差只删不加；① knip 不报类成员；② T5 不拆；③ 列表开关对非所有者先确认，告知负责人并写出只在详情页给开关的省事选项；④ R4、R5 成立；⑤ `leave` 的“画出的”取自与 `setParams` 同一次渲染；⑥ 余量最坏约 67.3%、SQL 的 UPDATE 同改 `secret_key_id`、限流核过之后真写；⑦ 快核的名单以 `BASE..HEAD` 记；⑧ 附录 A 的 M2-6 不改。re-114 修正后可执行（0/1/7/8）；Ruling（主控，PR:54）：重要 1 取 (b)——`t9-mut-shared-store`、`t10-mut-shared-store` 去掉，store 跨代沿用改在 `root.store.test.ts` 以单测杀，K12 不写换账户一句，K10 的那一句改为正的断言；m1–m7 照 re-114。主控收 re-114 的修正（PR:67）：`forbidden` 与 404 同样“找不到”是不泄露的安全性质，T5 加 `t5-mut-forbidden-error`，T12 补进 spec 的变异（§8）。
- **T1**：
  - `SRb` 里六处“本记录所在的提交”改为 SHA（状态行、§1 的 F7 一行、§9 第 2 条的抬头与 F7 一条是 `abae1d95`，§2 的 T12 一行与 §8 的 T12 一条是 `e43f7e17`）——那份记录先后在 T12、修复轮的两个提交与本段的 T1 里改过，这个说法已分不清指哪一个；P3b 的 T1 对 `SRa` 做过同样的改。§3 的 T1 一条（`:74`）引的是 P3b 自己的 T1 对 `SRa` 的话，照原样。
  - spec §2.1 没有点名的三处小改，都在限定复审观察 4 与 §2.1 第 5 项的范围之内，留着即是新的不实：`SRb` 的 `:8`（“谁写哪一节”改为限定复审之后不再提交、第 3–7 条与状态行、§5 的四行由本段的 T1 回填，PR:415）；§5 的“映像”一条加之后的四次；§7 第 8 条的“最终分支 CI 过八成照 spec §7 报告”补实测（至多 63.2%，没有过）。
  - `SRb` §6 的 14 个以两棵树核（`t1-new-tests`：`git grep` `18466e08` 与 `abae1d95` 在 `server/` 下 bootstrap 之外的 `func Test…(t *testing.T)`，2662 → 2676，新 14 个、没有删的）——spec §2.1 说以 `A` 的 `t12-*` 或 `fin-*` 日志里 `go test -list` 的输出为准，但 `A` 里没有 bootstrap 之外的包的 `-list`（`t4-go-list`、`t9-go-list` 只是 bootstrap，终检与 CI 的日志对别的包只印 `ok` 行）。
  - River leader 的半句：P3b spec `:66` 有两处“从进程启动起算”，第二处是引 README 的原话（T2 要写的那一句），照 spec §2.1 第 3 项与别处一样在括号里补半句，不照搬 README 的新写法。
  - K11 的消息（spec §2.1 第 4 项的原文）连同模板有 123 个字符，过了 oxfmt 的 `printWidth` 120，格式化把 `.soft(` 的两个参数各放一行：`k11-api-docs.spec.ts` 397 → 400 行（`:267-279`，断言与期望一字未改），在 400 行的线上——这个文件之后再改只能不加净行。
  - K11 的 e2e 照主控的派单只跑默认配置的 chromium 一个文件（`t1-k11`：s3 夹具 5 条与 K11 (API)、K11 (page) 7 passed，K11 (page) 19.0 秒）；plan 的 Step 4 另列的 `t1-k11-m8-pages-cf`、`t1-k11-m8-pages-webkit` 没有跑（只改了变量名与消息，断言不变）。`make build` 不建 s3 夹具（P3b 的 `t11-e2e` 第一次因此没跑到故事），`t1-build` 照 H20 修复的写法是 `make build build-s3-fixture`。
  - plan 之外另加的收据（照 P3b 的 T1 的先例）：`t1-ci-summary-pb-fin`、`-pb-main`、`-h20-ci1`、`-h20-main`（`summary.txt` 重算相同）、`t1-merge-facts`（合并、树与范围的事实）、`t1-new-tests`（上面的 14）、`t1-pb-labels`（P3b spec 的 A1–A12 引的 238 个收据标签与台账文件都在，条文一字不变）。
  - 主控收（PR:53）：恰 8 个文件；偏离接受（k11 文件恰 400 行，以后再加须先拆；K11 只在 chromium 跑，检查点 1 的 `m8-pages` 三个引擎会跑到；`t1-build` 带 `build-s3-fixture`）。
- **T2**（PR:73、76、82、85、93–94、99）：`fake-detail-region.tsx` 导出可变对象 `fixture` 与 `export let tab`（ES 模块的活绑定），`vi.mock` 的工厂与 12 格的正文一字不改地读这两个名字——若把 `tab` 也放进对象，四句断言要由 `tab.` 改为 `fixture.tab.`，越过“断言一字不改”（先例 `fake-issue-properties.tsx:34` 等）。`t2-split-compare` 用 `sh -c` 不认 `<(...)`（exit 2，命令错），`-2` 以 `bash -c` 比；`t2-red-first` 之后缩短了 `$by`（vitest 截断长的插值），`-2` 是最终的名字；新格里两个帮手引起 `consistent-function-scoping`（警告 16 > 上限 14），挪到模块一级（只是位置）。Step 5 照主控的派法跑 `m7-pages` 里全部收集箱的页面故事（12 个文件 41 条，chromium `--repeat-each=5`、firefox、webkit 单独），不只 plan 写的 h20。默认套件 610 passed、1 failed：I14 (page)。主控收（PR:99）：偏离 1–5 接受；I14 的 Ruling 见下一条。
- **I14**（PR:94、99、103–116、135）：实现者以 trace 定了根因——故事在弹窗自己的附件读（`GET /api/v0/drafts/<id>/attachments`）答之前按 Escape，弹窗卸下时这一读以自己的 `signal` 中止，Chromium 报 `net::ERR_ABORTED`，`expectListPageQuiet` 把它算作失败；故事不经收集箱，与 T2 无关。**Ruling（主控，PR:99）**：照负责人“定根因、修好，不盲目重跑”，现在就修（检查点 0 与 mid 都跑默认套件），故事在按 Escape 之前等附件的读答完；以 `mutate.py` 加延迟证（不等时红、等时绿）；T12 把它补进 spec 的回归表（§8）。实现者另查出同一竞态共四处（两次打开、保存答后关弹窗、发布的 `retire()`）；文件 486 行过 400，修法要 +7 行，以两条故事同形的载荷合成模块级的 `unresolved(name, description_html)` 抵掉 −8（值一字不改、各故事仍各自 `randomUUID()`；代价：复制那条故事的准备也挪了位置）。主控收（PR:135）：偏离接受。
- **T3**（PR:122–124、131、133、135）：`vitest list --shard` 不分片（vitest 4.1.11 的分片只在跑的排序器里），**Ruling**：照 CI 的跑法各跑一片、以 vitest 的 JSON 取名单（`t3-vitest-shard-1`、`-2`）。spec §2.3 的 `git grep -n -E "…\baxios\b"` 在本机的 Apple git 2.50.1 上 `\b` 什么都不配（`-E 'useWebhook\b'` 0 处、`-P` 16 处），`t3-old-client` exit 0 却漏了全部 axios，`-2` 以 `-P` 重跑；实现者告知 plan `:168`、`:194` 的两条读者核对同病。`t3-e2e-json` 照 T1、T2 加 `build-s3-fixture`。**Ruling（主控，PR:135）**：Apple git 的 `git grep -E` 里 `\b` 永不匹配，“应为空”的核用它即空着通过——T5、T7 派单时写明改用 `-P` 或 `-w`，T12 把 plan（与 spec §2.3）改实（§8）。
- **检查点 0**（主控，PR:136）：这次照 plan 在 T3 之后、T4 之前（P3b 时漏过），见 §5。
- **T4**（PR:145–150、169）：
  - `.oxlintrc.json` 的 `WS` 一项这次不加、停下报告——旧详情页 `WS/[webhookId]/page.tsx:9` 还 `import useSWR from "swr"`（T5 才重写），`WS/**` 一加 `make lint-web` 即以 `no-restricted-imports` 失败（`t4-probe-ws-glob`，以 `mutate.py` 临时加这一行，exit 2，唯一的错就是它；这也是带方括号的 glob 生效的证据），那个文件不在 T4 的表里。**Ruling（主控，PR:169）①**：取 (B)——`WS` 一行与它的变异（`t5-mut-raw-swr-ws`）进 T5 改写旧页的那个提交，T5 的文件 39 → 40；**②** 根的 `.oxlintrc.json` 原已 408 行（JSON 的名单，不是代码），接受、记本记录（T4 之后 409、T5 410、T8 414 行）；**③** 下面的偏离 1–6 接受。
  - `fetchWebhooks` 收 `Pick<Workspace, "id" | "slug">`（plan 的接口写 `fetchWebhooks(slug)`）：照 `fetchWorkspaceMembers` 的先例，键里的 id 即回答存入的键；`useWebhooksFetch()` 不收参数，工作区取自 `useRouteWorkspace()`（地址的工作区只从路由一处来）。
  - 码到字段的表 `URL_REFUSALS` 放在 `form/url-field.tsx`（与 `useWebhookRefusal`），T5 的改的表单同用，所以 `t4-mut-limit-field` 改的是 `url-field.tsx`（plan 写 `create-webhook-modal.tsx`），失败处照 plan。
  - 新建表单在建不在外时 Escape 也关（同旧弹窗与 `create-project-modal`），建在外时与密钥一屏都不关；点背景一律不关（`ModalCore` 不给 `handleClose`）。
  - 接线一格比 `workspaceRoot.webhooks` 的同一性写成 `expect(y… === x…, "…").toBe(false)`，不写 spec 字面的 `not.toBe`——单跑这一格时 `not.toBe` 的失败消息要打印 store、读到替身的 `store-context` 而抛 `TypeError`（`t4-mut-shared-store-alone`）；布尔一句的失败消息干净，性质与失败处相同。
- **T5**（PR:180–188、213）：
  - `WH/index.ts` 删去（plan 写“改”）：旧表单与 `utils.ts` 删了之后它只剩一个没有读者的再导出，留着 knip 即报；40 个文件的改、删各差一个（改 15、删 14）。
  - `deleteWebhook(webhook: Pick<Webhook, "id" | "workspace_id">)`（plan 写 `deleteWebhook(id)`）：204 没有 `workspace_id`，列表按工作区 id 存。
  - 自己的读改为 `ReconciledByKey<Webhook | null>`，删了即 `null`（先例 `cycle.store.ts` 的 `details`），否则删掉之后自己的读那一份仍由 `webhookById` 交出；`use-route-webhook` 把读答 `null` 当作“找不到”。换密钥的返回沿用 T4 的 `CreatedWebhook`（说明改为“建或换密钥”）。
  - `use-route-webhook` 的次序照 `cycles/(detail)/[cycleId]/page.tsx`：`webhook.not_found`、`forbidden` 或读答 `null` → 找不到；store 的一份的 `workspace_id` 不是路由的工作区 → 找不到；别的失败 → 失败与重试；store 有路由工作区的一份 → 交出（读在外时也交出：它已是 nerve 答过、属于这个工作区的）；什么都没有 → 加载。“别的失败”用共有的 `ReadFailure`（不照抄列表页的 `load_failed`）。
  - 接管之后的“再说一次”是成功的提示（`useTakeoverNotice`，`takeover.done`），在保存、开关（详情与列表）与换密钥的 `followInSession` 的 `done` 里说；换密钥在弹窗关掉之后才答也说（写已成），密钥只在发出它的那一次打开里画。
  - 列表开关的确认框在请求在外时留着（`isSubmitting`），答了才关；删除照 `cycles/delete-modal.tsx` 只在挂着时提示并 replace（台账写“页面还挂着”，实为删除框自己的 `mounted`）——**这一条后来被 K12 第 5 条证明在 Webhook 的页上不成立，见下面 T9 的修复**。
  - 测试的写法：`webhook-edit-form.test.tsx` 与 `regenerate-secret-modal.test.tsx` 加 `use-member` 的替身；`takeover.test.tsx` 每次 `detail()` 重挂根（`observer` 是 `memo`）。
  - 主控收（PR:213）：偏离 1–7 接受。
- **T6**（PR:222–228、243）：
  - 更早一页的读排在 store 自己的一条 `olderPages = oneAtATime()` 里、轮到它才读游标（spec R7“轮到它发出时”；`t6-mut-cursor-at-call` 的“在点击时读”只在点击与发出之间有等候时才分得出）：连按两下先取第 2 页、答了再以它的游标取第 3 页；代价是这条队列整个 store 一条。
  - 详情页的加载、找不到、失败三种样子抽成 `webhook-detail.tsx` 导出的 `RouteWebhookFallback`，投递记录页同用（`webhook-detail.test.tsx` 一字不改照过）。
  - “调用者是不是所有者”在 `ping-button.tsx` 与 `deliveries-list.tsx` 各写一句 `webhook.owner_id === user?.id`——T5 的 `useOwnsWebhook` 为 knip 不导出、`webhook-owner.tsx` 不在 T6 的表里，`useTakeoverNote` 是接管的话、测试投递与记录不接管；同一个比较因此在三处（§7 第 9 条交整审）。
  - 投递记录的取数键只在 `useRouteWebhook` 答 found 时有（主控的派单：答“属于”之前不取记录、不画别的工作区的 Webhook 或它的记录），另加变异 `t6-mut-deliveries-ungated`（T12 补进 spec 与 plan，§8）。
  - `pingWebhook` 经 store 的 `changes`（`V` §7.7：一个 store 的修改一个接一个）；第一页（含刷新）失败是 `ReadFailure` 与重试，更早一页失败是提示、已有的行留着（通知页的先例）；子页的头沿用 `[webhookId]/header.tsx`，不另建（plan 的“另至多 1 个”没有用上）；一节的标题 `deliveries.title` 与链接 `deliveries.open` 分两个键。
  - 主控收（PR:243）：偏离 1–7 接受；第 3 条交整审看要不要收成一处。
- **T7**（PR:250、258–262、282、285）：
  - `workspace-address-route` 加 8 个文件而不是 spec 草拟的 6 个——spec 同一句写“T7 照实列出读 `useRouteWorkspace` 或路由的 slug 的文件”，T5、T6 之后 `detail/webhook-detail.tsx` 与 `deliveries/deliveries-list.tsx` 也调它；只收调用方给的 slug 的列表项、删除框、`webhook-owner.tsx` 照规则的先例不收（写在 `why` 里）。
  - **锁文件**：`pnpm install` 之后对 HEAD 删 114 行、加 21 行，`t7-lock-pure` exit 1，T7 照停线停下报告，不手改。加的 21 行都在 `snapshots:`：14 个留下的条目多了 `optional: true`，其中 7 个由 `name@ver: {}` 改为 `name@ver:` 加这一行。根因（只读的探针）：这 14 个包原经 axios → `form-data`（→ `es-set-tostringtag`、`hasown`、`mime-types` 与 `get-intrinsic` 一族）一条必需的路可达，axios 走后只剩 `@react-router/dev` 的可选依赖 `@react-router/serve → express → …` 一条（在 HEAD 已是可选），pnpm 照图重算可选标。主控自己核过：加行里没有 version、resolution、specifier、integrity，`t7-lock-leaving` 两段都恰是 T3 的 11 个、没有新的，`--frozen-lockfile` 无改——没有重解、没有版本移动，spec §7 的有条件一问不触发。**Ruling（主控，PR:262）**：接受 pnpm 写的锁文件（手删即不是规范输出，下一次 install 会加回来）；`t7-lock-pure` 改为“加的行只许是 `optional: true` 与随之去掉 `{}` 的 `name@ver:`”，这 21 行记进 `L/t7-lock-added.txt`；主控改了 `cp1-quick.sh` 的 `lock-scope`（加的行恰等于名单、名单只含这两种行、加行里没有 version/resolution/specifier/integrity；新包、version、dependencies 三种坏行都被拒）；T12 把 spec 的 R4、§2.7、§2.12 与 §7 改实（§8）。
  - 提交的标题照 plan，只把“（锁文件只删不加）”改为“（锁文件不加包、不动版本）”——照 Ruling 之后原话不实；带方括号的路径以 `git --literal-pathspecs` 读。
  - 主控收（PR:285）：偏离接受；M1-1 的 8 行由 T12 逐行写进 §4.6。
- **T8**（PR:294–297、299、319）：筛用带 `<label>` 的原生 `<select>`（propel 没有选择框；原生的可及名、键盘与 e2e 的 `selectOption` 现成）；筛以一个字串表示（`ALL_CALLS` 或令牌的 id），store 的键、SWR 键的参数与 select 的值同一个（`useSessionSWR` 的参数为 `undefined` 即不取，“全部”不能是 `undefined`）；`followed`（把下一页接在已有的之后、按 id 去重）在 `api-call.store.ts` 另写一份、与 `webhooks.store.ts` 的同形（抽到 `core/lib` 要改表外的文件；§7 第 9 条交整审）；令牌列表在 `AC/call-list.tsx` 里取（与用它的筛与行同处）。`vitest list --shard` 同 T3 无效，照 T3 的 Ruling 以真跑取两片的名单。主控收（PR:319）：偏离 1–6 接受；`followed` 的第二份与 T6 的“是不是所有者”三处一起交整审。
- **mid**（主控，PR:320）：见 §5、§6。第一次 `mid-margin` exit 1 是主控把 `--e2e` 写成一个数、脚本拒了，`-2` 照式子。
- **T9**（PR:328–333、337–347、351–355、397）：
  - `t9-try-2` 的红是故事自己的错（从列表点 B 之后以 B 的地址文字等它，列表上也有这串字，导航还没落地就走到 A），改为等 B 的地址与详情页的“Delete webhook”。
  - `t9-try-3` 与 `t9-delete-repro`（chromium、firefox 各 `--repeat-each=2`，4/4）：K12 第 5 条确认删除、DELETE 答 204 之后不提示、不 replace 回列表，页面停在已删的 A 的地址上转圈——确定、与引擎无关。**根因（产品，T5 的文件）**：删除框的后续只在弹窗还挂着时做（`mounted` ref，照 `cycles/delete-modal.tsx`）；store 的 `deleteWebhook` 在 204 时同步把这个 Webhook 从列表里拿掉、自己的读置 `null`；`use-route-webhook.ts` 此时 SWR 的 `read.data` 仍是先前读到的 Webhook、store 里已无任何一份，答 `loading`；`WebhookDetail` 改画转圈，删除框随之卸下；`followInSession` 的 `done` 在其后的微任务里才跑，见没挂着即返回。单测没有覆盖删除的后续。T9 照停线停下报告（修法要改 T5 的文件）。
  - **Ruling（主控，PR:333）**：作为 T5 的修复提交、在 T9 续之前做——① `use-route-webhook` 以 store 里“在这里删掉的” `null` 为“找不到”、绝不当 loading；② 删除的后续不系在弹窗挂着上，经 `followInSession`（同一会话）且只在窗口的地址仍是这个 Webhook 的页时导航（用户已离开则不拉回）；③ RED 的单测与两个守卫各一个变异；④ 查迭代与模块的删除弹窗（同一个 `mounted` 的写法）有没有同样的毛病，有则报告、不在这里修；Firefox 的 scroll-linked 警告若出现，照 H16 (page) 的先例在故事里设 1280×1080 的视口，不放宽 `expectQuietConsole`。
  - 修复（`bd0fdade`）的取法：`webhookById` 的返回不改（`webhooks.store.test.ts:255`、`:259` 断言删后为 `undefined`，改它即越回归的边界），“在这里删掉的”另以新的 `deletedHere`（`reads.get(id) === null`）读出，读者只 `use-route-webhook.ts` 一处；删除框以 `onItsPage()`（窗口的 `pathname` 仍是 `${list}/${webhook.id}`）守提示与 replace，去掉 `mounted` 与 `useLayoutEffect`。**迭代与模块的删除弹窗没有这个毛病**：同样的 `mounted` 写法（`cycles/delete-modal.tsx:52-57`、`modules/delete-module-modal.tsx:52-57` 等），但两个弹窗都挂在布局一级的 `CycleActionsHost`/`ModuleActionsHost` 里（`cycles/(detail)/layout.tsx:28`、`modules/(detail)/layout.tsx:29`，在以 id 为 key 的 `Fragment` 之内、`Outlet` 之外），宿主的 `shown` 留着当时的周期或模块，store 去掉这一行只卸下行与页面内容、不卸弹窗；证据是 `cycles/actions-host.test.tsx:131-153` 的“从 cycles/<id> 删、行先没了，之后提示并回到列表”一格与 `g13-archive-delete-module-page.spec.ts:261-276`。Webhook 的删除框是 `WebhookDetail` 里“找到才画”那一支的子组件，这是差别。修复的提交不含两个故事文件；`L/t8-web-files.txt` 由主控重记为 90 行（PR:397）。
  - **视口**（PR:351–354）：`t9-m8-pages-cf` 三条 firefox 的故事红在 `expectQuietConsole` 多出的一条 “This site appears to use a scroll-linked positioning effect”——M7 交来的外壳问题（`H7` 的 M7-M8-20），不是 K12 的产品失败。列表的那个文件照 Ruling 设 1280×1080（`k12-webhook-pages.spec.ts:35`）；之后只剩第 5 条在 firefox 仍报（`t9-m8-pages-cf-2`），探针 `t9-probe-ff-1080x3`（3/3 报）、`t9-probe-ff-where`（1080 时详情页的滚动区 1037 高、可见 986，溢出 51 像素；删除弹窗打开之后 `scrollTop` 由 0 成 51，警告随之出现）、`t9-probe-ff-1440x3`（0/3）。**偏离**：详情的那个文件设 1280×1440（`k12-webhook-detail-pages.spec.ts:22`，1440 是量过的最小的不溢出的整档），不是 Ruling 写的 1080；注释写明这 51 像素与探针。`expectQuietConsole` 与夹具未动——视口只替这两个文件的故事避开 M7 交来的那条警告，`H7` 那一行要的“查明并改掉”照旧开着（证据补进 `H7`，§7 第 1 条）。
  - **拆文件**：K12 六条过 400 行，照 plan 拆两份；加视口的注释之后第一份又过 400，第 3 条（停用的样子）移进详情的那份（`:240`），它原有的“换了新密钥之后页面与存储里都没有它”一句随之去掉（那个帮手留在第一份；新密钥的不留存仍由第 2 条 bob 的换密钥一句证），改以 regenerate 的 200 与“Active”的状态证换密钥。行数 323 与 313。
  - 主控收（PR:397）：修复读过——`use-route-webhook` 以 `deletedHere` 为“找不到”，删除的后续只经 `followInSession` 且只在窗口的地址仍是这个 Webhook 的页时提示与 replace（同 H20 的修法：按窗口此刻的地址，不按画出来的）；迭代与模块不改。K12 六条三个引擎都过、11 个变异都在所指的句子失败；视口的偏离（1440）与第 3 条去掉的一句接受。
- **T10**（PR:377、380、382、397）：`t10-ratelimit` 是只读的文档核（`config.test.yaml:13-20` 的七种限流都是每分钟 600000、突发 100000；`e2e/fixtures/server.ts:142` 非“照部署跑”时带 `NERVE_ENV: "test"`），配置没变，分页以令牌经接口真写约 60 个写，不以 SQL 摆行。`t10-e2e` 的红是故事自己的次序（两个写在批量的 55 个之前，落到第二页），改为先批量、后会话与 deploy。Firefox 没报 scroll-linked 的警告，K10 不设视口（照 Ruling：只在出现时设）。主控收（PR:397）：两条三个引擎都过，三个变异都在所指的句子失败，619 合 plan。
- **T11**（PR:403–404、413、416）：`openCreateModal` 读过、不改——它自己不点 Save，它的两个读者（`h8-intake-submit-page`、`h8-intake-close-page`）每次有效的提交之前都已等编辑器，`h8-intake-close-page` 的第一条故意在编辑器的块被扣着时提交、期待“Editor is not ready”的拒，夹具里等即破它；所以 h8 的两个文件不另跑。`g15-module-list-page.spec.ts` 开工时恰 400 行，照简报“过 400 才只许不加净行”的字面加同样的四行，400 → 404（一句等待经 oxfmt 拆三行，最紧的写法也 +1；要 ≤ 400 只能拆文件，即第 7 个文件）。`t11-e2e-files.txt` 比 spec §2.12 的 `e2e-scope` 一句多两行（K12 拆成两份、I14 的修）。主控收（PR:416）：**Ruling ①** `g15-module-list-page.spec.ts` 400 → 404 接受——一句等至少加一行，为四行拆文件是空转；照 T1 对 k11 的先例：此后改这个文件须先拆；**②** `t11-e2e-files.txt` 照实，T12 改 spec 那一句与回归表（§8）；③ 偏离 2、4 接受。
- **分支 CI 1**（主控，PR:417、430）：推送 `4809af5db5cf9869a6d3dcba99c48c90eb510382`（`ls-remote` 核过）；run 48441204242 attempt 1 七个作业全绿（映像 20261129.29.1），e2e 313 + 311 passed，`L/ci-ci1/` 由主控取；主控以 `--web 0 --e2e 5.0,18.8` 跑了 `t12-margin`（同 `t10-margin`）；数见 §5、§6。T12 的文件 9 → 11（另 spec 与 plan 的改实，主控的派单）。
- **T12**（Step 1–3，PR:419 起）：
  - 本记录的格数以 `t12-cells`（`vitest list` 本段新加与改的 19 个测试文件，161 格）为准：T4 的四个新测试文件是 6 + 9 + 12 + 5 = 32 格，加接线一格（台账 T4 的 Step 3 一行写 37 格、complete 一行写 36 格，都不对）。
  - M1-1 在 HEAD 上重核（`t12-typegen`、`t12-dead`、`t12-dead-m8`、`t12-dead-new`）：`--rows M8` 仍是 T7 的 8 行（`answeredAt` 由 `:113` 移到 `:115`）；另查出 `domains.mjs` 的 M8 一式（`/webhook…`）不认 `web-hooks/` 这个目录名，P4 新写的测试与地址框里另有 12 行被归到 `shared`（T7 只看了 `--rows M8`），一并逐行写进 §4.6 与 `H1`。
  - plan 要的处理结果是五行交接与 M7-M8-11.5；另在 `H1` 的 oxlint 一节写了“谁改谁清”的一段（P4 改到的文件 0 条、上限 14 → 12，关闭条件要 review 写明），在 `H7` 的 M7-M8-20 的 scroll-linked 一行下补了 T9 的探针证据（补证据、不关闭）——都在本段的 11 个文件之内。
  - 设计 `D:293` 行内改实：`workspace-address-route` 的文件表照实是 8 个文件（三个里的 `secret-key.tsx` 删了），另加一条 `old-api-client`（R5）；771 行不变。
  - `t12-session-keys`：T7 的 `t7-session-keys` 在 T8 之前，T12 在 HEAD 上重列本段的 `useSessionSWR`（5 处，T8 加 `call-list.tsx` 的两处）。
  - 分支 CI 1 之后（主控给的 run、`L/ci-ci1/` 与 `t12-margin`）：作业日志里 K10、K12 (page) 每条的秒数与 web 两片逐个文件的行由 T12 自己读过（§5 的“核”）；CI 上新故事比本机慢 1.6–1.8 倍、高于余量算法给增量的 1.30 倍，T12 另以 CI 的秒数跑 `t12-margin-ci`（`--web 0 --e2e 8.1,33.5`，exit 0，至多 60.5%），作 §6 的保守一行。

## 4. 证据

### 4.1 P3b 与 H20 修复交来的

**P3b 的回填**（T1，spec §2.1）：见 §8 的 T1。

**H20 修复的记实**（`H/review-fix.md` 次要 1 的末句与观察 3；P3b 的 main CI 48331743546 红在 M7 的 H20 (page)，`SRb` §9 第 6 条）：

- **根因**（主控的只读诊断：trace 的 DOM 快照、网络与代码三者相符，`H/progress.md:3`）：M7 收集箱的产品竞态，违反 M7 P5a spec §2.6 与 R14——用户 Back 改了地址，React Router 在 `startTransition` 里迟迟没画；拒绝的回答先到，命令的后续调 `selection.leave(A2, A1)`，`WEB/core/components/inbox/landing.ts:85` 的守卫比的是“上一次画出来的选中”（layout effect 里写的 `addressed`）、不是此刻的地址，于是 `setParams(replace)` 把 Back 去到的那一条历史改成 A1。P3b 没碰这些文件。
- **修复** `a8c620db`（`a8c620dbc7f777bdb06fcf8246d42668ec32440a`，分支 `codex/m8-h20-fix`，父 `9df9f240`；6 个文件 +87 −31）：`landing.ts` 的 `leave` 改读此刻窗口的地址——`new URLSearchParams(window.location.search).get("inboxIssueId") !== from` 即返回，删 `addressed` 与它在 layout effect 里的写，说明改写（唯一的产品代码）；`fake-intake-page.tsx` 由 `MemoryRouter` 改挂 jsdom 历史上的 `BrowserRouter`，`landing.test.tsx` 的 `render` 与 `content/root.test.tsx` 的 `beforeEach` 同搬，断言一字未改（`content/root.test.tsx` 402 → 403 行）；`triage.test.tsx` 的 “the selection after a triage (R14)” 加两格（`it.each`：Back、点 z 行），确定性的 RED——外层一个 `act` 里改地址、推进假时钟、核“窗口已是新地址、页面仍画 y”、再放行回答，旧代码上两格都得 `i-z`/`REPLACE`；e2e 的指针一半在放行之前加“弹窗已关”的等待（与键盘一半同），作伴、不作替代。不取 `useTransitions={false}`（全局的路由行为，架构一级）。证据（`H` 的收据）：`h20-red-unit`、`h20-green-unit`（16 格）、`h20-green-inbox`（31 个文件 335 格）、`h20-mut-drawn-guard`（放回画出来的守卫，两格又红、值同 RED，`restored=yes`）、`h20-lint-web`、`h20-knip`、`h20-test-web`、`h20-build-e2e`（611 passed，4.7 分钟）、`h20-e2e-chromium-x10`（100 passed、flaky 0）、`h20-e2e-firefox`、`h20-e2e-webkit`（各 10 passed）。
- **复审**（`H/review-fix.md`，Opus，只读，范围 `9df9f240..a8c620db`）：**可合并**，严重 0、重要 0、次要 2、观察 4。诊断成立；`window.location` 是对的源（数据路由下窗口不落后于路由的状态、只领先于画面）；四个调用方（`use-intake-actions.ts:97`、`:109`、`:200`、`content/root.tsx:159`）都经这一处；新格确定；jsdom 的历史不跨格泄漏；旧守卫其实恒为真。次要 1：新格的“弹窗已关”证不了命令的后续跑到了 `leave`（y 的详情一卸，弹窗随之消失）。次要 2：“点另一行”点的 `i-z` 恰是 y 的邻行，旧代码上地址不变、只差类型。观察 1：窗口守卫的两个边角（数据路由的 push 在途；replace 的内容取自画出来的参数），今天到不了。观察 2：e2e 加了等待之后不再能捕获这个错，确定性的覆盖只在 `BrowserRouter` 的单测。观察 3：Back 之后至少约 720 毫秒未画。观察 4：`landing.test.tsx` 没有“拒”的一格，`MemoryRouter` 下 `leave` 静默不动。
- **主控的两处更正**（照实记）：① 实现者的台账与提交说明说新格的“弹窗已关”证明“命令的后续确实跑了”——修复时没有对照格证明这一句（次要 1），由本段的 T2 补对照格（`it.each` 加“不改地址”的一行，期望 `i-z`/`REPLACE`）；② 主控的诊断说“Back 平常 40–170 毫秒就画了；这次 CI 机器上主线程卡了约 330 毫秒”——trace 里 Back 之后至少约 720 毫秒没画，其间 React 提交过两次默认优先级的更新，分诊自己的更新一再压后过渡（观察 3），不只“约 330 毫秒”。
- **集成**：分支 CI 48347915751 @ `a8c620db` 全绿（e2e 311 + 305 passed）；`--no-ff` 合并为 `7ca1fae2`，main CI 48354918600 全绿（数见 `SRb` §5 与 §9 第 6 条）；归档 `.superpowers/sdd/M8-H20-fix-integration-20261210`（1403 个文件、2259 个成员，`t1-h20-verify`）。
- **交本段的四项**（`H/review-fix.md` §4 与 `H/progress.md` 主控收的 Ruling ①②，都在 T2，spec §2.2）：(1) `content/root.test.tsx`（403 行）先拆，夹具抽到 `content/fake-detail-region.tsx`；(2) `triage.test.tsx` 的 `it.each` 加“不改地址”的对照、点行一格改点 `i-x`（次要 1、2）；(3) `landing.test.tsx` 加“拒”的两格（观察 4、观察 1 其二）；(4) `inbox/root.tsx:80-91` 的“什么都没选时以 replace 选第一行”的同族洞——确定性的 RED，守卫改为“整个地址仍等于页面画出的”（`inbox/address.ts` 的 `drawnIsTheWindows`），`landing.ts` 的 `leave` 共用它（观察 1、Ruling ②）。观察 2 接受（e2e 的等待是作伴，确定性的覆盖在单测）；观察 3 即上面的更正 ②。

**T2**（`8f4aee2b` 拆、`e4cd96e5` 守卫与格；spec §2.2、R9）——上面交来的四项都做完：

- **拆**（Step 0）：`content/root.test.tsx` 403 → 249 行，新 `content/fake-detail-region.tsx` 178 行（`vi.mock` 之外的替身、`Page`、帮手、`beforeEach`，代码一字不改，只加 `export` 与文件头）；`vi.mock` 一段与 `describe` 逐字不变；`t2-split-before`、`-after` 各 195 行，`t2-split-compare-2` 去前缀排序之后逐行相同；`t2-split-lint-web`、`-knip`、`-test-web` exit 0。
- **夹具搬家**（Step 0b）：`inbox/root.test.tsx` 的 `render` 由 `MemoryRouter` 改挂 `BrowserRouter`，先 `replaceState` 初始地址，加项目的工作项页一条路由，“Back returns”一格 `navigate(-1)` 之后加 `settled()`；六格的断言一字不改，在今天的代码上照过（`t2-root-fixture`）。
- **守卫**：`inbox/address.ts`（25 → 41 行）的 `drawnIsTheWindows({pathname, search})`——窗口此刻的 `pathname` 与 `search` 各等于画出的，说明写明为什么比窗口（数据路由下窗口不落后于路由、只领先于画面）、比路径加查询不比 hash；`inbox/root.tsx`（192 → 199 行）选第一行的 effect 先判它，依赖 `[pathname, search, selectedId, first, filters.tab, setParams]`；`landing.ts`（102 → 108 行）的 `leave` 改为 `if (!drawnIsTheWindows({ pathname, search }) || selected !== from) return;`——三者都是 `leave` 所在那一次渲染的，与它的 `setParams` 同源，不读 ref（主控的 Ruling ⑤）。产物里是 `window.location.pathname===e.pathname&&window.location.search===e.search`（`t2-build`）。
- **格**：`root.test.tsx` 6 → 10 格（新 describe 四格：Back、跟链接、“Back 到另一个没有选中的收集箱地址”与对照）；`landing.test.tsx` 5 → 7 格（`it.each` 的 (a) 选中变了、(b) 选中仍是 from 而页签变了）；`triage.test.tsx` 的 `it.each` 期望拆成 `window` 与 `where`，加“不改地址”的对照一行，“另一行”改点 `i-x`（`t2-triage-new` 17 passed）。RED：`t2-red-leave`（(b) 得 `…/intake?inboxIssueId=i-a`，应为 `…?currentTab=closed&inboxIssueId=i-b`）、`t2-red-first`、`-2`（三格 act 里“窗口已是新地址、页面仍画旧的”都过，失败在 act 之后：页面自己的 replace 落在用户去到的那一条上，确定，不靠时机）；`t2-triage-new`、`-2`（两行在今天的代码上照过）。GREEN：`t2-inbox`、`-2`（31 个文件 342 passed = H20 的 335 + 7）、`t2-green-cells`（34 passed）、`t2-lint-web-2`（警告数恰 14）、`t2-knip`、`-2`、`t2-test-web`（110 秒）。
- **页面故事**：`m7-pages` 里全部收集箱的页面故事（h8–h11 与 h20 的 `-intake`，12 个文件 41 条）：`t2-intake-chromium-x5` 205 passed、flaky 0；`t2-intake-firefox` 41 passed；`t2-intake-webkit` 40 passed、1 skipped（`h8-intake-close-page.spec.ts:104` 故事自己的 WebKit skip）。默认套件 `t2-e2e` 610 passed、1 failed——I14 (page)，见下。
- 5 个变异都在所指处失败（§4.9）。

**I14 (page)**（`aac2f578`，主控的 Ruling，PR:99；spec §2.12 的回归表由 T12 补）：`e2e/stories/issue/i14-drafts.spec.ts` 486 → 486 行（+25 −25；行号是提交之后的）：`:225` 的故事两次打开都以 `answerTo(page, "GET", files, …)` 等附件的读答完（第一次之后是保存答后关弹窗，第二次之后按 Escape），`:324` 的故事打开时与被拒之后 `restore()` 的再读（`reread`）都等完才往下、才第二次发布；断言一字不改、不加，夹具与产品代码不动。RED：`i14-red-delay`（`mutate.py` 给附件的读加 300 毫秒）exit 1——`:225` 的故事（当时 `:212`）红在 `issue-list-page.ts:80`，`watch.apiFailures` 得 `["net::ERR_ABORTED GET /api/v0/drafts/<id>/attachments"]`，与 T2 的失败逐字同，`:324` 另红；`i14-red-delay-long`（1500 毫秒）exit 1，四处各一条。GREEN：`i14-green-delay`、`-long` 4 passed；不加延迟 `i14-chromium-x10` 40 passed、flaky 0，`i14-firefox`、`i14-webkit`（单独 `--workers=2`）各 4 passed（`m4-collaboration`）；`i14-lint-web` exit 0。

### 4.2 基线

T3（基线 `aac2f578`，入库 0 改动；spec §2.3）：

- **锁文件**：`t3-lock-leaving` 随 axios 离开的 11 个（`agent-base@6.0.2`、`asynckit@0.4.0`、`axios@1.18.1`、`combined-stream@1.0.8`、`delayed-stream@1.0.0`、`es-set-tostringtag@2.1.0`、`follow-redirects@1.16.0`、`form-data@4.0.6`、`has-tostringtag@1.0.2`、`https-proxy-agent@5.0.1`、`proxy-from-env@2.1.0`），= 预检的 11。
- **名单**：`t3-default-list` 611（202 个文件）；`t3-vitest-files` 665；两片以真跑取（§3 的 T3）：`t3-vitest-shard-1` 333 个文件、3818 passed（48.1 秒），`-2` 332 个、3495 passed（52.8 秒），相交 0、并 665，与 P3b 最终分支 CI 的 333 / 3816、332 / 3488 加 H20 修复的 2 格与 T2 的 7 格相符。
- **旧客户端**（`t3-old-client-2`，`-P`）：`pnpm-workspace.yaml:49`（catalog）、`:149`（override）；`tools/keywords.json` 三处（规则的说明与样例）；`create-root.files.test.tsx:11`、`:97`；`api-request-url.test.ts`、`api-request-url.ts`；`api.service.ts` 五处；`webhook.service.ts:9`、`:11`（唯一的子类）；`fake-assets.ts:12`、`:19`、`:27`；`web/apps/web/package.json:38`；锁文件只 `web/apps/web` 一个 importer 带它。`api.service.ts` 65 行、`api-request-url.ts` 36 行、它的测试 38 行。
- **死成员**（M1-1）：`L/dead-members/` 自 `DM` 复制（sha256 相同）；`t3-dead`：prop 422、member 1276、export 4；`t3-dead-m8` 6 行，都在 `webhook.store.ts`（`getWebhookById` `:24`、`:91`，`webHook` `:32`、`:39`，`secretKey` `:32`、`:39`），= `H1` 的 6 个、与 M7 收尾的 `dead-after.tsv` 逐行相同。
- **门禁的前**：`t3-build-web`、`t3-knip`；`t3-test-web` 本机 108.8 秒；`t3-oxlint-web` “web: 14 oxlint warnings, equal to the cap”，其中两条是 Webhook 的（`web-hooks/form/input.tsx:32` 的 `no-autofocus`、`store/workspace/webhook.store.ts:101` 的 `no-accumulating-spread`）；`t3-oxlint-swr` 根的 `.oxlintrc.json` 408 行、第一个 `overrides` 的 `swr` 限制 103 项（已有 `core/store/workspace/**`，没有 `web-hooks`、`webhooks` 的页面、`store/user/**`）。
- **余量**：新台账脚本 `L/p4-margin.py`（读 `A`、`H` 六次 CI 的 `summary.txt` 与 `jobs.json`，都在 20261129.29.1；两种算法；过八成 exit 1）；`t3-margin-dry`（增量 0）的底与 spec §2.12 逐个相同；`t3-margin-spec`（以 spec 自己的增量）复现 spec 的八个数；`t3-margin-over`（`--e2e 400,0`）exit 1——停法是活的。`t3-e2e-json`：611 passed（4.8 分），墙钟 290.7 秒，每条时长之和 1946.6 秒（chromium 1930.6、firefox 14.2、s3 夹具 1.8）。
- 与 spec 不符的数：无；只有两处是命令的问题（`vitest list --shard`、`git grep -E` 的 `\b`），§3。

检查点 0 见 §5。

### 4.3 数据层与列表

T4（`5ed0a364`，22 个文件：新 11、改 10、删 1；spec §2.4、R2、R3）：

- **service 与 store**：新 `WEB/core/services/webhooks.service.ts`（构造时收这一代的 `ApiClient`；`list`、`create`、`get`，`unwrap(await this.api.<METHOD>(…))`，类型全取 `@nerve/api-client`）；新 `WEB/core/store/workspace/webhooks.store.ts`：列表以**工作区的 id** 存（`ReconciledByKey<Webhook[]>`，`webhooksOf(slug)` 经调用者的工作区列表找 id），自己的读以 Webhook 的 id 存，`webhookById` 给两份副本里 `answeredAt` 最大的一份；建经 `oneAtATime()`，`const { secret, ...webhook } = answer`、只把 `webhook` `prepended` 进它的工作区的列表、把 `{webhook, secret}` 交回发起的组件；`workspace/index.ts` 以这一代的 `api` 建 `webhooks`（旧的 `webhook` 照旧到 T5，R2）。新 `use-webhooks.ts`；新 `WH/use-webhooks-fetch.ts`：`useRouteWorkspace()` 的角色是 ADMIN 才有键 `["WEBHOOKS", id, slug]`，经 `useSessionSWR`。
- **列表页**（`WS/page.tsx` 重写）：只经 `useRouteWorkspace()`；加载 `WebhookSettingsLoader`、失败 `role="alert"` 与重试、空 `EmptyStateCompact` 与新建、列表；页面自己不画 `NotAuthorizedView`（门是布局的）。列表项：地址链到详情、启用或停用的原因短语、所有者“你”/名字/已不在（开关在 T5）。
- **新建弹窗**（重写，`ModalCore` 不给 `handleClose`）：内容 `CreateWebhookDialog` 在面板之内、关即卸——表单状态、`busy` 与密钥都在它身上；建的回答经 `followInSession` 且只在它的 `phase` 里跟进（关与卸载各加一）；表单在建不在外时 Escape、Cancel 关，建在外时都不关；密钥一屏只有“关闭”能关。**地址框** `form/url-field.tsx`：`type="text"`、`inputMode="url"`、`autoComplete="off"`、`data-autofocus`，propel 的 `Field`/`FieldLabel`/`FieldDescription`（框下的说明，P2b §7 第 15 条）/`FieldError`，`invalid` 恰在有提示时；页面的规则 `useWebhookUrlRule` 只有“去掉首尾空白之后不为空”；`useWebhookRefusal` = `useFormRefusal(["url"], 三个码 → url)`。**五类开关** `form/event-switches.tsx`（名字与说明经 `t()`，默认全关）。**密钥一屏** `secret-panel.tsx`：`ModalTitle`、密钥以文字显示在一个按钮里、挂上即取焦点、点它经 `useCopyText()` 的 `copyText(secret, …)` 复制（提示 `toasts.secret_key_copied.message`，不带密钥）、一句只显示这一次、“关闭”。`generated-hook-details.tsx` 删；`WH/index.ts` 去掉三个再导出（列表页按文件导入）。
- **文案**：两份 `workspace-settings.json` 各 +45 −8（129 → 166 行：`load_failed`、`form.*`、`events.*`、`created.*`、`status.*`、`owner.*`），删只有旧弹窗读的 `toasts.created`、`toasts.not_created`（`t4-i18n-readers`：各 2 处 → 0）；`copy_key`、`key_created` 不动（API 令牌也读）。
- **`swr` 限制**：根的 `.oxlintrc.json` 加 `WH` 一行（`WS` 一行在 T5，§3）。读者 `t4-readers`：`GeneratedHookDetails|generated-hook-details|currentWorkspace` 18 处 → 7 处（剩的都在 T5 删的文件与 `notifications/page.test.tsx` 的替身）。
- **接线一格**（`root.store.test.ts`，只加一格与帮手 `answeredAs`）：`new RootStore(apiFor(Y), x)` 之后 `workspaceRoot.webhooks` 不是 x 的那一个（布尔一句，§3）、开始时没有 x 读到的值、读经 Y 的令牌；x 的那一个读答 `undefined`、写以 `SessionChangedError` 拒。
- **格**（`t12-cells`）：`webhooks.store.test.ts` 6、`url-field.test.tsx` 9、`create-webhook-modal.test.tsx` 12、`WS/page.test.tsx` 5，与接线 1 格。RED：`t4-red-web`（5 个文件全红：`workspaceRoot.webhooks` 还不在、两个模块不存在、旧弹窗的模块链要 `apiFor`）。GREEN：`t4-lint-web`、`-2`，`t4-knip`、`-2`，`t4-test-web`（101.9 秒）、`-2`（99.8 秒），`t4-oxlint-web`、`-2`（14，前后同），`t4-build-web`、`-2`，`t4-keywords`；`t4-vitest-files` 665 → 669。收据的 `inputs-before` 里提交的 21 个文件的 sha256 都等于提交的文本。
- 13 个变异（`-key-no-login` 跑 lint 与单测两半）都在所指处失败（§4.9）；`t4-mut-follow-anywhere` 死在“换了会话、回答才到”两格，“关掉再开”一格照过（密钥在面板之内、关掉即卸，re-114 o4 所料，不算活下来）。

### 4.4 详情页

T5（`250c9806`，40 个文件：新 11、改 15、删 14；spec §2.5、R1、R10）：

- **`use-route-webhook.ts`**（51 行，R10）：只在 `workspace_id` 等于 `useRouteWorkspace()?.id` 时交出；四种答见 §3 的 T5（取数 `["WEBHOOK", webhookId]`，管理员才有键）。
- **详情**（`WH/detail/`）：`webhook-detail.tsx`（94 行，T6 之后 120）拼页面，加载、找不到、失败与详情，弹窗是它自己的状态；`webhook-status.tsx`（74 行）开/关与五种原因、启用着而 `failing_since` 不为空的一句（不写倒计时）、停用后排着的投递在链下一次走到时结束、密钥不可用的提示与“换一个新密钥”；`webhook-owner.tsx`（91 行）所有者“你”/名字/已不在、`useTakeoverNote`（非所有者一直看得到的一段，带现在的地址）、`useTakeoverNotice`（写成功、所有者由别人变为自己时的提示）；`webhook-edit-form.tsx`（124 行）`changeOf(opened, values)` 只发不同的字段、没有改动 `disabled` 且提交时也不发、存后以回答重开、被拒经 `useWebhookRefusal`；`active-switch.tsx`（91 行）发选的绝对值、在途 `disabled`、`askFirst` 时非所有者先 `AlertModalCore` 确认。`WS/[webhookId]/page.tsx`（110 → 41 行）`<WebhookDetail key={webhookId} …>`，不再裸用 `swr`；`.oxlintrc.json` 在 `WH` 一行之后加 `WS` 一行（与改写同一提交）。
- **换密钥与删除**：`regenerate-secret-modal.tsx`（130 行）先确认、密钥只在面板内容的 `useState`、`followInSession` 与 `phase`、只有“关闭”能关；`delete-webhook-modal.tsx` 重写（`AlertModalCore`、`t()`、`followInSession`）；列表项加 `WebhookActiveSwitch askFirst`，所有者一行改用 `useWebhookOwnerLine`。store 加 `updateWebhook(id, change)`、`regenerateSecret(id)`（只存 `webhook`）、`deleteWebhook(webhook)`，都经 `oneAtATime()`，确认的回答经 `confirmed()` 写进列表与自己的读，删 `dropped`、读置 `null`；service 加 `update`、`remove`、`regenerateSecret`。
- **删去**：`WH/form/` 八个文件、`WH/utils.ts`、`WH/index.ts`、`webhook.service.ts`、`webhook.store.ts`、`use-webhook.ts`、`PKG/types/src/webhook.ts`；`workspace/index.ts` 的旧 `webhook`、`router.store.ts` 的 `webhookId`（113 → 103 行）、`PKG/types/src/index.ts` 的导出。`tools/keywords.json` 删 `copy-hook` 的例外、加 `old-webhook-urls`（先写、RED：`t5-red-keywords` 命中真的 `webhook.service.ts` 六处）；`WEB/package.json` 的 `check:lint` 14 → 12；`PKG/utils/src/file.test.ts:10` 的说明去掉 webhook 一半（断言不改）；两份文案各加 `detail.*`、`takeover.*`、`regenerate.*`、`delete.*`，删只有旧表单读的四组（166 → 197 行，`t5-i18n-readers`）。
- **读者**：`t5-readers-before`（`-P`）123 处 → `t5-readers-after-2` 43 处（都是自然的 `webhookId` 参数、路由参数与 T4 的 `CreateWebhookForm`）；`t5-old-names-before`（`-w -E` 的六个旧名）64 处 → `t5-old-gone-2` exit 0（六个旧名 0 处、`router.store.ts` 的 `webhookId` 0 处、三个删掉的文件不在），提交之后 `t5-old-gone-3` exit 0。
- **格**（`t12-cells`）：`webhook-detail.test.tsx` 14、`takeover.test.tsx` 8、`webhook-edit-form.test.tsx` 7、`regenerate-secret-modal.test.tsx` 7，store 加 3 格。RED：`t5-red-web`（5 个文件都红）。GREEN：`t5-lint-web` exit 2（新测试里两条 `no-await-in-loop`）→ `-2`、`-3` exit 0（83 条规则、2 个例外、无命中）；`t5-oxlint-web`、`-2`（12 = 上限，前 14 后 12）；`t5-knip` exit 1（`useOwnsWebhook` 导出而只在本文件用）→ `-2` exit 0；`t5-keywords`、`-2`；`t5-test-web`（98.2 秒）；`t5-build-web`；`t5-vitest-files` 669 → 673。
- 16 个变异（plan 的 14 个与主控加的 `-forbidden-error`、由 T4 挪来的 `-raw-swr-ws`）都在所指处失败（§4.9）。

**T5 的修复**（`bd0fdade`，4 个文件 +208 −19：新 `WH/delete-webhook-modal.test.tsx` 184 行，改 `delete-webhook-modal.tsx`、`use-route-webhook.ts`、`webhooks.store.ts`；根因与 Ruling 见 §3 的 T9）：

- RED：`t9-fix-red` exit 1（今天的代码上：第 1 格“确认、204、提示且 REPLACE 回列表”红在提示（`[]`）；第 2 格“204 之前已离开：不提示不导航；回到地址即刻找不到”前一句过、后一句红（转圈 `loading`）；第 3 格“换了账户：不提示不导航”过——守卫格）。
- 改：`use-route-webhook.ts:47` 第 1 步的 `read.data === null` 换成 store 的 `deletedHere(webhookId)`（`webhooks.store.ts:45`、`:125`）；`delete-webhook-modal.tsx:48` 的 `onItsPage()`，`:56` 的提示与 `:62` 的 replace 只在它成立时、`:65` 被拒的提示同，经 `followInSession`；去掉 `mounted` 与 `useLayoutEffect`。
- GREEN：`t9-fix-green`（web-hooks、store、WS 共 11 个文件 95 passed）；`t9-fix-lint-web`、`-knip`、`-test-web`（97.4 秒）、`-build-web` exit 0。三个变异 `t9-fix-mut-null-2`、`-address-2`、`-session-2` 都在所指的格失败（第一次以 zsh 的 `$T` 传命令没起来，只留空的 `.log`，作废），§4.9。

**oxlint**（`H1` 的“谁改谁清”）：P4 改到的 90 个 web 文件没有 oxlint 警告——web 余下的 12 条都在本段没碰的文件里（power-k 的四个文件、两份设置菜单、`order-by.tsx`、`AppProgressBar.tsx`、`app/root.tsx` 三条、`app/error/index.tsx`；`L/t8-web-files.txt` 与 `t3-oxlint-web` 的名单对过）；Webhook 的两条随 T5 删文件清掉，新的地址框以 `data-autofocus` 代替 `autoFocus`；上限 14 → 12。

### 4.5 投递记录与测试投递

T6（`cd3a0afd`，13 个文件：新 6、改 7；spec §2.6、R7）：

- **路由**：`app/routes/core.ts`（309 → 314 行）在 `:webhookId` 之后、同一个 `(workspace)/layout.tsx` 之下加 `…/:webhookId/deliveries`；新台账脚本 `L/t6-route.mjs`（以 node 去类型 import `coreRoutes`，核路径恰一条、文件、它之上的布局含 `(workspace)/layout.tsx`）：`t6-red-route` exit 1（0 条）→ `t6-route` exit 0。
- **子页**：`WS/[webhookId]/deliveries/page.tsx`（40 行，`<WebhookDeliveries key={webhookId}>`，头沿用 `../header`）；`deliveries/deliveries-list.tsx`（114 行）经 `useRouteWebhook`，取数键 `["WEBHOOK_DELIVERIES", webhookId]` 只在答 found 时有，不是 found 即 `RouteWebhookFallback`；回到详情的链接、标题与说明（地址、30 天、被放弃的投递没有记录）、刷新、非所有者一句、失败与重试、加载、空、行、“更早的记录”在外不可按；`delivery-row.tsx`（103 行）一行一个 `button aria-expanded aria-controls`：时刻、事件（`webhook.ping` 写“测试投递”）、第几次、结果（状态或 `error_kind` 三种）、耗时，展开的区域开着才画：请求地址、五个请求头、请求体（截断时一句）、回答体（`null` 时“没有回答”），正文在 `<pre>` 里以文字显示。
- **测试投递**：`detail/ping-button.tsx`（68 行）`followInSession`、`useRefusalToast`（即 `errorMessageKey`）、在外 `disabled`、非所有者另一句；详情页加“投递记录”一节（说明、测试投递、到记录的链接）。store 加 `deliveries`（`ReconciledByKey<WebhookDeliveryPage>`）、`deliveriesOf`、`fetchDeliveries`（第一页即刷新，经 `Reconciled.fetch`）、`fetchMoreDeliveries`（`olderPages` 队列，轮到才读 `next_cursor`，经 `fetchPart`、`followed` 接上）、`pingWebhook`（经 `changes`）；service 加 `ping`、`listDeliveries`（不带 `limit`）。两份文案各加 `deliveries.*` 19 个叶子与 `ping.*` 4 个（197 → 225 行）。
- **格**（`t12-cells`）：`deliveries-list.test.tsx` 12、`ping-button.test.tsx` 6，store 加 3 格（逐页、游标在发出时读；只写最新的读；测试投递排在前一个修改之后、换会话之后不发）。RED：`t6-red-web`。GREEN：`t6-lint-web` exit 2（格里的帮手 `consistent-function-scoping`）→ `-2`；`t6-oxlint-web`（12，前后同）；`t6-knip`；`t6-test-web`（97.8 秒）；`t6-build-web`；`t6-vitest-files` 673 → 675。
- 8 个变异（plan 的 7 个与实现者照主控点名的性质加的 `-deliveries-ungated`）都在所指处失败（§4.9）。

### 4.6 删除与关键词

T7（`fea89b56`，9 个文件：删 3、改 6；spec §2.7、R4、R5）：

- **删**：`WEB/core/services/api.service.ts`、`WEB/core/lib/api-request-url.ts` 与它的测试。读者 `t7-readers-before`（`-P`）24 行、恰在 T7 表里的 6 个文件 → 0（`t7-readers-held`）；`XMLHttpRequest` 0 处。
- **两个探针**（改已有测试）：`create-root.files.test.tsx`（139 → 134 行）删导入、六个 spy 与断言，说明改为“Both channels a page has”；`fake-assets.ts`（222 → 209 行）删导入、spy 与 `leaks()` 旧的一支，`leaks()` 答 `[...client, ...raw]`，说明不写出旧客户端的名字（re-114 o6）；四个读者只调 `leaks()`、不改。
- **依赖**：`WEB/package.json` 删 axios（76 → 75 行）；`pnpm-workspace.yaml` 删 catalog 的 axios 与 axios、`follow-redirects`、`form-data` 三个 override（192 → 188 行，`L/t7-workspace-lines.txt` 4 行都是 `-`）；`t7-pnpm-install`（3.7 秒）。锁文件 10669 → 10576 行：对基线删 114 行（`overrides:` 3、`importers:` 3、`packages:` 47、`snapshots:` 61）、加 21 行（`L/t7-lock-added.txt`：14 行 `    optional: true`，7 行 `  name@ver:`——`es-define-property@1.0.1`、`es-errors@1.3.0`、`function-bind@1.1.2`、`gopd@1.2.0`、`has-symbols@1.1.0`、`math-intrinsics@1.1.0`、`mime-db@1.52.0`；多了标的 14 个是 `call-bind-apply-helpers@1.0.2`、`dunder-proto@1.0.1`、`es-define-property@1.0.1`、`es-errors@1.3.0`、`es-object-atoms@1.1.1`、`function-bind@1.1.2`、`get-intrinsic@1.3.0`、`get-proto@1.0.1`、`gopd@1.2.0`、`has-symbols@1.1.0`、`hasown@2.0.4`、`math-intrinsics@1.1.0`、`mime-db@1.52.0`、`mime-types@2.1.35`）。`t7-lock-pure` exit 1 → Ruling（§3）→ `t7-lock-added`、`t7-lock-pure-2` exit 0，反对照 `t7-lock-pure-control`（多一行 `version: 1.2.3`）exit 1；`t7-lock-leaving` 两段各离开 11 个、恰是 T3 的名单、新增 0；`t7-lock`（没有 axios、follow-redirects、form-data，`overrides:` 的 `form-data: 4.0.6` 也不在）；`t7-install`（`--frozen-lockfile` “Already up to date”）。提交之后 `t7-lock-added-final` 以 `7ca1fae2..HEAD` 重写的名单与提交之前的逐字节相同。
- **关键词**（`tools/keywords.json` 3570 → 3621 行）：新 `old-api-client`（在 `old-webhook-urls` 之后；files `^web/.*\.(?:[cm]?[jt]sx?|json)$`；content `\bAPIService\b|["']axios["']|\bnormalizeAPIRequestURL\b|\bensureAPITrailingSlash\b|\bXMLHttpRequest\b`；样例 hit 5、miss 5，files.hit 3、files.miss 5）；`workspace-address-route` 的文件表与 files.hit 加 8 个文件、`why` 末尾记 M8/P4；`services-files` 与 `with-credentials` 的 `why` 改实（已删（M8/P4））。RED：`t7-red-keywords` exit 1（样例自测过；24 处、只 `old-api-client`，恰在 6 个旧文件）。`t7-current-workspace` exit 0（8 个文件没有 `currentWorkspace`），对照 `t7-current-workspace-control`（8 个路径各命中 `useRouteWorkspace` 2–3 处，空不是空过）。提交之后 `t7-keywords`（84 条规则、2 个例外、无命中）；`L/t7-keywords-lines.txt` 106 行（phase 一行、`copy-hook` 的例外、两条新规则、文件表与 8 个 files.hit、三处 `why`）。
- **GREEN**：`t7-lint-web`、`t7-oxlint-web`（12）、`t7-knip`（catalog 一类不报）、`t7-test-web`（99.4 秒）、`t7-build-web`、`t7-typegen`；`t7-vitest-files` 675 → 674（删 `api-request-url.test.ts`）。
- 4 个变异都由所指的规则打红（§4.9）。

**M1-1（`H1` 的“死成员和死 prop”）**：`t3-dead` prop 422、member 1276、export 4 → `t7-dead` 422、1282、4（`L/dead-after.tsv`）→ T12 在 HEAD 上 `t12-dead` 422、1288、4（`L/dead-head.tsv`）。`--rows M8`：T3 的 6 行（都在 `webhook.store.ts`）随 T5 删文件全部消失；T7 与 T12 列出同样的 8 行（`t7-dead-m8`、`t12-dead-m8`）。`t12-dead-new`（`L/t12-dead-new.mjs`，HEAD 对 T3 按“种类、文件、名称”比）：多 20 行、少 8 行。多的 20 行都在 P4 新写的文件里，逐行判为误报、不删——`domains.mjs` 的 M8 一式 `/\/webhook[\w-]*(?:\/|\.)/i` 不认 `web-hooks/` 这个目录名，所以其中 12 行被归到 `shared`，照 `H1` 的关闭条件一并写在这里：

| 文件:行 | 名称 | `domains.mjs` 归 | 谁在读或传它 |
|---|---|---|---|
| `WS/page.test.tsx:40` | `children` | M8 | `vi.mock` 的 `SettingsContentWrapper` 替身的 props 类型，读在替身自己的解构里；模块被替身换掉，页面传的 `children` 连不到这个类型上（与 M6/M7 的 `cycles/(detail)/header.test.tsx:46`、`issues/(list)/layout.test.tsx:35` 同一种） |
| `WS/page.test.tsx:46` | `title`、`actions`、`label` | M8 | `EmptyStateCompact` 替身的 props 类型（`title`、`actions` 解构、`action.label` 读），同上 |
| `WS/page.test.tsx:115` | `params` | M8 | 测试的 `RouteProps`，由 `<Component params={useParams()} />` 传入、路由模块的组件以自己的 `Route.ComponentProps` 读（与 M6 的 `archives/cycles/page.test.tsx:65`、`[cycleId]/page.test.tsx:151` 同一种） |
| `WH/detail/webhook-detail.test.tsx:39` | `children` | M8 | 同 `SettingsContentWrapper` 的替身 |
| `WH/detail/webhook-detail.test.tsx:96` | `params` | M8 | 同 `RouteProps` |
| `WEB/core/store/workspace/webhooks.store.ts:115`（T7 时 `:113`） | `answeredAt` | M8 | `webhookById` 里两份副本的对象字面量的键，由 lodash 的 `maxBy(copies, "answeredAt")` 以字符串键读（交给第三方库的成员，`H1` 点名的一类）——“两份副本显示最后回答的”的实现，`t4-mut-copy-order` 杀的那条 |
| `WH/delete-webhook-modal.test.tsx:29` | `path`、`type` | shared | `held.where` 的类型：测试里的 `Where` 以 `useLocation().pathname` 与 `useNavigationType()` 写（`:97`），`expect([…, held.where, …]).toEqual(…)` 整个比（vitest 读，`:151-183`） |
| `WH/delete-webhook-modal.test.tsx:44` | `children` | shared | 同 `SettingsContentWrapper` 的替身 |
| `WH/delete-webhook-modal.test.tsx:102` | `params` | shared | 同 `RouteProps` |
| `WH/deliveries/deliveries-list.test.tsx:37` | `children` | shared | 同 `SettingsContentWrapper` 的替身 |
| `WH/deliveries/deliveries-list.test.tsx:115` | `params` | shared | 同 `RouteProps` |
| `WH/deliveries/deliveries-list.test.tsx:149` | `data`、`next_cursor` | shared | 帮手 `shown(page)` 的参数类型，调用方以字面量给（写 7 处），整个交给 `json(200, page)` 序列化成 FakeNerve 的回答（`:152`，`JSON.stringify` 读） |
| `AC/call-list.test.tsx:110` | `data`、`next_cursor` | shared | 同上（`:113`） |
| `WH/form/url-field.test.tsx:52` | `url` | shared | 测试表单 `submit` 的参数类型，值由 react-hook-form 的 `handleSubmit` 写（与 M2 的 `profile/content/pages/general/form.test.tsx:22` 同一种） |
| `WH/form/url-field.tsx:36` | `validate` | shared | `useWebhookUrlRule()` 返回的规则，经 `rules={urlRule}` 交给 react-hook-form 的 `Controller`（`create-webhook-modal.tsx:156`、`detail/webhook-edit-form.tsx:109`），由它调用（交给第三方库的成员） |

少的 8 行：`webhook.store.ts` 的 M8 6 行与旧 `api.service.ts:50` 的 `put`、`:62` 的 `request`（shared）。按域：M8 member 6 → 8，shared member 230 → 240，别的域不变。

**M2-6（`H2` §6）**：`t7-m2-6` exit 0（`! git grep … 'Service\(' | grep -i -E 'webhook|api-?call'`），对照 `t7-m2-6-unfiltered`（不经过滤只中 `core/hooks/use-timezone.tsx:12` 的 `timezoneService`，不是 M8 的——式子是活的）；`t7-session-keys`（T7 时本段新加的 29 个 web 文件里 `useSessionSWR` 3 处）与 `t12-session-keys`（HEAD：5 处，T8 加 `call-list.tsx` 的 `["API_TOKENS"]`、`["API_CALLS", filter]`；从 `swr` 的导入只有 `use-webhooks-fetch.ts:6` 的类型一处与测试夹具 `fake-detail-region.tsx:25` 的 `SWRConfig`），键都经 `sessionKey` 带 `loginId`，`useWebhooksFetch`、`useRouteWebhook` 的键只在管理员时有、投递记录的键只在答 found 时有；`t7-session-raw` exit 0（没有裸的 `useSWR`）。接线一级见 §4.3、§4.7 的接线一格与两个 `-shared-store`。

### 4.7 调用日志页

T8（`e26cce7c`，20 个文件：新 9、改 11；spec §2.8、R6、R7）：

- **入口**：`PKG/types/src/settings.ts` 的 `TProfileSettingsTabs` 加 `"api-calls"`；`PROFILE_SETTINGS` 加 `api-calls`（`key`、`i18n_label`，没有 `href`），`DEVELOPER` 成 `[api-tokens, api-calls]`（`profile.ts` 59 → 64 行）；页表加懒加载；侧栏图标 `HistoryOutline`；`navigation.test.ts:58-67` 的期望加 `"api-calls"`（改已有测试）。
- **数据**：新 `api-call.service.ts`（27 行，`list(query)`，`GET /api/v0/me/api-calls`，参数类型取 `operations["listApiCalls"]`，不带 `limit`）；新 `api-call.store.ts`（95 行，`ALL_CALLS = "all"` 或令牌的 id 为键，`ReconciledByKey<ApiCallPage>`；`fetchCalls` 经 `Reconciled.fetch`；`fetchMoreCalls` 排在自己的 `olderPages` 里、轮到才读游标、经 `fetchPart`；只读）；`user/index.ts` 以这一代的 `api` 建 `apiCalls`；hook `use-api-calls.ts`。
- **页面**：`pages/api-calls.tsx`（39 行）标题与说明的五句——每个通过认证的写（会话与令牌一样）、网页自己在后台的写（打开页面记的最近访问、显示偏好、编辑描述时的自动保存，负责人 2026-12-08）、记什么与 30 天、照契约列的不在这里的（在登录与平台限流处被拒的、路径参数格式错的 400、不是接口的地址、文件内容的上传与下载、注册与登录等不带账户的写）、约一秒之后出现与过载时极少丢弃；`AC/call-list.tsx`（111 行）页面自己以 `["API_TOKENS"]` 取令牌列表，`useSessionSWR(["API_CALLS", filter], …)`，失败 `ReadFailure` 与重试、加载、两种空、表（`th scope="col"` 八列）、“更早的记录”在外不可按；`AC/call-row.tsx`（76 行）时刻、方法与路径（与不同时的路由模式）、状态（499 写“499 Client went away”）、耗时、凭据（会话 / 令牌名 / 列表到之前“令牌” / 不在列表“已撤销的令牌”）、IP（null 写“—”）、客户端（截断、全文作 title）、请求 id 的按钮经 `useCopyText`；`AC/token-filter.tsx`（51 行）带 label 的原生 select。两份 `settings.json` 各 +38 −1（78 → 115 行）。根的 `.oxlintrc.json` 加四行（`AC/**`、store、hook、页面）。
- **接线一格**（`root.store.test.ts`，改 T4 建的那一格，354 → 383 行）：标题加 “and API calls”；X 读调用日志、Y 的 `user.apiCalls` 不是 X 的（布尔一句）、Y 起始为空并以自己的令牌读到自己的、X 的再读答 `undefined` 不发；因 X 多一个请求，之后的序号与总数随之 +1、+2（Webhook 的句子不改）。
- **格**（`t12-cells`）：`api-call.store.test.ts` 4、`call-list.test.tsx` 9，接线一格补调用日志一半，`navigation.test.ts` 一句期望。RED：`t8-red-web`（3 个文件在导入时红）、`t8-red-constants`。GREEN：`t8-green-focused`（18 passed）、`t8-green-constants`（10 passed）、`t8-lint-web`（i18n 1727 个键）、`t8-oxlint-web`（12）、`t8-knip`、`t8-test-web`（97.1 秒）、`t8-build-web`；两片以真跑取名单（`t8-vitest-shard-1` 338 个文件、3850 passed，`-2` 338 个、3558 passed；`t8-vitest-shard-lists-2`：并 676，片 1 新 10 个、片 2 新 2 个，片 1 换到片 2 的 5 个，片 2 去 1 个）；`t8-receipts`（20 个文件的 sha256 等于提交的文本）。提交之后 `L/t8-web-files.txt`（89 行，修复之后主控重记为 90）、`L/t8-oxlint-lines.txt`（6 行，都是 `+`：T4 的 `WH`、T5 的 `WS` 与 T8 的四行）、`t8-oxlint-minus`（没有 `-` 行）。
- 12 个变异（8 个单测、4 个 lint）都在所指处失败（§4.9）。

### 4.8 e2e

**K12 (page)**（T9，`bfd8046a`：`e2e/stories/webhook/k12-webhook-pages.spec.ts` 323 行——第 1、2 条，视口 1280×1080；`k12-webhook-detail-pages.spec.ts` 313 行——第 4、5、6、3 条，视口 1280×1440；夹具不改；每个性质一句 `expect.soft`，K11 的先例；收尾的 `expectEnded` 核 `watch.apiFailures` 恰是预期的失败、没有旧的接口请求与未捕获的错、`requestsElsewhere` 与 `cspViolations` 为空、`expectQuietConsole` 的 `errors` 按引擎写浏览器为预期失败报的行）：

1. **新建**：管理员以键盘到“Webhooks”，空态的“新建”打开弹窗（可及名 “Create webhook”、焦点在地址框）；没有协议的 `127.0.0.1:9/hook` 按 Enter 照交（浏览器的约束一条也没有），nerve 的 422 的话在框下、`aria-invalid`、焦点在框上；`http://169.254.169.254/` 的 422 与已有的地址的 409 同样在框下；改为接收端的地址、开 `issue` 与 `project`：密钥一屏（可及名 “Webhook created”）、复制照 `useCopyText` 说（chromium 授权后读回；拒绝写剪贴板时说失败）；Escape 与点旁边都不关它，只有“关闭”；关掉之后密钥不在页面的文字、任何 `input`/`textarea` 的值、`page.content()` 与本源的存储（本地帮手 `storageOf`、`expectSecretGone`），新 Webhook 的详情页上也没有。数据库：`url` 是规范化之后的、`owner_id` 是调用者、`project`、`issue` 真其余三类假、`is_active` 真；`sealedOnly`：`secret_ciphertext` 非空、不含密钥的字串与它解码之后的字节。预期的失败 `422 POST`、`422 POST`、`409 POST`。
2. **接管**：甲建、乙（第二个管理员）开详情：所有者是甲的名字、接管一段带当前地址；乙只改一类开关并保存：请求体只有那一个字段（`answerTo` 读请求）、之后再提示一次、所有者成“你”；数据库 `owner_id` 是乙、`updated_by_id` 一并核；乙换密钥：确认框（“Give this webhook a new secret?”）、新密钥一屏（“New secret”）一次，关掉之后页面、输入框、`page.content()` 与存储里都没有它；甲回到详情：所有者是乙、接管一段；列表上甲点开关：还不发、先问（“Take this webhook over?”，带现在的地址），Cancel 不发 PATCH、开关仍开；再点、“Take over”才发她选的值（200、`{is_active: false}`），之后再提示一次。
3. **停用的样子**（以 SQL 摆，R8：写这些列的路径由 K5、K15 与投递的链核，本条只核页面；注释写明两条 CHECK——失败数与 `failing_since` 同有同无，`disabled_reason` 的四值）：`failures`、`owner_not_admin`、`secret_unavailable`、`backlog` 各开一次详情、各自那一句，`failing_since` 取运行时钟的相对值、`consecutive_failures` 7；`secret_unavailable` 一步同把 `secret_key_id` 改成另外 16 个字节（`decode(md5(random()::text), 'hex')`），“密钥不可用”的提示真的出现，换密钥（200）之后“Active”；重新启用：数据库里清零。
4. **投递记录与测试投递**：甲点测试投递：提示、接收端收到 `webhook.ping`；以键盘到投递记录子页，限时等到这一行（“测试投递”、200）；展开：五个请求头、请求体以文字显示；乙开同一页：“只给所有者看”一句、没有甲的行；乙测试投递：提示多“记录只给所有者看”，接收端收到第二个，数据库里所有者仍是甲（测试投递不接管）。
5. **删除与以 id 为 key**：从 B 走到 A、开 A 的删除框、Back 到 B：没有 A 的框、页面是 B；再到 A、删：框的可及名（“Delete this webhook?”）、Escape 把焦点还给 Delete、确认之后提示并 replace 回列表（Back 不回到已删的 A）；数据库 `deleted_at` 已盖；直开 A 的地址：“找不到这个 Webhook”、没有动作。预期的失败 `404 GET /api/v0/webhooks/<A>`。
6. **权限与迟到的回答**：两个工作区的管理员以 Y 的地址开 X 的 Webhook 与它的投递记录：都“找不到”、没有动作；X 的成员开 `/settings/webhooks` 与一个 Webhook 的投递记录：都是“没有权限”，没有到 `/webhooks` 的请求；管理员在 X 的列表读被扣着时换到 Y，放行之后 Y 的列表照旧（X 迟到的回答不画进来）。不写换账户一句（re-114 重要 1）。

收据：`t9-build`；`t9-e2e-2`（`stories/webhook --project=chromium`：K12 6 与 K2、K4、K5 的 API 3 条与 s3 夹具 5 条，14 passed，29.0 秒；先前的 `t9-e2e` 在视口与拆分之前，作废）；`t9-m8-pages-cf-3`（chromium + firefox，14 passed，36.9 秒）；`t9-m8-pages-webkit`（单独 `--workers=2`，7 passed = K11 1 + K12 6，37.5 秒）；`t9-lint-web`。之前的红都在 §3 的 T9（`t9-try-2`、`-3`、`t9-delete-repro`、`t9-m8-pages-cf`、`-2` 与三个探针）。本机墙钟（`t9-e2e-json`）：第 1 条 6.8 秒、第 2 条 4.5、第 4 条 1.6、第 5 条 0.8、第 6 条 1.9、第 3 条 1.6，合计 17.2 秒（spec 估 6 × 12–20 秒）。11 个变异都在所指的句子失败（§4.9）。

**K10 (page)**（T10，`82c30a2e`：`e2e/stories/audit/k10-api-calls-pages.spec.ts` 183 行，不设视口）：

1. **列与筛**：两个令牌 deploy 与 bulk，bulk 并发 55 个写、之后会话一个写与 deploy 一个写（最新的两个落在第一页）；`expect.poll` 等库里 60 行（`api_activity_logs` 按执行者，`created_at DESC, id DESC`）再开页；从令牌页以键盘到“API Call Log”；五句说明各一句；第一页 50 条恰是库里最新的 50；deploy 的行与会话的行；“Older records”之后 60 条全列、按钮没了；选 deploy：请求带它的 `api_token_id`、只列它的一行；回到“All”。分页以令牌经接口真写（`t10-ratelimit`，§3），不以 SQL 摆行。
2. **失败、空与换账户**：第一次读答 500（`page.route` 改写）：`role=alert` 与重试，重试之后列她的行；选一个没写过的令牌：“This token has made no write requests yet.”；另一个标签页登 bob：页面列 bob 自己的行，`watch.apiRequests` 多一个 `GET /api/v0/me/api-calls`（正的断言，不称有 e2e 变异——由 `t8-mut-shared-store` 在单测一级杀，re-114 重要 1）。预期的失败 `500 GET /api/v0/me/api-calls`、浏览器为它报的一行（Firefox 不报）。

收据：`t10-build`；`t10-e2e-2`（`stories/audit --project=chromium`：K10 (API) 1 + K10 (page) 2 + s3 夹具 5，8 passed，20.1 秒；`t10-e2e` 的红是故事自己的次序）；`t10-m8-pages-cf`（chromium + firefox，18 passed = 每个引擎 K10 2、K11 1、K12 6，37.7 秒）；`t10-m8-pages-webkit`（单独，9 passed，37.0 秒）；`t10-default-list`（“Total: 619 tests in 205 files” = 611 + 8，写进 `L/t10-default-total.txt`）；`t10-m8-pages-list`（27 条、4 个文件）；`t10-lint-web`。`t10-e2e-json`（整套一次，619 passed，4.7 分，收据 281.2 秒）。三个变异都在所指的句子失败（§4.9）。

**T11**（`4809af5d`）：五处在第一次点 Save 之前等 `[id="editor-container-issue-modal-editor"] .tiptap[contenteditable="true"]` 可见（照 `i1-create-issue.spec.ts:43-46`，注释一行加三行）：h12 `:194-197`、i22 `:57-60`、g15-cycle `:321-324`、g15-module `:333-336`、i8 `:157-160`，各 +4；行数 h12 228、i22 210、g15-cycle 386、g15-module 404（§3 的 T11）、i8 377；`openCreateModal` 不改。`t11-default`（五个文件默认配置 chromium：14 + s3 夹具 5，19 passed）、`t11-pages-cf`（`m7-pages` h12 4、`m6-pages` 两个 g15 12、`m4-detail` i8 与 i22 10，共 26）、`t11-pages-webkit`（单独，13）、`t11-lint-web` 都 exit 0、flaky 0；没有变异（只消除竞态的窗口）。

**其它**：本段动到的 e2e 文件恰是 `L/t11-e2e-files.txt` 的 10 行（新 3：K10、K12 的两份；改 7：K11、I14 与 T11 的五个）；超过 400 行的 e2e 文件：`i14-drafts.spec.ts` 486（I14 净 0 行）、`g15-module-list-page.spec.ts` 404（T11，主控接受，此后改它须先拆）；`k11-api-docs.spec.ts` 恰 400（T1）。

### 4.9 各 Task 的 RED、GREEN 与变异

每条变异都经 `L/mutate.py`（旧串恰出现一次，跑完复原、`restored=yes`）；e2e 的每条之前一张 `t2-wait.py` 的等待、之后一张 `<标签>-rebuilt`（`make build`）。75 条变异的 `t*-mut-*` 收据（含重跑的 `-2` 与单跑的 `-alone`）都 exit ≠ 0。

| Task | RED | GREEN | 变异（改的文件 → 失败处） |
|---|---|---|---|
| T2 | `t2-red-leave`、`t2-red-first`、`-2` | `t2-root-fixture`、`t2-triage-new`、`-2`、`t2-inbox`、`-2`、`t2-green-cells`、`t2-lint-web-2`、`t2-knip`、`-2`、`t2-test-web`、三路收集箱故事 | `inbox/root.tsx` 2（first-guard → root 的 Back、跟链接、Back 到另一个无选中的地址三格；first-deps → `make lint-web` 的 `exhaustive-deps`，只由 lint 杀）；`landing.ts` 2（leave-param → landing 的 (b)；drawn-guard → triage 的 Back 与 `i-x` 两行，另 landing 的两格）；`use-intake-actions.ts` 1（no-leave → triage 的“不改地址”对照一行，另 11 格） |
| I14 | `i14-red-delay`、`-long` | `i14-green-delay`、`-long`、`i14-chromium-x10`、`i14-firefox`、`i14-webkit` | 无（RED 本身即以 `mutate.py` 加延迟） |
| T4 | `t4-red-web` | `t4-lint-web`、`-2`、`t4-knip`、`-2`、`t4-test-web`、`-2`、`t4-oxlint-web`、`-2`、`t4-build-web`、`-2`、`t4-keywords` | `url-field.tsx` 3（native-url → “没有浏览器的约束”与 Enter 一格；aria-always → “恰在显示时”与另一格；limit-field → 新建弹窗的“提示、表单留着”）；`webhooks.store.ts` 4（secret-kept-2 → “密钥不在 store”与另两格；slug-key-2 → “按工作区 id 存”等 5 格；overtaken → “只写最新的读”与“退役的一代不写”；copy-order → “两份副本显示最后回答的”）；`use-webhooks-fetch.ts` 2（fetch-ungated → “成员不取”；key-no-login → `make lint-web` 的 `no-restricted-imports` 指着它，单测三格，单跑换会话一格得 `['Bearer login-1']`）；`workspace/index.ts` 1（shared-store、-2、-alone、-alone-2 → 接线一格：整文件超时、单跑 “Y's webhooks' store is X's”）；`create-webhook-modal.tsx` 2（follow-anywhere → 两格“换了账户之后答/拒”；secret-lifted → “再开是空的、没有密钥”）；`secret-panel.tsx` 1（no-title → 可及名一格） |
| T5 | `t5-red-web`、`t5-red-keywords` | `t5-lint-web-2`、`-3`、`t5-oxlint-web`、`-2`、`t5-knip-2`、`t5-keywords`、`-2`、`t5-test-web`、`t5-build-web`、`t5-old-gone-2`、`-3` | `WS/[webhookId]/page.tsx` 2（no-key → A → B 一格；raw-swr-ws → `make lint-web` 指着它）；`webhook-edit-form.tsx` 2（whole-patch → 三格；empty-save → 两格）；`webhook-owner.tsx` 3（no-takeover-note → 接管一段与列表开关一格；no-after → “再说一次”；owner-self → 所有者三格）；`active-switch.tsx` 1（list-switch-direct → 列表开关先问一格）；`webhook-status.tsx` 1（reason → 只 backlog 一行）；`regenerate-secret-modal.tsx` 2（regenerate-direct → 7 格含“确认之前不发”；follow-anywhere → 两格“换了账户”）；`webhooks.store.ts` 2（secret-kept-regenerate → “新密钥只给发起的”；unqueued → “一个接一个”与 T4 的建一格）；`use-route-webhook.ts` 2（any-workspace → 只“别的工作区”一行；forbidden-error → 只 403 一行）；`webhook-detail.tsx` 1（old-url → `old-webhook-urls`，`:55`） |
| T5 的修复 | `t9-fix-red` | `t9-fix-green`、`t9-fix-lint-web`、`-knip`、`-test-web`、`-build-web` | `use-route-webhook.ts` 1（null-2 → 第 2 格的后一句，`:167`）；`delete-webhook-modal.tsx` 2（address-2 → 第 2 格的前一句，`:163`；session-2 → 第 3 格，`:179`） |
| T6 | `t6-red-web`、`t6-red-route` | `t6-lint-web-2`、`t6-oxlint-web`、`t6-knip`、`t6-test-web`、`t6-build-web`、`t6-route` | `webhooks.store.ts` 1（cursor-at-call → store 与列表的“不取两次”，第三个请求得 `c-1`）；`deliveries-list.tsx` 3（no-more → 两格；owner-note → 两格；deliveries-ungated → “答之前不取记录”）；`delivery-row.tsx` 1（body-html → 正文以文字一格）；`ping-button.tsx` 2（ping-note → 非所有者一格；ping-409 → 409 一格）；`core.ts` 1（route-outside → `t6-route` exit 1） |
| T7 | `t7-red-keywords` | `t7-lock-pure-2`、`t7-lock-leaving`、`t7-lock`、`t7-install`、`t7-lint-web`、`t7-oxlint-web`、`t7-knip`、`t7-test-web`、`t7-build-web`、`t7-current-workspace`、`t7-m2-6`、`t7-session-keys` | `WEB/package.json` 1（axios → `old-api-client` `:38`）；`use-webhooks-fetch.ts` 1（xhr → `old-api-client` `:21`）；`WS/page.tsx` 1（current-workspace → `workspace-address-route` `:35`）；`secret-panel.tsx` 1（copy → `copy-hook` `:46`） |
| T8 | `t8-red-web`、`t8-red-constants` | `t8-green-focused`、`t8-green-constants`、`t8-lint-web`、`t8-oxlint-web`、`t8-knip`、`t8-test-web`、`t8-build-web`、`t8-vitest-shard-1`、`-2` | `api-call.store.ts` 3（filter-dropped → 筛一格与 store 两格；overtaken → store 两格；raw-swr-store → `make lint-web`）；`call-list.tsx` 4（filter-key → 换筛一格等三格；more → 两格；own-tokens → “直开页面也有令牌的名字”的断言；raw-swr-ac → lint）；`pages/api-calls.tsx` 2（explain → 说明一格；raw-swr-page → lint）；`use-api-calls.ts` 1（raw-swr-hook → lint）；`profile.ts` 1（tab → `navigation.test.ts` 的分组一格）；`user/index.ts` 1（shared-store、-alone → 接线一格：“Y's API calls' store is X's”） |
| T9 | 不留（证明是变异） | `t9-e2e-2`、`t9-m8-pages-cf-3`、`t9-m8-pages-webkit`、`t9-lint-web` | `url-field.tsx`（native-url → 第 1 条“没有协议的地址照交”等四句与收尾少一个 422）；`webhook-edit-form.tsx`（whole-patch → 只第 2 条“只那一个字段”）；`webhook-owner.tsx`（no-takeover-note → 第 2 条两句与列表开关三句）；`active-switch.tsx`（list-switch-direct → 第 2 条“还不发”“先问”“接管做什么”）；`secret-panel.tsx`（secret-stored → 第 1 条两处“藏着密钥的地方”与第 2 条一处，多了 `storage`）；`deliveries-list.tsx`（owner-note → 只第 4 条“给 bob：记录是所有者的”）；`WS/[webhookId]/page.tsx`（no-key → 第 5 条 Back 一句）；`core.ts`（route-outside → 只第 6 条成员的记录的门）；`PKG/constants/src/settings/workspace.ts`（access → 第 6 条成员的两道门；“成员的 `/webhooks` 请求”仍过——`use-webhooks-fetch.ts` 的管理员条件是另一道）；`use-route-webhook.ts`（any-workspace → 第 6 条四句）；`webhooks.store.ts`（one-list → 第 6 条“X 迟到的列表”“Y 的列表照旧”） |
| T10 | 不留（证明是变异） | `t10-e2e-2`、`t10-m8-pages-cf`、`t10-m8-pages-webkit`、`t10-default-list`、`t10-lint-web` | `api-call.store.ts`（filter-dropped → 第 1 条两句与第 2 条的“没有”）；`call-list.tsx`（more → 只第 1 条“最后一页之后没有更早的”）；`pages/api-calls.tsx`（explain → 只第 1 条“说明，2”） |

T1、T3、T11、T12 不加守卫，没有变异。

## 5. 门禁、检查点与 CI

| 检查点 | HEAD | 本机 | CI |
|---|---|---|---|
| 检查点 0（plan：T3 之后、T4 之前） | `aac2f578` | `sh L/gates.sh cp0` 九张收据都 exit 0、`inputs_unchanged`：`cp0-gen-check` 8.5 秒、`cp0-lint-go` 7.0、`cp0-test-shard0` 411.0、`-shard1` 467.5、`-shard2` 535.1、`cp0-lint-web` 3.5、`cp0-knip` 2.8、`cp0-test-web` 101.8、`cp0-build-e2e` 285.5（611 passed，4.7 分）；bootstrap 276.448 / 462.140 / 526.924 秒（`/usr/bin/grep -H` 逐个文件读）（PR:136） | — |
| mid（主控，T8 之后、T9 之前） | `e26cce7c` | `mid-lint-web`、`mid-knip`、`mid-test-web` exit 0；本机 `make test-web` 98.5 秒（`t3-test-web` 108.8——新测试的几秒淹在漂移里，增量取 0）；`mid-margin-2`（`--web 0 --e2e 0,0`）web 至多 46.9%、e2e 至多 58.4%（PR:320） | — |
| T11 之后（主控） | `4809af5d` | — | 分支 CI 1：48441204242 attempt 1，七个作业 success；bootstrap 343.318 / 781.344 / 661.325 秒；web 339 个文件 / 3854 条与 338 / 3557；e2e 313 passed（16.9 分）与 311 passed（13.8 分）（PR:417、430） |
| 检查点 1（主控，T12 之后） | `77c6bbf8` | `sh L/final.sh cp1` 九项门禁都 exit 0（bootstrap 291.013 / 477.957 / 520.449 秒；`cp1-build-e2e` 619 passed，4.7 分），`m8-pages` 在 chromium 与 firefox、webkit 单独 `--workers=2` 都过；`sh L/extra-pages.sh cp1 7ca1fae2`（T2 的文件改了：`m7-pages` 收集箱 `h8`–`h11`、`h20`；T11 的五个故事所在的 `m7-pages`、`m6-pages`、`m4-detail`；各三个引擎）都过；`bash L/cp1-quick.sh cp1` 九项都 exit 0；32 张 `cp1-*` 收据 exit 0、`inputs_unchanged`、head 都是 `77c6bbf8`（PR:439） | 分支 CI 2：48452522690 attempt 1，七个作业 success；bootstrap 307.944 / 597.705 / 551.445 秒；web (1) 339 个文件；e2e 313 passed（12.6 分）与 311 passed（13.2 分） |

各次 CI 的作业（秒）。每格末尾是该作业自己的映像（`ubuntu-24.04` 的版本号）；前三行照 `A/ci-ci1`、`H/ci-ci1`、`H/ci-main` 的 `summary.txt`（与 `SRb` §5 的同三行相同）——P3b 的分支 CI 1、H20 修复的分支 CI 与修复之后的 main CI（`a8c620db` 与本段的基线 `7ca1fae2` 同树），作本段的比较。

| 运行 | server (0)：作业 / Generated code / Lint / Test / bootstrap | server (1)：作业 / Test / bootstrap | server (2)：同左 | web (1)：作业 / Generated code / Lint / Unit / Unused code / Build | web (2)：作业 / Unit | e2e (1)：作业 / 装浏览器 / Build / E2E | e2e (2)：同左 |
|---|---|---|---|---|---|---|---|
| 48288678302（P3b 的分支 CI 1，`0a663ce3`） | 778 / 43 / 83 / 612 / 333.600，20261129.29.1 | 760 / 727 / 699.114，20261129.29.1 | 595 / 570 / 547.181，20261129.29.1 | 400 / 3 / 58 / 304 / 4 / 9，20261129.29.1 | 614 / 588，20261129.29.1 | 1013 / 24 / 44 / 893，20261129.29.1 | 1028 / 23 / 41 / 919，20261129.29.1 |
| 48347915751（H20 修复的分支 CI，`a8c620db`） | 893 / 52 / 105 / 698 / 366.439，20261129.29.1 | 658 / 626 / 604.232，20261129.29.1 | 626 / 595 / 570.162，20261129.29.1 | 532 / 4 / 75 / 403 / 5 / 13，20261129.29.1 | 414 / 387，20261129.29.1 | 868 / 36 / 33 / 731，20261129.29.1 | 1007 / 26 / 38 / 899，20261129.29.1 |
| 48354918600（H20 修复合入后的 main，`7ca1fae2`，本段的基线） | 678 / 37 / 72 / 525 / 313.040，20261129.29.1 | 652 / 617 / 593.618，20261129.29.1 | 703 / 668 / 635.422，20261129.29.1 | 596 / 4 / 86 / 463 / 6 / 14，20261129.29.1 | 425 / 395，20261129.29.1 | 1150 / 25 / 52 / 1028，20261129.29.1 | 917 / 43 / 34 / 793，20261129.29.1 |
| 48441204242（分支 CI 1，T11 之后，`4809af5d`） | 831 / 51 / 101 / 651 / 343.318，20261129.29.1 | 849 / 814 / 781.344，20261129.29.1 | 727 / 694 / 661.325，20261129.29.1 | 539 / 4 / 78 / 413 / 4 / 13，20261129.29.1 | 472 / 448，20261129.29.1 | 1148 / 28 / 53 / 1016，20261129.29.1 | 964 / 48 / 33 / 831，20261129.29.1 |
| 48452522690（分支 CI 2，检查点 1 之后，`77c6bbf8`） | 656 / 36 / 70 / 519 / 307.944，20261129.29.1 | 648 / 621 / 597.705，20261129.29.1 | 602 / 576 / 551.445，20261129.29.1 | 459 / 3 / 67 / 347 / 4 / 11，20261129.29.1 | 429 / 401，20261129.29.1 | 893 / 56 / 34 / 759，20261129.29.1 | 931 / 48 / 33 / 792，20261129.29.1 |
| 48461827367（最终分支 CI 第一次，红，`60c41699`） | 665 / 37 / 73 / 525 / 307.204，20261129.29.1 | 773 / 730 / 702.085，20261129.29.1 | 630 / 593 / 570.242，20261129.29.1 | 468 / 3 / 69 / 353 / 4 / 11，20261129.29.1 | 434 / 401，20261129.29.1 | 1086 / 25 / 44 / 963（failure），20261129.29.1 | 893 / 53 / 33 / 766，20261129.29.1 |
| 48470089973（最终分支 CI 第二次，`f939de55`） | 688 / 38 / 72 / 548 / 312.384，20261129.29.1 | 829 / 802 / 769.104，20261129.29.1 | 751 / 709 / 673.945，20261129.29.1 | 663 / 4 / 95 / 518 / 6 / 18，20261129.29.1 | 617 / 596，20261129.29.1 | 859 / 36 / 35 / 748，20261129.29.1 | 931 / 44 / 35 / 809，20261129.29.1 |
| 48473953391（合入后的 main，`8308569d`） | 672 / 37 / 72 / 524 / 311.485，20261129.29.1 | 651 / 625 / 600.455，20261129.29.1 | 622 / 587 / 563.318，20261129.29.1 | 477 / 4 / 68 / 355 / 4 / 11，20261129.29.1 | 505 / 479，20261129.29.1 | 857 / 36 / 33 / 734，20261129.29.1 | 1209 / 23 / 53 / 1089，20261129.29.1 |

- **出处**：分支 CI 1 是主控的 `ci1-fetch`（`L/ci-fetch.sh`，原件 `L/ci-ci1/` 的 `jobs.json`、七份作业日志与 `summary.txt`）；七个作业 `head_sha` 都是 `4809af5d…`、`run_attempt` 1、`conclusion` success（`jobs.json`）。前三行的原件在 P3b 与 H20 修复的归档台账（`A/ci-ci1/`、`H/ci-ci1/`、`H/ci-main/`）。
- **映像**：分支 CI 1 的七个作业都是 20261129.29.1，与上面三行和余量的六个样本相同。
- **核**：三路是 875 个中的 224 + 300 + 351，名单 cksum `1373432518 8668`、`2631923219 11424`、`119073986 13489`，与 `H/ci-ci1`、`H/ci-main` 逐个相同（本段不动 Go），也与检查点 0 本机三路的相同（本机 18 个 CPU，CI 4 个）；七份作业日志都没有 `--- FAIL`。e2e 两片 313 passed（16.9 分）+ 311 passed（13.8 分）= 624 = 619 + 5（s3 夹具的依赖项目两片各计，同 611 时的 311 + 305 = 616），没有 failed、flaky，与本机 `--list --shard` 的 313、311（`t10-shard1-list`、`-shard2-list`）相同；K10 (page) 两条在 e2e (1)（`:74` 4.9 秒、`:129` 3.2 秒），K12 (page) 六条在 e2e (2)（`k12-webhook-pages.spec.ts` `:109` 7.5、`:228` 8.0，`k12-webhook-detail-pages.spec.ts` `:50` 4.5、`:120` 3.4、`:181` 5.8、`:240` 4.3 秒，合 33.5 秒）。web (1) 339 个文件 / 3854 条，web (2) 338 / 3557 与各包 2 / 12、3 / 28、9 / 110、4 / 33、15 / 147——对本机 T8 的两片（338 / 3850、338 / 3558）：修复加的 `delete-webhook-modal.test.tsx`（3 条）落 web (2)，T8 时由片 1 换到片 2 的 `issue-detail-widgets/use-detail-scope.test.tsx`（4 条）又回到 web (1)（677 个文件切成 339 + 338，作业日志里逐个文件的行与 `L/t8-web-shard1.txt`、`-shard2.txt` 比过），合计 7411 = 7408 + 3。
- **占期限**：server 作业 831 / 849 / 727 秒占 25 分钟的 55.4% / 56.6% / 48.5%，bootstrap 占 `go test` 1200 秒的 28.6% / 65.1% / 55.1%，web 539 / 472 秒占 35.9% / 31.5%，e2e 1148 / 964 秒占 35 分钟的 54.7% / 45.9%。都在八成之下；最高是第 1 路的 bootstrap 65.1%（P3b 最终分支 CI 是 63.2%，本段不动 Go，见“判别”），作业里最高是 server (1) 的 56.6%。
- **判别**（对 P3b 的分支 CI 1 与 H20 修复的分支 CI，同映像；括号里是基线 main）：web 的 Unit 一步 web (1) 413 秒对 304 / 403（463），web (2) 448 对 588 / 387（395），都在六个样本的 304–524 与 387–588 之内，本段多的 12 个测试文件在本机的漂移里看不出（§6）；e2e (1) 作业 1148 秒对 1013 / 868（1150），+135 / +280 秒（E2E 一步 1016 对 893 / 731（1028），+123 / +285 秒），新故事只有 K10 两条 8.1 秒，其余是 runner——与同树减去 P4 的基线 main（1150 / 1028）几乎相同，在六个样本的 868–1202 之内；e2e (2) 作业 964 秒对 1028 / 1007（917），E2E 831 对 919 / 899（793），加了 K12 六条 33.5 秒反而比两个分支 CI 1 快 64 / 43 秒，在 917–1227 之内；server 不动 Go、名单 cksum 相同，bootstrap 343.318 / 781.344 / 661.325 秒对 333.600 / 699.114 / 547.181 与 366.439 / 604.232 / 570.162（313.040 / 593.618 / 635.422），第 1 路 +82.2 / +177.1、第 2 路 +114.1 / +91.2 秒是同一份 Go 测试在不同 runner 上的差。结论：所有差都在 runner 的漂移之内，能归到 P4 的只有新故事的几秒。另：CI 上 K12 六条 33.5 秒是本机 18.8 秒的 1.78 倍，K10 两条 8.1 秒是本机 5.0 秒的 1.62 倍，都高于余量算法给增量的 1.30 倍——§6 以 CI 的实测再算一次。

- **分支 CI 2**（主控，`L/ci-fetch.sh ci2`，原件 `L/ci-ci2/`）：七个作业 `head_sha` 都是 `77c6bbf8…`、`run_attempt` 1、success，映像都是 20261129.29.1；七份作业日志都没有 `--- FAIL`；e2e 313 + 311 = 624 = 619 + 5，与检查点 1 本机的 619 相符。占期限：server 作业 656 / 648 / 602 秒（43.7% / 43.2% / 40.1%），bootstrap 25.7% / 49.8% / 46.0%，web 459 / 429 秒（30.6% / 28.6%），e2e 893 / 931 秒（42.5% / 44.3%）。对分支 CI 1（同映像）：七个作业都更快（e2e (1) −255 秒、e2e (2) −33 秒、bootstrap 第 1 路 −183.6 秒），两次之间代码只差 T12 的文档——差是 runner 的漂移，再证上面“判别”的结论（PR:471）。
- **最终分支 CI 与合入后的 main CI**（P5 的 T1 照归档回填，2026-12-10；原件 `L/ci-fin/`、`ci-fin2/`、`ci-main/` 的 `jobs.json`、七份作业日志与 `summary.txt`，P5 台账的 `t1-p4-numbers` 读出，`t1-ci-summary-fin`、`-fin2`、`-main` 以 `L/ci-summary.py` 重算 `summary.txt` 逐字相同）：三次的 21 个作业 `run_attempt` 都是 1、映像都是 20261129.29.1，作业日志都没有 `--- FAIL`，三路都是 875 个中的 224 + 300 + 351、名单 cksum 同上。第一次（`head_sha` 都是 `60c41699…`）e2e (1) failure：1 failed、312 passed（16.0 分，§9.4），别的六个作业 success，e2e (2) 311 passed（12.7 分），web (1) 339 个文件 / 3856 条、web (2) 338 / 3560（合计 7416 = 分支 CI 1 的 7411 + 修复轮的 5 格）；第二次（`f939de55…`）与 main（`8308569d…`）七个作业都 success，e2e 313 + 311 passed = 624 = 619 + 5（第二次 12.4、13.4 分，main 12.2、18.1 分），web 同第一次。占期限：第一次 server 作业 665 / 773 / 630 秒（44.3% / 51.5% / 42.0%），bootstrap 25.6% / 58.5% / 47.5%，web 468 / 434 秒（31.2% / 28.9%），e2e 1086 / 893 秒（51.7% / 42.5%）；第二次 server 688 / 829 / 751 秒（45.9% / 55.3% / 50.1%），bootstrap 26.0% / 64.1% / 56.2%，web 663 / 617 秒（44.2% / 41.1%），e2e 859 / 931 秒（40.9% / 44.3%）；main server 672 / 651 / 622 秒（44.8% / 43.4% / 41.5%），bootstrap 26.0% / 50.0% / 46.9%，web 477 / 505 秒（31.8% / 33.7%），e2e 857 / 1209 秒（40.8% / 57.6%）。都在八成之下；P4 的五次 CI 里作业最高是 main 的 e2e (2) 57.6%，bootstrap 最高仍是分支 CI 1 第 1 路的 65.1%。

快核九项、`L/extra-pages.sh` 与 `m8-pages` 三个引擎在检查点 1（主控），见上表。

## 6. 新测试的落路与余量

**web 的单测**：web 应用的测试文件 665 → 677（新 13 个、删 1 个，`git diff --name-status`；T8 的 `t8-vitest-files` 676，之后修复加 `delete-webhook-modal.test.tsx`）。vitest 的 `--shard` 按文件路径的 sha1 切：T8 时片 1 新 10 个（T4–T6 的 8 个与 T8 的两个）、片 2 新 2 个（`create-webhook-modal.test.tsx`、`regenerate-secret-modal.test.tsx`），5 个旧文件由片 1 换到片 2，片 2 去 `api-request-url.test.ts`（`t8-vitest-shard-lists-2`，名单 `L/t8-web-shard1.txt`、`-shard2.txt`）；修复加的 `delete-webhook-modal.test.tsx` 在分支 CI 1 落 web (2)，T8 时换到片 2 的 `use-detail-scope.test.tsx` 回到 web (1)（§5 的“核”）；分支 CI 1 的 Unit 一步 413 / 448 秒，在六个样本之内。本机 `make test-web`：`t3-test-web` 108.8 秒，T4–T8 的 101.9、98.2、97.8、99.4、97.1 秒，`mid-test-web` 98.5 秒，修复的 `t9-fix-test-web` 97.4 秒——新测试的几秒淹在本机的漂移里，增量取 0（mid，PR:320）。

**e2e**：新故事 8 条（`t10-shard1-list`、`-shard2-list`，与 CI 的 `make e2e E2E_SHARD=k/2` 同式）：K10 (page) 两条落 e2e (1)（与 K10 (API)、K11 同片），K12 (page) 的两个文件都落 e2e (2)。增量（`L/t10-e2e-increment.py`，`t3-e2e.json` 对 `t10-e2e.json` 每条之差）：e2e (1) 新 2 条 5.0 秒（3.4 + 1.7）、其余之差 −48.4 秒；e2e (2) 新 6 条 18.8 秒（7.0、4.8、2.2、1.9、1.9、1.0）、其余之差 −68.1 秒；JSON 的每条时长不含 worker 一级的夹具，新文件不另起 worker，本机整套的墙钟 290.7 → 281.2 秒，没有涨。T11 的五处等编辑器几乎为 0。

**余量**（spec §2.12 的算法：P3b 与 H20 修复的六次 CI 都在 20261129.29.1，最快的样本 × 倍数（web 1.7，e2e 1.27–1.30）加增量 × 同一倍数；另以最慢的样本为底加增量；web 期限 25 分钟、e2e 35 分钟，八成即停下报告；`L/p4-margin.py`）：

| 算法与收据 | web (1) | web (2) | e2e (1) | e2e (2) |
|---|---|---|---|---|
| T3 干跑（`t3-margin-dry`，增量 0） | 680 秒（45.3%）；最慢 674（44.9%） | 704（46.9%）；614（40.9%） | 1102–1128（52.5–53.7%）；1202（57.2%） | 1165–1192（55.5–56.8%）；1227（58.4%） |
| spec 起草的估（`t3-margin-spec`：web +100 秒、e2e 每片 +187 秒，都取上界） | 780（52.0%）；774（51.6%） | 804（53.6%）；714（47.6%） | 1289–1315（61.4–62.6%）；1389（66.1%） | 1352–1379（64.4–65.7%）；1414（67.3%） |
| mid（`mid-margin-2`，web 增量 0、e2e 还没有新故事） | 同 T3 干跑 | 同 T3 干跑 | 同 T3 干跑 | 同 T3 干跑 |
| T10 当场（`t10-margin`：`--web 0 --e2e 5.0,18.8`） | 680（45.3%）；674（44.9%） | 704（46.9%）；614（40.9%） | 1109–1135（52.8–54.0%）；1202 + 6.5 = 1208（57.5%） | 1189–1217（56.6–57.9%）；1227 + 24.4 = 1251（59.6%） |
| T12（`t12-margin`：主控以同 `t10-margin` 的 `--web 0 --e2e 5.0,18.8` 重跑） | 680（45.3%）；674（44.9%） | 704（46.9%）；614（40.9%） | 1109–1135（52.8–54.0%）；1208（57.5%） | 1189–1217（56.6–57.9%）；1251（59.6%） |
| T12 以 CI 的新故事（`t12-margin-ci`：`--web 0 --e2e 8.1,33.5`，即分支 CI 1 上新故事的秒数再 × 1.30，偏保守） | 680（45.3%）；674（44.9%） | 704（46.9%）；614（40.9%） | 1113–1139（53.0–54.2%）；1213（57.7%） | 1208–1236（57.5–58.8%）；1271（60.5%） |
| 分支 CI 1 实测（48441204242） | 539（35.9%） | 472（31.5%） | 1148（54.7%） | 964（45.9%） |

- 都在八成之下，分支 CI 1 的实测在各估计之下。spec §2.12 起草时以上界估的 e2e 66.1% / 67.3%（每条 20 秒、两份新文件落同一片）在实测之上：K12 本机每条 1.0–7.0 秒，K10 与 K12 分落两片。
- server 三路本段不动 Go，照旧（检查点 0 的本机 bootstrap 276.448 / 462.140 / 526.924 秒；分支 CI 1 的三路 bootstrap 343.318 / 781.344 / 661.325 秒、作业 831 / 849 / 727 秒，§5）。

**e2e 余量给负责人的证据**（spec §7 第 1 条；负责人 2026-12-05 定“e2e 的余量在 P4 之后由负责人决定”，主控在 P4 收尾时以这些证据与选项问）：

- **P2d 那一次**：P2d 的分支 CI 2 的 e2e (2) 1923 秒，35 分钟的 91.6%——装浏览器一步（`pnpm exec playwright install --with-deps --only-shell chromium firefox`）736 秒，apt 从 azure.archive.ubuntu.com 下 49.2 MB 用 11 分 54 秒（68.9 kB/s），同一次的 e2e (1) 这一步 84 秒、P2c 三次 25–36 秒；测试本身 17.9 分钟（P2d 阶段记录 §5、§7 第 10 条）。负责人 2026-12-03 在 `D` §15 C4 选了“Playwright 的系统依赖维持在线安装，35 分钟吸收得了，再超时照环境原因只重跑一次”；P2d 的 91.6% 是 C4 之后第一次越过八成。
- **P3b 与 H20 修复的六次**（都在 20261129.29.1）：e2e (1) 作业 868–1202 秒（1202 是 main CI 红的那一次，含一条失败的重试；绿的最慢 1179），e2e (2) 917–1227 秒（1227 是 P3b 的分支 CI 2，E2E 一步 1095 秒，整体同比放慢，是 runner）；装浏览器一步 23–121 秒，Build 33–55 秒，E2E 731–1095 秒。
- **P4 的实测**：本机新故事 e2e (1) +5.0、e2e (2) +18.8 秒，墙钟没有涨；`t10-margin` 至多 59.6%（e2e (2) 以最慢为底）；分支 CI 1（20261129.29.1）：e2e (1) 作业 1148 秒（54.7%：装浏览器 28、Build 53、E2E 1016），e2e (2) 964 秒（45.9%：48、33、831）；CI 上新故事 e2e (1) 8.1、e2e (2) 33.5 秒，以它再算（`t12-margin-ci`）至多 60.5%；以分支 CI 1 的实测，装浏览器一步若像 P2d 那次用 736 秒，e2e (1) 成 1148 − 28 + 736 = 1856 秒、越过八成，e2e (2) 成 964 − 48 + 736 = 1652 秒、差 28 秒到八成；分支 CI 2 与最终分支 CI 由主控补。
- **选项**（spec §7 第 1 条，起草人的列举；除 (e) 都是作业结构或期限的改动，由负责人定、主控在之后的段做）：(a) 缓存浏览器与下载的系统包（`actions/cache` 存 `~/.cache/ms-playwright` 与 apt 的 `.deb`）——命中时省下包的下载，但 `apt-get update` 的索引仍从同一个镜像取，首次与失效时照旧慢，重开 C4；(b) 在 Playwright 官方的容器镜像里跑 e2e（按摘要固定）——不再装依赖，多一个要更新的镜像、e2e 的环境整个换掉，重开 C4；(c) e2e 分三片——每片少约三分之一，对装依赖慢那种没有帮助；(d) 期限由 35 分钟提到 45 分钟——吸收一次 700 秒级的慢镜像，不改步骤；(e) 维持（C4：环境原因只重跑一次）；(f) 只给装浏览器一步设步级的期限（如 10 分钟），超时即重试一次或换一个 apt 镜像——直接对准 P2d 那一种慢，代价最小。起草人的倾向：P4 的实测仍在七成之下时取 (e)，再撞一次装依赖慢到越线时取 (f)（主控问时以“推荐”标出）。

## 7. 交给 P5–P8 与收尾

1. **五行交接与 M7-M8-11.5 的处理结果**（T12 写进四份交接）：
   - M1-1（`H1`“死成员和死 prop”的“处理结果（M8/P4）”）：前 6 行全消失；之后的 8 行（M8）与 12 行（`domains.mjs` 归 `shared`）都在 P4 新写的文件里、逐行判为误报，写在 §4.6——关闭条件在 P4 时满足，M8 之后的段再改这一领域时收尾之前重核。另在 `H1` 的 oxlint 一节写了“谁改谁清”的一段（P4 改到的文件 0 条，上限 14 → 12；本节继续）。
   - M2-6（`H2` §6）：本节关闭（接线一格与两个 `-shared-store`、`t7-m2-6`、`t7-session-keys` 与 `t12-session-keys`、`swr` 限制的六项）。
   - M3-02（`H3` §1 的“页面”“地址的输入框”两条）：两条关闭；连同 P2c 关的“事件”，§1 的关闭条件（`copy-hook` 没有例外，`workspace-address-route` 含 Webhook 的页面）都满足，§1 关闭。
   - M3-07*（`H3` §2 的 key 一条）：Webhook 一半关闭，全应用的核对照 `D` §11.3 进 v0 之后。
   - M3-21*（`H3` §4 的“弹窗的名字”）：Webhook 一半关闭，命令面板与全应用弹窗的可及名进 v0 之后。
   - M7-M8-11.5（`H7`）：P4 的本机与 `t10-margin` 的数、分支 CI 1 的 e2e 54.7% / 45.9% 与 `t12-margin-ci`；负责人的决定由主控在收尾时问、之后补一句。另在 `H7` 的 M7-M8-20 的 Firefox scroll-linked 一行下补了 T9 的探针证据（补证据、不关闭）。
2. **段间交来的各条的去处**：见 §2 的表末（P1b §7 第 4–6 条、P2b §7 第 14–15 条、P2c §7 第 3 条、P2d §7 第 2、10 条、P3a §7 第 3 条、P3b §7 第 2 条都在本段做了；P2c §7 第 10 条交 P8）。
3. **给 P5**：收集箱的“整个地址”守卫只在两处（`inbox/address.ts` 的 `drawnIsTheWindows`，`root.tsx` 选第一行与 `landing.ts` 的 `leave`，R9）；P5 的自动保存竞态（M7-M8-19）若碰到收集箱的 replace，照它。Webhook 的删除框以窗口此刻的地址（`onItsPage()`）判要不要 replace，同一个道理。
   - **整审 M1 与 M2 的余下（交 P5，主控的 Ruling，PR:438、476）**：数据路由下，链接到有 loader 或还没加载的 lazy 模块的路由时，导航在途的那段里窗口与画出的都还是旧地址（react-router 8.3.0 只在 `completeNavigation` 里写窗口）——`drawnIsTheWindows` 照过，页面自己的 replace（收集箱选第一行、`leave`，删除之后回列表）打断用户的导航，用户落在第一行或列表上，而不是他点的地方（看时机，源码读出、没有复现）。另：守卫拦下之后，同一条目以同一动作再画（POP → POP）时 `useLocation()` 的对象相同（`<Router>` 按 pathname、search、hash、state、key、navigationType 记住它），选第一行的 effect 不再跑，列表有行而无选中，直到别的东西变（修复轮的 M2 盖住了 PUSH/REPLACE 之后以 POP 再画的那一半）。修法：守卫另要 `useNavigation().state === "idle"`（回到 idle 也盖住 POP → POP）（不成立：`loading` 与完成可能同批画出，限定复审 F1；P5 spec §2.11 改读路由此刻的状态），测试挪到数据路由上（`useNavigation` 在非数据路由里抛，收集箱与 Webhook 详情约十个测试文件）。本段只把 `address.ts`、`landing.ts`、`root.tsx`、`delete-webhook-modal.tsx` 里“链接先改窗口”的说明改实（修复轮 `dff103f1`、`cb63cf05`）。
4. **给 P6**（对等）：K12 只有页面版，它的接口一面是 K1、K7 的 Go 组合测试与 K2、K4、K5 的 API 故事；K10 两版都有（K10 (API) 与 K10 (page)），数据库断言在各自的文件里，P6 判配对时可把 K10 的两份抽进 `E/fixtures/assert/`（本段不抽）。
5. **给 P7c**（全应用的第三方核验）：本段的页面没有第三方请求（K10、K12 (page) 的每条以 `requestsElsewhere` 为空收尾，CSP 违规 0）。
6. **给 P8**：H5 (page) 的归档慢（P2c §7 第 10 条，本段没碰 M7 的页面）；e2e 余量若负责人定了改作业结构，P8 的余量验收照新的结构；§6 的 web 与 e2e 实测作 P8 第一次余量验收的对照。`domains.mjs` 的 M8 一式不认 `web-hooks/` 目录（§4.6），发布前清 `--rows shared` 时其中 12 行是 P4 的误报，已逐行写明。
7. **v0 之后**（`D:437` 的清单）：按凭据种类筛调用日志（R6）；Webhook 的重投（`D:183`）；全应用弹窗的可及名与 key 的核对（M3-07、M3-21 的余项）。
8. **CI**：分支 CI 1 七个作业都在八成之下（最高是第 1 路的 bootstrap 65.1%，作业里 server (1) 56.6%、e2e (1) 54.7%），与 P3b、H20 修复的分支 CI 1 的差都在 runner 的漂移之内（§5 的“判别”）；CI 上新故事比本机慢 1.6–1.8 倍，余量以它再算至多 60.5%（§6）。本段不动 CI 的预算、期限与作业结构。
9. **交整分支审查**（不改文档，请整审看；plan 的“之后”第 1 条另列的重点照旧）：
   - “调用者是不是这个 Webhook 的所有者”写在三处：`detail/webhook-owner.tsx` 的 `useOwnsWebhook`（为 knip 不导出）、`detail/ping-button.tsx` 与 `deliveries/deliveries-list.tsx` 各一句 `webhook.owner_id === user?.id`（T6 的 Ruling，主控收时交整审）。
   - `followed`（下一页接在已有的之后、按 id 去重）在 `webhooks.store.ts` 与 `api-call.store.ts` 各一份、同形（T8 的 Ruling），要不要收进 `core/lib/reconciled.ts`。
   - plan 的“之后”第 1 条：对着 `V` §7.7 逐条核两个 store（键、副本、写的顺序、被超过的读、换代、按权限取数），对着 `D:155` 核接管的前后与列表开关，对着 `D:139` 核密钥在页面与 store 的生命周期（弹窗面板里的组件状态、`followInSession` 与打开期、只有“关闭”能关、浏览器的存储），对着 `V:646` 核单个 Webhook 只认地址的工作区（R10，连同修复之后的 `deletedHere`），对着锁文件核删掉的包、override 与 21 行可选标，与 `drawnIsTheWindows` 在 React Router 的过渡里是否恒成立（数据路由的 push 在途时窗口仍是旧地址，`H` 观察 1 其一）；删除框的 `onItsPage()` 同样按窗口此刻的地址判。
   - 整审的结论（§9）：前两条都在修复轮收成一处（M4 `ownedBy`、M5 `followedPage`，后者连 notification 与 intake 两份旧的一起）。
   - 超过 400 行的测试文件：`g15-module-list-page.spec.ts` 404（T11，主控接受；此后改它须先拆）、`i14-drafts.spec.ts` 486（净 0）、`k11-api-docs.spec.ts` 恰 400；`webhooks.store.test.ts` 345、`root.store.test.ts` 383 在线下。根的 `.oxlintrc.json` 414 行（JSON 的名单，主控接受）。
10. **告知负责人**（spec §7 的起草人与主控的裁定，预检核过）：
    - **列表上的 Webhook 开关对非所有者先确认**（R1，在 `D:155` 的授权之内，re-113 o3；主控的 Ruling ③）：确认框（“Take this webhook over?”）写明之后他成为所有者、按他看得到的项目投递、之前的投递记录他看不到；所有者的开关直接发；详情页对非所有者一直显示同一段说明，写成功之后再说一次。**更省的另一种**：列表只显示状态、开关只在详情页（那里一直有接管一段）；负责人若取它，去掉 `webhooks-list-item.tsx` 的 `WebhookActiveSwitch askFirst` 与确认框即可（`takeover.test.tsx` 的列表开关一格、K12 第 2 条的列表一段与 `t5-mut-list-switch-direct`、`t9-mut-list-switch-direct` 随之去掉）。
    - **调用日志页按令牌筛，不按“会话 / 令牌”筛**（R6）：每行写明凭据；要“只看令牌的写”需要给接口加参数，进 v0 之后的清单。撤销了的令牌不在筛的选项里，它的行在“全部”里、写“已撤销的令牌”。页面写明网页自己的写照记（负责人 2026-12-08）。
    - **删掉 axios 时一并删了 Plane 带来的两个 override**（`follow-redirects`、`form-data`，R4）：它们只钉 axios 带进的包。锁文件另多了 21 行 `optional: true`（pnpm 照新的依赖图重算，没有版本移动、没有新包；主控接受，§4.6）。
    - **加一条 `old-api-client` 关键词规则**（R5）：设计只点名 `old-webhook-urls`；新规则挡 `APIService`、带引号的 `axios`、两个地址函数与裸的 `XMLHttpRequest` 回来。
    - **Firefox 的 scroll-linked 警告**：K12 的两个文件以视口避开（1280×1080、1280×1440），`expectQuietConsole` 不放宽；M7 交来的那一行照旧开着。
    - **CI 的余量**：`t10-margin` web 至多 46.9%、e2e 至多 59.6%（以 CI 上新故事的秒数再算 60.5%）；分支 CI 1 实测 web 35.9% / 31.5%、e2e 54.7% / 45.9%、server 作业至多 56.6%、bootstrap 至多 65.1%；本段不动 CI 的预算、期限与作业结构。
11. **给负责人的问题**（spec §7 第 1 条，主控在收尾时问）：e2e 两片的余量与装浏览器一步——证据与选项在 §6。
12. **有条件才要负责人**（spec §7）：锁文件不是纯删，但只是可选标、没有版本移动——条件（版本的变动）没有触发，不问（§4.6）；页面要的东西契约里都有（T6、T8 开工时核过）；没有新的依赖（图标取 propel 已有的 `HistoryOutline`）；e2e 没有因本段的产品红——T9 查出的删除之后的毛病在 T5 的修复里修了、I14 是故事自己的竞态；本段的分支 CI 1 没有作业越过八成（§5）。

## 8. 文档

- **T1**：`SRb` 的状态行、`:8`、§1 的 F7 一行（`abae1d95`、2 个文件 +25 −14）与全 SHA 一段、§2 的 T12 一行与 §8 的 T12 一条（`e43f7e17`）、§4.8 的 397 行与 `:226`、§5 的四行（最终分支 CI 48324372680、main CI 48331743546（红）、H20 修复的分支 CI 48347915751、main CI 48354918600）、“出处”一句、“映像”一条、“占期限”一句与“判别”里 e2e (2) 的逐个比（305 个、1715 → 2062 秒、1.20 倍、54 个、中位数 1.20、四分位 1.14 / 1.27，次要 1）、§6 的 14 个、§7 第 8 条（同上，另补最终分支 CI 没有过八成）、§8 修复轮一条的 leader 半句（观察 2）、§9 的引言、第 2 条的 F7 两处 SHA 与 `fx-make-scope` 是反着的核（观察 4）、第 3–7 条（限定复审、终检与最终分支 CI、合并、main CI 的红与 H20 修复、归档）；README `:211` 的 leader 一句（观察 2）；P3b spec 的状态行与 §4 的 A1–A12 勾选、各带出处（条文一字不变，`t1-pb-labels`）、`:3`、`:14`、`:53`、`:66` 两处、`:332` 的 leader 半句；P3b plan 的抬头（步骤不勾）与 `:47` 的 leader 半句；设计 `:522`（行内改，771 行不变，`t1-design-lines`）；`E/stories/apidocs/k11-api-docs.spec.ts` 的 `leftOut` → `seen` 与消息（观察 3，断言不变，`t1-k11`）；`tools/keywords.json` 的 phase `M8/P3` → `M8/P4`；本记录的骨架与 §4.1——这些在 T1 的提交（SHA 由 T12 写进 §1）。数都由 `t1-pb-numbers` 从 `A`、`H` 的原件重算（`A` 的 18 张 `fin-*` 收据，三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`fin-build-e2e` 的 611 passed、`fin-m8-pages` 与 `-webkit`，`A` 的 `ci-fin/`、`ci-main/` 与 `H` 的 `ci-ci1/`、`ci-main/` 的 `summary.txt`、`jobs.json` 与作业日志，两份复审的结论与 §4，两份 `progress.md` 的末行，两份清单），`summary.txt` 以 `L/ci-summary.py` 重算相同（`t1-ci-summary-pb-fin`、`-pb-main`、`-h20-ci1`、`-h20-main`），e2e (2) 的逐个比以限定复审的探针重算（`t1-e2e2`），合并的事实 `t1-merge-facts`，新顶层测试 `t1-new-tests`，档案 `t1-pb-verify`（2873 个文件、2913 个成员）与 `t1-h20-verify`（1403 个文件、2259 个成员）；与 spec §2.1、`PR` 的起草核对逐个相同，没有不符。检查：`t1-doc-links`、`t1-keywords`、`t1-design-lines`、`t1-lint-e2e`。
- **T2–T11**：代码与测试的说明随各自的提交（M8 P4 spec 的引文）；`docs/` 没有改。
- **T12**（本提交，11 个文件）：
  - `README.md`（237 → 239 行）：“前端”在“接口文档（M8/P3b）”之后加“Webhook（M8/P4）”（`:84`：谁看得见、列表到投递记录、只发改了的字段、密钥只显示一次与复制、不下载 CSV、只有“关闭”能关、接管的说明与列表开关的确认、只认地址里的工作区）与“接口调用日志（M8/P4）”（`:85`：个人设置“开发者”下、记什么、可按令牌筛、不记内容、30 天、约一秒）两条。
  - `docs/v0/frontend-changes.md`（414 → 415 行）：§1 的“已删除（M5/P7b）”一行补 M8/P4 删 `api-request-url.ts`、`APIService` 与 `axios`（`:18`）；§3.1 的“Webhook 设置、接口调用日志 | M8 | 计划中”改为已完成（`:207`，各 Task 的提交、数据层与页面的文件、删去的、与 Plane 的差）；另加“删除 web 的 `APIService`、`api-request-url` 与 `axios`”一行（`:208`）。
  - `docs/v0/plane-diff.md`（747 → 748 行）：四·行为在“Webhook 的管理（M8/P2b）”之后加“Webhook 与调用日志的页面（M8/P4）”（`:457`）。Plane 一侧照 v1.4.2 的源码写（`plane/` 只读）：“全部 / 逐个”（`form/event-types.tsx:18-23`）、接口只在建与换密钥时给 `secret_key`（`serializers/webhook.py:59-78`）而网页把它留在 store 的 `webhookSecretKey`、建与换密钥都自动下载含密钥的 CSV、详情页换密钥之后以“看密钥”的开关再显示、回到列表页才清，列表开关发 store 的值取反、没有投递记录与调用日志的页——spec §6 的“详情页可再显示密钥（`webhook.secret_key` 明文存）”照源码写实为“换密钥之后在 store 里留着、可再显示”。
  - 四份交接：`H1`（77 → 79 行）“死成员和死 prop”的处理结果（`:23`）与 oxlint 一节“谁改谁清”的一段（`:45`）；`H2` §6（58 → 59 行，`:57`，本节关闭）；`H3`（66 → 70 行）§1 的“页面”（`:18`）与“地址的输入框”（`:20`，§1 关闭）、§2 的 key 一条（`:32`）、§4 的“弹窗的名字”（`:59`）；`H7`（442 → 445 行）M7-M8-11 的 11.5（`:242`）与 M7-M8-20 的 scroll-linked 一行下的补证据（`:355`）。
  - 设计 `D`：`:293` 行内改实（`workspace-address-route` 照实 8 个文件、`old-api-client`），`:523` 本段的进度；771 行不变（`t12-design-lines`）。
  - **spec 与 plan 改实**（主控的派单，每处出自台账里的主控 Ruling；条文的处置与验收的性质不变）。spec 305 → 306 行，plan 272 → 274 行；两份的状态行各加一句指向本节（spec `:3`、plan `:3`）：
    1. `\b` 的三条 grep（PR:135）：spec §2.3 `:69` 的 `t3-old-client`、plan T5 Step 2 `:169` 的 `t5-readers`、T7 Step 1 `:195` 的 `t7-readers` 由 `-E` 改 `-P`（照 T3、T5、T7 实跑的式子），各写明 Apple git 2.50.1 的 `-E` 里 `\b` 不配。
    2. `WS` 一项的 `swr` 限制由 T4 挪到 T5（PR:169）：spec §2.4 `:85`、`:101`，§2.5 的变异 `:117`（加 `t5-mut-raw-swr-ws`），§2.12 的 `oxlint-scope` `:198` 与回归表 `:228`；plan 的 Global Constraints `:32`、Review Focus 1 `:38`、“性质与变异”`:60`、`:84`，T4 的 Files `:144`、Step 2 `:152`、Step 4 `:154`，T5 的 Files `:159`（39 → 40 个：加根的 `.oxlintrc.json`，`WH/index.ts` 由改变为删，PR:180）与 Step 4 `:171`，T8 Step 5 `:215`，“超限时的拆法” `:274`。
    3. 加的变异（PR:67、225、333）：`t5-mut-forbidden-error` 与 T5 的修复的 `t9-fix-mut-null`、`-address`、`-session` 进 spec §2.5 的变异 `:117`，`t6-mut-deliveries-ungated` 进 §2.6 的变异 `:128`；plan 的 Review Focus 5、6 `:42-43`、“性质与变异”的单个 Webhook 一行 `:71`、新加的删除之后一行 `:72`、投递记录的门一行 `:76`，T5 Step 4 `:171`。
    4. T5 的修复（PR:333）：spec §2.5 的 `use-route-webhook` 一段 `:105`（在这里删掉的即“找不到”）、删除一条 `:114`（不系在弹窗挂着上，只看窗口此刻的地址）与单测一条 `:116`（`delete-webhook-modal.test.tsx` 三格）；plan T9 的 Files `:224-225`。
    5. I14 进回归表（PR:99）：spec §2.12 的总表加一行 `:232`；plan 的“回归的边界” `:31` 同补。
    6. 锁文件（PR:262）：spec §2.7 的依赖一条 `:134`（“实施的结果”）、§2.12 的 `lock-scope` `:197`、R4 `:240`、A7 `:256`、§7 的有条件一问 `:304`；plan 的 Global Constraints `:32`、Review Focus 7 `:44`、T7 Step 3 `:197`（`t7-lock-pure` 的 exit 1、`t7-lock-added`、`-pure-2`、`-control`）与 Step 5 `:199`（提交的标题照实改了括号）。
    7. `e2e-scope` 的名单（PR:416）：spec §2.12 `:192` 改为 10 行（新 3：K12 拆成两份与 K10；改 7：K11、I14 与 T11 的五个）；回归表的 e2e 一行 `:230`（K12 两个文件、619 照 `L/t10-default-total.txt`）。
    8. spec §7 第 1 条的“P4 的实测”一句 `:282` 加指向本记录 §6（本机的新故事与 `t10-margin`；分支 CI 2 与最终分支 CI 由主控补）；plan T12 的 Files `:257` 写明实施 11 个文件。
  - 本记录：状态行、抬头的文档与基线两条、§1–§8（100 → 426 行，§9 照旧）。
  - 检查：填 CI 1 之前 `t12-design-lines`（771）、`t12-doc-links`、`t12-keywords`、`t12-tables-3`（表格的列数）、`t12-diff-check-2`（行尾空白）；填了之后 `t12-design-lines-2`、`t12-doc-links-2`、`t12-keywords-2`、`t12-tables-4`、`t12-diff-check-3`；核数的收据 `t12-cells`、`t12-session-keys`、`t12-typegen`、`t12-dead`、`t12-dead-m8`、`t12-dead-new`、`t12-margin-ci`（收据与结果见台账 PR:419 起；`t12-tables-2` 与 `t12-diff-check` 作废，zsh 没有把路径分词）。

## 9. 审查与集成

整分支审查与修复轮（9.1、9.2）由本段写；限定复审之后本段不再提交修复（主控的 Ruling，PR:479），限定复审、终检与最终分支 CI（含最终分支 CI 第一次红之后编辑器等待的两个提交）、合并、main CI 与归档（9.3–9.5）由 P5 的 T1 照归档台账回填（2026-12-10），连同设计 §14 的 P4 一行与负责人对 e2e 余量的决定（本节末）。数由 P5 台账的 `t1-p4-numbers` 从归档的原件读出（22 张 `fin-*` 收据，三路的日志与各作业日志的 bootstrap 以 `/usr/bin/grep -H` 逐个文件读，`fin-*` 的 e2e 日志与 JSON，`L/ci-fin/`、`ci-fin2/`、`ci-main/` 的 `jobs.json`、作业日志与 `summary.txt`，`L/review-limited.md`，`PR` 的末行，归档的清单，合并的 git 事实）。

### 9.1 整分支审查

- **谁、什么**：Opus（2026-12-11 05:00 之前，负责人 2026-12-09），只读，`7ca1fae2..77c6bbf8`（检查点 1 的 HEAD，故不另跑 `rv-gate`），与检查点 1 并行；原文 `L/review-whole-branch.md`（PR:437–438）。清单是 plan 的 Review Focus 十条、“性质与变异”与 plan“之后”第 1 条的各项，另交它 §7 第 9 条的两处重复与收集箱守卫在数据路由过渡里的成立。
- **结论**：可以合并；Critical 0、Important 0、Minor 6。两个 store 对 `V` §7.7 逐条成立（键是 id、显示最后回答的副本、写一个接一个、被超过的读不写、换代之后旧的不发不写、按权限取数、两处写把密钥解构出去）；接管的前后（`D:155`）四点成立、都有格钉住；密钥的生命周期（`D:139`）成立，含换密钥——另记一个观察：每次打开的 `phase` 在产品里走不到（回答在途时什么都关不了弹窗、卸下已丢掉状态），所以去掉它的变异杀不死，spec 要它所以留着；R10 四个原因一样的“找不到”、在失败分支之前，投递页“找到”之前不取；锁文件加的恰是 `L/t7-lock-added.txt` 的 21 行、没有版本行；`e2e/fixtures` 未改，除 K12 的两个视口（已接受）没有放宽。
- **六条 Minor 与主控的 Ruling**（PR:438）：
  - **M1** 收集箱的守卫看不见数据路由在途的导航（与删除之后的回列表同族）——交 P5（§7 第 3 条：正修要 `useNavigation`，十个左右的测试文件挪到数据路由，H20 一族、spec 已交 P5）；本段把四处“链接先改窗口”的说明改实。
  - **M2** 守卫拦下之后选第一行的 effect 可能不再跑——本段修（依赖 `useLocation()` 的对象）；修复轮查明对象按六个字段记住、POP → POP 时相同，余下的一半随 M1 交 P5（PR:476 ①）。
  - **M3** 删除之后：离开了页面时拒绝不提示；地址带尾斜杠时不提示、不回列表——本段修。
  - **M4** “是不是所有者”写了四处——本段收成一处。
  - **M5** `followed` 四份（P4 两份、notification 与 intake 两份旧的；`V` §7.7 只许一份实现）——本段收进 `core/lib/reconciled.ts`。
  - **M6** spec 要的两句（地址框的提示、投递记录的说明）没有测试——本段加。

### 9.2 修复轮

六个提交，17 个文件都在 `web/`（PR:443–476）：

| 条 | 提交 | 改了什么 | RED（旧代码上） | 变异 |
|---|---|---|---|---|
| M3 | `efb15ac3` | `delete-webhook-modal.tsx`：拒绝的提示不以地址为条件（`failed: toastRefusal`，仍经 `followInSession`）；`onItsPage` 去掉尾斜杠再比；成功的提示与 replace 仍守地址 | `fx-red-m3`：`PAGE/` 上删除成功而提示为空；推到列表之后 nerve 答 503 而提示为空 | `fx-mut-refusal-guarded`、`fx-mut-slash` 各在自己的格失败 |
| M2 | `cb63cf05` | `inbox/root.tsx`：守卫与依赖都用 `useLocation()` 的对象 | `fx-red-m2`：PUSH 到收集箱、Back 到一个挂起的路由元素（代替数据路由等模块或 loader）、列表回答被拦下、Forward——旧代码停在 `currentTab=open` 的 POP，不选第一行；连跑 5 次确定 | `fx-mut-first-deps`（去掉 `location`）由 `oxlint --deny-warnings` 的 exhaustive-deps 打死 |
| M1 | `dff103f1` | 只改说明：`address.ts`、`delete-webhook-modal.tsx`、`landing.ts`、`root.tsx` | — | — |
| M4 | `b5808f5f` | 新的纯函数 `web-hooks/owned-by.ts` 的 `ownedBy`；`useOwnsWebhook`、`useTakeoverNotice`、`ping-button.tsx`、`deliveries-list.tsx` 改用（从 `webhook-owner.tsx` 导出会把 store 的依赖带进测投递按钮的测试） | — | `fx-mut-owner-one`（反过来）：17 格失败，接管、测试投递、投递记录、换密钥、列表页都在内 |
| M5 | `4d9814ea` | `core/lib/reconciled.ts` 的 `followedPage`（`{ ...next, data: merged }`，展开保住 intake 的 `total`）；四个 store 只改 merge 一句 | — | `fx-mut-followed`（顺序反了）：四个 store 的测试 9 格失败；`fx-mut-followed-dedupe`：intake 与 notification 各 1 格（帮手只一份，两格钉住四处） |
| M6 | `15b0cd1f` | `url-field.test.tsx` 与 `deliveries-list.test.tsx` 各一格 | — | `fx-mut-url-hint`、`fx-mut-deliveries-description` 各在新格失败 |

门禁：`fx-lint-web`（oxlint 12 = 上限）、`fx-knip`、`fx-test-web` exit 0（677 个文件、7416 条 = 7411 + 5 是实现者看到的，没有收据：`L/fx-test-web.log` 只有 turbo 的汇总，`PR:467`；限定复审 F3，P5 的 T1 改；最终分支 CI 的 web 两片 3856 + 3560 = 7416，§5）、`fx-build-web`、`fx-keywords` 都 exit 0；e2e：`m8-pages` 在 chromium 与 firefox 18 passed、webkit 单独 9 passed；`m7-pages` 的收集箱 `h8`–`h11`、`h20` 与通知页带分页的 `h5-notification-list-page`、`h20-notification-late-pages`（M5 碰了 notification 与 intake 的 store）chromium 与 firefox 86 passed、webkit 单独 42 passed 1 skipped（`h8-intake-close-page.spec.ts:97` 在 WebKit 上自己跳过，同 T2）；0 flaky。`L/t8-web-files.txt` 90 → 94 行（`owned-by.ts`、`reconciled.ts`、两个旧 store），`bash L/cp1-quick.sh fx` 九项都 exit 0。

### 9.3 限定复审

- **谁、什么**：没有参与修复轮的新审查者，Opus 5.5（2026-12-11 05:00 之前，负责人 2026-12-09），只读——没有跑构建、测试、lint 与 e2e，只用 git 的读命令、`cat`、`sed`、`grep`、`ls` 与 `python3 -I` 读收据；范围 `77c6bbf8..60c41699`，7 个提交（修复轮六个与主控回填本记录的 `60c41699`）、18 个文件 +194 −82（`--minimal`）；与终检并行（PR:478）。原文在台账的 `L/review-limited.md`。
- **结论**：修复都接受、可进终检；Critical 0、Important 0、Minor 3、观察 1，都关于说明或记录。各条照 Ruling 修了，两个 RED 有意义，M5 在四个 store 里行为不变，M1–M6 与本记录之外没有改动（17 个 `web/` 文件与本记录；`e2e/`、`tools/`、`server/`、`.oxlintrc.json`、锁文件与根的 `package.json` 都没碰）；`60c41699` 的 §5（分支 CI 2 对 `L/ci-ci2/` 的各步、百分数、对分支 CI 1 的三个差）与检查点 1 一行（32 张 `cp1-*` 收据）都对原件核过。
- **F1**（Minor，交接的准确）：§7 第 3 条交给 P5 的修法——守卫另要 `useNavigation().state === "idle"`——只在 `loading` 被画出来时盖得住 POP → POP。H20 那样 Back 到已加载的路由、只差画面时，`loading` 与完成是两次 `startTransition` 的更新、可能同批画出，画出的 `navigation` 前后都是 idle，`useLocation()` 的对象也相同，选第一行的 effect 仍不跑（源码读出、没有复现）。修法：写明这一点；P5 以数据路由加一格已加载路由的 POP → POP，挑一个守卫拦下的每次窗口变化都会变的信号。
- **F2**（Minor，说明的措辞）：`WEB/core/components/inbox/landing.ts:46-47` 的 “One still pending (a lazy module, a loader) is in neither” 把 Back 也算在内——在途的 Back 窗口已有、守卫看得见，在途而两处都没有的只是 push 与 replace；`WH/delete-webhook-modal.tsx:36-38` 的 “Not while a link of his is still pending …” 可以读成与代码相反的意思。
- **F3**（Minor，记录）：§9.2 把没有收据的计数记在 `fx-test-web` 名下（`L/fx-test-web.log` 只有 turbo 的汇总，`PR:467` 自己写“未记收据”；算术对：7411 = 分支 CI 1 的 3854 + 3557，再加 5 格）。
- **O1**（观察）：路由不分大小写地匹配（react-router 的 `compilePath` 以 `"i"` 建正则），`onItsPage`（`WH/delete-webhook-modal.tsx:51`）的字符串比较却分，在 `/acme/Settings/webhooks/<id>` 上删除成功时不提示、不回列表（修尾斜杠之前的同一症状；只有手打的地址到得了，修复轮之前就有）。
- **主控**（PR:479）：都照复审交 P5 的 T1（文档与说明的改正，F1 进 P5 的 spec），本段不再提交。P5 的 spec 把 F1 放进 §2.11（守卫读路由此刻的状态，先以两种路由配置的确定性格实证），F2 与 O1 放进 T2（§2.2），F3 与 §7 第 3 条那一句由 T1 改（§2.1，本记录 §9.2 末段与 §7 第 3 条）。

### 9.4 终检与最终分支 CI

- **终检**（主控，HEAD `60c41699`，2026-12-10T02:31:38Z 起，PR:480）：`final.sh fin` 九项门禁——`fin-gen-check` 6.1 秒、`fin-lint-go` 5.1、`fin-test-shard0` 419.5（bootstrap 286.778）、`fin-test-shard1` 465.0（459.019）、`fin-test-shard2` 536.5（530.163；224 + 300 + 351 = 875，名单 cksum 同 §5，18 个 CPU，顶层 220 过 4 跳、299 过 1 跳、347 过 4 跳，三路没有 `--- FAIL`）、`fin-lint-web` 3.4、`fin-knip` 2.6、`fin-test-web` 100.8、`fin-build-e2e` 284.5（619 passed，4.7 分）——与 `m8-pages` 的 `fin-m8-pages` 37.4（chromium 与 firefox 18 passed）、`fin-m8-pages-webkit` 38.9（webkit 单独 `--workers=2`，9 passed）；`extra-pages.sh fin 77c6bbf8`（修复轮碰了 T2 的 `root.tsx`、`address.ts` 与 `intake.store.ts`）：收集箱 `h8`–`h11`、`h20` 的 `fin-x-intake` 75.7（chromium 与 firefox 82 passed）、`fin-x-intake-webkit` 115.5（40 passed、1 skipped——`h8-intake-close-page.spec.ts:97` 在 WebKit 上自己跳过，同 T2），T11 的五个故事自检查点 1 未改、不跑；`cp1-quick.sh fin` 九项（`fin-default-list`、`-e2e-scope`、`-web-scope`、`-ci-scope`、`-server-scope`、`-keywords-scope`、`-lock-scope`、`-oxlint-scope`、`-old-client`）。22 张收据都 exit 0、`inputs_unchanged`、HEAD `60c41699`；bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读。
- **最终分支 CI 第一次**（48461827367 @ `60c41699` attempt 1，原件 `L/ci-fin/`，PR:481）：**红**——e2e (1) 1 failed、312 passed（16.0 分）：H20 (page) 收集箱键盘一条（`E/stories/collaboration/h20-intake-keys-pages.spec.ts:205`）在 `:227` 的 `sentHeld` 等 `POST /api/v0/intake-issues/<id>/triage` 5000 毫秒没有等到；别的六个作业绿（各步与占期限见 §5）。根因（主控读 CI 的 error-context 快照）：点 “Add to project” 时接受弹窗的描述编辑器还没挂上，`form-submission.ts:139` 的守卫拒绝保存、提示 “Editor is not ready to discard changes”——P1b §7 第 6 条同族（T11 修的那五处），这条故事是 M7/P5a 的（`4612b2ce`），本段没改它，也不在 P1b 交来的名单里；不是 P4 的产品回归。主控的 Ruling（PR:481）：不重跑了事，作为 T11 的补，凡提交带描述编辑器的表单而不是故意测“未就绪即拒”的，第一次提交之前等编辑器，过 400 行的文件净 0；改完三个引擎跑受影响的配置、重记 `L/t11-e2e-files.txt`、`cp1-quick`，再推最终分支 CI。
- **编辑器等待的补**（实现者，PR:482–497）：`41d18a6b`（`41d18a6b02e87b6f0d0a694acc7e839c9d4c6b17`，5 个文件 +23 −3）——`E/fixtures/intake-pages.ts` 加 `descriptionReady(modal)`（等议题弹窗的描述编辑器 `[id="editor-container-issue-modal-editor"] .tiptap[contenteditable="true"]` 可见，定位同 T11 与 i1），`h20-intake-keys`（CI 红的那处）、`h10-intake-accept` 三处、`h10-intake-embed`、`h20-intake-pages` 在点 “Add to project” 之前等它；普查 `E/stories` 全部，`f10`、`i14` 与别处已等、两处故意测拒绝的不动，`g15-module-list-page.spec.ts:386` 交主控。照过：默认配置四个文件 chromium 19 passed（含 s3 夹具 5），`h20-intake-keys` 以 `--repeat-each=5` 20 passed，`m7-pages` 导入 `intake-pages.ts` 的 16 个文件 chromium 与 firefox 100 passed、webkit 49 passed 1 skipped（同上），`m6-acceptance` 的 `h12-narrow-view-filters` 三个引擎，`make lint-web`；`L/t11-e2e-files.txt` 10 → 15 行，`cp1-quick.sh ew` 九项。
- **编辑器等待的补 2**（实现者，主控的 Ruling PR:497：此后改 `g15-module-list-page.spec.ts` 须先拆；PR:498–509）：`f939de55`（`f939de55ec0232570e6add6a1413ce56dceb35b2`，2 个文件 +132 −109）——第三条故事原样移进新文件 `E/stories/planning/g15-module-list-writes-page.spec.ts`（404 → 299 行，新文件 128 行），再在 Keep 的编辑弹窗点 Update 之前等编辑器（照 T11 的行内写法）。照过：`m6-pages` 两个文件 chromium 与 firefox 6 passed、webkit 3，默认配置两个文件 3 passed（加 s3 夹具 5），默认总数 619 不变，`make lint-web`；`L/t11-e2e-files.txt` 15 → 16 行，`cp1-quick.sh ew3` 九项（`ew2` 的 `default-list` 撞了先前的标签，作废）。
- **主控**（PR:509）：`60c41699` 之后只改了 `e2e/`（7 个文件 +155 −112：故事与 `intake-pages.ts` 多一个导出），受影响的故事都已三个引擎重跑——不另跑整套 `fin`，以最终分支 CI 为核。
- **最终分支 CI 第二次**（48470089973 @ `f939de55` attempt 1，原件 `L/ci-fin2/`，PR:510）：七个作业全绿（映像都是 20261129.29.1）：server (0) 688、(1) 829、(2) 751 秒，web (1) 663、(2) 617，e2e (1) 859、(2) 931；bootstrap 312.384 / 769.104 / 673.945 秒；e2e 313 passed（12.4 分）与 311 passed（13.4 分）；作业日志都没有 `--- FAIL`（各步与占期限见 §5）。

### 9.5 合并、main CI 与归档

- **合并**（主控，PR:510）：主目录 main 上 `git merge --no-ff codex/m8-p4`（`merge(M8/P4): 合入 P4 Webhook 与调用日志的页面（K12、K10 的页面一半）、删旧客户端与 axios`）= `8308569d`（`8308569d171e043eec91d1e7a3282aaba2399387`，父 `7ca1fae2`、`f939de55`，树与 `f939de55` 相同 `f9d279b6…`）；分支 `7ca1fae2..f939de55` 共 26 个提交、130 个文件 +8611 −2035（`--minimal`）；推送之后 `ls-remote` 核过，`origin/main` 即 `8308569d`。
- **main CI** 48473953391 @ `8308569d` attempt 1 七个作业全绿（原件 `L/ci-main/`，映像都是 20261129.29.1，PR:511）：server (0) 672、(1) 651、(2) 622 秒，web (1) 477、(2) 505，e2e (1) 857、(2) 1209；bootstrap 311.485 / 600.455 / 563.318 秒；e2e 313 passed（12.2 分）与 311 passed（18.1 分）；web 339 个文件 / 3856 条与 338 / 3560；作业日志都没有 `--- FAIL`。e2e (2) 1209 秒占 35 分钟的 57.6%，是 P4 五次 CI 里最重的作业（§5）。P4 完成。
- **归档**（主控，PR:511）：`archive.py create`、`verify` 到 `.superpowers/sdd/M8-P4-integration-20261210`（清单的 `head` 是 `f939de55`、成员 4764、`source_unchanged`）；P5 的 T1 再 `verify`（`t1-p4-verify`）：3824 个文件、4764 个成员，没有清单之外的路径。P4 的 worktree 与本地分支已删（`git worktree list` 里只有主目录与 P5 的，`*m8-p4*` 的本地与远端跟踪分支都没有）。主控记：`L/extra-pages.sh:24` 只按路径列 `g15-module-list-page`，拆出的 `g15-module-list-writes-page.spec.ts` 不在内；P5 的 `extra-pages.sh` 没有这一行（P5 不改规划的页面），它的版式一行在 P5 改 `issue-layouts/` 时按 `planning/` 目录跑 `m6-pages`，拆出的新文件在内。

**负责人 2026-12-10 对 e2e 余量的决定**（P4 spec §7 第 1 条，主控在 P4 收尾时以 §6 的证据与选项问）：取 (e) **维持 C4**——Playwright 的系统依赖维持在线安装，35 分钟的期限吸收得了，再超时照环境原因只重跑一次；不改 e2e 的作业结构与期限。P5 的 T1 在设计 §15 C4（`D:594`）行内加一句，`H7` 的 M7-M8-11.5 写处理结果、关闭。
