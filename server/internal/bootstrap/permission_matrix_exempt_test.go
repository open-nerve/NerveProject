package bootstrap

// matrixExempt is what has no row, each entry for its reason (M3 design
// 9.2: every operation but the account-level and the public ones).
var matrixExempt = matrixExemptions{
	modules: []string{
		// Account-level (M2): each operation acts on the caller's own
		// account, sessions or tokens, and no workspace or project role
		// decides it.
		"identity",
		// Public: it describes this instance to anyone, with a token or
		// without.
		"instance",
		// Account-level, as identity (M8 design 3.10): the caller reads his
		// own call log, which no workspace or project role decides.
		"audit",
	},
	public: map[string]string{
		// The link's token stands for a credential (M3 design 3.8).
		"getWorkspaceInvitation": "TestTheInvitationLinkAnswersEveryCallerAlike",
	},
	notTargets: map[notTarget]string{
		{"/api/v0/workspace-slugs/{slug}", "{slug}"}: "a slug asked about, not a workspace: the answer is the same for every caller",
		{"/api/v0/workspace-invitations/{invitation_id}/accept", "{invitation_id}"}: "account level: each column answers an invitation " +
			"to its own address (ownInvitation), or acme's newcomer's, whatever workspace its column targets",
		{"/api/v0/workspace-invitations/{invitation_id}/decline", "{invitation_id}"}: "account level, as accept",
		{"/api/v0/workspaces/{slug}/project-identifiers/{identifier}", "{identifier}"}: "an identifier asked about, not a row: " +
			"its {slug} is still its column's workspace",
	},
	forbidden: map[string]string{
		// Their rows read a file of the workspace, which each of its roles
		// may; one of a work item is refused to who sees its public project
		// and is no member of it.
		"getAsset":            "TestAWorkItemsFileIsRefusedOutsideItsPublicProject",
		"resolveAssetContent": "TestAWorkItemsFileIsRefusedOutsideItsPublicProject",
		// A valid personal token cannot stand for a browser session on
		// these own-account operations, regardless of workspace roles.
		"presentConsent":        "TestOAuthManagementRequiresSession",
		"verifyConsent":         "TestOAuthManagementRequiresSession",
		"decideConsent":         "TestOAuthManagementRequiresSession",
		"listConnections":       "TestOAuthManagementRequiresSession",
		"getConnection":         "TestOAuthManagementRequiresSession",
		"disconnectConnection":  "TestOAuthManagementRequiresSession",
		"listApprovals":         "TestMCPApprovalRequiresSession",
		"presentApproval":       "TestMCPApprovalRequiresSession",
		"verifyApproval":        "TestMCPApprovalRequiresSession",
		"prepareDestination":    "TestMCPApprovalRequiresSession",
		"listConnectionHistory": "TestMCPApprovalRequiresSession",
		"handoffApproval":       "TestMCPApprovalRequiresSession",
		"decideApproval":        "TestMCPApprovalRequiresSession",
	},
}

// matrixExemptions are the operations without a row. modules exempts every
// operation of a module: every other operation of the contract has a row,
// so a module that adds operations is in the matrix unless it is listed,
// and an entry that no operation carries is reported, so a misspelled one
// fails. public exempts one public operation of a module the matrix
// covers, by its operationId, naming the test that stands for its row: its
// route runs no authentication (httpserver's PublicOperations), so every
// column would call it as nobody and the cells could not tell the columns
// apart. The test calls it with every column's token and without one, and
// wants one answer. An operation that needs a token cannot be listed.
// notTargets are the parameters of paths that name nothing a column's cell
// must aim at, each with its reason: targetViolation passes over the
// parameter listed, still checks the path's other parameters, and reports
// any parameter it does not know. forbidden are the operations that refuse a
// caller for his role though none of their cells does
// (TestAnOperationDeclaresForbiddenOnlyWhenACallerIsAnsweredIt).
type matrixExemptions struct {
	modules    []string
	public     map[string]string    // operationId → the test that stands for its row
	notTargets map[notTarget]string // a path's parameter → why it is no column's target
	forbidden  map[string]string    // operationId → the test that has a caller refused where no cell does
}

// notTarget is a parameter of a path, both as the contract spells them.
type notTarget struct{ path, param string }
