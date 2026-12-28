# Nerve

一个轻量的多人协作项目管理系统，页面和接口能力完全对等：同一个账户，既可以由人在页面上使用，也可以由 Agent 通过接口使用。

- 后端：Go（单个可执行文件）+ PostgreSQL
- 前端：基于 [Plane](https://github.com/makeplane/plane) 前端分叉并裁剪
- 协议：[AGPL-3.0](LICENSE)

项目处于 v0 开发阶段，从 [docs/](docs/README.md) 开始阅读。

## 开发环境

需要安装（另外，`make tools` 以 `shasum` 核对 golangci-lint 的档案，macOS 与持续集成的 ubuntu runner 都自带）：
- Docker（含 Compose v2；`make plane-schema` 需要 Compose 2.22 或更高）
- Go 1.26 或更高。第一次在 `server/` 下执行 Go 命令时，会自动下载 `server/go.mod` 指定的 Go 1.27.5（前提是 `GOTOOLCHAIN=auto`，这是 Go 官方安装包的默认值；部分 Linux 发行版自带的 Go 默认是 `local`，需要先执行 `go env -w GOTOOLCHAIN=auto`）
- Node.js 24，并执行一次 `corepack enable`（pnpm 的版本由 `package.json` 锁定）。代码生成，以及前端的检查、开发和构建需要它

第一次启动：

```bash
pnpm install  # 安装 Node 依赖（代码生成和前端检查要用）
make dev-db   # 启动本地 Postgres 18（端口 55432，可用 NERVE_DEV_DB_PORT 修改）
make test     # 运行测试（需要 Docker：集成测试用 testcontainers 启动 Postgres）；make -j3 test 更快
make run      # 以 dev 配置运行后端，监听 127.0.0.1:8080；Ctrl-C 停止
make          # 查看所有命令
```

- 只跑单元测试、跳过需要 Docker 的集成测试：在 `server/` 下执行 `go test -short ./...`。
- `make test` 不用 Go 的测试缓存：缓存不跟踪 `server/` 之外的文件，契约测试读取的 `api/` 改了也会重放旧结果。直接执行 `go test` 时，改了 `api/` 要加 `-count=1`。
- `server/tools` 是独立的 Go 模块（代码生成工具），`server/` 下的 `go test ./...` 不进入它；`make test` 和 `make lint-go` 都另外在它里面跑一遍。
- `make test` 把 Go 测试分三路依次跑，有一路红了就停；`make -j3 test` 三路同时跑（18 核的 Mac 上约 4 分钟），机器正忙时别用它：太挤的时候，有期限的测试会等不及而红。分路是因为 `internal/bootstrap` 一个包就有数百个组合测试，一个接一个地跑会超过 `go test` 给一个包的期限（20 分钟，`GO_TEST_TIMEOUT` 可改）：它的每个测试按名字的哈希固定在一路（第 0 路少分，加测试不让别的测试换路），其他包和 `server/tools` 只在第 0 路。分法与切点表见 `tools/go-test-shard.sh`，路数与表的段数不符时以用法错误退出。
- `internal/bootstrap` 的测试八个一起跑，不随核数变（`go test -parallel` 可改）；会受别的测试影响的先单独跑完。新写的测试第一句说明自己怎么跑：`t.Parallel()`，或 `alone` 加原因。怎么选写在 `server/internal/bootstrap/parallel_test.go`；没说，或说了一起跑却量自己的用时，`internal/archtest` 会红。
- 持续集成的 `server` 任务也是这三路，每个作业跑一路（`make test-shard SHARD=<路> SHARDS=3`），带 `-v` 运行、日志里每个测试有起止两行。
- **本机的测试容器与 Docker**：测试容器的主机端口由测试自己选（Go 的 `pgtest`、`s3test` 与 e2e 的 `e2e/fixtures/host-port.ts`）：在 `[20000, 32767]` 里均匀随机取一个，先在 `127.0.0.1` 与 `0.0.0.0` 上试绑，再显式绑定；Docker 拒绝（别的进程抢先占了这个口）就删掉容器、换一个新口重起，至多三次。这一段在 macOS 的临时端口（49152–65535）、Docker Desktop 给容器挑口的一段（55000–65535）与 Linux 的临时端口（32768–60999）之外：让 Docker Desktop 自己挑口时，挑到的口可能正被本机的出站连接占着，端口转发静默失败，测试一直等映射端口到期限（Go 约 60 秒，e2e 10 秒）。e2e 的试绑是监听之后立即关上（Node 没有只绑定不监听的接口），开着 macOS 防火墙时系统可能问一次是否允许 node 接受传入连接。
  - 回收器（Ryuk）：e2e 的回收器也绑这一段的口（全局准备设 `TESTCONTAINERS_RYUK_PORT`，环境里已有就不动）；Go 的绑不了（testcontainers-go 的 `RYUK_PORT` 是容器里的口），每次 `go test` 仍有它一个由 Docker 挑的口。这一签名（等映射端口超时、“invalid port”）出在 Go 的回收器上时按环境处理、重跑一次；出在 Postgres 或 S3 的测试容器上就先查原因。
  - Docker 守护进程超时（`docker.sock` 上的 “context deadline exceeded”）时，记下 Docker Desktop 的后端日志 `~/Library/Containers/com.docker.docker/Data/log/host/com.docker.backend.log` 同一时刻的行，在同一 HEAD 上整套重跑一次；连续两次就停下来查 Docker 的资源（内存、磁盘、容器数）。
  - 重跑之前先等回收器收尸：这次运行留下的 testcontainers 容器（`docker ps --filter label=org.testcontainers`，含回收器）都退出、数为 0，再等 20 秒。
  - 不停、不删别的项目的容器，也不重启 Docker Desktop。
  - 可选的彻底做法（不是必需的）：把 macOS 的临时端口段收到 55000 以下、也不碰上面的一段，例如 `sudo sysctl -w net.inet.ip.portrange.first=32768 net.inet.ip.portrange.last=54999`（重启后恢复原值）。
- 后端的配置文件在 `server/configs/`，任何一项都可以用环境变量覆盖：`NERVE_` 加上配置路径，层级之间用双下划线，例如 `database.url` 对应 `NERVE_DATABASE__URL`。个人的本地覆盖写在 `server/configs/config.local.yaml`（不进仓库，只在 dev 环境生效）。
- **`make run` 说库比程序新**：别的分支给这个开发库做过更新的迁移。另起一个库（下一条），或者 `make dev-db-reset` 删掉它的数据、`make dev-db` 从头来。
- **换了开发库的端口时**：`NERVE_DEV_DB_PORT` 只改变 compose 映射的端口，`server/configs/config.dev.yaml` 中的数据库地址仍然是 55432。还需要覆盖 `database.url`，例如：

  ```bash
  NERVE_DEV_DB_PORT=55433 make dev-db
  NERVE_DATABASE__URL=postgres://nerve:nerve@localhost:55433/nerve?sslmode=disable make run
  ```

  或者在 `server/configs/config.local.yaml` 中写：

  ```yaml
  database:
    url: postgres://nerve:nerve@localhost:55433/nerve?sslmode=disable
  ```

## 维护

依赖由各自的锁文件钉住（`pnpm-lock.yaml`、`server/go.sum`），升级照常经持续集成。另有五样按 SHA、校验和或摘要钉住的东西：Actions 的 SHA 写在用到它的每个 `uses:` 行（升级时各行一起改），别的各只写在一处；更新时改那里，推分支看结果。“发布物的检查运行”是 `release-build.yml`：推送改到发布相关的文件（它的 `paths`：`release-build.yml` 与 `release.yml` 自己、`deploy/Dockerfile`、`deploy/compose.yaml`、`tools/notices*`、`Makefile`、锁文件等）时自动跑，两种架构各在自己的 runner 上构建、冒烟，不上传任何东西。

- **开一版**：`Makefile` 的 `VERSION ?=` 是开发中的那一版（例如 `0.1.0-dev`），去掉预发布段就是将要发布的 `<X.Y.Z>`。开下一版时，在同一个提交里：
  - 改 `VERSION ?=`；
  - 把 `deploy/compose.yaml` 里默认镜像（`x-nerve` 的 `image` 一行）的标签改成 `<X.Y.Z>`：别人取这一版的 `compose.yaml` 来装，里面的标签没改，装到的就是旧版。标签不带预发布段，所以试候选版（例如 `v<X.Y.Z>-rc.1`）时，要在 `.env` 里用 `NERVE_IMAGE` 写明候选版的镜像；
  - 加这一版的发布说明 `docs/release-notes/v<X.Y.Z>.md`：发布时它是发布页的正文，所以里面只写标签下的绝对地址，不写相对链接。其中“本版没有运行过的”一节点名本文件“部署”里每个没有人跑过的代码块（`<!-- unrun: <名> -->`）。接口有不兼容的改动时写明改了什么：接口文档的总说明是这样答应写程序的人的。

  后两样漏了，`make lint-web`（`tools/deploy-docs.mjs` 的 D4）会红。

- **已知的漏洞**：开一版之前先跑 `make audit`（要联网），报的处理完再开。它以 `govulncheck`（版本在 `server/tools/go.mod`）查 `server`（发布的两种 linux 架构各一遍，在哪种系统上跑都一样）与 `server/tools` 两个模块，以 `pnpm audit --prod` 查 npm 的生产依赖，另查 pnpm 自己（`package.json` 的 `packageManager`，不在锁文件里）；四样都跑完，有一样报了就失败，查不到也算失败。只在开发依赖里的它不查，另用 `pnpm audit` 看。
  - Go：`govulncheck` 只为代码走得到的漏洞失败，升到它写的 `Fixed in`。标准库的，改两个 `go.mod` 的 `toolchain` 行和上面“开发环境”里的版本号；`make lint-go` 说读不了导出数据时，golangci-lint 也要升。
  - npm：直接依赖改 `pnpm-workspace.yaml` 的 `catalog`。间接依赖先看 `overrides` 是不是钉着它；不是就临时钉到修好的版本、`pnpm install`，再删掉那一行装一次，锁文件会留着新版本。
  - pnpm：`corepack use pnpm@<修好的版本>`，它改好 `packageManager`（连校验和）再装一遍。持续集成也照这一行取 pnpm，别处不用改。

- **依赖更新的 PR**：Dependabot 每月开一次（`.github/dependabot.yml`）：Actions、Go、npm 的小版本与补丁各合成一个，只是 npm 里查代码的四样（`typescript`、`oxlint`、`oxfmt`、`knip`）另成一个；Actions 的大版本每个单独一个；`deploy/Dockerfile` 的基础镜像一个，示例 compose 的 PostgreSQL 一个。仓库设置里打开了 Dependabot 的安全更新时，修漏洞的 PR 随时会来，看法一样：
  - 持续集成与“发布物的检查运行”都要绿。红了在它的分支上补：Go 的生成物变了，`make gen` 后提交；第三方的登记不合，照下面那一条改；查代码的四样，照新版本报的改代码，哪一样要改很多，先把它退回原来的版本，余下的照合。
  - 读 PR 正文里各包的变更说明，找不兼容的改动。动到编辑器（`prosemirror-*`、`@tiptap/*`）或路由（`react-router`）时，另在真的浏览器里试输入法、粘贴、光标、前进与后退。Actions 的，照下一条以 `git ls-remote` 核 SHA 就是行尾写的版本。PostgreSQL 的正文里没有说明：标题两头的版本相同，是同一个版本重新构建过（多为底下 Debian 的库修了漏洞）；版本变了，看它的[发布说明](https://www.postgresql.org/docs/18/release.html)升级之后有没有要做的事，再 `git grep` 旧版本号，说明里写到的一起改。
  - 两个镜像的 PR 一时不合就留着，不要关：Dependabot 按标签记，关掉之后，同一个标签再重新构建它也不提了，而 `deploy/Dockerfile` 的 `nonroot` 一直是同一个标签。
  - 打了补丁的包（`pnpm-workspace.yaml` 的 `patchedDependencies`）升级不会出现在 PR 里：补丁按精确版本写，版本一变 pnpm 就不肯装，Dependabot 跳过这个包，只在它的运行记录里报错。自己升：把 `catalog` 与 `patchedDependencies` 里的版本号一起改，再 `pnpm install`。补丁打不上时，删掉它那一行装一次，用 `pnpm patch` 重做；上游已经修好的，那一行与补丁文件一起删。
  - 它不管、要自己看的：Go 的工具链（`toolchain` 行）、golangci-lint、pnpm 自己、PostgreSQL 的大版本（数据要迁移）与开发、测试用的 `postgres:18.6`、`overrides` 里写死的版本、npm 的大版本（`pnpm outdated -r`）、Go 模块的大版本（新的大版本换路径，例如 `/v5` 变 `/v6`，它只看原来的路径；到那个模块的 pkg.go.dev 页面上看），以及 `@makeplane/propel`（升级要连 `third_party/` 里的对应源码一起换）。

- **GitHub Actions 的 SHA**：工作流里的每个 `uses:` 都按提交 SHA 固定、行尾注释写版本，例如 `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`：标签可以被移到别的提交，SHA 不会。关键词守卫（`make lint-web`，`tools/keywords.json` 的 `pinned-actions` 与五条 `workflow-*`）只许这样写 GitHub 自己的 `actions/…`，本仓库的调用只许 `release.yml` 调 `./.github/workflows/release-build.yml` 那一处；`release.yml` 之外的工作流只许 checkout、setup-go、setup-node、cache（含 `cache/restore`）、upload-artifact、download-artifact，不许 `environment`、写权限与登录、推送、发布的命令；每个工作流 `run:` 里的 `${{ }}` 都只许 `github.sha`、`matrix.*` 这类几个值（别的经 `env:` 进来）。关键词只看一行一行的写法；工作流的结构由 `tools/workflows.mjs`（也在 `make lint-web` 里，以 `yaml` 读）守：触发只许 push、pull_request、workflow_dispatch、workflow_call，顶层只读，矩阵写死在文件里，两个发布工作流的作业怎样连、各有什么权限与 `environment`。改工作流时它红了，照它点名的那一条改；要改的是规则，连同 `tools/workflows.test.mjs`、`tools/workflows-rb.test.mjs` 里的样本一起改。升级一个 Action：在它的发布页看同一大版本里最新的发布（换大版本先读它的变更说明），再取那个版本的提交：

  ```bash
  git ls-remote --tags https://github.com/actions/checkout 'v7.0.1*'
  ```

  附注标签印两行，取名字带 `^{}` 的那一行（标签指向的提交；不带的那一行是标签对象自己，不是提交）；轻量标签只印一行，取它。不带 `*` 只印标签本身那一行，附注标签就取错了；`*` 也会带出 `v7.0.10` 这样的名字，只看名字恰是这个版本的行。各工作流里这个 Action 的 SHA 与行尾注释一起改，推分支看持续集成；改到 `release-build.yml` 或 `release.yml` 时推送也起发布物的检查运行。

- **golangci-lint**：版本只写在 `Makefile` 的 `GOLANGCI_LINT_VERSION`；四种平台（`darwin`、`linux` 的 `amd64`、`arm64`）的发布档案的 sha256 在 `tools/golangci-lint.sha256`，`make tools` 核过才解出。升级：改版本号，从那个版本的发布页取 `checksums.txt`，把这四个档案的行换进 `tools/golangci-lint.sha256`（格式不变：`<sha256>  <档案名>`），本机 `make lint-go`（它先跑 `make tools`，下载新档案、核过才解出），推分支看 `server (0)`。持续集成按这个文件的哈希缓存档案（`ci.yml` 的 “Cache the golangci-lint archive”）：命中主键时不重存，缓存里一份坏档案不会被换掉、不会自己好，此后读到它的每次 `server (0)` 都删掉、重下、核一次（日志多一行“已有的……不符”），不失败，只多一次下载，直到 `tools/golangci-lint.sha256` 变了、换了键；要早些换掉它只能删那一项缓存（要仓库的写权限）。这一点照 [P1b 记录](docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md)维持，不另改。

- **基础镜像的摘要**：nerve 镜像的基础（`gcr.io/distroless/static-debian13:nonroot`）在 `deploy/Dockerfile` 的 `FROM` 一行，示例 compose 的 PostgreSQL 在 `deploy/compose.yaml` 里 `db` 的 `image` 一行，都按索引的摘要固定（`<镜像>:<标签>@sha256:<64 位十六进制>`，标签只给人看）。`make image` 按 `FROM` 建，冒烟（`deploy/smoke.sh`）读 compose 的 `db` 那一行起 Postgres（本机 Apple 芯片上程序一步也挂进 `FROM` 的基础镜像里跑）。两行都保持这种写法、各一处：冒烟找不到恰一个按摘要的 `db` 镜像即失败（本机 Apple 芯片上 `FROM` 也这样核）。更新（不用登录）：

  ```bash
  docker buildx imagetools inspect gcr.io/distroless/static-debian13:nonroot
  docker buildx imagetools inspect postgres:18 --format '{{json (index .Image "linux/amd64").Config.Env}}'
  docker buildx imagetools inspect postgres:18.7
  ```

  第一、三行取输出开头的 `Digest:`（索引的摘要，下面列的平台要有 `linux/amd64` 与 `linux/arm64`）；第二行的 `PG_VERSION` 是 `postgres:18` 此刻指向的最新 18.x，第三行的标签照它写。改掉那一行的标签与 `sha256:…`，推分支即起发布物的检查运行：两种 runner 上以新的基础镜像构建、以新的 Postgres 冒烟。开发数据库、e2e 与 Go 测试的 `postgres:18.6`（三处同一个版本，要升一起升）与 `testcontainers/ryuk` 不是发布物，仍按标签。

- **第三方的登记**：`make dist` 以 `tools/notices.mjs` 写 `THIRD_PARTY_NOTICES`，对着 `tools/notices.json` 核：每个许可证都要在允许表（`allowed`，每个标识写着为什么可以随发布物发出）里；每个编进程序的 Go 模块都有一条登记（SPDX 表达式与许可证文件的 sha256，含编进去的包目录里的）；网页的生产依赖按 pnpm 读出的许可证核，没有许可证文件的包登记一行版权（`web.fallback`），捆进别的包里的第三方（`*.LICENSE.txt`）按 sha256 登记（`web.bundled`）。加或升依赖之后不合时 `make dist` 在这一步停下（工具退出 1、什么也不写），逐条点名：`… has no entry in tools/notices.json`、`… is not registered`、`… has sha256 …, registered …` 时，读那份许可证文件、核它的许可证，再在 `tools/notices.json` 写或改 SPDX 与 sha256；`… (stale)` 的登记已没有对象，删掉。`… is not allowed` 时不要顺手加进允许表：加一个允许的标识要写理由、经审查。

## 接口与代码生成

接口先写描述（OpenAPI 3.1），再写实现：

- `api/openapi.yaml` 是入口，列出所有路径；各模块的描述在 `api/modules/<模块>.yaml`，公共组件在 `api/common.yaml`。
- 改完描述后执行 `make gen`，把生成的文件和描述一起提交：
  - `make gen-go`：只需要 Go。生成 Go 接口层（`server/internal/modules/<模块>/adapter/http/gen/server.gen.go`、`server/internal/platform/httpserver/apigen/`）；每个模块的请求体结构表与查询参数表（同一目录的 `bodyshape.gen.go`、`paramshape.gen.go`，由 `server/tools/bodyshapegen` 读同一份接口描述生成，服务端据此在 handler 之前拒绝不合契约的请求体与查询参数）；sqlc 按 `server/sqlc.yaml` 从 `server/internal/modules/<模块>/adapter/postgres/queries/*.sql` 生成的查询代码（`adapter/postgres/gen/`；sqlc 以 `CGO_ENABLED=0` 运行，不需要 C 编译器）；以及从源码导出的两份：`api/problem-codes.json` 是每个错误码的 HTTP 状态，与模块的码在 `detail` 里说的话；`api/testdata/access-rules.json` 是授权规则表判给每种角色的结果，前端的 `core/store/user/access-rules.test.ts` 拿它核前端自己的那张表（`core/lib/permissions.ts`，页面按动作名问它）：每一行的角色、看工作区还是项目的角色、本人创建的算不算，再加上 store 与 `core/lib` 里按角色判断的函数。平时由写出它们的同一个测试核与源码相等，改了错误码的定义或授权规则要重新生成；规则改了而前端没跟上，前端那一条会红，照着改 `core/lib/permissions.ts` 那一行，按这个动作名问的页面就都跟上了。它不核的有两样：页面问的是不是它真正要做的那个动作（借别的动作的规则来问的，自己的规则改了它不会跟）；前端没有写进表、也没有函数替它核的动作，写在那条测试末尾的 `NOT_COMPARED`，这些规则改了要自己去找页面。新加的动作不进表、也不写在测试末尾就红。
  - `make gen-web`：打包好的 `api/dist/openapi.yaml`，以及 TS 客户端 `web/packages/api-client` 的类型，需要 Node（先执行 `pnpm install`）。它还由 `tools/public-api.mjs` 从 `api/dist/openapi.yaml` 写出 `server/internal/platform/apidoc/openapi.json`：这是给外人看的那一份，nerve 以 `go:embed` 编进程序，字节入库，`make gen-check` 一并核对。它与 dist 说同样的话，只有两处不同。一是把文档页不显示的错误码写成文字：每个操作的说明末尾是它的码与状态，总说明末尾是全部码的目录（状态、一句话，本地存储的地址答的码也在内）；那句话取自 Go 的错误定义，没有现成一句的码写在 `api/openapi.yaml` 的 `x-problem-code-notes`，多了少了脚本都会停。二是凡是回答或 Webhook 负载里有的对象，都不写 `additionalProperties: false`，只在请求里出现的才写：nerve 以后加属性，照这一份生成的客户端与接收端不该因此失败；请求与回答共用的对象因此也不写，可请求里多出来的属性照样被拒绝，总说明的 Compatibility 一节写明了。自己的测试仍用全部封闭的 dist，多出来的属性照样会红。`platform/apidoc` 的测试核这两样，手改在 server 的测试里也会红。
- 生成的文件不要手改。`make gen-check` 会重新生成一遍，检查生成物已经提交、没有差异；持续集成也执行这项检查。
- `make gen-check` 的 web 一半（`make gen-check-web`）先执行 `make lint-api`：以 `api/redocly.yaml` 的规则 lint 打包后的 `api/dist/openapi.yaml`。规则以 `all` 起、全开，与惯例冲突的逐条关掉，理由写在那个文件的注释里；redocly 升级时新加的规则会在这里显出来，当场决定开或关。`make lint-api` 不先打包：改了接口描述，先 `make gen-web`。它报的位置是 dist 的行列与 JSON 指针（如 `#/paths/~1api~1v0~1me/get`）：路径在 `api/openapi.yaml` 的 `paths` 里查到它所在的模块文件（`modules/<模块>.yaml#/paths/…`），`#/components/…` 是模块文件或 `api/common.yaml` 里同名的组件，`#/webhooks/…` 与根的各项在 `api/openapi.yaml` 本身。Makefile 调 redocly 的两处（打包、lint）都带 `REDOCLY_TELEMETRY=off`（与 turbo 的 `TURBO_TELEMETRY_DISABLED=1` 同一种写法）：`api/redocly.yaml` 的 `telemetry: off` 只在配置载得进来时生效，配置写坏或找不到时 redocly 照样上报使用数据。
- `api/openapi.yaml` 的根写 `servers: [{url: /}]`（提供这份文档的实例本身，路径都以 `/api/v0` 起头）与 `security: [{bearer: []}]`（文档对读者说的默认）；模块文件不写这两项（它们是 oapi-codegen 的输入）。
- 查询参数只写在描述里：一个操作只收它声明的，每个至多一次（声明为数组、`explode` 不是 `false` 的可以重复），值要合它声明的类型（布尔只收 `true`、`false`，整数，UUID）；不合的由 `platform/httpserver` 一处按生成的表回答 422。400 只给读不出来的请求：路径参数不合它的类型、带空字节或不是 UTF-8，必给的查询参数没给，查询串或 `cursor` 解不开。查询参数只能是文字、布尔、整数、UUID，或若干段文字：写了别的，`make gen` 会停。模块的代码不写参数名单，`bootstrap` 的整程序测试按描述逐个操作核对。
- 每个操作都写明 `security`（需要令牌的写 `[{bearer: []}]`，公开的写 `[]`）和 `x-problem-codes`（它可能返回的错误码；所有操作都可能返回的写在 `api/openapi.yaml` 顶层）；`webhooks:` 的项（nerve 发给接收端的请求）一律写 `security: []`：根有默认的 `bearer`，不写即是说投递要令牌。`apitest` 的测试核对这些写法，模块的 handler 测试要把声明的每个错误码都返回一次，状态与 `api/problem-codes.json` 不同也会红；声明了 `forbidden` 的，`bootstrap` 的权限矩阵里还要有角色真的得到它。
- 名字：集合的 schema 叫 `…List`，带 `next_cursor` 的一页叫 `…Page`，`PATCH` 的请求体叫 `…Update`，回答一页的 `GET` 的 `operationId` 叫 `list…`，路径参数写明是谁的 id（`{asset_id}`，不写 `{id}`），装着时刻的属性以 `_at` 结尾（例外只有 `failing_since` 与 `snoozed_till`，写在测试里）。它们是生成的客户端里的类型名、方法名与字段名，`apitest` 核对。
- 说明写给照接口写程序的人看：平实的英文，不写设计文档的章节、Go 的包与类型、权限动作的名字（谁可以做，用话说），也不写 nerve 锁了什么（只说调用方得到什么），泛指调用方用 they；说明长的，先一句“发什么、得到什么”，拒绝按先后编号排在最后；提到操作用它的 `operationId`。一个字段的词是固定的就给枚举，以后会增加的在说明里用反引号列全。`apitest`、`access` 与拿得到这些词的模块的测试核对。
- `make lint` 依次执行 `make lint-go`（golangci-lint）和 `make lint-web`（关键词守卫，每条页面故事都在某一份三浏览器配置里或在 `tools/browsers.mjs` 写明理由，`.oxlintrc.json` 按文件生效的规则列的每一项都还对得上文件，web 应用每一层只从下面的层导入（`tools/web-layers.mjs`），前端的类型检查、oxlint 警告数核对、格式检查、中英文翻译键一致性检查，以及 `tools/` 下脚本的 lint、`tools/` 和根目录配置文件的格式检查）。

## 前端

`web/apps/web` 和 `web/packages/*` 从 Plane 原样迁入，来源提交和之后的每一处改动见[前端改动清单](docs/v0/frontend-changes.md)；`web/packages/api-client` 是生成的 TS 客户端。前端任务由 turbo 按 `turbo.json` 编排，入口仍是 Makefile：

- **开发**：`make dev-db`、`make run` 启动后端，再在另一个终端执行 `make web-dev`，打开 http://127.0.0.1:3000 。Vite 把 `/api` 与 `/static` 转发给 `127.0.0.1:8080`；后端在别处时（例如 8080 被占，以 `NERVE_SERVER__ADDR` 换了口）用环境变量说，例如 `NERVE_DEV_API_URL=http://127.0.0.1:8081 make web-dev`。`make web-dev` 同时监视 `web/packages/*`：改了某个包的代码，这个包重新构建，页面随之更新。第一次启动时 Vite 要预构建依赖，页面如果报"Outdated Optimize Dep"，刷新一次即可。
- **单元测试**：`make test-web` 运行各包 `test` 脚本中的 vitest（经 turbo，本机照旧全跑），不走 turbo 的缓存，每次真跑（M7-M8-07.7）。持续集成的 `web` 任务分两路（`make test-web-shard WEB_SHARD=<路>/2`）：web 应用的测试文件按 vitest 的 `--shard` 对半分，生成物检查、lint、knip 与构建在第 1 路，各包的单测在第 2 路，两路合起来与 `make test-web` 相同。只给以后仍然有效的稳定逻辑写小测试，测试文件 `*.test.ts` 放在被测代码旁边；包里还没有 `test` 脚本时，加上 `"test": "vitest run"` 和开发依赖 `vitest`（`catalog:`）。`make test` 只运行 Go 测试。
- **没有前端环境变量**：前端与接口同源部署，接口一律用相对路径（`/api/…`），代码不读取 `process.env` 或 `import.meta.env.VITE_*`，关键词守卫看住这一点；唯一的例外是开发服务器的 `NERVE_DEV_API_URL`（上面“开发”），不进构建产物。`import.meta.env.DEV`、`PROD` 是 Vite 按构建模式给出的常量，不是环境变量。
- **构建**：`make build` 构建前端，复制到 `server/internal/platform/webui/dist/`，编译出内嵌前端的 `bin/nerve`。运行时要在 `server/` 目录下，`config.local.yaml` 才能生效：`cd server && NERVE_ENV=dev ../bin/nerve serve`，之后打开 http://127.0.0.1:8080 。`dist/` 中只提交了 `.gitkeep`，没有构建过前端时页面上只有一句提示。
- **清掉旧的构建产物**：`make build` 之后，`make run` 和 `go test` 都会继续内嵌这份构建。要去掉它：`find server/internal/platform/webui/dist -mindepth 1 ! -name .gitkeep -delete`（与 Makefile 里 `make build` 自己的清理命令相同）。
- **登录状态**：会话由令牌管理器（`web/apps/web/core/lib/auth/`）保管，不用 Cookie：注册、登录得到的令牌交给它，续期和退出由它完成。访问令牌只在内存里；刷新令牌和 `login_id` 存在 localStorage 的 `nerve.auth` 中，同一个浏览器的标签页共用这一个会话，一次只有一个标签页在续期（`navigator.locks`，没有它时用 localStorage 的租约，见"部署"一节的"HTTPS"一条）。带令牌的请求得到 401 时，认证中间件（同一目录）续期一次、重发一次；只有续期得到 401、或者重发后仍是 401 才结束会话，页面回到登录页。续期超时（8 秒）、断网或得到 401 以外的错误（如 429、5xx）时会话保留：打开或刷新页面时的第一次续期这样失败，页面显示"会话暂不可用"的界面（"Cannot reach the server for now"），按 `Retry-After` 或退避自动重试，也可以点"Try again"；使用中的续期这样失败，需要它的请求失败，不自动重试，其中第一次取账户的请求失败时也显示这个界面，但只能手动重试；账户已经取到过，后来再取失败时页面照旧。浏览器不许本站存数据时会话只在这一页的内存里，刷新后要重新登录，登录页事先说明。会话每次变化（本标签页或另一个标签页登录、退出，会话结束），stores 都按新会话重建；属于旧会话的请求以 `SessionChangedError` 结束，不再发出，也不续期重发。
- **能用的页面**（M3/P9 起）：登录、注册（注册关闭时，凭邀请链接仍可注册）；邀请链接的页面 `/workspace-invitations`（没登录时显示工作区和角色，登录后接受或忽略）；新手引导（资料一步；还没有工作区的人接着创建工作区，再邀请成员（规模选"Just myself"时创建之后就完成），发出邀请之后列出每个邀请的链接供复制，v0 不发邮件；已经有工作区的人资料一步之后就完成）；登录后的落点（上次打开的工作区；它不在列表中时，最早创建的那个；一个都没有时 `/create-workspace`）；创建工作区；工作区首页（问候、"快速入门指南"，第一次进入时的导览）；侧边栏的工作区菜单（切换、创建工作区、离开工作区、退出）和"项目导航"对话框；工作区设置的 general（名称、规模、时区，删除工作区）和 members（成员、改角色、移出、离开；管理员还有邀请：批量邀请、复制链接、改角色、删除）；个人设置的四个标签页（general、preferences、security、api-tokens，停用账户在 general 页）。项目的页面（M3/P10 起）：项目列表（卡片复制项目的链接；看得到而还不是成员的项目，卡片上加入）和已归档的项目（恢复、删除）；创建项目（负责人从工作区的管理员和成员中选；表情和图标的选择器，表情的数据由 Nerve 自己提供）；打开项目的地址时，不是成员的看到"加入项目"，看不到的看到"找不到项目"，已归档的看到它已归档；项目设置的 general（名称、标识、说明、可见性、时区、图标；归档、删除）、members（添加、改角色、移出、离开；负责人、默认负责人、访客可见全部）、features（迭代、模块、视图、收集箱的开关）和 automations（自动归档）；侧边栏拖动项目的顺序；标签式导航下项目页头的标签栏（默认打开的标签页、收进"更多"）。项目设置的 states 和 labels（M3/P11 起）：项目管理员和是工作区管理员的项目成员增删改、拖动排序，状态还能设为默认，标签能拖进、拖出标签组；项目的其他成员只能看，访客看到没有权限。个人主页（M3/P11 起）：访客打开别人的或自己的主页，看到用户卡片，工作项一栏说他没有权限；管理员和成员可按已分配、已创建、已关注三种关系查看可见项目内的工作项，支持本地筛选、分组和分页（M4/P13 已集成）。迭代与模块由 M6 接通（见下文“迭代与模块（M6）”一条）；通知、收集箱、视图与工作区跨项目列表、收藏与最近访问由 M7 接通（见下文“协作（M7）”一条）；Webhook 设置与接口调用日志等仍由 M8 对接，那之前不能把保留的这些页面当成已可用。
- **项目工作项（M4/P12–P15 已集成）**：列表、看板/泳道、表格、日历使用原生接口，支持分组续页、确认后排序/拖放、快速添加、属性编辑和 peek；富筛选只支持正向 AND，归档列表支持恢复/删除，个人主页有三种关系。编号/项目详情、创建表单、子项、关联、链接与富文本编辑器已接通；M4 不启用图片上传和附件（M5 起开放，见下一条）。[P12](docs/v0/M4-issue-core/reviews/P12-web-list-pages-review.md)、[P13](docs/v0/M4-issue-core/reviews/P13-web-filters-archives-profile-review.md)、[P14](docs/v0/M4-issue-core/reviews/P14-web-issue-detail-review.md) 记录各自准确 main CI 与归档。
- **协作与草稿（M4/P15 已集成）**：活动与评论分页、评论编辑/删除、工作项/评论表情、描述历史还原及 Markdown 复制、个人草稿保存/编辑/发布、顶部及命令弹窗的工作项搜索均沿原生接口。写操作服务端确认后才更新；失败说明原因，确认后列表读取失败只重试读取。评论增量同步只跟进当前已载窗口，HTTP 剪贴板受浏览器权限限制时显示失败，不作兼容绕过。失权、切换项目/工作区或会话后旧请求不能写回新范围。详情见[P15 阶段记录](docs/v0/M4-issue-core/reviews/P15-web-collaboration-drafts-search-review.md)。
- **文件（M5）**：头像与个人封面（个人设置与新手引导）、工作区图标、项目封面（29 个内置预设或上传）、工作项/评论/草稿的附件（选择或拖放、分页、下载、删除确认）与正文图片（粘贴、拖放、在编辑器间复制时由服务端建副本，撤销重做沿用同一图片）都经原生上传接口：申请、直传字节、确认后绑定。字节默认在本地文件根目录（下面“部署”一节），也可放在 S3 兼容存储。删除随工作项、评论、项目或工作区立即不可见，60 天后连同存储对象物理清理。详见 [M5 设计](docs/v0/M5-files/M5-design.md)与[P8 阶段记录](docs/v0/M5-files/reviews/P8-final-acceptance-review.md)。
- **迭代与模块（M6）**：迭代的列表（进行中的卡片、“即将开始”（含草稿）、“已结束”三段）、详情（工作项列表与进度侧栏）与归档目录；模块的列表（列表与卡片，排序、筛选、搜索）、详情（工作项列表与侧栏：状态、负责人与成员、日期、链接）与归档目录；两者的新建、修改、删除、归档与恢复，迭代另能把未完成的工作项转到别的迭代，已结束的迭代的进度由周期任务冻结（“部署”一节的 `planning.freeze_cycles`）。一个工作项至多在一个迭代、可在多个模块：详情、预览、列表与看板的行、表格的两列、新建与修改的弹窗、草稿和命令面板（`shift+c`、`shift+m`）都能改；项目页、迭代页、模块页的列表能按它们筛选、分组与排序，归档页能按它们筛选与分组，迭代页、模块页有自己的显示设置、本页新建与“添加已有”。项目设置关掉迭代或模块时，侧栏与命令面板不再给入口、写被拒，已有的数据照旧可读，再打开都在。都只调 `/api/v0`。详见 [M6 设计](docs/v0/M6-cycles-modules/M6-design.md)与[P8 阶段记录](docs/v0/M6-cycles-modules/reviews/P8-final-acceptance-review.md)。
- **协作（M7）**：通知页（页签、类型筛选与视图、卡片上的已读、归档与暂缓（预设与自定义）、加载更多、全部已读，点卡片在页内的浮层里看工作项）与顶栏的未读数，工作项详情、浮层与命令面板的“关注”；收集箱（在项目设置的 features 里打开）：管理员、成员与访客经新建弹窗提交，页签、筛选与排序，项目管理员分诊（接受、拒绝、暂缓、标重复），详情的描述图片、附件与链接，侧栏的待处理数；项目视图（列表页的搜索、筛选与排序，视图页，各列表页的另存与视图页的“更新视图”）与工作区视图（四个默认视图与已存视图，只画表格，跨项目列出调用者是成员的未归档项目里他看得到的工作项）；收藏（工作区的管理员与成员：侧栏的收藏区，有一层文件夹、可拖放；项目卡片，迭代、模块与两种视图的行，迭代页、模块页的命令面板都能加入、移出，模块列表与项目视图列表有“收藏”筛选）；首页的“最近”（工作项与项目，进入项目、打开工作项页时记录）。通知在写的事务提交之后由后台任务生成（“部署”一节的 `notification.fanout`）；删除项目、工作区之后，通知与视图、收藏、最近访问随分批任务软删，60 天后物理清理。都只调 `/api/v0`。详见 [M7 设计](docs/v0/M7-collaboration/M7-design.md)与[P8 阶段记录](docs/v0/M7-collaboration/reviews/P8-closeout-evidence-review.md)。
- **接口文档（M8/P3b）**：`/api-docs` 不登录可开，帮助菜单的“API 文档”在新标签页打开它；列出契约里的全部操作（各带自己的错误码与状态）、全部错误码的目录与 `webhooks:` 的各项（nerve 发给 Webhook 接收端的请求与负载）。渲染器是 RapiDoc 15.0.0（`pnpm-workspace.yaml` 的 `catalog` 钉准确的版本），打进构建、只在这一页懒加载，不从 CDN 取、不请求别的来源，在 nerve 的 CSP 之下工作；“试用”、授权、换服务器与载入别的文档都关着，页面只看、不替人发接口请求。文档页本身不读会话、不写浏览器存储，以不带凭据的 `fetch` 从 `/api/v0/openapi.json` 取文档（不经带令牌的生成客户端）；已登录时它所在的标签页与别的 app 标签页一样，由令牌管理器续期一次会话。`api-docs` 因此是工作区地址的保留名（`server/internal/modules/workspace/domain/reserved_slugs.txt` 的 `[app]` 段）。详见 [P3b 阶段记录](docs/v0/M8-open-release/reviews/P3b-api-docs-review.md) §4.7。
- **Webhook（M8/P4）**：工作区设置的“Webhooks”只给这个工作区的管理员（别人被设置的门挡在“没有权限”，页面也不取数）。列表、新建（地址框只有页面的一条规则“不为空”，其余由 nerve 判、拒绝的话在框下；五类事件各一个开关）、详情（状态与停用的原因、`failing_since` 与连续失败数、密钥不可用的提示，所有者的名字或“你”）、改（只发改了的字段，没有改动不能保存）、启用开关、换密钥、删除、测试投递，与投递记录子页 `…/settings/webhooks/<id>/deliveries`（只列调用者是所有者时的行、“更早的记录”接着取，不是所有者时写明）。密钥只在新建与换密钥的回答里、只在那个弹窗里显示一次，可以复制，不下载 CSV，密钥那一屏只有“关闭”能关，关了之后页面与浏览器里都不留它。不是所有者的管理员在详情页一直看得到“改动、开关或换密钥之后你成为所有者，之后按你看得到的项目投递，之前的投递记录你看不到”与现在的地址，写成功之后再提示一次；列表上的开关对他先确认。详情页的地址只认地址里的工作区的 Webhook，别的工作区的（也是管理员时）一律“找不到”。详见 [P4 阶段记录](docs/v0/M8-open-release/reviews/P4-web-pages-review.md) §4.3–§4.5。
- **接口调用日志（M8/P4）**：个人设置“开发者”下、API 令牌旁的“调用日志”（`/settings/profile/api-calls`）列出自己账户每一个通过认证的写请求——会话与令牌一样，包括网页自己在后台的写（打开页面记的最近访问、显示偏好、编辑描述时的自动保存）：时刻、方法与路径、状态、耗时、凭据（会话或令牌的名字）、IP、客户端与请求 id；可按自己的令牌筛，“更早的记录”接着取。页面写明不记内容、保留 30 天、哪些请求不在这里（与 `api/modules/audit.yaml` 的说明一致），记录约一秒之后才出现。详见 [P4 阶段记录](docs/v0/M8-open-release/reviews/P4-web-pages-review.md) §4.7。
- **已集成的前端清理（M4/P16）**：共享选择器贯通值与回调类型，no-shadow 已清零并升为错误；按原 AST 逐项核读者，当时保留的 M6/M7 仍活的焦点索引与成员 getter 已在 M7/P6a 全套删除（`getTabIndex`、两份 `tab-indices.ts` 与 `projectMemberIds`）。改动范围告警清零、各包上限只降，编辑器及菜单的键盘/生命周期已有拥有者回归。S2 最终入口、三浏览器影响矩阵及整分支终审已通过；P16 已合入 main `01e40e11`，准确 main CI `41290496985` 三作业全绿并归档清理，见[P16 记录](docs/v0/M4-issue-core/reviews/P16-web-cleanup-review.md)。M4 已于 2026-11-02 完成（[收官证据](docs/v0/M4-issue-core/reviews/closeout-integration.md)）。
- **lint 警告数等于上限**：每个包的 `check:lint` 脚本是 `node <到仓库根目录的相对路径>/tools/lint-cap.mjs <上限>`，它运行 oxlint，要求警告数正好等于上限，有任何错误都失败。警告多了，`make lint-web` 失败并列出这个包的全部警告：修掉新增的那几条，上限只能调低。警告少了（修掉了警告，或者删掉了带警告的代码），同样失败，并给出应调低到的数值：在同一个提交里把上限改成这个数。`make lint-web` 只打印失败任务的输出；要看某个包的全部警告，执行 `pnpm --filter <包名> exec oxlint --tsconfig=tsconfig.json .`。
- **web 的导入**：`.oxlintrc.json` 的 `no-restricted-imports` 对全部文件生效，只放过测试（`*.test.*`、`fake-*`、`*.fixture.ts`）与 `vitest.config.ts`。从 `swr` 只许导入类型：会话的取数经 `useSessionSWR`；与会话无关的，在那一行上写 `oxlint-disable-next-line no-restricted-imports -- <理由>`。测试的替身（`fake-*`）与 `vitest` 只有测试能导入；动态的 `import()` 它看不到，由关键词规则 `stand-in-import` 管。站内存储只经 `@nerve/hooks` 的 `siteStorage`（关键词规则 `site-storage`）。非空断言（`!`）在生产代码里一律不许，测试不算；开这条之前就有的几十个文件列在 `.oxlintrc.json` 末尾，那份名单只减不增：文件改名、搬走，或里面的断言都去掉了，`make lint-web`（`tools/oxlint-files.mjs`）就红，照它说的改名单。
- **web 的分层**：`web/apps/web` 的目录分层（`lib`、`services`、`store`、`hooks`、`components`、`layouts`、`app`，下面的不认识上面的），规则在 [v0 设计 7.8](docs/v0/v0-design.md)，由 `tools/web-layers.mjs` 看住；循环导入由 oxlint 的 `import/no-cycle` 拦，全部包都是；只为类型的导入写 `import type { A }`，`import { type A }` 会红：它在运行时仍载入那个文件。都没有例外名单：红了就把那一段搬到该在的层，或直接从兄弟文件导入。单独运行 `pnpm exec oxlint .` 看循环时加 `--tsconfig=tsconfig.json`，不加它不认 `@/`。
- **界面组件用哪一份**：三套组件库（`@nerve/ui`、`@nerve/propel/*`、npm 的 `@makeplane/propel`）各管一类，空状态、筛选的部件、属性下拉框也各只有一份，规则在 [v0 设计 7.9](docs/v0/v0-design.md)；不许的由根目录 `.oxlintrc.json` 的 `no-restricted-imports` 拦。
- **关键词守卫**：`make lint-web` 的第一步是 `node tools/keywords.mjs`，规则在 `tools/keywords.json`（M1 设计 7.4）。它检查 git 列出的文件（包括还没 `git add` 的新文件），命中规则、又没有登记例外就失败，并列出规则、文件、行号和命中的原文；规则或文件读取有问题时以 2 退出。删掉一个功能时，在同一个提交里加上它的规则：认它自己的名字（确切的符号、包名、文案的键、路径），不认普通词，每条带理由和命中、不命中的样本；它的旧地址不用另写，`/api/` 之后不是 `v0` 的都由 `plane-api-urls` 拦。确实要保留的命中登记为例外：规则、文件、命中的原文、理由，和到期的 M 或 Phase（一直留着的写 `never`），一条例外只覆盖一处；例外不再命中任何内容时守卫会提醒删掉它。`tools/` 下的脚本本身也由 `make lint-web` 检查：oxlint 不允许警告（根目录 `package.json` 的 `check:lint`）；oxfmt 检查它们和根目录的工具链配置的格式，文件列表只写在根目录 `package.json` 的 `fix:format` 里，`check:format` 就是带 `--check` 运行它。
- **修格式**：`pnpm exec turbo run fix:format` 用 oxfmt 就地格式化所有包，以及根目录 `fix:format` 列出的文件。
- **多语言**：只有 `en` 和 `zh-CN`（`web/packages/i18n/src/locales/`）。两种语言的命名空间文件和键必须完全一致，同一个键不能出现在两个命名空间里，`make lint-web` 检查（i18n 包的 `check:sync`）；加、删文案时两种语言一起改。本地存储或用户资料中的其他语言按英文处理。
- **未使用的代码**：`make knip` 先生成 web 的路由类型，再用 knip 检查未使用的文件、导出和依赖，配置在 `knip.jsonc`。它是门禁（M1/P3 清零之后）：有任何未使用的代码，或配置本身过时，都会失败。持续集成的 `web` 任务执行它。

## 端到端测试

`e2e/` 是 Playwright 项目（工作区包 `@nerve/e2e`），一个用户故事一个测试文件，放在 `e2e/stories/` 下。被测对象是 `make build` 编译出的 `bin/nerve`（内嵌前端）加上 Postgres 18。

M4列表专用三浏览器矩阵在当前 `make build` 之后运行 `pnpm --filter @nerve/e2e run test:m4-list`；可追加 `--project=chromium`、`--project=firefox` 或 `--project=webkit` 串行运行。先以同一命令追加 `--list` 看每种浏览器会跑哪些。WebKit按锁定的本地Playwright安装（`pnpm --filter @nerve/e2e exec playwright install webkit`），数据库仍由测试夹具管理；默认 `make e2e` 的浏览器范围不变。


- **第一次运行之前**，安装 Playwright 用的 Chromium 和 Firefox（下载到本机的缓存目录；升级 Playwright 之后再执行一次）。故事都在 Chromium 中运行，A4 的页面测试另在 Firefox 中运行（`e2e/playwright.config.ts` 的 `firefox` 项目）：

  ```bash
  cd e2e && pnpm exec playwright install chromium firefox
  ```

- **运行**：`make e2e`。它先执行 `make build`（没有改动时约 1 秒），再运行全部故事；`make e2e E2E_SHARD=1/2` 只跑两片中的第一片（Playwright 的 `--shard`，持续集成的 e2e 任务分两片并行，每片各跑一遍 `s3-fixture` 的依赖）。需要 Docker：测试用 testcontainers 启动一个 Postgres 容器，运行结束后自动删除。
- **本机的 Docker**：e2e 的 Postgres、S3 与回收器的主机端口，Docker 超时与重跑的做法，见上文“开发环境”的“本机的测试容器与 Docker”一条。
- **测试环境**：`e2e/global-setup.ts` 启动 Postgres，用 `bin/nerve migrate up` 迁移模板库 `nerve_template`。每个 Playwright worker 从模板复制出自己的库，用 test 配置启动自己的 `nerve serve`：nerve 在 `127.0.0.1:0` 上监听，把实际地址写进地址文件（`server.addr_file`），fixture 读出地址，`/readyz` 返回 200 之后才运行故事。故事从 `e2e/fixtures/test.ts` 导入 `test`：用 `api`（生成的 TS 客户端）、`request`、`page` 访问本 worker 的 nerve，用 `db` 查询它的数据库（每个 worker 一个连接池；断言函数按表放在 `e2e/fixtures/assert/`）。需要另一种配置的故事（例如关闭注册）用 `nerveWith` 在同一个库上另起一个 nerve。
- **页面的登录状态**：`signedInPage(tokens)` 给出一个已经登录、还没有加载任何东西的页面，`tokens` 来自 `login` 或 `register`（`nerveWith` 另起的 nerve 把它的地址作为第二个参数）。页面第一次加载时，在它的任何脚本运行之前，一条新的 `nerve.auth` 记录写进 localStorage；之后的加载、刷新和同一上下文里的其他标签页不再写，看到的是页面自己续期或删除之后的记录，和真实的浏览器一样。`e2e/fixtures/browser.ts` 的 `watchPage` 记录页面的接口请求、失败的接口请求、发往旧接口（`/api/v0` 之外）的请求、未处理的异常、控制台的错误和警告、CSP 违规，要在页面第一次打开之前调用；同一文件的 `expectQuietConsole` 先让页面写一条探针错误和一条探针警告、要求收到，再断言控制台没有别的错误和警告（参数点名允许的第三方警告，以及浏览器对 401 这类回答的报错）。
- **重复的 DOM `id`**：故事自己的浏览器上下文里，每个页面开着时一直有人看：两个元素用了同一个 `id`，故事就不过，并说是哪一页的哪一个（`e2e/fixtures/repeated-ids.ts`；图标里的 `<clipPath>` 一类不算）。
- **版本号与提交**：`make build` 把 `VERSION`（默认 `0.1.0-dev`，默认值只在 `Makefile` 里）与 `COMMIT`（默认 `git rev-parse HEAD`）写进 `bin/nerve`，例如 `make build VERSION=0.1.0`；不经 `make` 的 `go build`（没有 `-X`）版本报 `unknown`、提交取 Go 记的 VCS 印记；`go run`（`make run`）与测试程序连印记也没有，两者都报 `unknown`。两者先校验、不合即停（退出 2）：`VERSION` 照语义化版本（SemVer 2.0.0），`COMMIT` 为空或 40 位小写十六进制，值里带 `$` 的在读 `Makefile` 时就停，引号与反引号只是值里的字。带 `+` 的构建元数据（如 `1.0.0+build.7`）合语义化版本、`make build` 照收，但 Docker 的标签不收 `+`，`make image` 会以 Docker 的话失败；发布的版本由 `release.yml` 限成 `X.Y.Z` 或 `<base>-rc.<n>`。`bin/nerve` 是静态的（`CGO_ENABLED=0`）、`-trimpath`、带 `-s -w`（没有符号表与调试信息）：要以调试器挂上，用 `go run` 或自己去掉 `-s -w`。`make e2e` 把同样的两个值放进环境变量 `NERVE_VERSION`、`NERVE_COMMIT` 交给测试，S3 与 K13 (API) 核对 `/api/v0/instance` 返回的版本与提交。
- **同源**：S2 断言页面的所有请求都发往 nerve 自身（见"前端"一节的"没有前端环境变量"一条）；有请求发往别处时 S2 失败，失败信息列出这些请求。S2 还断言：未登录的页面只请求 `GET /api/v0/instance`，没有失败的请求、未处理的异常和 CSP 违规，控制台没有错误和警告（深链接点名允许一条第三方的警告：编辑器加载时 `is-emoji-supported` 反复读画布，Chromium 提示 `willReadFrequently`）；首页带 `Content-Security-Policy`。S2 等 `GET /api/v0/instance` 的回答和登录页的"Go to workspace"按钮出现，不等 `networkidle`：页面不读回答的请求一直算在途中，`networkidle` 会等到测试超时。
- **M5 的验收运行**（都不在默认 `make e2e` 中，先 `make build`）：`pnpm --filter @nerve/e2e run test:m5-demo` 是默认部署演示（F18）：在一个空库上以 `NERVE_ENV=prod` 执行 `nerve migrate up` 和 `nerve users create`，用 Node `crypto` 生成的 Ed25519 私钥（`NERVE_AUTH__JWT__PRIVATE_KEY_FILE`）和独占的 `NERVE_FILES__LOCAL__ROOT` 启动，不注入 test 配置和放宽的限速（`startNerve` 的 `deployment` 选项）；在 Chromium、Firefox、WebKit 中登录，上传头像、工作区图标、项目封面（预设与上传）、附件、粘贴的正文图片和评论文件，在同一地址重启后全部重读。`test:m5-slow` 在 Chromium 中把页面的上行限到 72 KiB/s，上传一个大于 1 MiB、超过 15 秒的附件（local 与 S3）。Go 的全链路清理演练在 `server/` 下运行：`NERVE_FILES_DRILL=1 go test -count=1 -run '^TestFilesCleanupDrill$' ./internal/bootstrap`（local 与 S3）。
- **M6 的验收运行**（都不在默认 `make e2e` 与持续集成中，先 `make build`；追加 `--list` 先核条数，M6 收尾时每种引擎 45 条、11 条）：`pnpm --filter @nerve/e2e run test:m6-pages` 在 Chromium、Firefox、WebKit 中各跑一遍 `e2e/stories/planning/` 的页面故事（标题为 `G<n> (page)`，`playwright.m6-pages.config.ts`；默认配置只在 Chromium 中跑它们）；`test:m6-acceptance` 在三种引擎中跑 `e2e/acceptance/` 的矩阵专用核对（标题为 `G<n> (acceptance)`：迭代页、模块页上的控件以键盘到达时焦点轮廓完整，命令面板选中的行，新建表单里换项目，归档页的迭代与模块词，模块的开关，迭代、模块的弹窗点外面关上、筛选按钮 Escape 之后的焦点与模块一行右键菜单的项；`playwright.m6-acceptance.config.ts`，默认配置的 `testDir` 是 `stories`，不跑这个目录）。WebKit 照上文 M4 一段安装。Go 的三个规模测试默认跳过（`make test` 不设它们的环境变量），在 `server/` 下一次只跑一个：`NERVE_PURGE_SCALE=1 go test -count=1 -timeout=30m -run '^TestPurgeScale$' ./internal/bootstrap`（物理清理；`NERVE_PURGE_SCALE_EVIDENCE` 给证据目录，不给时写进临时目录）；`NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=<目录> go test -count=1 -timeout=60m -run '^TestTheDeletionsAtTheScaleTarget$' ./internal/bootstrap`（删除项目、工作区之后的分批软删，含迭代、模块与两张归属表；M7/P8 起另含通知、视图、收藏、最近访问与收集箱条目五张表，等 `notification.delete_rows`、`navigation.delete_rows` 完成，每个任务的每一步至少两批）；同样两个变量与 `-timeout=30m -run '^TestTheFreezeAtTheScaleTarget$'`（冻结任务，5000 个项目；不给证据目录即失败）。
- **M7 的验收运行**（都不在默认 `make e2e` 与持续集成中，先 `make build build-s3-fixture`；追加 `--list` 先核条数，M7/P8 时每种引擎 101 条）：`pnpm --filter @nerve/e2e run test:m7-pages` 在 Chromium、Firefox、WebKit 中各跑一遍 `e2e/stories/collaboration/` 的页面故事（标题为 `H<n> (page)`，`playwright.m7-pages.config.ts`；默认配置只在 Chromium 中跑它们），WebKit 里 H8 (page) 扣住编辑器代码块的一条以写明的原因跳过（100 条过、1 条跳过）。上一条的 `test:m6-acceptance` 另跑 M7 的一条 `H12 (acceptance)`：项目视图列表页 700 像素宽时窄页头的筛选按钮的名字、`aria-expanded` 与 Escape 之后的焦点（`e2e/acceptance/h12-narrow-view-filters.spec.ts`），M7/P8 起每种引擎 12 条。本机跑 WebKit 时与另两种引擎分开、只用两个 worker：先 `--project=chromium --project=firefox`，再 `--project=webkit --workers=2`（负责人 2026-11-28：WebKit 的 GPU 进程反复崩溃会耗尽内核给崩溃进程的配额，本机的登录会话随之注销）；持续集成不变。Go 的规模测试默认跳过，在 `server/` 下一次只跑一个：清理与删除见上一条（删除的已含 M7 的五张表）；`NERVE_LIST_SCALE=1 go test -count=1 -timeout=60m -run '^TestIssueListScale$' ./internal/bootstrap`（项目、成员与工作区跨项目列表；`NERVE_LIST_SCALE_EVIDENCE` 给证据目录，不给时写进临时目录）；`NERVE_MEASURE_SCALE=1 NERVE_SCALE_EVIDENCE=<目录> go test -count=1 -timeout=30m -run '^TestAFanoutToAThousandSubscribers$' ./internal/bootstrap`（一次分发到 1000 个关注者），同样两个变量而 `-run` 换成 `'^TestTheAutoArchiveRoundWithAndWithoutNotifications$'`（自动归档的一轮，带与不带通知的订阅者）、`'^TestRequestsWhileAFanoutBacklogDrains$'`（分发的积压排空时的请求与新的通知）、`'^TestThePatchBenchmark$'`（工作项 PATCH 的写入基准）、`'^TestReadingALongInbox$'`（一个收件人有五万条通知时的未读数与各个列表，95 分位都要在 50 ms 以内）；这五个不给证据目录即失败。
- **M8 的发布验收运行**（都不在默认 `make e2e` 与持续集成中，各要 Docker、一次只跑一个；P8 在 Linux runner 上以发布物各跑一次）：先 `make dist VERSION=<版本>`（连同 `make build` 的 `bin/nerve`）、`make image ARCH=<amd64|arm64> VERSION=<版本>`。`NERVE_VERSION=<版本> pnpm --filter @nerve/e2e run test:release-compose` 在 Chromium 里照“部署”在示例 compose 上安装（K14 的接口版与页面版）、备份与恢复、第一次起失败之后重来，共四条，镜像是 `NERVE_RELEASE_IMAGE`，不给时是本机的 `nerve:<NERVE_VERSION>-<架构>`；`NERVE_DRILL_EVIDENCE=<目录> pnpm --filter @nerve/e2e run test:release-drill` 是部署演练（部署核对与 K15 的两条，PostgreSQL 照 compose 的 `db`），程序是 `NERVE_RELEASE_PROGRAM`，不给时是 `bin/nerve`，每条把原件写进 `NERVE_DRILL_EVIDENCE` 指的目录（不给即失败）。`--list` 不要这些变量。
- **只运行部分故事、打开浏览器调试**：先 `make build`，再直接运行 Playwright，`NERVE_VERSION`、`NERVE_COMMIT` 要与构建时的 `VERSION`、`COMMIT` 相同：

  ```bash
  cd e2e && NERVE_VERSION=0.1.0-dev NERVE_COMMIT=$(git rev-parse HEAD) pnpm exec playwright test s2 --headed
  ```

- **失败时**：报告在 `e2e/playwright-report/`（`cd e2e && pnpm exec playwright show-report` 打开），失败用例的操作记录（trace）、截图和数据库快照（`database.sql`，本 worker 数据库的 `pg_dump`，也是报告中的附件）在 `e2e/test-results/`，每个 worker 的 nerve 日志是 `e2e/test-results/nerve-w<编号>.log`。持续集成的 `e2e` 任务失败时，把这两个目录上传为 `playwright-report`。

## 部署

支持的部署：一个 nerve 进程连一个库（Webhook 的在途上限、按项目的写闸门与调用日志的缓冲都在进程里，以此为前提）；PostgreSQL 18（实测 18.7），以 UTF-8 的 locale 初始化（标签与搜索按它折叠与切词），`pg_trgm` 是受信任的扩展，迁移的角色是库的所有者、不要超级用户（“运维”的“工作项搜索扩展（M4/P8）”），迁移与服务分用两个角色时照“运维”的“迁移”；程序与镜像是 linux 的 amd64 与 arm64；文件存在本地目录，或 S3 兼容的对象存储（只实测过 SeaweedFS 4.52，“运维”的“S3 存储”）。nerve 直连 PostgreSQL：事务级的连接池代理（例如 PgBouncer 的 transaction 模式）会丢掉或拒绝启动包里的 `jit`、`plan_cache_mode`，River 还要 `LISTEN`，不支持。

本节依次是：安装（示例 compose）、安装（单个程序）、升级、备份与恢复、配置参考、运维（各条规则）。

### 安装（示例 compose）

示例 compose（`deploy/compose.yaml`）起 PostgreSQL 18.7（按摘要固定，以 `C.UTF-8` 初始化库，“运维”的“数据库的 locale”）、跑一次的 `migrate` 与 `nerve`，镜像的环境（`NERVE_ENV=prod`）、启动之前的迁移与停止的宽限期都已写好。`migrate` 与 `nerve` 的容器还限住了：根文件系统只读，没有 capability，取不得新的特权（`no-new-privileges`），`nerve` 能写的只有文件卷。

`migrate` 与 `nerve` 以角色 `nerve` 连库，它是库的所有者，不是超级用户。超级用户是 `postgres`：口令在初始化时随机取，没有人知道，只能在 `db` 容器里用它，`docker compose exec db psql -U postgres`。

<!-- install:begin -->
1. 要求：Linux 上的 Docker Engine 25 或更高、Compose 2.23.1 或更高（`docker version`、`docker compose version` 看版本；在 Compose 2.23.1、2.26.1、5.8 上实测过，再旧的会说这个文件不合格式）。镜像 `ghcr.io/open-nerve/nerve:<版本>` 在发布之后才有；发布之前在仓库里 `make dist` 再 `make image ARCH=<amd64|arm64>` 建出本机的 `nerve:<版本>-<架构>`，第 3 步的 `.env` 另写一行 `NERVE_IMAGE=nerve:<版本>-<架构>`。
2. 一个目录里放 `compose.yaml`（取 `deploy/compose.yaml`），在那里生成签名密钥（Ed25519，PKCS#8 PEM）。镜像以 uid 65532 运行，挂进去的文件保留主机上的属主与权限：先 `chmod 600`、再 `chown`——照着做的人不是 root，`chown` 之后已不是属主，再 `chmod` 得 `Operation not permitted`；之后读这个文件要 `sudo`（备份时 `sudo cp -p`）。Docker Desktop 的挂载不保留属主：那里只用于本机试跑，把密钥的权限改成 `0644`。
   ```bash
   openssl genpkey -algorithm ed25519 -out nerve-jwt.pem
   chmod 600 nerve-jwt.pem
   sudo chown 65532:65532 nerve-jwt.pem
   ```
3. 数据库的口令写进同一目录的 `.env`（只用字母与数字：它拼进连接地址与建角色的语句）；`.env` 里另外只写 compose 里带默认值的 `NERVE_IMAGE`、`NERVE_BIND`、`NERVE_PORT`。
   ```bash
   printf 'NERVE_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env
   chmod 600 .env
   ```
4. 起：库初始化、`migrate` 跑一次、`nerve` 健康之后才返回（Compose 把退出 0 的 `migrate` 当作完成）。
   ```bash
   docker compose up -d --wait
   ```
   第一次 `up` 失败或被打断过：原因看 `docker compose logs`，改好之后先 `docker compose down -v`，再 `up`。数据库只初始化一次，失败的那次也算：不删掉它，每次 `up` 都说 `db` 不健康（`unhealthy`），或者 `migrate` 一直说 `password authentication failed`（角色已经照写错的口令建好）。这时库里还没有东西，`-v` 删掉的只是那个半成品；第 5 步建过账户之后不要这样做。
5. 第一个账户：第一行在终端上不回显地提示两次口令，脚本里用第二行（从标准输入读一行）。口令 8–128 个字符，含大写与小写字母、数字与一个符号，不在常见口令名单里。
   ```bash
   docker compose run --rm nerve users create --email you@example.com
   printf '%s\n' "$PASSWORD" | docker compose run --rm -T nerve users create --email you@example.com
   ```
6. 安装之后核对三样：库的两列都是 `C.UTF-8`（PostgreSQL 16 起没有 `SHOW lc_ctype`）；`/readyz` 答 200；日志的第一条 `configuration loaded` 里 `env` 是 `prod`、`database.auto_migrate` 是 `false`。
   ```bash
   docker compose exec db psql -U nerve -d nerve -Atc "SELECT datcollate, datctype FROM pg_database WHERE datname = current_database()"
   curl -fsS http://127.0.0.1:8080/readyz
   docker compose logs nerve
   ```
7. 打开 `http://127.0.0.1:8080`（地址与端口由 `NERVE_BIND`、`NERVE_PORT` 改；放在公网上要在前面加反向代理与 HTTPS，“运维”的“反向代理”“HTTPS”），登录，照新手引导填资料、建工作区。
8. 停与起：`stop` 至多等 45 秒（`stop_grace_period`；停机最坏约 41 秒，“运维”的“停机”），库与文件留在两个卷里。`docker compose down -v` 会删掉这两个卷，要留的部署上不要用；它按项目名找、不按目录（`compose.yaml` 把项目名写死为 `nerve`，在别的目录里执行删的也是这一个部署）。两行紧接着执行时，28.3 之前的 Docker 偶尔来不及把容器记成停了，`up` 说 `db` `exited (0)`：再执行一次 `up` 即可。
   ```bash
   docker compose stop
   docker compose up -d --wait
   ```
<!-- install:end -->

### 安装（单个程序）

发布页（`https://github.com/open-nerve/NerveProject/releases`）的 `nerve_<版本>_linux_<amd64|arm64>.tar.gz` 里是静态的 `nerve`（只要 PostgreSQL）与三份声明，与 `SHA256SUMS` 一起下载。下面以 `nerve` 为迁移的角色（库的所有者）、以 `nerve_app`（属组角色 `nerve_runtime`）为服务登录的角色，照“运维”的“迁移”分用两个角色；只用一个角色时省掉 `nerve_runtime`、`nerve_app` 与授权一行，服务也以 `nerve` 连。配置写进 `/etc/nerve/nerve.env`（属 root、`chmod 600`，里面有库的口令）：`NERVE_ENV=prod`、`NERVE_DATABASE__URL=postgres://nerve_app:…@127.0.0.1:5432/nerve`、`NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/etc/nerve/nerve-jwt.pem`、`NERVE_FILES__LOCAL__ROOT=/var/lib/nerve/files`；签名密钥照“运维”的“签名密钥”生成，它与文件目录都属运行 nerve 的系统账户 `nerve`。M5 的默认部署演示（F18，`test:m5-demo`）与 M8 的部署演练以这样的单个程序起服务（演练用两个角色、先 `migrate up` 再授权再 `serve`）；这一小节的代码块本身没有测试照着跑。

以超级用户建角色与库（集群以 UTF-8 的 locale 初始化；口令换成自己的）：
<!-- unrun: single-database -->
```sql
CREATE ROLE nerve LOGIN PASSWORD '…';
CREATE DATABASE nerve OWNER nerve;
CREATE ROLE nerve_runtime NOLOGIN;
CREATE ROLE nerve_app LOGIN PASSWORD '…' IN ROLE nerve_runtime;
```

核对、解出、迁移（以库的所有者连）、授权（`deploy/runtime-grants.sql` 不在包里，取标签下的那一份 `https://github.com/open-nerve/NerveProject/blob/v<版本>/deploy/runtime-grants.sql`）、建第一个账户；以 root 执行（要读 `/etc/nerve/nerve.env`：`nerve` 的命令读与 `serve` 同一份配置）：
<!-- unrun: single-install -->
```bash
sha256sum --strict -c --ignore-missing SHA256SUMS
tar -xzf nerve_<版本>_linux_amd64.tar.gz && install -m 0755 nerve_<版本>_linux_amd64/nerve /usr/local/bin/
set -a; . /etc/nerve/nerve.env; set +a
NERVE_DATABASE__URL='postgres://nerve:…@127.0.0.1:5432/nerve' nerve migrate up
psql -v ON_ERROR_STOP=1 -f runtime-grants.sql 'postgres://nerve:…@127.0.0.1:5432/nerve'
nerve users create --email you@example.com
```

systemd 单元的样例（`/etc/systemd/system/nerve.service`，`TimeoutStopSec` 比停机最坏的约 41 秒长）；`sudo systemctl enable --now nerve` 之后以同一份配置执行 `nerve healthcheck`（探本机的 `/readyz`，就绪时退出 0）：
<!-- unrun: systemd-unit -->
```ini
[Service]
Type=simple
User=nerve
EnvironmentFile=/etc/nerve/nerve.env
ExecStart=/usr/local/bin/nerve serve
TimeoutStopSec=45
Restart=on-failure
[Install]
WantedBy=multi-user.target
```

### 升级

先读新版本发布说明的“升级”一节，再依次：备份（下一小节，三样一起）→ 停 nerve → 换镜像或程序 → 以库的所有者 `migrate up`（分用两个角色时之后再执行一次新版本的 `runtime-grants.sql`，“运维”的“迁移”）→ 起 → 让开着的网页刷新一次（旧页面要加载的脚本块已不在新程序里）。

示例 compose：先把 `.env` 里的 `NERVE_IMAGE`（或 compose 里 `x-nerve` 的 `image` 一行）换成新版本；`up -d --wait` 先跑一次 `migrate`（已是最新时什么也不做），成功之后才起 `nerve`：
<!-- unrun: upgrade-compose -->
```bash
docker compose stop nerve
docker compose up -d --wait
```

单个程序：照“安装（单个程序）”核对、解出新版本的包，以 root 执行：
<!-- unrun: upgrade-single -->
```bash
systemctl stop nerve
install -m 0755 nerve_<版本>_linux_amd64/nerve /usr/local/bin/
set -a; . /etc/nerve/nerve.env; set +a
NERVE_DATABASE__URL='postgres://nerve:…@127.0.0.1:5432/nerve' nerve migrate up
psql -v ON_ERROR_STOP=1 -f runtime-grants.sql 'postgres://nerve:…@127.0.0.1:5432/nerve'
systemctl start nerve
```

不支持降级：旧程序连上升级过的库时，`nerve serve`、`nerve migrate up`、`nerve migrate down`、`nerve users` 与 `nerve workspaces` 都报错退出，什么也不写，错误里写明库与程序各到第几个迁移（示例 compose 里先停下的是 `migrate`，这句话在 `docker compose logs migrate`）；`nerve migrate status` 照常列出，末尾多一行说库更新；升级时还在运行的旧程序，`/readyz` 从此答 503。换回新版程序，或恢复升级之前的备份。启动时库连不上或读不到版本，这一项就没有核，`nerve serve` 照常启动，记一条 WARN `database version not checked`。`nerve migrate down`（撤掉最近的一个迁移）是开发用的，不是回退的路：一个迁移的回退多半连同数据删掉它建的表或列。所以 `NERVE_ENV=prod` 时它拒绝执行，错误里写明会撤掉哪一个迁移；真要连数据一起删，加 `--destroy-data`。

### 备份与恢复

三样一起备份、恢复到彼此一致的时点：数据库、文件（本地的根目录，或 S3 的前缀）与签名密钥（“运维”的“本地文件存储”“签名密钥”）。

- **备份**：数据库以 `pg_dump -Fc`（分用两个角色时另以超级用户存 `pg_dumpall --globals-only`：角色不在库的备份里）；文件根目录原样拷贝（`cp -a`），或 S3 前缀下的全部对象；签名密钥（示例 compose 的在 Linux 上属 65532、`600`，拷要 `sudo cp -p nerve-jwt.pem …`，连同 `.env`）。**先库后文件**：对象只由行决定、定稿之后不改写，库之后拷的文件盖住库里引用的全部对象；反过来，两步之间上传的附件有行而没有字节。S3 不能靠桶的版本（启动时拒开过版本控制的桶）。
- **恢复**到新的库与新的目录或前缀，**不能**指向生产的根目录或前缀：清理会删掉没有行引用、存入早于 24 小时的对象，即生产在这份备份之后上传的。用同一把签名密钥，没有它时照“运维”的“签名密钥”。以超级用户执行全局对象时有一条错误 `role "postgres" already exists`，可以不管；同名的角色（`postgres` 在内）的口令变成原服务器的。备份那一刻正在运行的后台任务恢复出来仍是 `running`：同名的周期任务（例如文件的清理 `asset.cleanup`）要等 River 把它当作卡住的任务收走（它开始运行 5 分钟之后）才再排，赶不上启动时的那一次就等下一个间隔，所以文件的清理至多晚约一小时；清理因此只会少删，不会多删。
- **先以 `webhook.delivery_enabled=false` 起**（`NERVE_WEBHOOK__DELIVERY_ENABLED=false`），起来之后先看启动日志第一条的 `webhook.delivery_enabled` 是 `false`，再核对数据，之后去掉它重起。关着时写不排投递，测试投递答 409；备份那一刻排着的投递，在 nerve 当选 River leader 之后的第一次补链（通常几秒，至多二十来秒）全部丢弃，之后打开也不补投（接替生产的恢复照这个次序做，那些投递就没有了）。指向生产的 Webhook 没有服务器管理员的命令可改，要由各工作区的管理员在页面或接口上改掉或停用。预发与演练的实例一直关着，只有接替生产才打开。

单个程序、两个角色（同“安装（单个程序）”），以 root 执行。M8 的部署演练照这个次序备份与恢复：库的几步以等价的命令在容器里执行，它的夹具核对其中六条库命令（存角色、存库、建库、`pg_restore`、`migrate up`、授权）依次在这里；`umask`、拷文件与密钥、`chown`、读 `nerve.env`、关投递与 `systemctl` 几行没有测试照着跑（发布说明的“本版没有运行过的”）：
<!-- single-backup:begin -->
```bash
# 备份：先库后文件，都进 backup/；umask 077 让备份（口令与令牌的哈希、封存的 Webhook 密钥、全部附件）只有 root 读得到
umask 077
mkdir -p backup && pg_dumpall --globals-only -d 'postgres://postgres:…@127.0.0.1:5432/postgres' > backup/globals.sql
pg_dump -Fc -f backup/nerve.dump 'postgres://nerve:…@127.0.0.1:5432/nerve'
cp -a /var/lib/nerve/files backup/ && cp -p /etc/nerve/nerve-jwt.pem /etc/nerve/nerve.env backup/
# 恢复：新机器上装好程序与系统账户 nerve，PostgreSQL 里还没有这些角色与库；backup/ 拷过去之后
cp -a backup/files /var/lib/nerve/ && cp -p backup/nerve-jwt.pem backup/nerve.env /etc/nerve/ && chown -R nerve:nerve /var/lib/nerve/files /etc/nerve/nerve-jwt.pem
psql -f backup/globals.sql 'postgres://postgres:…@127.0.0.1:5432/postgres'
psql -v ON_ERROR_STOP=1 -c 'CREATE DATABASE nerve OWNER nerve' 'postgres://postgres:…@127.0.0.1:5432/postgres'
pg_restore --exit-on-error -d 'postgres://nerve:…@127.0.0.1:5432/nerve' backup/nerve.dump
set -a; . /etc/nerve/nerve.env; set +a
NERVE_DATABASE__URL='postgres://nerve:…@127.0.0.1:5432/nerve' nerve migrate up
psql -v ON_ERROR_STOP=1 -f runtime-grants.sql 'postgres://nerve:…@127.0.0.1:5432/nerve'
printf '\nNERVE_WEBHOOK__DELIVERY_ENABLED=false\n' >> /etc/nerve/nerve.env && systemctl start nerve
```
<!-- single-backup:end -->

示例 compose，在放 `compose.yaml` 的目录里执行：文件经 `--volumes-from` 借 `nerve` 容器的挂载读写（不写卷名，备份时只读），`tar` 在 `db` 的镜像里以 root 跑（`docker compose config --images db` 从 `compose.yaml` 读出这个镜像，`db` 没起也行）、`-p` 保留 65532 的属主；恢复先只起 `db`（它建好角色 `nerve` 与空的库，`migrate` 还不跑），`docker compose create nerve` 只建容器与卷、不起；关投递是同目录的 `compose.override.yaml`（不带 `-f` 时 Compose 自动读它），核对之后删掉它再起。M8 的 compose 备份与恢复测试照这些命令逐字执行。

`compose.yaml` 把项目名写死为 `nerve`，换目录不换项目：下面的恢复写给另一台机器，或原来的项目已经删掉之后。原部署还在同一台机器上时（例如在那里试一次恢复），在新目录的 `.env` 里另写 `COMPOSE_PROJECT_NAME=<另一个名字>` 与 `NERVE_PORT=<另一个端口>`（原部署定住过网段时，新目录的 `compose.yaml` 换一段，连同 `NERVE_SERVER__TRUSTED_PROXIES`）：Compose 读同目录 `.env` 里的项目名，它压过 `compose.yaml` 的 `name:`（shell 里的 `COMPOSE_PROJECT_NAME` 与 `-p` 又压过它），项目名就跟着这个目录。`down -v` 只在这个名字生效时执行（在这个目录里）：别的目录里不带它，删掉的会是原部署的容器与两个卷。
<!-- compose-backup:begin -->
```bash
# 备份（db 要在跑，nerve 在跑或停着都可以）：先库后文件，都进 backup/；umask 077 让备份只有自己读得到
umask 077
mkdir -p backup
docker compose exec -T db pg_dump -U nerve -Fc nerve > backup/nerve.dump
docker run --rm --volumes-from "$(docker compose ps -aq nerve):ro" "$(docker compose config --images db)" tar -C /var/lib/nerve/files -cpf - . > backup/nerve-files.tar
sudo cp -p nerve-jwt.pem .env backup/
# 恢复：新目录里放 compose.yaml 与 backup/ 里的四个文件（密钥仍以 sudo cp -p，保持 65532 与 600），在那里执行；
# 项目名写死为 nerve、换目录不换项目：原部署还在这台机器上时，新目录的 .env 另写 COMPOSE_PROJECT_NAME=<另一个名字> 与 NERVE_PORT=<另一个端口>
docker compose up -d --wait db
docker compose exec -T db pg_restore -U nerve -d nerve --exit-on-error < nerve.dump
docker compose create nerve
docker run --rm -i --volumes-from "$(docker compose ps -aq nerve)" "$(docker compose config --images db)" tar -C /var/lib/nerve/files -xpf - < nerve-files.tar
# 关着投递起：同目录的 compose.override.yaml 给 nerve 加这个变量（Compose 自动读它，environment 逐键合并）
printf 'services:\n  nerve:\n    environment:\n      NERVE_WEBHOOK__DELIVERY_ENABLED: "false"\n' > compose.override.yaml
docker compose up -d --wait
```
起来之后先看 `docker compose logs nerve` 第一条的 `webhook.delivery_enabled` 是 `false`，再核对数据。下面这一行打开投递：核对之后、要接手生产时才执行（预发与演练的实例一直关着）。
```bash
rm compose.override.yaml && docker compose up -d --wait
```
<!-- compose-backup:end -->

### 配置参考

全部配置项与默认值在 `server/configs/config.yaml`：它随程序内嵌、带注释，是唯一的清单；包与镜像里没有这个文件，取标签下的那一份 `https://github.com/open-nerve/NerveProject/blob/v<版本>/server/configs/config.yaml`。各环境的差在同目录的 `config.{dev,test,prod}.yaml`：prod 只改 `database.auto_migrate: false`（`auth.signup_enabled` 的基础值就是 `false`），prod 必填 `database.url` 与 `auth.jwt.private_key_file`。任一项以环境变量覆盖（`NERVE_` 加路径、层级之间双下划线、列表用逗号，例如 `NERVE_SERVER__TRUSTED_PROXIES=10.0.0.0/8,fd00::/8`），或放一份 `config.yaml`、`config.prod.yaml` 在 `NERVE_CONFIG_DIR` 指的目录里；从低到高依次是内嵌的 `config.yaml`、内嵌的 `config.<env>.yaml`、`NERVE_CONFIG_DIR` 里的这两份、（只 dev）`server/configs/config.local.yaml`、环境变量。生效的配置是启动日志的第一条 `configuration loaded`（秘密与路径只记是否设了，键名带 `_set`），以它核对。`cleanup.*` 是共用清理的批量与周期，它每次运行的预算却是 `files.cleanup_budget`（M5/P2 复用，没有改名）。

下表按节列出全部的键（相对于节，嵌套的写成 `jwt.private_key_file`；恰是 `per_minute`、`burst` 两个键的限流桶只写桶名）。默认值与取值范围只在 `config.yaml` 的注释里，不抄在这里：两处写会走散。

<!-- config-reference:begin -->
| 节 | 键 | 管什么 | 运维里讲它的一条 |
|---|---|---|---|
| `server` | `addr`、`read_header_timeout`、`read_timeout`、`write_timeout`、`shutdown_timeout`、`request_timeout`、`max_body_bytes`、`addr_file`、`trusted_proxies` | 监听地址、连接与请求的期限、JSON 请求体的上限、可信的反向代理 | “反向代理”“停机” |
| `database` | `url`、`max_conns`、`auto_migrate`、`commit_timeout`、`lock_timeout` | 连接地址、连接池、启动时是否迁移、提交与等锁的期限 | “迁移”“等锁的期限”“工作项的写闸门”“数据库的连接数” |
| `auth` | `signup_enabled`、`access_token_ttl`、`session_ttl`、`refresh_deadline`、`session_cleanup_interval`、`jwt.private_key_file`、`password.argon2_memory_kib`、`password.argon2_iterations`、`password.argon2_parallelism`、`password.max_concurrent_hashes`、`password.max_wait` | 注册、访问令牌与会话的期限、签名密钥、口令的哈希 | “注册”“签名密钥” |
| `ratelimit` | `ipv6_prefix_len`、`anonymous`、`auth_failure`、`authenticated`、`login_ip`、`login_ip_email`、`register_ip`、`password_user` | 按客户端 IP、凭据与账户的限流 | “反向代理”“注册” |
| `clock` | `offset` | 业务时钟的偏移（只 test 可非零） | “后台任务与自动归档” |
| `outbound` | `allow_cidrs` | 链接抓取的地址放行（只 test 可非空） | —（“链接抓取与出站安全”一节） |
| `webhook` | `allow_cidrs`、`delivery_enabled`、`retry_delays`、`disable_after`、`relink_interval`、`log_retention`、`max_per_workspace` | Webhook 的地址放行、投递的总开关、重试与停用、补链、投递记录的保留、每个工作区的上限 | “Webhook 的出站”“接口调用日志”（投递记录的清理） |
| `audit` | `retention` | 接口调用日志的保留 | “接口调用日志” |
| `jobs` | `default_workers`、`periodic_workers`、`webhook_workers`、`shutdown_timeout` | 后台任务（River）各队列的 worker 数、停机时等任务的时长 | “后台任务与自动归档”“数据库的连接数”“停机” |
| `workspace` | `creation_enabled` | 能否经接口建工作区 | “建工作区” |
| `instance` | `source_url` | 运行的构建的源码地址：帮助菜单的“源代码”与 `GET /api/v0/instance` 的 `source_url` | “源码地址” |
| `cleanup` | `purge_after`、`purge_interval`、`purge_batch`、`delete_batch`、`delete_budget`、`expire_logs_interval`、`expire_logs_batch`、`expire_logs_budget` | 已删除的项目与工作区名下的行的软删、软删的行的物理清理、过期记录的清理 | “后台删除、保留与冻结”“接口调用日志” |
| `issue` | `trim_versions_interval`、`auto_archive_interval`、`write_gate.per_project`、`write_gate.max_wait`、`write_gate.max_queue` | 工作项的维护任务与写闸门 | “后台删除、保留与冻结”“工作项的写闸门” |
| `planning` | `freeze_interval` | 已结束迭代的冻结 | “后台删除、保留与冻结” |
| `files` | `upload_ttl`、`operation_timeout`、`cleanup_interval`、`cleanup_batch`、`cleanup_budget`、`size_limit`、`driver`、`local.root`、`s3.endpoint`、`s3.region`、`s3.bucket`、`s3.prefix`、`s3.path_style`、`s3.access_key_id`、`s3.access_key_id_file`、`s3.secret_access_key`、`s3.secret_access_key_file`、`s3.session_token`、`s3.session_token_file`、`min_transfer_bytes_per_second`、`transfer_grace`、`transfer_idle_timeout`、`max_transfer_duration`、`max_concurrent_uploads`、`upload_rate`、`max_concurrent_reads`、`read_rate` | 上传与清理、文件大小的上限、存储（本地或 S3）、传输的速率与期限、上传与读取各自的并发与限流 | “本地文件存储”“S3 存储” |
| `log` | `level`、`format` | 日志的级别与格式 | “日志” |
<!-- config-reference:end -->

### 运维

部署要知道的规则与行为，一个主题一条；compose 与镜像的注释以粗体的条目名引用它们。

- **工作项搜索扩展（M4/P8）**：PostgreSQL 镜像内须提供 `pg_trgm`（已在 `postgres:18.6` 实测）。迁移 `00029` 执行 `CREATE EXTENSION IF NOT EXISTS pg_trgm` 并建标题部分 GIN；迁移账户用有目标数据库 `CREATE` 权限的非 superuser owner 即可，不需要超级用户。Down 只删本迁移索引，保留可能预先存在或被其他对象共用的扩展。runtime 属于 `nerve_runtime` 并按 `deploy/runtime-grants.sql` 取得关系权限；`similarity` 等扩展函数依赖 PostgreSQL 默认 `PUBLIC EXECUTE`。若部署收回该默认权限，须向 runtime 显式授予搜索所需扩展函数的 EXECUTE，并核完整函数签名/授权目录，不能仅补表权限。P8的owner/runtime与生成类型实证见 [P8 review](docs/v0/M4-issue-core/reviews/P8-drafts-search-review.md)；最终locale、部署与维护交接留 M8。

- **后台任务与自动归档（M4/P6–P9）**：`jobs.default_workers` 默认10、`jobs.periodic_workers` 默认4，均须为正整数；逐个项目地走、一回最多15分钟的周期任务有三种（自动归档、描述版本保留、迭代的冻结），启动时一起跑，之后每24小时又同时到点，4 是让它们之外还留一个给每10秒一次的 Webhook 补链。`issue.auto_archive_interval` 默认24小时、测试环境2秒，最小1秒；River的 `periodic` 队列运行会话清理、工作项自动归档、物理清理与描述版本保留（M6/P4 起另有迭代的冻结 `planning.freeze_cycles`，见下一条），`default` 运行链接抓取与删除行任务（M6 起含模块链接的抓取与迭代、模块的删除行）。项目 `archive_in=0` 关闭自动归档，1–12按每月30天计；只归档完成/取消且 `updated_at` 到阈值的未归档工作项。系统活动和事件均无操作者。`clock.offset` 默认0，仅 `NERVE_ENV=test` 可设非零（可用 `NERVE_CLOCK__OFFSET` 覆盖），只影响业务时钟，不改变River调度、限速和等待期限；生产环境非零启动失败。配置及实测见 [P6 review](docs/v0/M4-issue-core/reviews/P6-issue-events-review.md)。

- **后台任务的失败**：每次失败记一条日志，还会再试的是 WARN `job failed; trying again`，放弃了的是 ERROR `job failed; given up`（任务里出了 panic 时是 `job panicked`，带调用栈）。都写明任务的种类（`kind`）、编号（`job_id`，即 `river_job` 的 `id`，参数在那一行的 `args` 里）、第几次、上限与原因。周期任务不与自己重叠：默认每天一次的三个（自动归档、描述版本保留、物理清理）失败之后约 6 分钟内一共试 5 次，别的只试一次；次数用完就等下一个间隔，从头再来。进程被强杀时没跑完的任务不记日志：River 之后把它们救回，次数用完的就放弃（“停机”），`river_job` 那一行的 `errors` 里写着 `Stuck job rescued by JobRescuer`。

- **后台删除、保留与冻结（M4/P9、M6/P1、M6/P4、M7/P1b、M7/P3b）**：以下七项支持同名环境覆盖；test的三个周期间隔（`cleanup.purge_interval`、`issue.trim_versions_interval`、`planning.freeze_interval`）为2s，其他默认值与基础配置相同。启动会记录有效配置，非法值启动失败。

  | 配置 | 默认 | 环境变量 | 合法值 |
  |---|---|---|---|
  | `cleanup.purge_after` | `1440h`（60天） | `NERVE_CLEANUP__PURGE_AFTER` | `≥1h5m`（签出的文件地址最长的期限） |
  | `cleanup.purge_interval` | `24h` | `NERVE_CLEANUP__PURGE_INTERVAL` | `≥1s` |
  | `cleanup.purge_batch` | `1000` | `NERVE_CLEANUP__PURGE_BATCH` | `1..2147483647` |
  | `cleanup.delete_batch` | `1000` | `NERVE_CLEANUP__DELETE_BATCH` | `1..2147483647` |
  | `cleanup.delete_budget` | `45s` | `NERVE_CLEANUP__DELETE_BUDGET` | `>0`且`≤4m` |
  | `issue.trim_versions_interval` | `24h` | `NERVE_ISSUE__TRIM_VERSIONS_INTERVAL` | `≥1s` |
  | `planning.freeze_interval` | `1h` | `NERVE_PLANNING__FREEZE_INTERVAL` | `≥1s` |

  `cleanup.purge_deleted` 是一个无参周期任务，一次读取业务时钟固定截止点，依次调用asset→notification→navigation→issue→planning→project→workspace→identity。每表按id键集分批、每批独立提交，只选择 `deleted_at < cutoff`；精确截止点和较新的直接候选保留。父行的CASCADE可带走仍活或较新的子行。不物理删除账户；会话仍由原会话清理任务负责。

  `planning.freeze_cycles`（M6/P4）在 `periodic` 队列，启动时与此后每 `planning.freeze_interval` 一次：不加锁取有未冻结、`end_date` 不晚于UTC今天的迭代的项目，再每个项目一个事务，先取项目行锁、锁后读业务时钟，把按项目时区已结束的迭代的进度（全部工作项，不按调用者过滤）写入 `cycles.progress_snapshot`，只写一次，不改 `updated_at`/`updated_by_id`；已归档的项目、关闭迭代的项目与已归档的迭代照样冻结。某个项目失败只回滚它自己的事务，任务接着做后面的项目；跑完把各项目的失败合并成这一次的错误（只留前5个项目的错误、各带项目id，其余只计个数），没冻结成的由下一个间隔再做，已提交的项目不再是候选；任务的context结束（取消或超时）时立即停，交回此前的失败与context的错误。

  `issue.trim_description_versions` 对每个未删除项目分别加N锁、开事务；已归档项目和工作项仍参与。只保留活工作项的活版本按 `last_saved_at DESC,id DESC` 排序的最新20条，不产生审计改写、动态或事件。软删版本由purge回收。

  项目/工作区DELETE在原事务同步完成M3行，并投递 `issue.delete_rows`；每个本次删除项目一条project任务，工作区另投一条workspace_drafts任务（零项目也投，更早删除的项目不重归属）。提交后即使issue行尚未分批软删，相关API已不可见；204不表示后台任务全部完成。任务始终沿用原请求At/By。同一事务里还为每个本次删除项目投递一条 `planning.delete_rows`（参数为项目id与原At/By），按 `cleanup.delete_batch` 分批软删该项目的迭代、模块、模块成员、模块链接与迭代页、模块页的个人偏好（`cycles → modules → module_members → module_links → cycle_user_properties → module_user_properties`，父先于子），不取项目锁，超出 `cleanup.delete_budget` 时由River续跑；工作项在迭代、模块里的归属（`cycle_issues`、`module_issues`）是issue的表，随 `issue.delete_rows` 软删。

  `notification.fanout`（M7/P1b）在 `default` 队列：工作项、评论、链接、关联、附件的写与自动归档有可通知的变化时，订阅者在写的同一事务里投递（一次发布的一批事件一次批量插入），参数是事件本身，描述与评论的 HTML 置空；nerve 自己的写（自动归档）的任务以最低优先级插入，几万个的积压在后台排空（每 100 毫秒至多取 `jobs.default_workers` 个）时，人的写的通知与别的任务排在它前面；别的任务持续到得比排空快时它们一直等，之后照常发出。任务先以 `FOR SHARE` 锁工作项行（已删除则什么都不写），之后只做不加锁的读，按此刻的 `issue.read` 与只看自己复核收件人，一条 `INSERT … ON CONFLICT DO NOTHING` 写出 `notifications`，重试不多写；超时30秒、最多5次；等锁超过 `database.lock_timeout` 时出错交River重试。工作项删除在原事务软删它的通知；项目/工作区删除为每个项目投一条 `notification.delete_rows`：先等该项目的工作项都被 `issue.delete_rows` 软删（每500毫秒snooze一次，以任务的创建时刻计满1小时仍未删完就报错交River退避），再按 `cleanup.delete_batch` 分批软删，超出 `cleanup.delete_budget` 时续跑。见 [P1b spec](docs/v0/M7-collaboration/specs/P1b-notification-core.md) §2.8、§2.9。

  已存视图、收藏与最近访问（M7/P3b、P3c、P3d）：项目/工作区删除在同一事务为每个本次删除项目投一条 `navigation.delete_rows`（参数为范围 `project`、项目id与原At/By），工作区另投一条范围 `workspace` 的（只删不属于项目的行：工作区视图、文件夹与工作区视图的收藏，零项目也投）；任务按表的步骤删，项目范围依次为视图、收藏、最近访问，工作区那一步先文件夹、后条目；不等工作项、不取项目或工作区的锁，按 `cleanup.delete_batch` 以id升序分批加锁软删（已被连带软删的行不改写），超出 `cleanup.delete_budget` 时续跑。迭代、模块的删除与归档、项目的归档、视图的删除在原事务里软删所有人对目标的收藏；工作项删除在原事务里软删所有人指向它的最近访问。见 [P3b spec](docs/v0/M7-collaboration/specs/P3b-views.md) §2.7、[P3c spec](docs/v0/M7-collaboration/specs/P3c-favorites.md) §2.6、[P3d spec](docs/v0/M7-collaboration/specs/P3d-recents.md) §2.6。

  删除预算采用monotonic运行时钟；到预算就停在下一批之前，不先问还有没有剩余，以 `JobSnooze(0)` 让下一次运行接着做，不消耗真实失败attempt。worker超时为预算+5s，真实错误按River默认最多25次尝试。数据库阻塞不承诺必在额外5s内结束。任务失败/耗尽后窗口仍隐藏；超过保留期的父project/workspace物理清理可通过CASCADE回收子链，迟到任务无害。迟到软删与父purge恰好交叠允许原40P01交River重试收敛，不承诺全系统无死锁。

  六配置、runtime角色、失败/窗口及实测入口见 [P9 review](docs/v0/M4-issue-core/reviews/P9-purge-review.md)。六项目各660000行的规模原件和全部160个存活邻居读写样本见 [P9 spec附录B](docs/v0/M4-issue-core/specs/P9-purge.md)；数据只代表记录的机器/数据库/池/缓存与observer条件，M8继续承担部署与超目标规模评估。

- **本地文件存储**：`files.driver=local`，`files.local.root` 默认为相对于 nerve **进程工作目录**的 `./data/files`；生产部署应通过 `NERVE_FILES__LOCAL__ROOT` 指定稳定的绝对路径，并让服务进程独占该目录。数据库备份不包含文件字节，备份时需一起保存文件根目录及签名密钥，恢复到彼此一致的时点。周期清理会删除没有数据库行引用、早于 24 小时的对象，所以恢复出的数据库或预发实例不能指向同一个目录（S3 时同一个前缀）。按基础配置（`files.driver: local`，出厂的大小、期限与限速），头像、工作区图标、项目封面、附件、正文图片和评论文件的字节都在这个目录里；默认部署演示（"端到端测试"一节）照本节的步骤部署，在三个浏览器中逐一上传，重启后全部重读。上传得到确认时，文件的字节、元数据与所在的目录都已同步到磁盘，主机断电也还在；磁盘没有同步成的不确认，要重新上传。目录在不支持同步目录的文件系统上时（有的网络挂载）做不到这一点：启动时记一条 WARN `file storage cannot sync directories`，断电之前几秒内确认的文件可能丢，而记录里仍写着已上传。删到一半时进程被杀留下的半个对象不用管，清理会接着删。根目录的 `objects` 与 `tmp` 里（S3 是前缀之下）不能有别的东西，它们的子目录里也一样。有一个（NAS 自己建的文件夹、Finder 的 `.DS_Store`、在 S3 控制台里建的“文件夹”，替前缀本身建的也算），清理就在那里停下：在 `objects` 里的，没有数据库行引用的对象不再删；在 `tmp` 里的，没传完的残留不再删。每个 `files.cleanup_interval`（默认 1 小时）记一条 ERROR `job failed; given up`（`kind` 是 `asset.cleanup`），错误里写着它在哪、叫什么；拿走它，下一个间隔照常清理。
  - 文件签名从同一 Ed25519 密钥按用途派生；保持目录和密钥后，重启不使未过期文件链接失效。换密钥或 dev/test 使用临时密钥重启后，旧上传/读取链接失效；存储文件不会因此删除。
  - 文件传输独占 `/static/local/{key}`，`static` 从既有预留名字转为服务端路径；`/assets` 仍是构建资源。开发时由 Vite 的具名传输插件送到 Go；生产反向代理应将 `/static` 完整送到 nerve，保留方法/query/响应缓存头，不将它映射成磁盘静态目录或统一设为公共长期缓存。代理日志不得记录签名 query。
  - 普通 JSON 接口的请求体和期限保持原值；原始文件传输按文件大小、最低速率、空闲期限和最大时长单独约束，见 [M5/P1 spec](docs/v0/M5-files/specs/P1-local-storage.md#25-期限并发和配置)。上传与读取（显示图片、下载）各有自己的并发名额和按客户端 IP 的限流，互不占用：上传是 `files.max_concurrent_uploads` 与 `files.upload_rate`，名额满了立即答 503；读取是 `files.max_concurrent_reads` 与宽得多的 `files.read_rate`，名额满了先等几秒，仍等不到才答 503。一个客户端（按 IP 认，与限流相同）至多占每种名额的一半，所以一个写坏的客户端占不满全部；地址多的人仍能占满，这时在前面的代理上按地址限连接数。同一个出口 IP 后面的人共用一份限流和这一半的名额；前面有反向代理却没有配 `server.trusted_proxies` 时，所有人算作一个客户端，也只用得到一半。页面上有图片加载失败时看日志：有 `bucket` 是 `file_read` 的 `rate limited`，调大 `files.read_rate`；有 `this client's read slots`，调大 `files.max_concurrent_reads`。
- **S3 存储**（可选）：`files.driver=s3`，填 `files.s3.endpoint`、`region`、`bucket`、实例独占且以 `/` 结尾的 `prefix`；凭据只经 `NERVE_FILES__S3__*` 环境变量或 `*_file` 路径给出，YAML 里写秘密会被拒绝。桶必须从未开启过版本控制（启动时核对），需要按 [deploy/s3](deploy/s3/README.md) 配置最低权限与 CORS。IPv6 字面量的 endpoint 被拒绝（CSP 无法表达）。真实验证过的提供方只有 SeaweedFS 4.52。
- **设 `NERVE_ENV=prod`**。不设时 nerve 按 dev 的默认值运行：注册默认开放；没有配置签名密钥时用临时密钥，重启后已签发的访问令牌全部失效。nerve 不是 prod、却监听在本机回环地址之外时，启动日志会记一条 WARN 提醒。
- **换数据库口令（示例 compose）**：口令只在第一次初始化时写进库，只改 `.env` 会得到 `password authentication failed`。先改库里的，再改 `.env` 的 `NERVE_DB_PASSWORD`，然后 `docker compose up -d --wait`；口令只用字母与数字，它要写进连接地址：

  ```bash
  docker compose exec db psql -U postgres -c "ALTER ROLE nerve PASSWORD '<新口令>'"
  ```

- **磁盘**：会一直长的是两个卷，数据库（`nerve_db-data`）与文件（`nerve_files`），`docker system df -v` 列出各有多大；单个程序的是 PostgreSQL 的数据目录与 `files.local.root`。日志有上限（下面“日志”一条），备份另占地方：文件的一份，加上压缩过的库。
- **签名密钥**：prod 必须提供 Ed25519 私钥（PKCS#8 PEM 文件），用 `auth.jwt.private_key_file`（环境变量 `NERVE_AUTH__JWT__PRIVATE_KEY_FILE`）指向它；没有提供或读不出来时 nerve 拒绝启动，错误指出这个配置项。生成：

  ```bash
  openssl genpkey -algorithm ed25519 -out nerve-jwt.pem
  chmod 600 nerve-jwt.pem
  ```

  访问令牌由它签名，刷新令牌和邀请链接的 MAC 密钥也从它派生（下面"邀请链接"一条）。换密钥（替换文件后重启）的后果：已签发的访问令牌验签失败，客户端续期一次即可；换钥之前的旧代刷新令牌不再能被认出是重复使用，所以刷新令牌正被盗用时换钥，受害者只是被登出（恢复靠修改密码或 `nerve users reset-password`）；同一出口 IP 后面的大量标签页同时续期，会短暂得到 429。所以在低峰时换。

  Webhook 的密钥（`nrv_whs_` 开头，接收端以它验签）以从签名密钥派生的钥封存在库里：只恢复库而没有同一把签名密钥，或换了签名密钥，全部 Webhook 在页面上显示“密钥不可用”（接口的 `secret_available: false`），投递时停用为 `secret_unavailable`；工作区管理员给每个 Webhook 换一次密钥即恢复。dev、test 没有配置签名密钥时用临时密钥，每次重启都是这样。
- **反向代理**：nerve 前面有反向代理（例如 Caddy）时，把代理的地址写进 `server.trusted_proxies`（CIDR 列表；环境变量用逗号分隔，例如 `NERVE_SERVER__TRUSTED_PROXIES=10.0.0.0/8,fd00::/8`）。只有连接的对端在这个列表中时，nerve 才从 `X-Forwarded-For` 自右向左取第一个不可信的地址作为客户端 IP。不配置时，所有请求都算作代理的地址：按 IP 的限流（匿名请求、登录、注册、认证失败、本地存储的上传与读取）让所有人共用一份额度；nerve 第一次收到不可信对端带来的 `X-Forwarded-For` 时记一条 WARN 提醒。代理必须往 `X-Forwarded-For` 里写不带端口的 IP 地址：某一项带端口或是主机名时，nerve 在转发它的那个代理处停下，这个代理后面的客户端都算作代理的地址（第一次遇到时同样记一条 WARN）。只信任你自己的代理的地址：`0.0.0.0/0`、`::/0` 这样信任所有地址的前缀让任何客户端都能自己选 IP，启动时被拒绝。IPv6 客户端按前缀计数（`ratelimit.ipv6_prefix_len`，默认 64）。
  - **Caddy 的例子**：`/etc/caddy/Caddyfile` 写成下面这样，HTTPS、压缩、转发就都有了，域名换成自己的。域名要解析到这台机器，80 与 443 端口要从公网连得到：证书由 Caddy 自己申请、续期。`caddy validate --config /etc/caddy/Caddyfile` 的最后一行是 `Valid configuration` 之后，再 `sudo systemctl reload caddy`。

    ```
    nerve.example.com {
        encode zstd gzip
        reverse_proxy 127.0.0.1:8080
    }
    ```

    用别的代理时也要开压缩（上面的 `encode` 一行）：nerve 自己不压缩，第一次打开登录页要下载约 2.4 MB，压缩之后约 0.7 MB。nerve 把空闲的连接留 5 分钟才关：代理留着到 nerve 的空闲连接的时间要比它短，不然恰好在 nerve 关掉的那一刻送来的写请求会得到 502。
  - **可信代理填什么**：代理与 nerve 在同一台机器上，nerve 是单个程序时填 `127.0.0.1/32`。nerve 在示例 compose 里时不是它：连接由 Docker 转进容器，nerve 看到的对端是 compose 网络的网关，即网段的第一个地址。网段不写明时由 Docker 分，`down` 之后再 `up` 可能换一个，所以把它一起定住：
    1. 在 `compose.yaml` 里去掉两处的注释：`NERVE_SERVER__TRUSTED_PROXIES: 10.231.0.1/32` 一行，和文件末尾的 `networks` 一段（`subnet: 10.231.0.0/24`）。这台机器已经在用这一段（`ip route` 看得到）时换一段，两处一起改。
    2. 已经起着的，先 `docker compose down`（不带 `-v`，库与文件都还在），再 `docker compose up -d --wait`。只 `up` 不行：网段换不过来，nerve 也可能起不来。
    3. 经代理打开一次页面，再执行下面第一条命令。什么都不印就对了；印出一条告警时，里面的 `peer` 就是 nerve 看到的地址，照它填。

    不想定住网段时，把第二条命令印出的地址加上 `/32` 填进去，以后每次 `down` 再 `up` 都重新看一次。两条命令都在放 `compose.yaml` 的目录里执行：
    <!-- compose-proxy:begin -->
    ```bash
    docker compose logs nerve | grep 'not a trusted proxy'
    docker inspect -f '{{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}' "$(docker compose ps -q nerve)"
    ```
    <!-- compose-proxy:end -->

    `NERVE_BIND` 保持默认的 `127.0.0.1`：放开之后，别人能绕过代理直接连进来。
- **HTTPS**：放在公网上的部署用 HTTPS（例如在前面加 Caddy，按上一条配置 `server.trusted_proxies`）。直接用 HTTP 部署也可以，例如在局域网里打开 `http://192.168.1.20:8080`：这时浏览器不在安全上下文中，没有 `navigator.locks`，同一个浏览器的多个标签页改用 localStorage 的租约轮流续期。租约不是原子的：极少数情况下两个标签页同时续期，或者持有租约的标签页被浏览器冻结超过 10 秒、另一个标签页接着续期，都可能触发刷新令牌的重复使用检测，用户要重新登录（M2 设计 7.1、§16）。
- **CSP**：nerve 给每个页面（HTML 响应）设 `Content-Security-Policy`：内联脚本按 `index.html` 里各自的 SHA-256 放行，请求只能发往本站（`connect-src 'self'`）；`files.driver=s3` 时只为存储的实际来源放开 `img-src` 与 `connect-src`。前端和接口必须同源；反向代理不要改写或另加这个响应头。
- **接口文档（M8/P3b）**：`GET /api/v0/openapi.json` 公开（不要令牌），答这个实例的 OpenAPI 3.1 文档，即构建时嵌进程序的 `server/internal/platform/apidoc/openapi.json`（约 0.7 MB，原样、不压缩）。`ETag` 是这些字节的 SHA-256；200 与 304 都带 `Cache-Control: no-cache`：浏览器存一份，每次带 `If-None-Match` 重验，没变答 304、不重传——这是 `/api/` 下的回答一律 `no-store` 的特意例外，只在这一个操作（负责人 2026-12-09：这份文档公开、不带凭证、对谁都一样）。不需要配置：文档的 `servers` 是相对的 `/`，即提供它的实例本身。
- **源码地址（M8/P7c）**：帮助菜单的“源代码”与 `GET /api/v0/instance` 的 `source_url` 指向运行的提交的源码（AGPL-3.0 第 13 条：经网络与程序交互的用户能取得对应源码）。`instance.source_url` 是模板，默认 `https://github.com/open-nerve/NerveProject/tree/{commit}`：`{commit}` 换成运行的提交（40 位小写十六进制），没有 `{commit}` 时原样回答；提交不明（例如 `go run`）时回落到地址的前两段路径，默认即仓库首页，GitLab 的子组回落到组的页面。改了代码再部署的，把它设成自己的源码地址（例如 `NERVE_INSTANCE__SOURCE_URL=https://git.example.org/me/nerve/src/commit/{commit}`）；载入时校验：只许 http、https，有主机、不带用户名与口令，`{commit}` 至多一次、独占路径的一段、之前至少两段。
- **注册**：prod 默认关闭注册（`auth.signup_enabled: false`）。第一个账户用 `nerve users create --email <邮箱>` 创建（见下一条），注册关闭时也能用。开放注册时，注册接口会暴露一个邮箱是否已经注册：没有邮件通道，就无法让两种回答相同。注册按客户端 IP 限流（默认每分钟 10 次），只能压低探测的速度。登录不暴露账户是否存在；存储的哈希都用当前的 argon2 参数时，耗时也相同。调高 `auth.password.argon2_memory_kib`、`argon2_iterations` 之后，还没有重新登录过的账户能从耗时上与不存在的邮箱区分开，直到它们各登录一次，所以这两个参数少调（M2 设计 §16）。关闭注册时，不带有效的邀请链接的注册，无论邮箱是否已注册，都得到同一个 403，邀请无效的各种情况也是这同一个 403；带着有效的邀请链接、注册邮箱与邀请的邮箱相同时，按注册平常的规则回答：成功建账户，或者密码不合规 422、邮箱已注册 409 `identity.email_taken`（这两种不建账户），所以持链接的人能得知被邀请的邮箱是否已注册（M3 设计 3.8）。
- **邀请链接**：工作区管理员在成员页（或经接口）邀请邮箱，复制每份邀请的链接交给对方（nerve 不发邮件）；对方用这个邮箱的账户登录后凭链接接受。链接里的令牌由签名密钥派生（M3 设计 3.8），数据库里不存：
  - 换机器、重装或从备份恢复时带上同一个密钥文件，否则原来发出的链接无效（“签名密钥”一条写着别的后果）。
  - 换签名密钥之后，待接受的链接全部失效，管理员在成员页（或经接口）重新复制即可；dev、test 没有配置密钥时，nerve 重启也让链接失效。
  - 链接没有有效期。让一个泄露的链接失效：删除这份邀请，重新邀请（新的链接）。
  - 令牌在链接的查询参数里。nerve 的访问日志只记路径，不记查询参数；反向代理的访问日志通常记下整个地址，这样的日志要像密钥一样保管，或者让代理不记查询参数。
- **管理命令**：`nerve users` 下的五个命令直接连数据库执行，用与 `nerve serve` 相同的配置（`NERVE_ENV`、`NERVE_DATABASE__URL` 等），服务不用停。都用 `--email` 指定账户，邮箱按注册时的规则规范化（去掉首尾空白、转小写）。账户不存在、邮箱已被使用、密码不合规时，退出码为 1，打印一行说明，数据库不变。需要密码的 `create`、`reset-password` 在终端上不回显地提示输入两次；标准输入不是终端时读一行，供脚本使用（例如 `printf '%s\n' "$PASSWORD" | nerve users create --email ada@example.com`）。
  - `create --email <邮箱>`：建账户，不建会话。
  - `reset-password --email <邮箱>`：设新密码，结束该账户的全部会话，撤销全部个人访问令牌（PAT）。
  - `set-email --email <旧邮箱> --new-email <新邮箱>`：修改登录邮箱（邮箱只能这样改），结束全部会话，**不撤销 PAT**。
  - `deactivate --email <邮箱>`：停用账户，与用户自己停用相同：结束全部会话，重置新手引导，不改密码；PAT 保留，但停用期间认证失败。同一个事务里结束他在全部工作区和项目的成员关系（行保留，角色不变），删除发给他邮箱的全部邀请（待接受的和已忽略的），以及他是唯一有效成员的工作区里的待接受邀请（没有人能经它进入一个没有管理员的工作区）；输出提示回来的两步。他是某个工作区或项目唯一的有效管理员、那里还有别的有效成员时，退出码为 1，打印一行说明（与接口的 409 相同），数据库不变：要先由那里的管理员指定另一位管理员，或删除它（服务器管理员没有对应的命令）。命令没有请求期限：它取账户行和他的每个工作区、项目的锁，与这些工作区里的写连续重叠时一直等待；中断（SIGINT、SIGTERM）之后什么都不改，可以重试。
  - `activate --email <邮箱>`：恢复账户，没有过期的 PAT **重新可用**，输出它们的个数。**不恢复成员关系**：停用结束的成员关系按工作区用 `nerve workspaces reactivate-member` 恢复（下面"恢复被移出的成员"一条）；另一条路不经服务器管理员：那个工作区的管理员向他的邮箱发一份新的邀请，他在 `activate` 之后接受，也回到那个工作区，以前的成员行恢复，角色取邀请的，他在那里的项目成员关系仍结束（与 Plane 相同；已知的限制：回来不只经这两个命令）。

  `set-email` 和 `activate` 都不是账户被盗后的恢复手段：怀疑账户被盗时，另外执行 `reset-password`。
- **建工作区**：`workspace.creation_enabled`（默认 `true`）决定用户能否经接口建工作区；关闭时，经过认证、格式正确的 `POST /api/v0/workspaces` 答 403 `workspace.creation_disabled`，前端隐藏入口。这时由服务器管理员建：`nerve workspaces create --slug <slug> --name <名称> --admin-email <邮箱>`，不受这个开关限制，建出的工作区与接口建的相同（规则、唯一性、管理员成员），这个邮箱的账户是它的管理员和唯一成员。它与 `nerve users` 一样直接连数据库，服务不用停；邮箱按注册时的规则规范化。slug 格式不对、已被占用或是保留名、名称不合规、邮箱没有账户、账户已停用时，退出码为 1，打印一行说明，数据库不变。
- **恢复被移出的成员**：`nerve workspaces reactivate-member --slug <slug> --email <邮箱>` 把这个账户在这个工作区已结束的成员关系（被移出、自己离开或账户停用）恢复为有效，角色不变。他在这个工作区的项目成员关系仍无效，命令输出这样的项目成员关系还有几个：每一个在他经接口加入那个项目时恢复，角色取原来的项目角色与他的工作区角色中较低的一个（工作区管理员能加入任何项目，成员只能加入公开的项目，访客不能加入；M3 设计 3.5），或在有权添加项目成员的人（项目管理员，或同时是工作区管理员的项目成员，M3 设计 3.4）重新添加他时恢复，角色取添加时给出的。账户已停用时照样恢复，输出另外提示下一步执行 `nerve users activate --email <邮箱>`：`nerve users activate` 只恢复账户，不恢复成员关系。停用过的账户回来是两步：`nerve users activate`，再在要回去的每个工作区执行一次这个命令。它不看工作区有没有有效的管理员：一个工作区唯一的成员被停用之后，在那里恢复一个以前不是管理员的成员，工作区就有成员而没有管理员，没有人能邀请、移出、改角色；要让它有人管理，先恢复以前的管理员。它与 `nerve workspaces create` 一样直接连数据库，服务不用停；邮箱按注册时的规则规范化。已是有效成员时输出说明，退出码为 0，什么都不改；工作区不存在、邮箱没有账户、账户从来不是这个工作区的成员时，退出码为 1，打印一行说明，数据库不变。它取工作区的锁：同一工作区里项目级的写连续重叠时一直等待（命令没有请求期限）；中断（SIGINT、SIGTERM）之后什么都不改，可以重试。
- **令牌泄露后的恢复**：刷新令牌存在浏览器的 localStorage 里，页面上的 XSS 能读出它，换来访问令牌后创建一个永不过期的 PAT（创建 PAT 不要求输入密码）。这个 PAT 不受退出、修改密码和会话 30 天期限的影响，还能再创建 PAT，所以泄露的影响不以 30 天为限（M2 设计 8.5）。怀疑泄露时，按这个顺序做：
  1. **先退出、重新登录（或在另一个浏览器登录），在新的会话里修改密码**（个人设置的 security 页）：修改密码结束除当前会话以外的全部会话。被盗的刷新令牌多半就是这个浏览器会话的（XSS 读的是本页的 localStorage），在它里面改密码不会结束它；退出也不一定结束它（对方续期之后，本页的刷新令牌已是旧的一代，退出不改变什么）。从新会话改密码之后，被盗的会话和由它换来的访问令牌在下一个请求就失效，对方不能再用会话创建 PAT。
  2. **再撤销不认识的 PAT**：在 api-tokens 页或 security 页的列表中（或 `GET /api/v0/me/api-tokens`），按创建时间和最后使用时间认出不认识的令牌，全部撤销，拿不准的也撤销；然后重新打开列表核对。PAT 能创建 PAT：撤销的同时，对方可能用还没撤销的 PAT 建了新的，列表里不再出现不认识的令牌才算完成。

  3. **再核对待接受的邀请**：修改密码和 `reset-password` 都不撤销账户以前发出的邀请，链接属于邀请，不属于发出它的凭证。在各工作区的成员页（或 `GET /api/v0/workspaces/{slug}/invitations`）核对待接受的邀请，删除不认识的（`DELETE /api/v0/workspace-invitations/{invitation_id}`）。

  只撤销 PAT、不先改密码是不够的：对方还握着会话，随时能再建一个 PAT。对方不断建新令牌、撤销跟不上，或者用户已无法登录时，请服务器管理员执行 `nerve users reset-password --email <邮箱>`：它在一个事务里设新密码、结束该账户的全部会话、撤销全部 PAT。
- **令牌的密钥扫描**：个人访问令牌以 `nrv_pat_` 开头，刷新令牌以 `nrv_rt_` 开头，但前缀不会让代码托管平台自动识别它们。要让平台发现提交里泄露的令牌，在它的密钥扫描中加自定义规则，例如 GitHub 仓库或组织设置的 Secret scanning → Custom patterns（需要平台提供这项功能）：个人访问令牌 `nrv_pat_[A-Za-z0-9_-]{43}`，刷新令牌 `nrv_rt_[A-Za-z0-9_-]{91}`。
- **接口调用日志（M8/P3a）**：每一个通过认证的写请求（POST、PUT、PATCH、DELETE；会话与个人访问令牌一样，网页自己在后台发的写——打开页面记的最近访问、显示偏好、编辑描述的自动保存——也记）在 `api_activity_logs` 里一行：方法、路由模式、转义后的路径（不含查询串）、状态、耗时、账户、凭据种类（会话或 PAT）与 PAT 的 id、客户端 IP（按 `server.trusted_proxies` 取，见“反向代理”一条）、UA（至多 512 个字符）、请求 id。不记请求体与回答体，除 UA 与 `X-Request-Id` 之外不记任何请求头，不记查询串。每个账户以 `GET /api/v0/me/api-calls` 读自己的（新的在前、游标分页，可按 `api_token_id` 筛）。行在调用之后约一秒批量写入，与业务的写不在同一个事务：进程崩溃时至多丢最后一秒的；跟不上时（进程里的缓冲满 1 万条，或一批写失败、即刻重试一次仍失败）丢弃并计数，记 WARN `api call log dropped`（至多每分钟一条，停机时另一条）。存 `audit.retention`（默认 `720h` 即 30 天，至少 `1h`，环境变量 `NERVE_AUDIT__RETENTION`），到期由周期任务 `cleanup.expire_logs` 分批删除；停用的账户的行照常到期，删除工作区不删它们（行里只有路径中的 slug 与 id）。
  - **看不到的请求**：在认证或平台限流处就结束的 401 与 429（没有令牌，令牌无效或过期，认证失败的闸门，`ratelimit.authenticated` 的限流）；路径或查询参数不合接口描述的 400 与 422（在认证之前回答）；未知的 `/api/` 路径；文件的原始传输（`/static/local/…`）；没有账户的公开写（注册、登录、续期、退出）。在处理器里才答的照记：请求进行中会话或令牌被撤销、账户被停用的 401，改密码被每个账户的限流（`ratelimit.password_user`）挡住的 429；处理器 panic 的记 500，客户端中途断开的记 499，什么也没写的记 200。命令行做的账户改动（`nerve users …`、`nerve workspaces …`）不是接口调用，不在日志里。
  - **量**（M8/P3a 以 e2e 的页面故事实测）：打开一个工作项或进一个项目（项目内各页之间只算一次）1 行，改一次偏好 1 行，编辑描述每停手一次（1.5 秒之内的几次键入合成一次）1 行，人的每个写 1 行，换到另一个工作区 1 行。按一个人一小时打开约 30 个工作项或页、约 6 次描述的编辑各停手约 3 次、约 10 次明确的写、约 5 次偏好的改动算，约 63 行（网页自己的写约 53 行、约八成），每天 8 小时约 500 行。网页的一行约 500 字节（含主键与三个索引；浏览器的 UA 约 115 字节）：每人每天约 0.25 MB。30 天的表（每天都有人用的上沿）：10 个活跃账户约 15 万行、约 77 MB；100 个约 150 万行、约 770 MB；1000 个约 1500 万行、约 7.7 GB。跑自动化的令牌按它自己的写算，每个写一行。
  - **上界**：每个凭据（一个会话或一个令牌）受 `ratelimit.authenticated` 的限（默认每分钟 1200 次、攒满 200 次），一天至多约 173 万行（约 0.9 GB），存满 30 天约 26 GB；一个账户可以同时有几个会话与令牌，各有各的限。
  - **清理**：`cleanup.expire_logs` 每 `cleanup.expire_logs_interval`（默认 1 小时）一次、每次至多 `cleanup.expire_logs_budget`（默认 30 秒）、每批 `cleanup.expire_logs_batch`（默认 1000）行，先删 Webhook 的投递记录（`webhook.log_retention`）、再删调用日志，预算在两者之间分份：前一个用不完的留给后一个，投递记录也积压时调用日志至少约一半。M8/P3a 本机量的一批 1000 行约 1.7 毫秒（表在缓存里）；即使真实的库上慢到 100 倍，调用日志的那一份（约 15 秒）一次也删得掉约 8.8 万行，多于一个凭据在限流的上限一小时写的约 7.2 万行。
- **通知表不设保留期**（同 Plane）：`notifications` 里软删的行照“后台删除、保留与冻结”60 天后清理，没删的一直留着。一行是一个收件人收到的一个变化（建工作项、改一个属性、一条评论、一次提及各算一个），约 0.8 KB（含当时的九个索引；M8/P7b 把 e2e 两条通知故事留下的行复制成 5 万行的同形表量得 787–814 字节，其中 `data` 快照约 300 字节），没读的再多约 0.12 KB（2026-12-27 起未读的索引带着计数要的列，100 万行量得；读过、归档了就不占）。一年的行数 = 活跃账户数 × 每人每天引起通知的写 × 每个写的收件人数 × 365；后两个数是**假设**、不是实测，下表分三档（每天都有人用的上沿）。在自己的部署上隔一段时间量两次、照实估：`SELECT count(*), pg_size_pretty(pg_total_relation_size('notifications')) FROM notifications;`

  | 假设：每人每天的写 × 收件人 | 10 个活跃账户一年 | 100 个 | 1000 个 |
  |---|---|---|---|
  | 20 × 3 | 约 0.2 GB | 约 1.8 GB | 约 18 GB |
  | 80 × 3 | 约 0.7 GB | 约 7 GB | 约 71 GB |
  | 80 × 10 | 约 2.4 GB | 约 24 GB | 约 240 GB |

- **Webhook 的出站**：投递只发 http(s) 的 POST，不跟随重定向（3xx 当作回答），一次至多 10 秒，回答只留前 4 KiB；地址的规则与链接抓取同一套（下面“链接抓取与出站安全”一节：私有、保留、本机地址都拒，每次投递拨号时再检一次，DNS 改指也挡），另有一张任何放行都越不过的固定拒绝表（链路本地段与各家云的元数据地址）。`webhook.allow_cidrs`（默认空，只收 CIDR，prod 也可设）为局域网里的接收端放行：放行一段，等于让**每个工作区的管理员**都能向那一段里任何主机的任何端口发 POST，并经投递记录读回状态、错误的类与回答的前 4 KiB，所以只放行接收端所在的最小一段。出口能去哪些地址与端口由部署的网络层约束。经出口代理的投递不支持（出站不读 `HTTPS_PROXY` 等环境变量，v0 之后）。
- **迁移**：prod 默认不在启动时迁移（`database.auto_migrate: false`），先执行 `nerve migrate up`，再 `nerve serve`。
  - **迁移和服务分用两个数据库角色时**（表的所有者执行迁移，服务用另一个角色），服务的角色需要的权限全部写在 [`deploy/runtime-grants.sql`](deploy/runtime-grants.sql)：业务表的读写，River 的表和序列，`river_job` 的 `MAINTAIN`（River 每天 00:00 UTC 用 `REINDEX INDEX CONCURRENTLY` 重建它的索引，需要 PostgreSQL 17 起），`goose_db_version` 的读（`/readyz` 靠它判断迁移是否已完成）。按表给读写（DML），不给 `TRUNCATE`、`REFERENCES`、`TRIGGER` 和 DDL。函数和类型不在文件里：PostgreSQL 默认让 PUBLIC 执行函数、使用类型，River 的 `river_job_state_in_bitmask` 和 `river_job_state` 靠的就是它；迁移收回了 PUBLIC 的这些权限时，把它们加进文件。文件授权给组角色 `nerve_runtime`：先建一次组角色，服务登录用的角色加入它，例如 `CREATE ROLE nerve_runtime NOLOGIN;`、`CREATE ROLE nerve_app LOGIN PASSWORD '…' IN ROLE nerve_runtime;`。
  - **每次 `nerve migrate up` 之后**，以表的所有者执行一次这个文件，例如 `psql -v ON_ERROR_STOP=1 -f deploy/runtime-grants.sql`：新的迁移可能加了表，文件逐个列出表和序列；重复执行没有影响。
  - 少了 River 的权限时 `/readyz` 仍是 200，River 的任务（会话清理、自动归档、迭代冻结、链接抓取、物理清理、描述版本保留、删除行）和索引重建因 `permission denied`（42501）失败，只记在日志里；少了业务表的权限时接口请求失败（只少了 `api_activity_logs` 的权限时写请求照常成功，调用日志整批丢弃（WARN `api call log dropped` 带上 `permission denied`），读它的 `GET /api/v0/me/api-calls` 答 500，`cleanup.expire_logs` 每次失败、记一条 ERROR `job failed; given up`，River 的表里是 `discarded`，投递记录照删、下一个间隔（`cleanup.expire_logs_interval`，从当选 River leader 的进程开始排期起算（单进程即进程启动），不对齐整点）照投）；少了 `goose_db_version` 的读时 `/readyz` 是 503，`nerve users` 与 `nerve workspaces` 报错退出（它们先核库的版本）。`server/internal/bootstrap/runtime_role_test.go` 用恰好这些权限的角色运行 nerve（就绪、会话清理、索引重建、管理命令），`public` 里有表、视图、序列或函数的权限与文件不符时失败。P7 的 `issue_link_runtime_test.go` 另以受限角色验证链接真实 CRUD、自动任务 completed 和 metadata 更新，重跑 grants 后未列入授权的额外表仍报 42501。 P9的 `purge_runtime_test.go` 以真实受限角色记录四模块清理次序；`TestRuntimeRoleDeletesDraftsInWorkspaceWithoutProjects` 等准确workspace_drafts任务completed后核原请求审计与邻workspace不变，权限证据见P9 review。
- **数据库的 locale**：用 UTF-8 的 locale 初始化数据库（官方的 PostgreSQL 镜像是 `en_US.utf8`）。标签的名称在项目内不分大小写，按数据库的 `LC_CTYPE` 折叠（`lower(name)`）：以 `C` 初始化的数据库只折叠 ASCII，`Ä` 与 `ä` 算两个名称（M3/P7b spec 第 7 节）。
- **等锁的期限**：接口请求的事务在数据库里每一次等锁至多 `database.lock_timeout`（默认 5 秒）；到期时这个事务整个回滚，请求得到 503 `server_busy`，带 `Retry-After: 1`，客户端隔这么久重发同一个请求。通知的“全部已读”分批提交：中途得到 503 时，前面几批已经标好，重发接着标剩下的。这个期限加上 `issue.write_gate.max_wait`（下一条）必须短于 `server.request_timeout`，否则 nerve 拒绝启动。与接口争同一批行的后台任务（工作项、迭代与模块、通知、视图的）用同一个上限，到期算那一次任务失败（“后台任务的失败”）；投递 Webhook、清理文件的任务和命令行（`nerve users`、`nerve workspaces`）没有这个上限，命令一直等到锁放开或被操作的人打断。
- **提交没有回答**：nerve 向数据库提交改动后，`database.commit_timeout`（默认 2 秒）内没有得到回答，或连接断了，就不知道改动存下了没有：请求得到 503 `outcome_unknown`，不带 `Retry-After`，客户端先重新读一次再决定重不重发。日志里是一条 WARN `API request not served`，`error` 里有 `no answer to the commit` 与原因。它常常说明数据库重启过、磁盘太慢，或两者之间的网络有毛病。
- **工作项的写闸门**：一个项目上的工作项的写，每个进程里至多 `issue.write_gate.per_project`（默认 2）个同时在数据库里；多的在进程里排队，至多 `issue.write_gate.max_queue`（默认 64）个，每个至多等 `issue.write_gate.max_wait`（默认 2 秒）。排满、等不到或在闸门上请求到期的写同样得到 503 `server_busy`，带 `Retry-After: 1`。闸门让一个热的项目上的工作项的写至多占用连接池（`database.max_conns`，默认 24）里的这么多个连接：同时热的项目少于 `max_conns / per_project`（默认 12）个时，别的项目的读写不排在这些写后面；达到这个数（默认 12 个）或更多的项目同时热时（比如删除一个大的工作区，它的每个项目上都有写在等行锁），等锁的写仍能占满连接池，别的请求在池的队列里等到这些写等锁到期。所以调大 `per_project` 时把 `database.max_conns` 一起调大（下一条）。
- **数据库的连接数**：nerve 进程至多连 `database.max_conns`（默认 24）加 1 个：多的一个是后台任务听通知用的，不在池里；给 PostgreSQL 配 `max_connections`（出厂 100）时算上它，以及 `nerve users` 这类命令、备份与你自己的 `psql`。池由请求与后台任务共用，各自只在一个语句或事务期间占一个：后台任务同时至多占 `jobs.default_workers`、`jobs.periodic_workers`、`jobs.webhook_workers` 三个数之和（默认 10 + 4 + 5 = 19）个，池比这个和多不出 5 个时，任务都在跑的那一阵请求要排队等连接，启动时记一条 WARN `database pool small for the background jobs`，带池的大小（`max_conns`）、worker 的总数（`job_workers`）与至少该有的数（`at_least`）。照它调大 `database.max_conns`，或调小那三个数。
- **503 的原因**：接口请求（文件的上传与读取也算）答 503 时，日志里有一条 WARN `API request not served`，带请求 id、方法、路径与错误码，`error` 写明是哪一种：写闸门排满（`write gate: gate: the queue is full`）、在闸门上等得太久（`write gate: gate: waited too long`）、等锁到期（`lock timeout`）、密码哈希排满（`password hashing is saturated`）、本地文件存储上传的名额满了（全部满了是 `the upload slots`，这一个客户端的一半满了是 `this client's upload slots`）、等读取的名额等得太久（`the read slots`、`this client's read slots`），提交没有回答（上面的“提交没有回答”），或者文件存储出错。回答里不写原因。要不要调 `issue.write_gate`、`database.lock_timeout`、`auth.password`、`files.max_concurrent_uploads`（上传）或 `files.max_concurrent_reads`（读取），先看它。
- **只支持一个 nerve 进程连一个库**：Webhook 的在途上限与慢链的标记、按项目的写闸门（“工作项的写闸门”一条）、接口调用日志的缓冲都在进程里；几个 nerve 进程连同一个库时这些上限各算各的，在途的投递、占用的连接与排队的写都按进程数放大。v0 不支持多副本。
- **停机**：收到 SIGTERM 或 SIGINT 后，nerve 依次停下：先是 HTTP 优雅停机，不再接受新连接，处理中的请求最多等 `server.shutdown_timeout`（默认 20 秒）；然后写完缓冲里的接口调用日志（上面“接口调用日志”一条），最多 5 秒；然后是后台任务（River），不再取新任务，正在运行的任务最多再等 `jobs.shutdown_timeout`（默认 10 秒），到期取消它们，再等 1 秒；最后关闭连接池，最多等 5 秒。HTTP 与后台任务两步到期时 nerve 记 ERROR 并以退出码 1 退出；调用日志一步到期只记 WARN（`api call log dropped`），没写完的按丢弃计；连接池到期只记 WARN。默认配置下最坏约 41 秒（M8/P3a 加调用日志一步之前是 36 秒）；实测空闲的 nerve 只要几到二十几毫秒。容器或进程管理器的停止宽限期要比 41 秒长（示例 compose 设 45 秒）：Docker 默认只等 10 秒（Compose 用 `stop_grace_period` 调大），Kubernetes 默认 30 秒（`terminationGracePeriodSeconds`）；也可以调小这几个期限。宽限期不够时，nerve 在收尾中被 SIGKILL（再收到一次 SIGTERM 或 SIGINT 时也立即退出）：处理中的请求被切断，缓冲里还没写完的调用日志丢失，正在运行的任务留在 `running`，River 在它开始运行 5 分钟之后（任务自己的期限更长时，在那个期限之后）才把它当作卡住的任务：还有次数的重新排入重试，次数用完的放弃，其中的周期任务由下一个间隔重来。
- **停机时 River 的日志**：nerve 启动后的最初几秒内停机时，River 可能记几条 ERROR：它的维护服务还在错开启动时是 `maintenance.PeriodicJobEnqueuer: Error starting transaction`（`context canceled`）；nerve 还没记 `jobs started` 时，还可能有 `notifier.Notifier: Error running listener (will attempt reconnect after backoff)` 等几条 `conn closed`。这是 River 停止时自己记的，不是故障：退出码为 0，没有任务停在 `running`，没有连接泄漏；这次没投递的会话清理，下次启动时投递。运行中的 nerve 停机，只有恰好落在清理任务投递的那几毫秒（每 `auth.session_cleanup_interval` 一次）才会出现第一条。River 每天 00:00 UTC 用 `REINDEX INDEX CONCURRENTLY` 重建 `river_job` 的索引；停机打断重建时，River 先删掉没建完的 `*_ccnew` 索引再停下，这次删除最多等 15 秒。有访问过 `river_job` 的长事务挡住删除、超过 `jobs.shutdown_timeout` 加 1 秒时，nerve 记 ERROR（`jobs still running …`）并以退出码 1 退出；挡满 15 秒时索引留下，River 此后跳过这个索引，每次重建都记 WARN `maintenance.Reindexer: Found reindex artifact … skipping reindex`：用 `DROP INDEX CONCURRENTLY` 删掉这条 WARN 的 `artifact_names` 中列出的索引。迁移和服务分用两个角色时，索引属于表的所有者，服务的角色删不掉它（River 停机时的那次删除也会因此失败，索引留下）：由表的所有者执行这条删除。
- **内存（M8/P7c）**：空闲的 nerve 常驻（`VmRSS`）约 55 MB，其中约 35 MB 是程序文件页（`RssFile`：程序代码与嵌入的网页资源，系统需要时可收回）；发布前的内存实测（`test:release-measure`，照“安装（示例 compose）”起镜像，K16）以空闲 600 秒的堆内存（`RssAnon`）判，须低于 50 MB。登录时每个并发的 argon2 约另占 19 MiB、至多四个约 76 MiB，几分钟后才还给系统，给容器设内存上限时照峰值留。
- **日志**：nerve 每个请求记一行（探针 `/healthz`、`/readyz` 除外），启动、告警与出错也在里面；出了事先看这里。
  - **去哪看**：示例 compose 里 `docker compose logs nerve`，加 `-f` 跟着看，加 `--since 1h` 只看最近一小时；数据库与迁移的把 `nerve` 换成 `db`、`migrate`。单个程序照 systemd 单元的样例跑时是 `journalctl -u nerve`。
  - **留多少**：示例 compose 的每个容器留最近的 50 MB（5 个文件，每个 10 MB），满了自动删最旧的；一个请求约 0.3 KB，50 MB 大约是最近 15 万个请求。单个程序的由 journald 自己限制大小。
  - **怎么改**：改 `compose.yaml` 开头 `x-logging` 的 `max-size`、`max-file`，再 `docker compose up -d --wait`。
  - **容器重建时，旧日志跟着旧容器删掉**：改了 `compose.yaml` 或换了镜像（升级）之后的 `up` 会重建，`stop` 再 `up` 不会。要留的先存下来：`docker compose logs nerve > nerve.log`。
  - 记多细由 `log.level` 定（`debug`、`info`、`warn`、`error`，默认 `info`），格式由 `log.format` 定（`json`、`text`，默认 `json`）。后台任务用的库 River 自己的日常记录（例如每隔几秒报一次各队列跑了几个任务）只在 `debug` 时出现，它的告警与出错照常记。

## 链接抓取与出站安全

服务端会按用户保存的URL抓取预览；P7提供链接API和真实后台抓取，详情页面接线由P11/P14完成。M6/P2 起模块的链接同样抓取（River任务 `planning.crawl_link`，`default` 队列），与工作项的链接共用一个抓取器和出站客户端（`server/internal/bootstrap/link_previews.go` 的 `newLinkPreviews`，在 `app_ports.go` 接上），下面的限制同样适用。抓取只发HTTP(S) GET，不带userinfo、代理、cookie或凭证；每跳检查全部DNS候选、IANA特殊地址及启动时本机地址快照，只向已验证的IP拨号，保留Host/SNI和证书验证。接口地址采样失败会阻止构造。

每次crawl最多页面和一个图标两个资源，每资源初始请求加至多5跳（至多6次GET）；两资源共享5秒预算，建连2秒。响应解压后页面至多1MiB、图标64KiB；图标只允许六类栅格MIME，拒绝SVG，以data URL返回，CSP不变。页面遵守BOM/HTTP/meta charset，保留无声明合法UTF-8。公开失败仅blocked/failed，诊断日志只记受控阶段/类别，不记原URL/query/body/error文本。

`outbound.allow_cidrs`默认空，仅env=test可非空，仓库test配置精确放行127.0.0.1/32。default worker数限制并发，authenticated限制入口速率；没有独立待执行队列长度硬上限，多次改URL会投多个任务。网络失败写粗粒度结果并完成；数据库错误返回River供最多3次attempt。

**部署仍须配置网络层出站策略。** 普通公网任意端口仍可请求；NAT/负载均衡自身公网地址以及进程启动后新增/变化的网卡地址不由启动快照覆盖，错误粗化也不消除所有端口探测风险。IANA快照需维护。完全禁止出站会使外部预览失败；网络层阻断通常表现为failed，应用地址策略拒绝为blocked。能力与测试边界见[P7 review](docs/v0/M4-issue-core/reviews/P7-issue-links-review.md)。

## Plane 表结构快照

`tools/plane-schema/plane-v1.4.2-schema.sql` 是 Plane v1.4.2 的完整表结构，各个 M 为自己的模块建表时以它为起点，再按[差异清单](docs/v0/plane-diff.md)修改。它是生成物，不要手改；只有升级 Plane 基线时才需要用 `make plane-schema` 重新生成（需要 Docker），说明见 [tools/plane-schema/README.md](tools/plane-schema/README.md)。

## 版权

Copyright © 2026 OpenNerve。以 [GNU AGPL-3.0](LICENSE) 协议发布。版权与许可的声明（Plane 的版权、Nerve 的修改说明与品牌素材的来源、常见密码名单的 Open Government Licence v3.0 声明）见根目录的 [NOTICE](NOTICE)；发布包与镜像另带 `THIRD_PARTY_NOTICES`（`make dist` 生成，不入库），列出编进程序的第三方软件的版权与许可证全文。

前端的部分代码来自 [Plane](https://github.com/makeplane/plane)（Copyright © Plane Software, Inc. and contributors，AGPL-3.0），相关文件保留了原有的版权声明。`web/apps` 和 `web/packages` 里与 Plane 的文件放在一起的 Nerve 文件带 `Copyright (c) 2026-present OpenNerve` 和 `SPDX-License-Identifier: AGPL-3.0-only`；放不下文件头的资源（例如 PNG）登记在 `web/apps/web/app/assets/brand/SOURCES.md` 里。`web/packages/api-client` 和 `web/` 以外 Nerve 自己的代码不加文件头，以本仓库的 [LICENSE](LICENSE) 为准。

运行的实例在帮助菜单的“源代码”链接它运行的那个提交的源码（AGPL-3.0 第 13 条），改了代码再部署的把配置 `instance.source_url` 设成自己的源码（见“运维”的“源码地址”）。网页编进的 Plane 组件库 `@makeplane/propel` 0.3.0 的对应源码在 [`third_party/makeplane-propel-0.3.0/`](third_party/makeplane-propel-0.3.0/README.md)（从它的 source map 还原、补写一个只有类型的文件、原样收没有 source map 的文件），`make lint-web` 核它与锁定的 npm 包一致。

服务端的常见密码名单 `server/internal/modules/identity/domain/common_passwords.txt` 由 `tools/password-blocklist/build.mjs` 生成；它的来源（英国国家网络安全中心的 `PwnedPasswordsTop100k.txt`）与 Open Government Licence v3.0 的声明在 [NOTICE](NOTICE)。
