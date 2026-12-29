package httpadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// fakeWebhookRender is app.WebhookRender: it records the reader and the id of each call and answers cycle, module
// and err.
type fakeWebhookRender struct {
	calls  []string
	cycle  app.RenderedCycle
	module app.RenderedModule
	err    error
}

func (f *fakeWebhookRender) Cycle(_ context.Context, reader, id uuid.UUID) (app.RenderedCycle, error) {
	f.calls = append(f.calls, "Cycle "+reader.String()+" "+id.String())
	return f.cycle, f.err
}

func (f *fakeWebhookRender) Module(_ context.Context, reader, id uuid.UUID) (app.RenderedModule, error) {
	f.calls = append(f.calls, "Module "+reader.String()+" "+id.String())
	return f.module, f.err
}

// A visible cycle's data is Cycle and a visible module's Module, as the read API answers them (M8 P2c spec 2.9, M8
// design 3.2): nothing of the reader's is in them, not a list's counts of the work items he sees.
func TestAVisiblePlanningRenderIsItsContractShape(t *testing.T) {
	contract := apitest.Load(t)
	at := time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)
	start, by, reader := shared.DateOf(at), uuid.NewV7(), uuid.NewV7()
	c := domain.ReadCycle{Cycle: domain.Cycle{ID: uuid.NewV7(), ProjectID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), Name: "Sprint",
		Dates: domain.Dates{Start: &start, End: &start}, OwnedByID: &by, SortOrder: 65535, CreatedAt: at, UpdatedAt: at, CreatedByID: &by},
		Status: domain.StatusCurrent}
	m := domain.Module{ID: uuid.NewV7(), ProjectID: c.ProjectID, WorkspaceID: c.WorkspaceID, Name: "Auth", Status: domain.ModulePlanned, LeadID: &by,
		MemberIDs: []uuid.UUID{by}, SortOrder: 65535, CreatedAt: at, UpdatedAt: at, CreatedByID: &by}
	f := &fakeWebhookRender{cycle: app.RenderedCycle{Seen: shared.RenderVisible, Cycle: c}, module: app.RenderedModule{Seen: shared.RenderVisible, Module: m}}
	renderer := httpadapter.NewWebhookRenderer(f)
	for _, r := range []struct {
		schema string
		render func(context.Context, uuid.UUID, uuid.UUID) (shared.Rendering, error)
		id     uuid.UUID
	}{{"Cycle", renderer.RenderCycle, c.ID}, {"Module", renderer.RenderModule, m.ID}} {
		got, err := r.render(context.Background(), reader, r.id)
		if err != nil || got.Seen != shared.RenderVisible || got.ProjectID != (uuid.UUID{}) || got.IssueID != (uuid.UUID{}) {
			t.Fatalf("%s = %+v, %v; want visible data alone", r.schema, got, err)
		}
		contract.CheckSchema(t, r.schema, got.JSON)
		var keys map[string]any
		if err := json.Unmarshal(got.JSON, &keys); err != nil {
			t.Fatal(err)
		}
		for _, k := range []string{"total_issues", "completed_issues", "assignee_ids", "progress_snapshot"} {
			if _, ok := keys[k]; ok {
				t.Errorf("%s data has %q, counted for the reader: %s", r.schema, k, got.JSON)
			}
		}
		if keys["id"] != r.id.String() {
			t.Errorf("%s data %s; want id %s", r.schema, got.JSON, r.id)
		}
	}
	if want := []string{"Cycle " + reader.String() + " " + c.ID.String(), "Module " + reader.String() + " " + m.ID.String()}; !reflect.DeepEqual(f.calls, want) {
		t.Errorf("calls = %q; want %q", f.calls, want)
	}
}

// A gone cycle or module has no data, only its project; a hidden one has nothing; an error is the render's error
// (M8 P2c spec 2.9), and goes with whether he was judged to read the resource before it.
func TestAGoneOrHiddenPlanningRenderHasNoData(t *testing.T) {
	project, reader, id := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	gone := &fakeWebhookRender{cycle: app.RenderedCycle{Seen: shared.RenderGone, ProjectID: project},
		module: app.RenderedModule{Seen: shared.RenderGone, ProjectID: project}}
	reset := errors.New("connection reset")
	judged := &fakeWebhookRender{cycle: app.RenderedCycle{Seen: shared.RenderVisible}, module: app.RenderedModule{Seen: shared.RenderVisible}, err: reset}
	for _, f := range []*fakeWebhookRender{gone, {}, {err: reset}, judged} {
		t.Run(fmt.Sprintf("gone %t, judged %t, err %v", f == gone, f == judged, f.err), func(t *testing.T) {
			want := shared.Rendering{}
			switch f {
			case gone:
				want = shared.Rendering{Seen: shared.RenderGone, ProjectID: project}
			case judged:
				want.Seen = shared.RenderVisible
			}
			renderer := httpadapter.NewWebhookRenderer(f)
			for name, render := range map[string]func(context.Context, uuid.UUID, uuid.UUID) (shared.Rendering, error){
				"cycle": renderer.RenderCycle, "module": renderer.RenderModule,
			} {
				got, err := render(context.Background(), reader, id)
				if !errors.Is(err, f.err) || !reflect.DeepEqual(got, want) {
					t.Errorf("%s = %+v, %v; want %+v, %v", name, got, err, want, f.err)
				}
			}
		})
	}
}
