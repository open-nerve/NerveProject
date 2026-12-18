#!/bin/sh
# 发布物的输入（M8 设计 §8.7 作业 3；M8 P7c spec §2.12、R11；P7b 记录 §7 的 O3）。release-build.yml 的 runtime 与
# runtime-release 在跑 compose 的三条、演练与实测之前跑它（id: inputs，之后各步只在它过了时跑）；本机（GITHUB_ENV 与
# RUNNER_TEMP 本是 Actions 给的，这里由调用者给）：
#   make dist VERSION=<v> && make image ARCH=<arch> VERSION=<v> &&
#     GITHUB_ENV=<文件> RUNNER_TEMP=<目录> sh deploy/release-inputs.sh dist <arch> <v>
# 用法：sh deploy/release-inputs.sh <dist 目录> <amd64|arm64> <version>。POSIX sh（runner 的 sh 是 dash）。
# 依次四步，任一处不合即打印那一处、exit 1（参数或环境不合 exit 2）：
#   sums     在 dist 里 sha256sum --strict -c SHA256SUMS：它的每一行（两个 tar.gz）都核得过，且有这个架构的那一行；把
#            nerve_<v>_linux_<arch>.tar.gz 解到 $RUNNER_TEMP/release/。
#   image    docker load -i nerve_<v>_linux_<arch>.image.tar 的输出恰是一行“Loaded image: nerve:<v>-<arch>”（本机已有同名
#            标签而 Id 不同时 docker load 先印一行改名的提示，也算不合）。
#   program  以 docker create（不起；入口给 /nerve，不靠镜像自己的 CMD）建这个镜像的容器、docker cp 取出它的 /nerve，与
#            sums 解出的 nerve 逐字节相同：镜像档案不在 SHA256SUMS 里，以此把它系到核过的包上。
#   env      把六个变量写进 $GITHUB_ENV、各印一行：NERVE_RELEASE_PROGRAM（解出的 nerve，带 sha256）、NERVE_RELEASE_IMAGE
#            （带 Id）、NERVE_VERSION（带包的 sha256）、NERVE_COMMIT（镜像的 org.opencontainers.image.revision 标签，40 位
#            小写十六进制）、NERVE_DRILL_EVIDENCE 与 NERVE_MEASURE_EVIDENCE（$RUNNER_TEMP/runtime-evidence/ 下的两个目录，
#            上传路把整个目录传成 runtime-evidence）。
# 三项核对在 runtime-release 里证明下载的制品就是将要发布的那一份；在检查运行里 make dist、make image 与它同在一个作业，
# 只是自洽、不是来源（re-123 o2）。打印的每一行以“release-inputs: <步>: ”开头、接 ok 或 FAILED。容器叫
# nerve-release-inputs-<随机>，trap 删它与自己的临时目录；载入的镜像留着（之后的测试装的就是它）。
# 要 docker、sha256sum、tar、cmp、od（两种 runner 与 macOS 都有）。

say() { printf '%s\n' "$3" | while IFS= read -r line; do printf 'release-inputs: %s: %s %s\n' "$1" "$2" "$line"; done; }
ok() { say "$1" ok "$2"; }
fail() { say "$1" FAILED "$2"; exit 1; }
sum256() { sha256sum "$1" | cut -d' ' -f1; }

usage="usage: sh deploy/release-inputs.sh <dist dir> <amd64|arm64> <version>"
[ $# -eq 3 ] || { say args FAILED "$usage"; exit 2; }
arch=$2 v=$3
case $arch in amd64 | arm64) ;; *) say args FAILED "arch '$arch', wanted amd64 or arm64"; exit 2 ;; esac
dist=$(cd "$1" 2> /dev/null && pwd) || { say args FAILED "no directory '$1'"; exit 2; }
[ -n "${GITHUB_ENV:-}" ] && [ -n "${RUNNER_TEMP:-}" ] || { say args FAILED "GITHUB_ENV and RUNNER_TEMP must be set"; exit 2; }
tmp=$(mktemp -d) || { say args FAILED "mktemp -d"; exit 2; }
c=nerve-release-inputs-$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')
top=nerve_${v}_linux_$arch image=nerve:$v-$arch

cleanup() {
  st=$?
  docker rm -f -v "$c" > /dev/null 2>&1
  rm -rf "$tmp"
  exit "$st"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM

out=$(cd "$dist" && sha256sum --strict -c SHA256SUMS 2>&1) || fail sums "sha256sum --strict -c SHA256SUMS: $out"
ok sums "$out"
grep -q "  $top\.tar\.gz\$" "$dist/SHA256SUMS" || fail sums "SHA256SUMS has no line for $top.tar.gz"
release=$RUNNER_TEMP/release
out=$(mkdir -p "$release" 2>&1 && tar -xzf "$dist/$top.tar.gz" -C "$release" 2>&1) ||
  fail sums "cannot unpack $top.tar.gz into $release: $out"
program=$release/$top/nerve
[ -f "$program" ] || fail sums "$top.tar.gz holds no $top/nerve"
ok sums "unpacked $top.tar.gz into $release"

out=$(docker load -i "$dist/$top.image.tar" 2>&1) || fail image "docker load -i $top.image.tar: $out"
[ "$out" = "Loaded image: $image" ] || fail image "docker load printed '$out', wanted exactly 'Loaded image: $image'"
id=$(docker image inspect -f '{{.Id}}' "$image") || fail image "no $image after docker load"
ok image "docker load -i $top.image.tar: Loaded image: $image ($id)"

out=$(docker create --pull never --entrypoint /nerve --name "$c" "$image" 2>&1) || fail program "docker create $image: $out"
out=$(docker cp "$c:/nerve" "$tmp/nerve" 2>&1) || fail program "docker cp $c:/nerve: $out"
cmp -s "$program" "$tmp/nerve" ||
  fail program "$image's /nerve (sha256 $(sum256 "$tmp/nerve")) is not $top's nerve (sha256 $(sum256 "$program"))"
ok program "$image's /nerve is $top's nerve, byte for byte"

label='{{index .Config.Labels "org.opencontainers.image.revision"}}'
commit=$(docker image inspect -f "$label" "$image")
printf '%s' "$commit" | grep -Eq '^[0-9a-f]{40}$' || fail env "$image's revision label is '$commit', not a 40-hex commit"
evidence=$RUNNER_TEMP/runtime-evidence
mkdir -p "$evidence/drill" "$evidence/measure" || fail env "cannot make $evidence/drill and $evidence/measure"
{
  echo "NERVE_RELEASE_PROGRAM=$program"
  echo "NERVE_RELEASE_IMAGE=$image"
  echo "NERVE_VERSION=$v"
  echo "NERVE_COMMIT=$commit"
  echo "NERVE_DRILL_EVIDENCE=$evidence/drill"
  echo "NERVE_MEASURE_EVIDENCE=$evidence/measure"
} >> "$GITHUB_ENV" || fail env "cannot write $GITHUB_ENV"
ok env "NERVE_RELEASE_PROGRAM=$program (sha256 $(sum256 "$program"))"
ok env "NERVE_RELEASE_IMAGE=$image ($id)"
ok env "NERVE_VERSION=$v ($top.tar.gz sha256 $(sum256 "$dist/$top.tar.gz"))"
ok env "NERVE_COMMIT=$commit (the revision label of $id)"
ok env "NERVE_DRILL_EVIDENCE=$evidence/drill"
ok env "NERVE_MEASURE_EVIDENCE=$evidence/measure"
