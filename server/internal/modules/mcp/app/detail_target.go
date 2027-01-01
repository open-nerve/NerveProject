package app

import (
	"context"
	"errors"
	"net/url"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DetailTarget is either an exact number or an issue and its stable parent.
type DetailTarget struct {
	Key         string
	Project, ID uuid.UUID
}

type DetailItem struct {
	ID, ProjectID, WorkspaceID, StateID uuid.UUID
	ParentID                            *uuid.UUID
	SequenceID                          int
	Name, Priority, Description         string
	TargetDate                          *shared.Date
	UpdatedAt                           time.Time
	Archived                            bool
}

type DetailPort interface {
	LoadIssue(context.Context, string, DetailTarget, bool) (DetailItem, error)
}

func (q Query) detailLocator(raw string) (DetailTarget, bool) {
	if strings.HasPrefix(raw, "ref_") {
		project, id, ok := q.Resolve("issue", raw)
		return DetailTarget{Project: project, ID: id}, ok && id != uuid.Nil() && project != uuid.Nil()
	}
	if key := IssueKey(q.Issuer, q.Slug, raw); key != "" {
		return DetailTarget{Key: key}, true
	}
	// The two stable-ID paths in web/app/routes/core.ts. Do not fetch
	// links, follow redirects, accept an alternate origin or infer a slug.
	u, err := url.Parse(raw)
	if err != nil || q.Slug == "" || u.User != nil || u.Host == "" || u.Scheme+"://"+u.Host != q.Issuer || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.RawPath != "" {
		return DetailTarget{}, false
	}
	rest, ok := strings.CutPrefix(u.Path, "/"+q.Slug+"/projects/")
	projectID, tail, found := strings.Cut(rest, "/")
	if !ok || !found {
		return DetailTarget{}, false
	}
	tail = strings.TrimPrefix(tail, "archives/")
	issueID, ok := strings.CutPrefix(tail, "issues/")
	project, ep := uuid.Parse(projectID)
	id, ei := uuid.Parse(issueID)
	return DetailTarget{Project: project, ID: id}, ok && ep == nil && ei == nil && project != uuid.Nil() && id != uuid.Nil() && project.String() == projectID && id.String() == issueID
}

func (q Query) issueProject(id uuid.UUID) (Project, bool) {
	for _, p := range q.Allowed("R.issue") {
		if p.ID == id {
			return p, true
		}
	}
	return Project{}, false
}

func (q Query) loadDetail(ctx context.Context, p DetailPort, target DetailTarget, body bool) (DetailItem, string, error) {
	if target.Project != uuid.Nil() {
		if _, ok := q.issueProject(target.Project); !ok {
			return DetailItem{}, "", shared.ErrNotVisible
		}
	}
	item, err := p.LoadIssue(ctx, q.Slug, target, body)
	if err != nil {
		return DetailItem{}, "", err
	}
	project, ok := q.issueProject(item.ProjectID)
	if !ok || item.WorkspaceID != q.Workspace || item.ID == uuid.Nil() || target.ID != uuid.Nil() && (item.ID != target.ID || item.ProjectID != target.Project) {
		return DetailItem{}, "", shared.ErrNotVisible
	}
	return item, project.Identifier + "-" + strconv.Itoa(item.SequenceID), nil
}

func detailFailure(err error) (Answer, error) {
	var problem *shared.Error
	if errors.As(err, &problem) && (problem.Kind == shared.KindForbidden || problem.Kind == shared.KindNotFound) {
		return Missing(), nil
	}
	return Answer{}, err
}

func Detail(ctx context.Context, q Query, p DetailPort) (Answer, error) {
	raw, _ := q.Args["issue"].(string)
	target, ok := q.detailLocator(raw)
	if !ok {
		return Missing(), nil
	}
	ctx = q.Scoped(ctx, "R.issue")
	item, key, err := q.loadDetail(ctx, p, target, false)
	if err != nil {
		return detailFailure(err)
	}
	data := map[string]any{"key": key, "ref": q.Ref("issue", item.ProjectID, item.ID), "name": item.Name, "revision": item.UpdatedAt.UTC().Format(time.RFC3339Nano), "archived": item.Archived}
	return Success(key+" "+item.Name, data), nil
}

// LocateIssue shares the exact detail resolver with operations that need a
// source object. They must still apply their source-specific restrictions.
func LocateIssue(ctx context.Context, q Query, p DetailPort, raw string) (DetailItem, error) {
	target, ok := q.detailLocator(raw)
	if !ok {
		return DetailItem{}, shared.ErrNotVisible
	}
	item, _, err := q.loadDetail(q.Scoped(ctx, "R.issue"), p, target, false)
	if err != nil {
		if _, failure := detailFailure(err); failure == nil {
			return DetailItem{}, shared.ErrNotVisible
		}
	}
	return item, err
}
