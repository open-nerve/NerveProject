package domain

import (
	"time"
	"uuid"
)

// Cycle is a cycle of a project as the module stores it (M6 P1 spec 2.2): its
// status is not stored but read from its dates on the project's day
// (StatusOf).
type Cycle struct {
	ID, ProjectID, WorkspaceID uuid.UUID
	Name, Description          string
	Dates                      Dates
	OwnedByID                  *uuid.UUID
	SortOrder                  float64
	ArchivedAt                 *time.Time
	CreatedAt, UpdatedAt       time.Time
	CreatedByID, UpdatedByID   *uuid.UUID
}

// ReadCycle is a cycle as the module answers it: with its status on the
// project's day.
type ReadCycle struct {
	Cycle
	Status Status
}

// NewCycle is a cycle as a creation gives it (createCycle's body).
type NewCycle struct {
	Name, Description string
	Dates             Dates
}

// CheckNewCycle is n with its name cleaned, or every problem of its values,
// as validation_failed: checked before anything is read (M6 P1 spec R2).
func CheckNewCycle(n NewCycle) (NewCycle, error) {
	name, problem := CleanName(n.Name)
	n.Name = name
	if err := invalid(problem, checkDescription(n.Description), CheckDates(n.Dates)); err != nil {
		return NewCycle{}, err
	}
	return n, nil
}
