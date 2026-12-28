#!/bin/sh
# release.yml 的 publish 作业里会挡住发布的两步。写在这里而不写在工作流里，为的是拿假的 gh 与 docker 测它怎么走
# （tools/release-publish.test.mjs，在 make lint-web 里）；工作流守卫（tools/workflows.mjs）只核那两步恰好调它。
# 用法（在仓库根；VERSION 与下面各自读的变量来自作业的环境）：sh deploy/release-publish.sh <步>。POSIX sh（runner 的 sh
# 是 dash）。说 “release: …”，不合即 exit 1（步的名字不认得 exit 2）：
#   not-released  这一版已经发布即停。只有 gh 答 “release not found” 才往下，别的错误也停：说不准就不发。读 GITHUB_REPOSITORY；
#                 gh 自己读 GH_TOKEN。
#   push-images   载入 dist/ 里两种架构的镜像档案，按架构打标签推到 $IMAGE，再合成多架构的 $IMAGE:$VERSION，把它的摘要写进
#                 $GITHUB_OUTPUT（digest）。每版恰这三个标签，没有 latest。推之前读远端同名的标签：配置摘要等于载入的镜像 Id
#                 是同一份构建，不再推（重跑失败的作业时就是这样）；不等是另一份构建，停；读不到（没有或出错）照推。
# 要 gh、docker（带 buildx）、python3，runner 上都有。
set -eu

fail() { echo "release: $1" >&2; exit 1; }

not_released() {
  if out=$(gh release view "v$VERSION" --repo "$GITHUB_REPOSITORY" 2>&1); then
    fail "v$VERSION is already released"
  fi
  case $out in
    *"release not found"*) echo "release: v$VERSION is not released yet" ;;
    *) fail "cannot tell whether v$VERSION is released: $out" ;;
  esac
}

push_images() {
  for arch in amd64 arm64; do
    ref=$IMAGE:$VERSION-$arch
    docker load -i "dist/nerve_${VERSION}_linux_$arch.image.tar"
    docker tag "nerve:$VERSION-$arch" "$ref"
    id=$(docker image inspect -f '{{.Id}}' "$ref")
    if raw=$(docker buildx imagetools inspect --raw "$ref" 2> /dev/null); then
      pushed=$(printf '%s' "$raw" | python3 -c 'import json, sys; print(json.load(sys.stdin).get("config", {}).get("digest", ""))')
      [ "$pushed" = "$id" ] ||
        fail "$ref is already pushed from another build ($pushed, this one is $id); re-run only the failed jobs, never all jobs"
      echo "release: $ref is already pushed from this build ($id), not pushed again"
    else
      docker push "$ref"
    fi
  done
  docker buildx imagetools create -t "$IMAGE:$VERSION" "$IMAGE:$VERSION-amd64" "$IMAGE:$VERSION-arm64"
  digest=$(docker buildx imagetools inspect "$IMAGE:$VERSION" --format '{{.Manifest.Digest}}')
  expr "$digest" : 'sha256:[0-9a-f]\{64\}$' > /dev/null || fail "cannot read the digest of $IMAGE:$VERSION: $digest"
  echo "digest=$digest" >> "$GITHUB_OUTPUT"
  echo "release: $IMAGE:$VERSION is $digest"
}

case ${1:-} in
  not-released) not_released ;;
  push-images) push_images ;;
  *) echo "usage: sh deploy/release-publish.sh not-released | push-images" >&2; exit 2 ;;
esac
