package navigation

import (
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
)

// Jobs declares the request-driven deletion of the views, the favorites
// and the recent visits of a deleted project, or of a deleted workspace's
// own (P3d spec 2.6).
func (m *Module) Jobs() []jobs.Job {
	return []jobs.Job{{Worker: jobs.Register(m.deleteRows)}}
}
