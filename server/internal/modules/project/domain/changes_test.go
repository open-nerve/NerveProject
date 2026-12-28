package domain_test

import (
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func ptr[T any](v T) *T { return &v }

// changesText is changes as "field old→new", a value or an id its text, none <nil>, to read a failure by.
func changesText(changes []shared.Change) string {
	text := func(v any) string {
		switch v := v.(type) {
		case *string:
			if v != nil {
				return fmt.Sprintf("%q", *v)
			}
		case *uuid.UUID:
			if v != nil {
				return v.String()
			}
		}
		return "<nil>"
	}
	var parts []string
	for _, c := range changes {
		parts = append(parts, fmt.Sprintf("%s %s→%s id %s→%s", c.Field, text(c.Old), text(c.New), text(c.OldID), text(c.NewID)))
	}
	return "[" + strings.Join(parts, "; ") + "]"
}

// A project's change is one change for each of the sixteen fields a patch writes that it changes, by its key in the
// project's read shape and in that order — name, description, identifier, network, project_lead_id,
// default_assignee_id, cycle_view, module_view, issue_views_view, intake_view, guest_view_all_features, archive_in,
// logo_props, timezone, cover_image_asset_id, cover_builtin_id — with its values as stored: a text as it is, empty
// too; the network and archive_in in decimal; a switch true or false; logo_props its JSON; the built-in cover nil for
// none. The lead, the default assignee and the uploaded cover, an account or an asset, are given by their ids alone,
// nil for none. A change of nothing is none; the project's other columns and the caller's view of it are no field of
// a change (M8 P2a spec 2.2, 2.6, R5).
func TestProjectChanges(t *testing.T) {
	lead, assignee, other, cover := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	emoji := shared.LogoProps{InUse: ptr(shared.LogoInUseEmoji), Emoji: &shared.LogoEmoji{Value: ptr("128640")}}
	before := domain.Project{ID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), Name: "Web", Identifier: "WEB", Network: domain.NetworkPublic,
		LeadID: &lead, CycleView: true, LogoProps: emoji, Timezone: "UTC", CoverBuiltinID: ptr("cover-01")}
	at := time.Date(2026, 11, 7, 12, 0, 0, 0, time.UTC)
	for _, tt := range []struct {
		name   string
		change func(p *domain.Project)
		want   []shared.Change
	}{
		{"nothing", func(*domain.Project) {}, nil},
		{"its name", func(p *domain.Project) { p.Name = "Site" }, []shared.Change{{Field: "name", Old: ptr("Web"), New: ptr("Site")}}},
		{"its description", func(p *domain.Project) { p.Description = "The app" },
			[]shared.Change{{Field: "description", Old: ptr(""), New: ptr("The app")}}},
		{"its identifier", func(p *domain.Project) { p.Identifier = "SITE" }, []shared.Change{{Field: "identifier", Old: ptr("WEB"), New: ptr("SITE")}}},
		{"its network", func(p *domain.Project) { p.Network = domain.NetworkPrivate }, []shared.Change{{Field: "network", Old: ptr("2"), New: ptr("0")}}},
		{"its lead", func(p *domain.Project) { p.LeadID = &other }, []shared.Change{{Field: "project_lead_id", OldID: &lead, NewID: &other}}},
		{"its lead cleared", func(p *domain.Project) { p.LeadID = nil }, []shared.Change{{Field: "project_lead_id", OldID: &lead}}},
		{"its lead the same account", func(p *domain.Project) { p.LeadID = ptr(lead) }, nil},
		{"its default assignee", func(p *domain.Project) { p.DefaultAssigneeID = &assignee },
			[]shared.Change{{Field: "default_assignee_id", NewID: &assignee}}},
		{"its cycles off", func(p *domain.Project) { p.CycleView = false }, []shared.Change{{Field: "cycle_view", Old: ptr("true"), New: ptr("false")}}},
		{"its modules on", func(p *domain.Project) { p.ModuleView = true }, []shared.Change{{Field: "module_view", Old: ptr("false"), New: ptr("true")}}},
		{"its views on", func(p *domain.Project) { p.IssueViewsView = true },
			[]shared.Change{{Field: "issue_views_view", Old: ptr("false"), New: ptr("true")}}},
		{"its intake on", func(p *domain.Project) { p.IntakeView = true }, []shared.Change{{Field: "intake_view", Old: ptr("false"), New: ptr("true")}}},
		{"its guests see all", func(p *domain.Project) { p.GuestViewAllFeatures = true },
			[]shared.Change{{Field: "guest_view_all_features", Old: ptr("false"), New: ptr("true")}}},
		{"its archive_in", func(p *domain.Project) { p.ArchiveIn = 12 }, []shared.Change{{Field: "archive_in", Old: ptr("0"), New: ptr("12")}}},
		{"its logo", func(p *domain.Project) {
			p.LogoProps = shared.LogoProps{InUse: ptr(shared.LogoInUseIcon), Icon: &shared.LogoIcon{Name: ptr("home")}}
		},
			[]shared.Change{{Field: "logo_props", Old: ptr(`{"in_use":"emoji","emoji":{"value":"128640"}}`), New: ptr(`{"in_use":"icon","icon":{"name":"home"}}`)}}},
		{"its logo cleared", func(p *domain.Project) { p.LogoProps = shared.LogoProps{} },
			[]shared.Change{{Field: "logo_props", Old: ptr(`{"in_use":"emoji","emoji":{"value":"128640"}}`), New: ptr("{}")}}},
		{"its logo the same", func(p *domain.Project) {
			p.LogoProps = shared.LogoProps{InUse: ptr(shared.LogoInUseEmoji), Emoji: &shared.LogoEmoji{Value: ptr("128640")}}
		}, nil},
		{"its time zone", func(p *domain.Project) { p.Timezone = "Asia/Shanghai" }, []shared.Change{{Field: "timezone", Old: ptr("UTC"), New: ptr("Asia/Shanghai")}}},
		{"an uploaded cover for the built-in", func(p *domain.Project) { p.CoverImageAssetID, p.CoverBuiltinID = &cover, nil },
			[]shared.Change{{Field: "cover_image_asset_id", NewID: &cover}, {Field: "cover_builtin_id", Old: ptr("cover-01")}}},
		{"another built-in cover", func(p *domain.Project) { p.CoverBuiltinID = ptr("cover-29") },
			[]shared.Change{{Field: "cover_builtin_id", Old: ptr("cover-01"), New: ptr("cover-29")}}},
		{"the caller's view and the other columns", func(p *domain.Project) {
			role, order := shared.RoleAdmin, 5.0
			p.MemberRole, p.SortOrder, p.MemberIDs, p.ArchivedAt, p.CreatedAt, p.UpdatedAt = &role, &order, []uuid.UUID{lead}, &at, at, at
			p.CoverImage = &domain.ImageURL{URL: "https://example.com/cover.png"}
		}, nil},
		{"all of them", func(p *domain.Project) {
			p.Name, p.Description, p.Identifier, p.Network, p.LeadID, p.DefaultAssigneeID = "Site", "x", "SITE", domain.NetworkPrivate, nil, &assignee
			p.CycleView, p.ModuleView, p.IssueViewsView, p.IntakeView, p.GuestViewAllFeatures, p.ArchiveIn = false, true, true, true, true, 3
			p.LogoProps, p.Timezone, p.CoverImageAssetID, p.CoverBuiltinID = shared.LogoProps{}, "Europe/Paris", &cover, nil
		}, []shared.Change{{Field: "name", Old: ptr("Web"), New: ptr("Site")}, {Field: "description", Old: ptr(""), New: ptr("x")},
			{Field: "identifier", Old: ptr("WEB"), New: ptr("SITE")}, {Field: "network", Old: ptr("2"), New: ptr("0")},
			{Field: "project_lead_id", OldID: &lead}, {Field: "default_assignee_id", NewID: &assignee},
			{Field: "cycle_view", Old: ptr("true"), New: ptr("false")}, {Field: "module_view", Old: ptr("false"), New: ptr("true")},
			{Field: "issue_views_view", Old: ptr("false"), New: ptr("true")}, {Field: "intake_view", Old: ptr("false"), New: ptr("true")},
			{Field: "guest_view_all_features", Old: ptr("false"), New: ptr("true")}, {Field: "archive_in", Old: ptr("0"), New: ptr("3")},
			{Field: "logo_props", Old: ptr(`{"in_use":"emoji","emoji":{"value":"128640"}}`), New: ptr("{}")},
			{Field: "timezone", Old: ptr("UTC"), New: ptr("Europe/Paris")}, {Field: "cover_image_asset_id", NewID: &cover},
			{Field: "cover_builtin_id", Old: ptr("cover-01")}}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			after := before
			tt.change(&after)
			if got := domain.ProjectChanges(before, after); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("ProjectChanges = %s\nwant %s", changesText(got), changesText(tt.want))
			}
		})
	}
}
