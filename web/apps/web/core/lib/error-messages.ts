/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { FieldError } from "@nerve/api-client";
import { ApiError, isUnanswered, NotMadeError, problemCode } from "@/lib/api-error";
import { SessionUnavailableError } from "@/lib/auth/token-manager";

/**
 * The message of every problem code an operation lists in x-problem-codes of api/dist/openapi.yaml, which a
 * test keeps equal to the keys), plus the owned raw-transfer codes in api/storage-local.json
 * (M2 design 3.11, 7.3; M3 design 12 constraint 4: a phase that declares a code adds
 * its message here, in the errors namespace of both languages). Any other code, such as the unauthorized that an
 * operation needing a bearer token can also answer, gets errors.unknown from errorMessageKey.
 */
export const PROBLEM_MESSAGES: Readonly<Record<string, string>> = {
  "asset.not_found": "errors.asset_not_found",
  "asset.scope_changed": "errors.asset_scope_changed",
  "asset.object_missing": "errors.asset_object_missing",
  "asset.content_invalid": "errors.asset_content_invalid",
  "asset.bound": "errors.asset_bound",
  "asset.busy": "errors.asset_busy",
  "asset.storage_unavailable": "errors.asset_storage_unavailable",
  "asset.not_uploaded": "errors.asset_not_uploaded",
  "asset.too_large": "errors.asset_too_large",
  "asset.type_unsupported": "errors.asset_type_unsupported",
  "asset.invalid_signature": "errors.asset_invalid_signature",
  "asset.invalid_upload": "errors.asset_invalid_upload",
  "asset.object_not_found": "errors.asset_object_not_found",
  "asset.object_exists": "errors.asset_object_exists",
  "asset.object_changed": "errors.asset_object_changed",
  "asset.invalid_range": "errors.asset_invalid_range",
  "asset.precondition_failed": "errors.asset_precondition_failed",
  "asset.transfer_timeout": "errors.asset_transfer_timeout",
  "issue.draft_not_found": "errors.draft_not_found",
  "issue.draft_changed": "errors.draft_changed",
  bad_request: "errors.bad_request",
  payload_too_large: "errors.payload_too_large",
  rate_limited: "errors.rate_limited",
  internal_error: "errors.internal_error",
  outcome_unknown: "errors.outcome_unknown",
  validation_failed: "errors.validation_failed",
  server_busy: "errors.server_busy",
  forbidden: "errors.forbidden",
  "identity.signup_disabled": "errors.signup_disabled",
  "identity.email_taken": "errors.email_taken",
  "identity.invalid_credentials": "errors.invalid_credentials",
  "identity.account_deactivated": "errors.account_deactivated",
  "identity.refresh_token_invalid": "errors.refresh_token_invalid",
  "identity.current_password_incorrect": "errors.current_password_incorrect",
  "identity.api_token_not_found": "errors.api_token_not_found",
  "workspace.not_found": "errors.workspace_not_found",
  "workspace.creation_disabled": "errors.workspace_creation_disabled",
  "workspace.slug_taken": "errors.workspace_slug_taken",
  "workspace.member_not_found": "errors.workspace_member_not_found",
  "workspace.own_membership": "errors.workspace_own_membership",
  "workspace.sole_admin": "errors.workspace_sole_admin",
  "workspace.invitation_not_found": "errors.workspace_invitation_not_found",
  "workspace.invitation_responded": "errors.workspace_invitation_responded",
  "workspace.invitation_email_mismatch": "errors.workspace_invitation_email_mismatch",
  "project.identifier_taken": "errors.project_identifier_taken",
  "project.name_taken": "errors.project_name_taken",
  "project.not_found": "errors.project_not_found",
  "project.archived": "errors.project_archived",
  "project.member_not_found": "errors.project_member_not_found",
  "project.own_membership": "errors.project_own_membership",
  "project.role_too_high": "errors.project_role_too_high",
  "project.sole_admin": "errors.project_sole_admin",
  "project.state_name_taken": "errors.project_state_name_taken",
  "project.state_not_found": "errors.project_state_not_found",
  "project.state_last_in_group": "errors.project_state_last_in_group",
  "project.state_default": "errors.project_state_default",
  "project.state_in_use": "errors.project_state_in_use",
  "project.label_name_taken": "errors.project_label_name_taken",
  "project.label_not_found": "errors.project_label_not_found",
  "issue.description_version_not_found": "errors.issue_description_version_not_found",
  "issue.comment_not_found": "errors.issue_comment_not_found",
  "issue.link_not_found": "errors.issue_link_not_found",
  "issue.link_exists": "errors.issue_link_exists",
  "issue.reaction_exists": "errors.issue_reaction_exists",
  "issue.reaction_not_found": "errors.issue_reaction_not_found",
  "issue.not_author": "errors.issue_not_author",
  "issue.not_found": "errors.issue_not_found",
  "issue.archived": "errors.issue_archived",
  "issue.not_archivable": "errors.issue_not_archivable",
  "issue.relation_not_found": "errors.issue_relation_not_found",
  "issue.in_triage": "errors.issue_in_triage",
  "issue.intake_closed": "errors.issue_intake_closed",
  "issue.intake_disabled": "errors.issue_intake_disabled",
  "issue.intake_not_found": "errors.issue_intake_not_found",
  "issue.intake_transition_not_allowed": "errors.issue_intake_transition_not_allowed",
  "planning.cycles_disabled": "errors.planning_cycles_disabled",
  "planning.cycle_not_found": "errors.planning_cycle_not_found",
  "planning.archived": "errors.planning_archived",
  "planning.cycle_completed": "errors.planning_cycle_completed",
  "planning.cycle_not_completed": "errors.planning_cycle_not_completed",
  "planning.cycle_dates_overlap": "errors.planning_cycle_dates_overlap",
  "planning.modules_disabled": "errors.planning_modules_disabled",
  "planning.module_name_taken": "errors.planning_module_name_taken",
  "planning.module_not_closed": "errors.planning_module_not_closed",
  "planning.module_not_found": "errors.planning_module_not_found",
  "planning.module_link_not_found": "errors.planning_module_link_not_found",
  "planning.module_link_exists": "errors.planning_module_link_exists",
  "notification.not_found": "errors.notification_not_found",
  "navigation.view_not_found": "errors.navigation_view_not_found",
  "navigation.views_disabled": "errors.navigation_views_disabled",
  "navigation.favorite_not_found": "errors.navigation_favorite_not_found",
  "navigation.favorite_folder_name_taken": "errors.navigation_favorite_folder_name_taken",
  "webhook.not_found": "errors.webhook_not_found",
  "webhook.url_taken": "errors.webhook_url_taken",
  "webhook.url_not_allowed": "errors.webhook_url_not_allowed",
  "webhook.url_unresolvable": "errors.webhook_url_unresolvable",
  "webhook.limit_reached": "errors.webhook_limit_reached",
  "webhook.delivery_disabled": "errors.webhook_delivery_disabled",
};

/** The message of every FieldError.code, shown under the field it names. */
export const FIELD_ERROR_MESSAGES: Readonly<Record<FieldError["code"], string>> = {
  required: "errors.field.required",
  invalid_format: "errors.field.invalid_format",
  too_short: "errors.field.too_short",
  too_long: "errors.field.too_long",
  out_of_range: "errors.field.out_of_range",
  not_allowed: "errors.field.not_allowed",
  duplicate: "errors.field.duplicate",
  weak_password: "errors.field.weak_password",
  common_password: "errors.field.common_password",
  must_be_future: "errors.field.must_be_future",
  contains_url: "errors.field.contains_url",
};

/**
 * The i18n key of the message for an error of a call to nerve: the message of its problem's code (problemCode), or that
 * nerve could not be reached, or the general one.
 */
export function errorMessageKey(error: unknown): string {
  if (error instanceof NotMadeError) return "errors.not_made";
  const code = problemCode(error);
  const unreachable = code === undefined && (error instanceof SessionUnavailableError || isUnanswered(error));
  return unreachable ? "errors.unreachable" : problemMessageKey(code);
}

/** errorMessageKey, of a change: one that brought no answer may have been made, and nobody knows. */
export function changeMessageKey(error: unknown): string {
  return isUnanswered(error) ? problemMessageKey("outcome_unknown") : errorMessageKey(error);
}

/**
 * The i18n key of the message of nerve's problem code, the one errorMessageKey gives nerve's refusal by it, or the
 * general one: a refusal the page foresees and does not send says the same sentence (P7b spec 2.4, R4).
 */
export function problemMessageKey(code: string | undefined): string {
  return PROBLEM_MESSAGES[code ?? ""] ?? "errors.unknown";
}

/** The i18n keys of the messages for the fields a problem names, by field. */
export function fieldErrorKeys(error: unknown): Partial<Record<string, string>> {
  if (!(error instanceof ApiError)) return {};
  return Object.fromEntries((error.problem?.errors ?? []).map((e) => [e.field, FIELD_ERROR_MESSAGES[e.code]]));
}

/**
 * Whether a form with the given fields shows an error of a call to nerve above it: unless every field the
 * error names is one of them, whose messages show under the fields. An error that names a field the form
 * does not have would otherwise show nothing.
 */
export function needsErrorBanner(error: unknown, fields: readonly string[]): boolean {
  const named = Object.keys(fieldErrorKeys(error));
  return named.length === 0 || named.some((field) => !fields.includes(field));
}
