---
status: open
from: M0/P3
to: M8
created: 2026-09-22
---

# 对外接口文档

- **文档来源。** 对外接口文档以 `api/dist/openapi.yaml` 为准。
- **`redocly lint`。** M0/P3 没有使用它：它的推荐规则（`servers`、`security`、`summary` 等）对内部开发接口是噪音。M8 发布前评估启用哪些规则，并补上 `servers` 等对外文档需要的内容。
  - apitest 加载接口描述时已经忽略 `servers`，加入 `servers` 不会影响契约测试。
- **方法不对时返回 405 还是 404。**
  - v0 中，`/api/` 下"路径存在但方法不对"的请求返回 404 problem+json（P2 spec 2.7、P3 spec 2.6）。
  - 对外发布 v1 时决定是否改为 405。改为 405 需要平台的 `/api/` 兜底按方法探测路由表。
- **处理结果（M8/P3b）：** lint 与 `servers`、`security` 一件关闭（M8/P3b 的 T5，`f06b7d8b`）。
  - `api/openapi.yaml` 的根写 `servers: [{url: /}]` 与 `security: [{bearer: []}]`，只在根：模块文件照旧不写，逐操作的 `security` 照旧，`webhooks:` 的项必写 `security: []`（根有了默认的 `bearer`，不写即是说投递要令牌）；`apitest` 另以 `topLevelViolations` 对未剥的契约核根的这两项。
  - `api/redocly.yaml` 以 `extends: [all]` 起（对 OpenAPI 3.1 是 63 条规则），逐条关掉与惯例冲突的 9 条、各写理由；命中的 `operation-description` 27、`parameter-description` 21、`no-empty-servers` 1 照改契约（49 → 0），别的规则的命中不变。`make lint-api` 在 `make gen-check-web` 的配方里，持续集成的 web (1) 的 “Generated code” 一步就跑它（分支 CI 1 的日志里答 valid）。
  - 上面“加入 `servers` 不会影响契约测试”大体成立（`apitest` 加载时照旧剥掉 `servers`），只有 `apitest` 自己的 `TestLoadIgnoresServers` 往根上再插一个 `servers`、撞了 YAML 的重复键：改为把根的那一项换成绝对主机（主控的 Ruling，P3b spec §2.12 的总表）。
  - 文档本身另由公开的 `GET /api/v0/openapi.json` 提供、由网页的 `/api-docs` 显示（T6、T7、T10）。
  - 405 一半没有做：照 [M8 设计](../M8-design.md) §1 与附录 A 的 P3-2（`:13`、`:638`）进 v0 之后的清单，由 M8 的收尾连同验收条件写进 `docs/v1/handoffs/M8-closeout.md`。见 [P3b 阶段记录](../reviews/P3b-api-docs-review.md) §4.3。

来源：[M0/P3 评审记录](../../M0-foundation/reviews/P3-api-contract-review.md)。
