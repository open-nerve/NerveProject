# S14 接口契约与权限（横切）

## 1. 范围与读法

- **全读**：清单里的 15 个源文件、12831 行——`api/openapi.yaml`（含 `webhooks:` 的 24 项）、`api/common.yaml`、11 个模块文件、`api/redocly.yaml`、`api/storage-local.json`。
- **测试（4 个共用样例，1619 行）**：`identifier-fold.json` 全读；`issue-order.json`、`issue-richtext.json`、`email-address.json` 看了结构、用例名与各自的读者（Go 与前端各有测试读同一份）。
- **跟着调用走出切片读的**：
  - 全读：`server/internal/modules/access/domain/rules.go`、`decide.go`，`server/internal/shared/authorize.go`，`server/internal/platform/httpserver/apitest/apitest.go`、`problems.go`，`server/internal/bootstrap/permission_matrix_coverage_test.go`、`permission_matrix_exempt_test.go`、`gate.go`、`project_images.go`，`server/internal/modules/notification/domain/changes.go`，`server/internal/modules/issue/app/search_issues.go`。
  - 读了相关段：`shared/error.go`（1–150）、`httpserver/apierrors.go`（1–140）、`routes.go`（40–100）、`bootstrap/permission_matrix_test.go`（1–260）、`permission_matrix_columns_test.go`（1–150）、`contract_test.go`（各测试的说明）、`issue/app/lock_draft.go`（1–140）、`asset_access.go`（130–215）、`issue/adapter/http/list_query.go`、`attachments.go`、`notification/adapter/http/query.go`、planning 生成代码里 `ListCycles` 的绑定、一份 handler 测试（`planning/adapter/http/delete_test.go`）。
  - 用脚本对过、没有逐个读用例：169 个操作 → handler → 用例的对应（按名字一一对上）、83 个动作常量的全部使用处、Go 里全部问题码与契约 `x-problem-codes` 的并集。**各用例内部的判定次序没有逐个重读**，这一层靠 S04–S13 的记录与权限矩阵。
- **先读的记录**：S01–S13 各片的第 2、3、6 节，S07-01 的全文与复核；`hints1.md`、`hints2.md` 里给 S14 的 12 条。
- **裁定**：`v0-design.md` §1.3、§3、§6.5，M3 设计 §3.12、§8、§9.2，M0/P3 spec 的写作规则，M4 设计 3.x 的描述一段，M8 设计 §5 与 P3b spec 里关于 `x-problem-codes` 的几处。
- **静态扫描**：`scan/findings.tsv`、`clones.txt` 里没有落在本片文件（`api/` 下的 YAML 与 JSON）上的条目。
- **跑过**（都不要库）：
  - `go test -short -p 2 -run 'TestThePermissionMatrixCoversEveryOperation|TestPublicOperationsAreTheContractsPublicOperations' ./internal/bootstrap`：通过。
  - 同一条命令经 `-overlay` 带一个只读的探针（`.superpowers/sdd/final-reviews-1224/tmp/S14/zz_s14_dump_matrix_test.go`），把矩阵的 407 行与每格的期望导出成 `matrix.tsv`，第 4.1 节的小结由它与规则表合成。
  - `go test -short -p 2 ./internal/platform/httpserver/apitest`、`./internal/modules/access/...`、`-run 'Action' ./internal/bootstrap`：通过。
  - 权限矩阵本身（要库）没有跑。

## 2. 结论

授权这一面是全仓守得最严的：规则只有一张表（83 个动作）、一个判定函数，169 个操作里 151 个在权限矩阵里有行（407 行，逐格断言状态与码），其余 18 个是账户级或公开的并各有出处，“操作没有行就红、公开操作等于契约的 `security: []`、路由等于契约的操作、没有令牌一律 401”都是整程序的守卫。我逐个操作对了动作、契约的说明与矩阵的格，又按“访客与非成员的旁路”把动态、通知、搜索、收藏、最近访问、附件地址、Webhook 负载与各种计数过了一遍：**除了已经登记的 S07-01，没有找到新的越权或先泄露再判，本片没有阻塞与重要级的发现**。要紧的事都在契约“对外”的那一面，而且都是发布之后才改就要付代价的：错误码只写在文档页不显示的扩展里、也没有“码对应哪个状态”（S14-01），回答与 Webhook 负载全是封闭的形状却没有一句兼容约定（S14-02），未知的查询参数各操作有 422、400、不理三种回答（S14-03）；这三条现在改都小，S07-01 也应放进同一批（动态里的描述全文一旦随 v0 发布，再拿掉就是改契约）。契约测试守得住“回答的形状”与“码已声明”，守不住“声明的码真的答得出”与“码的状态”（S14-04），手抄的形状只有两组有守卫（S14-05）。在这上面继续迭代是放心的。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S14-01 | 一般 | 架构 | 中 | 错误码只在 `x-problem-codes` 里：文档页不显示它，契约也没有“码 → 状态”的目录，第三方只能读原始 JSON 与散文 |
| S14-02 | 一般 | 架构 | 中 | 回答与 Webhook 负载全是封闭对象、封闭枚举，契约没有写调用方怎样对待新增的字段与取值：发布后加一个字段在形式上就是不兼容 |
| S14-03 | 一般 | 架构 | 高 | 同一类请求错误各操作回答不一：未知或重复的查询参数有 422、400、不理三种，同名的布尔参数两种类型，拼错的筛选在一半的列表上被静默忽略 |
| S14-04 | 一般 | 测试 | 高 | “声明的码都答过”由替身用例满足，两处走不到的 `forbidden` 一直声明着；码的状态不在契约里，契约测试不管 |
| S14-05 | 一般 | 测试 | 中 | 契约里靠手抄保持一致的形状有十来组，只有工作项与项目的两组有守卫；漏抄一处是静默的 |
| S14-06 | 一般 | 架构 | 中 | “谁能调”只写在说明的散文里，接口不下发任何能力信息，前端把规则表手抄了十来处、没有守卫 |
| S14-07 | 轻微 | 清理 | 高 | 发布后改名即破坏的一组小事：命名与枚举写法不一、两个死字段、没有枚举的词表、公开说明里的内部引用 |

### S14-01 错误码只在 `x-problem-codes` 里：文档页不显示，契约也没有“码 → 状态”

- **位置**：`api/openapi.yaml:7-12`、`:24`；每个模块的 `responses.Problem`（如 `api/modules/issue.yaml:2148-2171`）；`web/apps/web/app/(all)/api-docs/renderer.tsx:16-24`；`server/internal/shared/error.go:22`、`:70-88`；`api/storage-local.json:10-20`。
- **现状与证据**：
  - 169 个操作的错误回答都是一条 `default`（`Problem`），具体能答哪些码写在操作的扩展字段 `x-problem-codes` 里（`v0-design.md` §3.5 的裁定）。`info.description` 告诉读者“每个操作在 `x-problem-codes` 里列出它的码”。
  - 文档页用 RapiDoc 15.0.0。它的源码（`node_modules/.pnpm/rapidoc@15.0.0/node_modules/rapidoc/src`）只读一组固定的扩展（`x-badges`、`x-code-samples`、`x-internal`、`x-hidden`、`x-tagGroups`、`x-displayName` 等），`x-problem` 在源码里一次也没有出现，也没有把任意扩展显示出来的路径（唯一一处 `startsWith("x-")` 在 `utils/schema-utils.js:146`，判断的是一个 schema 是不是只有注解）。所以 `/api-docs` 上每个操作只看得到“default: Error (RFC 9457 problem details)”与 `Problem` 的形状；码只出现在说明的散文里，而散文并不保证列全：按码的名字在各操作自己的说明里找，667 处声明里有 207 处找不到（72 个操作至少有一处），如 `updateMe` 的四个 `asset.*`、`login` 与 `listProjects` 的 `server_busy`。
  - 码对应哪个 HTTP 状态只在 Go 里（`shared.Kind.status()`）。契约里零星写了几处（`asset.too_large` 的 413、`server_busy` 的 503），其余 80 多个模块码的状态要靠猜：`identity.current_password_incorrect` 是 422、`asset.not_uploaded` 是 409、`workspace.creation_disabled` 与 `issue.not_author` 是 403。
  - 本地存储的上传与读取（`Upload.url` 指向的 `/static/local/{key}`）不在 OpenAPI 里，它的 8 个码只在 `api/storage-local.json`，文档页与 `openapi.json` 都没有。
  - 另外两样调用方用得上而契约没有写的：回答头 `X-Request-Id`（`Problem` 的回答只声明了 `Retry-After` 与 `WWW-Authenticate`；这个头只在 audit 的说明里被提到）；JSON 请求体的上限（默认 1 MiB，顶层只列了 `payload_too_large` 这个码，没有说多大）。
- **代价**：产品的定位是“每个账户以同样的方式用每个接口”，第三方与 agent 是一等调用方。它们写错误处理时拿不到一张“这个操作答哪些码、各是什么状态”的表，只能读 0.6 MB 的原始 JSON 再去读 Go。发布之后再改某个码的状态（例如把 `identity.current_password_incorrect` 从 422 改成 403）没有任何守卫会提醒这是破坏契约（见 S14-04）。
- **建议**：在打包这一步（`make gen-web`/`gen`）由脚本把每个操作的 `x-problem-codes` 展开进说明的末尾（一行“Problem codes: …”带状态），并在 `info.description` 或一个顶层扩展里生成全部码的目录（码、状态、一句话）；状态从 Go 的错误定义导出成一份 JSON，放进 `api/`，由一个测试守着它与各模块的错误值相等。`storage-local.json` 的码并进同一张目录。工作量：中。
- **裁定核对**：`v0-design.md` §3.5、M2 设计 3.11 裁定了“错误一律 `default` 加 `x-problem-codes`”，P3b spec 第 137 行据此关掉 `operation-4xx-response`；这些裁定管的是写法。没有找到关于“文档页要不要显示码”“码的状态写不写进契约”的讨论（查了 M8 设计 §5、P3b spec 与阶段记录）。把握写“中”：没有在浏览器里打开文档页，结论来自 RapiDoc 的源码。

### S14-02 回答与 Webhook 负载全是封闭对象、封闭枚举，契约没有写调用方怎样对待新增

- **位置**：`api/dist/openapi.yaml` 的全部 200 个对象 schema（都带 `additionalProperties: false`）；Webhook 的五种封套与它们的 `type` 枚举 `api/modules/webhook.yaml:763-1012`；`data` 的 `oneOf`：`:796`、`:839`、`:881`、`:923`、`:966`；回答里的枚举共 43 处（如 `NotificationSender`、`WebhookDisabledReason`、`AssetPurpose`、`FieldError.code`、`IntakeStatus`）。
- **现状与证据**：
  - M0/P3 spec 第 142 行裁定“响应对象 `additionalProperties: false`——契约测试能发现多出来的字段”。请求一侧它另有用处（拒绝未知字段）。这条裁定考虑的是测试，没有讨论它对读契约的外人意味着什么。
  - 契约里只有一处写了向前兼容的约定：`X-Nerve-Signature` 的说明（`webhook.yaml:324-326`：“以后的方案接在后面，接收端忽略不认识的”）。字段、枚举值、事件类型都没有这样的话。
  - `WebhookIssueEvent.data` 等五处是 `oneOf: [读的形状, Gone]`，没有判别字段，接收端要靠“有没有 `name`”来分。
- **代价**：按契约生成严格类型的客户端（不少生成器把 `additionalProperties: false` 生成成“拒绝多余字段”）与照 schema 校验负载的 Webhook 接收端，在 nerve 以后给 `Issue` 加一个字段、加一种事件类型、加一个 `disabled_reason` 时就会坏。`v0-design.md` §3.1 说 v0 期间允许不兼容的修改、v1 起承诺向后兼容；但只要契约本身把形状写死，v1 之后每一次“加字段”都得当作不兼容来走。这是现在一句话能定、发布后要逐个调用方去解释的事。
- **建议**：最小的做法（小）：在 `info.description` 与 `webhooks:` 的总说明里写明“调用方与接收端必须忽略不认识的属性、不认识的枚举值与事件类型；nerve 会在不改路径版本的情况下加它们”。更彻底的做法（中）：打包对外的那一份时，把只出现在回答与 Webhook 负载里的 schema 的 `additionalProperties: false` 去掉，测试仍用严格的那一份。`data` 的判别可以靠事件的 `type` 加一句说明（`*.deleted` 之外也可能是 Gone），不必加字段。
- **裁定核对**：M0/P3 spec 第 142、276 行（封闭对象的写作规则）、M2 设计 3.11（请求体的结构检查依赖它）、`v0-design.md` §3.1（版本与兼容）。没有找到针对回答与负载的兼容约定。把握写“中”：定级取决于负责人打算多早让外部按契约生成客户端。

### S14-03 同一类请求错误各操作回答不一

- **位置**：
  - 未知或重复的查询参数答 422：`server/internal/modules/issue/adapter/http/list_query.go:82-94`（六个操作的名单）、`server/internal/modules/notification/adapter/http/query.go:58-68`（三个）。
  - 答 400：`server/internal/modules/issue/adapter/http/attachments.go:51-66`（三个附件列表）、`server/internal/modules/asset/adapter/http/draft_preparations.go:41-47`。
  - 不理：其余全部操作，生成的绑定只取声明过的参数（如 `server/internal/modules/planning/adapter/http/gen/server.gen.go:1328-1346` 的 `ListCycles`）。
  - 同名参数两种类型：`archived` 在 `api/modules/project.yaml:28`、`planning.yaml:31`、`:333` 是 `boolean`，在 `issue.yaml:675-678`、`notification.yaml:64-70` 是 `string`。
  - 重复参数的字段码：搜索是 `invalid_format`（`issue.yaml:112-113`），列表是 `not_allowed`（`:561`）。
- **现状与证据**：169 个操作里只有 13 个对未知参数严格（9 个 422、4 个 400；除“全部标为已读”外都是 GET，GET 共 66 个），其余不理。`v0-design.md` §3.3 只对工作项的筛选裁定了“未知参数 422”，通知照它（P1c spec 第 53 行），附件与草稿预备件自己定了 400，别的没有约定。`list_query.go:87-88` 的注释自己写着为什么要严格：“`URL.Query` 会静默丢掉坏的键值对，列表不能丢了一个筛选之后去执行更宽的查询”——这个理由对不严格的那些列表同样成立。
- **触发条件与后果**：
  - `GET /api/v0/projects/{id}/cycles?archive=true`（少写一个 d）：200，回答的是**未归档**的迭代；同样的笔误在 `…/issues?archive=true` 上是 422。脚本或 agent 以为拿到了归档的集合再去批量操作，就操作错了对象。`listProjects`、`listModules` 的 `archived`，`listRecentVisits` 的 `entity_type`，`listApiCalls` 的 `api_token_id`（拼错即列出自己的全部调用）同理。
  - `?archived=true;x=1`：`;` 使 Go 丢掉整个键值对，`listCycles` 照答未归档的；工作项列表答 400。
  - `?archived=1`：迭代、模块、项目的列表当作 true（`strconv.ParseBool`），工作项与通知的列表答 422；`?archived=yes`：前者 400 `bad_request`，后者 422 `validation_failed`。
  - 同一个草稿对工作区访客：`GET /drafts/{id}` 与 `/drafts/{id}/attachments` 答 403，`/drafts/{id}/asset-preparations` 答 404 `asset.not_found`（矩阵的格：`getDraftAttachments` 403←访客，`listDraftAssetPreparations` 404←访客）。
- **建议**：定一条全局的约定并放进 `httpserver`：每个操作的查询参数只许契约声明过的名字、每个至多一次（声明为可重复的除外），违者一个状态一个字段码；名单从契约生成，不再由各模块手写。布尔参数统一成一种声明。发布之前收紧没有代价，发布之后收紧会让带着多余参数的调用方变红。工作量：中。
- **裁定核对**：`v0-design.md` §3.3（只管工作项筛选）、M4/P5 spec §2.3、M7/P1c spec 第 53 行、`notification.yaml` 头部的注释（解释了为什么把布尔声明成字符串）。没有找到覆盖全部操作的约定，也没有“别的操作故意不理未知参数”的裁定。

### S14-04 “声明的码都答过”由替身用例满足；码的状态契约测试不管

- **位置**：`server/internal/platform/httpserver/apitest/problems.go:129-147`、`:160-175`；`apitest.go:139-155`；`api/modules/issue.yaml:124`（`searchIssues`）、`:1110` 与 `:1121`（`getIntakeCounts`）；`server/internal/modules/issue/adapter/http/search_issues_test.go:65`；`server/internal/modules/access/domain/rules.go:181`、`:186`；`server/migrations/sql/00007_workspace_workspace_members.sql:10`。
- **现状与证据**：
  - `apitest.Main` 在每个模块的 `adapter/http` 测试跑完后核“这个模块声明的每个码都被某个测试经 `CheckResponse` 答过”。而这一层的测试用的是替身用例，码是测试自己塞进去的（`search_issues_test.go:65`：`{"forbidden", shared.Forbidden(), 403, …}`；`planning/adapter/http/delete_test.go:44-58` 同样）。它证明的是“handler 能把这个错误变成这个问题”，不是“真实的操作答得出这个码”。
  - 两个实例：`searchIssues` 与 `getIntakeCounts` 都声明 `forbidden`，后者的说明还写着“one in which his role may not count them, forbidden”。它们的动作 `issue.search`、`intake.count` 三种角色全许，角色列有 `CHECK (role IN (5, 15, 20))`，所以这个 403 走不到；矩阵里这两行也没有 403 的格（探针导出：`200←A,M,G; 404←X`）。同样是三种角色全许的 `listWorkspaceIssues` 则照 P3a 的 R7 不声明它。
  - 反方向（真实的用例答了没声明的码）只有整程序的测试经 `call()` 撞到那条路时才会红。我把 Go 里全部问题码的字面量与契约的并集对了一遍：没有哪个接口会答的码是契约里完全没有的（多出来的都是命令行、事件名与任务名）；逐操作的差集静态对不出来。
  - `validateResponse` 对问题只核形状与“码在名单里”。每个操作的错误回答只有 `default`，所以状态不受约束：一个码换了状态，契约测试不红。同一个码还在几个模块各声明一份（S11 给的线索：`workspace.not_found` 六份、`project.not_found` 四份、`issue.not_found` 三份、`project.archived` 三份），本次核过它们今天的种类与文字逐字相同，但没有守卫。
- **代价**：声明多了，调用方为不存在的分支写代码，文档与矩阵对不上；更要紧的是这条守卫给人“码的声明与实现一致”的印象，而它不保证。发布之后一个码的状态被改动不会有任何测试提醒。
- **建议**：① 删掉那两处 `forbidden` 与对应的替身用例（小）。② 让“答过”的记录来自整程序的测试：`bootstrap` 的 `call()` 已经经 `CheckResponse`，在那里汇总“真实答过的码”，与声明的差集先作为报告、清干净后再变成守卫（中）。③ 配合 S14-01 的码目录加一个测试：一个码一个状态、一份文字（小）。
- **裁定核对**：M2 设计 3.11 与 `README.md:90`（“模块的 handler 测试要把声明的每个错误码都返回一次”）定的就是现在的做法；没有找到讨论过它用替身满足的后果。`listWorkspaceIssues` 不声明 403 的理由在 M7/P3a spec（R7）。

### S14-05 手抄的形状只有两组有守卫

- **位置**：`api/modules/planning.yaml:911`/`:974`（`Cycle`/`CycleListItem`）、`:1123`/`:1194`（`Module`/`ModuleListItem`）、`:1605`/`:1669`/`:1725`（`Progress`/`FrozenProgress`/`FrozenCounts`）、`:1427`/`:1505` 与 `project.yaml:1226`、`navigation.yaml:566`（四份筛选）；`webhook.yaml:374`/`:447`（`Webhook`/`WebhookWithSecret`）、`:763-975`（五份事件封套）；`identity.yaml:618`/`:657`（`ApiToken`/`ApiTokenCreated`）；`issue.yaml:3039`/`:2524`/`:2193`（`IssueCreate`/`IntakeIssueCreate`/`IssueDraftPayload`）、`:3101`/`:2709`（`IssueUpdate`/`IntakeIssueUpdate`）。有守卫的两组：`server/internal/platform/httpserver/apitest/issue_shapes_test.go:14`、`:80`，`server/internal/bootstrap/webhook_contract_test.go:58`。
- **现状与证据**：`allOf` 与封闭对象不能合用（M2 设计 3.11 第 567 行），`bodyshapegen` 也不收 `allOf`，所以“X 加几个字段就是 Y”一律整段重抄。`Issue`/`IssueDetail`/`IntakeIssue` 与 `WebhookIssue`/`WebhookProject` 各有一个逐属性比对的测试；其余各组没有（在全部 `_test.go` 里按名字取 schema 的只有 `Problem`、`IssueDetail`、`IntakeIssue`）。handler 也是各写一份转换（`planning/adapter/http/cycles.go:115` 与 `:130`，`modules.go:112` 与 `:122`，`webhook/adapter/http/convert.go:32` 与 `:42`）。
- **代价**：下一次给迭代加一个字段，要改 `Cycle` 与 `CycleListItem` 两段 YAML、两段转换；只改了一处时没有测试红——YAML 漏抄，列表行少一个字段；YAML 都抄了而转换漏一处，布尔、数字、字符串以零值通过回答的校验。筛选键同理是四份 YAML 加四张表的 CHECK（S02 的线索；四张表各有写测试，见第 6 节）。草稿的 `IssueDraftPayload` 与 `IssueCreate` 今天的 11 个键相同，同样没有守卫（S08 的线索；它存的又是线上的形状，见 S08-05）。
- **建议**：把 `issue_shapes_test.go` 的比对写成一张表（“Y = X 加这几个属性”），把上面各组列进去；一个测试、几十行。工作量：小。
- **裁定核对**：M0/P3 spec 第 276 行、M2 设计 3.11 第 567 行与 5.2 第 1045 行（为什么不用 `allOf`，`ApiTokenCreated` 就是照这条整段写出的），M7/P2b spec（`IntakeIssue` 的形状与 R12 的守卫），M8/P2c spec 第 106–109 行（Webhook 两个形状的钉住）。没有“其余各组不需要守卫”的裁定。

### S14-06 “谁能调”只在散文里，前端把规则表手抄了十来处

- **位置**：规则的唯一出处 `server/internal/modules/access/domain/rules.go:50-262`；契约里的表达是每个操作说明开头的一句英文（如 `api/modules/navigation.yaml:85`“For the workspace's admins and members, not its guests”）；前端的拷贝（S18、S21 给的线索，本次看了前两个文件）：`web/apps/web/core/lib/favorites-gate.ts:16`、`views-entry.ts:19`、`:32`、`:44`、`:54`、`intake-entry.ts:18`、`planning-switch.ts:62`，`web/apps/web/core/store/user/permissions.store.ts:132`，`web/apps/web/core/store/asset/content-view.ts:63`、`upload-policy.ts:30`、`image-source.ts:53`。
- **现状与证据**：回答里与权限有关的只有调用者自己的角色（`Workspace.role`、`Project.member_role`）与 `guest_view_all_features`。哪种角色能做哪件事，调用方要么读散文，要么先调再看 403。前端的每个入口各写一个按角色判断的函数，注释里写着“as nerve's favorite.read and favorite.write decide”，与服务端只靠这句注释对应。
- **代价**：下一次改授权矩阵（比如允许访客建视图，或收紧收藏），要改规则表、矩阵的期望、契约的说明，再在前端找出这十来处；前端这一侧没有守卫，会错成“入口显示了、点下去 403”或“接口许了、入口不出现”。第三方没有散文之外的依据。
- **建议**：规则表本身是纯数据。照 `api/testdata/` 已有的做法（同一份样例 Go 与前端各有测试读），把它导出成 `api/testdata/access-rules.json`，Go 一侧一个测试守着它等于 `rules`，前端的每个 gate 函数一个测试对着它核。要不要进一步在回答里下发能力位，是可以以后再加的非破坏性改动，不急。工作量：中。
- **裁定核对**：`v0-design.md` §6.5、M3 设计 3.4（规则集中在一处）、7.2（前端的类型来自契约，不设转换层）。没有找到关于“前端怎样得知规则”的裁定。属 S17 的那一半（前端散落的位置与合并方式）由 S17 定。

### S14-07 发布后改名即破坏的一组小事

合并成一条，都是清理项；单独看都不值得挡发布，但现在改是改一处，发布后改是改契约。

- **枚举的写法四种**：小写下划线（多数）；大写（`AssetPurpose`，`api/modules/asset.yaml:286`；`NavigationControlPreference`，`workspace.yaml:746`）；连字符（`ModuleStatus` 的 `in-progress`，`planning.yaml:1122`；`Theme`，`identity.yaml:539`）；界面文字（`OrganizationSize` 的 `Just myself`，`workspace.yaml:595`）；另有整数的（角色 `workspace.yaml:591`、`ProjectNetwork` `project.yaml:915`）。多是 Plane 的原值。
- **同一个意思几个名字**：`owned_by_id`（视图 `navigation.yaml:546`、迭代 `planning.yaml:942`、描述版本）对 `owner_id`（Webhook，`webhook.yaml:395`）；次序字段 `sort_order` 对 `sequence`，而 `sequence` 在状态上是小的在前（`project.yaml:1413`）、在收藏上是大的在前（`navigation.yaml:724`）；`sub_issues_count`（`issue.yaml:2358`）对 `link_count`、`attachment_count`，显示属性里又叫 `sub_issue_count`（`common.yaml:205`）；`expired_at` 是“到期时刻”、`last_used` 没有 `_at`（`identity.yaml:633`、`:637`）；布尔有 `is_active`、`default`、`accepted`、`cycle_view` 四种写法。
- **路径与名字**：资产的路径参数叫 `{id}`（`asset.yaml:76`），别处都是 `{issue_id}` 这样；集合的 schema 有 `…List` 与 `…Collection` 两种后缀（`issue.yaml:2968`、`planning.yaml:1395`），部分更新有 `…Update` 与 `…Patch`；三个附件列表的 `operationId` 是 `get…Attachments`（`issue.yaml:16`、`:47`、`:78`），别的列表是 `list…`。schema 名与 `operationId` 会成为生成的客户端里的类型名与方法名。
- **死字段**：`WorkspaceInvitation.accepted`（`workspace.yaml:791`）恒为 false，说明里自己也写了，前端不读（S05 的线索）；`LogoEmoji.url`（`common.yaml:144`）接口收、存、回，页面从不渲染（M3 设计 8.5）。
- **没有枚举的词表**：`IssueListDisplayFilters` 的 `layout`、`group_by`、`order_by` 与 `calendar.layout`（`common.yaml:167-185`）是裸字符串，合法的词只在服务端（`shared/list_settings.go` 与 issue 的 `ListSettings`），说明里没有列；`IssueActivity.verb`、`field`（`issue.yaml:3359`）、`WebhookChange.field`（`webhook.yaml:695`）、`NotificationIssue.state_group`（`notification.yaml:362`）、`IssueDraftPayload.priority`（`issue.yaml:2201`）同样。第三方写不出一份合法的显示设置，也不知道动态有哪些 `field`。
- **公开说明里的内部引用**：10 处，如“(M2 design 4.2, M8 §14)”（`identity.yaml` 的三个 `email`、`workspace.yaml` 的 `InvitationCreate.email`）、“(M8 §15 D3)”（`listStates`）、“(M3 design 5.2)”（`MemberUser`）、“Must match httpserver.Problem”（`common.yaml` 的 `Problem`、`FieldError`）。文档页上原样显示。
- **建议**：发布之前过一遍，能改的改（死字段、`{id}`、三个 `operationId`、`…Collection`/`…Patch` 的后缀、内部引用、给词表补上枚举或在说明里列全）；照搬 Plane 而不打算改的（整数的角色、几种枚举写法、`sequence` 的方向）在 `plane-diff.md` 或契约的总说明里写一句“沿用”，免得以后当成疏漏。工作量：小到中（改名要连前端的生成类型一起动）。
- **裁定核对**：`v0-design.md` §3.1（字段 snake_case）、§3.6（关联字段带 `_id`）；M3 设计 3.8、8.5（`accepted`、`emoji.url` 的来历）；redocly 配置里关掉的几条规则各有理由（`api/redocly.yaml:14-33`）。没有关于枚举写法与 schema 后缀的约定。

## 4. 架构与 SOLID

### 4.1 逐操作的授权小结

169 个操作全部在内。“矩阵”一栏是该操作在权限矩阵里的行数（探针导出，共 407 行）；“谁能做”取自规则表与矩阵第一行的格。项目级的规则里“管理员”指项目管理员，或是项目成员（角色不限）的工作区管理员；工作区的管理员不是项目成员时看得到项目但项目级的操作一律 403。访客规则（OwnOnly：项目的访客、项目没开 `guest_view_all_features`）对别人的工作项及其下的一切答 404，先于 403。

| 模块 | 操作 | 判定动作 | 谁能做 | 看不到 / 不能做 | 矩阵 |
|---|---|---|---|---|---|
| identity | `register`、`login`、`refreshTokens`、`logout` | 公开，不经 `Authorizer` | 任何人；限流与时间侧信道见 S04 | — | 豁免（账户级） |
| identity | `getMe`、`updateMe`、`deactivateMe`、`changePassword`、`getProfile`、`updateProfile`、`listApiTokens`、`createApiToken`、`revokeApiToken` | 只作用于调用者自己 | 任何有效凭据（PAT 在内） | 别人的令牌 404 `identity.api_token_not_found` | 豁免（账户级） |
| instance | `getInstance`、`listTimezones`、`getOpenApiDocument` | 公开 | 任何人 | — | 豁免（公开） |
| audit | `listApiCalls` | 只读调用者自己的行 | 任何有效凭据 | 别人的 `api_token_id` 给空页 | 豁免（账户级） |
| workspace | `listWorkspaces`、`createWorkspace`、`checkWorkspaceSlug` | 账户级 | 任何有效凭据；建工作区受实例开关 | 开关关着 403 `workspace.creation_disabled` | 1、2、1 |
| workspace | `acceptWorkspaceInvitation`、`declineWorkspaceInvitation` | 账户级：令牌加邮箱一致 | 受邀邮箱的账户 | 令牌不对 404；邮箱不一致 403 `…email_mismatch` | 2、2 |
| workspace | `getWorkspaceInvitation` | 公开：链接的令牌即凭据 | 持链接者 | 其余一律 404 | 豁免，另有专门的测试 |
| workspace | `getWorkspace`、`listWorkspaceMembers`、`leaveWorkspace`、`getWorkspacePreferences`、`updateWorkspacePreferences` | `workspace.read`、`workspace_member.list`、`workspace.leave`、`workspace_preferences.*` | 管理员、成员、访客（访客看不到任何邮箱） | 非成员 404 | 1、1、2、1、1 |
| workspace | `updateWorkspace`、`deleteWorkspace`、`updateWorkspaceMember`、`removeWorkspaceMember`、邀请的列、建、改、删 | `workspace.update`、`.delete`、`workspace_member.update`、`.remove`、`workspace_invitation.*` | 工作区管理员 | 成员、访客 403；非成员 404 | 1、1、2、3、1、3、1、1 |
| project | `listProjects`、`listWorkspaceStates`、`listWorkspaceLabels` | `project.list`、`workspace_state.list`、`workspace_label.list` | 三种角色；内容按各自看得到或加入的项目过滤 | 非成员 404 | 2、1、1 |
| project | `createProject`、`checkProjectIdentifier` | `project.create`、`project_identifier.check` | 工作区管理员、成员 | 访客 403；非成员 404 | 3、2 |
| project | `getProject` | `project.read`（看得到即可） | 项目成员、工作区管理员、公开项目的工作区成员 | 其余 404 | 2 |
| project | `joinProject` | `project.join`（看得到）加用例里的工作区角色 | 看得到项目的工作区管理员、成员 | 访客 403；看不到 404 | 2 |
| project | `updateProject`、`archiveProject`、`unarchiveProject`、`deleteProject`、`addProjectMembers`、`updateProjectMember`、`removeProjectMember`、状态的建、改、删、设默认、标签的建、改、删 | `project.update` 等、`project_member.*`、`state.*`、`label.*` | 项目管理员 | 看得到而不是：403；看不到 404 | 3、2、2、2、7、5、5、3、6、5、3、5、6、2 |
| project | `leaveProject`、`listProjectMembers`、`listStates`、`listLabels`、`getProjectPreferences`、`updateProjectPreferences` | `project.leave`、`project_member.list`、`state.list`、`label.list`、`project_preferences.*` | 项目的有效成员（访客在内） | 看得到而不是成员 403；看不到 404 | 2、1、2、2、1、2 |
| issue | `createIssue` | `issue.create` | 项目管理员、成员 | 访客 403 | 8 |
| issue | `getIssue`、`getIssueByIdentifier`（先在工作区判 `issue.search`）、`listIssues`、`listSubIssues`、`listIssueRelations`、`listIssueLinks`、`listIssueComments`、`listIssueReactions`、`listIssueActivities`、`getIssueAttachments`、`getCommentAttachments`、`subscribeIssue`、`unsubscribeIssue` | `issue.read`（`listIssues?archived=true` 是 `issue.archive`） | 项目的管理员、成员、访客，加访客规则 | 别人的工作项对 OwnOnly 404；看得到项目而不是成员 403 | 2、2、4、2、2、2、2、2、2、2、2、3、3 |
| issue | `updateIssue`、`addSubIssues`、`createIssueRelations`、`deleteIssueRelation`、链接的建、改、删 | `issue.update` | 项目管理员、成员 | 访客 403（自己的也是）；访客规则先答 404 | 20、6、7、4、4、4、4 |
| issue | `deleteIssue` | `issue.delete`（`AllowCreator`） | 项目管理员；创建者而仍是成员或管理员 | 其余成员、访客 403 | 5 |
| issue | `archiveIssue`、`unarchiveIssue` | `issue.archive` | 项目管理员、成员 | 访客 403 | 6、5 |
| issue | `createIssueComment`；`updateIssueComment`、`deleteIssueComment` | `issue_comment.create`；`issue_comment.write` 加作者（删：作者或项目管理员） | 管理员、成员、访客（看得到工作项的） | 不是作者 403 `issue.not_author` | 4、4、4 |
| issue | 工作项与评论的表情，加与去 | `issue_reaction.write` | 管理员、成员、访客 | 同 `issue.read` | 4、4、4、4 |
| issue | `listDescriptionVersions`、`getDescriptionVersion` | `issue_description_version.read` | 项目管理员、成员 | 访客 403（**S07-01：同样的内容经动态给了访客**） | 2、2 |
| issue | `searchIssues`、`listWorkspaceIssues`、`getIntakeCounts` | `issue.search`、`workspace_issue.list`、`intake.count` | 工作区三种角色；范围是调用者加入的未归档项目，各带 OwnOnly | 非成员 404 | 1、1、1 |
| issue | `listMemberIssues` | `member_issue.list` | 工作区管理员、成员；可见范围随调用者 | 访客 403；目标不是成员 404 `workspace.member_not_found` | 3 |
| issue | 草稿：`listDrafts`、`createDraft`、`getDraft`、`updateDraft`、`deleteDraft`、`publishDraft`、`getDraftAttachments` | `issue_draft.write` 加“本人的草稿”；转正另判项目的 `issue.create` | 工作区管理员、成员，各自的草稿 | 访客 403；别人的草稿 404 | 各 1 |
| issue | `submitIntakeIssue`、`listIntakeIssues` | `intake.submit`、`intake.read` | 项目的管理员、成员、访客（列表带 OwnOnly） | 看得到而不是成员 403 | 2、2 |
| issue | `triageIntakeIssue` | `intake.triage` | 项目管理员 | 其余 403 | 3 |
| issue | `updateIntakeIssue`、`deleteIntakeIssue` | `intake.update` 加提交者；`intake.delete`（`AllowCreator`） | 项目管理员；提交者（改：成员或访客；删：成员） | 其余 403 | 4、3 |
| planning | 迭代与模块的列、取、进度、模块链接的列 | `cycle.read`、`module.read` | 项目的管理员、成员、访客；计数与分布带 OwnOnly，冻结的进度不给 OwnOnly | 看得到而不是成员 403 | 5、2、4；6、2、4、2 |
| planning | 迭代的建、改、归档、恢复、转移；模块的建、改、归档、恢复；模块链接的建、改、删 | `cycle.write`、`module.write`，用例另拒 OwnOnly | 项目管理员、成员 | 访客 403；只看得到自己工作项的调用者也 403（是工作区管理员的项目访客在没开 `guest_view_all_features` 的项目里就是这样，开了则许） | 4、4、3、3、3；5、4、4、3；5、4、4 |
| planning | `deleteCycle`、`deleteModule` | `cycle.delete`、`module.delete`（`AllowCreator`） | 项目管理员；创建者而仍是成员 | 其余 403 | 3、4 |
| planning | 迭代页、模块页的个人显示设置，读与改 | `cycle.preferences`、`module.preferences` | 项目的有效成员 | 同上 | 2、3、2、3 |
| navigation | `listProjectViews`、`getView`（项目视图） | `view.read` | 项目的管理员、成员、访客；OwnOnly 只见自己的 | 别人的视图对 OwnOnly 404 | 1、2 |
| navigation | `createProjectView`；`updateView`；`deleteView` | `view.create`；`view.update` 加所有者；`view.delete` 加所有者或管理员 | 项目管理员、成员 | 访客 403；不是所有者 403 | 1、3、3 |
| navigation | `listWorkspaceViews`、`createWorkspaceView`（工作区视图的取、改、删同一组操作） | `workspace_view.*` | 工作区管理员、成员 | 访客 403 | 1、1 |
| navigation | 收藏的列、建、改、删 | `favorite.read`、`favorite.write` 加本人、目标此刻看得到 | 工作区管理员、成员 | 访客 403；别人的 404 | 1、4、1、1 |
| navigation | `listRecentVisits`、`recordRecentVisit` | `recent_visit.read`、`.write` 加目标此刻看得到 | 三种角色 | 看不到的目标 404（工作区管理员不是项目成员时也是） | 1、3 |
| notification | 列表、未读数、全部已读、单条修改 | `notification.read`、`notification.write` 加本人、此刻读得到 | 三种角色 | 别人的、此刻读不到的 404 | 1、1、1、2 |
| webhook | 列、取、投递记录；建、改、删、换密钥、测试投递 | `webhook.read`；`webhook.write` | 工作区管理员；投递记录只给渲染时的所有者 | 成员、访客 403；非成员 404 | 1、1、2；3、2、1、2、3 |
| asset | `createAsset`、`getAsset`、`deleteAsset`、`completeAsset`、`duplicateAsset`、`resolveAssetContent` | 没有自己的动作：按宿主问宿主模块（工作区 `workspace.read`/`.update`，项目 `project.read`/`.update`/`.create`，工作项 `issue.read`/`.update`，评论 `issue_comment.create`/`.write`，收集箱里的 `intake.update`，草稿与头像只认本人） | 随宿主 | 宿主看不到 404 `asset.not_found` | 2、1、1、1、1、1；另有 `asset_host_matrix_test.go` |
| asset | `listDraftAssetPreparations` | 草稿的所有者 | 本人 | 其余 404 | 1 |

对这张表的三点说明：

- 动作与契约说明、矩阵的格，三者我没有对出不一致的地方；M3 设计 9.2 的两张表逐行对了规则表（S04 留的线索），一致。
- 18 个没有行的操作都有出处：identity、instance、audit 整模块豁免，`getWorkspaceInvitation` 由一个点名的测试代替；豁免表里写错名字、多写、公开操作有行都会红（`permission_matrix_coverage_test.go`）。
- 矩阵证明的是“每种身份得到什么状态与码”。回答的**内容**对不同身份该不该不同（S07-01 就是这一类），矩阵只在行带 `check` 的地方核；这一层靠各模块自己的测试与本次第 6 节的逐条核对。

### 4.2 评价

- **好的做法，值得保留**：规则表加一个判定函数，默认拒绝；`ErrNotVisible` 没有码、迫使用例换成自己资源的 404；整程序的五条守卫（公开操作、路由、401、结构 400、参数 400）使新加的操作自动被覆盖；`api/testdata/` 的四份样例由 Go 与前端各自的测试读同一份，是“两边实现同一条规则”的正确做法；Webhook 的签名带测试向量并由测试核对。
- **契约的写法**：说明写得极细（拒绝的次序、锁、时刻都写了），对实现者是好事；对第三方偏难读，一段话里要自己找出“谁能调、会答哪些码”。S14-01 与 S14-06 的建议都是让这两样变成结构化的东西。
- **开闭**：加一个操作要动的地方是清楚的（YAML、根的 `paths`、handler、动作、规则、矩阵的行），漏哪一处都有守卫；加一个字段时的拷贝见 S14-05。

### 4.3 现在不改、发布之后要付代价的

| 事项 | 为什么发布后变贵 | 出处 |
|---|---|---|
| 动态里的描述新旧全文 | `IssueActivity.old_value`/`new_value` 的含义一经发布，拿掉描述就是改契约，也收不回已经被拉走的历史 | S07-01 |
| 封闭的回答与负载、封闭的枚举，没有兼容约定 | 以后每加一个字段、一种事件都可能打断严格的调用方 | S14-02 |
| 未知查询参数的三种回答 | 以后统一成拒绝，会让带多余参数的调用方变红 | S14-03 |
| 码的状态没有写下来 | 调用方会按观察到的状态写分支，之后任何调整都是静默的破坏 | S14-01、S14-04 |
| 命名、枚举写法、`operationId` 与 schema 名、死字段 | 改名即破坏；schema 名与 `operationId` 是生成的客户端的类型名与方法名 | S14-07 |
| 草稿存的是创建接口的线上形状 | 契约一改，旧草稿读不出 | S08-05 |
| 冻结的进度存的是实时进度的类型 | 进度加字段，旧快照读不出 | S10-01 |
| 集合型的列表不分页（成员、项目、标签、子工作项、关联、视图等，回答是 `{data}`） | 已有裁定并写明“以后要分页是接口的改动”（`v0-design.md` §3.4）；这里只是列进清单，其中 `listWorkspaceLabels`、`listWorkspaceMembers`（含已结束的）最先会长大 | 裁定 |
| 路径里的 `/api/v0` 与 v1 时整体改名 | 已有裁定（§1.3、§3.1） | 裁定 |

以后可以不破坏地加、所以不急的：幂等键（S24 的线索：普通新建没有；`duplicateAsset` 的说明自己写了“应答丢失后重试会多出一份”）、能力位、`expand`、乐观锁（§3.6 裁定 v0 不做）、PAT 的范围、限流的回答头。

## 5. 测试

- **权限矩阵**（`bootstrap/permission_matrix_*_test.go`，约 9900 行代码、407 行矩阵、25 种调用者的列）是这一片最有价值的测试：经真实的组合与库、逐格断言状态与码；覆盖守卫有自己的反例测试（`TestMatrixViolationsCatchesEachGap`），连“一行悄悄测了别的操作”“一格打到了别的工作区”都会红。身份的设计考虑到了容易漏的几种：是工作区管理员的项目访客、以前的成员、公开项目的非成员、已删除的工作区。
- **契约测试**：回答按 `dist` 的 schema 严格校验，请求在发出前也校验，文档里的默认值与服务端的默认值一一对应。守不住的两样见 S14-04（码的可达与状态）与 S14-05（手抄的形状）。
- **重复**：模块的 handler 测试为了满足“每个码答一次”，每个操作都有一张“替身错误 → 期望的 JSON”的表，逐字钉着 `detail` 的英文；这些表与整程序测试里真实答出的回答重叠，改一句文字要改很多处。属 S33 的范围，这里只指出它与 S14-04 是同一件事的两面。
- **缺的**：没有一个测试把“一个码只有一个状态、一份文字”钉住；没有测试核文档页上看得到错误码（因为确实看不到）。

## 6. 核过、没有问题的

1. **操作与动作的对应**：169 个 handler 各调一个同名的用例；83 个动作常量每个都有使用处，`TestEveryActionHasARuleAndEveryRuleAnAction` 通过；没有找到不经判定、又不是“只作用于本人”的用例。
2. **规则表对 M3 设计 9.2**：工作区级 11 行、项目级 11 行逐行对过，一致（S04 的线索）。M4 之后各 M 的行对的是契约的说明与矩阵的格，一致。
3. **`ErrNotVisible` 没有码**（S01 的线索）：每个操作在矩阵里都有“从来不是成员、已移出、工作区已删除”三格并期望具体的 404 码，项目级的行另有“私密项目的非成员、工作区访客、以前的成员”三格；漏换成自己资源的码会以空码的 404 落在这些格上而红。
4. **404 与 403 的次序**：归档 409、开关 409 都在判定之后（矩阵有归档项目的三列专门守着）；值的 422 在目标之前、只看请求本身，外人学不到目标是否存在；公开项目的非成员对其中的工作项得到 403 而不是 404，他本来就看得到并能加入这个项目，不算泄露；访客对存在的草稿、工作区视图、Webhook 的 id 得到 403 而不存在的是 404，id 是随机的 UUID，不构成枚举。
5. **通知**：指向另一个工作项的变化只存 id，读时按读的人此刻的可见给名字（`notification/domain/changes.go` 的 `updatedItem`、`relationItem`）；描述与评论的 HTML 不进任务参数与快照；读、改单条都按此刻读得到与访客规则过滤。
6. **搜索**：工作区判定、可见项目、来源工作项的各种“看不到”都是同一个 404，标识的匹配只在可见范围里做（`search_issues.go`）。
7. **收藏、最近访问**：目标此刻看不到的不列、改与删答 404；记录最近访问对“工作区管理员不是项目成员”的项目同样 404（契约与矩阵一致）。
8. **附件地址**：签出的地址在到期前是持有者凭据（至多到下一个整点之后），权限收回后仍可用，契约写明（`asset.yaml` 的 `resolveAssetContent`），是 M5 设计 §3.3 的裁定。
9. **Webhook 负载**：只有工作区管理员能拥有，事件按所有者此刻读得到才渲染；`parent_id`、`duplicate_to_id` 给存储的 id 不隐藏、变化里对别的资源只给 id 不给名字，契约写明，是 M8 设计 3.2 的取舍。
10. **计数**：迭代、模块的各计数与分布、收集箱的待处理数、`sub_issues_count`、列表的各级 `total` 都带 OwnOnly（S07、S10 逐条核过，契约说明一致）；`Workspace.total_members`、`Project.member_ids` 对看得到的人公开，后者是 M3 设计第 561 行的裁定（卡片上的头像）。
11. **访客读不到归档的工作项列表，却能按 id 读归档的工作项**：两边都写在契约里，前者是 M4 设计 3.4 的规则表（第 230 行，照 Plane）定的；没有保密的意图，不报。
12. **绑定先于认证**（没有令牌时参数错也答 400/422）：契约写明，只暴露契约本身，不暴露数据。
13. **描述的 500000 个字符与 1 MiB 的请求体**：三字节的字符到约 35 万个就先撞 413，M4 设计第 393 行明写“请求体的上限 1 MiB 照旧”并登记了差异，上限可配；契约没有写这层关系，已并进 S14-01 的“没写的限制”。
14. **契约声明的码与 Go 里的码**：并集对过，契约里的每个码在 Go 里都有，Go 里接口能答的码契约里都有；`server_busy` 的三个来源（写闸门、锁等待、argon2 的并发上限）与声明它的操作对得上，项目的 `archive`、`join`、`create` 不进闸门、也没有声明它。
15. **`Asset.size` 的上限 104857600 写死在契约里**：与配置能设的最大值相同（`platform/config/files.go:34`），不会出现配置许而契约不许的大小。
16. **回答里账户 id 的可空**与库的外键动作一致（`SET NULL` 的可空，`CASCADE` 的不可空）；v0 不物理删除账户。
17. **显示属性与筛选键在四张表的 CHECK 各写一遍**（S02 的线索）：项目、迭代、模块、视图四处各有写满全部属性的测试（`bootstrap/project_issue_preferences_test.go`、`planning/adapter/postgres/preferences_test.go`、`project/adapter/postgres/preferences_test.go`、`bootstrap/navigation_views_round_trip_test.go`），漏改一张表会在写时违反 CHECK 而红。
18. **`listMemberIssues` 只回答调用者是成员的项目里的工作项**（S20 的线索）：契约与矩阵的 `check` 都这样写；前端“遇到本地没有角色的项目就整页拒绝”的做法在成员关系刚变的一瞬可能触发，属 S20。

## 7. 复核

复核者没有看过审查过程。本片没有阻塞与重要级的发现；六条“一般”全部核了（S14-03 最接近缺陷，先核它），“轻微”的 S14-07 照第 8 节不核。每条先只看位置自己推，再对照审查者的说法。

**跑过的**（都不要库；探针与变异的文件都在 `.superpowers/sdd/final-reviews-1224/tmp/S14-verify/`，经 `-overlay` 带入，源码树没有动）：

- `go test -short -p 2 -overlay …/overlay.json -run TestS14VerifyCyclesQuery -v ./internal/modules/planning/adapter/http`、`-run TestS14VerifyIssueListQuery -v ./internal/modules/issue/adapter/http`：两个只读探针，用包里已有的 `newServer` 与替身用例，打印七种查询串各得到什么。
- 四个“改一个码的种类”的变异（`overlay-mut.json`、`overlay-mut3.json`）：`identity`、`asset`、`workspace`、`issue` 四个模块的 `adapter/http` 测试各红一个。
- 一个“列表行的转换漏抄一个字段”的变异（`overlay-mut2.json`）：`-run TestListCycles ./internal/modules/planning/adapter/http` 红两个。
- 一段脚本对 `server/internal/platform/apidoc/openapi.json`（打包后的契约）重数操作、码的声明、封闭对象与带查询参数的操作。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S14-01 | 成立（其中一句不成立） | 一般 | 读 RapiDoc 源码与打包物；脚本重数；跑变异 | 文档页不显示码、契约里没有“码 → 状态”都属实，数字逐个对上。“码换了状态没有任何守卫提醒”不成立：审查者举的四个码，改种类后 handler 测试全红 |
| S14-02 | 成立 | 一般 | 脚本重数；读裁定 | 200 个对象 schema（连内联的共 202 个）没有一个开放；向前兼容的话全契约只有 `webhook.yaml:324-326` 一处。`v0-design.md:142-143` 许 v0 期间不兼容地改，所以不升级 |
| S14-03 | 成立（范围与裁定各更正一处） | 一般 | 跑探针；脚本重数；读裁定 | 七种查询串的回答与审查者写的逐条一致。但“其余全部操作不理”里有 147 个操作根本不取查询参数，拼错会静默换结果的筛选只有 5 个操作；`listRecentVisits` 的不理有阶段裁定 |
| S14-04 | 成立但降级 | 轻微 | 读规则、判定、两个用例与迁移；跑变异 | 两处走不到的 `forbidden` 属实。“码换状态没有测试提醒”“同码几份没有守卫”不成立（handler 测试逐字钉着状态与文字，四个变异全红）；“由替身满足”是 M2 设计 3.11 定的做法。剩下的实际代价是两处多余的声明 |
| S14-05 | 成立但降级 | 轻微 | 跑变异；读各组的 handler 测试与 `webhook_contract_test.go` | 审查者举的场景（给迭代加字段、漏一处没有测试红）跑出来是红的。列的十来组里至少五组有行为层的守卫；真正没有的是 `ApiToken`/`ApiTokenCreated` 与请求一侧的几组 |
| S14-06 | 成立（代价的数法更正） | 一般 | 读 gate 函数与调用处；数 `allowPermissions` | 接口不下发能力、前端照抄规则、没有对着规则表的守卫都属实。但审查者举的“允许访客建视图”在前端只改一处；真正散开的是 72 处内联的角色名单 |
| S14-07 | 未核 | 轻微 | — | 轻微不核 |

### 各条的依据

**S14-01**

- RapiDoc 15.0.0 的 `src/` 与 `dist/rapidoc-min.js`、`rapidoc-flow-min.js` 里 `x-problem` 都是 0 次；按名字读的扩展是固定的一组（`x-internal`、`x-hidden`、`x-badges`、`x-tagGroups`、`x-code-samples` 等），唯一的 `startsWith("x-")` 在 `src/utils/schema-utils.js:146`，判的是 schema 是否只有注解。`web/apps/web/app/(all)/api-docs/renderer.tsx:37-51` 把文档原样交给 `loadSpec`（`:47`），没有二次加工。没有在浏览器里打开页面（`127.0.0.1:8090` 不许碰），把握与审查者相同。
- 重数：169 个操作，错误回答每个只有一条 `default`（169 条）；`x-problem-codes` 共 667 处声明、87 个不同的码，207 处在该操作自己的说明里找不到码的名字，涉及 72 个操作（`updateMe`、`login`、`listProjects` 的例子都对）。
- M8 设计的验收 K11（`M8-design.md:42`）只要求文档页“列出全部操作与 `webhooks:` 的负载”，没有要求显示码，所以不是违背验收，级别不升。
- **不成立的一句**（“把 `identity.current_password_incorrect` 从 422 改成 403 没有任何守卫会提醒”）：经 overlay 把 `server/internal/modules/identity/domain/errors.go:27` 的 `KindInvalid` 改成 `KindForbidden`，`TestChangePasswordProblems/wrong_current_password` 红（`identity/adapter/http/me_test.go:236` 用真实的 `domain.ErrCurrentPasswordIncorrect` 并断言 422）。同样改 `asset/domain/asset.go:22`（`asset.not_uploaded`）、`workspace/domain/errors.go:16`（`workspace.creation_disabled`）、`issue/domain/errors.go:29`（`issue.not_author`），`TestAssetBusinessProblemMapping`、`TestCreateWorkspaceRefusals`、`TestCommentWritesHTTPRefusals` 各红。状态是被测试钉着的；缺的只是“写进契约给外人看”。建议里“加一个测试守着码的状态”可以不做，“把状态导出进契约”仍然成立。

**S14-02**

- 脚本：`components.schemas` 230 个，其中对象 200 个，全部 `additionalProperties: false`；连内联对象共 202 个，没有一个开放；`webhooks:` 24 项。契约全文里 “ignore” 只有 3 处，与向前兼容有关的只有签名头那一处。
- 这是一句话能定的约定，不是今天的错误行为；`v0-design.md:142-143` 明写 v0 期间允许不兼容的修改、v1 起才承诺，所以维持一般。

**S14-03**

- 探针的结果（替身用例记下 handler 传给它的值）：

  | 查询串 | `GET /projects/{id}/cycles` | `GET /projects/{id}/issues` |
  |---|---|---|
  | `?archive=true` | 200，用例收到 `archived=false` | 422 `validation_failed`，`archive` 的 `not_allowed` |
  | `?archived=true;x=1` | 200，用例收到 `archived=false` | 400 `bad_request` |
  | `?archived=1` | 200，用例收到 `archived=true`（`TRUE`、`t` 也是） | 422，`archived` 的 `not_allowed` |
  | `?archived=yes` | 400 `bad_request`，`archived` 的 `invalid_format` | 422 |
  | `?archived=true&archived=false` | 400 `bad_request` | 422 |

  与审查者写的一致。上游没有挡：`platform/httpserver` 里没有任何读原始查询串的代码，生成的绑定（`planning/adapter/http/gen/server.gen.go:1331-1336`）只取 `archived` 一个名字。
- **范围更正**：契约里带查询参数的操作只有 22 个，全是 GET。严格的 11 个（加上不带参数也查的 `getNotificationUnreadCount`、`markAllNotificationsRead` 是 13 个，与审查者的数相同）；不严格的 11 个里，6 个只有 `limit`/`cursor` 或必填的 `token`，**有筛选参数、拼错就静默换结果的只有 5 个**：`listProjects`、`listCycles`、`listModules` 的 `archived`，`listRecentVisits` 的 `entity_type`，`listApiCalls` 的 `api_token_id`。“169 个里只有 13 个严格”里另外 147 个操作不取任何查询参数，多带一个参数对它们没有含义；标题里“多数（一半）的列表”说大了。
- **裁定更正**：审查者写“没有‘别的操作故意不理未知参数’的裁定”。有一条：`docs/v0/M7-collaboration/specs/P3d-recents.md:82`——“查询的未知参数照 navigation 的集合型列表忽略，不加查询守卫”。`listRecentVisits` 的不理是有意的。它是阶段级的局部决定，没有覆盖其余四个操作，也没有讲“为什么这里可以丢筛选”；所以发现仍成立，只是改的时候要连这条一起改。
- 不升级：要调用方自己拼错才触发，而且忽略未知参数是 HTTP 接口的通行做法；不一致本身是发布前定一条约定的事。同一个草稿对访客 403 与 404 的那一句只对了审查者导出的矩阵（`tmp/S14/matrix.tsv:107`、`:111`、`:269`），矩阵要库，没有跑。

**S14-04**

- 两处走不到的 `forbidden` 属实：`access/domain/rules.go:181`、`:186` 两个动作三种角色全许；工作区级的判定只在角色不在名单里时答 403（`access/domain/decide.go:58-67`）；`migrations/sql/00007_workspace_workspace_members.sql:10` 有 `CHECK (role IN (5, 15, 20))`；两个用例里没有别的 403 来源（`issue/app/search_issues.go:46-52`，其后各种看不到都是 404；`issue/app/count_intake.go:58`）。
- “由替身满足”属实（`apitest/problems.go:129-147`），但这正是 M2 设计 3.11 与 `README.md:90` 定的做法，审查者也引了。
- **不成立的两句**：① “一个码换了状态……不会有任何测试提醒”——见 S14-01 的四个变异，全红。② “同一个码几份……没有守卫”——各模块的 handler 测试把自己那一份的状态与 `detail` 逐字钉着（如 `issue/adapter/http/search_issues_test.go:62-65`），哪一份走样哪个模块的测试红；没有的只是一个集中的测试。
- 所以剩下的是两处多余的声明（调用方多写一个永远走不到的分支），加上“这条守卫证明的是 handler 的映射、不是可达”这个认识。前者是清理项，后者是已裁定的设计；降为轻微。建议 ①（删两处声明与对应的替身用例）照做即可。

**S14-05**

- 变异：经 overlay 把 `planning/adapter/http/cycles.go:124-140` 的 `cycleListItem` 里 `SortOrder: b.SortOrder`（`:131`）去掉（“YAML 都抄了而转换漏一处”，数字以零值通过校验），`TestListCycles` 与 `TestListCyclesAnswersTheNumbers` 都红。原因是列表行的期望不是另写的字面量，而是由单个读取的 JSON 派生的：`list_rows_test.go:16-44` 的 `withFields`、`uncountedCycle`、`uncountedModule` 取 `cycles_test.go:62-71` 的 `sprintJSON`、`backlogJSON` 再加计数。给迭代加字段时这两个常量必须改（否则 `TestCreateCycle` 等先红），列表的期望随之带上新键；`CycleListItem` 的 YAML 漏抄则回答少一个键，同样红。模块相同。
- 另有行为层守卫的几组：`Webhook`/`WebhookWithSecret`（`webhook/adapter/http/handler_test.go:221` 的 `withSecret` 由 `hookJSON` 派生）；`Progress`/`FrozenProgress`（`planning/adapter/http/progress_test.go:127-131` 的期望取 `domain.EncodeFrozen` 的结果）；五份事件封套（`bootstrap/webhook_contract_test.go:96-134` 核每个封套的 `type` 与 `data` 的两种形状，其后的 `TestWebhookContractTakesWhatTheDomainSends` 让领域真实发出的负载过每一个封闭的封套）。
- 真正没有守卫的：`ApiToken`/`ApiTokenCreated`（`identity/adapter/http/api_tokens_test.go:76-77` 与列表的测试各写各的字面量），以及请求一侧的 `IssueCreate`/`IntakeIssueCreate`/`IssueDraftPayload`、`IssueUpdate`/`IntakeIssueUpdate`、四份筛选（这几组与 `FrozenCounts` 没有逐一跑，只确认没有按名字比对 schema 的测试）。请求一侧漏抄的结果是那个操作对新字段答 400，用到就看得见，不是静默的错回答。
- “只有两组有守卫”只对“逐属性比对 schema 的测试”成立；按“漏抄会不会有测试红”算，十来组里至少五组会红。审查者的建议（一张比对表）仍然可取，但剩下的是给三四组补守卫，降为轻微。

**S14-06**

- 属实的部分：回答里与权限有关的只有角色与 `guest_view_all_features`；前端的 gate 函数靠注释与服务端的规则对应（`core/lib/favorites-gate.ts:16-18`、`views-entry.ts:19-56`）；它们各有 vitest，但钉的是手写的期望，不是规则表；没有找到“前端怎样得知规则”的裁定。
- **代价的数法更正**：审查者举的“允许访客建视图”在前端只改一处——`views-entry.ts:32-34` 的 `viewsCreatableBy`，四个使用处（`views-list.tsx:53`、项目视图列表页的 `header.tsx:67`、`use-project-view-saving.ts:58`、`power-k/config/creation/command.ts:90`）都读它；“十来处”是十来种能力各一个函数，不是一条规则十来处。真正散开的是审查者没有数的那一层：`allowPermissions(` 在非测试代码里 72 处、68 个文件，角色名单写在调用处（`[ADMIN, MEMBER]` 39 处、`[ADMIN]` 26 处），改“谁能建工作项”这类老规则要在这 72 处里逐个认。归 S17 的那一半按这个数来定。级别维持一般。

### 补充发现

没有。核的过程中没有撞见审查者漏掉的阻塞或重要级缺陷；`decideWorkspace`、`decideProject`、搜索与收集箱计数两个用例、四个模块的 handler 测试都是为上面几条读的，没有读出与第 4.1 节的表不一致的地方。
