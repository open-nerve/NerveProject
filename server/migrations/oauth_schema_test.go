package migrations_test

import (
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func TestDelegationSchema(t *testing.T) {
	p := newPool(t, pgtest.NewDatabase(t))
	for _, name := range []string{"oauth_browsers", "oauth_interactions", "oauth_grants", "oauth_credentials", "oauth_proofs", "oauth_workspace_creations", "delegation_events"} {
		cols := columnsOf(t, p, name)
		if len(cols) == 0 || len(indexesOf(t, p, name)) < 2 {
			t.Errorf("missing schema or expiry index on %s", name)
		}
		for _, c := range cols {
			switch strings.Fields(c)[0] {
			case "password", "access_token", "refresh_token", "authorization_code", "handle", "browser_cookie", "client_secret", "verifier":
				t.Errorf("raw credential %s", c)
			}
		}
	}
	ctx := t.Context()
	for _, q := range []string{
		"INSERT INTO oauth_browsers (locator,generation,touched_at) VALUES ('short',1,now())",
		"INSERT INTO oauth_browsers (locator,generation,touched_at) VALUES (digest_for_test,0,now())",
		"INSERT INTO delegation_events(id,actor_id,connection_id,event,created_at) VALUES(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'arbitrary',now())",
	} {
		q = strings.ReplaceAll(q, "digest_for_test", "decode(repeat('aa',32),'hex')")
		if _, err := p.Exec(ctx, q); err == nil {
			t.Errorf("constraint not enforced %s", q)
		}
	}
}

var delegationNames = []string{
	"delegation_events_actor_idx i",
	"delegation_events_event_check c",
	"delegation_events_expiry_idx i",
	"delegation_events_pkey iu",
	"delegation_events_pkey p",
	"oauth_browsers_check c",
	"oauth_browsers_generation_check c",
	"oauth_browsers_locator_check c",
	"oauth_browsers_pkey iu",
	"oauth_browsers_pkey p",
	"oauth_browsers_touched_idx i",
	"oauth_browsers_user_idx i",
	"oauth_clients_id_check c",
	"oauth_clients_name_check c",
	"oauth_clients_pkey iu",
	"oauth_clients_pkey p",
	"oauth_clients_redirect_uris_check c",
	"oauth_clients_scopes_check c",
	"oauth_clients_slot_check c",
	"oauth_clients_slot_key iu",
	"oauth_clients_slot_key u",
	"oauth_credentials_check c",
	"oauth_credentials_digest_check c",
	"oauth_credentials_expiry_idx i",
	"oauth_credentials_family_idx i",
	"oauth_credentials_grant_id_fkey f c",
	"oauth_credentials_grant_idx i",
	"oauth_credentials_kind_check c",
	"oauth_credentials_live_idx iuw",
	"oauth_credentials_pkey iu",
	"oauth_credentials_pkey p",
	"oauth_grants_check c",
	"oauth_grants_client_idx iw",
	"oauth_grants_connection_id_version_key iu",
	"oauth_grants_connection_id_version_key u",
	"oauth_grants_current_idx iuw",
	"oauth_grants_expiry_idx i",
	"oauth_grants_membership_epoch_check c",
	"oauth_grants_pkey iu",
	"oauth_grants_pkey p",
	"oauth_grants_selection_check c",
	"oauth_grants_user_id_fkey f c",
	"oauth_grants_user_idx i",
	"oauth_grants_version_check c",
	"oauth_interactions_browser_fkey f c",
	"oauth_interactions_browser_idx i",
	"oauth_interactions_check c",
	"oauth_interactions_client_idx iw",
	"oauth_interactions_csrf_hash_check c",
	"oauth_interactions_expiry_idx i",
	"oauth_interactions_generation_check c",
	"oauth_interactions_handle_hash_check c",
	"oauth_interactions_pkey iu",
	"oauth_interactions_pkey p",
	"oauth_interactions_request_check c",
	"oauth_interactions_user_idx i",
	"oauth_project_limits_grant_id_fkey f c",
	"oauth_project_limits_membership_epoch_check c",
	"oauth_project_limits_pkey iu",
	"oauth_project_limits_pkey p",
	"oauth_proofs_browser_fkey f c",
	"oauth_proofs_browser_idx i",
	"oauth_proofs_expiry_idx i",
	"oauth_proofs_generation_check c",
	"oauth_proofs_intent_check c",
	"oauth_proofs_pkey iu",
	"oauth_proofs_pkey p",
	"oauth_proofs_proof_hash_check c",
	"oauth_proofs_user_idx i",
	"oauth_workspace_creations_grant_id_fkey f c",
	"oauth_workspace_creations_operation_id_key iu",
	"oauth_workspace_creations_operation_id_key u",
	"oauth_workspace_creations_pkey iu",
	"oauth_workspace_creations_pkey p",
	"project_members_membership_epoch_check c",
	"workspace_members_membership_epoch_check c",
	"workspace_permission_guards_pkey iu",
	"workspace_permission_guards_pkey p",
	"workspace_permission_guards_user_id_fkey f c",
	"workspace_permission_guards_user_id_idx i",
	"workspace_permission_guards_workspace_id_fkey f c",
}
