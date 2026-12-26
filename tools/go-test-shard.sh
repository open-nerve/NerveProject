#!/usr/bin/env bash
# 运行第 SHARD 路（共 SHARDS 路，从 0 起）的 Go 测试：本机 make test 依次跑三路，make -j3 test 同时跑；持续集成每个作业跑
# 一路（make test-shard）。不用测试缓存：它不跟踪 server/ 之外的文件，契约测试读取的 api/dist/openapi.yaml 改了也会重放旧结果。
# bootstrap 包有数百个组合测试，一个接一个地跑时独自逼近 go test 的整包期限。历史：负责人 2026-11-08 批准分两路（M6/P2），
# 2026-11-20 批准按名字的哈希分路，2026-12-03 批准加第三路（M8 设计 §15 C1 (a)）；再改路数须负责人同意。2026-12-27 起包里的
# 测试八个一起跑，要单独跑的先跑完；这个数、新写的测试怎么选，写在 server/internal/bootstrap/parallel_test.go。
# 每个顶层测试的桶号是名字的 POSIX cksum（CRC32）对 100 取余，只取决于名字本身，加减测试不让别的测试换路。
# 第 k 路分到桶 [cuts[k], cuts[k+1])；server 的其他包和 server/tools（独立的模块，server 的 ./... 不进入它）只在第 0 路
# 运行（lint 也在第 0 路的作业里），所以第 0 路少分 bootstrap 的测试。切点是测试还一个接一个跑的时候按量得的桶定的，目标取在估到
# M8 末、慢运行器上各路离期限最远（来历与估计见 docs/v0/M8-open-release/reviews/P1b-ci-structure-review.md §3，那时持续集成上的
# 实测见 §5 的分支 CI 1–3）；包内并行没有改它。再定时，一路的 bootstrap 约是单独跑的那些测试的时间，加上其余的合计除以八。
# 并行子测试的时间不算进父测试（TestPermissionMatrix 报告几秒，在桶 46，三千多格的时间在各格自己那一行）。
# 某个测试在哪个桶：printf %s TestName | cksum，第一个数对 100 取余。
set -euo pipefail

usage="usage: bash tools/go-test-shard.sh <shard> <shards> <timeout> [-v]"
[[ $# -eq 3 || ($# -eq 4 && $4 == -v) ]] || { echo "$usage" >&2; exit 2; }
shard=$1 shards=$2 timeout=$3 verbose=${4:-}
[[ $shard =~ ^[0-9]+$ && $shards =~ ^[0-9]+$ ]] && ((shard < shards)) || { echo "$usage" >&2; exit 2; }

# 切点表：路数必须等于表的段数（持续集成的矩阵与表走散时立即失败，不会悄悄漏桶或重复），表从 0 严格递增到 100；
# 不符即以用法错误退出，在列出测试之前。
cuts=(0 24 60 100)
((shards == ${#cuts[@]} - 1)) || { echo "$usage" >&2; echo "路数 $shards 与切点表（${cuts[*]}）的段数不符" >&2; exit 2; }
for ((i = 1; i < ${#cuts[@]}; i++)); do
	((cuts[i - 1] < cuts[i])) || { echo "切点表（${cuts[*]}）没有严格递增" >&2; exit 2; }
done
((cuts[0] == 0 && cuts[${#cuts[@]} - 1] == 100)) || { echo "切点表（${cuts[*]}）不是从 0 到 100" >&2; exit 2; }
lo=${cuts[shard]} hi=${cuts[shard + 1]}

cd "$(dirname "$0")/../server"
pkg=./internal/bootstrap
# go test -list 先列名字，最后一行是包的结果（含空白）；测试名是 Go 标识符（可含非 ASCII 字母），不含空白和正则的元字符
list() { go test -list "$1" "$pkg" | grep -E '^[^[:space:]]+$'; }
all=$(list .)
mine=$(while IFS= read -r name; do
	read -r crc _ < <(printf %s "$name" | cksum)
	[[ $crc =~ ^[0-9]+$ ]] || { echo "cksum 没有给出 $name 的校验值" >&2; exit 1; }
	if ((crc % 100 >= lo && crc % 100 < hi)); then echo "$name"; fi
done <<<"$all" | LC_ALL=C sort)
[ -n "$mine" ] || { echo "第 $shard 路没有分到 bootstrap 包的测试" >&2; exit 1; }
run="^($(paste -sd '|' - <<<"$mine"))\$"
# 模式选中的必须恰好是分到的这些测试，免得一个也没跑却通过
[ "$(list "$run" | LC_ALL=C sort)" = "$mine" ] || { echo "第 $shard 路的 -run 模式没有恰好选中分到的测试" >&2; exit 1; }
# 名单的 cksum 用来对照本地与持续集成日志里的分法是否相同；CPU 数说明这台机器跑得多快
echo "第 $shard 路（共 $shards 路，桶 ${lo}–$((hi - 1))）：bootstrap 包 $(wc -l <<<"$all" | tr -d ' ') 个测试中的 $(wc -l <<<"$mine" | tr -d ' ') 个，名单 cksum $(cksum <<<"$mine")，$(getconf _NPROCESSORS_ONLN) 个 CPU"

status=0
if ((shard == 0)); then
	go test -count=1 -timeout="$timeout" $(go list ./... | grep -vx "$(go list -m)/internal/bootstrap") || status=1
	go -C tools test -count=1 -timeout="$timeout" ./... || status=1
	# README 教没有 Docker 的人跑 go test -short ./...。这里让测试连不上 Docker，照样跑一遍，只跑 bootstrap 包：要 Docker 却没有
	# 跳过的，跳过了一部分、却仍按全数核对的，在这里红。两个变量各挡一种：DOCKER_HOST 挡直接调 docker 命令的；
	# DOCKER_CERT_PATH 挡经 testcontainers 的，它连不上 DOCKER_HOST 会改连 /var/run/docker.sock，读不到证书才连哪里都不行
	DOCKER_HOST=unix:///nonexistent DOCKER_CERT_PATH=/nonexistent go test -short -count=1 -timeout="$timeout" "$pkg" || status=1
fi
# -v 只给持续集成：每个测试（与子测试）自己跑了多久在它 --- PASS 一行的括号里，等着轮到它的时间不算，切点据此复算；
# 失败按 --- FAIL 搜，它的输出在前面以它的名字起头的各段（=== NAME、=== CONT）里
go test -count=1 -timeout="$timeout" $verbose -run "$run" "$pkg" || status=1
exit "$status"
