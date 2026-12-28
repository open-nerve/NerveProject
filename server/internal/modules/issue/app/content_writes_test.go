package app_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/content"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// loggedContent is the module that owns the images a content shows: it logs
// what it is asked to lock, to bind and to move, and gives the write its
// moment, at, when it locks.
type loggedContent struct {
	log *callLog
	at  time.Time
}

func (f loggedContent) LockContent(ctx context.Context, q app.ContentBindRequest) (time.Time, error) {
	return f.at, f.log.add(ctx, "LockContent", q.Host.IssueID, q.ImageIDs)
}

func (f loggedContent) BindContent(ctx context.Context, q app.ContentBindRequest, at time.Time) error {
	return f.log.add(ctx, "BindContent", q.Host.IssueID, q.ImageIDs, f.moment(at))
}

func (f loggedContent) LockDraftAssets(ctx context.Context, q app.DraftAssetRequest) (time.Time, error) {
	return f.at, f.log.add(ctx, "LockDraftAssets", q.DraftID, q.ImageIDs)
}

func (f loggedContent) MoveDraftAssets(ctx context.Context, q app.DraftAssetRequest, issue uuid.UUID, at time.Time) error {
	return f.log.add(ctx, "MoveDraftAssets", q.DraftID, q.ImageIDs, "to", issue, f.moment(at))
}

// moment says whether at is the one the lock gave.
func (f loggedContent) moment(at time.Time) string {
	if at.Equal(f.at) {
		return "at the lock's moment"
	}
	return "at another moment"
}

// showing is an image as the editor writes it.
func showing(image uuid.UUID) string {
	return `<image-component src="` + image.String() + `"></image-component>`
}

// contentCreate and contentUpdate are mentionCreate and mentionUpdate with
// images, which c locks and binds.
func contentCreate(w *world, c loggedContent) *app.CreateIssue {
	return app.NewCreateIssue(app.CreateIssueDeps{Locks: w.locks, Creation: contentCreation(w, c)})
}

func contentCreation(w *world, c loggedContent) *app.IssueCreation {
	return app.NewIssueCreation(app.IssueCreationDeps{Attachments: noIssueAttachments{}, Events: discardEvents{}, Issues: w.issues, Sequences: w.project,
		States: w.project, Labels: w.project, Members: w.project, Profiles: w.profiles, Clock: w.log.clock(), Sanitizer: content.NewSanitizer(),
		ContentBindings: c})
}

func contentUpdate(w *world, c loggedContent) *app.UpdateIssue {
	return app.NewUpdateIssue(app.UpdateIssueDeps{Locks: w.locks, Clock: w.log.clock(), Update: app.NewIssueUpdate(app.IssueUpdateDeps{
		Events: discardEvents{}, Answers: w.answers, Issues: w.issues, States: w.project, Labels: w.project, Members: w.project, Profiles: w.profiles,
		Sanitizer: content.NewSanitizer(), ContentBindings: c})})
}

// A creation whose description shows an image and mentions a member locks the
// image after the project, whose lock gives the moment of every row in the
// clock's stead, writes the mention with the other rows, and binds the image
// once the work item is there to bind it to.
func TestACreationWritesWhatItsDescriptionNames(t *testing.T) {
	_, w := newCreate()
	w.project.mentionVisibility = []app.MemberVisibility{{ID: bob, Role: shared.RoleMember}}
	image, at := uuid.NewV7(), clockNow.Add(time.Hour)
	html := "<p>Fix</p>" + mentioning(bob) + showing(image)
	got, err := contentCreate(w, loggedContent{w.log, at}).Execute(as(alice), web, domain.NewIssue{Name: "Fix", DescriptionHTML: &html})
	if err != nil {
		t.Fatal(err)
	}
	if !got.CreatedAt.Equal(at) {
		t.Errorf("created at %v; want the image's lock's moment, %v", got.CreatedAt, at)
	}
	sharedtest.WantWrites(t, w.log.calls, "Begin", line("Lock", web), "Next", line("LockContent", got.ID, []uuid.UUID{image}), "InsertIssue",
		line("InsertSubscribers", sorted([]uuid.UUID{alice, bob})), line("InsertMentions", []uuid.UUID{bob}), "InsertActivities",
		line("InsertDescriptionVersion", got.ID), line("GetIssue", got.ID), line("BindContent", got.ID, []uuid.UUID{image}, "at the lock's moment"))
}

// So does an update whose new description shows an image, mentions one member
// and no longer another: the old mention's row removed, the new one's written.
// One that leaves the description as it is binds the image still, which an old
// body may show unbound, and writes nothing else.
func TestAnUpdateWritesWhatItsDescriptionNames(t *testing.T) {
	image, at := uuid.NewV7(), clockNow.Add(time.Hour)
	html := "<p>Fix</p>" + mentioning(bob) + showing(image)
	for _, tt := range []struct {
		name   string
		stored string
		steps  func(id uuid.UUID) []string // between the image's lock and its binding
	}{
		{"changed", "<p>Before</p>", func(id uuid.UUID) []string {
			return []string{line("UpdateIssue", id), line("InsertSubscribers", []uuid.UUID{bob}), line("RemoveMentions", []uuid.UUID{carol}),
				line("InsertMentions", []uuid.UUID{bob}), line("LatestActivity", id), line("InsertActivities", 1),
				line("LatestDescriptionVersion", id), line("InsertDescriptionVersion", id)}
		}},
		{"as it was", html, func(uuid.UUID) []string { return nil }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			_, w, id := newUpdate()
			w.project.mentionVisibility = []app.MemberVisibility{{ID: bob, Role: shared.RoleMember}}
			w.issues.mentions, w.issues.issue.DescriptionHTML = []uuid.UUID{carol}, tt.stored
			if _, err := contentUpdate(w, loggedContent{w.log, at}).Execute(as(alice), id, domain.IssuePatch{DescriptionHTML: &html}); err != nil {
				t.Fatal(err)
			}
			steps := append([]string{"Begin", line("Lock", web), line("LockContent", id, []uuid.UUID{image})}, tt.steps(id)...)
			sharedtest.WantWrites(t, w.log.calls, append(steps, line("BindContent", id, []uuid.UUID{image}, "at the lock's moment"))...)
		})
	}
}

// A comment saved as it was binds the image it shows, which an old body may
// show unbound, and writes nothing else.
func TestACommentSavedAsItWasBindsItsImages(t *testing.T) {
	_, _, w, f := newCommentWrites()
	image, at := uuid.NewV7(), clockNow.Add(time.Hour)
	f.current.HTML = "<p>Before</p>" + showing(image)
	update := app.NewUpdateIssueComment(app.UpdateIssueCommentDeps{ContentBindings: loggedContent{w.log, at}, Events: discardEvents{}, Locks: w.locks,
		Comments: f, Members: w.project, Sanitizer: content.NewSanitizer(), Clock: w.log.clock()})
	if _, err := update.Execute(as(alice), f.current.ID, f.current.HTML); err != nil {
		t.Fatal(err)
	}
	id, images := f.current.IssueID, []uuid.UUID{image}
	sharedtest.WantWrites(t, w.log.calls, "Begin", line("Lock", web), line("LockContent", id, images), line("BindContent", id, images, "at the lock's moment"))
}

// A save soon after the caller's own last one, nothing having happened to the
// work item in between, changes that save's version and moves its row of
// activity, in the save's own transaction, and adds no other.
func TestASaveOnTopOfTheCallersLastAddsNoRows(t *testing.T) {
	update, w, id := newUpdate()
	version, activity := uuid.NewV7(), uuid.NewV7()
	w.issues.versions = []domain.DescriptionVersion{{ID: version, OwnedByID: alice, LastSavedAt: clockNow.Add(-time.Minute)}}
	w.issues.latest = &app.ActivityRecord{ID: activity, ActorID: &alice, Activity: domain.DescriptionActivity()}
	if _, err := update.Execute(as(alice), id, domain.IssuePatch{DescriptionHTML: name("<p>After</p>")}); err != nil {
		t.Fatal(err)
	}
	sharedtest.WantWrites(t, w.log.calls, "Begin", line("Lock", web), line("MentionIDs", id), "Now", line("UpdateIssue", id), line("LatestActivity", id),
		line("MergeDescriptionActivity", activity), line("LatestDescriptionVersion", id), line("UpdateDescriptionVersion", version))
}

// A change of the name, the description and the priority at once writes a row
// of activity for each, in that order: the description's, which a later save
// may move on, stands on its own between the others.
func TestAnUpdateOfTheNameAndTheDescriptionWritesBothActivities(t *testing.T) {
	update, w, id := newUpdate()
	low := domain.PriorityLow
	if _, err := update.Execute(as(alice), id, domain.IssuePatch{Name: name("Mend"), DescriptionHTML: name("<p>After</p>"), Priority: &low}); err != nil {
		t.Fatal(err)
	}
	sharedtest.WantWrites(t, w.log.calls, "Now", line("UpdateIssue", id), line("InsertActivities", 1), line("InsertActivities", 1), line("InsertActivities", 1),
		line("InsertDescriptionVersion", id))
	rows := domain.UpdateActivity(domain.Update{Name: &domain.Changed[string]{Old: "Fix", New: "Mend"}})
	rows = append(rows, domain.DescriptionActivity())
	rows = append(rows, domain.UpdateActivity(domain.Update{Priority: &domain.Changed[domain.Priority]{Old: domain.PriorityHigh, New: low}})...)
	var want []app.ActivityRow
	for _, a := range rows {
		want = append(want, app.ActivityRow{IssueID: id, ProjectID: web, Activity: a})
	}
	wantActivityRows(t, w, want)
}

// decodedDraft is the decoder of a draft's payload, of its description alone.
type decodedDraft struct{}

func (decodedDraft) DecodeCreatePayload(raw []byte) (domain.NewIssue, error) {
	var in struct {
		HTML string `json:"description_html"`
	}
	err := json.Unmarshal(raw, &in)
	return domain.NewIssue{Name: "Fix", DescriptionHTML: &in.HTML}, err
}

// A draft's writes take the images it shows with it: they are locked after
// every row the draft's own locks take, that lock giving the moment, and moved
// once the row is written; a publication moves them to the work item, then
// deletes the draft, both before it answers the work item.
func TestADraftsWritesMoveItsImages(t *testing.T) {
	image, at := uuid.NewV7(), clockNow.Add(time.Hour)
	payload, err := json.Marshal(map[string]string{"description_html": showing(image)})
	if err != nil {
		t.Fatal(err)
	}
	newWorld := func() (*draftWorld, *world, loggedContent) {
		_, w := newCreate()
		d := newDraftWorld()
		d.log, d.auth, d.p.fakeProject, d.w.log, d.s.log, d.s.row.Payload = w.log, w.auth, w.project, w.log, w.log, payload
		return d, w, loggedContent{w.log, at}
	}
	images := []uuid.UUID{image}
	t.Run("created", func(t *testing.T) {
		d, w, c := newWorld()
		got, err := app.NewCreateDraft(app.CreateDraftDeps{Locks: d.locks(), Workspaces: d.w, Drafts: d.s, Sanitizer: content.NewSanitizer(), Transfer: c,
			Clock: w.log.clock()}).Execute(as(alice), "acme", domain.NewDraft{ProjectID: &web, Payload: payload})
		if err != nil || !got.CreatedAt.Equal(at) {
			t.Fatalf("Execute() = %+v, %v; want a draft of the lock's moment", got, err)
		}
		sharedtest.WantWrites(t, w.log.calls, "Begin", "ShareMany", line("LockDraftAssets", got.ID, images), "InsertDraft",
			line("MoveDraftAssets", got.ID, images, "to", uuid.Nil(), "at the lock's moment"))
	})
	t.Run("changed", func(t *testing.T) {
		d, w, c := newWorld()
		id := d.s.row.ID
		if _, err := app.NewUpdateDraft(app.UpdateDraftDeps{Locks: d.locks(), Drafts: d.s, Sanitizer: content.NewSanitizer(), Transfer: c}).
			Execute(as(alice), id, domain.DraftPatch{SetPayload: true, Payload: payload}); err != nil {
			t.Fatal(err)
		}
		sharedtest.WantWrites(t, w.log.calls, "Begin", line("LockDraft", id), line("LockDraftAssets", id, images), "UpdateDraft",
			line("MoveDraftAssets", id, images, "to", uuid.Nil(), "at the lock's moment"))
	})
	t.Run("published", func(t *testing.T) {
		d, w, c := newWorld()
		w.issues.subscribers = []uuid.UUID{alice} // so that the answer's read of them is logged
		id := d.s.row.ID
		got, err := app.NewPublishDraft(app.PublishDraftDeps{Locks: d.locks(), Decoder: decodedDraft{}, Creation: contentCreation(w, c), Drafts: d.s, Transfer: c}).
			Execute(as(alice), id)
		if err != nil {
			t.Fatal(err)
		}
		sharedtest.WantWrites(t, w.log.calls, "Begin", line("LockDraft", id), "Next", line("LockDraftAssets", id, images), "InsertIssue", "InsertSubscribers",
			"InsertActivities", line("InsertDescriptionVersion", got.ID), line("GetIssue", got.ID),
			line("MoveDraftAssets", id, images, "to", got.ID, "at the lock's moment"), "DeleteDraft", line("IsSubscribed", got.ID, alice))
	})
}
