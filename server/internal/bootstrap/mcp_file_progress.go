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
	if !q.CoversTarget(project, rc.Code, "R.files", "R.files:include", "R.files:file") {
		a.Data["stage"] = "unavailable"
		a.Summary = q.Text(
			"原步骤已提交，当前权限无法核对绑定状态。请本人查看目标，不要重复上传或复制。",
			"The original step was committed. Current access cannot verify the attachment. Ask the user to check the target. Do not upload "+
				"or copy again.",
		)
		return nil
	}
	return c.tx.snapshots.WithinTx(ctx, func(ctx context.Context) error {
		f, err := c.live.asset.DelegatedFiles().Get(ctx, rc.Resources[1])
		if err != nil && !errors.Is(err, asset.ErrAssetNotFound) && !errors.Is(err, shared.ErrNotVisible) {
			return err
		}
		if f.Host.ProjectID != project || !fileRights(q, f.Host, "R.files", false) {
			a.Data["stage"] = "unavailable"
			a.Summary = q.Text("原步骤已提交，当前无法核对文件或绑定状态。", "The original step was committed. The file or attachment cannot be verified right now.")
			return nil
		}
		info := fileInfo(q, f)
		a.Data["stage"], a.Data["file_ref"] = info["status"], info["file_ref"]
		if ref, ok := info["attachment_ref"]; ok {
			a.Data["attachment_ref"] = ref
		}
		switch info["status"] {
		case "waiting_comment":
			a.Summary = q.Text(
				"文件已就绪，评论尚未发布。确认留言正文后，调用 discuss_issue 并把 attachment_ref 放入 attachment_refs。",
				"The file is ready. No comment has been posted. Confirm the comment text, then call discuss_issue with attachment_ref in "+
					"attachment_refs.",
			)
			if info["attachment_ref"] == nil {
				a.Summary = q.Text(
					"文件已就绪，评论尚未发布。当前权限无法提供评论附件引用，请本人核对，勿重复上传。",
					"The file is ready. No comment has been posted. Current access cannot provide a comment attachment reference. Ask the user to "+
						"verify. Do not upload again.",
				)
			}
		case "bound":
			a.Summary = q.Text("原步骤已提交，已核对文件绑定。", "The original step was committed and the attachment was verified.")
		case "uploaded":
			a.Summary = q.Text("上传完成，尚未核对到宿主绑定。", "Upload complete. Attachment to the target is unconfirmed.")
		}
		return nil
	})
}
