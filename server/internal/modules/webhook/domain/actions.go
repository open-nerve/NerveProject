// Package domain holds the webhook module's rules (M8 design 3.4–3.6,
// 3.10; M8 P2b spec §2.6): its actions, the keys of its rows in the access
// module's rule table; a webhook's URL as it is stored; its secret; a
// webhook, a change of it, who owns it and whether it is on; and the
// module's errors.
package domain

import "github.com/open-nerve/NerveProject/server/internal/shared"

// The webhook module's actions (M8 design 3.10, M8 P2b spec §2.6): a
// workspace's webhooks are its admins' alone, read (list and get) and
// written (create, change, delete, a new secret; P2c's test delivery).
// That another admin's change makes him the owner is the module's own rule
// (Webhook.Apply, R5).
const (
	ActionRead  shared.Action = "webhook.read"
	ActionWrite shared.Action = "webhook.write"
)

// Actions lists the module's actions. bootstrap's test holds the union of
// every module's Actions equal to the rule table's keys (M3 design 3.4).
func Actions() []shared.Action {
	return []shared.Action{ActionRead, ActionWrite}
}
