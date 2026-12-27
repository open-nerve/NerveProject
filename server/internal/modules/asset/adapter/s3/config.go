package s3

import (
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
)

type Config struct {
	Endpoint, Region, Bucket, Prefix, AccessKeyID, SecretAccessKey, SessionToken string
	UsePathStyle                                                                 bool
	SizeLimit                                                                    int64
	OperationTimeout                                                             time.Duration
}

func (c Config) validate() error {
	// Reuse the pure deployment-format validator. This adapter accepts only
	// resolved credentials, never a secret file or ambient source.
	return (config.S3FilesConfig{Endpoint: c.Endpoint, Region: c.Region, Bucket: c.Bucket, Prefix: c.Prefix, PathStyle: c.UsePathStyle,
		AccessKeyID: c.AccessKeyID, SecretAccessKey: c.SecretAccessKey, SessionToken: c.SessionToken}).Validate()
}
