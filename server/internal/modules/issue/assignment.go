package issue

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// CanAssign is the native issue rule for an active project member.
func CanAssign(role shared.Role) bool { return domain.CanAssign(role) }
