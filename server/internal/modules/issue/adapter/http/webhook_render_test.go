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

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// fakeWebhookRender is app.WebhookRender: it records the reader and the id of each call and answers issue, comment
// and err.
type fakeWebhookRender struct {
	calls   []string
	issue   app.RenderedIssue
	comment app.RenderedComment
	err     error
}

func (f *fakeWebhookRender) Issue(_ context.Context, reader, id uuid.UUID) (app.RenderedIssue, error) {
	f.calls = append(f.calls, "Issue "+reader.String()+" "+id.String())
	return f.issue, f.err
}

func (f *fakeWebhookRender) Comment(_ context.Context, reader, id uuid.UUID) (app.RenderedComment, error) {
	f.calls = append(f.calls, "Comment "+reader.String()+" "+id.String())
	return f.comment, f.err
}

// renderedKeys are the keys of the JSON object data.
func renderedKeys(t *testing.T, data []byte) map[string]any {
	t.Helper()
	var keys map[string]any
	if err := json.Unmarshal(data, &keys); err != nil {
		t.Fatalf("data %s: %v", data, err)
	}
	return keys
}

// A visible work item's data is WebhookIssue (M8 P2c spec 2.9, M8 design 3.2): its detail without is_subscribed and
// sub_issues_count, which are the reader's, even when the work item read carries them; its parent and the work item
// its intake row duplicates by their stored ids. A visible comment's is IssueComment, as a page of comments shows it.
func TestAVisibleRenderIsItsContractShape(t *testing.T) {
	contract := apitest.Load(t)
	at := time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)
	parent, twin, by := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	start := shared.DateOf(at)
	item := domain.Issue{IssueSummary: domain.IssueSummary{ID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), ProjectID: uuid.NewV7(), SequenceID: 7, Name: "Ship it", StateID: uuid.NewV7(), Priority: domain.PriorityHigh, StartDate: &start, ParentID: &parent, SortOrder: 65535, AssigneeIDs: []uuid.UUID{by}, CreatedByID: &by, UpdatedByID: &by, CreatedAt: at, UpdatedAt: at, SubIssuesCount: 4, LinkCount: 2, AttachmentCount: 3}, DescriptionHTML: "<p>now</p>", Subscribed: true, Intake: &domain.IntakeFacts{Status: domain.IntakeDuplicate, DuplicateToID: &twin}}
	f := &fakeWebhookRender{issue: app.RenderedIssue{Seen: shared.RenderVisible, Issue: item}}
	reader := uuid.NewV7()
	got, err := httpadapter.NewWebhookRenderer(f).RenderIssue(context.Background(), reader, item.ID)
	if err != nil || got.Seen != shared.RenderVisible || got.ProjectID != (uuid.UUID{}) || got.IssueID != (uuid.UUID{}) {
		t.Fatalf("RenderIssue = %+v, %v; want visible data alone", got, err)
	}
	contract.CheckSchema(t, "WebhookIssue", got.JSON)
	keys := renderedKeys(t, got.JSON)
	for _, k := range []string{"is_subscribed", "sub_issues_count"} {
		if _, ok := keys[k]; ok {
			t.Errorf("data has %q, the reader's: %s", k, got.JSON)
		}
	}
	intake, _ := keys["intake"].(map[string]any)
	if keys["parent_id"] != parent.String() || intake["duplicate_to_id"] != twin.String() || keys["attachment_count"] != 3.0 {
		t.Errorf("data %s; want the stored parent %s, duplicate %s and 3 attachments", got.JSON, parent, twin)
	}
	if want := []string{"Issue " + reader.String() + " " + item.ID.String()}; !reflect.DeepEqual(f.calls, want) {
		t.Errorf("calls = %q; want %q", f.calls, want)
	}
	comment := domain.Comment{ID: uuid.NewV7(), IssueID: item.ID, ActorID: by, HTML: "<p>hi</p>", CreatedAt: at, UpdatedAt: at,
		Reactions: []domain.CommentReaction{{ID: uuid.NewV7(), ActorID: reader, Reaction: "👍", CreatedAt: at}}}
	f.comment = app.RenderedComment{Seen: shared.RenderVisible, Comment: comment}
	got, err = httpadapter.NewWebhookRenderer(f).RenderComment(context.Background(), reader, comment.ID)
	if err != nil || got.Seen != shared.RenderVisible || got.ProjectID != (uuid.UUID{}) || got.IssueID != (uuid.UUID{}) {
		t.Fatalf("RenderComment = %+v, %v; want visible data alone", got, err)
	}
	contract.CheckSchema(t, "IssueComment", got.JSON)
	if keys := renderedKeys(t, got.JSON); keys["comment_html"] != "<p>hi</p>" || len(keys["reactions"].([]any)) != 1 {
		t.Errorf("data %s; want the comment with its reaction", got.JSON)
	}
}

// A gone resource has no data, only the facts the webhook's domain composes it of: the project, and a comment's work
// item; a hidden one has nothing; an error is the render's error (M8 P2c spec 2.9), and goes with whether he was
// judged to read the resource before it.
func TestAGoneOrHiddenRenderHasNoData(t *testing.T) {
	project, item, reader := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	renderer := func(f *fakeWebhookRender) httpadapter.WebhookRenderer { return httpadapter.NewWebhookRenderer(f) }
	got, err := renderer(&fakeWebhookRender{issue: app.RenderedIssue{Seen: shared.RenderGone, ProjectID: project}}).RenderIssue(context.Background(), reader, item)
	if want := (shared.Rendering{Seen: shared.RenderGone, ProjectID: project}); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("gone work item = %+v, %v; want %+v", got, err, want)
	}
	got, err = renderer(&fakeWebhookRender{comment: app.RenderedComment{Seen: shared.RenderGone, ProjectID: project, IssueID: item}}).
		RenderComment(context.Background(), reader, uuid.NewV7())
	if want := (shared.Rendering{Seen: shared.RenderGone, ProjectID: project, IssueID: item}); err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("gone comment = %+v, %v; want %+v", got, err, want)
	}
	judged := &fakeWebhookRender{issue: app.RenderedIssue{Seen: shared.RenderVisible}, comment: app.RenderedComment{Seen: shared.RenderVisible}, err: errGone}
	for _, f := range []*fakeWebhookRender{{}, {err: errGone}, judged} {
		t.Run(fmt.Sprintf("judged %t, err %v", f == judged, f.err), func(t *testing.T) {
			var want shared.Rendering
			if f == judged {
				want.Seen = shared.RenderVisible
			}
			for name, render := range map[string]func(context.Context, uuid.UUID, uuid.UUID) (shared.Rendering, error){
				"work item": renderer(f).RenderIssue, "comment": renderer(f).RenderComment,
			} {
				got, err := render(context.Background(), reader, item)
				if !errors.Is(err, f.err) || !reflect.DeepEqual(got, want) {
					t.Errorf("%s = %+v, %v; want %+v, %v", name, got, err, want, f.err)
				}
			}
		})
	}
}
