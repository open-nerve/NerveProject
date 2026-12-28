package app

import (
	"context"
	"fmt"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// ListingInput contains the authorized project scope and validated query.
// Actor controls visibility; the independent target controls member relations.
type ListingInput struct {
	ActorID        uuid.UUID
	TargetMemberID *uuid.UUID
	Projects       []VisibleProject
	Query          domain.ListQuery
}

// IssueListPage contains either Data or Groups, selected by the query: Groups
// is nil on a page that is not in groups, and SubgroupTotals on one that is
// not in lanes, empty for none. An empty NextCursor represents the last page.
// Total is of what the page is of, the list or the one group or cell its query
// names; WholeTotal is then the whole list's, and of a cell GroupTotal its
// group's over all the lanes and SubgroupTotal its lane's over all the groups:
// each nil on any other page.
type IssueListPage struct {
	Total          int64
	WholeTotal     *int64
	GroupTotal     *int64
	SubgroupTotal  *int64
	Data           []domain.IssueSummary
	NextCursor     string
	Groups         []IssueListGroup
	SubgroupTotals []ListTotal
}

// ListTotal is the independent, deduplicated total for one lane.
type ListTotal struct {
	Key   string
	Total int64
}

// IssueListGroup contains a group or cell, with either rows or subgroups.
type IssueListGroup struct {
	Key        string
	Total      int64
	Data       []domain.IssueSummary
	NextCursor string
	Subgroups  []IssueListGroup
}

type ListingDeps struct {
	Answers           Answers
	AttachmentCatalog AttachmentCountCatalog
	Rows              ListRows
	States            ListStateCatalog
	Labels            ListLabelCatalog
	Assignees         AssigneeDirectory
	Profiles          PublicProfiles
	// Planning names the cycles and modules of a list ordered by them.
	Planning PlanningDirectory
}

// Listing assembles a list inside the read snapshot provided by its caller.
// It never opens or upgrades a transaction.
type Listing struct{ deps ListingDeps }

func NewListing(d ListingDeps) *Listing { return &Listing{deps: d} }

func (l *Listing) Read(ctx context.Context, input ListingInput) (IssueListPage, error) {
	q := input.Query
	// The member is the use case's and the relation to him the query's: only
	// here are the two together.
	if (input.TargetMemberID == nil) != (q.Relation == "") {
		return IssueListPage{}, fmt.Errorf("list relation and target member do not match")
	}
	page := IssueListPage{Data: make([]domain.IssueSummary, 0)}
	if q.InGroups() {
		page = IssueListPage{Groups: make([]IssueListGroup, 0)}
	}
	if q.InLanes() {
		page.SubgroupTotals = make([]ListTotal, 0)
	}
	if q.GroupKey != nil {
		page.WholeTotal = new(int64)
	}
	if q.SubGroupKey != nil {
		page.GroupTotal, page.SubgroupTotal = new(int64), new(int64)
	}
	if len(input.Projects) == 0 {
		return page, nil
	}
	directories, err := l.directories(ctx, input.Projects, q.Order)
	if err != nil {
		return IssueListPage{}, err
	}
	read := ListRead{ActorID: input.ActorID, TargetMemberID: input.TargetMemberID, Query: q, Directories: directories}
	rows, err := l.deps.Rows.List(ctx, read)
	if err != nil {
		return IssueListPage{}, err
	}
	if len(rows) == 0 {
		return l.withoutRows(ctx, read, page)
	}
	if q.InLanes() {
		return l.subgroups(ctx, input, rows)
	}
	if q.InGroups() {
		return l.groups(ctx, input, rows)
	}
	page.count(q, rows[0])
	size := min(len(rows), q.Limit)
	page.Data, err = l.issues(ctx, input, rows[:size])
	if err != nil {
		return IssueListPage{}, err
	}
	page.NextCursor, err = pageCursor(rows, q.Limit)
	if err != nil {
		return IssueListPage{}, err
	}
	return page, nil
}

// withoutRows is page, which has none, with its totals, which came with none:
// past the end, those of the first row; and of a group or a cell that holds
// nothing, what others hold, which other statements count: the whole list, and
// for a cell its group and its lane, each read as a group of its own.
func (l *Listing) withoutRows(ctx context.Context, read ListRead, page IssueListPage) (IssueListPage, error) {
	q := read.Query
	if q.Cursor != nil {
		first, err := l.first(ctx, read, q.GroupBy, q.GroupKey, q.SubGroupBy, q.SubGroupKey)
		if err != nil {
			return IssueListPage{}, err
		}
		if len(first) > 0 {
			page.count(q, first[0])
			return page, nil
		}
	}
	if q.GroupKey == nil {
		return page, nil
	}
	// a row of the list, whichever: each has its total
	var whole []ListRecord
	if q.SubGroupKey != nil {
		group, err := l.first(ctx, read, q.GroupBy, q.GroupKey, "", nil)
		if err != nil {
			return IssueListPage{}, err
		}
		lane, err := l.first(ctx, read, q.SubGroupBy, q.SubGroupKey, "", nil)
		if err != nil {
			return IssueListPage{}, err
		}
		if len(group) > 0 {
			page.GroupTotal = &group[0].GroupTotal
		}
		if len(lane) > 0 {
			page.SubgroupTotal = &lane[0].GroupTotal
		}
		whole = append(group, lane...)
	}
	if len(whole) == 0 {
		var err error
		if whole, err = l.first(ctx, read, "", nil, "", nil); err != nil {
			return IssueListPage{}, err
		}
	}
	if len(whole) > 0 {
		page.WholeTotal = &whole[0].Total
	}
	return page, nil
}

// first is the first row of read's list, divided as given; none when it has none.
func (l *Listing) first(ctx context.Context, read ListRead, by domain.ListGroup, key *string, subBy domain.ListGroup, subKey *string) ([]ListRecord, error) {
	read.Query.Cursor, read.Query.Limit = nil, 1
	read.Query.GroupBy, read.Query.GroupKey, read.Query.SubGroupBy, read.Query.SubGroupKey = by, key, subBy, subKey
	return l.deps.Rows.List(ctx, read)
}

// count takes the totals of a flat page of q from r, one of its rows.
func (p *IssueListPage) count(q domain.ListQuery, r ListRecord) {
	switch {
	case q.SubGroupKey != nil:
		p.Total, p.WholeTotal, p.GroupTotal, p.SubgroupTotal = r.CellTotal, &r.Total, &r.GroupTotal, &r.SubgroupTotal
	case q.GroupKey != nil:
		p.Total, p.WholeTotal = r.GroupTotal, &r.Total
	default:
		p.Total = r.Total
	}
}
func pageCursor(rows []ListRecord, limit int) (string, error) {
	if len(rows) > limit {
		return domain.EncodeListCursor(rows[limit-1].Position)
	}
	return "", nil
}

// issues copies and prunes only emitted rows; SQL child counts are retained.
// Group pages use one batch so shared hidden parents are read only once.
func (l *Listing) issues(ctx context.Context, input ListingInput, rows []ListRecord) ([]domain.IssueSummary, error) {
	items := make([]domain.IssueSummary, len(rows))
	own := make(map[uuid.UUID]bool, len(input.Projects))
	for _, p := range input.Projects {
		own[p.ID] = p.OwnOnly
	}
	var guarded []int
	for n, r := range rows {
		only, ok := own[r.Issue.ProjectID]
		if !ok {
			return nil, fmt.Errorf("no grant on project %s, of work item %s", r.Issue.ProjectID, r.Issue.ID)
		}
		items[n] = r.Issue
		items[n].AssigneeIDs = append([]uuid.UUID{}, r.Issue.AssigneeIDs...)
		items[n].LabelIDs = append([]uuid.UUID{}, r.Issue.LabelIDs...)
		items[n].ModuleIDs = append([]uuid.UUID{}, r.Issue.ModuleIDs...)
		if only && r.Issue.ParentID != nil {
			guarded = append(guarded, n)
		}
	}
	if err := l.deps.Answers.listed(ctx, input.ActorID, items, guarded); err != nil {
		return nil, err
	}
	return items, nil
}

func (l *Listing) groups(ctx context.Context, input ListingInput, rows []ListRecord) (IssueListPage, error) {
	page := IssueListPage{Total: rows[0].Total, Groups: make([]IssueListGroup, 0)}
	var emitted []ListRecord
	var sizes []int
	for start := 0; start < len(rows); {
		end := start + 1
		for end < len(rows) && rows[end].GroupKey == rows[start].GroupKey {
			end++
		}
		part := rows[start:end]
		size := min(len(part), input.Query.Limit)
		cursor, err := pageCursor(part, input.Query.Limit)
		if err != nil {
			return IssueListPage{}, err
		}
		page.Groups = append(page.Groups, IssueListGroup{Key: part[0].GroupKey, Total: part[0].GroupTotal, NextCursor: cursor})
		emitted = append(emitted, part[:size]...)
		sizes = append(sizes, size)
		start = end
	}
	items, err := l.issues(ctx, input, emitted)
	if err != nil {
		return IssueListPage{}, err
	}
	for n, size := range sizes {
		page.Groups[n].Data = items[:size:size]
		items = items[size:]
	}
	return page, nil
}

// directories reads the states, which every list filters by, and what order
// sorts by, if it is one of the others: a catalog of the whole projects,
// which a list in any other order does without, whatever it is grouped by. In
// the read snapshot of ctx, as the rows are read.
func (l *Listing) directories(ctx context.Context, projects []VisibleProject, order domain.ListOrder) (ListDirectories, error) {
	ids := projectIDs(projects)
	states, err := l.deps.States.ListStates(ctx, ids)
	if err != nil {
		return ListDirectories{}, err
	}
	dirs := ListDirectories{Projects: slices.Clone(projects), States: make([]ListState, len(states))}
	for n, s := range states {
		dirs.States[n] = ListState{ID: s.ID, Group: s.Group, Key: domain.NameOrderKey(s.Name)}
	}
	switch order.Catalog() {
	case domain.ListLabelNames:
		dirs.Labels, err = l.labels(ctx, ids)
	case domain.ListAssigneeNames:
		dirs.Assignees, err = l.assignees(ctx, ids)
	case domain.ListAttachmentCounts:
		dirs.AttachmentCounts, err = l.attachmentCounts(ctx, projects)
	case domain.ListCycleNames:
		dirs.Cycles, err = planningNames(ctx, l.deps.Planning.CycleNames, ids)
	case domain.ListModuleNames:
		dirs.Modules, err = planningNames(ctx, l.deps.Planning.ModuleNames, ids)
	}
	if err != nil {
		return ListDirectories{}, err
	}
	return dirs, nil
}

func (l *Listing) labels(ctx context.Context, projectIDs []uuid.UUID) ([]ListName, error) {
	labels, err := l.deps.Labels.ListLabels(ctx, projectIDs)
	if err != nil {
		return nil, err
	}
	keyed := make([]ListName, len(labels))
	for n, v := range labels {
		keyed[n] = ListName{ID: v.ID, Key: domain.NameOrderKey(v.Name)}
	}
	return keyed, nil
}

// assignees are the accounts assigned to any work item of the projects, but
// for one that no longer has a name.
func (l *Listing) assignees(ctx context.Context, projectIDs []uuid.UUID) ([]ListName, error) {
	ids, err := l.deps.Assignees.AssigneeIDs(ctx, projectIDs)
	if err != nil {
		return nil, err
	}
	names, err := l.deps.Profiles.DisplayNames(ctx, ids)
	if err != nil {
		return nil, err
	}
	keyed := make([]ListName, 0, len(ids))
	for _, id := range ids {
		if name, ok := names[id]; ok {
			keyed = append(keyed, ListName{ID: id, Key: domain.NameOrderKey(name)})
		}
	}
	return keyed, nil
}

// planningNames reads with read the cycles' or the modules' names of the
// listed projects, those the other directories are of, and keys them as
// those are, in Go (NameOrderKey, M6 P3b spec R2).
func planningNames(ctx context.Context, read func(context.Context, []uuid.UUID) ([]PlanningName, error), projectIDs []uuid.UUID) ([]ListName, error) {
	names, err := read(ctx, projectIDs)
	if err != nil {
		return nil, err
	}
	keyed := make([]ListName, len(names))
	for n, v := range names {
		keyed[n] = ListName{ID: v.ID, Key: domain.NameOrderKey(v.Name)}
	}
	return keyed, nil
}

// projectIDs are the ids of the listed projects, in their order.
func projectIDs(projects []VisibleProject) []uuid.UUID {
	ids := make([]uuid.UUID, len(projects))
	for n, p := range projects {
		ids[n] = p.ID
	}
	return ids
}
