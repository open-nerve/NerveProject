package asset

import (
	"errors"
	"fmt"
	"log/slog"
	"time"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Bootstrap opens storage first, then constructs the module once all owners
// are available. Storage remains owned by bootstrap until HTTP and jobs stop.
type Deps struct {
	Events       shared.EventPublisher
	Files        Files
	RuntimeNow   func() time.Time
	Transfer     *httpadapter.Deps
	Ports        Provided
	Access       app.AccessDeps
	CallerCheck  app.CallerCheck
	Parents      app.ParentDeletionReader
	Objects      app.ObjectDeleter
	Inventory    app.ObjectLister
	Temporary    app.TemporaryCleaner
	JobTx        shared.TxManager
	ReadTx       shared.TxManager
	UploadSigner app.UploadSigner
	ReadSigner   app.ReadSigner
	Sealing      app.SealingDeps
	PurgeAfter   time.Duration
	// Transfers are the raw transfers' buckets.
	Transfers TransferLimiters
	Logger    *slog.Logger
}

// Files are the files' settings the module goes by; the storage's are the
// storage's own.
type Files struct {
	config.TransferConfig
	UploadTTL, OperationTimeout    time.Duration
	CleanupInterval, CleanupBudget time.Duration
	CleanupBatch                   int
}

type Module struct {
	files                          DelegatedFiles
	transfer                       *httpadapter.Transfer
	limiters                       TransferLimiters
	useCases                       httpadapter.UseCases
	cleanup                        *app.Cleanup
	deleteScope                    *app.DeleteScope
	cleanupInterval, cleanupBudget time.Duration
}

func New(d Deps) (*Module, error) {
	// An address handed out just before a file's deletion must lead to it for
	// as long as the address lives.
	if d.PurgeAfter < domain.MaxReadTTL {
		return nil, fmt.Errorf("cleanup.purge_after: must be at least %s, the longest a signed file address lives, got %s", domain.MaxReadTTL, d.PurgeAfter)
	}
	if d.Events == nil || d.Ports.store == nil || d.Parents == nil || d.Objects == nil || d.Inventory == nil || d.Temporary == nil ||
		d.JobTx == nil || d.ReadTx == nil || d.CallerCheck == nil || d.UploadSigner == nil || d.ReadSigner == nil ||
		d.Sealing.Inspector == nil || d.Sealing.Reader == nil || d.Sealing.Sealer == nil || d.Sealing.Validator == nil {
		return nil, errors.New("asset module lacks lifecycle dependencies")
	}
	if d.RuntimeNow == nil {
		return nil, errors.New("asset module lacks runtime clock")
	}
	if d.Logger == nil {
		return nil, errors.New("asset module lacks a logger")
	}
	if err := d.Files.ValidateTransfers(); err != nil {
		return nil, err
	}
	var transfer *httpadapter.Transfer
	if d.Transfer != nil {
		var err error
		transfer, err = httpadapter.NewTransfer(*d.Transfer)
		if err != nil {
			return nil, err
		}
	}
	d.Access.Assets = d.Ports.store
	access := app.NewAccess(d.Access)
	files := d.Files
	cleanup := app.NewCleanup(app.CleanupDeps{Rows: d.Ports.store, References: d.Ports.store, Locks: d.Ports.store, Writer: d.Ports.store,
		Parents: d.Parents, Objects: d.Objects, Inventory: d.Inventory, Temporary: d.Temporary, Tx: d.JobTx, Clock: d.Access.Clock, RuntimeNow: d.RuntimeNow,
		Batch: files.CleanupBatch, Budget: files.CleanupBudget, OperationTimeout: files.OperationTimeout, PurgeAfter: d.PurgeAfter})
	deletion := app.NewDeleteScope(app.DeleteScopeDeps{Rows: d.Ports.store, Locks: d.Ports.store, Writer: d.Ports.store, Tx: d.JobTx, Batch: files.CleanupBatch, Budget: files.CleanupBudget})
	publication := app.AttachmentPublication{Writer: d.Ports.store, Events: d.Events}
	get := app.NewGet(app.GetDeps{Rows: d.Ports.store, Hosts: d.Access.Hosts, ReadTx: d.ReadTx})
	resolve := app.NewResolveContent(app.ResolveContentDeps{Rows: d.Ports.store, Hosts: d.Access.Hosts, Caller: d.CallerCheck, Signer: d.ReadSigner,
		ReadTx: d.ReadTx, Clock: d.Access.CredentialClock, RuntimeNow: d.RuntimeNow})
	uc := httpadapter.UseCases{
		ListDraftPreparations: app.NewListDraftPreparations(app.ListDraftPreparationsDeps{Rows: d.Ports.store, Hosts: d.Access.Hosts, ReadTx: d.ReadTx}),
		Duplicate: app.NewDuplicate(app.DuplicateDeps{Publication: publication, Rows: d.Ports.store, Creator: d.Ports.store,
			Locks: d.Ports.store, Writer: d.Ports.store, Access: access, Storage: d.Sealing, SizeLimit: files.SizeLimit, OperationTimeout: files.OperationTimeout,
			RuntimeNow: d.RuntimeNow, Logger: d.Logger}),
		Delete: app.NewDelete(app.DeleteDeps{Events: d.Events, Rows: d.Ports.store, Writer: d.Ports.store, Access: access}),
		Complete: app.NewComplete(app.CompleteDeps{Publication: publication, Rows: d.Ports.store, Writer: d.Ports.store, Access: access,
			Storage: d.Sealing, Objects: d.Objects, SizeLimit: files.SizeLimit, OperationTimeout: files.OperationTimeout, RuntimeNow: d.RuntimeNow}),
		Prepare: app.NewPrepare(app.PrepareDeps{Access: access, Rows: d.Ports.store, Signer: d.UploadSigner, Budget: files, SizeLimit: files.SizeLimit,
			UploadTTL: files.UploadTTL, RuntimeNow: d.RuntimeNow}),
		Get: get, ResolveContent: resolve,
	}
	return &Module{files: DelegatedFiles{read: get, open: resolve, access: access, rows: d.Ports.store, size: files.SizeLimit, uc: uc},
		transfer: transfer, limiters: d.Transfers, useCases: uc, cleanup: cleanup, deleteScope: deletion, cleanupInterval: files.CleanupInterval, cleanupBudget: files.CleanupBudget}, nil
}

// TransferLimiters are the raw transfers' buckets by client IP: uploads and
// reads take no unit from each other.
type TransferLimiters struct{ Upload, Read *ratelimit.Bucket }

func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.useCases)
	read := api.TransferMiddleware(m.limiters.Read.Name(), m.limiters.Read)
	if m.transfer != nil {
		m.transfer.Register(router, api.TransferMiddleware(m.limiters.Upload.Name(), m.limiters.Upload), read)
	} else {
		httpadapter.RegisterStorageNamespace(router, read)
	}
}
