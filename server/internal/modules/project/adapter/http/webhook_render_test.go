package httpadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// fakeWebhookRender is app.WebhookRender: it records the reader and the id of each call and answers project and
// err.
type fakeWebhookRender struct {
	calls   []string
	project app.RenderedProject
	err     error
}

func (f *fakeWebhookRender) Project(_ context.Context, reader, id uuid.UUID) (app.RenderedProject, error) {
	f.calls = append(f.calls, "Project "+reader.String()+" "+id.String())
	return f.project, f.err
}

// A visible project's data is WebhookProject (M8 P2c spec 2.9, M8 design 3.2): as getProject shows it without
// member_role and sort_order, which are the reader's, and without a cover address, signed or not, or its expiry —
// even when the project read carries one: its cover is cover_image_asset_id or cover_builtin_id.
func TestAVisibleProjectRenderIsWebhookProject(t *testing.T) {
	cover := uuid.NewV7()
	signed := web
	signed.CoverImageAssetID = &cover
	signed.CoverImage = &domain.ImageURL{URL: "https://s3.example/covers/" + cover.String() + "?X-Amz-Signature=abc",
		ExpiresAt: time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)}
	reader := uuid.NewV7()
	f := &fakeWebhookRender{project: app.RenderedProject{Seen: shared.RenderVisible, Project: signed}}
	got, err := httpadapter.NewWebhookRenderer(f).RenderProject(context.Background(), reader, webID)
	if err != nil || got.Seen != shared.RenderVisible || got.ProjectID != (uuid.UUID{}) || got.IssueID != (uuid.UUID{}) {
		t.Fatalf("RenderProject = %+v, %v; want visible data alone", got, err)
	}
	apitest.Load(t).CheckSchema(t, "WebhookProject", got.JSON)
	var keys map[string]any
	if err := json.Unmarshal(got.JSON, &keys); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"member_role", "sort_order", "cover_image_url", "cover_image_url_expires_at"} {
		if _, ok := keys[k]; ok {
			t.Errorf("data has %q: %s", k, got.JSON)
		}
	}
	if strings.Contains(string(got.JSON), "X-Amz-Signature") || keys["cover_image_asset_id"] != cover.String() || keys["id"] != webID.String() {
		t.Errorf("data %s; want its cover by its asset %s alone, no signed address", got.JSON, cover)
	}
	if want := []string{"Project " + reader.String() + " " + webID.String()}; !reflect.DeepEqual(f.calls, want) {
		t.Errorf("calls = %q; want %q", f.calls, want)
	}
}

// A gone project has no data and no facts: its data is its id alone, which the webhook's domain composes; a hidden
// one has nothing; an error is the render's error (M8 P2c spec 2.9), and goes with whether he was judged to read the
// project before it.
func TestAGoneOrHiddenProjectRenderHasNoData(t *testing.T) {
	for _, c := range []struct {
		f    *fakeWebhookRender
		want shared.Rendering
	}{
		{&fakeWebhookRender{project: app.RenderedProject{Seen: shared.RenderGone}}, shared.Rendering{Seen: shared.RenderGone}},
		{&fakeWebhookRender{}, shared.Rendering{}},
		{&fakeWebhookRender{err: errors.New("connection reset")}, shared.Rendering{}},
		{&fakeWebhookRender{project: app.RenderedProject{Seen: shared.RenderVisible}, err: errors.New("connection reset")},
			shared.Rendering{Seen: shared.RenderVisible}},
	} {
		got, err := httpadapter.NewWebhookRenderer(c.f).RenderProject(context.Background(), uuid.NewV7(), webID)
		if !errors.Is(err, c.f.err) || !reflect.DeepEqual(got, c.want) {
			t.Errorf("RenderProject = %+v, %v; want %+v, %v", got, err, c.want, c.f.err)
		}
	}
}
