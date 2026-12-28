# Nerve 开发命令入口。运行 `make` 或 `make help` 查看所有命令。
# 需兼容 macOS 自带的 GNU Make 3.81。
# 命令按区域分组：*-go 只需要 Go，*-web 需要 Node（先执行 pnpm install）；
# 不带后缀的 gen、gen-check、lint 依次执行两个区域，供本地使用。

SHELL := /bin/bash
.DEFAULT_GOAL := help

DEV_COMPOSE := docker compose -f deploy/compose.dev.yaml
# golangci-lint 的版本只写在这里；它的发布档案的校验和在 GOLANGCI_LINT_SUMS，换版本时照发布的 checksums.txt 一起换
GOLANGCI_LINT_VERSION := 2.14.0
GOLANGCI_LINT_SUMS := tools/golangci-lint.sha256
# go test 的期限覆盖整个包；bootstrap 包数百个组合测试的累计运行需独立于单个请求/锁等待期限，所以分路运行（test、test-shard）。
GO_TEST_TIMEOUT ?= 20m
BIN_DIR := $(CURDIR)/bin
GOLANGCI_LINT := $(BIN_DIR)/golangci-lint

# 代码生成（见 docs/v0/M0-foundation/specs/P3-api-contract.md）
OAPI_CODEGEN := go tool -modfile=tools/go.mod oapi-codegen
# 请求体结构表与查询参数表的生成器在工具模块里（M2 设计 3.11）；go -C 切到 server/tools，所以参数都用绝对路径
BODYSHAPEGEN := go -C server/tools run ./bodyshapegen
# sqlc 一律不用 cgo 运行：它改用编译成 wasm 的 libpg_query，不需要 C 编译器（M2 设计 3.14，M0-P1 交接 1）
SQLC := CGO_ENABLED=0 go tool -modfile=tools/go.mod sqlc
# redocly 不上报使用数据、不向 npm 查新版本；api/redocly.yaml 的 telemetry: off 只在配置载得进来时生效，
# 配置写坏或找不到时 CLI 照样上报，环境变量在每条路上都关（M8 P3b 整分支审查，观察 3）
REDOCLY := REDOCLY_TELEMETRY=off REDOCLY_SUPPRESS_UPDATE_NOTICE=true pnpm exec redocly
# 每个模块一个描述文件 api/modules/<模块>.yaml，生成到该模块的 adapter/http/gen
API_MODULES := $(basename $(notdir $(wildcard api/modules/*.yaml)))
GEN_GO_OUT := server/internal/platform/httpserver/apigen server/internal/modules/*/adapter/http/gen server/internal/modules/*/adapter/postgres/gen api/problem-codes.json api/testdata/access-rules.json
GEN_WEB_OUT := api/dist web/packages/api-client/src/schema.gen.ts server/internal/platform/apidoc/openapi.json
# 生成物必须已提交且没有差异；$(1) 是生成物的路径
check-committed = test -z "$$(git status --porcelain -- $(1))" || { git status --short -- $(1); git --no-pager diff -- $(1); echo "生成物与接口描述不一致：执行 make gen，并提交生成的文件"; exit 1; }

# 前端任务由 turbo 按 turbo.json 编排；关闭匿名使用数据上报，只打印失败任务的输出
TURBO := TURBO_TELEMETRY_DISABLED=1 pnpm exec turbo
TURBO_QUIET := --output-logs=errors-only
# make build 把前端的构建产物复制到这里，由 go:embed 编进 nerve
WEBUI_DIST := server/internal/platform/webui/dist
WEB_CLIENT := web/apps/web/build/client
# nerve 的版本号与提交：make build 把两者写进 bin/nerve，端到端测试 S3、K13 (API) 核对它们。VERSION 的默认值只在这里
# （buildinfo 没有默认值，没注入时报 unknown）；发布时指定，例如 make build VERSION=0.1.0。COMMIT 默认是 git rev-parse HEAD
# （只求值一次；不在 git 的工作区里为空，这时 go build 也没有 VCS 印记，buildinfo 报 unknown）。不经 make 的 go build
# 提交取 Go 记的 VCS 印记；make run 的 go run 与测试程序既没有注入也没有印记，版本与提交都报 unknown（M8 P7a 整分支审查
# M9）。M8 P7a spec §2.3。
# 命令行与环境来的变量 Make 都按递归展开，导出时还要再展开：值里的 $(…) 会被悄悄展开、$(shell …) 会被执行。所以紧接默认值、
# 在 export、任何 $(shell …) 与用到它们的 := 之前不展开地看（$(value …)），带 $ 即停：任何目标、任何次序都在第一个 shell
# 之前停（re-120 m3）。之后由 check-version 在 shell 里照语义化版本与 40 位小写十六进制核导出的值。make image 的 ARCH（没有默认值，
# 配方只以 "$$ARCH" 读）同法核：命令行给的值导出时同样先被 Make 展开（M8 P7a T8 之后主控裁定）；它也在 COMMIT 的 $(shell …)
# 之前核，Make 4.4 起 $(shell …) 把变量导出给那个 shell（M8 P7a 整分支审查第 2 节的次序注）。
VERSION ?= 0.1.0-dev
ifneq (,$(findstring $$,$(value VERSION)))
$(error VERSION 里有 Make 的展开：$(value VERSION))
endif
ifneq (,$(findstring $$,$(value ARCH)))
$(error ARCH 里有 Make 的展开：$(value ARCH))
endif
ifneq (undefined,$(origin COMMIT))
ifneq (,$(findstring $$,$(value COMMIT)))
$(error COMMIT 里有 Make 的展开：$(value COMMIT))
endif
else
COMMIT := $(shell git rev-parse HEAD 2>/dev/null)
endif
export VERSION COMMIT
# 校验过的值只含 [0-9A-Za-z.+-]，这里的 $(VERSION)、$(COMMIT) 才无害（build 的配方在 check-version 之后才展开）。
# 静态（不用 cgo）、去掉本机的路径（-trimpath）、不带符号表与调试信息（-s -w）：make build 编的就是发布的那种程序。
GO_LDFLAGS = -s -w -X 'github.com/open-nerve/NerveProject/server/internal/platform/buildinfo.version=$(VERSION)' -X 'github.com/open-nerve/NerveProject/server/internal/platform/buildinfo.commit=$(COMMIT)'
GO_BUILD = CGO_ENABLED=0 go build -trimpath -ldflags "$(GO_LDFLAGS)"

.PHONY: help
help: ## 列出所有命令
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

.PHONY: dev-db
dev-db: ## 启动开发数据库（Postgres 18），等待就绪
	$(DEV_COMPOSE) up -d --wait db

.PHONY: dev-db-down
dev-db-down: ## 停止开发数据库，保留数据
	$(DEV_COMPOSE) down

.PHONY: dev-db-reset
dev-db-reset: ## 停止开发数据库并删除数据卷
	$(DEV_COMPOSE) down -v

.PHONY: run
run: ## 以 dev 配置运行后端（需先 make dev-db），Ctrl-C 停止
	cd server && NERVE_ENV=dev go run ./cmd/nerve serve

# web 和它依赖的 10 个包各有一个常驻的 dev 任务（共 11 个）；turbo 要求并发数大于常驻任务数，否则拒绝启动
.PHONY: web-dev
web-dev: ## 启动前端开发服务器 http://127.0.0.1:3000，同时监视 web/packages/*；/api 转发给 make run 的后端；Ctrl-C 停止
	$(TURBO) run dev --filter=web... --concurrency=12

# golangci-lint 取锁定版本的发布档案，核过 GOLANGCI_LINT_SUMS 里同名的一行才解出（负责人 2026-12-03 选定 M8 设计 §15 C4；
# 表的四行取自发布的 checksums.txt，都对过发布接口给各档案的 digest）。此前每次管道执行 raw.githubusercontent.com 上的
# install.sh，仓库里没有钉住的校验和（M8 交接 M6-M8-04）。已装的版本对就不动（本机的快路，不看档案）；否则每次解出之前
# 都以 shasum -a 256 核档案。已有的档案（Actions 缓存还原的，或上次留下的）不符就删掉、从发布地址重下一次：同一个键的
# 坏缓存不会被重存，不自愈就此后每次都失败。刚下载的不符即删档案、报错，不再重下。curl 对下载的失败都重试三次（含 HTTP 的
# 错误，GitHub 回过 504，M6-M8-04），校验和不符不重试。持续集成上没有已装的程序，每次都核。平台取 go env GOHOSTOS GOHOSTARCH，交叉编译设的
# GOOS、GOARCH 不影响。下载、核对、解出各打印固定的一行，已有的档案不符另打印一行。
.PHONY: tools
tools: ## 安装锁定版本的 golangci-lint 到 ./bin（发布的档案核过校验和才解出）
	@set -eo pipefail; \
	if $(GOLANGCI_LINT) --version 2>/dev/null | grep -q "version $(GOLANGCI_LINT_VERSION) "; then \
		echo "golangci-lint $(GOLANGCI_LINT_VERSION) 已安装"; exit 0; \
	fi; \
	command -v shasum > /dev/null || { echo "没有 shasum：无法核对 golangci-lint 的档案" >&2; exit 1; }; \
	name=golangci-lint-$(GOLANGCI_LINT_VERSION)-$$(go env GOHOSTOS)-$$(go env GOHOSTARCH); \
	archive=$(BIN_DIR)/$$name.tar.gz; \
	want=$$(awk -v f=$$name.tar.gz '$$2 == f { print $$1 }' $(GOLANGCI_LINT_SUMS)); \
	[ -n "$$want" ] || { echo "$(GOLANGCI_LINT_SUMS) 里没有 $$name.tar.gz 的一行" >&2; exit 1; }; \
	if [ -f $$archive ] && [ "$$(shasum -a 256 $$archive | awk '{ print $$1 }')" != "$$want" ]; then \
		rm -f $$archive; \
		echo "golangci-lint $(GOLANGCI_LINT_VERSION)：已有的 $$name.tar.gz 与 $(GOLANGCI_LINT_SUMS) 不符，已删除，重新下载"; \
	fi; \
	if [ ! -f $$archive ]; then \
		url=https://github.com/golangci/golangci-lint/releases/download/v$(GOLANGCI_LINT_VERSION)/$$name.tar.gz; \
		echo "golangci-lint $(GOLANGCI_LINT_VERSION)：下载 $$url"; \
		mkdir -p $(BIN_DIR); \
		curl -sSfL --retry 3 --retry-delay 5 --retry-all-errors -o $$archive.part $$url || { rm -f $$archive.part; exit 1; }; \
		mv $$archive.part $$archive; \
	fi; \
	got=$$(shasum -a 256 $$archive | awk '{ print $$1 }'); \
	[ "$$got" = "$$want" ] || { rm -f $$archive; echo "golangci-lint $(GOLANGCI_LINT_VERSION)：下载的 $$name.tar.gz 的 sha256 为 $$got，与 $(GOLANGCI_LINT_SUMS) 的 $$want 不符，已删除档案，不再重下" >&2; exit 1; }; \
	echo "golangci-lint $(GOLANGCI_LINT_VERSION)：核对 $$name.tar.gz 的 sha256，与 $(GOLANGCI_LINT_SUMS) 相同"; \
	tar -xzf $$archive -C $(BIN_DIR) --strip-components=1 $$name/golangci-lint; \
	echo "golangci-lint $(GOLANGCI_LINT_VERSION)：解出 $(BIN_DIR)/golangci-lint"

.PHONY: gen
gen: gen-go gen-web ## 重新生成全部代码：Go 接口层、错误码的状态、授权规则的样例、api/dist、对外的接口文档、TS 客户端

# 最后两步从源码导出每个错误码的状态（gen-web 写对外的接口文档时读它）与授权规则（前端的一条测试对着它）；平时由同一个测试核两边相等
.PHONY: gen-go
gen-go: ## 由 api/ 生成 Go 接口层、请求体结构表和查询参数表，由 server/sqlc.yaml 生成查询代码，由源码导出 api/problem-codes.json 与 api/testdata/access-rules.json（只需要 Go）
	rm -f server/internal/platform/httpserver/apigen/*.gen.go server/internal/modules/*/adapter/http/gen/*.gen.go server/internal/modules/*/adapter/postgres/gen/*.go
	cd server && $(OAPI_CODEGEN) -config internal/platform/httpserver/apigen/oapi-codegen.yaml ../api/common.yaml
	@set -e; for m in $(API_MODULES); do \
		gen=$(CURDIR)/server/internal/modules/$$m/adapter/http/gen; \
		echo "cd server && $(OAPI_CODEGEN) -config internal/modules/$$m/adapter/http/gen/oapi-codegen.yaml ../api/modules/$$m.yaml"; \
		(cd server && $(OAPI_CODEGEN) -config internal/modules/$$m/adapter/http/gen/oapi-codegen.yaml ../api/modules/$$m.yaml); \
		echo "$(BODYSHAPEGEN) -config $$gen/oapi-codegen.yaml -bodies $$gen/bodyshape.gen.go -params $$gen/paramshape.gen.go $(CURDIR)/api/modules/$$m.yaml"; \
		$(BODYSHAPEGEN) -config $$gen/oapi-codegen.yaml -bodies $$gen/bodyshape.gen.go -params $$gen/paramshape.gen.go $(CURDIR)/api/modules/$$m.yaml; \
	done
	cd server && $(SQLC) generate
	cd server && go test ./internal/archtest -count=1 -run '^TestProblemCodesFileIsTheSources$$' -update-problem-codes
	cd server && go test ./internal/modules/access/domain -count=1 -run '^TestAccessRulesFileIsTheRuleTable$$' -update-access-rules

.PHONY: gen-web
gen-web: ## 打包 api/dist/openapi.yaml，从它写出对外的接口文档 server/internal/platform/apidoc/openapi.json，生成 TS 客户端的类型（需要 Node）
	$(REDOCLY) bundle --config api/redocly.yaml
	node tools/public-api.mjs
	pnpm --filter @nerve/api-client gen

.PHONY: gen-check
gen-check: gen-check-go gen-check-web ## 重新生成全部代码，检查生成物已提交且没有差异

.PHONY: gen-check-go
gen-check-go: gen-go ## 重新生成 Go 接口层并检查（持续集成 server 任务）
	@$(call check-committed,$(GEN_GO_OUT))

.PHONY: gen-check-web
gen-check-web: gen-web ## 重新生成 api/dist、对外的接口文档和 TS 类型，lint api/dist，并检查（持续集成 web 任务）
	$(MAKE) lint-api
	@$(call check-committed,$(GEN_WEB_OUT))

.PHONY: lint-api
lint-api: ## 以 api/redocly.yaml 的规则 lint 打包后的 api/dist/openapi.yaml（不先打包：改了接口描述先 make gen-web）
	$(REDOCLY) lint api/dist/openapi.yaml --config api/redocly.yaml

.PHONY: lint
lint: lint-go lint-web ## 运行全部静态检查

.PHONY: lint-go
lint-go: tools ## 运行 golangci-lint（server 和它的工具模块）
	cd server && $(GOLANGCI_LINT) run ./...
	cd server/tools && $(GOLANGCI_LINT) run --config ../.golangci.yml ./...

# 关键词守卫（tools/keywords.mjs，规则在 tools/keywords.json）检查整个仓库，翻译键的检查（tools/i18n-keys.mjs）读 web
# 应用和它的几个包，对等验收的检查（tools/parity.mjs，理由在 tools/parity.json）读各 M 设计与 e2e 的故事，三种浏览器的核
# （tools/browsers.mjs，理由在它里面）以 playwright --list 核每条页面故事都在某一份三浏览器的配置里，不开浏览器，oxlint 名单的核（tools/oxlint-files.mjs）
# 核 .oxlintrc.json 按文件生效的规则列的每一项都还对得上文件（oxlint 自己不说），并拿两个互相导入的样本核经别名的循环
# 导入会被拦下，导入规则的核（tools/import-rules.mjs，例外与理由在它里面）先判它的样本、再核用注释关掉 no-restricted-imports 的
# 每一处都登记过、登记的都还在，并拦下 oxlint 不看的 import("…")，web 应用的分层（tools/web-layers.mjs，v0 设计
# 7.8）先判它的样本、再核每个文件只从自己这一层和下面的层导入，发布闸
# （tools/release-gate.mjs，release.yml 的 gate 作业跑它）在这里只判自己的样本、不发请求，工作流的结构核
# （tools/workflows.mjs，以 yaml 读 .github/workflows，M8 P7a 整分支审查 I2）核真的工作流、再判它的样本，部署文档的核
# （tools/deploy-docs.mjs，M8 P7b spec §2.4）先判它的样本、再核 README 的安装步骤与配置参考对 config.yaml、compose
# 与 Dockerfile，propel 的对应源码的核（tools/propel-source.mjs，M8 P7c spec §2.9）先判它的样本、再核
# third_party/makeplane-propel-0.3.0 与锁定的 npm 包一致，都不属于任何工作区包，所以不经过 turbo
.PHONY: lint-web
lint-web: ## 关键词守卫；读到的翻译键都有定义；故事编号两版或有登记的理由；页面故事都进三种浏览器或有理由；oxlint 名单的每一项都对得上文件；导入规则的例外都登记过；web 应用每一层只从下面的层导入；发布闸的样本；make audit 查 pnpm 的样本；工作流的结构与它的样本；部署文档对配置、compose 的一致；propel 的对应源码与 npm 包一致；前端类型检查、oxlint（警告数等于上限）、格式检查、中英文翻译键一致（需要 Node）
	node tools/keywords.mjs
	node tools/i18n-keys.mjs
	node tools/parity.mjs
	node tools/browsers.mjs
	node tools/oxlint-files.mjs
	node tools/import-rules.mjs
	node tools/web-layers.mjs
	node tools/release-gate.mjs --self-check
	node tools/audit-pnpm.mjs --self-check
	node tools/workflows.mjs
	node tools/workflows.mjs --self-check
	node tools/deploy-docs.mjs --self-check
	node tools/deploy-docs.mjs
	node tools/propel-source.mjs --self-check
	node tools/propel-source.mjs
	$(TURBO) run check:types check:lint check:format check:sync $(TURBO_QUIET) --continue

# 门禁（M1/P3 起）：有未使用的文件、导出、依赖，或配置本身过时（例如不再需要的忽略项），都会失败。
# web 的路由类型（./+types/…）由 react-router typegen 生成，先生成，knip 总是在同一种状态下运行
.PHONY: knip
knip: ## 检查未使用的文件、导出和依赖（需要 Node；门禁）
	pnpm --filter web exec react-router typegen
	pnpm exec knip --treat-config-hints-as-errors

# 已知的漏洞（什么时候跑、报了怎么办见 README“维护”）。govulncheck 的版本在 server/tools/go.mod。server 照发布的 linux 构建查，
# DIST_ARCHS 每种架构一遍（编进的文件不全一样），免得只查到本机的构建；govulncheck 自己要在本机跑：go run 按本机建它，-exec 再给它
# linux 的环境。server/tools 里的工具不发布，照本机查；./... 不含它们，另以 tool 这个模式带上。pnpm 自己不在锁文件里，另查；
# NODE_USE_ENV_PROXY 让它也认 HTTPS_PROXY，别的几样本来就认。各样都跑完才定成败：先报的一样不挡住后面的。
.PHONY: audit
audit: ## 查已知的漏洞：两个 Go 模块（govulncheck）、npm 的生产依赖（pnpm audit）与 pnpm 自己，有一样报了就失败（需要 Go、Node 和网络）
	@failed=0; for scan in \
		$(foreach arch,$(DIST_ARCHS),"go -C server run -modfile=tools/go.mod -exec 'env CGO_ENABLED=0 GOOS=linux GOARCH=$(arch)' golang.org/x/vuln/cmd/govulncheck ./...") \
		"go -C server/tools tool govulncheck ./... tool" \
		"pnpm audit --prod" \
		"NODE_USE_ENV_PROXY=1 node tools/audit-pnpm.mjs"; do \
		echo "$$scan"; eval "$$scan" || failed=1; \
	done; exit $$failed

# 三路合起来是 server 和它的工具模块的全部测试（分法与来历见脚本开头）
TEST_SHARDS := test-shard-0 test-shard-1 test-shard-2

.PHONY: test $(TEST_SHARDS)
test: $(TEST_SHARDS) ## 运行 Go 测试，三路依次跑；make -j3 test 同时跑（需要 Docker）
$(TEST_SHARDS): test-shard-%:
	bash tools/go-test-shard.sh $* $(words $(TEST_SHARDS)) "$(GO_TEST_TIMEOUT)"

# 持续集成的 server 任务按矩阵分路，每个作业运行其中一路；-v 让日志里有每个测试的起止
.PHONY: test-shard
test-shard: ## 运行第 SHARD 路（共 SHARDS 路，从 0 起）的 Go 测试（持续集成 server 任务）
	bash tools/go-test-shard.sh "$(SHARD)" "$(SHARDS)" "$(GO_TEST_TIMEOUT)" -v

# 规模测量与演练带构建标签 scale，不在 make test 与持续集成里跑；改了别处之后还能不能编译，由 lint-go 与架构测试看着。
# 一次只跑一个，旁边不要跑别的：它们量的是时间，几分钟到一小时
SCALE_TIMEOUT ?= 60m
EVIDENCE ?= $(BIN_DIR)/scale/$(NAME)
.PHONY: test-scale
test-scale: ## 跑一个规模测量或演练：NAME=<测试名>，证据写进 EVIDENCE（默认 bin/scale/<测试名>）；不给 NAME 时列出名字（需要 Docker）
	@files=$$(grep -rlx --include='*_test.go' '//go:build scale' server/internal); \
	if [ -z "$(NAME)" ]; then grep -hoE '^func Test[A-Za-z0-9]+' $$files | sed 's/^func //' | sort; exit 0; fi; \
	file=$$(grep -lE '^func $(NAME)\(' $$files) || { echo "没有叫 $(NAME) 的规模测量；make test-scale 列出名字" >&2; exit 2; }; \
	mkdir -p "$(EVIDENCE)" && cd "$$(dirname "$$file")" && \
		NERVE_SCALE_EVIDENCE="$(abspath $(EVIDENCE))" go test -tags=scale -count=1 -v -timeout="$(SCALE_TIMEOUT)" -run '^$(NAME)$$' .

.PHONY: test-web
test-web: ## 运行全部前端单元测试（各包 test 脚本，经 turbo；需要 Node；本机用，持续集成见 test-web-shard）
	$(TURBO) run test $(TURBO_QUIET)

# 持续集成的 web 任务分两路（负责人 2026-12-05 定的组成）：web 应用的 vitest 按文件对半分（--shard），生成物、lint、knip
# 与构建在第 1 路，各包的单测在最后一路；各路合起来与 make test-web 相同。WEB_SHARD=<第几路>/<路数>，同 E2E_SHARD 的写法。
# --output-logs=full 让持续集成的日志带上各路 vitest 的文件数与测试数。核对 WEB_SHARD 的一行以 + 开头：make -n 也执行它，
# 演练时参数不合同样报错。
WEB_SHARD ?=
web-shard-index = $(word 1,$(subst /, ,$(WEB_SHARD)))
web-shard-count = $(word 2,$(subst /, ,$(WEB_SHARD)))

.PHONY: test-web-shard
test-web-shard: ## 运行第 WEB_SHARD 路（<第几路>/<路数>）的前端单元测试（需要 Node；持续集成 web 任务）
	+@[[ "$(WEB_SHARD)" =~ ^([1-9][0-9]*)/([1-9][0-9]*)$$ ]] && (( BASH_REMATCH[1] <= BASH_REMATCH[2] )) || { echo "WEB_SHARD 应为 <第几路>/<路数>（1 ≤ 第几路 ≤ 路数），实为“$(WEB_SHARD)”" >&2; exit 2; }
	@echo "web 第 $(web-shard-index) 路（共 $(web-shard-count) 路）"
	$(if $(filter $(web-shard-count),$(web-shard-index)),$(TURBO) run test --filter='!web' --output-logs=full)
	$(TURBO) run test --filter=web --output-logs=full -- --shard=$(WEB_SHARD)

# 版本与提交的校验（M8 P7a spec §2.3）：build、dist、image 的第一个前置。两行以 + 开头，make -n 也执行（同 test-web-shard
# 的核对）；只读导出的 shell 变量 "$$VERSION"、"$$COMMIT"，配方里不展开 $(VERSION)、$(COMMIT)，引号、反引号与分号都只是值里的字。
# 正则放在 shell 变量里再 =~（bash 3.2 与 5 都认）：VERSION 照 SemVer 2.0.0，COMMIT 为空或 40 位小写十六进制；不合即退出 2。
.PHONY: check-version
check-version: ## 核对 VERSION（语义化版本）与 COMMIT（空或 40 位小写十六进制），不合即退出 2
	+@re='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(\.(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$$'; [[ "$$VERSION" =~ $$re ]] || { echo "VERSION 不是语义化版本：$$VERSION" >&2; exit 2; }
	+@re='^[0-9a-f]{40}$$'; [[ -z "$$COMMIT" || "$$COMMIT" =~ $$re ]] || { echo "COMMIT 不是 40 位小写十六进制：$$COMMIT" >&2; exit 2; }

.PHONY: build
build: check-version build-web ## 构建前端并嵌入 Go 程序，编译出静态的 bin/nerve，写进 VERSION 与 COMMIT（需要 Node 和 Go）
	find $(WEBUI_DIST) -mindepth 1 ! -name .gitkeep -delete
	cp -R $(WEB_CLIENT)/. $(WEBUI_DIST)/
	cd server && $(GO_BUILD) -o ../bin/nerve ./cmd/nerve

.PHONY: build-web
build-web: ## 构建前端，产物在 web/apps/web/build/client（需要 Node；持续集成 web 任务）
	rm -rf $(WEB_CLIENT)
	$(TURBO) run build --filter=web $(TURBO_QUIET)

# 发布物（M8 设计 §8.1，M8 P7a spec §2.8）：先 make build（一次前端构建、嵌入），再以同一条 GO_BUILD 交叉编译 linux 的两种
# 架构，各放进 dist/nerve_<版本>_linux_<架构>/，与 LICENSE、NOTICE 和 tools/notices.mjs 写的 THIRD_PARTY_NOTICES 在一起
# （make image 从这里拷）；tools/pack-release.py 把每个目录打成同名的 .tar.gz（成员属 0:0、用户名与组名为空、nerve 0755、
# 其余 0644，与谁来打包无关）并写 dist/SHA256SUMS。dist/image-files 是镜像里文件目录的空模板。check-version 是第一个前置，
# 版本不合即停，之后这里的 $(VERSION) 只含 [0-9A-Za-z.+-]。不宣称两次构建字节相同。
DIST_ARCHS := amd64 arm64
DIST_PREFIX = dist/nerve_$(VERSION)_linux_

.PHONY: dist
dist: check-version build ## 构建 linux amd64、arm64 的静态 nerve，打成带 LICENSE、NOTICE、THIRD_PARTY_NOTICES 的 tar.gz，写 SHA256SUMS，都在 dist/（需要 Node、Go 和 python3）
	rm -rf dist
	set -e; for arch in $(DIST_ARCHS); do \
		(cd server && GOOS=linux GOARCH=$$arch $(GO_BUILD) -o ../$(DIST_PREFIX)$$arch/nerve ./cmd/nerve); \
		cp LICENSE NOTICE $(DIST_PREFIX)$$arch/; \
	done
	node tools/notices.mjs $(foreach arch,$(DIST_ARCHS),$(DIST_PREFIX)$(arch)/nerve=$(DIST_PREFIX)$(arch)/THIRD_PARTY_NOTICES)
	python3 tools/pack-release.py dist $(VERSION) $(DIST_ARCHS)
	mkdir -p dist/image-files

# 镜像（M8 设计 §8.2，M8 P7a spec §2.9、R11）：先 make dist。以 dist/ 为构建上下文（不是仓库根：.git、令牌与签名密钥进不了
# 镜像的层），用 Docker 默认的构建器（不另建 docker-container 的）按 deploy/Dockerfile 建 ARCH 这一种架构的镜像
# nerve:<版本>-<架构>，再 docker save 成 dist/nerve_<版本>_linux_<架构>.image.tar。Dockerfile 只有 COPY、没有 RUN，另一种
# 架构不需模拟；基础镜像按摘要取自 gcr.io，不从 Docker Hub 拉。check-version 是第一个前置；核对 ARCH 的一行以 + 开头（make -n
# 也执行）。配方只读导出的 shell 变量（ARCH 来自命令行或环境）。Docker 的标签不收 +，带构建元数据的版本在这里以 Docker 的话失败。
# --provenance=false --sbom=false：不要构建器自带的来源证明与 SBOM（Docker Desktop 的 containerd 映像库下默认构建器会加），本机与
# runner 的档案同形、恰一个 linux/<架构> 的清单；正式的来源证明在发布作业里由 attest-build-provenance 做（M8 设计 §8.7、§15 B5）。
.PHONY: image
image: check-version ## 以 dist/ 为上下文建 ARCH（amd64 或 arm64）的镜像 nerve:<版本>-<架构>，存成 dist/ 里的 .image.tar（先 make dist；需要 Docker）
	+@case "$$ARCH" in amd64|arm64) ;; *) echo "ARCH 只能是 amd64 或 arm64：$$ARCH" >&2; exit 2;; esac
	docker build --platform "linux/$$ARCH" -f deploy/Dockerfile --provenance=false --sbom=false --build-arg VERSION="$$VERSION" --label org.opencontainers.image.revision="$$COMMIT" -t "nerve:$$VERSION-$$ARCH" dist
	docker save -o "dist/nerve_$${VERSION}_linux_$$ARCH.image.tar" "nerve:$$VERSION-$$ARCH"

.PHONY: build-s3-fixture
build-s3-fixture: ## 构建隔离 S3 端到端测试辅助程序（仅测试使用）
	cd server/tools && go build -o ../../bin/nerve-s3-fixture ./s3fixture

# 端到端测试的分片（持续集成的 e2e 任务）：E2E_SHARD=<第几片>/<片数>，交给 Playwright 的 --shard；不给时跑全部。
# 写进 bin/nerve 的版本与提交经环境变量 NERVE_VERSION、NERVE_COMMIT 交给故事（S3、K13 (API) 核对），读导出的 shell 变量。
E2E_SHARD ?=

.PHONY: e2e
e2e: build build-s3-fixture ## 构建 bin/nerve 并运行端到端测试（需要 Node、Go、Docker 和 Playwright 的浏览器，见 README）
	cd e2e && NERVE_VERSION="$$VERSION" NERVE_COMMIT="$$COMMIT" pnpm exec playwright test $(if $(E2E_SHARD),--shard=$(E2E_SHARD))

.PHONY: plane-schema
plane-schema: ## 重新生成 Plane 表结构快照（需要 Docker，见 tools/plane-schema/README.md）
	tools/plane-schema/extract.sh
