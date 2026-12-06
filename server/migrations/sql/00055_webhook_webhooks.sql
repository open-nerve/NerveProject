-- webhooks：Plane 的 webhooks 表按 M8 设计 3.4–3.6、4.2 与 P2b spec 2.7 建。每行是一个工作区的一个 Webhook：规范化之后的
-- 地址（只含 ASCII，R4）、密钥的密文与封它的派生密钥的指纹（密钥只在建与换密钥的回答里出现一次，库里没有明文，R7、R15）、
-- 所有者（另一位管理员的真改动即接管，R5）、五类事件的开关（Plane 的列名）、启用与停用原因、连续失败数（P2c 的投递写它们，
-- R2、R6）。删去 Plane 的明文 secret_key、is_internal、version（D15）。建时由用例按业务时钟给出时刻，表上不设默认值
-- （同 00052–00054）。
-- 删工作区时 webhook 模块的订阅者在删除的事务里软删它的 Webhook，盖上删除的时刻与执行者（R12）；60 天清理在 navigation 之后、
-- issue 之前清它（R13）。webhook_logs 在 P2c 随它的读写者建（R2）。

-- +goose Up
CREATE TABLE webhooks (
    id uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
    -- NormalizeURL 存的形式：协议与主机小写、主机经 IDNA、去掉默认端口、路径与查询串是严格的 RFC 3986，只含 ASCII，
    -- 所以按字符的 1024 也是按字节的 1024，(workspace_id, url) 的 b-tree 放得下最长的
    url varchar(1024) NOT NULL,
    -- 封存器的输出：版本 1 字节、nonce 12 字节、GCM 的密文与 16 字节的标签；Webhook 的密钥封成 80 字节
    secret_ciphertext bytea NOT NULL,
    -- 封它的派生密钥的指纹（单向）：与实例当前的指纹比出 secret_available
    secret_key_id bytea NOT NULL,
    -- 所有者，一位管理员；v0 不物理删除账户，不触发
    owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    project boolean NOT NULL DEFAULT false,
    issue boolean NOT NULL DEFAULT false,
    cycle boolean NOT NULL DEFAULT false,
    module boolean NOT NULL DEFAULT false,
    issue_comment boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    -- 停用的原因；启用的与管理员手动关掉的为空
    disabled_reason text,
    consecutive_failures integer NOT NULL DEFAULT 0,
    -- 最后一次写的人：管理员自己，或删工作区时删除的人
    created_by_id uuid REFERENCES users ON DELETE SET NULL,
    updated_by_id uuid REFERENCES users ON DELETE SET NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz,
    CONSTRAINT webhooks_url_check CHECK (url ~ '^https?://' AND octet_length(url) = char_length(url)),
    CONSTRAINT webhooks_secret_ciphertext_check CHECK (octet_length(secret_ciphertext) >= 29),
    CONSTRAINT webhooks_secret_key_id_check CHECK (octet_length(secret_key_id) = 16),
    CONSTRAINT webhooks_disabled_reason_check CHECK (disabled_reason IN ('failures', 'owner_not_admin', 'secret_unavailable')),
    CONSTRAINT webhooks_consecutive_failures_check CHECK (consecutive_failures >= 0),
    -- 有原因必停用：开的时候清掉原因
    CONSTRAINT webhooks_active_reason_check CHECK (disabled_reason IS NULL OR NOT is_active)
);
-- 同一工作区未删的 Webhook 里规范化之后的地址只一行；建与改地址撞上由适配器按约束名换成 409 webhook.url_taken
CREATE UNIQUE INDEX webhooks_workspace_id_url_key ON webhooks (workspace_id, url) WHERE deleted_at IS NULL;
-- P2c 的投递在事件的事务里找工作区开着的 Webhook（设计 4.2）
CREATE INDEX webhooks_workspace_id_active_idx ON webhooks (workspace_id) WHERE is_active AND deleted_at IS NULL;
-- 物理级联按它们找子行，所以不带条件
CREATE INDEX webhooks_workspace_id_idx ON webhooks (workspace_id);
CREATE INDEX webhooks_owner_id_idx ON webhooks (owner_id);
-- 60 天清理找候选
CREATE INDEX webhooks_deleted_at_idx ON webhooks (deleted_at) WHERE deleted_at IS NOT NULL;

-- +goose Down
DROP TABLE webhooks;
