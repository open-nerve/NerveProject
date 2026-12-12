# nerve 的镜像（M8 设计 §8.2，M8 P7a spec §2.9）：由 make image ARCH=<amd64|arm64> 建，先 make dist。
# 构建上下文是 dist/（make dist 的产物），不是仓库根：.git、令牌与签名密钥都进不了镜像的层。这里只有 COPY、没有 RUN，
# 镜像里不编译，另一种架构的镜像不需模拟即可建（M8 P7a spec R11）。
# 不写 syntax 指令：它会从 Docker Hub 拉 docker/dockerfile，用 Docker 自带的 Dockerfile 前端即可；构建只拉下面的基础镜像。
# 基础镜像按索引摘要固定（索引里有 linux/amd64 与 linux/arm64），标签只给人看；更新照 README“维护”：
# docker buildx imagetools inspect gcr.io/distroless/static-debian13:nonroot 取索引的摘要，换掉下面的 sha256。
FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5

# TARGETARCH 由 --platform 定；VERSION 由 make image 给，与 dist/ 里目录的名字相同
ARG TARGETARCH
ARG VERSION

# 程序属 root、0755：以 nonroot 运行的进程改不了它
COPY --chown=0:0 --chmod=0755 nerve_${VERSION}_linux_${TARGETARCH}/nerve /nerve
# 三份声明属 root、0644，在 0755 的 /licenses 里：与构建机的 umask 无关，nonroot 读得到（整审 M12）。COPY --chmod 把
# 它新建的目录也设成那个模式（0644 的目录进不去），所以先以空的 image-files 建 0755 的 /licenses，再拷文件进去
COPY --chmod=0755 image-files /licenses
COPY --chmod=0644 nerve_${VERSION}_linux_${TARGETARCH}/LICENSE nerve_${VERSION}_linux_${TARGETARCH}/NOTICE nerve_${VERSION}_linux_${TARGETARCH}/THIRD_PARTY_NOTICES /licenses/
# 本地文件存储的根目录（files.local.root）属 nonroot（65532），数据卷挂在这里
COPY --chown=65532:65532 image-files /var/lib/nerve/files

ENV NERVE_ENV=prod NERVE_FILES__LOCAL__ROOT=/var/lib/nerve/files
EXPOSE 8080
USER 65532:65532
# nerve healthcheck 按同一份配置向本机的 /readyz 发一次请求（M8 P7a spec §2.5）。--start-interval 要 Docker 25 以上：
# 起动期内每 2 秒探一次，就绪之后很快变 healthy
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s --retries=3 CMD ["/nerve", "healthcheck"]

# source 让 GHCR 把 ghcr.io/open-nerve/nerve 关联到仓库（M8 设计 §15 K）；revision 由 make image 以 --label 给（COMMIT）
LABEL org.opencontainers.image.source="https://github.com/open-nerve/NerveProject" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

ENTRYPOINT ["/nerve"]
CMD ["serve"]
