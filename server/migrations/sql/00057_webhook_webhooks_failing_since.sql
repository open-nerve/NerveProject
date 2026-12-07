-- webhooks.failing_since：按经过的时间停用（M8 设计 §3.3，P2d spec §2.3、R7）。自连续失败的第一次请求起的时刻，业务时钟；
-- 任一次成功或重新启用（PATCH 打开、换密钥）即与 consecutive_failures 一同清空，所以“有失败必有时刻”：CHECK
-- webhooks_failing_since_check。发布前没有线上数据：Up 先给已有失败的行补上迁移那一刻（updated_at 只记管理员的写，
-- P2c R9，不能借用），再加 CHECK；改计数的代码与它同一个提交（R15）。

-- +goose Up
ALTER TABLE webhooks ADD COLUMN failing_since timestamptz;
UPDATE webhooks SET failing_since = now() WHERE consecutive_failures > 0;
ALTER TABLE webhooks
    ADD CONSTRAINT webhooks_failing_since_check CHECK ((consecutive_failures = 0) = (failing_since IS NULL));

-- +goose Down
ALTER TABLE webhooks DROP CONSTRAINT webhooks_failing_since_check, DROP COLUMN failing_since;
