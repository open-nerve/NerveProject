package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"maps"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// files is what a file is asked for, confirmed, copied and deleted over: the
// hosts, locks and clocks of accessRecording, the rows, and the storage. A
// transaction that fails takes its rows and events back.
//
// Its account, accessID(20), may do everything on two work items of a
// project: source and target. Every step is logged by its name, and the one
// called fail fails.
type files struct {
	*accessRecording
	actor          shared.Actor
	source, target domain.Scope
	rows           map[uuid.UUID]domain.Asset
	events         []shared.Event
	storage        *objects
	now            time.Time     // the runtime clock's, by which leases and grants run
	tick           time.Duration // how far each reading puts the runtime clock forward
	found          func()        // what others do once a file is found and before it is locked; nil is nothing
}

func newFiles() *files {
	_, r, actor, _, _ := accessFixture()
	f := &files{accessRecording: r, actor: actor, rows: map[uuid.UUID]domain.Asset{}, now: time.Unix(5000, 0).UTC(),
		source: domain.Scope{Kind: domain.ScopeIssue, ID: accessID(4)}, target: domain.Scope{Kind: domain.ScopeIssue, ID: accessID(5)}}
	f.storage = &objects{r: r, held: map[domain.ObjectKey]object{}}
	for _, scope := range []domain.Scope{f.source, f.target} {
		r.hosts[scope.ID] = Host{Scope: scope, WorkspaceID: accessID(8), ProjectID: accessID(6), IssueID: scope.ID}
	}
	return f
}

func (f *files) access() *Access {
	r := f.accessRecording
	return NewAccess(AccessDeps{Hosts: r, Workspaces: accessParents{r, "W"}, Projects: accessParents{r, "P"}, Drafts: accessParents{r, "D"}, Assets: f, Caller: r, Gate: r, Tx: f,
		CredentialClock: accessClock{r, "credential-clock", 11}, Clock: accessClock{r, "audit-clock", 29}})
}

func (f *files) publication() AttachmentPublication {
	return AttachmentPublication{Writer: f, Events: f}
}
func (f *files) sealing() SealingDeps {
	return SealingDeps{Inspector: f.storage, Reader: f.storage, Sealer: f.storage, Validator: f.storage}
}
func (f *files) runtimeNow() time.Time {
	f.now = f.now.Add(f.tick)
	return f.now
}

// as is a request of the account's, or of nobody's once it is zero.
func (f *files) as(t *testing.T) context.Context {
	if f.actor == (shared.Actor{}) {
		return t.Context()
	}
	return shared.WithActor(t.Context(), f.actor)
}

// upload is a text file of the account's on source, whose content is in the
// staging and not confirmed.
func (f *files) upload(id uuid.UUID, content string) domain.Asset {
	key := objectKey('u', id, 1)
	f.storage.held[key] = object{content, "text/plain"}
	h := f.hosts[f.source.ID]
	a := domain.Asset{ID: id, Purpose: domain.IssueAttachment, Name: "report.txt", ContentType: "text/plain", Size: int64(len(content)),
		Placement: h.placement(f.actor.UserID), CreatedAt: time.Unix(1, 0).UTC(), UpdatedAt: time.Unix(1, 0).UTC(), StorageRevision: 1,
		Metadata: domain.StorageMetadata{SchemaVersion: 1, Origin: domain.OriginUpload, Candidates: []domain.Candidate{},
			Staging: &domain.ObjectRecord{Key: key, Phase: domain.ObjectActive, SafeAfter: f.now.Add(time.Hour), Size: int64(len(content)), ContentType: "text/plain"}}}
	f.rows[id] = a
	return cloneAsset(a)
}

// published is upload's file once it is confirmed and bound to source.
func (f *files) published(id uuid.UUID, content string) domain.Asset {
	a := f.upload(id, content)
	at, o := time.Unix(2, 0).UTC(), object{content, "text/plain"}
	key := objectKey('o', id, 2)
	f.storage.held[key] = o
	a.Uploaded, a.BoundAt, a.Metadata.Staging = true, &at, nil
	a.Metadata.Final = &domain.ObjectRecord{Key: key, Phase: domain.ObjectActive, SafeAfter: f.now, Size: a.Size, ContentType: a.ContentType, ETag: o.etag(), SHA256: o.sum()}
	f.rows[id] = a
	return cloneAsset(a)
}

// edit changes the row id as another request would.
func (f *files) edit(id uuid.UUID, change func(*domain.Asset)) {
	a := cloneAsset(f.rows[id])
	change(&a)
	a.StorageRevision++
	f.rows[id] = a
}

// boundMeanwhile makes the file an image that its work item comes to use once
// the file is found.
func (f *files) boundMeanwhile() {
	unbound := func(a *domain.Asset) { a.Purpose, a.BoundAt = domain.IssueDescription, nil }
	f.edit(accessID(30), unbound)
	f.found = func() {
		at := time.Unix(20, 0)
		f.edit(accessID(30), func(a *domain.Asset) { a.BoundAt = &at })
	}
}

func objectKey(kind byte, asset uuid.UUID, n byte) domain.ObjectKey {
	key, err := domain.NewObjectKey(kind, asset, accessID(n))
	if err != nil {
		panic(err)
	}
	return key
}

// cloneAsset shares nothing with a, as a row read again does not.
func cloneAsset(a domain.Asset) domain.Asset {
	for _, record := range []**domain.ObjectRecord{&a.Metadata.Staging, &a.Metadata.Final} {
		if *record != nil {
			held := **record
			*record = &held
		}
	}
	a.Metadata.Candidates = slices.Clone(a.Metadata.Candidates)
	return a
}

func (f *files) WithinTx(ctx context.Context, fn func(context.Context) error) error {
	rows, events := maps.Clone(f.rows), slices.Clone(f.events)
	err := f.accessRecording.WithinTx(ctx, fn)
	if err != nil {
		f.rows, f.events = rows, events
	}
	return err
}

func (f *files) FindAsset(_ context.Context, id uuid.UUID) (domain.Asset, error) {
	a, ok := f.rows[id]
	if err := f.step("find"); err != nil {
		return domain.Asset{}, err
	}
	if !ok {
		return domain.Asset{}, domain.ErrAssetNotFound
	}
	if f.found != nil {
		f.found()
	}
	return cloneAsset(a), nil
}

func (f *files) LockAssets(_ context.Context, ids []uuid.UUID) ([]domain.Asset, error) {
	var out []domain.Asset
	for _, id := range ids {
		if a, ok := f.rows[id]; ok {
			out = append(out, cloneAsset(a))
		}
	}
	return out, f.write("lock")
}

// only are the steps taken that names name.
func (f *files) only(names ...string) []string {
	return slices.DeleteFunc(slices.Clone(f.log), func(step string) bool { return !slices.Contains(names, step) })
}

// write is a step that belongs in a transaction.
func (f *files) write(name string) error {
	if !f.inTx {
		return errors.New(name + " outside a transaction")
	}
	return f.step(name)
}

func (f *files) CreateAsset(_ context.Context, a domain.Asset) (domain.Asset, error) {
	if err := f.write("create"); err != nil {
		return domain.Asset{}, err
	}
	a.StorageRevision = 1
	f.rows[a.ID] = cloneAsset(a)
	return a, nil
}

// SaveAsset is the step "save pending", or "save uploaded" once a is so.
func (f *files) SaveAsset(_ context.Context, a domain.Asset) (domain.Asset, error) {
	name := "save pending"
	if a.Uploaded {
		name = "save uploaded"
	}
	return f.store(name, a, a.StorageRevision)
}

func (f *files) BindAttachment(_ context.Context, in AttachmentBindingWrite) (domain.Asset, error) {
	a := cloneAsset(f.rows[in.AssetID])
	a.BoundAt, a.UpdatedAt, a.UpdatedByID = &in.At, in.At, &in.By
	return f.store("bind", a, in.Revision)
}

func (f *files) store(name string, a domain.Asset, revision int64) (domain.Asset, error) {
	if err := f.write(name); err != nil {
		return domain.Asset{}, err
	}
	if f.rows[a.ID].StorageRevision != revision {
		return domain.Asset{}, domain.ErrAssetScopeChanged
	}
	a.StorageRevision = revision + 1
	f.rows[a.ID] = cloneAsset(a)
	return a, nil
}

func (f *files) Publish(_ context.Context, e shared.Event) error {
	if err := f.write("publish"); err != nil {
		return err
	}
	f.events = append(f.events, e)
	return nil
}

// object is one object's content; its ETag follows from it.
type object struct{ content, contentType string }

func (o object) sum() string {
	sum := sha256.Sum256([]byte(o.content))
	return hex.EncodeToString(sum[:])
}
func (o object) etag() string { return "etag-" + o.sum()[:8] }

// objects is the storage, which is asked in no transaction and outside the
// gate, by a deadline.
type objects struct {
	r         *accessRecording
	held      map[domain.ObjectKey]object
	open      int    // the readers not closed yet
	meanwhile func() // what others do while an object is being sealed; nil is nothing
}

func (s *objects) ask(ctx context.Context, name string) error {
	if _, ok := ctx.Deadline(); !ok || s.r.inTx || s.r.inGate {
		return errors.New(name + " without a deadline, in a transaction or in the gate")
	}
	return s.r.step(name)
}

func (s *objects) Inspect(ctx context.Context, key domain.ObjectKey) (domain.ObjectInfo, error) {
	if err := s.ask(ctx, "head "+string(key.Kind())); err != nil {
		return domain.ObjectInfo{}, err
	}
	o, ok := s.held[key]
	if !ok {
		return domain.ObjectInfo{}, domain.ErrObjectNotFound
	}
	return domain.ObjectInfo{Key: key, Size: int64(len(o.content)), ContentType: o.contentType, ETag: o.etag()}, nil
}

func (s *objects) Open(ctx context.Context, key domain.ObjectKey, etag string) (io.ReadCloser, error) {
	if err := s.ask(ctx, "open "+string(key.Kind())); err != nil {
		return nil, err
	}
	if s.held[key].etag() != etag {
		return nil, domain.ErrObjectChanged
	}
	s.open++
	return openObject{strings.NewReader(s.held[key].content), s}, nil
}

type openObject struct {
	io.Reader
	s *objects
}

func (o openObject) Close() error { o.s.open--; return nil }

func (s *objects) Seal(ctx context.Context, from, to domain.ObjectKey, etag string) (domain.ObjectInfo, error) {
	err := s.ask(ctx, "seal")
	if s.meanwhile != nil {
		s.meanwhile()
	}
	if err != nil {
		return domain.ObjectInfo{}, err
	}
	o := s.held[from]
	if o.etag() != etag {
		return domain.ObjectInfo{}, domain.ErrObjectChanged
	}
	s.held[to] = o
	return domain.ObjectInfo{Key: to, Size: int64(len(o.content)), ContentType: o.contentType, ETag: o.etag()}, nil
}

func (s *objects) Validate(ctx context.Context, r io.Reader, size int64, contentType string, image bool) (domain.ContentProof, error) {
	if err := s.ask(ctx, "validate"); err != nil {
		return domain.ContentProof{}, err
	}
	content, err := io.ReadAll(r)
	if err != nil {
		return domain.ContentProof{}, err
	}
	if int64(len(content)) != size {
		return domain.ContentProof{}, domain.ErrAssetContentInvalid
	}
	proof := domain.ContentProof{SHA256: object{string(content), contentType}.sum()}
	if image {
		width, height := 2, 3
		proof.Width, proof.Height = &width, &height
	}
	return proof, nil
}

func (s *objects) Delete(ctx context.Context, key domain.ObjectKey) error {
	if err := s.ask(ctx, "delete object"); err != nil {
		return err
	}
	delete(s.held, key)
	return nil
}
