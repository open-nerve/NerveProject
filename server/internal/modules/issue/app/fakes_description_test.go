package app_test

import (
	"context"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// descriptionSanitizer is a pure port fake; real HTML behavior is tested through HTTP.
type descriptionSanitizer struct{}

func (descriptionSanitizer) Clean(input string) domain.RichText {
	if input == "" {
		input = "<p></p>"
	}
	text := strings.TrimSpace(regexp.MustCompile(`<[^>]*>`).ReplaceAllString(input, ""))
	return domain.RichText{HTML: input, Text: text}
}
func (f *fakeIssues) MentionIDs(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error) {
	if err := f.log.add(ctx, "MentionIDs", id); err != nil {
		return nil, err
	}
	return f.mentions, nil
}
func (f *fakeIssues) InsertMentions(ctx context.Context, r app.LinkRows) error {
	ids, err := f.link(ctx, "InsertMentions", r)
	if err == nil {
		f.mentions = append(f.mentions, ids...)
	}
	return err
}
func (f *fakeIssues) RemoveMentions(ctx context.Context, r app.UnlinkRows) error {
	ids, err := f.unlink(ctx, "RemoveMentions", r, f.mentions)
	if err == nil {
		f.mentions = ids
	}
	return err
}

// fakeVersions is the store of the work item's description versions, the
// latest last, and of its latest activity, nil for none, the one a change is
// merged into.
type fakeVersions struct {
	log      *callLog
	versions []domain.DescriptionVersion
	latest   *app.ActivityRecord
}

// InsertDescriptionVersion refuses a second row of an id, as the primary key does.
func (f *fakeVersions) InsertDescriptionVersion(ctx context.Context, v domain.DescriptionVersion) error {
	failed := f.log.add(ctx, "InsertDescriptionVersion", v.IssueID)
	if slices.ContainsFunc(f.versions, func(kept domain.DescriptionVersion) bool { return kept.ID == v.ID }) {
		return fmt.Errorf("InsertDescriptionVersion: a second version %s", v.ID)
	}
	f.versions = append(f.versions, v)
	return failed
}

// UpdateDescriptionVersion changes the latest version, the one a change is merged into; any other is an error.
func (f *fakeVersions) UpdateDescriptionVersion(ctx context.Context, v domain.DescriptionVersion) error {
	if err := f.log.add(ctx, "UpdateDescriptionVersion", v.ID); err != nil {
		return err
	}
	if n := len(f.versions); n == 0 || f.versions[n-1].ID != v.ID {
		return fmt.Errorf("UpdateDescriptionVersion: %s is not the latest version", v.ID)
	}
	f.versions[len(f.versions)-1] = v
	return nil
}

func (f *fakeVersions) LatestDescriptionVersion(ctx context.Context, issue uuid.UUID) (domain.DescriptionVersion, bool, error) {
	if err := f.log.add(ctx, "LatestDescriptionVersion", issue); err != nil || len(f.versions) == 0 {
		return domain.DescriptionVersion{}, false, err
	}
	return f.versions[len(f.versions)-1], true, nil
}
func (f *fakeVersions) LatestActivity(ctx context.Context, issue uuid.UUID) (app.ActivityRecord, bool, error) {
	if err := f.log.add(ctx, "LatestActivity", issue); err != nil || f.latest == nil {
		return app.ActivityRecord{}, false, err
	}
	return *f.latest, true, nil
}
func (f *fakeVersions) MergeDescriptionActivity(ctx context.Context, m app.DescriptionActivityMerge) error {
	return f.log.add(ctx, "MergeDescriptionActivity", m.ID)
}
