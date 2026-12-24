# S36 工具、CI、部署与仓库配置

## 1. 范围与读法

清单 58 个文件、13458 行（`.superpowers/sdd/final-reviews-1224/slices/S36.txt`），本片没有单独的测试文件，各工具的“样本”就是它们的测试。

- **全读**（逻辑与配置，约 6100 行）：`.github/workflows/` 三个工作流（838 行）；`Makefile`；`deploy/` 的 `Dockerfile`、`compose.yaml`、`compose.dev.yaml`、`smoke.sh`、`release-inputs.sh`、`runtime-grants.sql`、`s3/*.json`；`.oxlintrc.json`、`.oxfmtrc.json`、`knip.jsonc`、`package.json`、`pnpm-workspace.yaml`、`turbo.json`、`server/.golangci.yml`；`tools/` 的 `keywords.mjs`、`lint-cap.mjs`、`phase.mjs`、`go-test-shard.sh`、`i18n-keys.mjs`、`parity.mjs`、`parity-read.mjs`、`parity-lex.mjs`、`release-gate.mjs`、`release-build-paths.mjs`、`workflows.mjs`、`workflows-rb.mjs`、`deploy-docs.mjs`、`deploy-docs-read.mjs`、`deploy-docs-notes.mjs`、`notices.mjs`、`notices-judge.mjs`、`notices-read.mjs`、`notices-spdx.mjs`、`propel-source.mjs`、`propel-source-read.mjs`、`pack-release.py`、`password-blocklist/build.mjs`、`plane-schema/compose.yaml`、`plane-schema/extract.sh`。
- **抽读**（数据与样本）：`tools/keywords.json`（3999 行）以脚本把 93 条规则的 `id`、`why`、`files`、`content`/`path` 全部印出来读过（四条最长的正则只看了前 900 字符），6 条例外全读，各规则的样本没有逐条读；`tools/notices.json`、`tools/parity.json` 看了结构、允许表与前几项；样本文件：`workflows-samples*.mjs` 四份全读（685 行），`deploy-docs-samples.mjs` 前 140 行全读、其余每三行看一行，`propel-source-samples.mjs` 前 120 行，`parity-samples.mjs` 前 150 行，`notices-samples.mjs` 前 150 行，`notices-world.mjs` 前 60 行。
- **没读**：`tools/notices-texts/` 的两份许可证全文。
- **走出切片看的**：`README.md` 的开发环境、维护、前端、部署到配置参考（全读），“运维”只读了各条的标题与“反向代理”“HTTPS”两条全文；`docs/release-notes/v0.1.0.md`；`server/configs/config.yaml` 的 `server`、`ratelimit` 两节；`server/internal/platform/httpserver/middleware.go` 的访问日志、`clientip.go`；`web/apps/web/vite.config.ts`、各 `tsconfig.json`、`e2e/package.json` 的脚本。
- **跑过的**（都只读、不起容器、不联网）：
  - `make help`；`make lint-web` 里的十条守卫逐条计时（合计约 2.3 秒，最慢的 `keywords.mjs` 1.0 秒），另跑 `node tools/notices.mjs --self-check`。
  - 工作流守卫的耦合实测：把 `tools/workflows*.mjs`、`release-build-paths.mjs` 与三个工作流拷到会话的临时目录，去掉 `workflows.mjs` 末尾的命令行一段、导出 `judge` 与 `misjudgedSamples`，对每个非空行做一次不改语义的编辑（非注释行行尾加 ` # x`，注释行行尾加一个字），看核与自检各红不红；再做九种常见的维护改动。结果见 S36-07。
  - 关键词守卫的误报探针：20 行与被删功能无关的代码放在假想的 `web/apps/web/core/components/example/new-feature.tsx` 上逐条规则匹配。结果见 S36-08。
  - `pnpm exec oxlint --format=json .`（`web/apps/web`，看上限里的 12 条是什么）；以临时目录里的一份配置验证 `swr` 与 `fake-*` 的全局限制（S36-05）。
  - `pnpm exec tsc --noEmit --incremental false --composite false [--<严格项>]`（`web/apps/web` 与 `utils`、`ui`、`propel`、`editor` 四个包），数每个严格项多出的错误（S36-06）。本工作区的路由类型没有重新生成，基线就有 58 个 `TS2307`（`./+types/…`）与 9 个连带的错误，下面的数都是减去基线之后的。
  - `pnpm exec knip --include-entry-exports`：结果里有明显的误报（把 `@nerve/utils` 的 `cn` 报成没人用），没有采用。
  - 量了 `web/apps/web/build/client`（工作区里已有的一次构建）的 JS 与 CSS 的原始与 gzip 大小（S36-02）。

## 2. 结论

这一片的代码写得仔细：脚本都关着失败、有清理、有固定的输出行；工作流的权限、固定版本、注入面与产物链都收得很紧，我没有找到会挡住 v0.1.0 发布的问题，已登记给 P8 的遗留（P7a 记录的“只在真标签上才证的”、P7c 记录 §7）这里不重复。最要紧的三件：一是示例 compose 的默认镜像版本是手写的 `0.1.0`，没有任何步骤或守卫管它，下一版照 README 装会装到旧镜像（S36-01）；二是示例 compose 作为“长期跑的部署”还缺三样——前面加反向代理时可信代理填什么、压缩由谁做、日志不封顶（S36-02、S36-03）；三是守卫的投入与产出不成比例且方向有偏：`tools/` 约 1.08 万行里守卫、登记与样本占九成以上，工作流守卫的样本锚在真文件的字面上，升级一个 Action、改一句注释都要连样本一起改（S36-07），而 lint 的两条关键规则却是“只管名单里的文件”，新文件默认不受管（S36-05）。在这上面继续迭代是放心的，但建议把 S36-05、S36-06 这类“现在就能过”的静态检查先收紧，再考虑给守卫减重。

## 3. 发现

| 编号 | 级别 | 类别 | 把握 | 一句话 |
|---|---|---|---|---|
| S36-01 | 重要 | 缺陷 | 高 | 示例 compose 的默认镜像版本写死 `0.1.0`，没有文档步骤也没有守卫把它与发布的版本系在一起，下一版的 compose 会装到旧镜像 |
| S36-02 | 一般 | 缺陷 | 中 | 示例 compose 前面加反向代理这条路没有可照做的写法：可信代理要填 Docker 网桥的网关（没说，网段也不固定），README 也没有照 M8 设计写“压缩由代理做” |
| S36-03 | 一般 | 缺陷 | 高 | 示例 compose 不限容器日志的大小，nerve 每个请求记一行 INFO，长期运行会一直涨到占满磁盘 |
| S36-04 | 一般 | 安全 | 中 | 示例 compose 里 `migrate` 与 `nerve` 都以 PostgreSQL 的超级用户连库 |
| S36-05 | 一般 | 架构 | 高 | `.oxlintrc.json` 的两条规则按“已经改好的文件”名单生效（263 项），新文件默认不受管；`swr` 一条现在翻成全局只要 5 个豁免 |
| S36-06 | 一般 | 清理 | 高 | Go 与 TS 的静态检查基线偏窄：十来个查真缺陷的 linter 在非测试代码上只有 0–5 处命中却没开，几个 tsconfig 严格项关着但已是 0 或个位数的错误 |
| S36-07 | 一般 | 测试 | 高 | 工作流守卫的样本锚在真工作流的字面上：816 个非空行里 118 行动不得，升级 checkout、改超时、改一句注释都让 `make lint-web` 红；G1–G3 按行认 shell 的字样 |
| S36-08 | 一般 | 架构 | 中 | 关键词守卫里二十来条搜普通英文词的规则会拦住无关的新代码（`estimatedRows`、`timeline`、`planet`、“integration test”） |
| S36-09 | 一般 | 安全 | 中 | 依赖、Action、基础镜像全部钉死，但仓库里没有任何提示升级或漏洞的机制，自己的守卫还禁了定时触发 |
| S36-10 | 轻微 | 清理 | 高 | 清理项合并：写死的开发端口、标签也触发 CI、两个几乎相同的 runtime 作业、几处过时或口径不一的守卫细节、README 的体量 |

### S36-01 示例 compose 的默认镜像版本没有人管
- **位置**：`deploy/compose.yaml:14`；`README.md:55`（“维护”开一版的步骤）、`README.md:236-242`（升级）；`tools/deploy-docs-notes.mjs:84-91`（D4 只把 `Makefile` 的 `VERSION ?=` 系到发布说明）；`e2e/fixtures/compose.ts:181`。
- **现状与证据**：`x-nerve` 的镜像是 `${NERVE_IMAGE:-ghcr.io/open-nerve/nerve:0.1.0}`，版本是字面量；发布不打 `latest`（`release.yml:4-5`），所以每一版都得改这一行。README“维护”讲开一版时只说“改 `VERSION ?=` 的同一个提交加那一版的发布说明”，四样钉住的东西（Actions、golangci-lint、基础镜像、第三方登记）里没有它。在 `tools/`、`e2e/`、`deploy/`、`README.md` 里搜 `NERVE_IMAGE` 与 `nerve:0.1.0`：`deploy-docs` 的 D1–D6 都不看这一行；compose 的端到端测试总是在 `.env` 里写 `NERVE_IMAGE=<刚建的镜像>`（`compose.ts:181`），默认值一次也没被用到；`smoke.sh` 只读 `db` 的镜像一行。
- **触发条件与后果**：开 v0.1.1（或任何下一版）时没人改这一行——没有文档提示，`make lint-web`、CI、检查运行与发布工作流都是绿的。标签 `v0.1.1` 下的 `deploy/compose.yaml` 默认仍拉 `0.1.0`：照 README“安装（示例 compose）”取这份文件的新用户装到的是旧版本，没有任何报错；补丁版若是安全修复，装的人以为已经带上了。帮助菜单的版本会显示 `0.1.0`，但没人被提示去看。
- **建议**：`deploy-docs` 的 D4 加一句：compose 里 `x-nerve.image` 默认值的标签等于 `VERSION ?=` 去掉预发布段的 `X.Y.Z`（读法已有：`notesOf` 拿到 `base`，`read` 已解析 compose）；README“维护”开一版的那句补上这一行。工作量：小。
- **裁定核对**：查过 M8 设计 §8.2、§15 K，P7a spec §2.10（`specs/P7a-release.md:122`，只写了镜像名）、P7a 与 P7c 记录的遗留、发布说明；没有“每版改 compose 的默认镜像”的步骤或裁定。

### S36-02 示例 compose 加反向代理：可信代理填什么、压缩谁做，都没写
- **位置**：`deploy/compose.yaml:19-21`、`:68-71`；`README.md:188`、`README.md:400-401`；跨片 `server/internal/platform/httpserver/clientip.go:36-51`、`server/internal/platform/webui/handler.go:87-99`（S01 的线索）。
- **现状与证据**：
  1. README 第 7 步说“放在公网上要在前面加反向代理与 HTTPS”，compose 的注释说“把代理的地址（nerve 看到的连接对端）写进可信代理”。但示例 compose 只把端口发布在 `127.0.0.1:8080`，主机上的代理（README 举的 Caddy）连这个口时，Docker 的用户态代理把连接转进容器，nerve 看到的对端是 compose 网络的网关地址（`172.x.0.1` 一类），不是 `127.0.0.1`。compose 没有给网络定网段（没有 `networks:`），这个地址由 Docker 从默认地址池里分，`down` 之后再 `up` 可能换。README“反向代理”一条通篇没有提 Docker。
  2. M8 设计 §8.3（`M8-design.md:321`）要 README 写明“反向代理负责 HTTPS 与压缩”。README 全文没有“压缩”的要求（唯一一处是 `:403` 说 `openapi.json` 不压缩），P7b spec 与记录里也没有；nerve 自己不压缩静态文件与 JSON。Caddy 的 `reverse_proxy` 默认也不压缩，要另写 `encode`。
- **触发条件与后果**：
  1. 运维照直觉填 `NERVE_SERVER__TRUSTED_PROXIES=127.0.0.1/32`：对端不在表里，nerve 忽略 `X-Forwarded-For`，所有人都按网关一个地址计（`clientip.go:42-49`）。`login_ip` 是每分钟 30 次、突发 10（`config.yaml:69`），于是任何一个人每分钟打 30 次登录，全站的登录都答 429；`anonymous`、`auth_failure`、`register_ip` 同样共用一份。启动之后只有一条 WARN（带着真实的对端地址），不看日志就不知道。
  2. 不压缩时文本资源原样下发：本工作区的构建里 JS 与 CSS 共 461 个文件、7.89 MB，gzip 之后 2.12 MB，公网上首屏的下载量是该有的三倍多。
  - 把握“中”：第 1 点的对端地址是按 Docker 的行为推的，规矩不许起容器，没有实测。
- **建议**：README“反向代理”补两句——示例 compose 下对端是 compose 网络的网关，给出 `docker network inspect nerve_default` 的读法，或在 compose 里给默认网络定一个网段并把它写进注释里的例子；代理要开压缩（Caddy 是 `encode zstd gzip`）。最好附一份十行以内的 Caddyfile 例子。工作量：小。要彻底就加一条带代理的 compose 测试，工作量：中。
- **裁定核对**：M8 设计 §8.3 要求写压缩，没有免写的裁定；P7a、P7b 的 spec 与记录里没有 compose 加代理的条目或测试。

### S36-03 示例 compose 不限日志大小
- **位置**：`deploy/compose.yaml:13-24`（`x-nerve`）、`:27-46`（`db`）；跨片 `server/internal/platform/httpserver/middleware.go:144-166`；`README.md` 配置参考的 `log` 一行（“运维里讲它的一条”是“—”）。
- **现状与证据**：compose 的三个服务都没有 `logging:`。Docker 默认的 `json-file` 驱动不轮转、不封顶（除非主机的 `daemon.json` 另设）。nerve 对每个请求记一行 INFO 的 `http request`（只有 `/healthz`、`/readyz` 降到 DEBUG），默认 `log.level: info`、`format: json`，一行连同 Docker 的包装约 0.3 KB。README 的部署与运维两节没有一处提日志的保留。
- **触发条件与后果**：照 README 装好之后一直跑。日志按请求数线性增长：每天 10 万个请求约 30 MB，一年约 11 GB，都在主机的 `/var/lib/docker/containers/` 下；小盘的机器迟早写满，那时 PostgreSQL 的卷在同一块盘上，库先停。`docker compose logs` 也会越来越慢。
- **建议**：`x-nerve` 与 `db` 各加 `logging: {driver: json-file, options: {max-size: "10m", max-file: "5"}}`（或 `driver: local`），README“运维”加一条“日志”说明去向与保留。工作量：小。
- **裁定核对**：P7a spec §2.10、P7b spec、M8 设计 §8.2–§8.3 都没有提日志的保留，没有“不设”的裁定。

### S36-04 示例 compose 以超级用户连库
- **位置**：`deploy/compose.yaml:17`、`:29-32`；`README.md:152`、`README.md:198`；`deploy/runtime-grants.sql:1-13`。
- **现状与证据**：官方镜像的 `POSTGRES_USER` 建出来的是超级用户；compose 让 `migrate` 与 `nerve` 都以这个 `nerve` 连库。README 与发布说明反复写“迁移的角色是库的所有者、不要超级用户”，仓库也做好并测着两个角色的做法（`runtime-grants.sql`、`runtime_role_test.go`、单个程序的安装步骤），但最常用的安装路径（示例 compose）一个都没用上。
- **触发条件与后果**：要先有另一个缺陷（SQL 注入，或 nerve 进程被拿下）才成立：那时对方在库里是超级用户，可以 `COPY … PROGRAM` 在 `db` 容器里执行命令、读写容器里的任意文件，而不只是这一个库的数据。库不对外开端口，这是纵深上的一层，不是直接的洞。
- **建议**：最小的一步是让 `nerve` 不做超级用户：`db` 用镜像默认的 `postgres` 做超级用户，初始化脚本（`docker-entrypoint-initdb.d`，可用 compose 的 `configs` 内联）建 `nerve`（`LOGIN`、库的所有者）；备份与恢复的命令已经以 `-U nerve` 写，`pg_trgm` 是受信任的扩展，所有者能装。两个角色（`nerve_app`）可以留给以后。要动到 compose 的端到端测试与演练的夹具。工作量：中。不改的话，至少在 README 的安装一节写明“示例里 nerve 是库的超级用户”。
- **裁定核对**：P7a spec §2.10（`specs/P7a-release.md:122`）写明 `POSTGRES_USER`/`POSTGRES_DB` 为 `nerve`，是照做的；没有找到讨论过“这是超级用户”的记录。M8 设计 §8.3 只要求 README 写“`pg_trgm` 不需要超级用户”。

### S36-05 lint 的两条规则只管名单里的文件
- **位置**：`.oxlintrc.json:119-255`（`no-restricted-imports` 禁从 `swr` 导入值，111 项）、`.oxlintrc.json:256-414`（`typescript/no-non-null-assertion` 为 error，152 项）；同样写法的还有 `tools/keywords.json:2334`（`project-address-route`）、`:2853`（`workspace-address-route`），`files` 是一长串“已经改过来的文件”。
- **现状与证据**：两条 override 的 `files` 是逐个文件或目录的名单，各 M 的 spec 都写着“新的取数文件加进名单”（例如 M7 P4 spec `:121`、M8 P4 spec `:85`、`:228`）。`web/apps/web` 的 `app` 与 `core` 有 1567 个非测试的源文件，名单外的都不受这两条管。实际上迁移已经做完：全库只有 5 个非测试、非 `fake-*` 的文件从 `swr` 导入值——`app/provider.tsx:9`、`core/hooks/use-invitation-preview.ts:7`、`core/hooks/use-timezone.tsx:7`、`core/lib/wrappers/instance-wrapper.tsx:9`、`core/lib/use-session-swr.ts:6`，都是会话之外的取数或封装本身。我用临时目录里的一份配置试过：把 `swr` 的限制放到全局、对测试、`fake-*` 与这 5 个文件关掉，`web/apps/web` 的 `app`、`core` 零诊断；去掉 5 个豁免时恰好报这 5 处。另：源码目录里有 75 个 `fake-*` 测试支架，没有“生产代码不得导入”的规则（今天没有这样的导入；同一份临时配置加一条 `**/fake-*` 的模式也是零诊断）。
- **代价**：下一次新写一个取数的 hook 或页面时，作者直接 `import useSWR from "swr"`（键不带 `loginId`，换了会话之后可能读到上一位登录者的缓存，v0 设计 7.7 的头一条规则），`make lint-web` 不报，除非他记得把新文件加进 263 项的名单；文件改名或挪目录时名单里那一项悄悄失效（oxlint 不报不匹配任何文件的 glob；今天 263 项都对得上，是靠人对的）。
- **建议**：`swr` 一条翻过来：写进顶层 `rules`，另设一条 override 对 `**/*.test.*`、`**/fake-*` 与上面 5 个文件关掉，删掉 111 项的名单；顺手加 `fake-*` 的导入限制。`no-non-null-assertion` 同样翻：全局 error，对现有 72 个还有断言的文件（共 223 处，静态扫描）关掉，名单从此只减不增。两条关键词规则以后也照此改成“排除表”。工作量：小（`swr`）到中（非空断言）。
- **裁定核对**：v0 设计 7.7（`v0-design.md:642`）定的是“每个经 SWR 的取数都经 `useSessionSWR`”，是对全部代码说的；名单式的 override 是迁移期的做法（各 M 的 spec 只说“加进名单”），没有“永远按名单”的裁定。

### S36-06 Go 与 TS 的静态检查基线偏窄
- **位置**：`server/.golangci.yml:3-8`；`web/apps/web/tsconfig.json:11-15`、`web/packages/utils/tsconfig.json:5-8`、`web/packages/ui/tsconfig.json:5-8`、`web/packages/propel/tsconfig.json:5-7`、`web/packages/editor/tsconfig.json:4-7`；`web/apps/web/package.json:10`（上限 12）。
- **现状与证据**：golangci-lint 只开 `standard` 加 `depguard`、`gochecknoinits`。开工时的静态扫描（`scan/findings.tsv`，按测试与非测试分开数）：
  - 全库零命中：`sqlclosecheck`、`rowserrcheck`、`nilnesserr`、`copyloopvar`、`makezero`、`reassign`。
  - 非测试代码零命中、只在测试里有：`bodyclose`（测试 548）、`noctx`（测试 102）、`durationcheck`（2）、`wastedassign`（3）、`fatcontext`（3）。
  - 非测试代码个位数：`errorlint` 3（`issue/app/delete_rows.go:104`、`httpserver/middleware.go:111`、`postgres/tx.go:152`）、`nilerr` 2（`webhook/app/drain.go:167`、`webui/handler.go:42`）、`usestdlibvars` 3、`forcetypeassert` 5、`unparam` 1；我看了 `errorlint` 与 `nilerr` 的 5 处，都是有意的写法。
  - 值得排第二批的：`exhaustive` 非测试 20 处（领域枚举的 `switch` 少分支，正是“加一种状态漏改一处”的守卫），`gosec` 去掉 `G115` 之后非测试 6 处。

  TS 一侧，基线配置（`typescript-config/base.json`）开着的严格项被各包逐个关掉。实测多出的错误数：`web/apps/web` 开 `noUnusedParameters` 0 个、`noImplicitOverride` 4 个、`noImplicitReturns` 12 个、`noUnusedLocals` 94 个（多数是不再需要的 `import React`）、`exactOptionalPropertyTypes` 545 个；`utils` 三项（`noImplicitReturns`、`noUnusedParameters`、`noUnusedLocals`）全开 0 个；同样三项全开，`ui` 5 个、`propel` 26 个、`editor` 11 个。oxlint 上限里的 12 条是 4 条 `import/no-unassigned-import`（CSS 的副作用导入）与 8 条零散的 `unicorn`、`react`、`oxc` 规则，不兜这些严格项。
- **代价**：没关的行、没关的响应体、对包装过的错误用 `==`、`rows.Err()` 没查，这几类今天只靠审查；它们恰是后端各片审查里反复要人工找的那一类。`noImplicitOverride` 关着时，子类 store 改了父类方法的名字不会报错（前端 store 大量继承）。
- **建议**：第一步只开现在就过的——Go：上面两组零命中的 11 个，其中 `bodyclose`、`noctx` 以 `exclusions` 对 `_test.go` 关掉；`errorlint`、`nilerr` 连同 5 处带理由的 `//nolint` 或小改写。TS：`utils` 删掉三项覆盖，`web/apps/web` 删掉 `noUnusedParameters` 一项并补 4 个 `override`、删掉 `noImplicitOverride` 一项。第二步再做 `noImplicitReturns`（共 19 处）、`noUnusedLocals`（约 130 处，机械）与 `exhaustive`。`exactOptionalPropertyTypes` 不建议动。CSS 的 4 条副作用导入用规则的 `allow` 放过，别占上限。工作量：第一步小，第二步中。
- **裁定核对**：v0 设计 `:722` 列的门禁是“golangci-lint（含 depguard）、oxlint（按基线）”，没有限定只开这几个；M4/P16 把 `no-shadow` 清零升为错误是同一种做法的先例。

### S36-07 工作流守卫的样本锚在真文件的字面上
- **位置**：`tools/workflows.mjs:187-239`（G1–G3 按行读 `run`）、`:289-305`（`edited`：旧文本须恰出现一次）；`tools/workflows-rb.mjs:40-50`、`:131-175`；`tools/workflows-samples-rb.mjs:10`（`CHECKOUT` 写着 SHA 与版本）、`:92`、`:113`；`tools/workflows-samples.mjs:70`、`:156`、`:198`；`tools/workflows-samples-guards.mjs`、`workflows-samples-runtime.mjs` 全部。
- **现状与证据**：守三个工作流（838 行）的是 573 行的核与 685 行、101 条样本。每条样本是“真工作流加一处字面替换”，替换的锚必须在真文件里恰出现一次。实测（方法见第 1 节）：
  - 816 个非空行里，有 118 行做一次不改语义的编辑就让自检失败（`ci.yml` 7/170、`release-build.yml` 65/417、`release.yml` 46/229）；另有 8 行让核本身失败（`run` 要逐字相同，这是有意的）。
  - 九种维护改动里六种让自检红（`make lint-web` 失败）而核本身没问题：把三个工作流里的 `actions/checkout` 换一个 SHA 与版本（2 条样本的锚没了，因为 `workflows-samples-rb.mjs:10` 抄着那一行）；`publish` 的 `timeout-minutes` 20 改 30；`ci.yml` 的 `shard: [0, 1, 2]` 加一路；`release.yml` 里“# 真发布：”、`release-build.yml` 里“# 版本先经…”“# 起草的估计…”三句中文注释改个说法。给基准多加一个包则核本身红（`run` 逐字相同，有意的）；升级 `upload-artifact`、`setup-node` 不受影响。
  - G1–G3 与 runtime 的规则在 YAML 之下再按行认 shell 的字样（`;;` 结尾的行、`exit 1` 的位置、`fi`/`else` 起头的行），记录里已承认认不全（P7c 记录 §7“工作流守卫没有管的几种”）。
- **代价**：README“维护”教人升级 Action 时“各工作流里这个 Action 的 SHA 与行尾注释一起改，推分支看持续集成”（`README.md:57` 之后一段），照做升级 checkout 必红，要再去改样本文件里的常量；以后要让 Dependabot 之类自动提这种 PR，checkout 的每一次都要人接手。改工作流里任何一处被锚住的行（约七分之一），都要同时读懂并改对应的样本。把 `publish` 的脚本挪进一个文件这样的整理，会让 G1–G3 的规则与二十多条样本全部重写。
- **建议**：分三步，各自独立。①样本不抄 SHA：`CHECKOUT` 从真文件里读出来；注释不当锚。②样本改成对解析后的结构动手（删一个键、改一个值）再交给 `judge`，只留少数必须按文本的；顺带改用 `node --test`（`web/packages/api-client` 已经在用），九个工具各写一遍的 `misjudgedSamples`、`edited` 可以去掉。③`publish` 的两步守卫脚本挪进 `deploy/` 下的一个脚本，用假的 `gh`、`docker` 测它的行为（P7a 的台账里已有这样的桩），工作流守卫只核“这一步恰好调这个脚本”，G1–G3 的按行规则删掉。工作量：①小，②③各中。
- **裁定核对**：守卫进仓库是 M8 P7a 整分支审查 I2 的裁定；“`if` 与 `run` 逐字相同”是主控 2026-12-19、2026-12-21 的裁定；P7c 记录 §7 记了“守卫按行读、不解析 shell，主控定不再收”。这条不否定这些裁定，新的理由是量出来的耦合与“测行为可以替掉按行认字”。

### S36-08 关键词守卫的普通词规则会拦住无关的新代码
- **位置**：`tools/keywords.json`：`analytics`（`:299`）、`estimates`（`:417`）、`gantt-timeline`（`:450`）、`epics`（`:961`）、`billing`（`:1264`）、`enterprise-shells`（`:1310`）、`integrations`（`:1438`）、`brand`（`:1610`）等；`frontend-env`（`:1477`）；例外表 `:3949-3998`；`tools/keywords.mjs:102`。
- **现状与证据**：83 条内容规则里 21 条不分大小写，多数搜的是普通英文词：`estimat`、`time_?line`、`upgrade`、`payment`、`\btrial`、`integration`、`slack`、`wiki`、`analytics`、`plane`（子串）等；区分大小写的里面也有（`Epic`、整词的 `CE`/`EE`、`Sticky`）。范围是 `web/` 下全部的 `.ts`、`.tsx`、`.json`，注释也算。93 条规则自带 2092 个样本串，这是文件有 4000 行的原因。探针里 20 行代码，19 行与被删功能无关却被这类规则命中（第 20 行是有意要拦的 `window.open`），例如 `const estimatedRows = …`（`estimates`）、`buildActivityTimeline(…)`（`gantt-timeline`）、`const planet = "mars"`（`brand`）、“// integration test: …”（`integrations`）、`t("common.please_upgrade_your_browser")`（`billing`）、`const slackTime = …`（`integrations`）。规则的 `why` 里已经记着一串为躲误伤改过的正则（`ePic`、`webkitGetAsEntry`、`scrollMode`、`AxisTick`）。例外必须带 `until`，现有 6 条全是 `M9`，其中两条的理由写着“长期存在”“用户点开的仓库链接”，到 `phase` 改成 M9 的那天都得再登记一遍。另：`frontend-env` 把 `web/` 下的 `vite.config.ts` 这类 Node 端的配置也算在内，所以开发代理的端口没法用环境变量给（见 S36-10）。
- **代价**：下一次有人（v0 之后的贡献者，或下一轮迭代里做估算、时间线、集成、导出这些本来就在产品路线上的功能）写到这些词，`make lint-web` 以规则名失败，理由只在 4000 行的 JSON 里；每次都要收窄一条正则并补样本，或登记一条会过期的例外。守的东西（Plane 的旧功能回流）在 M1 完成三个月之后已经很难再发生。
- **建议**：v0 收尾时把规则分两类：按确切的符号、地址、文件路径写的（旧 URL、旧组件名、`old-*-urls`、`*-files`、工作流那几条）留着；纯普通词的那二十来条退役或收成确切的符号。给例外加一个“不到期”的写法（要理由），别让长期的例外每个 M 重登一遍。工作量：中（主要是逐条判断）。
- **裁定核对**：M1 设计 7.4 明写“M1 结束后这些规则继续守在持续集成里，防止删掉的功能重新长回来（总体设计 7.6）”。这是有意的；这里提的新理由是 v0 之后的开发会用到这些词，以及探针量出的误报面。把握“中”：误报是实测的，值不值得现在动是判断。

### S36-09 全部钉死，却没有提示升级的机制
- **位置**：`.github/`（只有三个工作流，没有 `dependabot.yml`）；`tools/workflows.mjs:46`（`EVENTS` 不许 `schedule`）；`README.md:53-77`（“维护”全是手动步骤）；`pnpm-workspace.yaml:109-155`（手写的安全覆盖）；`deploy/Dockerfile:7`、`deploy/compose.yaml:28`。
- **现状与证据**：Actions 按 SHA、golangci-lint 按校验和、两个基础镜像按摘要、Go 工具链按 `go.mod`、前端依赖按锁文件，都钉住了，这是对的。但在 `docs/v0`、`README.md`、`Makefile`、`.github` 里搜 `dependabot`、`renovate`、`govulncheck`、`pnpm audit`、`SECURITY.md`：一处都没有。CI 不查已知漏洞；工作流守卫只许 `push`、`pull_request`、`workflow_dispatch`、`workflow_call` 四种触发，定时的扫描写不进来。`pnpm-workspace.yaml` 里十几条 `overrides` 是人看到公告之后手加的。仓库也没有 `SECURITY.md`（开源之后别人报漏洞没有写明的去处）。
- **代价**：发布之后，Go 的补丁版、`pgx`、`golang.org/x/*`、distroless 与 PostgreSQL 镜像、Actions 出了安全修复，没有任何东西提醒；钉得越死，落后得越久。自部署的产品带着认证与文件上传，这是真实的暴露面。
- **建议**：加一份 `.github/dependabot.yml`（`github-actions`、`gomod`、`npm`、`docker` 四个生态；它不是工作流，不受 `EVENTS` 的限制），仓库设置里打开 Dependabot alerts；加 `SECURITY.md` 写报告的途径。Dependabot 给 Action 写的正是 `@<sha> # vX.Y.Z` 的形状，过得了 `pinned-actions`，但 checkout 的 PR 会撞上 S36-07 的常量，先修那一处。工作量：小。
- **裁定核对**：没有找到相关的裁定或讨论；“用别家的 Action 先问负责人”（spec R5）不涉及 Dependabot。把握“中”：负责人可能打算在 P8 设仓库规则时一并处理，文档里没有写。

### S36-10 清理项
- **位置与现状**（各自独立，都是小改）：
  1. `web/apps/web/vite.config.ts:10`、`:19` 与 `README.md:24`：开发时后端的地址 `127.0.0.1:8080` 写死在两处，8080 被占的机器只能改入库的文件；开发库的端口倒是可配的。
  2. `.github/workflows/ci.yml:3-5`：`on: push:` 不带分支过滤，推发布标签也会起一整套七个作业的 CI，测的是 main 上已经测过的同一个提交。
  3. `.github/workflows/release-build.yml:253-335` 与 `:340-426`：`runtime` 与 `runtime-release` 除了“自己构建”还是“下载制品”之外逐步相同，“Version”一步在五个作业里各抄一遍（`:110`、`:164`、`:234`、`:264`、`:350`）；守卫为此专门核两份相同。合成一个作业、按 `inputs.upload` 分两种来源即可。
  4. `Makefile:183-195`：`lint-web` 跑了每个工具的自检，唯独没有 `node tools/notices.mjs --self-check`（0.05 秒）；它的样本只在 `make dist` 时才跑，普通的 CI 发现不了。
  5. `tools/keywords.json`：样本里有 89 个已不存在的路径（无害，但读的人会去找）；测试支架的排除口径不一——`web-absolute-urls`（`:3877`）只排 `fake-*.ts` 不排 `.tsx`，`i18n-keys.mjs:155` 排全部 `fake-` 前缀，`workspaces-list-fetch`（`:2197`）只能逐个点名。
  6. `tools/deploy-docs-notes.mjs:15-25`：D4 把 `v0.1.0.md` 的七个标题写死，发布之后这一段永远只核一份不会再改的文件。
  7. `knip.jsonc:9`：一行约 1500 字的注释在讲各工具拆分的历史；`.github/workflows/ci.yml` 里的注释同样带着历次批准的日期与秒数，读配置的人要先跳过它们。
  8. `README.md`：476 行、113 KB，66 行超过 600 字符；“前端”一节 `:103-112` 是按 M 排的功能清单与集成记录，不是新人上手要读的。开发环境一节 `:11-26` 本身清楚，命令我核过的都在 `make help` 里。部署一节被 `tools/deploy-docs.mjs` 与 e2e 的夹具当作可执行的规格解析，拆文件时要一起改。
  9. `.github/workflows/ci.yml` 的 `web` 作业：单测一步红了，后面的 knip 与构建就不跑，一次推送只能看到一种失败。
- **建议**：顺手各改各的；第 1 项要先放宽 `frontend-env` 对 `vite.config.ts` 的范围。工作量：各为小。
- **裁定核对**：第 2 项的触发条件在 M0 设计 `:362`（每次推送与每个 PR），没有提标签；e2e 等 `server`、`web` 都过才跑是 M0/P6 spec `:236` 定的，这里不当问题报，只在第 4 节记它对时长的影响。

## 4. 架构与 SOLID

**职责划分是清楚的。** `Makefile` 是唯一的入口，CI 的每一步都是一条 `make` 命令，本机与 CI 走同一条路；版本与提交从 `make` 注入、先核后用（`Makefile:50-64`、`:238-241`）。发布链分三层：`release-build.yml` 只读、不上传、不登录；只有 `release.yml` 的两个作业有写权限且在 Environment 里；构建一次、测的与发的是同一份制品。脚本（`smoke.sh`、`release-inputs.sh`）每一步一行固定格式的输出、随机的资源名、`trap` 只删自己的东西，值得保留。`notices` 的读与判是纯函数、文件系统是端口，样本在内存里的小世界上跑，是这一片里设计最好的一组。

**守卫的盘点**（“样本”即自检的用例数；耗时是本机一次运行）：

| 守卫 | 守什么 | 逻辑 / 样本与登记（行） | 现成工具能否代替 | 评价 |
|---|---|---|---|---|
| `keywords.mjs` + `keywords.json` | 删掉的功能不回流、几条“只有一处”的约定、工作流的写法、许可证字段、网页里的外部地址 | 210 / 3999（93 条规则、6 条例外），1.0 秒 | 工作流那 6 条与 `zizmor`、`actionlint` 重合；代码符号类可用 oxlint 的 `no-restricted-*`；跨 JSON、CSS、YAML 的文本规则没有现成的 | 工具本身小而对；规则表过大，见 S36-08 |
| `workflows.mjs`、`-rb` | 工作流的结构：触发、权限、作业怎样连、几步脚本的写法 | 573 / 685（101 条） | 触发、权限、注入、`persist-credentials` 有 `zizmor` 的审计；“发布工作流怎样连”没有 | 结构核有价值；按行认 shell 与字面锚的样本过重，见 S36-07 |
| `deploy-docs.mjs` 等三份 | README 的部署步骤、配置表与 `config.yaml`、compose、Dockerfile 一致 | 569 / 354（66 条） | 没有 | 有价值（文档就是规格）；却漏了最简单的一条不变式，见 S36-01 |
| `parity.mjs` 等三份 | 每个用户故事有页面版与接口版，或有登记的理由 | 740 / 314 + 300（登记） | 没有 | 分母读的是 `docs/v0/M*-design.md` 的表，改设计文档会让 lint 红；`OUTSIDE`、`BEFORE_P6`、`CLOSED` 三张闭表写在代码里。v0 的验收工具，v0 之后的迭代若不沿用“故事编号”这套，就该整体冻结或删掉 |
| `propel-source.mjs` 等两份 | `third_party/` 的对应源码与锁定的 npm 包逐字节一致 | 327 / 230（26 条） | 没有 | AGPL 的需要，范围小，合理 |
| `notices.mjs` 等四份 | 生成第三方声明，许可证在允许表里、许可证文件的哈希登记过 | 763 / 554 + 340（登记）（72 条） | `go-licenses`、`license-checker` 能做一半，做不到“未登记即失败” | 是生成器不只是守卫，合理 |
| `release-gate.mjs` | Environment 有必须的审批人 | 140（19 条） | 没有 | 小而对 |
| `i18n-keys.mjs`、`lint-cap.mjs`、`phase.mjs` | 读到的翻译键有定义；警告数等于上限 | 167、64、17 | — | 小而对 |

合计约 1.03 万行，一次全跑约 2.3 秒，CI 的时间成本可以忽略；成本全在维护上。共同的问题是**每个工具各写一套自检的框架**（`misjudgedSamples`、`edited`、`pass`/`fail`，九处），以及**规则是被对抗式审查一条条逼出来的**（样本的名字就是审查的编号）：每堵一种写法加一条规则加几条样本，文件到 400 行就拆，于是 `workflows` 一组成了七个文件。按总体设计 §6.1、§6.3“不要过度设计”的标准，`workflows` 的按行规则与 `keywords` 的普通词规则是越过线的两处；其余我认为值得留。

**开闭**：加一个工作流、加一个发布专用的测试文件、加一种许可证、加一个故事，各有一处登记，漏了都会红——这是做得好的地方。反例是 S36-05（名单式的 lint 规则，漏加不红）与 S36-01（compose 的版本，漏改不红）。

**CI 的结构与时长**（数来自 `ci.yml` 的注释）：`server` 三路各限 25 分钟（bootstrap 包 919–1185 秒）、`web` 两路各限 25 分钟（绿的 548–1176 秒）、`e2e` 两片各限 35 分钟（约 1016–1309 秒）且排在前两者之后，所以一次推送从开始到全绿约 40–45 分钟；改到发布相关的文件再加一个约 23 分钟的检查运行。六周里加了三次路数、放宽了三次期限，说明测试的耗时在涨、靠预算在接；根因在测试本身（bootstrap 的组合测试、vitest 的 mock、e2e 的故事数），属 S32、S34、S35。就 CI 自己能做的：公开仓库的分钟数不计费，e2e 不等 `server`、`web` 可以省掉约 20 分钟的等待，但这是 M0/P6 定的，改要负责人同意。

**产物的可信链**：`build` 在一个 runner 上建一次并上传 → `smoke`、`runtime-release` 下载同一份 → `publish` 下载同一份、核校验和、推镜像、做来源证明、最后才建发布。镜像档案不在 `SHA256SUMS` 里，由 `release-inputs.sh` 以“镜像里的 `/nerve` 与核过的包里的逐字节相同”系上（`release-inputs.sh:63-67`）。链是完整的。

## 5. 测试

本片没有独立的测试文件，测试就是各工具的样本：七个工具共约 320 条用例（`workflows` 101、`notices` 72、`deploy-docs` 66、`parity` 的判定 28 加一组读法、`propel-source` 26、`release-gate` 19、`i18n-keys` 12），另有 `keywords` 各规则自带的 2092 个样本串；随 `make lint-web`（`notices` 的随 `make dist`）每次都跑。

- **有价值的**：`notices`、`deploy-docs`、`propel-source`、`parity` 的判定一半、`release-gate` 的样本都是“内存里一个干净的小世界 + 一次改动 + 必须给出的那句话”，表驱动、名字读得懂、每条规则至少一条该红的与一条该绿的，测的是行为。`keywords` 的每条规则带命中与不命中的样本，连 `files` 的范围也有样本，防止范围被悄悄改窄。
- **脆的**：`workflows` 的 101 条样本锚在真工作流的字面上（S36-07）。它们同时在做两件事——测守卫的逻辑、钉住真文件的写法——所以真文件一动就要改测试。
- **重复的**：九个工具各自实现自检的框架；`edited`（“旧文本须恰出现一次”）抄了三份（`workflows.mjs:289`、`deploy-docs.mjs:244`、`propel-source.mjs:195`）。
- **缺的**：
  - compose 的默认镜像没有任何用例用到（S36-01）；带反向代理的 compose 没有用例（S36-02）。
  - `publish` 的两步守卫与推镜像的脚本只有静态的按行核，没有执行过的测试（桩在台账里，不在仓库里）；P7a 的记录已登记“只在真标签上才证”。
  - shell 与 Python 脚本（`smoke.sh` 397 行、`release-inputs.sh`、`go-test-shard.sh`、`pack-release.py`）没有 `shellcheck` 之类的静态检查，只靠检查运行真跑。
  - `tools/*.mjs` 只过 oxlint，不过类型检查；对纯函数为主的这些文件影响不大。

## 6. 核过、没有问题的

- **CI 对 fork 的 PR**：三个工作流顶层都是 `permissions: contents: read`，没有 `pull_request_target`、`workflow_run`；`run` 里的 `${{ }}` 只有 `github.run_number`、`matrix.*`、`strategy.job-total` 这类白名单里的值，输入一律经 `env` 进脚本。fork 的 PR 拿不到写令牌，也注入不了命令。
- **发布构建的缓存**：`release-build.yml` 对 pnpm 的存储只还原、不存，键与 `ci.yml` 相同。标签上的运行读得到的只有默认分支存下的缓存；能写进那份缓存的只有 main 上已经合入的代码与锁文件里的依赖，它们本来就会在发布构建里执行，没有多出来的入口。Go 的构建不开缓存。
- **并发组**：`release.yml` 自己不设并发组，被调用的 `release-build.yml` 的组名带调用者的名字与 ref，不会与调用者互锁；main 上每次运行各占一组，不会被后来的推送顶掉。
- **`go-test-shard.sh`**：桶 `[0,100)` 由切点表划分，路数与表不符、表不递增即以用法错误退出；`-run` 模式选中的名单与分到的名单逐字比较，防“一个也没跑却通过”；`go test -list` 失败经 `pipefail` 让脚本失败。bootstrap 包里没有 Benchmark、Example、Fuzz，名单与实跑一致。
- **`Makefile` 的版本注入**：`VERSION`、`COMMIT`、`ARCH` 在第一个 `$(shell …)` 之前不展开地查 `$`，配方里只读导出的 shell 变量；`check-version` 是 `build`、`dist`、`image` 的第一个前置。`make tools` 对已有档案与新下载的都核校验和。
- **`smoke.sh`、`release-inputs.sh`**：随机名取不到时不拼前缀（不会按光秃秃的 `nerve-smoke-` 删别人的容器）；`fail` 都在主 shell 里调用，`exit` 生效；清理之后回查残留并以此改退出码。
- **`Dockerfile`**：基础镜像按索引摘要固定、不从 Docker Hub 拉；只有 `COPY`；程序属 root、以 65532 运行；健康检查走与 `serve` 同一份配置；构建上下文是 `dist/` 而不是仓库根。
- **compose 的起停次序**：`migrate` 在 `db` 健康之后跑一次、成功才起 `nerve`；`db` 不对外开端口；`nerve` 默认只绑 `127.0.0.1`；`stop_grace_period` 45 秒长于最坏的停机时间；`db` 与 `nerve` 都是 `unless-stopped`，主机重启后各自回来。升级的两行（先 `stop nerve` 再 `up -d --wait`）保证迁移时旧程序不在跑。
- **`runtime-grants.sql`**：`server/internal/bootstrap/runtime_role_test.go` 以恰好这些授权的角色跑 nerve，并在 `public` 里任何对象的权限与它不符时失败，所以新迁移漏授权会红。
- **`publish` 的镜像守卫在 containerd 镜像库下会把同一份构建认成另一份**：成立，但 P7a 记录的遗留已登记（“两道发布守卫只以桩证过的”①），关着失败、不会误推，不重复报。
- **`.oxlintrc.json` 的两份名单有没有过时的项**：263 项逐个对过，都还对得上现有的文件或目录。
- **`pnpm-workspace.yaml` 的 `overrides`**：逐条对过锁文件，都还有对应的包，没有死配置。

## 7. 复核

复核者没有看过审查过程。重要 1 条逐条核；一般 8 条（S36-02 至 S36-09）全核，其中缺陷与安全类 4 条（S36-02、03、04、09）都在内；轻微 1 条（S36-10）照准则不核，下表不列。每条先只看位置、从代码与配置推一遍，再对照审查者的说法。九条都成立，级别不动；审查者有三处说法不准，记在各条的理由里，都不改变结论。

**跑过的**（都只读、不起容器、不联网；临时文件都在 `.superpowers/sdd/final-reviews-1224/tmp/S36-verify/`，不落进源码树）

1. `node tools/deploy-docs.mjs --self-check` 与 `node tools/deploy-docs.mjs`（真仓库，都过）。再在 `world/` 里放一份镜像：`tools/deploy-docs*.mjs`、`README.md`、`config.yaml`、`deploy/compose.yaml`、`deploy/Dockerfile`、两个夹具与 `v0.1.0.md` 原样拷入，`Makefile` 的 `VERSION ?=` 改成 `0.1.1-dev`，在那里跑 `node tools/deploy-docs.mjs`（S36-01）。
2. `oxlint/` 里放真的 `.oxlintrc.json` 与同一份探针文件的三份拷贝（`import useSWR from "swr"` 加一处 `id!`），路径分别在名单里的 `core/store/workspace/` 与名单外的 `core/hooks/`、`core/components/new-feature/`，跑 `oxlint -c .oxlintrc.json .`（S36-05）。
3. `wf/base/` 里放 `tools/workflows*.mjs`、`release-build-paths.mjs` 与三个工作流的拷贝，不改工具本身，直接跑它的命令行：`wf/sweep.mjs` 对 816 个非空行各做一次不改语义的编辑（非注释行行尾加 ` # x`，注释行行尾加一个字），每次跑 `node tools/workflows.mjs` 与 `--self-check`；另做六种维护改动（S36-07）。逐行的结果在 `wf/sweep.json`。
4. 以 `tools/keywords.json` 的规则（`files` 与 `content` 两个正则照 `tools/keywords.mjs` 的用法）对 15 行与被删功能无关的代码匹配，路径取 `web/apps/web/core/components/example/new-feature.tsx`（S36-08）。
5. `pnpm exec tsc --noEmit --incremental false --composite false`：`web/packages/utils` 加 `--noImplicitReturns --noUnusedParameters --noUnusedLocals`；`web/apps/web` 先跑基线，再加 `--noUnusedParameters --noImplicitOverride`（S36-06）。
6. 量 `web/apps/web/build/client` 里 JS 与 CSS 的原始与 gzip 大小（S36-02）。

| 编号 | 结论 | 级别 | 怎么核的 | 理由 |
|---|---|---|---|---|
| S36-01 | 成立 | 重要 | 跑（第 1 项）；读 `deploy/compose.yaml`、`release.yml`、`tools/deploy-docs*.mjs`、`e2e/fixtures/compose.ts`、README“维护”“升级”、P7a/P7b 的 spec 与记录 | 镜像里照 README“维护”开 v0.1.1（`VERSION ?= 0.1.1-dev`）：没有说明时 D4 红（`Makefile:50: D4 docs/release-notes/v0.1.1.md is missing`），补一份三行的 `v0.1.1.md` 之后 `deploy-docs: ok`，而 `deploy/compose.yaml:14` 仍是 `…/nerve:0.1.0`。工具自己的样本也钉着这个状态是绿的：样本世界的 compose 写 `nerve:0.1.0`（`tools/deploy-docs-samples.mjs:121`），“D4 the default moved on, its notes in”把版本改成 `0.2.0-dev` 要求通过（`:319`）。推不翻的几处都查过：`release.yml:52-75` 的 `version` 作业只核标签的形状、提交在 main 上与说明文件在，不读 compose；compose 的三条测试总是往 `.env` 写 `NERVE_IMAGE`（`e2e/fixtures/compose.ts:181`），默认值没有被任何运行用到；`smoke.sh:212` 只读 `db` 的镜像；`tools/keywords.json` 没有管这一行的规则。已登记给 v0.1.1 的事项（P7b spec `:316`、P7b 记录 `:246`）是“做第一次升级”与“去掉安装第 1 步的半句”，没有这一行；`docs/v0` 里没有相关裁定。发布不打 `latest`（`release.yml:4-5`），所以这一行每版必改。级别维持“重要”：v0.1.0 本身不受影响（不是阻塞），但恰是“下一个版本之前该修”的一类，后果是新装的人不知情地装到旧版本。给修的人一句：照建议把默认值系到 `VERSION ?=` 的 `X.Y.Z`，开发期间 main 上的 compose 会指向还没发布的镜像（拉取时明着失败，与今天发布之前的状态一样）；不想这样就系到 `docs/release-notes/` 里最新的一份 |
| S36-02 | 成立 | 一般 | 读（`deploy/compose.yaml:19-21`、`:68-71`，`clientip.go:35-48`，`config.yaml:62-72`，README `:188`、`:400-401`，M8 设计 `:321`）；量了构建的大小 | 两点分开说。①压缩：M8 设计 §8.3 要 README 写明“反向代理负责 HTTPS 与压缩”（`M8-design.md:321`），README 全文只有 `:403` 一处“不压缩”说的是 `openapi.json`；`server/internal/platform` 里没有压缩的中间件。这一点是读出来的事实。构建 461 个 JS 与 CSS 文件、7.89 MB，gzip（6 级）之后 2.24 MB，与审查者的 2.12 MB 同一量级。②可信代理：compose 只把端口发布在 `127.0.0.1`、不定网段，README“反向代理”不提 Docker，也是事实；“nerve 看到的对端是网桥的网关”照规矩没法实测，但仓库里有同一机制的实测可作旁证——M2 的 C11（`docs/v0/M2-auth/reviews/P4-web-auth-review.md:283`、`:1313`）里主机上的客户端连容器发布的端口，容器里的 Caddy 记下的对端是 `172.17.0.1`。填错的后果照 `clientip.go:41-47` 推得出：对端不在表里即忽略 `X-Forwarded-For`，全部请求按一个地址进 `login_ip`（每分钟 30、突发 10）等几个桶，只记一条带 `peer` 的 WARN。没有推翻：compose 的注释写了“nerve 看到的连接对端”、WARN 里有真实的对端，运维查得到，所以是文档的缺口，不是程序的错，“一般”合适 |
| S36-03 | 成立 | 一般 | 读（`deploy/compose.yaml` 全文，`middleware.go:145-166`，`config.yaml:220-222`，README 全文搜“日志”与 `max-size`、`json-file`、`journald`） | compose 三个服务都没有 `logging:`；`withAccessLog` 对每个请求（含静态资源）记一行 INFO，只有两个探针降到 DEBUG；默认 `level: info`、`format: json`。Docker Engine 默认的 `json-file` 不设 `max-size` 即不轮转，这是 Docker 的行为、不是仓库里读得到的。README 里与“保留”有关的只有接口调用日志（`:329`、`:433`），没有容器日志。单个程序的安装走 systemd，journald 自己封顶，所以只有 compose 这条路有这个问题。增长的数是估算，多久写满取决于请求量与盘的大小；三行配置可修，“一般”合适 |
| S36-04 | 成立 | 一般 | 读（`deploy/compose.yaml:17`、`:29-32`，README `:152`、`:200`，P7a spec `:122`，P7b spec `:75`、`:125`） | 官方镜像以 `initdb --username=$POSTGRES_USER` 建库，这个角色就是超级用户；`migrate` 与 `nerve` 都以它连（`compose.yaml:17`）。README `:152` 写的是迁移的角色“不要超级用户”（不需要），不是“不得是”，compose 没有违背文档，也照 P7a spec §2.10 做；两个角色的做法在演练里以另一条路测着（P7b spec `:125`）。所以这是加固项：要先有 SQL 注入或进程被拿下才用得上，库不对外开端口。审查者已照实写了这些前提，级别没有抬高 |
| S36-05 | 成立 | 一般 | 跑（第 2 项）；数名单与导入 | 同一份探针文件，放在名单里的 `core/store/workspace/probe.ts` 报两个错（`no-restricted-imports`、`no-non-null-assertion`），放在 `core/hooks/use-new-thing.ts` 与 `core/components/new-feature/list.tsx` 零诊断。名单 111 项与 152 项（`.oxlintrc.json:119`、`:256`），第一份只有 15 项是目录通配，`core/hooks/**` 不在内。从 `swr` 导入值的非测试、非 `fake-*` 文件恰是审查者列的 5 个（另有 5 个文件只导入类型）。别处没有兜底：`tools/keywords.json` 的 93 条规则里没有管 `swr` 的。代价照准则那句话说得出：下一次新写取数的文件，漏加名单 1 处即不受 v0 设计 7.7（`v0-design.md:642`）这条规则管，没有东西报红 |
| S36-06 | 成立 | 一般 | 跑（第 5 项）；读 `scan/golangci.yml` 与 `scan/findings.tsv` | 扫描的配置确实开了 `sqlclosecheck`、`rowserrcheck`、`nilnesserr`、`copyloopvar`、`makezero`、`reassign`，结果里一条也没有；`bodyclose`、`noctx` 非测试 0 条；`errorlint` 非测试 3 条、`nilerr` 2 条，位置与审查者列的相同。TS：`utils` 三项全开 0 个错误（确认读了 71 个源文件）；`web/apps/web` 基线 58 个 `TS2307` 加 9 个连带，加 `--noUnusedParameters --noImplicitOverride` 之后只多 3 个 `TS4114` 与 1 个 `TS4115`，即 0 与 4，与审查者的数相同。`noImplicitReturns`、`noUnusedLocals` 与 `ui`、`propel`、`editor` 三个包的数没有重跑 |
| S36-07 | 成立 | 一般 | 跑（第 3 项） | 逐行的数与审查者的完全相同：816 个非空行里自检红 118 行（`ci.yml` 7/170、`release-build.yml` 65/417、`release.yml` 46/229），核本身红 8 行。说法上有一处不准：这 8 行在 118 行之内（核红时自检必红），不是“另有”；只让自检红而核不红的是 110 行。维护改动里，把三个工作流的 `actions/checkout` 换一个 SHA 与版本、`publish` 的 `timeout-minutes` 20 改 30、`ci.yml` 的 `shard: [0, 1, 2]` 加一路、把 `release.yml:117` 的“# 真发布：”改个说法，都是核过、自检红，报的是样本的锚“occurs 0 times, not once”；升级 `setup-node`、`upload-artifact` 两样都过。代价要说准：checkout 的常量只写在一处（`tools/workflows-samples-rb.mjs:10`，三条样本经它引用，升级时其中两条的锚落空），升级时多改 1 处；改超时、加一路各多改 1 条样本的锚。每次的量小，但 README 讲升级 Action 的一段（`:57-63`）没有提这一处，照做的人看到的是 `make lint-web` 以一条样本的名字失败。“挪脚本会让二十多条样本重写”是推断，没有核。已有的裁定（P7c 记录 `:316`“守卫按行读、不解析 shell，主控定不再收”）审查者引了，这条提的是另一件事（样本与真文件的耦合），不相抵 |
| S36-08 | 成立 | 一般 | 跑（第 4 项） | 93 条规则、83 条内容规则、其中 21 条带 `i`，与审查者的数相同。15 行探针全部命中：`estimatedRows` 与 `estimateReadingTime`（`estimates`）、`buildActivityTimeline` 与 `const timeline`（`gantt-timeline`）、`planet` 与 `Airplane`（`brand`）、“integration test”与 `slackTime`（`integrations`）、`please_upgrade_your_browser`、`trialRun`、`paymentDue` 与注释里的 upgrade（`billing`）、“see the wiki”（`pages-collaboration`）、`analyticsEnabled`（`analytics`）、`epicFail`（`epics`）。6 条例外的 `until` 都是 `M9`。实测坐实的是“无关的代码会被拦”；“估算、时间线、集成在产品路线上”没有出处，按推测看。M1 设计 7.4 的裁定审查者引了并给了新理由，照准则可以报 |
| S36-09 | 成立 | 一般 | 读（`.github/` 的目录、`Makefile`、三个工作流、`tools/workflows.mjs:46`，在 `docs/` 与 `README.md` 里搜五个词） | `.github/` 下只有 `workflows/` 三个文件，仓库里没有 `SECURITY.md`，`Makefile` 与工作流里没有任何 audit 或 vulncheck 的步骤，`EVENTS` 不含 `schedule`。有一处说法不准：`pnpm audit` 在 `docs/v0` 里并非“一处都没有”——P3b 选文档渲染器时手动跑过一次（`specs/P3b-api-docs.md:74`、`:106`），P4 spec R4（`specs/P4-web-pages.md:241`）删掉 `follow-redirects`、`form-data` 两条安全覆盖时写的理由是“若别的依赖日后带进它们，由 `pnpm audit` 与 P7a 的第三方核对看见”。但没有任何门禁或定时的东西跑 `pnpm audit`，所以这句话今天靠不住，结论反而更实。没有找到把它排给 P8 的记录（M8 设计 `:485` 的 P8 只有 Environment 与标签的规则集） |

**补充发现**：没有。核的过程中没有撞见审查者漏掉的“阻塞”或“重要”缺陷。
