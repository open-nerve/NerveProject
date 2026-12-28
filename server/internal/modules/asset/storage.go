package asset

import (
	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
)

// The ports a storage driver implements (adapter/local, adapter/s3), which
// bootstrap chooses.
type (
	UploadSigner     = app.UploadSigner
	ReadSigner       = app.ReadSigner
	ObjectInspector  = app.ObjectInspector
	ObjectReader     = app.ObjectReader
	ObjectSealer     = app.ObjectSealer
	ObjectDeleter    = app.ObjectDeleter
	ObjectLister     = app.ObjectLister
	TemporaryCleaner = app.TemporaryCleaner
)

// SealingDeps are the driver's half of publishing a file, and the check of
// its content.
type SealingDeps = app.SealingDeps

// TransferDeps are the raw transfers' that nerve serves itself, which only
// the local driver needs.
type TransferDeps = httpadapter.Deps

// MAC signs the addresses of those transfers.
type MAC = app.MAC
