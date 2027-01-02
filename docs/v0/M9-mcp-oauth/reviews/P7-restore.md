# M9 P7 · 升级、停用、回退和恢复

[P7-A6](../specs/P7-automated-acceptance.md) · [T6](../plans/P7-automated-acceptance.md#t6-升级停用回退和恢复演练--p7-a6) · [操作手册](../../../../README.md#委托恢复步骤) · [恢复事务](../../../../deploy/mcp-restore.sql) · [十步演练](../../../../e2e/drills/m9-upgrade-restore.spec.ts)

## 验收边界

- 旧程序取自 [P1 同机基线](P1-performance.md)，提交 `70221767f7ae091bf29afb1b1065b6b36d909e13`。程序 SHA-256 为 `ee99571e17f41d3d4f6ebd962470095bb5fcb31e05e539d809ef7c3423ef2f5b`。旧版运行时授权脚本取自同一提交，SHA-256 为 `605d0e322f395a390f71b9f58f28d07e3338edb5c2c6a1bcfab9ce637a4abede`。已核对提交、哈希、原生 arm64 和默认版本 `0.1.0-dev`。
- 环境为 Linux arm64，8 逻辑 CPU，UTC，Go 1.27.5、Node 24.24.0、pnpm 11.11.0、Playwright 1.63.0、Docker 29.1.3、Compose 2.40.3、Buildx 0.30.1。原机无 Buildx，在独立目录解开 Ubuntu 包，经 apt 清单核对 SHA-256 后只给本次 Docker CLI 配置使用。构建使用仓库锁定摘要的 distroless nonroot，数据库使用 [示例 compose](../../../../deploy/compose.yaml) 锁定的 PostgreSQL 18.7，摘要 `sha256:5bf055c7e002b432aea71501b03b09c53097f68e4456a87529efb48637fae579`，编码 UTF-8，区域 C.UTF-8。
- 样本固定为一个合成账号、一个工作区和项目、两项正式工作项、一枚 PAT、一份原生附件与一个回环 HTTP 订阅。运行时间使用各实例的真实时钟。M9 独立客户端用同一 HTTPS 回环源、原签名密钥和相同预注册信息重新连接。独立模拟客户端检查回调且禁止跟随重定向，文件上传只允许同源本地路径。没有注册 Agent 或调用第三方业务服务。
- 每次只用本次创建的数据库容器、匿名卷、文件目录、密钥和回环端口。旧实例先停服务再移除数据库，原文件目录改名封存。新环境分别恢复库、角色、文件和密钥，pg_dump 与文件副本只在私有临时目录里存在。Compose 使用随机项目名，启动前检查同名容器、卷和网络均为空，结束后按该项目核对残留。执行过程中不触碰开发库。
- [部署演练配置](../../../../e2e/playwright.release-drill.config.ts) 在给定 `NERVE_M9_BASELINE` 后增加独立的 `mcp-restore` 项目。M8 的三项演练照常执行。[示例部署配置](../../../../e2e/playwright.release-compose.config.ts) 同条件启用 `mcp-compose`。两个私有项目均关闭 trace、截图、视频、附件和原始失败信息，私有服务不输出进程日志。恢复结果仅记程序标识、镜像、固定步骤、计数和时间。报告不附备份、密钥、口令、授权码、回调、文件内容或邀请链接。
- 本机 `sudo -n` 不可用。[原 Compose 夹具](../../../../e2e/fixtures/compose-project.ts) 沿用 M8 的降级路径，在权限为 0700 的一次性目录中将测试签名密钥权限设为 0644，备份恢复用原字节重建并复制环境文件。未实测生产手册的 `chown 65532:65532` 与 `sudo cp -p`。独立两角色演练使用权限为 0600 的测试密钥。此处只证明签名密钥字节、登录和读写在恢复后可用。

## 反例与修订

1. 首次在干净 P6 程序副本调试夹具时，18.7 尚在下载，用 P1 的 18.6 做可恢复的反例实验。原手册事务只删除浏览器并撤销授权。即使待同意交互和活跃授权已归零，旧批准及租约仍在。十步演练第 07 步在事务内重演并回滚这段旧逻辑，证明两项检查会漏报。第 08 步首次因缺少完整恢复脚本失败。
2. [离线脚本](../../../../deploy/mcp-restore.sql) 在一个事务中消费旧凭证、撤销委托、清空浏览器交互与证明、清除操作单审批绑定和计划、推进旧租约代次并封存文件预留。保留工作区一次性创建记录、原步骤、幂等摘要及审计。已收齐回执的步骤按实际结果结算。在途缺证据记为 `unknown`，要求人工核对。部分成功保留既有回执，禁止继续。再次执行不得新增失效或结算事件。
3. 主动保持另一角色的空闲连接时，第一版脚本漏判。普通所有者查询 `pg_stat_activity` 时可能看不到其他角色的 `backend_type`。已同时拒绝未知类型，复测确认跨角色占用会阻止脚本且保留原状态，关闭连接后可安全重跑。现场仍须先停应用、作业与连接池，脚本无法替运维阻断后续新连接。
4. 18.7 镜像到位后按正式摘要复验。P1 至 P6 的隔离样本中十步通过。三项原演练和 M9 演练共 4 项通过。加入两处交接内容标记后单跑 M9，输出及压缩报告通过产物检查。旧脚本反例和连接占用反例均保留在用例中。预演只用于验证夹具，最终结论另据同一候选提交。
5. 首轮配对守卫将以 `M9` 开头的演练标题识别为编号故事，已按同目录部署检查的惯例改为非编号标题。复测 `node tools/parity.mjs` 通过，保留原有配对和例外分母。单独的 Playwright 项目仍须实际跑到恢复用例。

## 每条路径检查什么

| 路径 | 可核对判据 |
|---|---|
| 01 新库 | 当前版本迁移至 00080。检查凭证到期、用户授权、计划清理、超时租约、审计请求五个索引及 00079、00080 运行角色授权。运行角色无法清空操作单或删除步骤。MCP 关闭时后台清理已过期摘要。 |
| 02–03 有数据升级 | 用旧程序和旧运行权限生成 00069 数据。真实原生 API 创建工作项、附件与 PAT，订阅只发给本地假接收器。一次 503 确认积压后停机，成套备份。原库上升级到 00080，重新执行授权脚本。关入口、关投递时核对工作项、PAT、附件 SHA-256、队列和作业。 |
| 04a 本人交接 | HTTPS 会话批准 `attach_file`，同源 PUT 并确认，反读字节。本人另行批准一次邀请，提交一条领取受理记录。再次领取与完成均被拒。只核对签发与受理，不推断收件人已阅读。 |
| 04b 停用前快照 | 独立 OAuth 客户端完成一次工作项修改。冻结 1 个待换码、2 个访问令牌、1 个刷新令牌、1 份待批、1 份已批与 1 份在途。只在进程停止后的夹具库中，把另一份真实已批单设为刚领租未写入。另保留待同意交互和一次真实的本地投递失败，核对三步已提交回执和对应审计，重新成套备份。 |
| 05 关闭 | 禁签发和执行，换码、刷新、同意入口和完整续办报文均返回 404。原会话仍可列出并断开全部连接，原生读取不受影响。 |
| 06 回退 | 用升级前快照、旧程序与旧授权脚本恢复到另一套环境。原 PAT、文件字节和两项工作项均对得上升级前时点。没有对升级库运行向下迁移，回退点之后的写入需单独核对。 |
| 07–08 恢复关停前快照 | 新库和新文件目录保持停机，确认尚有旧委托和待发项。核查两个反例，随后按手册连续运行两次离线事务。确认三条授权失效、三条未完成操作结算、无审批、无活跃租约、无可消费凭证。按 ID、时间、资源、版本、计划摘要和审计逐项核对三条原回执。检查链接预览队列为空，再关闭签发与投递启动，等待首次补链丢弃积压。 |
| 09 重开 | 授权码仍在原有效期。旧码和刷新请求均被拒，旧访问令牌和旧续办返回 401，旧交互、邀请领取和上传确认不能复用。原会话能读回受控文件，邀请仍只一条。新授权不能继承旧批准，可正常读写并撤销。最终共四条已提交步骤，新增一条。两次有意触发的本地失败之外没有任何外发。 |

## 复跑方法

在仓库外层准备私有目录。令 `base` 指向这个目录，内含 P1 对照程序 `nerve` 及从旧提交导出的 `runtime-grants.sql`。`candidate` 是验收提交的完整 ID，`run` 是新建的绝对路径，`source` 是原仓库路径。预先准备锁定版本的依赖、镜像与浏览器，使用 Docker 的本机上下文。构建前核实标签空闲，执行前核对上一次测试项目已经清除。下面依次运行，各命令退出码必须为零。

```bash
set -euo pipefail
export TZ=UTC VERSION=0.1.0-dev COMMIT="$candidate"
mkdir -m 700 "$run/validate"
git clone --shared --no-checkout "$source" "$run/source"
cd "$run/source"
git switch --detach "$COMMIT"
test -z "$(git status --porcelain)"
CI=true pnpm install --offline --frozen-lockfile
make dist
(cd dist && sha256sum -c SHA256SUMS)
if docker image inspect "nerve:$VERSION-arm64" >/dev/null 2>&1; then exit 1; fi
make image ARCH=arm64
umask 077
GITHUB_ENV="$run/validate/release.env" RUNNER_TEMP="$run/validate" sh deploy/release-inputs.sh dist arm64 "$VERSION"
export NERVE_RELEASE_IMAGE="nerve:$VERSION-arm64"
export NERVE_RELEASE_PROGRAM="$run/validate/release/nerve_${VERSION}_linux_arm64/nerve"
export NERVE_M9_BASELINE="$base" NERVE_COMMIT="$COMMIT" NERVE_VERSION="$VERSION"
for check in drill compose; do
  export NERVE_DRILL_EVIDENCE="$run/evidence-$check"
  mkdir "$NERVE_DRILL_EVIDENCE"
  PLAYWRIGHT_HTML_OUTPUT_DIR="$NERVE_DRILL_EVIDENCE/report" pnpm --filter @nerve/e2e "test:release-$check"
  node tools/mcp-artifacts.mjs "$NERVE_DRILL_EVIDENCE" --inspect
  node tools/mcp-artifacts.mjs e2e/test-results-mcp --inspect
  if [ -d e2e/test-results ]; then node tools/mcp-artifacts.mjs e2e/test-results --inspect; fi
done
```

只在本机私有目录保留核对所需的汇总，不上传或拷出测试报告。下方结果按实际执行记录，不把命令发现了测试、故障值命中或 P6 预演计为候选通过。

## 同一候选提交终验

首份候选 `d1d3373b2` 在独立构建和发布输入校验后因 Go 测试标注守卫需要重新冻结。已中止该轮 drill，移除本次创建的镜像与副本。此轮不计入终验。

2027-01-01 14:12:14–14:12:57 UTC。全新独立检出 `3e362f2ee995bfba8383137cafe2f8831291a761`，版本 `0.1.0-dev`，程序自报 `modified=false`。离线按锁文件安装，`make dist`、两包 `SHA256SUMS`、`make image ARCH=arm64` 通过。[发布输入验证](../../../../deploy/release-inputs.sh) 的 sums、image、program、env 全通过。重新载入归档镜像后，复制出容器内程序与发行包解压结果逐字节比较成功。T7 共用该镜像。

| 产物 | SHA-256 |
|---|---|
| 宿主程序、arm64 包内程序、镜像内程序 | `84fbb9b049001a191617996f52612173e8be1994e5c82ad8c68e15cfb8367519` |
| linux amd64 tar.gz | `a555c9cd1fe2fe170c79840d2ba324759fdacf77906d4d91339b559163048370` |
| linux arm64 tar.gz | `158ec562fd7b182ba0a6fa6df1a4ba6b8a4edfb65910ccfb49e4a389e6e91d75` |
| linux arm64 image.tar | `a3502c9d4a310874c38678eea57c8ab5b3f3e7b3c1923f482be97f7eeb26f28c` |
| 本机镜像 `nerve:0.1.0-dev-arm64` ID | `db7f8246e03cef028e4ca38a05a2a40a9e4e8c0bed3b6ac392e0238aeac2621a` |

**部署演练**　14:13:15–14:15:54 UTC。配置 1 个 worker 串行执行 `test:release-drill`，共 4 项，首次 4 项通过，0 项跳过。两角色部署检查 35.6 秒，换签名密钥 5.7 秒，K15 备份恢复 1.4 分钟，M9 升级回退与恢复 30.4 秒。四份汇总分别有 5、7、10、10 步，均完成。M9 的 `m9-upgrade-restore.json` 摘要为 `ed98814ffa9bb6e71d5876bc29905d5ea422d6b2d056c5d4351c268ec1c1b18c`。

M9 演练实际带入 1 个授权码、2 个访问令牌、1 个刷新令牌，待批、已批和领租中各 1 份。旧手册两项检查的反例命中，另一角色有连接时脚本拒绝执行。在新库停机时两次运行恢复脚本，旧授权或凭证重新可用 0 次，恢复前 3 条回执完整保留，新授权后 4 条，未批准投递 0 次，演练错误 0 个。所有专属数据库容器及卷按创建标识核对清除。独立结果目录、普通与私有测试目录和含内嵌 ZIP 的 HTML 均通过标记检查。

**示例部署**　14:17:23–14:19:57 UTC。在同一干净检出重新检查镜像标识、提交和五项文件摘要，`test:release-compose` 首次 5 项通过，0 项跳过。备份至新项目恢复 21.2 秒，首次启动失败后的重置 38.3 秒，多图片页面 45.2 秒，K14 原生 API 首次建区 1.4 秒，K14 Chromium 页面首次建区 2.5 秒。以上是测试体耗时，整轮含夹具和清理用时 2.6 分钟。项目专用容器、网络、卷剩余数均为 0。独立报告和测试目录的标记检查通过。

**验收结论**　同一候选 9 项均通过，M9 10 个恢复步骤均有完成时间。P7-A6 的功能和隔离条件满足。生产目录属主和保留权限复制仍按上文注明的本机限制处理，未执行外部发布或真实 Agent 连接。
