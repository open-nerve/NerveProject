package bootstrap

import (
	"context"
	"errors"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/shared"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func (c composition) fileProgress(ctx context.Context, q mcp.Query, r mcp.OperationRecord, a *mcp.Answer) error {
	if len(r.Receipts) != 1 || a.Status != "ok" {
		return nil
	}
	rc := r.Receipts[0]
	if !strings.HasPrefix(rc.Code, "F.") || len(rc.Resources) != 2 {
		return nil
	}
	switch rc.Code {
	case "F.delete":
		a.Data["stage"] = "deleted"
		return nil
	case "F.open":
		a.Data["stage"] = "opened"
		return nil
	}
	project := rc.Resources[0]
	if project == q.Workspace {
		project = uuid.Nil()
	}
	if !q.FileScope(project, rc.Code, "R.files", "R.files:file") {
		return nil
	}
	return c.tx.snapshots.WithinTx(ctx, func(ctx context.Context) error {
		f, err := c.live.asset.DelegatedFiles().Get(ctx, rc.Resources[1])
		if err != nil && !errors.Is(err, asset.ErrAssetNotFound) && !errors.Is(err, shared.ErrNotVisible) {
			return err
		}
		if f.Host.ProjectID != project || !fileRights(q, f.Host, "R.files", false) {
			a.Data["stage"] = "unavailable"
			a.Summary = "原步骤已提交，当前无法核对文件或绑定状态。"
			return nil
		}
		info := fileInfo(q, f)
		a.Data["stage"], a.Data["file_ref"] = info["status"], info["file_ref"]
		if ref, ok := info["attachment_ref"]; ok {
			a.Data["attachment_ref"] = ref
		}
		switch info["status"] {
		case "waiting_comment":
			a.Summary = "文件已就绪，评论尚未发布。确认留言正文后，调用 discuss_issue 并把 attachment_ref 放入 attachment_refs。"
		case "bound":
			a.Summary = "原步骤已提交，已核对文件绑定。"
		case "uploaded":
			a.Summary = "上传完成，尚未核对到宿主绑定。"
		}
		return nil
	})
}
