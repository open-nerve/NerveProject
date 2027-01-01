package app

import (
	"context"
	"math"
	"strings"
	"unicode"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A file grant is never a grant on its parent. The native asset reader
// independently checks the row, owner, current parent and visibility.
func (q Query) FileScope(project uuid.UUID, rights ...string) bool {
	if project == uuid.Nil() && !q.AllProjects {
		return false
	}
	found := false
	for _, p := range q.Projects {
		if project != uuid.Nil() && p.ID != project {
			continue
		}
		for _, key := range rights {
			if !p.Keys[key] {
				return false
			}
		}
		found = true
	}
	return found
}

func (q Query) UploadMetadata() (name, media string, size int64, ok bool) {
	name, _ = q.Args["name"].(string)
	media, _ = q.Args["media_type"].(string)
	n, _ := q.Args["size"].(float64)
	if n <= 0 || n > 1<<53 || math.Trunc(n) != n || strings.TrimSpace(name) != name || name == "" || strings.ContainsAny(name, "/\\") || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return "", "", 0, false
	}
	return name, media, int64(n), true
}
func (q Query) FileIssue(ctx context.Context, p DetailPort, raw string) (DetailItem, string, error) {
	target, ok := q.detailLocator(raw)
	if !ok {
		return DetailItem{}, "", shared.ErrNotVisible
	}
	return q.loadDetail(ctx, p, target, false)
}
func (q Query) FileProblem(code string) Answer {
	switch code {
	case "metadata":
		return Invalid("file_metadata", "请核对文件名、字节数和媒体类型。只传文件名，不传路径、正文或下载地址。")
	case "parent":
		return Invalid("file_parent", "请指定一个可访问的宿主或文件引用。复制的目标请用工作项编号或草稿引用。")
	}
	return Missing()
}

// ProtectUpload intentionally keeps the operation prepared while the
// browser sends bytes. The unique reservation and approval are protected
// inside the transaction that creates the staging row.
func (e OperationEngine) ProtectUpload(ctx context.Context, r OperationRecord, s PlannedStep) error {
	if err := e.Guard.ProtectOperation(ctx, r, nil); err != nil {
		return err
	}
	if err := e.Store.ProtectLease(ctx, r.ID); err != nil {
		return err
	}
	if err := e.Store.ProtectReceipt(ctx, r.ID, 0); err != nil {
		return err
	}
	current, err := e.Store.Current(ctx, r.ID)
	if err != nil {
		return err
	}
	if current.Status != "prepared" || current.Binding != r.Binding || current.PlanDigest != r.PlanDigest ||
		current.Approval == nil || r.Approval == nil || *current.Approval != *r.Approval ||
		HandoffKind(current, e.Vault) != "upload" || !operationState(current).CanClaim(e.Now()) {
		return ErrOperationState
	}
	active, err := e.Guard.ReadCurrentLimits(ctx, current)
	if err != nil || !s.permitted(active) {
		return shared.ErrNotVisible
	}
	return nil
}
