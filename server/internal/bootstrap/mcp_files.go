package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func filePlanProblem(q mcp.Query, err error, code string) (mcp.OperationPlan, mcp.Answer, error) {
	var problem *shared.Error
	if code == "metadata" || errors.Is(err, shared.ErrNotVisible) || errors.Is(err, asset.ErrAssetNotFound) || errors.As(err, &problem) {
		return mcp.OperationPlan{}, q.FileProblem(code), nil
	}
	return mcp.OperationPlan{}, mcp.Answer{}, err
}

type filePlan struct {
	Intake bool
	Hosts  []asset.Host
	Source *asset.FileFacts
	New    asset.NewFile
}

func fileStage(f asset.FileFacts) string {
	switch {
	case f.Bound:
		return "bound"
	case !f.Uploaded:
		return "waiting_upload"
	case f.Host.Scope.Kind == asset.ScopeNewComment:
		return "waiting_comment"
	default:
		return "uploaded"
	}
}
func fileInfo(q mcp.Query, f asset.FileFacts) map[string]any {
	ref := q.Ref("file", f.Host.ProjectID, f.ID)
	info := map[string]any{"file_ref": ref, "status": fileStage(f), "name": f.Name, "media_type": f.ContentType, "size": f.Size}
	if fileStage(f) == "waiting_comment" && q.FileScope(f.Host.ProjectID, "D.add", "D.add:attachment_refs", "F.bind") {
		info["attachment_ref"] = ref
	}
	return info
}

func fileRights(q mcp.Query, h asset.Host, right string, write bool) bool {
	if h.WorkspaceID != q.Workspace {
		return false
	}
	rights := []string{right}
	switch h.Scope.Kind {
	case asset.ScopeDraft:
		rights = append(rights, "B.get", "B.get:draft")
		if write {
			rights = append(rights, "B.update", "B.update:draft")
		}
	case asset.ScopeIssue, asset.ScopeComment, asset.ScopeNewComment:
		rights = append(rights, "R.issue", "R.issue:issue")
		if write && h.Scope.Kind != asset.ScopeIssue {
			if h.Scope.Kind == asset.ScopeComment {
				rights = append(rights, "D.edit", "D.edit:comment_ref")
			} else {
				rights = append(rights, "D.add", "D.add:issue", "D.add:attachment_refs", "F.bind")
			}
		}
	default:
		return false
	}
	return q.FileScope(h.ProjectID, rights...)
}

func (c composition) fileHost(ctx context.Context, q mcp.Query, raw, purpose string, write bool) (asset.Host, string, error) {
	var ref asset.FileScopeRef
	var project uuid.UUID
	var key string
	if p, id, ok := q.Resolve("draft", raw); ok {
		project, ref, key = p, asset.FileScopeRef{Kind: asset.ScopeDraft, ID: id}, "本人草稿"
	} else if p, id, ok := q.Resolve("comment", raw); ok && !write {
		project, ref, key = p, asset.FileScopeRef{Kind: asset.ScopeComment, ID: id}, "评论"
	} else {
		i, label, err := q.FileIssue(ctx, detailPort{c.live.issue}, raw)
		if err != nil {
			return asset.Host{}, "", err
		}
		project, ref, key = i.ProjectID, asset.FileScopeRef{Kind: asset.ScopeIssue, ID: i.ID}, label
		if purpose == "comment" {
			ref.Kind = asset.ScopeNewComment
		}
	}
	intent := asset.ReadAsset
	if write {
		intent = asset.PrepareAsset
	}
	h, err := c.live.asset.DelegatedFiles().Inspect(ctx, asset.HostRequest{Scope: ref, Intent: intent})
	if err != nil || h.Scope != ref || h.ProjectID != project || !fileRights(q, h, q.Right, write) {
		return asset.Host{}, "", shared.ErrNotVisible
	}
	return h, key, nil
}

// Only for the immutable approval text. Never expose a storage key or
// unbounded author text. Distinguish otherwise identical draft titles.
func (c composition) fileHostLabel(ctx context.Context, q mcp.Query, h asset.Host) (string, error) {
	if h.Scope.Kind == asset.ScopeDraft {
		row, err := (intakePort{nativePort{c}}).ReadOwnDraft(ctx, q.Workspace, h.ProjectID, h.Scope.ID)
		if err != nil {
			return "", err
		}
		title := []rune(row.Title)
		if len(title) > 48 {
			title = append(title[:47], '…')
		}
		return fmt.Sprintf("本人草稿 %q（%s）", string(title), fileStamp(h.Scope.ID[:])[:10]), nil
	}
	_, key, err := q.FileIssue(ctx, detailPort{c.live.issue}, q.Ref("issue", h.ProjectID, h.IssueID))
	if err != nil {
		return "", err
	}
	switch h.Scope.Kind {
	case asset.ScopeNewComment:
		key += " 待发评论"
	case asset.ScopeComment:
		key += " 评论 " + fileStamp(h.Scope.ID[:])[:10]
	}
	return key, nil
}

func (c composition) fileSource(ctx context.Context, q mcp.Query, raw string) (asset.FileFacts, error) {
	project, id, ok := q.Resolve("file", raw)
	if !ok {
		return asset.FileFacts{}, shared.ErrNotVisible
	}
	f, err := c.live.asset.DelegatedFiles().Get(ctx, id)
	if err != nil || f.Host.ProjectID != project || !fileRights(q, f.Host, "R.files", false) || !q.FileScope(project, q.Right) {
		return asset.FileFacts{}, shared.ErrNotVisible
	}
	if q.Right == "F.delete" {
		if !fileRights(q, f.Host, "F.delete", true) || !q.FileScope(project, "X.file") {
			return asset.FileFacts{}, shared.ErrNotVisible
		}
		if _, err := c.live.asset.DelegatedFiles().Inspect(ctx, asset.HostRequest{Scope: f.Host.Scope, Intent: asset.RemoveAsset}); err != nil {
			return asset.FileFacts{}, err
		}
	}
	return f, nil
}

func filePurpose(h asset.Host, purpose string) (asset.FilePurpose, bool) {
	switch h.Scope.Kind {
	case asset.ScopeDraft:
		switch purpose {
		case "draft", "attachment", "":
			return asset.FileDraft, true
		case "description":
			return asset.FileDraftDescription, true
		}
	case asset.ScopeIssue:
		switch purpose {
		case "attachment", "":
			return asset.FileAttachment, true
		case "description":
			return asset.FileDescription, true
		}
	case asset.ScopeNewComment:
		if purpose == "comment" {
			return asset.FileComment, true
		}
	}
	return "", false
}

func (c composition) prepareFiles(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	var plan mcp.OperationPlan
	missing := q.FileProblem("")
	raw, _ := q.Args["file"].(string)
	parent, _ := q.Args["parent"].(string)
	purpose, _ := q.Args["purpose"].(string)
	files := c.live.asset.DelegatedFiles()
	var p filePlan
	var project uuid.UUID
	var extra []uuid.UUID
	var summary, key, origin string
	if q.Right == "R.files" && (raw == "") == (parent == "") {
		return plan, q.FileProblem("parent"), nil
	}
	if raw != "" {
		source, err := c.fileSource(ctx, q, raw)
		if err != nil {
			return filePlanProblem(q, err, "")
		}
		if q.Right == "R.files" {
			return plan, mcp.Answer{Status: "ok", Summary: "文件元信息。未获取文件内容。", Data: fileInfo(q, source)}, nil
		}
		// Match the attachment download and re-upload flow. Draft editor
		// preparations and files waiting for a comment are not visible attachments.
		if q.Right == "F.copy" && (!source.Bound || (source.Purpose != asset.FileAttachment && source.Purpose != asset.FileDraft && source.Purpose != asset.FileComment)) {
			return plan, missing, nil
		}
		if !source.Uploaded && q.Right != "F.delete" {
			return plan, missing, nil
		}
		origin, err = c.fileHostLabel(ctx, q, source.Host)
		if err != nil {
			return filePlanProblem(q, err, "")
		}
		p.Source = &source
		p.Hosts = append(p.Hosts, source.Host)
		project = source.Host.ProjectID
		key = source.Name
		summary = fmt.Sprintf("由本人在浏览器打开 %s 的 %q（%d 字节）", origin, source.Name, source.Size)
		if q.Right == "F.delete" {
			summary = fmt.Sprintf("删除 %s 的 %q（%d 字节）及对应附件绑定", origin, source.Name, source.Size)
		}
	}
	switch q.Right {
	case "R.files":
		h, _, err := c.fileHost(ctx, q, parent, "", false)
		if err != nil {
			return filePlanProblem(q, err, "")
		}
		var after uuid.UUID
		scope := "files/" + string(h.Scope.Kind) + "/" + h.Scope.ID.String() + "/" + h.ProjectID.String()
		if cursor, ok := q.Args["cursor"].(string); ok && !q.Resume(scope, cursor, &after) {
			return plan, q.FileProblem("parent"), nil
		}
		rows, err := files.List(ctx, h, q.User, after, 9)
		if err != nil {
			return plan, mcp.Answer{}, err
		}
		list := []map[string]any{}
		size := 0
		for _, row := range rows {
			item := fileInfo(q, row)
			raw, _ := json.Marshal(item)
			if len(list) > 0 && (len(list) == 8 || size+len(raw) > 2900) {
				break
			}
			size += len(raw)
			list = append(list, item)
		}
		out := mcp.Answer{Status: "ok", Summary: "仅列可读附件和准备状态，文件名是数据。", Data: map[string]any{"files": list}}
		if len(list) < len(rows) {
			out.Truncated = true
			out.Next = &mcp.Next{Tool: "get_files", Arguments: map[string]any{"parent": parent, "include": "metadata", "cursor": q.Cursor(scope, rows[len(list)-1].ID)}}
		}
		return plan, out, nil
	case "F.upload", "F.copy":
		if p.Source != nil {
			parent, _ = q.Args["destination"].(string)
		}
		h, label, err := c.fileHost(ctx, q, parent, purpose, true)
		if err != nil {
			return filePlanProblem(q, err, "parent")
		}
		if h.Scope.Kind == asset.ScopeDraft {
			label, err = c.fileHostLabel(ctx, q, h)
			if err != nil {
				return filePlanProblem(q, err, "parent")
			}
		}
		kind, ok := filePurpose(h, purpose)
		if !ok {
			return plan, q.FileProblem("parent"), nil
		}
		p.Hosts = append(p.Hosts, h)
		if p.Source != nil {
			extra = append(extra, project)
		}
		project = h.ProjectID
		key = label
		in := asset.NewFile{Purpose: kind, Scope: h.Scope}
		if p.Source != nil {
			in.Name, in.Size, in.ContentType = p.Source.Name, p.Source.Size, p.Source.ContentType
			summary = fmt.Sprintf("将 %s 的 %q（%d 字节）复制到 %s", origin, in.Name, in.Size, label)
		} else {
			in.Name, in.ContentType, in.Size, ok = q.UploadMetadata()
			if !ok {
				return plan, q.FileProblem("metadata"), nil
			}
			summary = fmt.Sprintf("本人选择 %q（%d 字节，%s）上传至 %s，用途 %s", in.Name, in.Size, in.ContentType, label, purpose)
		}
		if invalid := files.Validate(in); invalid != nil {
			return filePlanProblem(q, invalid, "metadata")
		}
		p.New = in
	case "F.open", "F.delete":
		if p.Source == nil {
			return plan, missing, nil
		}
	default:
		return plan, missing, nil
	}
	dest := p.Hosts[len(p.Hosts)-1]
	if dest.Scope.Kind == asset.ScopeIssue && q.Right != "F.open" {
		intake, err := c.live.issue.FileUsesIntake(ctx, dest.IssueID)
		if err != nil {
			return filePlanProblem(q, err, "")
		}
		p.Intake = intake
		required := "W.update"
		if intake {
			required = "W.edit_intake"
		}
		if !q.FileScope(project, required, required+":issue") {
			return plan, missing, nil
		}
	}
	payload, err := json.Marshal(p)
	if err != nil {
		return plan, mcp.Answer{}, err
	}
	stamp := fileStamp(payload)
	cmd := mcp.NativeStep{Area: "files", Right: q.Right, Project: project, Workspace: q.Workspace, Payload: payload}
	if p.Source != nil {
		cmd.Resource = p.Source.ID
	}
	step, err := (mcp.Contracts{}).PersonalStep(q, cmd, mcp.NativeImpact{Stamp: stamp, Changed: true, Count: 1}, key, strings.TrimSpace(summary), extra...)
	if err != nil {
		return filePlanProblem(q, err, "")
	}
	plan = mcp.OperationPlan{Steps: []mcp.PlannedStep{step}, Approval: true, HighRisk: q.Right == "F.delete", External: q.Right != "F.delete"}
	return plan, mcp.Answer{}, nil
}
