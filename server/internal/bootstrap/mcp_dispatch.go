package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"slices"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Compare with an independent, fresh authorization read. In particular a
// workspace demotion need not change the project membership generation.
func (c composition) mcpRecheck(ctx context.Context, s *identity.Delegations, a identity.DelegatedAccess) error {
	current, err := s.RevalidateRead(ctx, a)
	if err != nil {
		return err
	}
	if a.Active.Complete != current.Active.Complete || len(a.Projects) != len(current.Projects) || !slices.Equal(a.WorkspaceRights, current.WorkspaceRights) {
		return mcp.ErrAccessChanged
	}
	for _, p := range a.Projects {
		i := slices.IndexFunc(current.Active.Projects, func(x identity.ConsentProject) bool { return x.ID == p.ProjectID })
		if i < 0 {
			return mcp.ErrAccessChanged
		}
		now := current.Active.Projects[i]
		j := slices.IndexFunc(a.Active.Projects, func(x identity.ConsentProject) bool { return x.ID == p.ProjectID })
		if j < 0 {
			return mcp.ErrAccessChanged
		}
		original := a.Active.Projects[j]
		if original.Identifier != now.Identifier || original.Timezone != now.Timezone || original.Name != now.Name || now.Epoch != p.MembershipEpoch || !p.OwnOnly && now.OwnOnly {
			return mcp.ErrAccessChanged
		}
		for _, key := range p.Rights {
			if !slices.Contains(now.Rights, key) {
				return mcp.ErrAccessChanged
			}
		}
	}
	return nil
}

func (c composition) toolQuery(a identity.DelegatedAccess) (mcp.Query, error) {
	box, err := c.keys.Sealer("mcp-reference")
	if err != nil {
		return mcp.Query{}, err
	}
	g := a.Grant
	binding := mcp.Binding{User: g.UserID, Workspace: g.WorkspaceID, Client: g.ClientID, Grant: g.ID, Connection: g.ConnectionID, Version: g.Version, Issuer: g.Issuer, Resource: g.Resource}
	ceiling := mcp.Delegation{Binding: binding, Epoch: g.MembershipEpoch, Expires: a.ExpiresAt, ClientKeys: capabilityKeys(a.WorkspaceRights)}
	active := a.Active
	q := mcp.Query{AllProjects: active.Complete, WorkspaceKeys: capabilityKeys(active.Rights), Excluded: active.Excluded,
		Now: c.businessClock.Now(), Box: box, Slug: active.Slug, Name: active.Name, Catalog: directoryFor(active)}
	for _, p := range active.Projects {
		keys := capabilityKeys(p.Rights)
		for k := range keys {
			ceiling.ClientKeys[k] = true
		}
		ceiling.Projects = append(ceiling.Projects, mcp.Limit{Project: p.ID, Epoch: p.Epoch, OwnOnly: p.OwnOnly, Keys: keys})
		q.Projects = append(q.Projects, mcp.Project{ID: p.ID, Epoch: p.Epoch, Name: p.Name, Identifier: p.Identifier, Timezone: p.Timezone, OwnOnly: p.OwnOnly, Keys: keys})
	}
	q.Authorization = mcp.Authorization{Delegation: ceiling, Current: mcp.Current{Binding: binding, Epoch: g.MembershipEpoch, Active: true, Projects: ceiling.Projects}}
	return q, nil
}

func (c composition) mcpTools(ctx context.Context, s *identity.Delegations, a identity.DelegatedAccess, req mcp.ToolRequest) (mcp.ToolReply, error) {
	var reply mcp.ToolReply
	q, err := c.toolQuery(a)
	if err != nil {
		return reply, err
	}
	if req.List {
		tools, next, ok := q.Cards(req.Cursor, 12)
		if !ok {
			return reply, mcp.ErrInvalidArguments
		}
		return mcp.ToolReply{Tools: tools, NextCursor: next}, nil
	}
	if !slices.ContainsFunc(q.Catalog, func(t mcp.Tool) bool { return t.Name == req.Name }) {
		return reply, mcp.ErrUnknownTool
	}
	q.Tool = req.Name
	q.Args = map[string]any{}
	if len(req.Arguments) != 0 && (json.Unmarshal(req.Arguments, &q.Args) != nil || q.Args == nil) {
		return reply, mcp.ErrInvalidArguments
	}
	clarify := clarifyAdminFields(&q)
	q, b, ok := q.Bind()
	if !ok {
		return reply, mcp.ErrInvalidArguments
	}
	reply.Branch, reply.Right = b.Name, b.Right
	// Bound each slow native read independently of connection state.
	ctx = shared.WithActor(ctx, a.Actor())
	var result mcp.Answer
	if clarify != nil {
		result = *clarify
	} else if b.Confirmation != 0 || req.Name == "get_operation" {
		result, err = c.runOperation(ctx, s, a, q)
	} else {
		err = c.tx.snapshots.WithinTx(ctx, func(ctx context.Context) error {
			var cause error
			result, cause = c.readTool(ctx, q)
			return cause
		})
	}
	if err != nil {
		var problem *shared.Error
		if !errors.As(err, &problem) {
			return reply, err
		}
		result = mcp.Answer{Status: "failed", Code: "not_found", Summary: "未找到可访问的目标。请核对项目或编号。"}
	}
	if req.Name == "continue_operation" && result.Written {
		switch result.Data["tool"] {
		case "manage_workspace", "manage_project", "start_project", "manage_members":
			result, err = c.afterAdminCommit(ctx, s, a, q, result)
			if err != nil {
				return reply, err
			}
		}
	}
	reply.Structured, reply.Text, err = q.Render(result, b.ResponseLimit())
	if err != nil {
		result = mcp.Answer{Status: "failed", Code: "result_too_large", Summary: "结果超出限制，未返回完整内容。请减少请求的条数或展开项。", Truncated: true}
		reply.Structured, reply.Text, err = q.Render(result, b.ResponseLimit())
	}
	reply.IsError = result.Status == "failed" || result.Status == "needs_input" || result.Status == "partial" || result.Status == "unknown"
	reply.References = result.References
	reply.Code = result.Code
	reply.Replayed = result.Data["replayed"] == true
	return reply, err
}

func (c composition) readTool(ctx context.Context, q mcp.Query) (mcp.Answer, error) {
	switch q.Tool {
	case "get_context":
		if q.Args["issue"] != nil {
			if q.Args["project"] != nil {
				return mcp.Answer{}, mcp.ErrInvalidArguments
			}
			q.Projects = q.Allowed("C.context")
			return c.mcpDetail(ctx, q)
		}
		name, timezone, err := c.identity.AccountLabel(ctx)
		if err != nil {
			return mcp.Answer{}, err
		}
		q.Alias, q.Timezone = name, timezone
		return q.Context(), nil
	case "get_project", "find_people":
		return c.mcpPeople(ctx, q)
	case "get_brief":
		return c.personalBrief(ctx, q)
	case "find_issues":
		return (mcp.Contracts{}).Find(ctx, q, issueFinder{c, q})
	case "get_issue":
		return c.mcpDetail(ctx, q)
	}
	_, answer, err := c.preparePersonal(ctx, q)
	return answer, err
}

type receiptScopeKey struct{}

// Never release a response rendered with a superseded directory. Read the
// committed receipt again under the intersection, then recheck that exact
// ceiling after serialization. An ended workspace grant still returns 401.
func (c composition) afterAdminCommit(ctx context.Context, s *identity.Delegations, a identity.DelegatedAccess, q mcp.Query, prior mcp.Answer) (mcp.Answer, error) {
	release, ok := ctx.Value(receiptScopeKey{}).(*identity.DelegatedAccess)
	if !ok {
		return prior, nil
	}
	now, err := s.RevalidateRead(ctx, a)
	if err != nil {
		return mcp.Answer{}, mcp.ErrAccessEnded
	}
	next, err := c.toolQuery(now)
	if err != nil {
		return mcp.Answer{}, err
	}
	next.Tool = "get_operation"
	next.Args = map[string]any{"operation_ref": q.Args["operation_ref"]}
	next, _, ok = next.Bind()
	if !ok {
		return mcp.Answer{}, mcp.ErrAccessChanged
	}
	engine, err := c.operationEngine(ctx, s, now)
	if err != nil {
		return mcp.Answer{}, err
	}
	fresh, err := engine.Committed(ctx, next)
	if err != nil {
		return mcp.Answer{}, err
	}
	*release = now
	return fresh, nil
}

// Only the projected schema can authorize clarification. Validate every
// supplied argument through Bind. A clarification never enters planning.
func clarifyAdminFields(q *mcp.Query) *mcp.Answer {
	var names []string
	right := ""
	if q.Tool == "manage_workspace" && q.Args["action"] == "create" {
		names = []string{"name", "slug", "organization_size"}
		right = "A.create_workspace"
	} else if q.Tool == "manage_workflow" && q.Args["action"] == "create" && q.Args["kind"] == "state" {
		names = []string{"group"}
		right = "J.create_workflow"
	} else {
		return nil
	}
	for _, tool := range q.Catalog {
		if tool.Name != q.Tool {
			continue
		}
		for _, b := range tool.Branches {
			if b.Right != right {
				continue
			}
			args := maps.Clone(q.Args)
			var missing []string
			data := map[string]any{}
			for _, name := range names {
				if _, ok := args[name]; ok {
					continue
				}
				missing = append(missing, name)
				args[name] = "required"
				if values := b.Input[name].Options; len(values) > 0 {
					args[name] = values[0]
					data[name+"s"] = values
				}
			}
			if len(missing) == 0 {
				return nil
			}
			q.Args = args
			data["missing"] = missing
			summary := "请补齐名称、路径和组织规模。规模可选仅自己（Just myself）、2-10、11-50、51-200、201-500 或 500+ 人。尚未占用请求键。"
			if right == "J.create_workflow" {
				summary = "新状态需要分组，请从 groups 选择后再提交。"
			}
			return &mcp.Answer{Status: "needs_input", Code: "missing_fields", Data: data, Summary: summary}
		}
	}
	return nil
}
