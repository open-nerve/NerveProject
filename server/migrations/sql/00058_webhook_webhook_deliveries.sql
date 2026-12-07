-- webhook_deliveries 与链的三列：Webhook 投递的调度（M8 设计 §3.3、§4.2、§4.3，P2d spec §2.4、R2、R10、R12、R15）。每个待投
-- 的投递一行：投递 id（即 X-Nerve-Delivery）、哪个 Webhook、外部事件的 id 与类型、业务时钟的发生时刻、执行者（空即 nerve 自己的
-- 写；不是外键：行活不过一次停用的时长，账户从不物理删除）、关于的资源（测一下的 ping 没有，别的是五类之一与它的 id）、变更、已做
-- 的尝试数、一步在这一行上出错的次数（R12：不是投递的尝试，不推近放弃）与运行时钟的下一次到期时刻。不存渲染好的负载，只存事件
-- 的事实。行在投到、放弃或链把它结束时删去；没有 workspace_id、deleted_at 与审计列（设计 4.2）：经 Webhook 归属，随它的 60 天
-- 清理连带删去，删工作区时不盖章，删除守卫的窄例外扩到恰好 webhook_logs 与它两张表（R15）。
-- 链的状态在 webhooks 行上，与待投表同生同灭（R2）：chain_id 是链的令牌，非空即有链；chain_beat_at 是链最后一次报到（租约，
-- R12），与令牌同有同无；wake_at 是没有链时最早一行的到期时刻，有链时恒空。chain_beat_at 不进任何索引，只写它的报到可以是 HOT
-- 更新。每条插入本表的写在提交之前经外键的检查持着它的 Webhook 行的 FOR KEY SHARE，收尾的栅栏靠它（R2）。停用原因加 backlog
-- （链的头一行落后过 webhook.disable_after，R9）。
-- Down 先把停用原因是 backlog 的 Webhook 改记为 failures（仍停用着），00055 的三值 CHECK 才对表里的每一行成立（同 00051 的先例）。

-- +goose Up
CREATE TABLE webhook_deliveries (
    id uuid PRIMARY KEY,
    webhook_id uuid NOT NULL REFERENCES webhooks ON DELETE CASCADE,
    event_id uuid NOT NULL,
    event_type text NOT NULL,
    occurred_at timestamptz NOT NULL,
    actor_id uuid,
    resource_kind text,
    resource_id uuid,
    -- ping 是 []
    changes jsonb NOT NULL,
    ping boolean NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    errors smallint NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL,
    CONSTRAINT webhook_deliveries_attempts_check CHECK (attempts >= 0),
    CONSTRAINT webhook_deliveries_errors_check CHECK (errors >= 0),
    -- resource_kind 为空时 IN 得 NULL，CHECK 对 NULL 放行：先写 IS NOT NULL
    CONSTRAINT webhook_deliveries_resource_check CHECK (CASE WHEN ping THEN resource_kind IS NULL AND resource_id IS NULL
        ELSE resource_id IS NOT NULL AND resource_kind IS NOT NULL
            AND resource_kind IN ('project', 'issue', 'cycle', 'module', 'issue_comment') END)
);
-- 排干选头：ping 先，再按到期时刻与 id（R4、R10）；以 webhook_id 开头，也是这条连带外键的不带条件的索引
CREATE INDEX webhook_deliveries_webhook_id_ping_next_attempt_at_id_idx ON webhook_deliveries (webhook_id, ping DESC, next_attempt_at, id);
-- 每个 Webhook 至多一个待投的 ping，再测答已在的那一个（R10）
CREATE UNIQUE INDEX webhook_deliveries_webhook_id_ping_key ON webhook_deliveries (webhook_id) WHERE ping;

ALTER TABLE webhooks
    ADD COLUMN chain_id uuid,
    ADD COLUMN chain_beat_at timestamptz,
    ADD COLUMN wake_at timestamptz,
    ADD CONSTRAINT webhooks_chain_check CHECK ((chain_id IS NULL) = (chain_beat_at IS NULL)),
    ADD CONSTRAINT webhooks_wake_at_check CHECK (NOT (chain_id IS NOT NULL AND wake_at IS NOT NULL)),
    DROP CONSTRAINT webhooks_disabled_reason_check,
    ADD CONSTRAINT webhooks_disabled_reason_check CHECK (disabled_reason IN ('backlog', 'failures', 'owner_not_admin', 'secret_unavailable'));
-- 补链找到点的链与租约过期的链（R11、R12）
CREATE INDEX webhooks_wake_at_idx ON webhooks (wake_at) WHERE wake_at IS NOT NULL;
CREATE INDEX webhooks_chain_id_idx ON webhooks (chain_id) WHERE chain_id IS NOT NULL;

-- +goose Down
DROP TABLE webhook_deliveries;
UPDATE webhooks SET disabled_reason = 'failures' WHERE disabled_reason = 'backlog';
-- 两个部分索引随它们的列删去
ALTER TABLE webhooks
    DROP CONSTRAINT webhooks_disabled_reason_check,
    ADD CONSTRAINT webhooks_disabled_reason_check CHECK (disabled_reason IN ('failures', 'owner_not_admin', 'secret_unavailable')),
    DROP CONSTRAINT webhooks_wake_at_check,
    DROP CONSTRAINT webhooks_chain_check,
    DROP COLUMN wake_at,
    DROP COLUMN chain_beat_at,
    DROP COLUMN chain_id;
