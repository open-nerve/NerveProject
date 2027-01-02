// Package mcp owns the delegated task contracts. No transport is activated
// by loading the inventory.
package mcp

import "github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"

type Catalog = domain.Catalog

// Contracts provides definitions for coverage checks and directory projection.
type Contracts struct{}

func (Contracts) Inventory() Catalog { return domain.Inventory() }

type (
	Binding    = domain.Binding
	Current    = domain.Current
	Delegation = domain.Delegation
	Limit      = domain.Limit
	Choices    = domain.Choices
)

type Tool = domain.Tool
type Branch = domain.Branch
type Argument = domain.Argument

func (Contracts) Released() Catalog { return domain.Released() }

func (Contracts) WorkspaceOnly(right string) bool { return domain.WorkspaceOnly(right) }
func (Contracts) AdminCatalog() Catalog           { return domain.AdminCatalog() }

func (Contracts) PersonalCatalog() Catalog { return domain.PersonalCatalog() }
