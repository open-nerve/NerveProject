-- api_activity_logs：接口调用日志，按 M8 设计 3.8、4.2、4.3 与 P3a spec 2.4（R1、R4、R7、R12）建。会话与 PAT 的每个通过认证的写
-- 请求一行（网页自己发的写也记，负责人 2026-12-08）：执行者、凭据的种类与 PAT 的 id（会话为空），方法、路由模式（去掉方法）、
-- 转义后的路径（不含查询串，至多 2048 字节）、状态、耗时、客户端 IP（没有为空）、UA（至多 512 个字符）、请求 id 与业务时钟的时刻。
-- 不存体，也不存 UA 与 X-Request-Id 之外的任何请求头。各列先由领域规整到列的约束之内（R4），CHECK 是第二道。
-- 没有外键（记录比令牌活得长，账户在 v0 不物理删除）、没有 workspace_id（路径里有工作区的 slug 或资源的 id）、没有 deleted_at：
-- 只由 cleanup.expire_logs 在 audit.retention 到期时硬删，不进清理目录与工作区的删除守卫（R7、R12）。建时由写入的一方按业务时钟给出
-- 时刻，表上不设默认值（同 00056）。

-- +goose Up
CREATE TABLE api_activity_logs (
    id uuid PRIMARY KEY,
    actor_id uuid NOT NULL,
    credential_kind text NOT NULL,
    -- 认证的 PAT；会话为空
    api_token_id uuid,
    method text NOT NULL,
    route text NOT NULL,
    path text NOT NULL,
    status integer NOT NULL,
    duration_ms integer NOT NULL,
    ip inet,
    user_agent text NOT NULL,
    request_id text NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT api_activity_logs_credential_kind_check CHECK (credential_kind IN ('session', 'pat')),
    CONSTRAINT api_activity_logs_api_token_id_check CHECK ((credential_kind = 'pat') = (api_token_id IS NOT NULL)),
    -- PUT 今天契约里一个也没有，为以后收
    CONSTRAINT api_activity_logs_method_check CHECK (method IN ('POST', 'PUT', 'PATCH', 'DELETE')),
    CONSTRAINT api_activity_logs_route_check CHECK (route <> ''),
    CONSTRAINT api_activity_logs_path_check CHECK (octet_length(path) BETWEEN 1 AND 2048),
    -- 499 是客户端中途断开，从不发给客户端
    CONSTRAINT api_activity_logs_status_check CHECK (status BETWEEN 100 AND 999),
    CONSTRAINT api_activity_logs_duration_ms_check CHECK (duration_ms >= 0),
    CONSTRAINT api_activity_logs_user_agent_check CHECK (char_length(user_agent) <= 512),
    CONSTRAINT api_activity_logs_request_id_check CHECK (char_length(request_id) <= 128)
);
-- 读自己的一页（GET /me/api-calls），倒序、再按 id
CREATE INDEX api_activity_logs_actor_id_created_at_idx ON api_activity_logs (actor_id, created_at DESC, id DESC);
-- 按令牌筛的一页：只含令牌的行，网页的行不进（R7，RV9 m10 (a)）
CREATE INDEX api_activity_logs_actor_id_api_token_id_created_at_idx ON api_activity_logs (actor_id, api_token_id, created_at DESC, id DESC)
    WHERE api_token_id IS NOT NULL;
-- cleanup.expire_logs 找到期的行
CREATE INDEX api_activity_logs_created_at_idx ON api_activity_logs (created_at);

-- +goose Down
DROP TABLE api_activity_logs;
