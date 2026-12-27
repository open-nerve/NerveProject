package domain

import (
	"regexp"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// IssueReaction is an actor's reaction on a work item.
type IssueReaction struct {
	ID, WorkspaceID, ProjectID, IssueID, ActorID uuid.UUID
	Reaction                                     string
	CreatedAt                                    time.Time
}

var reactionPattern = regexp.MustCompile(`^[0-9]{1,7}(-[0-9]{1,7}){0,15}$`)

// ParseReaction is the reaction that given asks for, in the one spelling
// that is stored (reactionCode), so that an emoji is one reaction however
// its code is written. Without an emoji registry, it takes any code of the
// form; one whose stored spelling would be too long, or empty, is no emoji's
// and stays as given.
func ParseReaction(given string) (string, error) {
	if !isReaction(given) {
		return "", shared.Invalid(shared.FieldError{Field: "reaction", Code: shared.FieldInvalidFormat, Message: "must contain 1 to 16 decimal segments of 1 to 7 digits, at most 128 characters"})
	}
	if code := reactionCode(given); isReaction(code) {
		return code, nil
	}
	return given, nil
}

func isReaction(code string) bool { return len(code) <= 128 && reactionPattern.MatchString(code) }
