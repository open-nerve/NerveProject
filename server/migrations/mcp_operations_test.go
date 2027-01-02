package migrations_test

var mcpOperationNames = []string{
	"mcp_choices_pkey iu", "mcp_choices_pkey p", "mcp_choices_size c", "mcp_choices_expiry c", "mcp_choices_expiry_idx i",
	"mcp_operation_keys_pkey iu", "mcp_operation_keys_pkey p", "mcp_operation_keys_fingerprint_check c", "mcp_operation_keys_expiry_idx iw",
	"mcp_operations_pkey iu", "mcp_operations_pkey p", "mcp_operations_fingerprint_key iu", "mcp_operations_fingerprint_key u",
	"mcp_operations_fingerprint_fkey f a", "mcp_operations_identity c", "mcp_operations_status c", "mcp_operations_approval c",
	"mcp_operations_owner_idx i", "mcp_operations_connection_idx i", "mcp_operations_pending_idx iw", "mcp_operations_recover_idx iw",
	"mcp_operations_expiry_idx i", "mcp_operations_plan_idx iw",
	"mcp_operation_steps_pkey iu", "mcp_operation_steps_pkey p", "mcp_operation_steps_operation_id_fkey f c", "mcp_operation_steps_receipt c",
}
