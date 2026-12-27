package domain

import (
	"slices"
	"uuid"
)

// Purpose fixes both the authorized host category and the image requirement.
type Purpose string

const (
	UserAvatar            Purpose = "USER_AVATAR"
	UserCover             Purpose = "USER_COVER"
	WorkspaceLogo         Purpose = "WORKSPACE_LOGO"
	ProjectCover          Purpose = "PROJECT_COVER"
	IssueAttachment       Purpose = "ISSUE_ATTACHMENT"
	IssueDescription      Purpose = "ISSUE_DESCRIPTION"
	CommentDescription    Purpose = "COMMENT_DESCRIPTION"
	CommentAttachment     Purpose = "COMMENT_ATTACHMENT"
	DraftIssueDescription Purpose = "DRAFT_ISSUE_DESCRIPTION"
	DraftIssueAttachment  Purpose = "DRAFT_ISSUE_ATTACHMENT"
)

type ScopeKind string

const (
	ScopeUser       ScopeKind = "user"
	ScopeWorkspace  ScopeKind = "workspace"
	ScopeProject    ScopeKind = "project"
	ScopeNewProject ScopeKind = "new_project"
	ScopeIssue      ScopeKind = "issue"
	ScopeComment    ScopeKind = "comment"
	ScopeNewComment ScopeKind = "new_comment"
	ScopeDraft      ScopeKind = "draft"
)

// Scope names one existing host; user names only the authenticated applicant.
type Scope struct {
	Kind ScopeKind
	ID   uuid.UUID
}

// sharing is who sees a file besides its applicant, by the kind of its host.
type sharing uint8

const (
	// applicantOnly: nobody. A profile image is shown by the host that names
	// it, by a signed address; a file for a host that is yet to be made has no
	// readers, and moves to the host's own kind once it is.
	applicantOnly sharing = iota + 1
	// hostReaders: the host's readers, once the file is bound to it. An
	// attachment is bound as soon as it is published.
	hostReaders
)

// scopeRule is all that the kind of a file's host decides.
type scopeRule struct {
	// images and attachments are the purposes such a host has, by whether the
	// content must be an image.
	images, attachments []Purpose
	// parents are the hosts such a file names, in the order of
	// Placement.Parents: these and no other, but for optional, which it may or
	// may not. The scope's ID is the last one's.
	parents  []ScopeKind
	optional ScopeKind
	sharing  sharing
}

// scopes has one row to every ScopeKind, and every Purpose in one of them at
// least (TestEveryScopeHasItsRow).
var scopes = map[ScopeKind]scopeRule{
	ScopeUser: {
		images:  []Purpose{UserAvatar, UserCover},
		sharing: applicantOnly,
	},
	ScopeWorkspace: {
		images:  []Purpose{WorkspaceLogo},
		parents: []ScopeKind{ScopeWorkspace},
		sharing: applicantOnly,
	},
	ScopeProject: {
		images:  []Purpose{ProjectCover},
		parents: []ScopeKind{ScopeWorkspace, ScopeProject},
		sharing: applicantOnly,
	},
	ScopeNewProject: {
		images:  []Purpose{ProjectCover},
		parents: []ScopeKind{ScopeWorkspace},
		sharing: applicantOnly,
	},
	ScopeIssue: {
		images:      []Purpose{IssueDescription},
		attachments: []Purpose{IssueAttachment},
		parents:     []ScopeKind{ScopeWorkspace, ScopeProject, ScopeIssue},
		sharing:     hostReaders,
	},
	ScopeComment: {
		images:      []Purpose{CommentDescription},
		attachments: []Purpose{CommentAttachment},
		parents:     []ScopeKind{ScopeWorkspace, ScopeProject, ScopeIssue, ScopeComment},
		sharing:     hostReaders,
	},
	ScopeNewComment: {
		images:      []Purpose{CommentDescription},
		attachments: []Purpose{CommentAttachment},
		parents:     []ScopeKind{ScopeWorkspace, ScopeProject, ScopeIssue},
		sharing:     applicantOnly,
	},
	ScopeDraft: {
		images:      []Purpose{DraftIssueDescription},
		attachments: []Purpose{DraftIssueAttachment},
		parents:     []ScopeKind{ScopeWorkspace, ScopeDraft},
		optional:    ScopeProject,
		sharing:     hostReaders,
	},
}

func (r scopeRule) has(p Purpose) bool {
	return slices.Contains(r.images, p) || slices.Contains(r.attachments, p)
}

// Valid is whether some host has files of purpose p.
func (p Purpose) Valid() bool {
	for _, rule := range scopes {
		if rule.has(p) {
			return true
		}
	}
	return false
}

func (p Purpose) ImageRequired() bool {
	for _, rule := range scopes {
		if slices.Contains(rule.images, p) {
			return true
		}
	}
	return false
}

// ValidFor is whether s names a host that has files of purpose p: by an ID,
// unless it is the applicant.
func (s Scope) ValidFor(p Purpose) bool {
	rule := scopes[s.Kind]
	return rule.has(p) && (len(rule.parents) == 0) == (s.ID == uuid.Nil())
}

// Placement contains owner-resolved parents, never independently trusted client IDs.
type Placement struct {
	Scope                                                       Scope
	UserID, WorkspaceID, ProjectID, IssueID, CommentID, DraftID uuid.UUID
}

// Parents are the hosts p names, the outer ones first.
func (p Placement) Parents() []ParentKey {
	return slices.DeleteFunc([]ParentKey{
		{ScopeWorkspace, p.WorkspaceID}, {ScopeProject, p.ProjectID}, {ScopeIssue, p.IssueID}, {ScopeComment, p.CommentID}, {ScopeDraft, p.DraftID},
	}, func(parent ParentKey) bool { return parent.ID == uuid.Nil() })
}

// ScopeID is the ID that p's scope must have, by its kind: its host's among
// p's parents. It is zero when p lacks it.
func (p Placement) ScopeID() uuid.UUID {
	parents := scopes[p.Scope.Kind].parents
	if len(parents) == 0 {
		return uuid.Nil()
	}
	for _, parent := range p.Parents() {
		if parent.Kind == parents[len(parents)-1] {
			return parent.ID
		}
	}
	return uuid.Nil()
}

func (p Placement) Validate(purpose Purpose) error {
	if p.UserID == uuid.Nil() || !p.Scope.ValidFor(purpose) || p.Scope.ID != p.ScopeID() {
		return ErrInvalidAsset
	}
	rule := scopes[p.Scope.Kind]
	var parents []ScopeKind
	for _, parent := range p.Parents() {
		if parent.Kind != rule.optional {
			parents = append(parents, parent.Kind)
		}
	}
	if !slices.Equal(parents, rule.parents) {
		return ErrInvalidAsset
	}
	return nil
}
