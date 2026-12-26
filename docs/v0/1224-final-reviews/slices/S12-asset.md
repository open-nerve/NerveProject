# S12 文件

## 1. 范围与读法

被审的树是 `6aa1afaa`。路径都相对 `server/internal/modules/asset/`，出了这个目录的写全路径。

- **源码全读**：清单里的 110 个文件、7092 行（domain 8、app 35、adapter 59、模块根 8，其中 8 个 `.sql`），没有略读的。
- **测试**：71 个文件、10831 行。先看了全部文件名与 139 个测试函数名；全文读了 18 份、3118 行：`app/` 的 `access_test`、`read_test`、`publication_test`、`purge_test`、`draft_preparations_test`、`storage_contract_test`、`storage_s3_contract_test`，`adapter/http/` 的 `budget_test`、`read_test`，`adapter/local/` 的 `sign_test`、`object_test`，`adapter/s3/fault_test`，`adapter/river/workers_test`，`adapter/postgres/` 的 `cleanup_test`、`cleanup_progress_test`、`cleanup_retry_test`、`attachments_test`，`domain/metadata_test`。另读了五份的一部分，约 500 行（`local/list_test` 的坏布局一段、`postgres/s3_recovery_process_test` 前 120 行、`postgres/rows_test` 的夹具、`app/image_bindings_test` 前 140 行、`http/transfer_test` 的 60–200 行）。其余 48 份只看了函数名。
- **出切片跟读**（只为判断本片的发现，发现仍记在代码所在处）：`server/internal/bootstrap/` 的 `asset_access.go`、`assets.go`、`asset_images.go`、`asset_ports.go`、`asset_parent_reader.go`、`asset_deletions.go`、`asset_attachments.go`、`gate.go`；`issue/app/asset_access.go`、`project/app/asset_access.go`；`platform/httpserver/transfer.go`、`platform/config/files.go`、`platform/gate/gate.go`、`platform/ratelimit/ratelimit.go`、`platform/jobs/jobs.go`；`server/migrations/sql/00034_asset_file_assets.sql`；`server/configs/config.yaml`；`e2e/fixtures/server.ts`；前端 `core/components/assets/profile-image.tsx`、`core/services/asset.service.ts`；River v0.47.0 的 `internal/retrypolicy/default.go`。
- **文档**：M5 设计全文；`specs/P2-recovery.md`、`specs/P2-access.md`、`specs/P4-image-access.md` 全文；`specs/P1-local-storage.md` §2.5；`deploy/s3/README.md`；`M8-open-release/handoffs/M5-closeout.md`（M5-M8-01、02、05、06）；`M6-cycles-modules/handoffs/M5-closeout.md` 的 M5-M6-01；`M8-open-release/reviews/P7c-measure-agpl-review.md` §7。
- **扫描线索**：`findings.tsv` 里本片源码 42 条、测试 203 条，`clones.txt` 1 条，逐条看过；成了发现的只有 S3 `List` 的长条件（S12-09）与跨模块的端口拷贝（判为既定做法，见第 4 节）。
- **跑过**：
  - `go test -short -p 2 -count=1 -run TestLocalInventoryRejectsBadInputsAndLayout ./internal/modules/asset/adapter/local`，过。
  - 探针 `.superpowers/sdd/final-reviews-1224/tmp/S12/cleanup_probe_test.go`，经 `-overlay`（同目录的 `overlay.json`）放进 `asset/app`，`-run TestS12Probe -v`，过；输出见 S12-02。
  - 没有跑要 Docker 的测试，没有碰容器与 `127.0.0.1:8090`。

## 2. 结论

这一片是全仓里写得最谨慎的部分之一：签名、路径、对象不可变发布、两种时钟、恢复记录、失败关闭都有成文的裁定和有区分力的测试，没有找到越权、路径穿越、误删在用文件或会丢数据的并发缺陷，没有阻塞项。最要紧的一件是默认的本地存储下，显示图片与传文件共用一个按“传文件”定的限额（每 IP 每分钟 60 次、突发 20 次，全实例 16 个并发且不排队），而测试把这个限额调大了，默认值下“一页很多图”从没跑过（S12-01，重要）。其次是清理链路上三个彼此放大的问题：清理任务出持久错误后按 River 默认退避约三周才开下一轮（S12-02），确认失败三次的文件要等下一轮清理才能再确认（S12-03），本地发布对象不同步目录（S12-04）。结构上可以放心继续迭代，但加宿主种类与动对象状态规则时改动面偏大（S12-06、S12-07），核心的确认与复制两个用例在模块内没有测试（S12-08）。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S12-01 | 重要 | 缺陷 | 中 | 本地存储下图片读取与上传共用“每 IP 60 次/分、突发 20、全实例 16 并发不排队”的传输限额，一页图片多或多人同一出口 IP 时图片得到 429/503；测试把限额调大了 |
| S12-02 | 一般 | 缺陷 | 中 | 清理任务任一阶段出持久错误就进 River 默认退避（25 次、约 20 天），期间 rows 阶段也不再跑；清点遇一个坏项即整段停，tmp 永远到不了 |
| S12-03 | 一般 | 缺陷 | 中 | 确认或复制失败留下的候选只有每小时的清理能收；失败三次后这份文件最长一小时只得到 503，回答却写“稍后重试”、Retry-After 1 秒 |
| S12-04 | 一般 | 缺陷 | 中 | 本地存储发布对象时不同步目录，主机断电后已确认的资产可能指向不存在的对象 |
| S12-05 | 一般 | 性能 | 中 | 资产行“在锁下读”只有排他锁一条路：签发图片地址的读互相排队，清理每轮把每一行各锁两遍 |
| S12-06 | 一般 | SOLID | 中 | 宿主种类是手工枚举的封闭集合，散在十几处 switch 与并行的表里；加一种宿主有几处漏改不会报红 |
| S12-07 | 一般 | 架构 | 高 | 对象状态机的纯规则放在 app、散在各用例文件里；“已发布”的定义 Go 里 4 处、SQL 里 4 处；这些规则几乎没有直接的单元测试 |
| S12-08 | 一般 | 测试 | 高 | 确认、复制、申请、删除四个用例在模块内没有测试；`adapter/postgres` 的测试包成了整个模块的集成台，并用裸 SQL 给别的模块的七张表造数据 |
| S12-09 | 轻微 | 清理 | 高 | 清理项合并：阶段名的裸字符串与误导的命名、文件名与内容不符、跨模块拷贝的中间件、没人用的索引、超长行、几处脆的测试 |

### S12-01 本地存储下，图片读取与上传共用一个按“传文件”定的限额

- **位置**：
  - `adapter/http/transfer.go:74-79`（PUT、GET、HEAD 三条路由套同一个中间件）
  - `adapter/http/read.go:24-28`、`adapter/http/budget.go:15-24`（读也先占名额，占不到立即 503，没有等待）
  - `module.go:80-87`；`app/read.go:87-93`（读地址的到期统一对齐到整点）
  - 跨片：`server/internal/platform/httpserver/transfer.go:11`、`server/configs/config.yaml:217-218`
  - 测试里的限额：`server/internal/bootstrap/asset_fixture_test.go:41`、`e2e/fixtures/server.ts:42-47,110`
- **现状与证据**：local 是默认驱动。头像、工作区图标、项目封面、描述与评论里的图片，浏览器都是 `<img src="/static/local/{key}?payload=…">` 直接取（`web/apps/web/core/components/assets/profile-image.tsx:14-21`），每张图一次 GET。这个 GET 先过 `TransferMiddleware` 的 `limiter.Allow(IPKey)`，桶是 `file_transfer`，默认每分钟 60、突发 20（令牌桶，每秒回一个）；再由 `claim` 占全实例 16 个名额之一，占不到直接 503 `server_busy`。这组数是 P1 定的（P1 spec §2.5），那时只有上传与下载，图片显示是 P4–P7 才接上的。同一个地址在浏览器里可以缓存到到期（`private, max-age=剩余秒数`），但 `contentExpiry` 把所有读地址的到期对齐到 UTC 整点，过了整点每张图都换地址、都要重取。e2e 夹具的注释写着调大的原因：“Catalog stories upload many real files from one loopback address”，于是测试用 10000/1000；Go 的全程序测试用 `roomy`（600000/100000）；模块自己的 HTTP 测试给 `Register` 传的是空中间件。默认值只有 F18 的默认部署故事在用，那里只有几张图。
- **触发条件与后果**：
  1. 一个人：一页上有超过 20 张还没缓存的上传图片（例如成员页上 25 个传过头像的成员），第 21 张起得到 429，之后每秒只放行一张。
  2. 同一个出口 IP 后面的几个人（办公室 NAT；或反向代理没有配 `server.trusted_proxies` 时的全体用户）共用这一个桶；整点换地址时各自开着的页一起重取，更容易超。
  3. 全实例 16 个名额没有等待队列：经 HTTP/2 的反向代理时一页的图片并发发出，同时在途超过 16 个的读直接 503；有人在慢线路上传或下载大文件时名额被占几十秒，别人的图片也 503。
  
  结果是头像退回首字母，图标、封面、描述里的图片显示失败的占位（前端有一次自动刷新的预算，M5 P6 协议）。不丢数据。
- **建议**：读与写分开计。GET/HEAD 用单独的、宽得多的桶（量级参照 `ratelimit.authenticated` 的 1200/200），并发名额对读给一个短的等待或读写各一组名额。补一条默认限额下“一页 N 张图”的全程序测试（Go 一层即可）。工作量：中。
- **裁定核对**：P1 spec §2.5（数值与“无等待队列”）、M5 设计 §5.3、M8 的 `handoffs/M5-closeout.md` M5-M8-01（把限额写进部署文档）、README 配置参考。没有一处讨论过图片显示的请求量。P7c 记录 §7“失败闸门在同一个出口 IP 后的并发边界……设计如此”说的是认证失败的桶，不是这一个。没有在浏览器里实跑，前端降级之后的观感没有核，所以把握记中。

### S12-02 清理任务出持久错误后按 River 默认退避约三周才开下一轮

- **位置**：
  - `adapter/river/output.go:61-82`（错误原样交给 River）、`adapter/river/workers.go:36-50`（没有 `NextRetry` 与 `MaxAttempts`）、`adapter/river/jobs.go:13`（周期任务按状态去重，含 retryable 与 scheduled）
  - `app/cleanup.go:73-91`（三个阶段串在一件任务里，出错即返回）
  - 会一直错的地方：`adapter/local/inventory.go:87-89`（`objects/` 或 `tmp/` 下任何不合名的项）、`adapter/local/list.go:37-39,55-74`（对象目录布局不对）、`adapter/local/temporary.go:82-98`、`adapter/s3/inventory.go:50-54`（前缀下任何不是对象 key 的对象）
  - `adapter/local/object.go:176`（`RemoveAll` 不是原子的）
- **现状与证据**：清理一轮是 rows → objects → tmp → done，游标记在任务的 output 里。任一阶段返回错误，worker 记下游标后把错误返回；River 照默认策略重试：第 n 次失败后等 n⁴ 秒，最多 25 次（`river@v0.47.0/internal/retrypolicy/default.go:31-39,74-77`、`internal/rivercommon/river_common.go:16`），24 段等待合计约 20.4 天。重试从游标续跑，停在 objects 的任务不会回头再跑 rows；周期任务的去重状态含 retryable 与 scheduled，这期间新的一轮插不进来。清点对坏项是有意失败关闭的（P2-recovery §5），于是一个坏项让这一页每次都错。探针里对象目录只剩 `meta.json`（`RemoveAll` 删到一半进程退出就是这样），输出：

  ```
  first run: stage="objects" complete=false failed=1 err=invalid local object layout rows listed=1
  retry: stage="objects" err=invalid local object layout rows listed=1
  after Delete: stage="done" complete=true err=<nil>
  ```

  重试时 `ListRecovery` 没有再被调用，放在 `tmp/` 里的过期目录一直在，手工 `Delete` 那个 key 之后才走完。
- **触发条件与后果**：要一个持久的页级错误。本地：`objects/` 或 `tmp/` 里出现程序之外的东西（NAS 的 `@eaDir`、同步工具的标记文件、macOS 的 `.DS_Store`），或清点阶段删孤立对象时进程被杀、留下半个目录。S3：前缀下有别的对象，例如在控制台里“新建文件夹”留下的零字节 `prefix/`，去掉前缀后是空串，`ParseObjectKey` 不过。单个对象删除失败不算，游标会越过它。后果是清理从一小时一轮变成约三周一轮：失败的候选与 staging 不回收（S12-03 的“暂忙”随之拉长到同一量级），未绑定的准备件 7 天不过期，软删 60 天后的对象与墓碑不清，受它保护的父行也清不掉。除了任务的错误日志没有别的信号。机制是确定的；这类坏项多久出现一次没有数据，所以把握记中。
- **建议**：清理任务出错时结束这一轮，不要无限续这一轮：给两个 worker 定自己的 `NextRetry`（上限取 `cleanup_interval`）与较小的 `MaxAttempts`，用尽之后下一个周期从 rows 重新开始。可选的两步：tmp 不必排在 objects 之后；本地 `Delete` 先把对象目录改名进 `tmp/` 再删，半个目录就只会留在 tmp 里由 tmp 的清理收走。工作量：小（核心一步）。
- **裁定核对**：P2-recovery §5（坏项明确报错、不删）、§6（“对象故障保留记录且报错……重试继续邻域、下一周期重看”；“一次 sweep/purge 未结束会阻止相同 periodic job 重叠”）。失败关闭本身是裁定，不报。没有裁定的是“续这一轮”用的是 River 的默认退避、上限约三周。`deploy/s3/README.md` 只写前缀须独占，没有提文件夹标记。

### S12-03 确认失败三次的文件要等下一轮清理才能再确认，提示却是“稍后重试”

- **位置**：`app/complete.go:53-55,71-81`、`app/duplicate.go:63,75-85`、`domain/metadata.go:14-16`、`domain/asset.go:108-110`、`app/cleanup_rows.go:123-125`、`adapter/s3/store.go:72`、`app/complete_storage.go:17-37`；跨片 `server/configs/config.yaml:187-188`、`server/internal/platform/config/files.go:73`
- **现状与证据**：每次 complete 先在行上记一个候选（上限 3），再做外部段：把源整份读一遍算摘要、封存、把封存结果再整份读一遍，共用一个 `operation_timeout`（配置上限 10 秒）。外部段任何失败都把候选留在行上：存储超时、S3 的一次瞬时错误（SDK `RetryMaxAttempts: 1`，不重试）、客户端断线让请求的 ctx 取消。能把候选拿掉的只有 `asset.cleanup` 的 rows 阶段（`claimObjects`），默认一小时一轮。第四次 complete 在 `complete.go:53` 得到 `AssetBusy()`：503、`Retry-After: 1`、“Previous content attempts are still being recovered. Please retry shortly.”
- **触发条件与后果**：
  1. 存储抖动几秒，用户点了三次重试。之后存储好了，这个资产仍然 503，直到下一轮清理（最长 `cleanup_interval`；S12-02 触发时更久）。照提示每秒重试没有用。staging 明明还在，用户只能重新上传成一个新资产。
  2. `size_limit` 调大（`deploy/s3/README.md` 的样例就是 100 MiB）而 nerve 到 S3 的带宽不够在 10 秒里把文件读两遍时（100 MiB 约需持续 20 MiB/s），这样的文件每次都超时，永远确认不了，表现为“存储暂时不可用”。
- **建议**：
  1. 外部段失败时，在记候选的同一个模块里投一个只针对这个资产的回收任务（延迟到候选的 `SafeAfter`），把恢复时间从“下一轮清理”降到约一分钟。
  2. `AssetBusy` 的 `RetryDelay` 取最早一个候选的 `SafeAfter` 之后，而不是固定 1 秒。
  3. README 的配置参考写明 `size_limit` 与“确认要在 `operation_timeout` 内把文件读两遍”的关系。
  
  工作量：中。
- **裁定核对**：P2-recovery §1（“满额返回 503 asset.busy，不在 API 内做无界清理”）、§2（10 秒的吞吐边界“由 P3/M8 容量验收记录，不声称 100 MiB 在任意设备都可于 10s 确认”）、§7（lease 的代价）。满额返回暂忙与 10 秒边界都是裁定。这里报的是裁定没有写到的后果：恢复要等整轮清理，提示的重试间隔与实际不符，README 没有把边界告诉运维。

### S12-04 本地存储发布对象时不同步目录

- **位置**：`adapter/local/upload.go:71-87`（`data` 在 `:71`、`meta.json` 在 `:122` 各自 `Sync`）、`adapter/local/upload.go:127-141`（`Rename` 之后没有对 `objects/` 与临时目录 `Sync`）
- **现状与证据**：`writeObject` 对两个文件都做了 fsync，意图是落盘后才算成功；把临时目录改名进 `objects/` 之后没有 fsync 父目录。complete 的次序是：封存（改名）→ 读回校验（读的是页缓存）→ 数据库提交（WAL 是 fsync 的）。
- **触发条件与后果**：确认成功后的几秒内（ext4 默认约 5 秒提交一次日志，XFS 更久）主机断电或内核崩溃：数据库说 `final` 是这个 key，文件系统上改名没有落盘，对象不在 `objects/` 里。这个资产此后读取 404 `asset.object_not_found`，没有自愈的路径：已发布的资产不能再 complete，staging 过了安全期也被回收。只影响崩溃前几秒内确认的文件；进程自己崩溃不触发。没有做断电实验，按文件系统的语义推出，把握记中。
- **建议**：`publishObject` 改名成功后打开 `objects` 目录 `Sync()`，改名前对临时目录也 `Sync()` 一次。每写一个对象多两次目录 fsync。工作量：小。
- **裁定核对**：P1 spec、M5 设计 §5.3（“验证长度后原子发布”）、P2-recovery 都没有关于目录同步或断电的条文。

### S12-05 资产行“在锁下读”只有排他锁一条路

- **位置**：`adapter/postgres/queries/assets.sql:4-5`（唯一的带锁读，`FOR UPDATE`）、`app/image_reads.go:37-47`、`app/cleanup_rows.go:13-33`（每行一个事务，先锁再判断有没有事可做）、`app/cleanup_inventory.go:80-96`、`adapter/postgres/queries/assets.sql:21-22`（`ListRecovery` 无条件全表）、`app/read.go:69` 与 `app/access.go:71-107`（解析内容地址走写闸门与项目锁）、`server/migrations/sql/00034_asset_file_assets.sql:73`（没人用的索引）
- **现状与证据**：
  - `ReadBoundImages`（成员头像、工作区图标、项目封面的签发，各 owner 的读接口都调它）对每个资产行 `SELECT … FOR UPDATE`。这些读里父行取的是共享锁（P4-image-access §4 的 W(S)、P(S)），资产行却是排他的，因为 `AssetLocker` 只有这一个方法。
  - rows 阶段对表里每一行开一个事务、`FOR UPDATE` 锁住，然后才用两个纯函数（`applyDeletionFacts`、`claimObjects`）判断要不要改。绝大多数行（已绑定、没有 staging、没有候选、父都活着）什么都不用改。
  - 清点阶段再对每个超过 24 小时的对象所属的行锁一遍，只为读它的 key 集合；锁一放才去删对象，这把锁没有护住什么（key 不会被重新认领，P2-recovery §5）。
  - `GET /assets/{id}/content` 每张图一次请求，走 `Access.Within`：项目写闸门（默认每项目 2 个在途、排队 64、最多等 2 秒，`server/configs/config.yaml:158-161`）→ 账户锁 → 工作区共享锁 → 项目 N 锁 → 资产排他锁。
- **代价**：读同一个工作区的成员列表、项目列表的并发请求在头像、图标、封面的行上互相排队（单次 1000 个引用 P4 实测约 0.6 秒）。看带图的工作项要和这个项目的全部写抢同一个闸门、同一把项目锁，闸门满了图片 503。清理每小时做“资产总数 × 2”次行锁，行锁要改元组头、写 WAL，资产到十万、百万级时这是每小时几十秒到十几分钟的持续任务。下一次要给读加一种批量入口（缩略图墙、附件预览）时会直接撞上这些锁。
- **建议**：
  1. `AssetLocker` 旁边加一个共享锁的读（`FOR SHARE`）给 `ReadBoundImages` 与内容签发用；写者仍是 `FOR UPDATE`，签发与撤销的先后次序不变。
  2. 清点阶段改用普通读。
  3. rows 阶段先在快照的副本上跑一遍那两个纯函数，都说没事就不开事务。再进一步，`ListRecovery` 只取“未绑定且未删”“已删”“有 staging 或候选”的行；`file_assets_created_at_id_idx` 正是给第一类建的，现在没有查询用它。
  
  工作量：中。
- **裁定核对**：P4-image-access §3–§4（“所有签发读取都使用短写事务（只行锁、无DML）”）、P2-access §3（`GET …/content` 使用完整的短锁路径）、P2-recovery §4（周期扫描覆盖全表以兜住漏投）、M8 的 `handoffs/M5-closeout.md` M5-M8-06（已知“清点阶段锁住存储中每个对象的资产行”，当作测试不稳的来源处理过）。“用行锁给签发排次序”与“全表扫描兜底”是裁定；裁定没有要求锁必须是排他的，也没有要求无事可做的行也开事务。

### S12-06 宿主种类是手工枚举的封闭集合

- **位置**：`domain/scope.go:41-44,46-115`、`domain/content.go:5-33`、`app/access_ports.go:32-35`、`app/cleanup.go:141-143`、`app/prepare.go:58`、`app/duplicate.go:59`、`app/cleanup_rows.go:83`、`app/deletion_events.go:16-58`、`app/content_binding_rules.go:37-50`、`app/content_binding_ports.go:11`、`adapter/postgres/codec.go:57-69`、`adapter/postgres/deletion.go:17-26`、`adapter/postgres/queries/deletion.sql:1-23`（三条只差列名的语句）、`adapter/postgres/attachments.go:31-41`、`adapter/postgres/queries/attachment_publication.sql:8-10`、`adapter/postgres/queries/content.sql:10-11`
- **现状与证据**：一个资产的父链是 `Placement` 上六个固定字段，`Host`、`ContentHost` 各抄一份。`Placement.parents(workspace, project, issue, comment, draft bool)` 用五个位置参数表达“哪些父必须有”。用途 ↔ 范围、范围 ↔ 父列、范围 ↔ 是否自动绑定、范围 ↔ 删除方式各有一处 switch。M5 给 M6 的交接 M5-M6-01 把“新增宿主”写成六步；“迭代与模块成为资产宿主”留在 v0 之后（M7-M8-04）。
- **代价**：下一次给迭代或模块加附件时，asset 模块内要改约 12 处，另有迁移的 CHECK、bootstrap 的三个 switch、OpenAPI 枚举。交接的六步没有列全，下面三处漏改不会有任何东西报红：
  - `applyDeletionFacts` 的父种类列表（`app/cleanup_rows.go:83`）：漏了它，owner 报上来的删除事实被悄悄忽略，周期兜底对这种宿主失效。
  - `IsBoundContent`（`domain/content.go:28`）：漏了它，别的成员读已绑定的内容得到 404。
  - `parents` 加第六个布尔要同时改六个调用点，传错位置编译不报错。
  
  数据库的 CHECK 与 purge 的目录测试能兜住表结构与清理次序，兜不住这三处。
- **建议**：不做大改。把“范围 → 需要哪些父、是否普通附件、成员是否可读、删除走事件还是任务”收成 `domain` 里的一张表，各处的 switch 改成查表；`applyDeletionFacts` 从 `Placement` 的非零父生成列表，不写死五种；三条删除 SQL 合成一条。再加一条守卫测试：每个 `ScopeKind` 在表里有且只有一行。工作量：中。
- **裁定核对**：M5 设计 §3.2、§4.1（用途与父字段组合有 CHECK）、M6 的 `handoffs/M5-closeout.md` M5-M6-01（六步）、M8 设计 §11（M7-M8-04 原文转交）。接入步骤有文档，没有机器守卫。

### S12-07 对象状态机的纯规则放在 app，散在各用例文件里

- **位置**：`app/complete.go:119-131`（`reserveCandidate`、`isPublished`）、`app/publication.go:13-26`、`app/cleanup_rows.go:80-144`（`applyDeletionFacts`、`markDeleted`、`claimObjects`、`removeReclaimed`）、`app/read.go:87-119`（`contentExpiry`、`accessibleAsset`、`currentAsset`、`currentPlacement`）、`app/cleanup.go:132-143`（`sweepError`、`hostOf`）。内联的“已发布”：`app/read.go:74`、`app/image_binding_rules.go:77`、`app/image_reads.go:68-69`。SQL 里的同一条件：`adapter/postgres/queries/attachment_publication.sql:6-7`、`content.sql:9,13,37`、`images.sql:11,13`
- **现状与证据**：`domain` 的包注释是“values and pure rules”，但 `StorageMetadata` 的状态迁移（候选 → final、active → reclaiming → 移除、软删、7 天过期）全是 `app` 里改 `*domain.Asset` 的自由函数，定义在第一个用到它的用例文件里，再被别的用例跨文件引用：`markDeleted` 定义在 `cleanup_rows.go`，被 `delete_rows.go` 与 `image_bindings.go` 用；`hostOf` 定义在 `cleanup.go`，被 `read.go` 与 `access_assets.go` 用。这些函数都不碰 I/O。测试里直接调它们的只有 `app/publication_test.go`（`publishCandidate` 的两个反例）。`claimObjects` 决定哪个对象可以删，它只经 `adapter/postgres` 里要 PostgreSQL 容器的测试间接覆盖。
- **代价**：下一次动“什么算已发布”（比如加一个隔离中的阶段）要改 Go 4 处、SQL 4 处，漏一处的结果是某个入口放行了别处拒绝的资产。找一条规则要先猜它落在哪个用例文件里。`claimObjects` 的条件改错（例如把 final 的条件写松）会删掉还在用的文件，而能发现它的测试不在不带 Docker 的那一档里。
- **建议**：把这组函数搬进 `domain`（`Asset.Published()`、`Asset.MarkDeleted`、`StorageMetadata` 的 `Reserve`、`Publish`、`Claim`、`RemoveReclaimed`），三处内联改调 `Published()`。给 `Claim` 与 `applyDeletionFacts` 各写一张表驱动的单测：活的、已删的、59/60/61 天、安全期未到、已在 reclaiming。纯搬移加测试，不改行为。工作量：中。
- **裁定核对**：总体设计 §6.1、§6.3（domain 纯净、不过度设计）、M5 设计 §5.1（“domain 仅有值和规则”）。没有裁定说这些规则应在 app。

### S12-08 确认、复制、申请、删除四个用例在模块内没有测试

- **位置**：`app/complete.go`、`app/duplicate.go`、`app/prepare.go`、`app/delete.go`；`adapter/postgres/rows_test.go:32-57`；`adapter/postgres/cleanup_test.go:88-93`；`adapter/postgres/s3_recovery_process_test.go:38-52`
- **现状与证据**：全仓的测试里没有一处调 `NewComplete`、`NewDuplicate`、`NewDelete`、`NewGet`；`NewPrepare` 只在 bootstrap 的一个并发测试里。模块里最复杂的两段协议（预留候选 → 外部封存 → 最终提交）只由 `server/internal/bootstrap` 的全程序故事覆盖（`asset_complete_*_test.go`、`asset_duplicate_*_test.go` 等）；那个包有六百多个文件，要 Docker。`adapter/postgres` 的 18 个测试文件里有 11 个在驱动 `app` 的用例（`app.NewCleanup`、`NewDeleteScope`、内容与图片的绑定），还引入 `adapter/local`、`adapter/s3`、`adapter/river`、`platform/jobs`。它的夹具 `newAssetWorld` 直接 `INSERT INTO users / workspaces / projects / states / issues / issue_comments / draft_issues`，列清单是手写的。
- **代价**：改 complete 的一个分支，最快的反馈是跑 bootstrap 包。`Access` 已经有一套记录式的替身（`app/access_test.go` 的 `accessFixture`，`read_test.go` 在复用），再加一个假的 `SealingDeps` 就能在毫秒级测“双确认只有一个胜者”“lease 过期不发布”“外部出错但已有人发布则返回已有结果”这些分支，现在没有。别的模块给那七张表之一加一个没有默认值的 NOT NULL 列，这里的夹具跟着红。从文件名读不出测的是哪一层：`adapter/postgres/cleanup_test.go` 测的是 `app.Cleanup`。
- **建议**：给 `Complete`、`Duplicate` 补 app 层的替身测试（复用 `accessFixture`）；把驱动用例的那 11 份移到模块自己的集成测试包，`adapter/postgres` 只留 SQL 与编解码的；父表的夹具收进一个共用的帮手。工作量：中。
- **裁定核对**：M5 设计 §11（“单元覆盖纯规则；adapter 契约覆盖真实字节与后端错误；bootstrap 组合覆盖完整认证、权限、事务……”）。分层是裁定；照它，用例的分支该有单元一层，现在空着。

### S12-09 清理项（合并）

- **位置与内容**：
  - 命名误导：River 适配器把“清理任务”叫 `"rows"`（`adapter/river/output.go:52-53`、`adapter/river/workers.go:37,46`），那其实是 app 里第一个阶段的名字。阶段名是裸字符串，散在 `app/cleanup.go:57,75-81,100`、`app/cleanup_cursor.go:22-37`、`app/cleanup_inventory.go:68,114`、`app/delete_rows.go:33`、`adapter/river/output.go:52-53`；加一个阶段要改四个文件。
  - 文件名与内容不符：`adapter/http/duplicate.go:26-31` 里是 `DeleteAsset`；`app/cleanup.go:141-143` 放着全模块都用的 `hostOf`。
  - 拷贝：`adapter/http/draft_preparations.go:36-52` 与 `server/internal/modules/issue/adapter/http/attachments.go:51-66` 的严格查询参数中间件逐字相同，都按 operationID 的字符串挑操作。
  - `adapter/s3/inventory.go:41-44` 是一个十个子句的条件（扫描报圈复杂度 32 的来源）。逻辑核过没有问题，拆成几个具名的判断即可。
  - `ObjectLister.List` 返回 `domain.ObjectInfo`，S3 不填 `ContentType`（`adapter/s3/inventory.go:55`），local 填。现在的消费者只用 key 与时间；清单项宜用自己的小类型。
  - `AttachmentPublication` 是导出字段的结构体，由 `module.go:68` 用字面量构造；其余用例都是 `NewX(deps)`。
  - 超长行：源码里超过 160 字符的有 52 行（`adapter/postgres/rows.go:41` 708 字符、`adapter/postgres/codec.go:70` 544、`adapter/river/jobs.go:13` 427、`module.go:66-77`），测试里 162 行。
  - 脆的测试：`adapter/http/budget_test.go` 用真实套接字加 100–200 毫秒的节拍、1–2 秒的等待上限，机器忙时有不稳的余地，两个下载子测试的前 40 行相同。`adapter/river/workers_test.go:52,63` 靠匹配 River 报错里的 “RecordOutput” 字样，只测到“记不下 output 就不算完成”；记下之后 snooze 与完成的一半在这个包里没有。
  - 没人用的索引 `file_assets_created_at_id_idx`（`server/migrations/sql/00034_asset_file_assets.sql:73`）：asset 的查询里没有按 `created_at` 过滤或排序的。
- **代价**：各自很小，合起来是读代码时的绊脚处。
- **建议**：顺手改。阶段名收成具名常量并把适配器里的 `"rows"` 改叫 `"cleanup"`；中间件提到 `platform/httpserver`；索引要么用起来（S12-05 的建议 3），要么在下一个迁移里删。工作量：小。
- **裁定核对**：没有相关裁定。

## 4. 架构与 SOLID

**职责与边界**。`domain` 只有值与校验，不依赖 SDK、文件系统、HTTP、数据库。`app` 的端口都是使用方声明的小接口，一个到三个方法（`UploadSigner`、`ReadSigner`、`ObjectInspector`、`ObjectReader`、`ObjectSealer`、`ObjectDeleter`、`ObjectLister`、`TemporaryCleaner`、`AssetLocker`……），`postgresadapter.Store` 一个类型实现十八个方法，但没有一个使用方被迫看到全部。模块不 import 别的业务模块，owner 的权限与锁经 `bootstrap` 逐值转接。`asset/app/attachment_read_ports.go` 与 `issue/app/attachment_ports.go` 的那段拷贝（`clones.txt` 唯一的一条）是这个约定的产物：两边各自声明、`bootstrap/asset_attachments.go` 用结构相同的类型转换接上，字段对不上时编译会红，不算问题。

**里氏替换（local 与 s3）**。`app/storage_contract_test.go` 用同一组断言跑两个实现的 Inspect、Open、Seal、Delete（s3 一边是真的 SeaweedFS），缺失、版本不符、已有目的对象、取消、删除幂等都一致。读到的差异：

- 第二次 PUT：local 409，S3 覆盖。裁定（M5 设计 §5.3）。封存后的字节两边都经摘要核对。
- 读的缓存头：local `private, max-age=剩余`，S3 `private, no-store`。裁定（§3.3）。
- `SweepTemporary`：S3 是空操作。合理。
- `List` 的 `ObjectInfo.ContentType`：S3 不填（S12-09）。
- 清单的合同（每页至多 batch 项、key 严格升序、Next 的规则）两边各有自己的测试，没有共用的一组；app 的 `cleanInventoryPage` 对页做了同样的校验，实际兜住了。

**结构体里存 context**（扫描在本片报 6 处）。`local.Store.life`、`s3.Store.life` 是存储的生命周期，Close 时取消在途操作；`local.objectReader.ctx`、`s3.objectReader.ctx`、`local.contextReader.ctx` 是为了让没有 ctx 参数的 `io.Reader` 可取消；`httpadapter.transferBudget.ctx` 只活一次请求。没有把请求的 ctx 存进长寿命对象的，都合理。

**开闭**。宿主种类（S12-06）与清理阶段（S12-09 的第一条）是两处要改多处的点；存储驱动是开的，加第三种驱动只动 `bootstrap/assets.go` 的一个 switch。

**依赖方向**。`adapter/http` 与 `adapter/s3`、`module.go` 直接用 `platform/config` 的结构体（`FilesConfig`、`S3FilesConfig.Validate`），是适配器依赖平台，方向没错。`adapter/http` 这个包里同时有 JSON 接口的处理器与 local 驱动专用的原始传输（上传、读取、预算），两件事放在一个包里，S3 模式下后一半不注册；现在不拖累什么，记一笔。

**值得保留的做法**：

- 外部 I/O 全在事务之外，事务里的签名只用 CPU；探测它的测试直接看连接池的占用（`adapter/postgres/cleanup_test.go:112`）。
- 先记恢复记录、后写外部对象；删对象之前先在锁下把记录改成 reclaiming，删成了才去掉记录；`SaveAsset` 用 `storage_revision` 比较后写。
- 业务时钟与运行时钟分开，签名与安全期只用后者。
- 错误出包之前去掉路径与签名地址（`local.storageError`、`s3.storageError`）；S3 只把完整解出的 API 错误当业务结果，404 还要再问一次桶在不在。
- metadata 严格解码：未知字段、缺字段、多余数据、别的资产的 key 一律拒绝。
- local 用 `os.Root` 约束路径，打开前后比对同一文件，不跟随符号链接。

## 5. 测试

**有价值的**（读到的都在此列）：

- 存储合同（`app/storage_contract_test.go`）：两个实现共用断言，写入经真实的 HTTP PUT。
- 签名（`adapter/local/sign_test.go`）：逐字段篡改、歧义的 query、有效 MAC 配非法内容、恰好到期。
- 原始传输（`adapter/http/budget_test.go`、`read_test.go`、`transfer_test.go`）：真实套接字上的空闲、总预算、取消、名额释放、Range 与条件请求、头注入的反例。
- S3 的资源与故障（`adapter/s3/fault_test.go`）：单连接的传输器下观察读者泄漏、取消、关闭；超大的协议正文、解不完的错误正文不被当成业务结果。
- 清理（`adapter/postgres/cleanup*_test.go`）：59/60/61 天、业务时钟快进不缩短上传的安全期、删除失败保留记录与父保护、确认事务失败后的重放、预算在页内中断后的续跑、迟到的字节不被重新认领。断言落在数据库行与磁盘上，不是调用次数。
- 用例层的替身测试（`app/access_test.go`、`read_test.go`、`purge_test.go`、`draft_preparations_test.go`）：断言锁的次序与“失败之后什么都不该再发生”，这里次序本身就是合同。

**问题**：

- 模块内没有 Complete、Duplicate、Prepare、Delete、Get 的测试，`adapter/postgres` 的测试包被当成集成台（S12-08）。
- 决定删哪个对象的纯函数没有直接的单测（S12-07）。
- 生产的传输限额在所有测试里都被调大或绕过，默认值下的图片读取没有覆盖（S12-01）。
- 清理任务“出持久错误之后多久再跑”没有测试；`adapter/river` 的测试只到“记不下 output 即失败”（S12-02、S12-09）。
- 可读性：测试里 162 行超过 160 字符，表驱动的一行常常塞了整条用例；`accessRecording` 一个替身实现五个接口，要对照着实现才看得懂 `want` 里那串步骤。不影响正确性。
- 时间敏感：`budget_test.go` 的几条靠 100–200 毫秒的节拍与 1–2 秒的上限（S12-09）。

**关键路径上缺的**：默认限额下一页多图；complete 的三个并发分支在 app 一层；清理任务持久失败后的重试节奏；本地存储断电一类只能靠审读，不要求测试。

## 6. 核过、没有问题的

- **路径穿越**：key 只能是 `u-`/`o-` 加两段 32 位小写十六进制（`domain/storage.go:68-89`），`ParseObjectKey` 在每个存储入口先跑；HTTP 一侧还要求 `r.URL.EscapedPath()` 与由 key 重新拼出的路径完全相等（`adapter/http/upload.go:12`、`read.go:20`）；local 全程 `os.Root`。`adapter/local/object_test.go:18-96` 有 `../`、编码斜杠、绝对路径、符号链接、目录、FIFO 的反例。
- **签名的绑定与重放**：令牌绑定版本、用途、方法、key、大小、类型、文件名、inline、到期，验签后把载荷重新编码比对以拒绝重复键与未知字段，上传与读取用不同用途的 MAC。上传地址在有效期内重放只能写 `u-` 的 staging，local 第二次写 409；最终对象是随机的 `o-` key，客户端没有写它的能力。
- **下载响应头**：`nosniff` 恒有；inline 只给服务端验过图片头的四种栅格类型（没有 SVG），其余一律 attachment，附件用途即使声明 `image/png` 也是 attachment；文件名经 `mime.FormatMediaType`；错误回答先清掉内容头并改成 `no-store`。把附件复制成图片用途时 `sealContent` 按目标用途重新验图片头（`app/duplicate.go:81`）。
- **读地址的缓存**：local 的 `max-age` 是读取时刻算的剩余秒数，不会越过到期；S3 是 `no-store`。有裁定（M5 设计 §3.3）。
- **确认的并发与中断**：每次确认一个新的随机候选 key；最终提交重新取全部锁、核对候选仍是 active、lease 未过期（`app/publication.go:14-17`）；输的一方见到已发布则返回同一结果。外部成功而数据库失败、进程退出，候选都留在行上等回收。
- **发布与回收互斥**：发布要求 `now < LeaseUntil`，认领回收要求 `SafeAfter < now` 且 `SafeAfter ≥ LeaseUntil + 30s`（`domain/metadata.go:75`），两者都在行锁下改同一份 metadata；reclaiming 不会回到 active（`app/publication_test.go`）。
- **误删在用的文件**：对象的 key 都是先写进行、后写存储；清点只删“超过 24 小时且不在所属资产行的 staging、final、candidates 任何一处”的对象；final 只在软删超过保留期且过了安全期才认领；物理删行的 SQL 自己再核一遍 cutoff 与 metadata 为空（`adapter/postgres/queries/purge.sql:7-17`）。没有找到会让活对象脱离记录的路径。前提是前缀或根目录为本实例独占，这是成文的部署条件。
- **越权**：非申请者能看到的只有已绑定且已发布的内容类资产（`app/access_assets.go:59-68`），之后还要过 owner 的 `Inspect`；`Get` 只调 `Inspect` 不调 `Check`，但 `Inspect` 本身就做权限判定（`server/internal/modules/issue/app/asset_access.go:66-69,144-214`、`project/app/asset_access.go:55-80`）。不存在与不可见都是 `asset.not_found`。头像、图标、封面不走通用读，只经 owner 的读接口签发。
- **事务里签名**：local 是 HMAC，S3 是静态凭据的预签名，都不发网络请求；S3 的 `operation` 超时在这里只是个上界。
- **metadata 的空列表**：`removeReclaimed` 与 `slices.Delete` 去掉最后一个候选后切片仍非 nil，编码成 `[]`，过得了 `Validate` 的 `Candidates == nil` 检查与数据库的 CHECK。
- **`sweepError` 与预算**：预算到期当作正常让出、不记失败；`time.Until(until) <= 0` 与 `work.Err()` 之间有纳秒级的先后，最坏多记一次失败并由 River 一秒后重试，不值得报。

## 7. 复核

复核者没有看过审查过程。重要 1 条（S12-01）逐条核；一般 7 条全核，其中缺陷类三条（S12-02、S12-03、S12-04）与性能一条（S12-05）从代码重推，结构与测试三条（S12-06、S12-07、S12-08）照原文说的场景把要动的地方数了一遍；轻微 1 条（S12-09）照准则不核，下表不列。每条先只看位置、自己推一遍，再对照审查者的说法。裁定除了 `docs/v0/` 之外还查了 `docs/reviews/re-31`–`re-53`（M5 各阶段的独立审查）与 `docs/release-notes/v0.1.0.md`。

**跑过的**（都不要 Docker，只用回环地址与临时目录，都加 `-count=1`；探针在 `.superpowers/sdd/final-reviews-1224/tmp/S12-verify/`，经 `-overlay` 放进包里，源码树没有落文件）

1. `go test -short -p 2 -count=1 -overlay …/tmp/S12-verify/overlay-rate.json -run TestS12Verify -v ./internal/modules/asset/adapter/http`（`rate_probe_test.go`）：真的 local 存储、真的 `Transfer`、真的 `httpserver.API.TransferMiddleware` 与 `ratelimit` 的桶，数值取 `server/configs/config.yaml:212-218` 的出厂值，接法同 `bootstrap/app_serve.go:110`。
2. `go test -short -p 2 -count=1 -overlay …/tmp/S12/overlay.json -run TestS12Probe -v ./internal/modules/asset/app`：先读过审查者的探针（真的 local 存储与 `app.Cleanup`，假的只是行与父），再重跑。
3. `go test -short -p 2 -count=1 -overlay …/tmp/S12-verify/overlay-busy.json -run TestS12Verify -v ./internal/modules/asset/app`（`busy_probe_test.go`）：真的 `Access`、`Complete`、`Cleanup`，一行资产放在内存里，存储是可开关故障的替身，时钟手拨。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S12-01 | 成立 | 重要 | 跑 | 出厂限额下同一地址连取 25 张不同的图：20 张 200，第 21 张起 429 `rate_limited`；被拒的 5 张立即再取仍全是 429；16 个读在途时第 17 个 503 `server_busy`。没有找到上游的挡，也没有讨论过图片显示请求量的裁定。详见下 |
| S12-02 | 成立 | 一般 | 跑 | 重跑探针得到同样三行；River 的默认策略、`platform/jobs` 没有改它、周期任务的去重状态都照原文。触发面比原文写的宽一点，已有的边界声明盖不住“无关的行也停三周”。详见下 |
| S12-03 | 成立 | 一般 | 跑 | 三次确认在外部段失败后，存储恢复 59 分钟内的四次确认全是 503 `asset.busy`、`Retry-After` 1 秒，候选一直是 3；跑一轮 `asset.cleanup` 之后才确认成功。原文的第 2 点（10 秒读两遍）基本在裁定之内，只剩文档。详见下 |
| S12-04 | 成立但降级 | 轻微 | 读 | 机制属实，但这是记过三次的合同边界，不是没人知道的缺陷；原文的“裁定核对”漏了出处，也没有给新的理由。剩下的是这条边界没有写给部署者。详见下 |
| S12-05 | 成立 | 一般 | 读 | 四处事实逐条读过都对；代价是推算，没有实测，而且在裁定的边上。详见下 |
| S12-06 | 成立 | 一般 | 读 | 照“给迭代加附件”数，asset 模块内要动的不少于 12 处；原文“六步没列全”有一处说过了头。详见下 |
| S12-07 | 成立 | 一般 | 读 | “已发布”Go 里 4 处、SQL 里 4 处，数过都对；直接调这组纯函数的测试只有一处。详见下 |
| S12-08 | 成立 | 一般 | 读 | 全仓 `grep` 的结果与原文一致；要补一句：这两个用例不是没有测试，是只在 bootstrap 一层有。详见下 |

### S12-01

- **机制**（自己推的，与原文一致）：`module.go:80-87` 把同一个 `api.TransferMiddleware(limiter)` 交给 `Transfer.Register`，后者把它套在 PUT、GET、HEAD 三条路由上（`adapter/http/transfer.go:74-79`）；中间件在验签之前就按 `IPKey` 取一个单位（`server/internal/platform/httpserver/transfer.go:11`），桶是 `bootstrap/app_serve.go:110` 用 `files.transfer_rate`（60/分、突发 20）建的；过了桶再由 `claim` 用 `select … default` 占 16 个名额之一，占不到即 503（`adapter/http/budget.go:15-24`）。读地址由 `contentExpiry` 对齐到 UTC 整点（`app/read.go:87-93`），签名是确定的（`adapter/local/token.go:34-45` 没有随机量），所以同一小时内同一张图地址不变、浏览器能缓存，过了整点全换。
- **跑出来的**（探针 1）：

  ```
  25 distinct images from one address in 10ms: map[200:20 429:5]; first refusal: image #21: Retry-After+body=1 {"status":429,"code":"rate_limited",…}
  immediate second attempt for the 5 refused: map[429:5]
  a further read of an image that had loaded: 429
  16 in flight: [200 ×16]; the 17th: 503 1 {"status":503,"code":"server_busy",…}
  ```

  第三行是原文没写的一点：桶在验签与条件请求之前扣，已经加载过的图再来一次（哪怕只会得到 304）同样扣一个单位、同样被拒。
- **前端一侧**（只读了代码，没有在浏览器里跑）：`<img>` 出错走 `ProfileImageLease.fail`，每个读取版本只自动重读宿主一次，之后这张图标为 blocked、地址收回，直到宿主下一次被读（`web/apps/web/core/store/asset/profile-images.ts:92-102`、`:31-39`）；同一小时内重读拿到的是同一个地址，隔几十毫秒再取，桶里至多回了一个单位。到期由 `setTimeout(check, expiry - Date.now())` 触发（`web/apps/web/core/hooks/use-profile-image.ts:75-103`），而 `expiry` 对所有人都是同一个整点。所以被拒的图不是“稍后自己好”，而是停在首字母，等下一次宿主读取或用户点重试。
- **试着推翻而没有推翻的**：
  - 测试有没有在出厂限额下跑过多图：没有。全仓 Go 测试里出现 `TransferRate` 的只有 `bootstrap/asset_fixture_test.go:41`（`roomy`，每分钟 60 万、突发 10 万，`bootstrap/app_test.go:53`）与配置的解析测试（`platform/config`、`server/configs/embed_test.go`）；模块自己的 HTTP 测试给 `Register` 传的是恒等中间件（`adapter/http/transfer_test.go:62`）；e2e 除 `deployment` 之外一律 10000/1000（`e2e/fixtures/server.ts:42-47`、`:110`）。`docs/v0/M5-files/reviews/P2-assets-review.md:135` 记着调大的原因正是“同一 IP 批量传文件触发原默认限流”，结论是“生产默认未变”。
  - 有没有裁定或已登记的遗留：没有。P1 spec §2.5 定这组数时只有上传与下载；M5 设计、P4/P6/P7b 的 spec、`handoffs/M5-closeout.md` 的 M5-M8-01/02、P7c 记录 §7、`re-31`–`re-53`、发布说明的“已知限制”都没有提图片显示的请求量。P7c §7 那条“同一个出口 IP”说的是 `auth_failure`。
  - 文档有没有把它告诉部署者：没有。`README.md:400` 列的不配 `trusted_proxies` 时共用额度的限流是“匿名请求、登录、注册、认证失败”，没有文件传输；`README.md:387` 只说原始传输“有独立的并发与 IP 限流”。
  - S3 驱动不受影响（浏览器直接向 S3 取），但 local 是默认，也是 README 照着部署的那一种。
- **级别**：维持重要，把握仍是中。不升：不丢数据，部署者把 `files.transfer_rate` 调大即可绕开。不降：触发条件是寻常的事——成员过 20 人且都传了头像的工作区打开成员页；云上部署而团队在同一个办公室出口后面（这时“每 IP”就是“全团队”，60 次/分要供所有人的图片显示、上传与下载）；反向代理没有配 `trusted_proxies`。16 个名额那一半较难碰到：浏览器直连 HTTP/1.1 时每个页面至多 6 个在途，要靠慢线路上的大文件或 HTTP/2 的反向代理才凑得满。把握记中的原因与原文相同：前端降级之后的观感是读代码得来的，没有在浏览器里看过。

### S12-02

- **机制**（与原文一致）：`finishSweep` 记下游标后把错误原样返回（`adapter/river/output.go:72-77`）；两个 worker 嵌的是 `river.WorkerDefaults`，没有 `NextRetry`（`adapter/river/workers.go:27-31`），`platform/jobs/jobs.go:78-86` 的 `river.Config` 也没有 `RetryPolicy` 与 `MaxAttempts`，于是用默认策略：第 n 次出错后等 n⁴ 秒（River v0.47.0 `internal/retrypolicy/default.go` 的 `NextRetryAt`、`retrySecondsWithoutJitter`），最多 25 次（`internal/rivercommon/river_common.go:16`）；1⁴ 到 24⁴ 的和是 1 763 020 秒，约 20.4 天。周期任务的去重状态含 `retryable` 与 `scheduled`（`adapter/river/jobs.go:13`）。重跑探针 2 的输出与原文逐字相同。
- **仓库里有先例**：`server/internal/bootstrap/expire_logs.go:160-172` 给 `cleanup.expire_logs` 设了 `MaxAttempts: 1`，注释写的正是这件事——等重试的任务会把下一个周期挡在外面，River 的退避会把间隔拉到以天计（M8 P3b spec R11，`docs/v0/M8-open-release/specs/P3b-api-docs.md:332`）。M5 的 `asset.cleanup` 比它早，没有跟着改。
- **已有的边界声明**（原文没引）：`docs/reviews/re-35-M5P2整体审核.md:55`“不承诺任意规模/存储故障下的回收 SLA：……损坏布局停页，持久故障留住父墓碑……故障演练属 P8”。它盖住的是“坏的那一页停住”，盖不住这里报的：停在 objects 的任务不回头跑 rows，于是与坏项无关的行（别的资产的候选、staging、7 天过期、60 天墓碑）也一起停约三周；P2-recovery §6 写的是“下一周期重看”，而下一周期在这三周里插不进来。所以不算重复报。
- **触发面比原文宽一点**：原文说“单个对象删除失败不算，游标会越过它”。游标确实越过，但每一个删除失败的对象都让任务出一次错、耗一次尝试（`app/cleanup_rows.go:51-55`、`app/cleanup.go:85-89`）；同一轮里第 8 个失败之后的等待是 4096 秒，已经超过默认的 `cleanup_interval`，第 25 个失败时任务在半路被丢弃。要有这么多持久删不掉的对象并不常见（例如 S3 的凭据没有删除权限），所以只是补充，不改级别。
- **级别**：维持一般。坏项多久出现一次没有数据；后果是垃圾不回收、S12-03 的暂忙拉长，没有丢数据或用户可见的错误行为。

### S12-03

- **机制**（与原文一致）：第一次 `Within` 里 `reserveCandidate` 并 `SaveAsset`（`app/complete.go:53-61`）；外部段出错时 `finish` 在第二次 `Within` 里直接 `return externalErr`（`app/complete.go:99-101`），候选留在行上；全模块里把候选拿掉的只有 `claimObjects`（`app/cleanup_rows.go:123-125`），它只被 `Cleanup.cleanRow` 调。`Duplicate` 同形（`app/duplicate.go:63`、`:75-85`）。
- **跑出来的**（探针 3）：

  ```
  09:00:00 storage down, complete #1: asset.storage_unavailable retry-after=1s; candidates on the row: 1
  09:00:02 storage down, complete #2: asset.storage_unavailable retry-after=1s; candidates on the row: 2
  09:00:04 storage down, complete #3: asset.storage_unavailable retry-after=1s; candidates on the row: 3
  09:00:06 storage healthy, complete: asset.busy retry-after=1s; candidates: 3
  09:01:06 storage healthy, complete: asset.busy retry-after=1s; candidates: 3
  09:11:06 storage healthy, complete: asset.busy retry-after=1s; candidates: 3
  09:59:06 storage healthy, complete: asset.busy retry-after=1s; candidates: 3
  09:59:06 asset.cleanup: complete=true removed=3 err=<nil>; storage deletes=3; candidates: 0
  09:59:06 complete after the sweep: ok uploaded=true
  ```

- **试着推翻**：网页客户端不会自己连发——`UploadSession` 出错即停在 failed，再确认要用户点（`web/apps/web/core/store/asset/upload-session.ts:110-115`、`:186-193`），`web/` 里读 `Retry-After` 的只有续期令牌一处（`web/apps/web/core/lib/auth/token-manager.ts:281`），没有对业务接口的 503 自动重试。所以要凑满三个候选，得是同一个人对同一个文件点了三次，或者一个照 `Retry-After: 1` 重试的接口客户端（后者三秒就凑满，之后照提示每秒重试一小时）。满额暂忙本身是裁定（P2-recovery §1，`re-31` D2），原文引了；它没有写到的后果（恢复要等整轮清理、提示的间隔与实际不符）属实。
- **原文第 2 点要收窄**：10 秒的吞吐边界是裁定（P2-recovery §2），`deploy/s3/README.md:72` 也写了“不承诺公网吞吐”。剩下的只是没有一句话把“确认要在 `operation_timeout` 内把文件读两遍”与 `size_limit` 连起来，是文档项。
- **级别**：维持一般。

### S12-04

- **机制属实**：`writeObject` 只对 `data`（`adapter/local/upload.go:71`）与 `meta.json`（`:122`）`Sync`，`publishObject` 的 `Rename` 之后没有同步目录（`:127-141`）；`adapter/local/` 里全部的 `Sync()` 就这两处。确认的次序、已发布的资产不能再确认、staging 过安全期被回收，都照原文。没有做断电实验。
- **但这是记过三次的边界，原文的“裁定核对”漏了**：
  - `docs/reviews/re-33-M5P1整体审核.md:50`：“主机掉电/内核崩溃持久性：data/meta Sync 后 Rename 没有显式目录 Sync，不能证明已确认对象在掉电后必然持久。合同为进程崩溃恢复及不发布半对象，本轮未扩大合同或声称更强耐久性。”
  - `docs/v0/M5-files/reviews/P1-local-storage-review.md:102`：“明确边界：P1 不承诺主机掉电后的强持久性”。
  - `docs/reviews/re-35-M5P2整体审核.md:57`（P2 接上数据库行之后又确认一次）：“进程/River 重启与主机断电不同……不扩大 P1 的耐久性合同。任意崩溃点/断电保证未验证，不能作为上线承诺。”`re-36-M5P3预检.md:43` 同。
  
  照准则第 6 节，有裁定的不当缺陷报；要重开须引出处并给新的理由，原文两样都没有（写的是“没有关于目录同步或断电的条文”）。
- **剩下的一点是新的**：这条边界没有写给部署者。`README.md:384` 的“本地文件存储”与 `docs/release-notes/v0.1.0.md:39-55` 的“已知限制”都没有提“主机断电时，最后几秒内确认的文件可能丢，而且数据库里仍记为已上传”。`re-35` 说它“不能作为上线承诺”，发布说明里却没有这一句。
- **级别**：降为轻微。要么在发布说明的“已知限制”加一句，要么照原文的建议补两次目录 `Sync`（改动很小，但那是扩大合同，由负责人定）。

### S12-05

- 读过的事实都对：带锁读只有 `LockAssets … FOR UPDATE` 一条（`adapter/postgres/queries/assets.sql:4-5`）；`ReadBoundImages` 用它（`app/image_reads.go:37-47`）；rows 阶段每行一个事务、先锁后判断（`app/cleanup_rows.go:13-33`）；清点阶段每页一个事务把这一页对象所属的行锁一遍只为读 key（`app/cleanup_inventory.go:80-96`）；`ResolveContent` 走 `Access.Within`，进的是工作项的写闸门（`server/internal/bootstrap/app_modules.go:204` 的 `Gate: forAssetWrites(w.projectWrites)`）；`file_assets_created_at_id_idx` 在 `queries/*.sql` 里没有对得上的查询。
- “用行锁给签发排次序”（P4-image-access §3–§4）、“`…/content` 走完整的短锁路径”（P2-access §3，`specs/P2-access.md:72`）、“全表扫描兜底”（P2-recovery §4）都是裁定，原文引了，报的是裁定没有要求的两点（锁必须排他、无事可做的行也开事务）。这两点属实。
- 要打的折扣：代价全是推算，现规模下没有量到的害处；`FOR SHARE` 同样要改元组头，换来的是读与读不再互等，不是少写 WAL（少写 WAL 的是清点改普通读与 rows 阶段先判断再开事务那两条）。级别维持一般，在这一级里偏轻。

### S12-06

- **数了一遍**（场景：给迭代加附件与描述图片）。asset 模块内要动的：`domain/scope.go` 的 `Purpose` 常量与 `Valid`/`ImageRequired`、`ScopeKind` 常量、`ValidFor`、`Placement` 的字段、`Validate` 的分支、`parents` 的签名连同 6 个调用点（`:94-104`）；`domain/content.go` 的两个 switch；`app/access_ports.go:32-35` 的 `Host`；`app/cleanup.go:141-143` 的 `hostOf`；`app/prepare.go:58` 与 `app/duplicate.go:59` 的 `Placement` 字面量；`app/cleanup_rows.go:83` 的父种类列表；`app/deletion_events.go` 的订阅类型与 switch；`app/content_binding_rules.go:37-50` 与 `content_binding_ports.go:11`；`adapter/postgres/codec.go:57-69`；`adapter/postgres/deletion.go:17-26` 加一条 SQL；`adapter/postgres/attachments.go:31-41`；两份 `.sql` 里的范围条件。不少于 12 处，原文的数成立。
- **一处说过了头**：原文说交接的六步没列全、三处漏改不报红。六步的第 1 步点了 `asset/domain/scope.go`、`content.go`（`docs/v0/M6-cycles-modules/handoffs/M5-closeout.md:18`），`IsBoundContent` 与 `parents` 所在的文件都在里面；真正没被任何一步点到的只有 `app/cleanup_rows.go:83` 的父种类列表（第 3 步只说“行阶段据此判断父删除”）。“没有机器守卫”这一半仍然成立：三处都是漏了能编译、现有测试不红。
- 级别维持一般。

### S12-07

- **数过**：Go 里“已发布”的定义 4 处——`app/complete.go:129-131` 的 `isPublished`（另有 9 个调用点用它）与三处内联（`app/read.go:74`、`app/image_binding_rules.go:77`、`app/image_reads.go:68-69`）；SQL 里 4 处——`attachment_publication.sql:6-7`、`content.sql:9,13`、`content.sql:37`、`images.sql:11,13`。`markDeleted` 定义在 `cleanup_rows.go:98`、被 `delete_rows.go:73` 与 `image_bindings.go:49` 用，`hostOf` 定义在 `cleanup.go:141`、被 `read.go:37,115` 与 `access_assets.go:52` 用，都照原文。
- **测试**：模块的测试里直接调 `claimObjects`、`applyDeletionFacts`、`reserveCandidate`、`markDeleted`、`removeReclaimed`、`contentExpiry` 的一处也没有；`publishCandidate` 只在 `app/publication_test.go:29`。这几条规则经 `adapter/postgres/cleanup*_test.go`（要 PostgreSQL）间接覆盖，59/60/61 天与安全期都在那里，所以不是没测，是测得远。
- 级别维持一般。

### S12-08

- 全仓 `*_test.go` 里 `NewComplete`、`NewDuplicate`、`NewDelete(`、`NewGet(` 一处也没有，`NewPrepare(` 只在 `server/internal/bootstrap/asset_draft_preparations_concurrency_test.go`；`adapter/postgres` 的 18 个测试文件里驱动 `app` 用例或引入别的适配器的有 11 个；`rows_test.go:44-50` 手写 INSERT 的七张表、`server/internal/bootstrap` 的 622 个文件，都对。
- **要补的一句**：标题会让人读成“确认与复制没有测试”。它们有，而且不薄——`server/internal/bootstrap/asset_complete_{test,failure,io,races}_test.go`、`asset_duplicate_{test,races}_test.go`，只是都在要 Docker 的全程序一层。这也是 M5 设计 §11 定的分层（原文引了）。所以这条说的是反馈慢与分层读不出来，不是覆盖有洞。探针 3 顺带证明了原文的建议可行：约 150 行的探针（替身都是几行的小类型）就能在毫秒级把 `Complete` 的失败分支与 `Cleanup` 的回收跑通。
- 级别维持一般。

### 补充发现

核的过程中没有撞见审查者漏掉的重要或阻塞级缺陷。两处补充已并进上面对应的条目，不另编号：S12-01 的“已加载的图再取一次也扣单位、被拒之后前端停在首字母”，S12-02 的“每个删除失败的对象各耗一次尝试”。
