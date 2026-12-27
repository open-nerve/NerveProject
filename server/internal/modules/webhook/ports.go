package webhook

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
)

// The values of the ports of Deps that bootstrap adapts: what a delivery
// renders (Renderer), what a post answers (Poster), and why an address is
// refused (Addresses).
type (
	Resource = domain.Resource
	Answer   = app.Answer
)

const (
	KindIssue        = domain.KindIssue
	KindIssueComment = domain.KindIssueComment
	KindCycle        = domain.KindCycle
	KindModule       = domain.KindModule
	KindProject      = domain.KindProject

	ErrorBlocked     = app.ErrorBlocked
	ErrorTimeout     = app.ErrorTimeout
	ErrorUnreachable = app.ErrorUnreachable
)

var (
	ErrURLNotAllowed   = domain.ErrURLNotAllowed
	ErrURLUnresolvable = domain.ErrURLUnresolvable
)
