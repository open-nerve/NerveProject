package httpadapter

import (
	"reflect"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// The contract writes the webhook's fields out twice, in Webhook and in
// WebhookWithSecret, as its objects allow no field they do not list. A field
// added to either has to be filled by both: here every one has a value of its
// own, so one left out shows as the zero it would answer.
func TestAWebhookWithItsSecretHasEveryFieldOfTheWebhook(t *testing.T) {
	at := time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC)
	view := app.View{SecretAvailable: true, Webhook: domain.Webhook{ID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), URL: "https://example.com/hooks",
		OwnerID: uuid.NewV7(), Project: true, Issue: true, Cycle: true, Module: true, IssueComment: true, Active: true,
		DisabledReason: domain.DisabledFailures, ConsecutiveFailures: 15, FailingSince: &at, CreatedAt: at.Add(time.Hour), UpdatedAt: at.Add(2 * time.Hour)}}
	plain, secret := reflect.ValueOf(webhookOf(view)), reflect.ValueOf(withSecretOf(app.WithSecret{View: view, Secret: "nrv_whs_x"}))
	for i := range plain.NumField() {
		name := plain.Type().Field(i).Name
		if plain.Field(i).IsZero() {
			t.Errorf("webhookOf leaves %s out", name)
		}
		if other := secret.FieldByName(name); !other.IsValid() || !reflect.DeepEqual(other.Interface(), plain.Field(i).Interface()) {
			t.Errorf("withSecretOf does not answer %s as webhookOf does", name)
		}
	}
	if secret.NumField() != plain.NumField()+1 || secret.Interface().(gen.WebhookWithSecret).Secret != "nrv_whs_x" {
		t.Errorf("withSecretOf answers %d fields, want webhookOf's %d and the secret", secret.NumField(), plain.NumField())
	}
}
