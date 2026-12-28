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
// latest last; it has no activity to merge a change into.
type fakeVersions struct {
	log      *callLog
	versions []domain.DescriptionVersion
}

// InsertDescriptionVersion refuses a second row of an id, as the primary key does.
func (f *fakeVersions) InsertDescriptionVersion(_ context.Context, v domain.DescriptionVersion) error {
	if slices.ContainsFunc(f.versions, func(kept domain.DescriptionVersion) bool { return kept.ID == v.ID }) {
		return fmt.Errorf("InsertDescriptionVersion: a second version %s", v.ID)
	}
	f.versions = append(f.versions, v)
	if f.log.fail == "InsertDescriptionVersion" {
		return errDisk
	}
	return nil
}

// UpdateDescriptionVersion changes the latest version, the one a change is merged into; any other is an error.
func (f *fakeVersions) UpdateDescriptionVersion(_ context.Context, v domain.DescriptionVersion) error {
	if n := len(f.versions); n == 0 || f.versions[n-1].ID != v.ID {
		return fmt.Errorf("UpdateDescriptionVersion: %s is not the latest version", v.ID)
	}
	f.versions[len(f.versions)-1] = v
	return nil
}

func (f *fakeVersions) LatestDescriptionVersion(_ context.Context, _ uuid.UUID) (domain.DescriptionVersion, bool, error) {
	if len(f.versions) == 0 {
		return domain.DescriptionVersion{}, false, nil
	}
	return f.versions[len(f.versions)-1], true, nil
}
func (f *fakeVersions) LatestActivity(_ context.Context, _ uuid.UUID) (app.ActivityRecord, bool, error) {
	return app.ActivityRecord{}, false, nil
}
func (f *fakeVersions) MergeDescriptionActivity(_ context.Context, _ app.DescriptionActivityMerge) error {
	return nil
}
