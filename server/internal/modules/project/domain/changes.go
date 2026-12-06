package domain

import (
	"encoding/json"
	"strconv"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ProjectChanges are the changes a change of a project makes of before into
// after (M8 P2a spec 2.2, 2.6): one for each of the sixteen fields a
// ProjectPatch writes that it changes, by the field's key in the project's
// read shape (R5) and in that order — name, description, identifier,
// network, project_lead_id, default_assignee_id, cycle_view, module_view,
// issue_views_view, intake_view, guest_view_all_features, archive_in,
// logo_props, timezone, cover_image_asset_id, cover_builtin_id — with its
// values as stored: a text as it is, empty too; the network and archive_in
// in decimal; a switch true or false; logo_props its JSON; the built-in
// cover nil for none. An account or an asset — the lead, the default
// assignee, the uploaded cover — is given by its ids alone, nil for none.
// The project's other columns and the caller's view of it are no field of a
// change. Nil when it changes none.
func ProjectChanges(before, after Project) []shared.Change {
	changes := textChange(nil, "name", before.Name, after.Name)
	changes = textChange(changes, "description", before.Description, after.Description)
	changes = textChange(changes, "identifier", before.Identifier, after.Identifier)
	changes = textChange(changes, "network", strconv.Itoa(int(before.Network)), strconv.Itoa(int(after.Network)))
	changes = idChange(changes, "project_lead_id", before.LeadID, after.LeadID)
	changes = idChange(changes, "default_assignee_id", before.DefaultAssigneeID, after.DefaultAssigneeID)
	changes = textChange(changes, "cycle_view", strconv.FormatBool(before.CycleView), strconv.FormatBool(after.CycleView))
	changes = textChange(changes, "module_view", strconv.FormatBool(before.ModuleView), strconv.FormatBool(after.ModuleView))
	changes = textChange(changes, "issue_views_view", strconv.FormatBool(before.IssueViewsView), strconv.FormatBool(after.IssueViewsView))
	changes = textChange(changes, "intake_view", strconv.FormatBool(before.IntakeView), strconv.FormatBool(after.IntakeView))
	changes = textChange(changes, "guest_view_all_features", strconv.FormatBool(before.GuestViewAllFeatures),
		strconv.FormatBool(after.GuestViewAllFeatures))
	changes = textChange(changes, "archive_in", strconv.Itoa(before.ArchiveIn), strconv.Itoa(after.ArchiveIn))
	changes = textChange(changes, "logo_props", logoText(before.LogoProps), logoText(after.LogoProps))
	changes = textChange(changes, "timezone", before.Timezone, after.Timezone)
	changes = idChange(changes, "cover_image_asset_id", before.CoverImageAssetID, after.CoverImageAssetID)
	if !same(before.CoverBuiltinID, after.CoverBuiltinID) {
		changes = append(changes, shared.Change{Field: "cover_builtin_id", Old: before.CoverBuiltinID, New: after.CoverBuiltinID})
	}
	return changes
}

// textChange is changes with the change of field from the text from to to,
// each as it is, empty too, when they differ.
func textChange(changes []shared.Change, field, from, to string) []shared.Change {
	if from == to {
		return changes
	}
	return append(changes, shared.Change{Field: field, Old: &from, New: &to})
}

// idChange is changes with the change of field from the account or asset
// from to to, by their ids alone, nil for none, when they differ.
func idChange(changes []shared.Change, field string, from, to *uuid.UUID) []shared.Change {
	if same(from, to) {
		return changes
	}
	return append(changes, shared.Change{Field: field, OldID: from, NewID: to})
}

// same reports whether a and b are both none or the same value.
func same[T comparable](a, b *T) bool {
	return a == nil && b == nil || a != nil && b != nil && *a == *b
}

// logoText is l as JSON, as the project's read shape writes logo_props.
func logoText(l shared.LogoProps) string {
	text, _ := json.Marshal(l) // optional texts alone: cannot fail
	return string(text)
}
