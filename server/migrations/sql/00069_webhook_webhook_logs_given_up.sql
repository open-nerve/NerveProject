-- webhook_logs 多一种行：nerve 自己的一步在一个投递上反复出错、放弃了它（M8 设计 3.7）。以前一行只是一次真正发出的请求，放弃的投递
-- 在投递记录里没有痕迹。error_kind 多 internal；given_up_after 是放弃之前试过的次数。两头都绑：internal 的行没有请求头、请求体为空、
-- 有次数，回答的状态与回答体由原有的两条 CHECK 挡住；别的行照旧有请求头，没有次数。已有的行都是别的行，不改。
-- Down 先删 internal 的行：00056 的表里没有它们的位置。

-- +goose Up
ALTER TABLE webhook_logs
    ADD COLUMN given_up_after integer,
    ALTER COLUMN request_headers DROP NOT NULL,
    DROP CONSTRAINT webhook_logs_error_kind_check,
    ADD CONSTRAINT webhook_logs_error_kind_check CHECK (error_kind IN ('timeout', 'unreachable', 'blocked', 'internal')),
    -- error_kind 为空时走 ELSE；given_up_after 为空时比较得 NULL，CHECK 对 NULL 放行：先写 IS NOT NULL
    ADD CONSTRAINT webhook_logs_given_up_check CHECK (CASE WHEN error_kind = 'internal'
        THEN given_up_after IS NOT NULL AND given_up_after >= 1 AND request_headers IS NULL AND request_body = '' AND NOT request_truncated
        ELSE given_up_after IS NULL AND request_headers IS NOT NULL END);

-- +goose Down
DELETE FROM webhook_logs WHERE error_kind = 'internal';
ALTER TABLE webhook_logs
    DROP CONSTRAINT webhook_logs_given_up_check,
    DROP CONSTRAINT webhook_logs_error_kind_check,
    ADD CONSTRAINT webhook_logs_error_kind_check CHECK (error_kind IN ('timeout', 'unreachable', 'blocked')),
    ALTER COLUMN request_headers SET NOT NULL,
    DROP COLUMN given_up_after;
