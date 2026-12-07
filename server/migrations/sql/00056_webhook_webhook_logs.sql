-- webhook_logs：Webhook 的投递记录，按 M8 设计 3.7、4.2、4.3 与 P2c spec 2.7（R15）建。每一次真正发出的请求一行（结束而没发
-- 请求的尝试不写）：哪个 Webhook，渲染时的所有者（记录接口只给 owner_id 是调用者的行；POST 在途时被接管，这一行仍归渲染时的
-- 所有者，re-106 I1），投递 id（重试不变）、外部事件的 id 与类型、第几次，请求的地址、头与体（体至多 64 KiB，另记是否截断），
-- 回答的状态或没有回答的错误类（两者恰有一个）与回答体的前 4 KiB（只在有状态时），耗时与业务时钟的时刻。来自接收端的列先由
-- 领域规整到列的约束之内：状态照 net/http 交回的三位数记 0–999，回答体换掉 NUL 与不合法的 UTF-8 再按字符的边界截，事务③不因
-- 接收端答了什么而失败（re-106 I3）。没有 workspace_id 与 deleted_at（设计 4.2）：行经 Webhook 归属，随它的 60 天清理连带删去，
-- 或先由 cleanup.expire_logs 在 webhook.log_retention 到期时删去；删工作区时不盖章，删除守卫对它认一条窄的例外（R15）。建时由
-- 用例按业务时钟给出时刻，表上不设默认值（同 00055）。

-- +goose Up
CREATE TABLE webhook_logs (
    id uuid PRIMARY KEY,
    webhook_id uuid NOT NULL REFERENCES webhooks ON DELETE CASCADE,
    -- 渲染时的所有者；v0 不物理删除账户，不触发
    owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    -- 一个投递的各次尝试共用：X-Nerve-Delivery
    delivery_id uuid NOT NULL,
    event_id uuid NOT NULL,
    event_type text NOT NULL,
    attempt integer NOT NULL,
    -- Webhook 存着的地址（00055 的 url）
    request_url varchar(1024) NOT NULL,
    -- 发出的请求头，签名在内：只给这一行的所有者读
    request_headers jsonb NOT NULL,
    request_body text NOT NULL,
    request_truncated boolean NOT NULL,
    -- 接收端答的状态，没有回答时为空，由 error_kind 说为什么
    response_status integer,
    error_kind text,
    response_body text,
    duration_ms integer NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT webhook_logs_attempt_check CHECK (attempt >= 1),
    CONSTRAINT webhook_logs_request_body_check CHECK (octet_length(request_body) <= 65536),
    -- net/http 交回三位数的任何状态；越出 100–599 的照非 2xx 的失败记
    CONSTRAINT webhook_logs_response_status_check CHECK (response_status BETWEEN 0 AND 999),
    CONSTRAINT webhook_logs_error_kind_check CHECK (error_kind IN ('timeout', 'unreachable', 'blocked')),
    CONSTRAINT webhook_logs_outcome_check CHECK ((response_status IS NULL) <> (error_kind IS NULL)),
    CONSTRAINT webhook_logs_response_body_check CHECK (response_body IS NULL OR (response_status IS NOT NULL AND octet_length(response_body) <= 4096)),
    CONSTRAINT webhook_logs_duration_ms_check CHECK (duration_ms >= 0)
);
-- 记录接口按 Webhook 与所有者倒序翻页；也是 webhook_id 这条连带外键的不带条件的索引
CREATE INDEX webhook_logs_webhook_id_owner_id_created_at_idx ON webhook_logs (webhook_id, owner_id, created_at DESC, id DESC);
-- owner_id 是会连带的外键，照惯例另有不带条件的索引（设计 4.2）
CREATE INDEX webhook_logs_owner_id_idx ON webhook_logs (owner_id);
-- cleanup.expire_logs 找到期的行
CREATE INDEX webhook_logs_created_at_idx ON webhook_logs (created_at);

-- +goose Down
DROP TABLE webhook_logs;
