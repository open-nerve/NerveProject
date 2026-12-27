package config

import (
	"errors"
	"log/slog"
	"strings"
	"time"
)

// MaxFileSize is the most files.size_limit may be: the asset module's
// MaxObjectSize, which the platform cannot take from it.
const MaxFileSize int64 = 100 << 20

// TransferConfig bounds raw file transfers, apart from ordinary JSON requests:
// how large a file may be, how fast it must come, and how many come at once,
// uploads and reads each on their own. SizeLimit is also reported by the
// instance API.
type TransferConfig struct {
	SizeLimit                 int64         `koanf:"size_limit"`
	MinTransferBytesPerSecond int64         `koanf:"min_transfer_bytes_per_second"`
	TransferGrace             time.Duration `koanf:"transfer_grace"`
	TransferIdleTimeout       time.Duration `koanf:"transfer_idle_timeout"`
	MaxTransferDuration       time.Duration `koanf:"max_transfer_duration"`
	MaxConcurrentUploads      int           `koanf:"max_concurrent_uploads"`
	MaxConcurrentReads        int           `koanf:"max_concurrent_reads"`
}

// FilesConfig is the files' settings: their transfers', the storage's and the
// cleanup's.
type FilesConfig struct {
	TransferConfig   `koanf:",squash"`
	UploadTTL        time.Duration    `koanf:"upload_ttl"`
	OperationTimeout time.Duration    `koanf:"operation_timeout"`
	CleanupInterval  time.Duration    `koanf:"cleanup_interval"`
	CleanupBatch     int              `koanf:"cleanup_batch"`
	CleanupBudget    time.Duration    `koanf:"cleanup_budget"`
	Driver           string           `koanf:"driver"`
	Local            LocalFilesConfig `koanf:"local"`
	S3               S3FilesConfig    `koanf:"s3"`
	UploadRate       BucketConfig     `koanf:"upload_rate"`
	ReadRate         BucketConfig     `koanf:"read_rate"`
}

type LocalFilesConfig struct {
	Root string `koanf:"root"`
}

// ValidateTransfers checks the ranges Load checks: for whoever builds the
// transfers from settings that were not loaded.
func (c TransferConfig) ValidateTransfers() error {
	return problems(c.validateSizeLimit, c.validateTransfers)
}

// TransferBudget is how long the transfer of a file of size bytes may take in
// all. Checking the ranges first keeps its integer arithmetic safe, even for
// directly constructed settings.
func (c TransferConfig) TransferBudget(size int64) (time.Duration, error) {
	if err := c.ValidateTransfers(); err != nil {
		return 0, err
	}
	if size < 1 || size > MaxFileSize {
		return 0, errors.New("invalid file transfer budget")
	}
	// SizeLimit only limits new uploads. Previously stored objects may be larger;
	// they can still be read within the administrator's explicit duration cap.
	return min(c.budget(size), c.MaxTransferDuration), nil
}

// budget is the grace and the time size bytes take at the lowest rate, in
// whole seconds.
func (c TransferConfig) budget(size int64) time.Duration {
	seconds := size / c.MinTransferBytesPerSecond
	if size%c.MinTransferBytesPerSecond != 0 {
		seconds++
	}
	return c.TransferGrace + time.Duration(seconds)*time.Second
}

func (c TransferConfig) validateSizeLimit(fail failFunc) {
	if !c.sized() {
		fail("files.size_limit", "must be from 1 to %d, got %d", MaxFileSize, c.SizeLimit)
	}
}

func (c TransferConfig) sized() bool { return c.SizeLimit >= 1 && c.SizeLimit <= MaxFileSize }

func (c TransferConfig) validateTransfers(fail failFunc) {
	paced := c.MinTransferBytesPerSecond >= 1024 && c.MinTransferBytesPerSecond <= 1<<30
	if !paced {
		fail("files.min_transfer_bytes_per_second", "must be from 1024 to 1073741824, got %d", c.MinTransferBytesPerSecond)
	}
	graced := c.TransferGrace > 0 && c.TransferGrace <= time.Minute
	if !graced {
		fail("files.transfer_grace", "must be positive and at most 1m, got %s", c.TransferGrace)
	}
	if c.TransferIdleTimeout <= 0 || c.TransferIdleTimeout > time.Minute {
		fail("files.transfer_idle_timeout", "must be positive and at most 1m, got %s", c.TransferIdleTimeout)
	}
	if c.MaxTransferDuration <= 0 || c.MaxTransferDuration > time.Hour {
		fail("files.max_transfer_duration", "must be positive and at most 1h, got %s", c.MaxTransferDuration)
	}
	if c.sized() && paced && graced && c.MaxTransferDuration > 0 {
		if budget := c.budget(c.SizeLimit); budget > c.MaxTransferDuration {
			fail("files.max_transfer_duration", "must cover the maximum file's transfer budget (%s), got %s", budget, c.MaxTransferDuration)
		}
	}
	for _, slots := range []struct {
		key   string
		value int
	}{{"max_concurrent_uploads", c.MaxConcurrentUploads}, {"max_concurrent_reads", c.MaxConcurrentReads}} {
		if slots.value < 1 || slots.value > 256 {
			fail("files."+slots.key, "must be from 1 to 256, got %d", slots.value)
		}
	}
}

func (c FilesConfig) validate(fail failFunc) {
	for _, bound := range []struct {
		key                 string
		value, lower, upper time.Duration
	}{
		{"upload_ttl", c.UploadTTL, 10 * time.Second, 15 * time.Minute},
		{"operation_timeout", c.OperationTimeout, time.Second, 10 * time.Second},
		{"cleanup_interval", c.CleanupInterval, time.Minute, 24 * time.Hour},
		{"cleanup_budget", c.CleanupBudget, time.Second, 30 * time.Second},
	} {
		if bound.value < bound.lower || bound.value > bound.upper {
			fail("files."+bound.key, "must be from %s to %s, got %s", bound.lower, bound.upper, bound.value)
		}
	}
	if c.CleanupBatch < 1 || c.CleanupBatch > 1000 {
		fail("files.cleanup_batch", "must be from 1 to 1000, got %d", c.CleanupBatch)
	}
	c.validateSizeLimit(fail)
	switch c.Driver {
	case "local":
		if strings.TrimSpace(c.Local.Root) == "" || strings.ContainsRune(c.Local.Root, 0) {
			fail("files.local.root", "must be a nonempty directory path")
		}
		c.S3.validateCredentials(false, fail)
	case "s3":
		c.S3.validate(fail)
	default:
		fail("files.driver", "must be local or s3")
	}
	c.validateTransfers(fail)
	c.UploadRate.validate("files.upload_rate", fail)
	c.ReadRate.validate("files.read_rate", fail)
}

func (c LocalFilesConfig) LogValue() slog.Value {
	return slog.GroupValue(slog.Bool("root_set", c.Root != ""))
}

func (c FilesConfig) LogValue() slog.Value {
	return slog.GroupValue(
		slog.Duration("upload_ttl", c.UploadTTL), slog.Duration("operation_timeout", c.OperationTimeout),
		slog.Duration("cleanup_interval", c.CleanupInterval), slog.Int("cleanup_batch", c.CleanupBatch), slog.Duration("cleanup_budget", c.CleanupBudget),
		slog.Int64("size_limit", c.SizeLimit), slog.String("driver", c.Driver), slog.Any("local", c.Local), slog.Any("s3", c.S3),
		slog.Int64("min_transfer_bytes_per_second", c.MinTransferBytesPerSecond),
		slog.Duration("transfer_grace", c.TransferGrace), slog.Duration("transfer_idle_timeout", c.TransferIdleTimeout),
		slog.Duration("max_transfer_duration", c.MaxTransferDuration),
		slog.Int("max_concurrent_uploads", c.MaxConcurrentUploads), slog.Any("upload_rate", c.UploadRate),
		slog.Int("max_concurrent_reads", c.MaxConcurrentReads), slog.Any("read_rate", c.ReadRate),
	)
}
