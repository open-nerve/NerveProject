# M8 / P2b：Webhook 的管理

> 状态：起草（2026-12-06），待预检。基线 main `43e2f6c1`（P2a 的合并，`43e2f6c11da50e2b29a5b35dd7e147ade1e7691f`，父 `4cb84640`、`2faee4f0`，树与分支头 `2faee4f0` 相同），main CI 47592263330 attempt 1 全绿。设计见 [M8 设计](../M8-design.md) §2 的 K1、K8、K9（`:32`、`:39`、`:40`）、§3.4（`:135-141`）、§3.5（`:143-149`）、§3.6（`:151-177`）、§3.9 的 `webhooks:` 根（`:200`）、§3.10（`:204-216`）、§4.1–§4.3（`:218-239`）、§5（`:241-256`）、§6.2–§6.4（`:267-287`）、§9（`:363`、`:369`、`:373`）、§12（`:443` 的段规、`:450` 的 P2b 一行、`:476`、`:486`）、§14（`:516`）与 §15 A、F（`:568-573`、`:618-622`）。P2a 交来的在它的阶段记录 [SRa](../reviews/P2a-events-review.md) §7（`:347-376`）、限定复审与主控的 Ruling（`PA/review-limited.md`、`PA/progress.md` 末尾）；起草时核过的事实与命令在 `PR` 的开头一节。

缩写：`D` = M8 设计；`HO8` = `docs/v0/M8-open-release/handoffs`；`BS` = `server/internal/bootstrap`；`MOD` = `server/internal/modules`；`WH` = `MOD/webhook`（本段新建）；`PF` = `server/internal/platform`；`MIG` = `server/migrations`；`R03` = `docs/v0/claude_to_gpt/03-rules-and-pitfalls.md`；`L` = 本段台账 `.superpowers/sdd/M8-P2b-webhook-management/`（不入库）；`PR` = `L/progress.md`；`SR` = 本段阶段记录 `docs/v0/M8-open-release/reviews/P2b-webhook-management-review.md`（T1 建）；`SRa` = P2a 阶段记录；`PA` = P2a 的归档台账 `/Users/xiaoruan/project/nerve-project/.superpowers/sdd/M8-P2a-integration-20261206/payload/worktree/.superpowers/sdd/M8-P2a-events/`。代码注释引本段写 “M8 P2b spec”（M7 也有 P2b，同号的节会被读错；一段说明里 M7、M8 的引文混排时，不带里程碑的条号也写全，SRa §7 第 9 条）。行号都是基线上的。

## 1. 目标与边界

P2b 是 M8 的第四个实现段、P2 的第二段（`D:450`）：建 `webhook` 模块的管理一半——`webhooks` 表、建列取改删与换密钥的接口、密钥的封存与 `secret_available`、地址的规则与规范化、固定拒绝表与 `webhook.allow_cidrs`（§15 F）、所有者与接管（§15 A）、权限矩阵、删工作区的连带与 60 天清理；并以第一个技术 Task 试 `webhooks:` 根（`D:200`）。投递、渲染、签名、记录、ping、重试与停用、`outbound` 的 POST、队列都在 P2c（`D:451`），P2b 不做。

| 设计的条目（`D:450`） | 本段的做法 | 节 / Task | 验证（`D:450`） |
|---|---|---|---|
| 第一个 Task 试 `webhooks:` 根 | 在台账里的契约副本上试 oapi-codegen、bodyshapegen、redocly（打包与 lint）、openapi-typescript、kin-openapi（`apitest` 的两种载入与 `Operations()`），不改入库的文件 | §2.2 / T2 | 结论与证据交 P2c、P3b（§5） |
| 表 | `00055_webhook_webhooks.sql`，`webhooks` 一张（`webhook_logs` 在 P2c，R2） | §2.7 / T7 | 迁移测试；约束与索引的名字；运行角色的授权 |
| 管理接口 | 六个操作：列、建、取、改、删、换密钥（ping、投递记录在 P2c） | §2.8–§2.10 / T8–T10 | K1 的接口与数据库（T10 的矩阵、T11 的组合测试） |
| 封存器与换密钥、`secret_available` | identity 的封存器（封、解、指纹），经 bootstrap 给 webhook；换密钥 | §2.5、§2.8 / T5、T8 | 封存的单测与变异；库里的密文以同一把密钥、同一个 id 解得开，换一个 id 解不开 |
| 地址的规则、规范化、固定拒绝表与 `allow_cidrs` | `PF/outbound` 的固定拒绝表、按实例的本机规则、`Admit`；配置 `webhook.allow_cidrs`；领域的规范化 | §2.3、§2.4、§2.6 / T3、T4、T6 | K9 的建与改时（T11）；各自的变异 |
| 所有者与接管 | 领域规则与用例：任何真改动与换密钥即接管，删除不接管 | §2.6、§2.8 / T6、T8 | 接管的负例与变异（`D:450`） |
| 权限矩阵 | `webhook.read`、`webhook.write`（`D:210-211`），矩阵行用工作区的列 | §2.6、§2.10 / T6、T10 | 规则表的单测、矩阵 |
| 删除图与 60 天清理 | 删工作区的订阅者在删除的事务里软删；`PF/purge` 一步；两处 37 → 38 | §2.7 / T7 | K8 的管理一半；删除守卫、清理目录、`TestPurgeScale` 与清理演练前后 |

交接行：无（附录 A 去处为 P2b 的 0 行，`D:430`）。另：T1 回填 P2a 留下的文档（§2.1，P2a 限定复审与主控的 Ruling，`PA/progress.md:368`）。

**P2b 不做**：
- 投递的一切（`D:451`）：外部目录与合并、`webhook_enqueue_deliveries`、渲染端口、判定表、签名与测试向量、`webhook.deliver`/`webhook.ping` 的 worker、重试与停用的计数、在途限流、总开关、`webhook_logs` 与投递记录接口、`cleanup.expire_logs`、`outbound` 的 POST、`platform/jobs` 的队列配置、`e2e/fixtures/webhook.ts` 里的本地接收端（本段在这个文件里只放建 Webhook 的帮手，R17）、写入基准；P2c 的配置键（`D:359` 里除 `webhook.allow_cidrs` 之外的 Webhook 与 `jobs.webhook_workers`）。
- 契约里的 `webhooks:` 根与负载形状（P2c 照 T2 的结论写）；文档页（P3b）。
- 网页的 Webhook 页面与 store（P4）。本段对 `web/` 只动三个文案文件与生成的 `schema.gen.ts`（R14），对 `e2e/` 只动夹具的两个文件（R17）。
- README 的部署与恢复（P7b）；总体设计、差异清单之外的文档同步（P8）。
- CI 的预算、期限与作业结构（要动的写成 §7 的问题）；`permission_matrix_test.go` 的拆分（M7-M8-08.3*，P3a，R10）。

**P2b 之前 main 的样子**（起草时照代码核过，`PR` 的开头一节）：
- 没有 `webhook` 模块、表与契约（`git grep -il webhook -- server api` 只有 `BS/event_subscribers_test.go:20` 的一句说明）；最新迁移 `00054`；`deleted_at` 的业务表 37 张，两处写死（`BS/purge_catalog_test.go:154-155`、`MIG/purge_indexes_test.go:40-41`）。
- `PF/outbound`（`client.go:19-191`、`policy.go:9-81`、`special_ranges.go`）：一个实例给链接预览；`allow` 命中即越过特殊地址段与本机接口地址（`policy.go:37-55`），没有固定拒绝表；`resolve` 把解析失败分到 `ErrTimeout`/`ErrUnreachable`（`client.go:168-188`、`errors.go:37-45`）；`outbound.allow_cidrs` 只许 test（`PF/config/validate.go:80-87`；`server/configs/config.test.yaml:51-53` 是 `[127.0.0.1/32]`）。
- identity 的密钥只经 `Keys.MAC(purpose)` 派出 MAC（`MOD/identity/keys.go:51-70`，`adapter/signing/mac.go:29-41`，HKDF info `nerve <purpose> mac v1`），没有加密的封存。
- 订阅者 13 个（`BS/event_subscribers_test.go:29-46`），`eventSubscribers` 收四个模块的 `Provided`（`BS/events.go:166-175`）；清理的模块次序在 `BS/app_serve.go:25`。
- 权限矩阵 452 行的 `permission_matrix_test.go`（`matrixRows` 在 `:219-222`）、430 行的 `permission_matrix_seeded_test.go`；规则表 `MOD/access/domain/rules.go`，规则表的单测 `rules_test.go:17` 起逐格列。
- 问题码的文案表 `web/apps/web/core/lib/error-messages.ts` 由 `error-messages.test.ts:18-21` 钉成与 `api/dist/openapi.yaml` 的 `x-problem-codes` 相等，`tools/i18n-keys.mjs` 另核两种语言的键。

**P2b 之后 main 的样子**：`WH` 有 domain、app、`adapter/postgres`、`adapter/http`；`webhooks` 表与运行角色的授权；契约多一个 `webhook` 标签、六个操作、四个问题码；任何工作区管理员（会话与 PAT 一样）建、列、取、改、删 Webhook、换密钥，回答带 `owner_id` 与 `secret_available`，密钥只在建与换密钥的回答里出现一次，库里只有密文；同一工作区规范化之后重复的地址建、改都 409；不许的地址与解析不出的地址各 422；非所有者的真改动与换密钥即接管；删工作区在同一事务里软删它的 Webhook，60 天后清理；订阅者 14 个；`deleted_at` 的业务表 38 张；`outbound` 有固定拒绝表与第二个实例；P2a 的文档回填完；默认 e2e 605 条不变，e2e 的 `furnishWorkspace` 多建一个 Webhook（R17）。

## 2. 交付合同

### 2.1 P2a 的回填、阶段记录的骨架与台账（T1，主控，可派实现代理）

- **回填**（`PA/progress.md:368` 的 Ruling 与 `PA/review-limited.md` 是原件；数都以 `PA` 的收据、`PA/ci-fin/`、`PA/ci-main/` 与 `archive.py verify` 重核，不照抄本 spec；bootstrap 的秒数以 `/usr/bin/grep -H` 逐个文件读）：
  1. `MOD/issue/app/triage_intake.go:60-61` 的 “(updateLocked, R6)” 改为 “(updateLocked, M7 P2a spec R6)”，这一段说明按原宽度重折；只动注释（限定复审次要 1）。核：去注释之后代码前后相同、`go build ./... && go vet ./...`、`make lint-go`。
  2. `SRa` §7 第 9 条（`:367`）加半句：代码里引本段的 spec 带 `M8`（M7 有同名的 P2b、P2c），一段说明里 M7、M8 的引文混排时不带里程碑的条号也写全（次要 2）；`SRa:104` 末尾补半句“修复轮已挪到 `app/write_event.go`（§9 第 2 条）”（观察 1）；`SRa:116` 快照区间的终点 `t7-mut-notify-intake` 改为 `t7-mut-ignore-error`（观察 2，22 张 `t7-` 收据的时刻与快照以 `PA` 重核）。行内改。
  3. `SRa` §9 的第 3–8 条（`:417-422`）与引言（`:400`）：第 3 条限定复审（`fable`，只读，范围 `e9a75f83..2faee4f0`，4 个提交、58 个文件 +406 −139；可合并，严重 0、重要 0、次要 2、观察 3；主控的 Ruling：本分支不再加提交，合并的 HEAD 即 `fin` 与最终分支 CI 的 HEAD；次要 1、2 与观察 1、2 交本段 T1，观察 3 照 Ruling ④ 不改）；第 4 条 `final.sh fin` @ `2faee4f0`（`L/pages.txt` 为空，只跑门禁；九张收据都 exit 0、`inputs_unchanged`；bootstrap 三路的秒数；`fin-build-e2e` 605 passed）；第 5 条最终分支 CI 47589451673 @ `2faee4f0` attempt 1 全绿（七个作业的秒数与映像，三路 bootstrap）；第 6 条合并 `43e2f6c1`（`--no-ff`，父 `4cb84640`、`2faee4f0`，树与分支头相同）；第 7 条 main CI 47592263330 @ `43e2f6c1` attempt 1 全绿（同上）；第 8 条归档 `.superpowers/sdd/M8-P2a-integration-20261206`（`archive.py verify` 的 `files`、`members`，manifest 的 `head`）。状态行（`:3`）与“谁写哪一节”（`:8`）改为已完成；§8 加一条“P2b 的 T1 回填”。起草时核过的值在 `PR`（例如 bootstrap 241.720 / 412.548 / 453.550、最终分支 CI 266.246 / 525.686 / 477.059、main CI 266.586 / 672.205 / 545.562、2607 个文件），T1 以原件再核一次，不一致以原件为准并在台账写明。
  4. `SRa` §5 的“各次 CI 的作业”表加最终分支 CI 与 main CI 两行（P1a、P1b 的先例：P2a spec §2.1 第 2 项），各作业、关键步骤的秒数与各自的映像由 `L/ci-shape.py` 或同法的脚本从 `PA/ci-fin/`、`PA/ci-main/` 的 `jobs.json` 与作业日志算出（简报没有点名这一项，起草者照先例加，预检可删）。
  5. `D:515`（§14 的 P2a 一行）改“已完成”：合并 `43e2f6c1`、main CI 47592263330、10 个 Task，链 `SRa`；P2a spec 的状态行与 §4 的 A1–A11 勾上并各带出处，P2a plan 抬头写已完成（P1b 的先例，P2a spec §2.1 第 1 项第 5 条；预检可删）。
- **设计**：`D:450`（§12 的 P2b 一行）行末链本 spec、plan 与预检（编号以主控派的为准）；`D:516` 照进度改。都是行内改，`D` 仍 766 行。
- **phase**：不改（P2a–P2c 共用 `M8/P2`，`tools/keywords.json:2`）；`t1-keywords` 照跑。
- **`SR` 骨架**：§1 方法与范围、§2 设计条目 → Task、§3 实施中的裁定、§4 证据（4.1 `webhooks:` 根的试验、4.2 出站与配置、4.3 封存器、4.4 表、清理与删除图、4.5 接口、权限与接管、4.6 各 Task 的 RED、GREEN 与变异）、§5 门禁、检查点与 CI（`SRa` §5 的表与判别法）、§6 新测试的落路与余量、§7 交给 P2c–P8 与收尾、§8 文档、§9 审查与集成。
- **台账**：`L/implementer-brief.md` 起草者已改写为 P2b 的，T1 照预检的处置补改；`L/final.sh` 的抬头已改为 P2b 的（`L/pages.txt` 为空，只跑门禁，§2.13）；`t1-install`（`pnpm install --frozen-lockfile`）、`t1-tools`（`make tools BIN_DIR=$PWD/.superpowers/sdd/M8-P2b-webhook-management/bin`）、`t1-default-list`（605）、`t1-pa-verify`（`archive.py verify`，`files` 2607）。

### 2.2 `webhooks:` 根的试验与基线（T2，只出台账，检查点 0 在其后）

- **试验**（`D:200`，re-101 m8 ③；R1）：把 `api/` 拷到 `L/probes/webhooks-root/api/`，在副本上做两处最小的改动——`api/openapi.yaml` 加一个 OpenAPI 3.1 的 `webhooks:` 根，条目 `webhook.ping`（`post`，请求体 `$ref` 到下面的形状，`responses` 一个 `'2XX'`），`api/modules/instance.yaml` 的 `components.schemas` 加一个最小的 `WebhookPing`（`{id, type, occurred_at, workspace_id, data: {webhook_id}}`，`additionalProperties: false`）并在这个模块文件里也加同一个 `webhooks:` 根。逐个工具以副本为输入、输出写在副本里，入库的文件一个不碰（`t2-root-clean`：`git status --porcelain` 为空）：
  1. oapi-codegen：以副本的 `instance.yaml` 与一份输出指向副本的配置（照 `MOD/instance/adapter/http/gen/oapi-codegen.yaml`）生成；看是否报错、`WebhookPing` 是否生成为类型、其余输出与仓库里的 `server.gen.go` 是否只差这个类型（`t2-root-codegen`）。
  2. bodyshapegen：`go -C server/tools run ./bodyshapegen -config <副本配置> -out <副本> <副本的 instance.yaml>`，与仓库里的 `bodyshape.gen.go` 比（`t2-root-bodyshape`）。
  3. redocly：`pnpm exec redocly bundle` 打包副本（`t2-root-bundle`），看打包后的 `webhooks:` 与 `$ref` 的去向；`redocly lint` 在改动前后的副本上各跑一次，比两次的命中，记下只因 `webhooks:` 多出的（`t2-root-lint-before`、`-after`；`lint` 今天不在门禁里，规则由 P3b 定，`D:199`）。
  4. openapi-typescript：照 `web/packages/api-client/package.json` 的 `gen` 参数，以副本的打包结果生成到副本（`t2-root-ts`），看 `webhooks` 的类型；再以 `tsc --noEmit` 核这份生成物（`t2-root-tsc`，在副本里放一个只引它的 tsconfig）。
  5. kin-openapi：台账的探针 `L/probes/zz_probe_webhooks_root_test.go` 拷进 `PF/httpserver/apitest`（包内，能用未导出的 `load`、`newLoader`），以环境变量给出副本的路径：`load(<副本打包>)` 通过 `doc.Validate`；`Operations()` 的个数与仓库的 `api/dist/openapi.yaml` 相同（`webhooks:` 不被当成操作，否则 `TestAPIRoutesAreTheContractsOperations` 会红）；以 `IsExternalRefsAllowed` 的载入器载入副本的模块文件（`loadModule` 的写法，`apitest.Main` 用它）通过；`validateSchema("WebhookPing", <样例>)` 过、缺字段的样例不过（`t2-root-kin`）。跑完删探针。
  - 结论（`L/t2-webhooks-root.md`，进 `SR` §4.1）：五项都过且仓库的现有输出不变，P2c 用 `webhooks:` 根；任一项不过，照 `D:200` 退到 `components` 的形状加 `x-webhooks` 扩展，写明哪个工具、什么错。P2b 的契约不放 `webhooks:`（负载是 P2c 的，R1）。
- **基线**（检查点 0 之前；容器套件逐个跑）：`t2-go-list`（`go test -list . ./internal/bootstrap` 的顶层名，P2a 之后是 794，`SRa:323`）；`t2-matrix`（`-v -run '^TestPermissionMatrix$'`，每格是一个子测试 `TestPermissionMatrix/<行>/<列>`（`BS/permission_matrix_test.go:410`），以 `/usr/bin/grep -c -- "--- PASS: TestPermissionMatrix/"` 数，记绝对数；T10 以同一数法再数，差应恰是本段的格数，§2.10）；`t2-purge-guards`（`-run Purge ./internal/bootstrap ./internal/modules/...`，P2a 的命令）；`t2-purge-scale`、`t2-files-drill`（P2a 的命令与证据目录）；`t2-outbound`（`go test -count=1 ./internal/platform/outbound/...`）与 `t2-config`（`./internal/platform/config/... ./configs/...`）的测试名单，作 T3、T4 的“前”。
- **检查点 0**（主控，T2 之后、T3 之前）：`sh L/gates.sh cp0`；记三路 bootstrap 的秒数（逐个文件读）与 `cp0-build-e2e` 的 605 passed。

### 2.3 出站：固定拒绝表、按实例的本机规则与 `Admit`（`D:145-149`、`:284`；T3）

- **固定拒绝表**（`D:148`）：`PF/outbound/fixed_deny.go` 的 `fixedDeny()` 是 `169.254.0.0/16`、`fe80::/10`、`100.100.100.200/32`、`fd00:ec2::254/128`、`168.63.129.16/32` 五项，与 `specialRanges()` 分开存（`policy_registry_test.go` 照 IANA 的快照核 `specialRanges`，不并）。`policy.checkAddr` 先查它，对原地址与每一层嵌入的地址（`::ffff:`、`64:ff9b::/96`、`2002::/16`、Teredo，`policy.go:56-77`）都查，任何白名单都越不过；两个实例都生效（链接预览因此多拒 `100.100.100.200`、`168.63.129.16`、`fd00:ec2::254` 与嵌入它们的地址，是收紧，`D:148`）。
- **白名单与固定表重叠即拒**（R8）：`newPolicy` 对每个 `allow` 前缀，与固定表任何一项 `Overlaps` 即答错（不引用户的值以外的文字），`outbound.New` 因此失败，nerve 不启动；对两个实例的白名单都生效（test 配置的 `127.0.0.1/32` 不重叠）。配置包引不到 `outbound`（platform 之间不互引，`archtest`），所以这一条在构造时、不在 `config.validate`（`D:149` 的“配置校验”由启动时的这一步兑现，R9）。
- **按实例的本机规则**（`D:149`、R8）：`Options` 加一个开关（名字由实现定，下称 `ExactLocal`），Webhook 的实例开、链接预览的关。开着时“本机地址”是快照的本机接口地址、回环段（`127.0.0.0/8`、`::1/128`）与未指定地址（`0.0.0.0/8`、`::/128`）；命中白名单的地址若是本机地址，只有当某个白名单前缀恰是这个地址的 `/32` 或 `/128` 才放行，否则拒。关着时行为照旧（`policy_test.go:26-29` 的 `local_allow` 一格不变）。
- **`(*Client).Admit(ctx, rawURL) error`**（`D:146`）：`parseTarget` 的语法规则（`client.go:143-166`）不过即 `ErrBlocked`；主机是 IP 字面量直接以策略查；否则以 5 秒为上限（常量，从调用者的 `ctx` 派生）`LookupNetIP`，出错、超时或没有候选即新的 `ErrUnresolvable`；有候选则每一个都以策略查，任何一个被拒即 `ErrBlocked`。不拨号、不发请求。`Get` 的错误分类不变（`ErrUnresolvable` 只由 `Admit` 答）。
- **证明**：单测先 RED（`t3-red`：没有这些函数、字段与常量）。`fixed_deny_test.go`：五项各被拒（没有白名单时；`168.63.129.16` 本是公网段）；嵌入五项之一的 `::ffff:`、NAT64、6to4 地址被拒；与固定表重叠的白名单（`169.254.0.0/16` 的子网、`168.63.0.0/16`、`fd00::/8`、`100.100.0.0/16`）构造即错，不重叠的（`10.1.0.0/16`）构造成功；一个绕过 `newPolicy` 直接写出的 `policy{…}`（白名单 `168.63.0.0/16`）仍拒 `168.63.129.16`（固定表先于白名单查）。新文件 `exact_local_test.go` 是 `ExactLocal` 的表（以注入的接口地址）：白名单 `10.1.0.0/16`、接口地址 `10.1.2.3` → `10.1.2.3` 拒、`10.1.2.4` 放；白名单加 `10.1.2.3/32` → 放；白名单 `127.0.0.0/8` → `127.0.0.1`、`127.0.0.2` 都拒，`127.0.0.1/32` → `127.0.0.1` 放、`127.0.0.2` 仍拒；`0.0.0.0/8`、`::` 同理；同一组在 `ExactLocal` 关着时照今天放行。`admit_test.go`（注入解析器）：语法拒的各一格（`ftp:`、带凭据、带 zone、非数字端口）；IP 字面量放与拒；解析答 `[公网, 10.0.0.1]` → 拒；答 `[公网, 公网]` → 放；解析出错、超时、空答 → `ErrUnresolvable`；`Admit` 不拨号（注入的 `dial` 被调用即失败）。既有的 `go test ./internal/platform/outbound/...`（含 `linkpreview`）照过，名单与 `t2-outbound` 比只多不少。
- **同改的旧测试**：`policy_test.go` 的 `mustPolicy` 帮手随 `newPolicy` 的新参数改（只跟着签名改的帮手），各格的断言不变。

### 2.4 配置 `webhook.allow_cidrs`（`D:149`、`:359`，§15 F；T4）

- `PF/config/config.go` 加 `WebhookConfig{AllowCIDRs []string}`（`koanf:"webhook"` 节、`allow_cidrs` 键），`Config.Webhook`；`LogValue` 照 `outbound` 一组（`config.go:290`）记 `webhook.allow_cidrs`。`server/configs/config.yaml` 加 `webhook:` 节、`allow_cidrs: []`，注释写：只给 Webhook、默认关、只收 CIDR、任何环境可设、本机地址只认恰好的 `/32`、`/128`、与固定拒绝表重叠的启动即失败、链接预览不受影响（§15 F (1)）；`config.test.yaml` 设 `[127.0.0.1/32]`（与 `outbound` 的同一个地址，P2c 的本地接收端要它）。
- `validate.go`：每项是 CIDR（`netip.ParsePrefix`），且是网络的写法（`p == p.Masked()`，否则提示写成它的网络）；不是 IPv4 映射的 IPv6 前缀（照 `server.trusted_proxies`，`validate.go:62-65`）；不含未指定地址（`0.0.0.0`、`::`，从而 `0.0.0.0/0`、`::/0` 都拒，`D:149`）。与固定拒绝表重叠的由 §2.3 在启动时拒（R9）。prod 可设（与 `outbound.allow_cidrs` 不同，§15 F）。
- **证明**：新文件 `PF/config/webhook_test.go`（RED `t4-red`）：YAML 与环境变量（逗号列表）都读得到；prod、dev、test 都可设；`0.0.0.0/0`、`::/0`、`0.0.0.0/8`、`::/128`、`::ffff:10.0.0.0/104`、非网络写法 `10.1.2.3/16`、非 CIDR 各拒，键名在错误里；日志值带这一组。`server/configs/embed_test.go` 的 `TestBuiltInProfiles` 表加一列（三个 profile 各自的 `webhook.allow_cidrs`）——改已有测试，记台账。`PF/config/load_test.go`（461 行）不改：`testBase` 不写这一节时解出零值，`want` 不写也是零值；实施时若不然，只做净行数不增的改动并记台账。

### 2.5 封存器（`D:140`、`:277`；T5）

- `MOD/identity/adapter/signing/sealer.go`：`(*Keys).Sealer(purpose string) (*Sealer, error)`，密钥 `hkdf.Key(sha256.New, seed, nil, "nerve "+purpose+" aead v1", 32)`（与 MAC 同一条派生路径，`mac.go:35-41`；Webhook 的 purpose 是 `webhook-secret`，即 `D:140` 的 info `nerve webhook-secret aead v1`）；AES-256-GCM；`Seal(plaintext, aad []byte) []byte` 答 `0x01 ‖ 12 字节随机 nonce ‖ GCM 密文与标签`；`Open(sealed, aad []byte) ([]byte, error)` 对过短、版本字节不是 `0x01`、认证失败一律答同一个错（不分原因）；`KeyID() [16]byte` 是 SHA-256(`"nerve " + purpose + " aead key id v1"` ‖ 0x00 ‖ 派生密钥) 的前 16 字节（R7）；`Format` 照 `MAC` 只印类型（`mac.go:43-47`）。
- `MOD/identity/keys.go`：导出 `Sealer` 接口（`Seal`、`Open`、`KeyID`）与 `(*Keys).Sealer(purpose)`；说明照 `MAC` 写“不给密钥的字节”。webhook 模块在 P2b 只拿 `Seal` 与 `KeyID`（它自己的端口，§2.8），`Open` 由 P2c 的投递拿（R7）。
- **证明**：`sealer_test.go`（RED `t5-red`）：同 purpose 封了解得开；换 `aad`（另一个 id）解不开；改密文、nonce、标签任一字节解不开；版本字节改成 `0x02` 解不开；截短解不开；同一明文封两次密文不同；另一把签名密钥、另一个 purpose 都解不开且 `KeyID` 不同；同一把密钥与 purpose 的两次 `Sealer` 的 `KeyID` 相同；已知答案（以测试里固定的一把 Ed25519 种子钉住 `KeyID` 的 16 字节；格式另以测试自己用标准库 `hkdf`、`aes`、`cipher` 照 §2.5 的写法派生密钥、按“首字节 `0x01`、其后 12 字节 nonce、余下是 GCM 的输出”拆开 `Seal` 的输出解开，独立于生产代码核一遍；不给生产代码加注入点）；`%v %+v %#v %s %x` 都只印类型（照 `signing_test.go` 的 MAC 一格）。`MOD/identity/keys_test.go` 加 facade 一格（`Keys.Sealer` 与 `Keys.MAC` 同一把种子、互不相同的派生）。

### 2.6 领域：动作、地址、密钥、所有者与状态（`D:139`、`:146-147`、`:154-158`、`:208-216`；T6）

- **模块根**：新建 `WH/module.go`，此时只有包注释（写本模块的职责与 P2b、P2c 的分工）与 `Actions()`；`BS/actions_test.go:24-33` 的 `moduleActions` 加 `"webhook": webhook.Actions()`（`TestEveryModuleDeclaresItsActionsOrHasNone` 要求，`:76-92`）。
- **动作**（`D:210-211`）：`WH/domain/actions.go` 的 `ActionRead = "webhook.read"`、`ActionWrite = "webhook.write"`；`MOD/access/domain/rules.go` 两行，工作区级、只许管理员；`rules_test.go` 的 `tableCells` 加两行（`{allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden}`）。
- **错误**（`D:256`，R3）：`webhook.not_found`（404）、`webhook.url_taken`（409）、`webhook.url_not_allowed`（422）、`webhook.url_unresolvable`（422），后两个是带模块码的 422（先例 `identity.current_password_incorrect`，`MOD/identity/domain/errors.go:27`），不带字段表，说明文字不讲原因；地址缺或过长另是 `validation_failed`（`url` 的 `required`、`too_long`）。
- **地址的规范化**（`D:146-147`，R4）：`domain.NormalizeURL(raw) (string, error)`：去首尾空白；空即 `required`；须是合法 UTF-8、不含控制字符；`url.Parse`；协议只许 `http`、`https`（不分大小写，存小写）；不许 opaque、凭据、片段（含末尾的 `#`）；主机非空、只收 ASCII（IDN 写 punycode）、不含 `%`（zone）；IPv6 字面量在方括号里且合法；端口是 1–65535 的数字（空端口 `host:` 与 `0` 都拒）；主机名小写；去掉 http 的 `:80`、https 的 `:443`；路径与查询串照输入的字节保留。规范化之后长于 1024 字符即 `too_long`。上述之外的语法不合一律 `ErrURLNotAllowed`。
- **密钥**（`D:139`）：`domain.SecretPrefix = "nrv_whs_"`；`Secret [32]byte`，`String()` 是前缀加 43 字符的无填充 base64url（共 51 字符，同 `MOD/identity/domain/api_token.go:17-31`）；随机数由用例以 `crypto/rand` 填（同 `MOD/identity/app/create_api_token.go:65`，领域里不取随机数）。
- **实体与规则**（R5、R6）：`domain.Webhook`（id、工作区、规范化的地址、所有者、五个开关 `Project`、`Issue`、`Cycle`、`Module`、`IssueComment`、启用、停用原因、连续失败数、密钥指纹、建与改的时刻与人）；`DisabledReason` 三值 `failures`、`owner_not_admin`、`secret_unavailable`。
  - `(w Webhook) Apply(p Patch, by, at) (next Webhook, changed bool)`：`Patch` 的每个字段可省；与 `w` 相同的不算改动；一处都没改即 `changed=false`、`next == w`（不写、不接管）。有改动：`next.OwnerID = by`（所有者自己改则不变，非所有者即接管，`D:155`），`UpdatedAt/By`；启用由关到开清零连续失败与原因（`D:156`）；由开到关原因置空（手动关掉）。
  - `(w Webhook) Regenerated(keyID, by, at) Webhook`：换指纹、`OwnerID = by`、`UpdatedAt/By`；停用原因是 `secret_unavailable` 的同时启用并清零（`D:140`、`:46` 的“换密钥即恢复”）；别的原因或手动关掉的启用不动。
  - `(w Webhook) SecretAvailable(current [16]byte) bool`：指纹相等。
  - 删除不经实体改所有者（§2.8）。
- **证明**（RED `t6-red`）：`url_test.go` 表驱动（各条规则的放与拒、大小写、默认端口与非默认端口、IPv6、路径与查询串逐字、`%2F` 不解码、1024 的边界、`required`、`too_long`）；`secret_test.go`（前缀、长度、字母表、已知的 32 字节对已知的串）；`webhook_test.go`（每个字段由所有者与非所有者各改一次：所有者不变 / 接管；每个字段改成原值：不接管、`changed=false`；空 `Patch`；启用的两个方向与原因、失败数；`Regenerated` 的三种原因 × 启用与否）；规则表 `rules_test.go` 两行；`actions_test.go` 的守卫。

### 2.7 表、清理与删除图（`D:229`、`:233`、`:237-238`、`:269`；T7）

- **迁移** `MIG/sql/00055_webhook_webhooks.sql`（照 `00054` 的写法，头部中文注释写来历）：`webhooks`——`id uuid PRIMARY KEY`；`workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE`；`url varchar(1024) NOT NULL`，`CHECK (url ~ '^https?://')`；`secret_ciphertext bytea NOT NULL`；`secret_key_id bytea NOT NULL`，`CHECK (octet_length(secret_key_id) = 16)`；`owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE`；`project`、`issue`、`cycle`、`module`、`issue_comment boolean NOT NULL DEFAULT false`（Plane 的列名）；`is_active boolean NOT NULL DEFAULT true`；`disabled_reason text`，`CHECK` 三值；`consecutive_failures integer NOT NULL DEFAULT 0`，`CHECK (>= 0)`；`webhooks_active_reason_check CHECK (disabled_reason IS NULL OR NOT is_active)`；`created_by_id`、`updated_by_id uuid REFERENCES users ON DELETE SET NULL`；`created_at`、`updated_at timestamptz NOT NULL`（不设默认，同 `00052`–`00054`）；`deleted_at timestamptz`。索引：`webhooks_workspace_id_url_key` 部分唯一 `(workspace_id, url) WHERE deleted_at IS NULL`；`webhooks_workspace_id_active_idx (workspace_id) WHERE is_active AND deleted_at IS NULL`（P2c 的排任务查询，`D:124`、`:229`，R2）；不带条件的 `webhooks_workspace_id_idx`、`webhooks_owner_id_idx`；`webhooks_deleted_at_idx (deleted_at) WHERE deleted_at IS NOT NULL`（`TestPurgeIndexes` 要它）。`+goose Down` 删表。删去 Plane 的 `secret_key`、`is_internal`、`version`（D15）。
- **授权与差异清单**：`deploy/runtime-grants.sql` 加 `GRANT SELECT, INSERT, UPDATE, DELETE ON webhooks TO nerve_runtime;`（`runtime_role_test.go` 要求）；`docs/v0/plane-diff.md` 二·按表加 `webhooks` 一行（列的删、加、约束与索引、`secret_key` 改密文与指纹、所有者）。
- **sqlc 与存储**：`server/sqlc.yaml` 加 webhook 一项，`schema` 只列 `00055`（`TestSQLCSchemaScope`）；`WH/adapter/postgres/`：`store.go`（照 `MOD/navigation/adapter/postgres/store.go`，查询走 ctx 的事务或连接池）、`purge.go` 与 `queries/purge.sql`（`PurgeWebhooks`，照 `MOD/navigation/adapter/postgres/purge.go` 与它的 `MATERIALIZED` CTE）、`forget.go` 与 `queries/forget.sql`（`ForgetWorkspace(ctx, workspaceID, at, by)`：`UPDATE webhooks SET deleted_at = at, updated_at = at, updated_by_id = by WHERE workspace_id = $1 AND deleted_at IS NULL`）、`gen/` 的生成物。
- **模块根**：`WH/module.go` 加 `Provided{Purger *purge.Purger; store}` 与 `Provide(pool)`：`purge.New([]purge.Step{{Table: "webhooks", Delete: store.PurgeWebhooks}})`（`PF/purge`，不加第八份，SRa §7 第 1 条）；`WH/module_events.go` 的 `Subscribers(ports Provided)`：一个订阅者 `webhook_forget_deleted_workspace`（`Handle`，类型 `workspace.deleted`，`D:269`）。`WH/app/forget_deleted_workspace.go`：校验它用到的字段（类型、`Entity` 是这个工作区、`ActorID` 非空且非零、`OccurredAt` 非零；否则答错，照 `MOD/navigation/app/delete_rows_on_deletion.go:40-44`），再以事件的时刻与执行者调 `ForgetWorkspace`；`WH/app/ports.go` 先只声明它要的端口。
- **bootstrap**：`BS/app.go` 的 `wiring` 加 `webhookPorts webhook.Provided`；`BS/app_ports.go` 的 `provide` 加 `webhook.Provide(w.pool)`，`dispatchEvents` 把它交给 `eventSubscribers`；`BS/events.go:166-175` 的 `eventSubscribers` 多一个参数，Webhook 的订阅者注册在导航的之后（`D:269`）；`BS/app_serve.go:25` 的清理次序在 `navigation` 之后加 `{"webhook", w.webhookPorts.Purger}`（子先于父，R13）。
- **同改的旧测试与测试一侧的入口**（逐个记台账）：`BS/purge_catalog_test.go:154-155` 的 37 → 38、`providedPurgeTables`（`:79-88`）加 `webhook.Provide(pool).Purger.Tables()`；`MIG/purge_indexes_test.go:40-41` 的 37 → 38；`MIG/schema_test.go:184` 的 `slices.Concat` 加 `webhookNames`（新文件里定义），`:97-104` 的说明加一句；`BS/event_subscribers_test.go`：表加一行 `{"webhook_forget_deleted_workspace", one, []string{"workspace.deleted"}}`（第 14 行）、`eventSubscribers(...)` 的调用加 `webhook.Provide(nil)`、说明与第一格的名字由 thirteen 改 fourteen，第二格（P2a 的九种新类型）不变；`BS/workspace_deletion_test.go` 的 `seedWorkspace`（`:171-200`）直接以 SQL 种一行 Webhook，所有者与写的人都是 member（`seedProject` 的同一做法：删除者 admin 若没盖上，“by its deleter” 一查即见，`:161-170` 的说明加半句）。`TestAFailedProjectsStepRollsTheDeletionBack`、`TestADeletionRefusedAtItsCommitChangesNoRow`（`:263-347`）因此也覆盖这张表，不改。`MIG/trigram_schema_test.go` 的迁移数 54 → 55（`:44-45`、`:106-107`）、`:85` 的回滚起点 `int64(54)` → 55、`:51-54` 的表名单按字母序加 `webhooks`；`BS/purge_runtime_test.go` 的 `TestPurgeDeletedRunsWithRuntimeRole`（214 行）：两个夹具工作区各在删除之前以运行角色种一行 Webhook（删除的订阅者盖上它，同时证运行角色的 `UPDATE`）、`:50-58` 的观察表加 `{"webhook", []string{"webhooks"}}`、`:114` 的表加 `webhooks`（按 `workspace_id` 老化）、`:205-206` 的模块次序在 navigation 之后加 webhook（漏了清理的一步，`webhooks` 的行会随工作区的物理删除级联而去，级联以表的所有者执行，`wrongRole` 即非 0）。不改的复制品：`BS/issue_retention_sets_test.go:23`、`asset_image_retention_fixture_test.go:126-135` 的清理模块表是各自测试的子集，`BS/purge_scale_fixture_test.go:24-31` 按项目取范围，都不加 webhook（台账写明）。
- **证明**：RED 先行——`MIG/webhook_schema_test.go`（列、默认值、索引与外键的名字、每个 CHECK 的反例各只破它一个、部分唯一只管未删的行、删工作区与删账户的物理级联）在没有迁移时红（`t7-red-schema`）；`WH/adapter/postgres/purge_test.go`、`forget_test.go`、`WH/app/forget_deleted_workspace_test.go` 先红（`t7-red-adapter`、`t7-red-app`）。GREEN：`t7-migrations`（`go test ./migrations/...`，含 `TestConstraintAndIndexNames`、`TestPurgeIndexes`）、`t7-module`（`./internal/modules/webhook/...`）、`t7-boot`（`-run 'Purge|Deleting|Deletion|Subscribers|RuntimeRole|Catalog'`，含 `TestDeletingAWorkspaceLeavesNoUndeletedRowUnderIt`、两个回滚、`TestTheAppsEventSubscribers`、`TestPurgeCatalog*`、运行角色）、`t7-archtest`、`t7-lint-go`，提交之后 `t7-gen-check`（`make gen-check-go`，它要求生成物已提交）；清理三项 `t7-purge-guards`、`t7-purge-scale`、`t7-files-drill` 与 T2 的并列：`t7-purge-guards` 多出的只是本段的新测试与 `TestPurgeDeletedRunsWithRuntimeRole` 的新观察；`TestPurgeScale` 的夹具按项目取范围（`BS/purge_scale_fixture_test.go:24-31`），不含 `webhooks`（每个工作区几行，`D:158`），删除行数与运行次数应与 T2 相同；清理演练的两格结果相同。别的差停下查（§7）。

### 2.8 用例（`D:153-158`、`:247-249`；T8）

- **端口**（`WH/app/ports.go`）：`Store`（列一个工作区未删的 Webhook，`created_at` 新的在前、同刻按 `id` 倒序；按 id 读一个未删的，不取锁；按 id 取 `FOR UPDATE`；插入；整行改写；软删；`ForgetWorkspace`）；`Workspaces`（同 navigation 的三法：`WorkspaceBySlug`、`ShareWorkspaceBySlug`、`ShareWorkspaceByID`，`MOD/navigation/app/ports.go:39-50`）；`Sealer`（`Seal(secret []byte, webhookID uuid.UUID) []byte`、`KeyID() [16]byte`；封的明文是整个密钥串（含前缀）的 ASCII 字节，即 P2c 签名用的 HMAC 密钥，`D:138`）；`Addresses`（`Admit(ctx, url) error`，答 `domain.ErrURLNotAllowed`、`domain.ErrURLUnresolvable` 或别的错）；`Clock`；`shared.Authorizer`；写与读各一个 `shared.TxManager`。
- **用例**：`ListWebhooks(slug)`、`GetWebhook(id)`、`CreateWebhook(slug, body)`、`UpdateWebhook(id, patch)`、`DeleteWebhook(id)`、`RegenerateWebhookSecret(id)`。读的答 `View`（`domain.Webhook` 加 `SecretAvailable`，没有密钥的字段）；建与换密钥答 `WithSecret`（`View` 加一次性的 `Secret string`）——类型上读的答不出密钥。
- **次序**（R3、R11，照 `MOD/navigation/app/locks.go:10-25`）：
  1. 事务之外、不取锁的预读与判定：工作区（`workspace.not_found`）或 Webhook（`webhook.not_found`，含它的工作区已删或调用者看不到）、`webhook.read`/`webhook.write`（403）——被拒的调用者不取锁、不解析；
  2. 请求体的检查：地址的规范化与语法（`validation_failed` 的 `required`、`too_long`，`webhook.url_not_allowed`）；
  3. 请求里有地址时（建一定有；改只在 `url` 给出时，与原值相同也查）`Admit`，在事务之外（不在持锁时等 DNS）；
  4. 一个事务：工作区的行 `FOR SHARE`（`ShareWorkspaceBySlug` 或 `ByID`），改、删、换密钥再取 Webhook 的行 `FOR UPDATE`，锁下重读、再判定（降级、离开、被删在锁之前提交的，这里拒）；
  5. 写：建——新 id（UUIDv7）、以 `crypto/rand` 填 `domain.Secret`、`Seal(secret, id)`、指纹 `KeyID()`、所有者与建的人是调用者、时刻是业务时钟；改——`Apply`，`changed=false` 即不写、答锁下读到的；有改动才写整行；删——软删（`deleted_at`、`updated_at`、`updated_by_id`），不动所有者；换密钥——同样取新的密钥、`Seal(secret, id)`、`Regenerated`。
  6. 唯一性以部分唯一索引为准：插入或改写违反 `webhooks_workspace_id_url_key` 即 409（R11，§2.9）。
- **证明**（RED `t8-red`；假的端口记下调用的次序）：每个用例的放行与各个拒（404、403、422、409）；判定拒绝的调用者不调 `Admit`、不进事务（带一个坏地址也答 404/403，不答 422）；语法不合的地址不调 `Admit`；`Admit` 在 `WithinTx` 之前；`Admit` 拒即不写；锁下再判定（假的授权在第二次答 403）则不写；建与换密钥以这个 Webhook 的 id 作 `Seal` 的附加数据、存的指纹是 `KeyID()`、答的密钥与封的明文相同、两次建与两次换密钥的密钥各不相同；读的 `SecretAvailable` 随指纹；非所有者改即接管、空改与改成原值不写不接管、删不改所有者、换密钥接管；建的所有者是调用者。

### 2.9 存储（T9）

- `WH/adapter/postgres/queries/webhooks.sql` 与生成物、`webhooks.go`：`ListWebhooks`、`FindWebhook`、`LockWebhook`（`FOR UPDATE`）、`InsertWebhook`、`UpdateWebhook`（地址、五个开关、启用、原因、失败数、所有者、密文与指纹、改的时刻与人）、`DeleteWebhook`（软删），都只管 `deleted_at IS NULL` 的行；违反 `webhooks_workspace_id_url_key` 以 `postgres.UniqueViolation`（`PF/postgres/unique.go:9-15`）映射为 `domain.ErrURLTaken`。
- **证明**（RED `t9-red`）：`webhooks_test.go`：插入后读回每一列；列表的次序、不含已删与别的工作区的；`LockWebhook` 持锁时另一个事务的 `FOR UPDATE NOWAIT` 失败；同工作区同地址的第二行 → `ErrURLTaken`、别的工作区与软删之后可以；改写与软删只动那一行。

### 2.10 契约、HTTP、接线、权限矩阵与错误文案（`D:241-256`、`:216`；T10）

- **契约** `api/modules/webhook.yaml`（照 `navigation.yaml` 的写法，头部中文注释）与 `api/openapi.yaml`（`tags` 加 `webhook`、`paths` 加三条 `$ref`）：
  - `GET /api/v0/workspaces/{slug}/webhooks`（`listWebhooks`，`WebhookList`，集合型、不分页）、`POST`（`createWebhook`，`WebhookCreate` → 201 `WebhookWithSecret`）；
  - `GET`、`PATCH`、`DELETE /api/v0/webhooks/{webhook_id}`（`getWebhook` → 200 `Webhook`；`updateWebhook`，`WebhookUpdate` → 200 `Webhook`；`deleteWebhook` → 204）；
  - `POST /api/v0/webhooks/{webhook_id}/regenerate-secret`（`regenerateWebhookSecret` → 200 `WebhookWithSecret`）。
  - 形状：`Webhook` = `id`、`workspace_id`、`url`、`owner_id`、`project`、`issue`、`cycle`、`module`、`issue_comment`、`is_active`、`disabled_reason`（三值或 `null`）、`consecutive_failures`、`secret_available`、`created_at`、`updated_at`，`additionalProperties: false`，没有 `secret`；`WebhookWithSecret` = 同上加 `secret`（说明：只此一次）；`WebhookCreate`：`url` 必填，`is_active`（省略即 true）与五个开关（省略即 false，Plane 的默认）可省；`WebhookUpdate`：上述七个都可省、都不可为 null。说明里写明：所有者与接管（非所有者的真改动、换密钥即成为所有者，删除不转移，空改不写）、规范化与唯一（同工作区 409）、地址的规则（语法不合与不许的 422 `webhook.url_not_allowed`、解析不出的 422 `webhook.url_unresolvable`，文字不说明原因）、地址至多 1024 字符（`maxLength` 写在说明里，bodyshape 不查长度，422 由用例答）、密钥的格式与只此一次、`secret_available` 的意思、软删与 60 天。
  - `x-problem-codes`：列 `[workspace.not_found, forbidden]`；建 `[validation_failed, workspace.not_found, forbidden, webhook.url_not_allowed, webhook.url_unresolvable, webhook.url_taken]`；取、删、换密钥 `[webhook.not_found, forbidden]`；改 `[validation_failed, webhook.not_found, forbidden, webhook.url_not_allowed, webhook.url_unresolvable, webhook.url_taken]`。不声明 `server_busy`（写不进写闸门，R11）。
  - `make gen`：`WH/adapter/http/gen/{oapi-codegen.yaml（照 navigation 的模板）, server.gen.go, bodyshape.gen.go}`、`api/dist/openapi.yaml`、`web/packages/api-client/src/schema.gen.ts`。
- **HTTP**：`WH/adapter/http/{handler.go, webhooks.go, convert.go}`；测试 `handler_test.go`（`func TestMain(m *testing.M) { apitest.Main(m, "webhook") }`，`PF/httpserver/apitest/problems.go:121-146`、`main_callers_test.go`）与 `refusals_test.go`：以假的用例让每个操作答出它声明的每一个问题码、每个成功的回答都过 `CheckResponse`；读的回答没有 `secret` 键。
- **模块与接线**：`WH/module.go` 加 `Deps`（`Pool`、`Tx`、`ReadTx`、`Clock`、`Authorizer`、`Workspaces`、`Sealer`、`Addresses`）、`New`、`Register`；`BS/webhook_ports.go`（新）：`webhookWorkspaces`（workspace 的 `WorkspaceDirectory`，同 `navigationWorkspaces`，`BS/navigation_ports.go:33-52`）、`webhookSealer`（identity 的 `Sealer`，以 id 的 16 字节作附加数据）、`webhookAddresses`（Webhook 实例的 `Admit`，`outbound.ErrBlocked` → `ErrURLNotAllowed`、`ErrUnresolvable` → `ErrURLUnresolvable`，别的原样）；`BS/outbound.go` 加 `newWebhookOutbound(cfg, version)`（`ExactLocal` 开、白名单取 `cfg.Webhook.AllowCIDRs`；与 `newOutbound` 共用前缀的解析）；`BS/app.go` 在 `newAppWithFactories` 里与链接预览的实例同处建它、以 `keys.Sealer(webhook.SecretSealerPurpose)` 取封存器，放进 `wiring`；`BS/app_modules.go` 加 `webhookModule()`（`Tx: w.tx`、`ReadTx: w.readTx`，同导航，R11）并在 `modules()` 里排在导航之后；`BS/app_serve.go` 在 `w.views.Register` 之后 `Register`；`BS/app_test.go` 的 `testConfig` 加 `Webhook: config.WebhookConfig{AllowCIDRs: []string{"127.0.0.1/32"}}`（与 `config.test.yaml` 同）。
- **权限矩阵**（新文件 `BS/permission_matrix_webhook_test.go`，`D:216`；R10）：只用工作区的六列（`workspaceColumns`，`BS/permission_matrix_test.go:109`）；每行 `write: true`，以行的 `prepare` 在格的副本上直接以 SQL 种四个 Webhook（M7 P3d 的先例，`BS/permission_matrix_recent_visits_test.go:40-46`：`prepareMatrix` 不动）。id 在 `newSeeded` 里先取（`matrixWebhookIDs()`，照 `matrixFavoriteIDs`，`BS/permission_matrix_favorites_test.go:141-147`），键是“工作区/所有者”：`acme/` 加 `callerAdmin` 与 `callerMemberAndAdmin`（acme 的两位管理员各一个）、`gone/` 加 `callerDeleted`（gone 的管理员；在 gone 的 `deleted_at` 由它软删，如级联所留）、`other/` 加 `callerNever`（other 的管理员）。密文与指纹以矩阵的签名密钥（`testKeyPEM`，`BS/permission_matrix_test.go:288`）经 `identity.LoadKeys(...).Sealer("webhook-secret")` 封、取，附加数据是各自的 id，所以种下的 `secret_available` 为 true。行：`listWebhooks`（admin 200，查回答恰是 acme 的两个、各带 `owner_id`、`secret_available` 为 true、没有 `secret` 键；member、guest 403；never、removed、deleted `workspace.not_found`）；`createWebhook` 两行（新地址 `http://127.0.0.1:9/<列>`：admin 201，查 `owner_id` 是调用者、密钥的格式、地址已规范化；与种下的一个规范化之后相同的地址：admin 409 `webhook.url_taken`；两行的 member、guest 403，其余 `workspace.not_found`）；`getWebhook`、`deleteWebhook`（admin 取、删自己的，200 / 204；member、guest 403；never、removed 对 acme 的、deleted 对 gone 的 `webhook.not_found`）；`updateWebhook`、`regenerateWebhookSecret` 各两行（admin 改自己的：`owner_id` 不变；改 `callerMemberAndAdmin` 的：`owner_id` 变成调用者；其余列同 `getWebhook`）。共 9 行、54 格。对 452 行的 `permission_matrix_test.go` 只在 `matrixRows`（`:219-222`）那一行里加 `webhookMatrixRows()`；对 430 行的 `permission_matrix_seeded_test.go` 只做净行数不增的三处：`seeded` 的 `assets, favorites` 一行加 `webhooks`（`:141`）、`newSeeded` 的第一行加 `webhooks: matrixWebhookIDs()`（`:175`）、`workspaceOfRow` 的列表加 `s.webhooks`（`:405`），说明照改、不加行（P2a plan 的纪律：过 400 行的文件只做净行数不增的改动，`plans/P2a-events.md:31`）。`{webhook_id}` 经 `targetViolation` 的 `_id}` 一支（`BS/permission_matrix_targets_test.go:163-168`）核。
- **错误文案**（R14）：`web/apps/web/core/lib/error-messages.ts` 的 `PROBLEM_MESSAGES` 加四个码，`web/packages/i18n/src/locales/{en,zh-CN}/errors.json` 各加四个键（`webhook_not_found` 等），文字照已有的语气、不说明地址被拒的原因；P4 可改文字。
- **e2e 的夹具**（R17）：新文件 `e2e/fixtures/webhook.ts` 的 `createWebhook(api, token, slug, body)`（照 `e2e/fixtures/views.ts:34` 的写法，类型取 `@nerve/api-client`）；`e2e/fixtures/furnish.ts` 的 `furnishWorkspace` 在建项目之前以管理员建一个 Webhook。
- **证明**：RED 先行——矩阵行与 HTTP 的测试先写（`t10-red-http`：生成的类型与路由还没有；`t10-red-matrix`：`TestThePermissionMatrixCoversEveryOperation` 在契约之前不涉及、在契约之后路由未注册即 404——以先写契约与矩阵行、未接线的一次运行为 RED）。GREEN：`t10-http`（`./internal/modules/webhook/...`，`apitest.Main` 的码全答到）、`t10-apitest`（`./internal/platform/httpserver/...`：`TestContractFollowsAuthoringRules`、`TestRootListsEveryModulePath`、`TestEveryOperationIsTaggedWithItsModule`）、`t10-contract`（`BS` 的 `-run 'Contract|Operations|Bodies|Parameters|ProblemResponse|Public'`：路由即契约、401、坏的请求体与参数 400）、`t10-matrix`（`-v -run '^TestPermissionMatrix$|^TestThePermissionMatrixCoversEveryOperation$|^TestMatrixViolationsCatchesEachGap$|^TestWritesOnAProjectAreEachShape$'`；格数以 §2.2 的数法比 `t2-matrix` 多 54）、`t10-actions`（`-run 'Action|Rule'`）、`t10-web`（`pnpm --filter web exec vitest run core/lib/error-messages.test.ts` 与 `node tools/i18n-keys.mjs`）、`t10-pages-scope`（每个页面配置的 `playwright test --list` 都不含 `i21-purge`、`w2-landing`、`w3-workspace-settings-page`）、`t10-e2e-stories`（`make build` 之后以 chromium 跑这三个故事）、`t10-keywords`、`t10-archtest`、`t10-lint-go`；提交之后 `t10-gen-check`（`make gen-check`）。

### 2.11 组合测试（K1、K8 的管理一半、K9 的建与改；T11）

新测试放新文件（每个约 400 行以内），经真程序与真库，断言回答、契约与库里的行；日期都相对业务时钟（§2.13）。它们写在实现之后，证明是各自的变异（P2a T9 的先例），每个安全与可见的性质至少一个能让它失败的变异（`D:363`）。

- `BS/webhook_management_test.go`（K1）：会话与 PAT 各建一个（`createPAT`，`BS/auth_test.go:171`），201、`owner_id` 是建的人、密钥的格式、`secret_available` true；库里：地址是规范化的、`secret_ciphertext` 不含密钥的字节、整行的文本不含密钥（`row::text`）、`secret_key_id` 等于以同一把签名密钥取的 `Sealer("webhook-secret").KeyID()`、以它和这一行的 id `Open` 得到回答里的密钥、以另一行的 id 打不开；列与取的回答没有 `secret` 键、带 `owner_id` 与 `secret_available`；改每个字段（地址规范化之后存）、关与开（库里以 SQL 先置连续失败 3、原因 `failures`，再开：两者清零）；删 204，之后取 404、列不含、库里 `deleted_at`、`updated_by_id`；换密钥 200，新旧密钥不同、库里的密文解得出新的、所有者不变（自己换）；以 SQL 置原因 `secret_unavailable` 再换密钥 → 启用、原因与失败数清零；置 `owner_not_admin` 再换密钥 → 仍停用。重复：`HTTP://Example.COM:80/a` 与 `http://example.com/a` 建、改都 409，库里不变；不同路径、别的工作区可以；删掉之后同一地址可再建。`validation_failed`：缺地址、规范化之后 1025 字符。
- `BS/webhook_takeover_test.go`（`D:155`，接管的负例）：管理员甲建、管理员乙对它——改地址、改一个开关、关、开、换密钥，各自之后 `owner_id` 在回答与库里都是乙；乙删 → 库里的 `owner_id` 仍是甲；乙空改（`{}` 与每个字段改成原值）→ 200、所有者仍是甲、`updated_at` 不变（没写）；甲自己改 → 仍是甲。
- `BS/webhook_addresses_test.go`（K9 的建与改，`D:40`、`:146-149`）：`testConfig` 的白名单 `127.0.0.1/32` 下 `http://127.0.0.1:9/h` 可建；`http://127.0.0.2/`、`http://10.0.0.1/`、`http://192.168.1.1/`、`http://[::1]/`、`http://[fe80::1]/`、`http://0.0.0.0/`、`http://169.254.169.254/`、`http://100.100.100.200/`、`http://168.63.129.16/`、`http://[fd00:ec2::254]/`、`http://[::ffff:10.0.0.1]/`、`http://[64:ff9b::a83f:8110]/`、`ftp://x/`、带凭据、带 zone 的，建与改都 422 `webhook.url_not_allowed`、库里没有新行或地址不变。组合测试只用 IP 字面量，不经真的 DNS（R16）；主机名的各条路——候选里混一个私有地址、解析出错、超时、空答——由 `PF/outbound/admit_test.go`（注入的解析器）、`BS/webhook_ports_test.go`（`webhookAddresses` 把 `outbound` 的两个错各映射为领域的错、别的原样，不起库）与 T8 的用例单测、T10 的 HTTP 测试（`webhook.url_unresolvable` 经 `CheckResponse` 答到）逐段证。以别的配置起的程序：白名单 `10.77.0.0/16` → `http://10.77.1.2/` 可建、`http://10.78.0.1/` 拒；白名单 `127.0.0.0/8` → `http://127.0.0.1/` 也拒（不是恰好的 `/32`）；白名单 `168.63.0.0/16` → `newApp` 出错、错误里有这个前缀（R8、R9）。链接预览不受影响：同一配置下 `newOutbound` 的实例对 `10.77.1.2` 仍是 `ErrBlocked`（两个实例各自独立，`D:149`）。
- `BS/webhook_secret_key_test.go`（`D:140`、`:46`）：以签名密钥甲起的程序建一个 Webhook；同一个库以密钥乙重起 → 列与取的 `secret_available` 为 false；乙下换密钥 → true，库里的指纹是乙的，密文以乙解得开。
- `BS/webhook_locks_test.go`（R11，照 `BS/workspace_view_locks_test.go:16-38`）：建、改、删、换密钥各一格：另一事务持工作区的行 `FOR NO KEY UPDATE`（如改角色、删工作区）时，写在等它、期间不持 Webhook 的行（`FOR UPDATE NOWAIT` 成功）；另一事务持 Webhook 的行 `FOR UPDATE` 时，写在等它、期间只持工作区的 `FOR SHARE`；放开之后照常答。
- `BS/webhook_purge_test.go`（K8，`D:238`）：以 `newPurgeDeleted` 与 `webhook.Provide(pool).Purger`、业务时钟在删除之后 59 天与 61 天各跑一次：59 天行仍在，61 天物理删除，未删的与删于 59 天内的都在；应用里的接线由 `TestPurgeCatalogCoversTablesAndIncomingKeys` 与 `TestPurgeDeletedRunsWithRuntimeRole` 证（§2.7）。

### 2.12 阶段记录、检查点 1 与分支 CI（T12，主控）

- **处理结果**：没有交接行。T1 回填的 P2a 文档在 `SR` §8 记。
- **文档**：`docs/v0/plane-diff.md` 三·接口差异加一行（路径、`regenerate-secret`、回答的所有者与 `secret_available`、改也答 409）、四·行为差异加一行（所有者与接管、密钥加密存放与只显示一次、地址的规则与规范化、`webhook.allow_cidrs`、删工作区的连带与 60 天）；原有的“Webhook 负载”一行（`:334`）是 P2c 的，不动。`SR` §1–§8；`D:516` 照进度改。
- **检查点 1**：`sh L/final.sh cp1`（只跑门禁）；`cp1-default-list` 605；`cp1-e2e-scope`（`git diff --name-only 43e2f6c1.. -- e2e` 恰是 `e2e/fixtures/furnish.ts`、`e2e/fixtures/webhook.ts`）；`cp1-web-scope`（`git diff --name-only 43e2f6c1.. -- web` 恰是四个文件：`error-messages.ts`、两份 `errors.json`、`schema.gen.ts`）；`cp1-ci-scope`（`git diff --quiet 43e2f6c1.. -- .github Makefile turbo.json tools/go-test-shard.sh`）。
- **分支 CI**：分支 CI 1 在 T11 之后（代码全部上 CI），分支 CI 2 在检查点 1 之后；`sh L/wait-run.sh codex/m8-p2b <全 SHA>`、`L/ci-fetch.sh <标签>`，照 `SRa` §5 的表与判别法记各作业、关键步骤与映像，新测试在 `-v` 日志里的墙钟与所在的路，`TestPermissionMatrix` 的墙钟（`L/t12-matrix-wall.py`）。任一作业越过期限的八成先报告主控。

### 2.13 门禁、检查点与 CI

- **门禁**：`L/gates.sh` 的七项（gen-check、lint-go 经台账的 `BIN_DIR`、三路 `test-shard`、lint-web、knip、test-web、build+e2e）。`L/pages.txt` 为空（R14、R17）：页面不变；e2e 只改夹具 `furnishWorkspace`，用它的三个故事（I21、W2、W3 的页面版）都不在任何页面配置里（T10 的 `t10-pages-scope` 以各配置的 `--list` 核），默认套件 605 条在 build+e2e 里以 chromium 照跑。e2e 若因本段红了，停下报告。
- **旧测试的扫查**：T3–T11 的 GREEN 各有按领域的一项（spec 各节点名的 `-run`）；T10 之后、T11 之前主控在本机跑一次三路（`mid-test-shard0`–`2`）。
- **检查点与 CI**：0（T2 之后）；本机三路（T10 之后）；分支 CI 1（T11 之后）；1（T12）与分支 CI 2；终检同检查点 1（`fin-…`），之后最终分支 CI、`--no-ff` 合并、main CI。
- **默认套件**：605 条不变。
- **日期规则**（P1b spec §2.3，P1b 阶段记录 §7 第 3 条）：新写与改到的测试不写与真实时钟比较、结果会随时间变的死日期；清理的 59 / 61 天、建与改的时刻都相对业务时钟。
- **已知的环境间歇**：Go 回收器的端口与 Docker 守护进程超时照 `README.md:32-37` 只重跑一次、记下；别的红先查根因。
- **受影响的旧测试与测试一侧的入口（总表，re-104 I1、I2）**：

| 处 | 改法 | Task |
|---|---|---|
| `PF/outbound/policy_test.go` 的 `mustPolicy` | 跟着 `newPolicy` 的签名 | T3 |
| `server/configs/embed_test.go` 的 `TestBuiltInProfiles` | 表加 `webhook.allow_cidrs` 一列 | T4 |
| `PF/config/load_test.go`（461 行） | 不改；若要改只做净行数不增的 | T4 |
| `MOD/access/domain/rules_test.go` 的 `tableCells` | 加两行 | T6 |
| `BS/actions_test.go` 的 `moduleActions` | 加一项 | T6 |
| `MIG/schema_test.go:184`、`:97-104` | 加 `webhookNames` 与一句说明 | T7 |
| `MIG/purge_indexes_test.go:40-41` | 37 → 38 | T7 |
| `BS/purge_catalog_test.go:154-155`、`providedPurgeTables` | 37 → 38、加 webhook | T7 |
| `BS/event_subscribers_test.go` | 加第 14 行、调用加参数、thirteen → fourteen | T7 |
| `BS/workspace_deletion_test.go` 的 `seedWorkspace` | 种一行 Webhook | T7 |
| `MIG/trigram_schema_test.go:44-45`、`:51-54`、`:85`、`:106-107` | 54 → 55、表名单加 `webhooks` | T7 |
| `BS/purge_runtime_test.go` 的 `TestPurgeDeletedRunsWithRuntimeRole` | 种 Webhook、观察表、老化的表、模块次序 | T7 |
| `BS/events.go` 的 `eventSubscribers`（生产）与它的两个调用者 | 加参数 | T7 |
| `BS/app_test.go` 的 `testConfig` | 加 `Webhook` | T10 |
| `BS/permission_matrix_test.go:219-222`（452 行） | `matrixRows` 那一行加一项，净 0 | T10 |
| `BS/permission_matrix_seeded_test.go:141`、`:175`、`:405`（430 行） | 三处净 0 | T10 |
| `web/apps/web/core/lib/error-messages.ts`、两份 `errors.json` | 加四个码 | T10 |
| `e2e/fixtures/furnish.ts` 的 `furnishWorkspace` | 建一个 Webhook（新帮手在 `e2e/fixtures/webhook.ts`） | T10 |
| 自动读到 `webhooks`、不改的 e2e | `e2e/fixtures/assert/catalog.ts` 的 `workspaceTables`，I21 的 `parentIDs` 与老化、W3 的同步盖章、W11 的整表快照 | T10 的 `t10-e2e-stories` 与门禁的 build+e2e |
| 自动覆盖、不改的守卫 | `TestThePermissionMatrixCoversEveryOperation`、`TestWritesOnAProjectAreEachShape`、`BS/contract_test.go` 的七个（含 `TestEveryProblemResponseDeclaresItsHeaders`）、`BS/project_write_locks_test.go` 的 `writesOnAProject`（路径没有 `{project_id}`、行用工作区的列，不算项目的写）、`apitest` 的三条作者规则、`main_callers_test.go`、`TestSQLCSchemaScope`、`runtime_role_test.go`、`TestEveryModuleDeclaresItsActionsOrHasNone`、两个删除回滚、`error-messages.test.ts`、`tools/i18n-keys.mjs` | 各在点名的 Task 的 GREEN 里跑 |

## 3. 局部裁定

- **R1** “第一个 Task”读作第一个技术 Task（T2）：简报定 T1 是回填，`D:200` 要的是在写契约之前试三个工具。试验在 `L` 里的契约副本上做（入库的文件一个不碰、不提交），因为它要的只是结论；P2b 自己的契约不放 `webhooks:`——负载的形状与渲染是 P2c 的（`D:116`），在这里放一个占位的条目就是不用的契约。比 `D:200` 多试两样：bodyshapegen 与 openapi-typescript，以及 `apitest` 的模块载入与 `Operations()`——它们也读契约，任一个不认 `webhooks:` 就会在 P2c 红。
- **R2** 本段只建 `webhooks`，`webhook_logs` 在 P2c 随它的第一个读写者建（没有读写者的表是不用的结构）。`webhooks` 一次建全设计的列与索引（`consecutive_failures`、`disabled_reason`、启用的部分索引，`D:229`）：前两列是管理接口回答的状态（`D:182`：别的管理员看得到停用原因与连续失败数）、P2b 的开与换密钥要改它们；部分索引是同一张表的定义，P2c 再为它加一个迁移不值得。代价：部分索引在 P2b 没有查询用。另：P2c 建 `webhook_logs` 时，`D:230` 删去了它的 `workspace_id`，而删除守卫的 `keysTo` 对“只经别的表挂在 workspaces 下、自己没有外键”的表直接失败（`BS/workspace_deletion_catalog_test.go:35-42`、`:92-95`），它也没有 `deleted_at`（`undeleted` 要这一列）；`D:237` 的“不在守卫的范围”与代码不符。交 P2c 定：给它 `workspace_id`，或照 `comment_reactions` 的先例扩守卫（`:71-90`）（§5）。
- **R3** 问题码：四个模块码，`url_not_allowed`、`url_unresolvable` 是带模块码的 422（`D:256` 的“字段错误”读作“关于 `url` 的 422”；先例 `identity.current_password_incorrect`），不带字段表；缺与过长是通用的 `validation_failed`。语法不合也答 `url_not_allowed`（`D:146`）。次序照导航的 `Locks`（`MOD/navigation/app/locks.go:10-25`）：先判定（404、403），再查请求体，再解析——不替没有权限的调用者解析任意主机，也不在持锁时等 DNS；一个带坏地址、又没有权限的请求答 404 或 403。
- **R4** 规范化的细则（`D:147` 只写了三条）：去首尾空白（`shared.CheckLinkURL` 的先例）；不许片段（接收端收不到它，存着会误导唯一性）；主机只收 ASCII（Go 的解析器不收非 ASCII 的名字，建时会被当成解析不出，而投递时的拨号经 IDNA；一种写法免得两种行为，与 `D:546` 的邮箱域名同向）；端口 0 与空端口拒；长度以存的规范化串计。路径与查询串逐字保留，不解码、不排序。
- **R5** 接管只在真改动时（`D:155`、§15 A (1) 的“做任何 `webhook.write` 的改动”）：PATCH 至少改了一个字段、换密钥，调用者即成为所有者（所有者自己改则不变）；空 PATCH 与改成原值的不写、不接管、答锁下读到的（迭代的先例：`Apply` 答没有改动即不写，`MOD/planning/app/update_cycle.go:68-72`）；删除不转移（`D:155`）。理由：接管防的是非所有者把所有者看得到的事件引走，空改引不走任何东西。代价：页面在“保存后你成为所有者”的提示上要区分有没有改动（P4，§5）。
- **R6** 状态：启用由关到开清零连续失败与原因（`D:156`）；由开到关原因置空；CHECK 保证“有原因必停用”。换密钥对 `secret_unavailable` 的停用同时启用并清零（`D:140` 的“管理员换密钥即恢复”、K15 的“换密钥后恢复”）；别的原因不因换密钥而启用。
- **R7** 封存器：AES-256-GCM、HKDF 的 info 按 purpose（`nerve webhook-secret aead v1`，`D:140`）、12 字节随机 nonce、附加数据是 Webhook 的 id、首字节版本 `0x01` 由 `Open` 显式核（版本不在附加数据里）；指纹是以 purpose 区隔的派生密钥的 SHA-256 前 16 字节（单向，不泄露密钥）。`Open` 在 identity 里与 `Seal` 同时做、同时测：没有它就证不了“两行互换解不开”（`D:140`）与封得对；webhook 的端口在 P2b 只声明 `Seal` 与 `KeyID`，`Open` 由 P2c 的投递加进端口。
- **R8** 出站：固定拒绝表先查、嵌入的地址也查；白名单与它重叠在构造时拒（两个实例都是）。Webhook 实例的“本机地址”比 `D:149` 的“本机接口地址”多回环段与未指定地址：`127.0.0.2`、`0.0.0.0` 不在接口地址的快照里却连得到本机，只按接口地址判会让 `127.0.0.0/8` 的白名单放过它们。只收恰好的 `/32`、`/128`。链接预览的实例除固定表外不变。`Admit` 不拨号；它与投递时拨号的检查是同一个策略，DNS 改指由拨号时那一次挡（P2c）。代价：`outbound` 多一个开关与一个方法。
- **R9** 配置：`webhook.allow_cidrs` 任何环境可设（§15 F (1)）；只收网络写法的 CIDR、拒 IPv4 映射的前缀与含未指定地址的前缀（覆盖 `0.0.0.0/0`、`::/0`）；与固定拒绝表重叠的由启动时的 `outbound.New` 拒——`PF/config` 引不到 `outbound`，在配置包里抄一份表就是第二份拒绝表。启动失败与配置校验失败对运维一样（nerve 不起），错误里有键名与前缀。
- **R10** 权限矩阵的行全部 `write: true` 加 `prepare`（M7 P3d 的先例）：不动 `prepareMatrix`，也就不往 452 行的文件里加行；`permission_matrix_test.go` 的拆分仍在 P3a（M7-M8-08.3*），`permission_matrix_seeded_test.go` 只做净 0 的三处（P2a plan 的纪律，`plans/P2a-events.md:31`）。代价：54 格都起自己的程序（矩阵 8 个槽位并行），`TestPermissionMatrix` 的墙钟估计多几秒，分支 CI 记前后（§2.12）。
- **R11** 锁与事务：工作区的行 `FOR SHARE`、Webhook 的行 `FOR UPDATE`，锁下再判定（`MOD/navigation/app/locks.go` 的先例）；改角色、删工作区以 `FOR NO KEY UPDATE` 锁工作区的行，与之串行。不进写闸门（不是工作项的写）、不答 `server_busy`、事务用 `w.tx`（同视图）；不取凭据锁（密钥属 Webhook，不是调用者凭据的派生；邀请与资产的能力才取，`MOD/identity/provide.go:37-44`）。唯一以部分唯一索引为准，违反即 409，不另加锁下的查重（并发的两次建都持工作区的 `FOR SHARE`，查重挡不住）。
- **R12** 删工作区：同步的订阅者在删除的事务里一条 UPDATE，盖上事件的时刻与执行者（删除守卫的 `unstamped`，`BS/workspace_deletion_catalog_test.go:137-150`）；`seedWorkspace` 以 member 为写的人，让“没盖上执行者”看得见。不入队任务（行数小，`D:158`）。
- **R13** 清理的次序：webhook 在 navigation 之后、issue 之前（子先于父；`webhooks` 的父是 `workspaces` 与 `users`，在 workspace、identity 之前即可）。
- **R14** 本段改 `web/` 的三个文案文件：契约一加问题码，`error-messages.test.ts:18-21` 与 `tools/i18n-keys.mjs` 就要它们的文案，同一提交加（`D:256`）；页面不动，`L/pages.txt` 为空。文字是最小的，P4 可改。
- **R15** 密钥只在两种回答里：契约的 `Webhook` 没有 `secret`，用例的读答类型也没有；API 的回答一律 `Cache-Control: no-store`（`PF/httpserver/middleware.go:48-57`）；库里只有密文与指纹；nerve 不记密钥的日志。
- **R16** 组合测试不经真的 DNS：本机的代理以 TUN 接管 DNS 时，任何名字（含 RFC 6761 的 `.invalid`）都可能被答成 `198.18.0.0/15` 的假地址（本机已见过，e2e 的 `/readyz` 因此超时），CI 的解析器也不归测试管；一个依赖它的测试在本机的门禁里会以“不许”代替“解析不出”而红。所以 K9 的组合一半只用 IP 字面量（策略与固定表的每一条都能这样走到），主机名与解析的各条路在注入解析器的单测里逐段证（§2.11）。代价：`Admit` 与真解析器之间的那一行（`net.DefaultResolver`）只由 `New` 的构造读到，没有组合测试。
- **R17** e2e 的夹具要一个 Webhook：`e2e/fixtures/assert/catalog.ts:15-38` 从 `pg_constraint` 读“工作区下的表”，`webhooks` 一建就在其中；I21 的 `parentIDs`（`e2e/stories/issue/i21-purge.spec.ts:88-102`）要求每张这样的表都有经接口种下的行（`:95`），所以 `furnishWorkspace`（`e2e/fixtures/furnish.ts:194-222`）经接口建一个 Webhook（地址 `http://127.0.0.1:9/<slug>`，e2e 的服务以 test 的配置起，`e2e/fixtures/server.ts:142`，`webhook.allow_cidrs` 是 `127.0.0.1/32`）；建的帮手 `createWebhook` 放新文件 `e2e/fixtures/webhook.ts`（`D` §12 给 P2c 的本地接收端也在这个文件，`views.ts`、`favorites.ts` 的分法）。W3 的同步盖章（`e2e/stories/workspace/w3-workspace-settings.spec.ts:385-395`，`webhooks` 不是 `asynchronousDeletionTable`）由删除的订阅者满足。红窗口：T7 建表到 T10 改夹具之间 I21 是红的；这期间不跑 e2e（门禁只在检查点 0 与 T10 之后），T10 的 `t10-e2e-stories` 关闭它。代价：e2e 改两个文件，默认套件的条数不变。

## 4. 验收标准

- [ ] A1 P2a 的回填照 §2.1（`triage_intake.go` 的注释、`SRa` §7 第 9 条、`:104`、`:116`、§9 第 3–8 条、§5 两行、状态行与 §8，`D:515`，P2a spec 与 plan 的抬头）；`D:450`、`:516`；`SR` 骨架；`doc-links`、`keywords` 过。
- [ ] A2 T2 的试验五项各有收据与结论，入库的文件不变；基线（794、矩阵格数、清理三项、出站与配置的测试名单）在台账；检查点 0 全 0。
- [ ] A3 出站：固定拒绝表五项与嵌入的都拒；重叠的白名单构造即错；`ExactLocal` 的表；`Admit` 的语法、候选与解析不出；既有的出站与链接预览测试照过；变异各被抓住。
- [ ] A4 配置 `webhook.allow_cidrs` 照 §2.4，三个 profile 的值，拒的各格；变异各被抓住。
- [ ] A5 封存器照 §2.5，附加数据、nonce、版本、密钥与 purpose 的隔离、`KeyID`、不印密钥；变异各被抓住。
- [ ] A6 领域：动作与规则表、四个码、规范化、密钥、`Apply` 与 `Regenerated` 的接管与状态；变异各被抓住。
- [ ] A7 表、清理与删除图：迁移与它的测试、名字、授权、sqlc；清理一步与两处 38；订阅者第 14 个；删除守卫与两个回滚、清理目录、`TestPurgeScale`、清理演练过，与 T2 并列；plane-diff 二的一行。
- [ ] A8 用例与存储：§2.8 的次序（DNS 在授权之后、事务之外，锁下再判定）、接管、密钥只此一次；§2.9 的查询与 409 的映射；变异各被抓住。
- [ ] A9 契约、HTTP、接线、矩阵（54 格，格数差恰是 54）与文案；`apitest.Main` 的码全答到；契约与路由的守卫过。
- [ ] A10 组合测试六个文件照 §2.11，K1、K8 的管理一半、K9 的建与改有接口与库的证据；接管的负例；变异各被抓住。
- [ ] A11 T10 之后本机三路全过；检查点 1、终检与之后的分支 CI 全绿；`e2e` 只两个夹具文件、`web` 只四个文件、CI 的配置不变；默认套件 605；`SR` §1–§9 写全。

## 5. 交接与后续责任

- **给 P2c**：
  - `webhooks:` 根用不用，照 T2 的结论（`SR` §4.1）；负载的形状写进 `webhook.yaml`，模块文件与根各自要不要放 `webhooks:` 照试验的写法。
  - `webhook_logs` 与删除守卫：R2 写的两处（没有 `workspace_id`、没有 `deleted_at`）在建表时定，`D:237` 的说法随之改。
  - 封存器的 `Open` 加进 webhook 的 `Sealer` 端口；解不开即停用为 `secret_unavailable`（`D:128`），换密钥已会恢复（R6）。
  - Webhook 的 `outbound` 实例已有固定拒绝表与 `ExactLocal`，POST 用法加在同一个实例上；拨号时的检查与 `Admit` 同一个策略。
  - 排任务的查询用 `webhooks_workspace_id_active_idx`；它的订阅者加进 `BS/event_subscribers_test.go` 的表（第 15 行），第二格照 SRa §7 第 4 条改写。
  - 所有者是否仍是有效管理员：以 `shared.Authorizer` 判 `webhook.write`（`D:276`），规则在 T6 已有。
  - `consecutive_failures`、`disabled_reason` 的写由投递做；PATCH 的开已清零（R6）。
  - 写入基准、server 三路的估计照 SRa §7 第 7、8 条。
- **给 P3a**：`permission_matrix_test.go` 仍 452 行（本段只改了 `matrixRows` 那一行，R10）、`permission_matrix_seeded_test.go` 仍 430 行；拆分照 M7-M8-08.3* 在 P3a。
- **给 P3b**：`webhooks:` 的试验与 `redocly lint` 的前后命中（`SR` §4.1），文档页照它显示负载。
- **给 P4**：接口的形状与码（§2.10）；空改不接管（R5），接管的提示要看有没有改动；换密钥对 `secret_unavailable` 的恢复（R6）；文案是最小的。
- **给 P7b（README）**：`webhook.allow_cidrs` 的写法（只收 CIDR、本机地址只认恰好的 `/32`/`/128`、与固定拒绝表重叠即不启动、链接预览不受影响）；dev、test 的签名密钥是临时的，重启之后全部 Webhook 显示密钥不可用、要换密钥（`D:140`）；签名密钥从此是备份的一部分（`D:141`）。
- **给 P8**：差异清单与总体设计的同步（`v0-design.md:515-519` 的 Webhook 一段由 P2c 之后的 P8 改）。

## 6. 与 Plane 的差异

登记进 `docs/v0/plane-diff.md`（T7 二·按表一行，T12 三、四各一行）：

- 表：不存明文 `secret_key`，存 AES-GCM 的密文与派生密钥的指纹；加 `owner_id`、`disabled_reason`、`consecutive_failures`；删 `is_internal`、`version`（D15）；唯一按规范化的地址。
- 接口：`/api/v0/workspaces/{slug}/webhooks` 与 `/api/v0/webhooks/{webhook_id}`（Plane 是 `/api/workspaces/{slug}/webhooks/{pk}/`）；换密钥是 `POST …/regenerate-secret`（Plane `…/regenerate/`）；回答带 `owner_id`、`secret_available`、停用原因与连续失败数；改也答 409（Plane 建 409、改 400，D16）；密钥前缀 `nrv_whs_`（Plane `plane_wh_`）。
- 行为：所有者与接管（Plane 没有）；地址只许公网与配置的网段，含固定拒绝表（Plane 只拒字面的 `localhost`、`127.0.0.1`）；建与改时解析主机；规范化之后判重复；删工作区在同一事务里软删、60 天清理。

## 7. 给负责人

**须负责人决定**：无。本段不动 CI 的预算、期限与作业结构；`D:476` 的 §15 A (1)、F (1) 照选定的做。

**告知负责人**：无。R5（空改不接管）是对 §15 A (1)“做任何改动即接管”的读法——没有改动就没有可引走的东西；预检或主控认为要告知的，照主控的处置。

**有条件才要负责人**：
- **清理**：`TestPurgeScale`、清理守卫或演练在 T7 之后与 T2 的差超出 §2.7 写的，停下查、报告。
- **e2e**：默认套件因本段红了，停下报告（§2.13）。
- **本段的 CI**：任一作业越过各自期限的八成，主控照 M7-M8-11.2、.4 报告。
