/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useRef } from "react";
import { useForm, type UseFormSetError } from "react-hook-form";
import type { OrganizationSize, SlugAvailability, Workspace, WorkspaceCreate } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { problemCode } from "@/lib/api-error";
import { FIELD_ERROR_MESSAGES, fieldErrorKeys, needsErrorBanner } from "@/lib/error-messages";
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";
// local imports
import { useWorkspaceNameRule } from "./use-workspace-name-rule";

/** A creation form's values: no size until one is chosen (null, which keeps a select of sizes controlled). */
export type CreationForm = Pick<WorkspaceCreate, "name" | "slug"> & { organization_size: OrganizationSize | null };

/** The slug that text typed into a slug's field makes, as the field shows it and the form sends it. */
export const slugFrom = (text: string): string => text.toLowerCase().replace(/ /g, "-");

/** The longest slug nerve takes. */
const SLUG_LIMIT = 48;

/**
 * The slug a workspace's name gives, of what nerve takes in one: its letters a to z, without their accents, its digits
 * and _, with one - for each run of spaces and punctuation between them; none for a name of other letters alone.
 */
export const slugOfName = (name: string): string =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/(?![a-z0-9])[\p{L}\p{M}\p{N}]/gu, "")
    .replace(/[^a-z0-9_]+/g, "-")
    .replace(/^-/, "")
    .slice(0, SLUG_LIMIT)
    .replace(/-$/, "");

/** The fields of the creation's form that nerve may refuse, each with the i18n key of the message under it. */
type CreationFields = Partial<Record<"name" | "slug", string>>;

/** What the creation's form shows of nerve's refusal: under the fields it names, or its reason in a toast. */
export type CreationRefusal = { kind: "fields"; fields: CreationFields } | { kind: "toast" };

/** Why nerve says a slug cannot name a new workspace (SlugAvailability.reason). */
type SlugUnavailable = NonNullable<SlugAvailability["reason"]>;

/** How a creation ends: the workspace created, or none, its slug unavailable. */
type Attempt = { kind: "created"; workspace: Workspace } | { kind: "unavailable"; reason: SlugUnavailable };

/** The message under the slug, by why nerve says it cannot name a new workspace. */
const SLUG_MESSAGES: Record<SlugUnavailable, string> = {
  taken: "workspace_creation.errors.validation.url_already_taken",
  reserved: "workspace_creation.errors.validation.url_reserved",
  invalid: "workspace_creation.errors.validation.url_alphanumeric",
};

/** The fields of the creation's form, under which nerve's field errors show. */
const FIELDS: readonly (keyof CreationFields)[] = ["name", "slug"];

/**
 * The slug's own messages in place of those fieldErrorKeys gives any field for two of nerve's codes: a reserved slug
 * is not allowed; one of other characters, not of the format.
 */
const SLUG_FIELD_MESSAGES: Partial<Record<string, string>> = {
  [FIELD_ERROR_MESSAGES.not_allowed]: SLUG_MESSAGES.reserved,
  [FIELD_ERROR_MESSAGES.invalid_format]: SLUG_MESSAGES.invalid,
};

/**
 * nerve's refusal of a creation (M3 design 2 W1), as the form shows it: a slug taken after its check, under the slug;
 * field errors under the form's fields when they name only those (needsErrorBanner); else nerve's reason in a toast.
 */
export function creationRefusal(error: unknown): CreationRefusal {
  if (problemCode(error) === "workspace.slug_taken") return { kind: "fields", fields: { slug: SLUG_MESSAGES.taken } };
  if (needsErrorBanner(error, FIELDS)) return { kind: "toast" };
  const { name, slug } = fieldErrorKeys(error);
  return { kind: "fields", fields: { name, slug: slug && (SLUG_FIELD_MESSAGES[slug] ?? slug) } };
}

/**
 * Creates a workspace from a creation form's values (M3 design 2 W1, 3.10): asks nerve first whether the slug can name
 * it, and creates it only then, with the fields of WorkspaceCreate the form has; shows nerve's refusal under the fields
 * it names (the form's setError), else in a toast; says so once created. Gives the workspace created, or undefined
 * when it was not, or when the tab moved to another account meanwhile: the page is that account's then, and goes no
 * further (M3 design 7.1).
 */
export function useCreateWorkspace(): (
  form: CreationForm,
  setError: UseFormSetError<CreationForm>
) => Promise<Workspace | undefined> {
  const { checkWorkspaceSlug, createWorkspace } = useWorkspace();
  const { t } = useTranslation();
  const toastRefusal = useRefusalToast();

  // the slug's check decides: an unavailable slug is not sent
  const attempt = async (form: CreationForm): Promise<Attempt> => {
    const availability = await checkWorkspaceSlug(form.slug);
    if (!availability.available) return { kind: "unavailable", reason: availability.reason ?? "taken" };
    const data: WorkspaceCreate = {
      name: form.name,
      slug: form.slug,
      organization_size: form.organization_size ?? undefined,
    };
    return { kind: "created", workspace: await createWorkspace(data) };
  };

  return async (form, setError) => {
    // nerve's reasons, each under the field it is about
    const refused = (fields: CreationFields) => {
      if (fields.name) setError("name", { type: "server", message: t(fields.name) });
      if (fields.slug) setError("slug", { type: "server", message: t(fields.slug) });
    };
    let workspace: Workspace | undefined;
    await followInSession(() => attempt(form), {
      done: (outcome) => {
        if (outcome.kind === "unavailable") {
          refused({ slug: SLUG_MESSAGES[outcome.reason] });
          return;
        }
        workspace = outcome.workspace;
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("workspace_creation.toast.success.title"),
          message: t("workspace_creation.toast.success.message"),
        });
      },
      failed: (error) => {
        const refusal = creationRefusal(error);
        if (refusal.kind === "fields") refused(refusal.fields);
        else toastRefusal(error);
      },
    });
    return workspace;
  };
}

/**
 * A creation form (M3 design 2 W1, 7.4), which /create-workspace and the onboarding's creation step each lay out their
 * own way: the form, empty as it opens; formRef, the ref of the form's element, by which the first field refused takes
 * the focus (useRefusedFocus); the rules of its fields; onNameChange, by which the name typed gives the slug
 * (slugOfName) until the caller types one of his own; and the submit, which creates the workspace (useCreateWorkspace)
 * and hands it, with the values sent, to onCreated. The form stays busy until onCreated has settled, so that no second
 * click checks the new workspace's slug again.
 */
export function useCreationForm(onCreated: (workspace: Workspace, values: CreationForm) => Promise<void>) {
  const { t } = useTranslation();
  const create = useCreateWorkspace();
  const form = useForm<CreationForm>({
    defaultValues: { name: "", slug: "", organization_size: null },
    mode: "onChange",
    shouldFocusError: false,
  });
  // the first field refused takes the focus once its message shows (useRefusedFocus), not react-hook-form's before
  const formRef = useRefusedFocus<HTMLFormElement>(form.formState.submitCount);
  const slugTyped = useRef(false);
  const rules = {
    name: { validate: useWorkspaceNameRule() },
    slug: {
      required: t("common.errors.required"),
      maxLength: { value: SLUG_LIMIT, message: t("workspace_creation.errors.validation.url_length") },
      onChange: () => {
        slugTyped.current = true;
      },
      onBlur: () => {
        if (!form.getValues("slug")) void form.trigger("slug");
      },
    },
    organization_size: { required: t("common.errors.required") },
  };
  // A name may give no slug: that is said once the slug's field is left, or the form sent, not while the name is typed.
  // What was said of a slug is not said of the next one the name gives.
  const onNameChange = (name: string) => {
    const slug = slugOfName(name);
    if (slugTyped.current || slug === form.getValues("slug")) return;
    form.setValue("slug", slug);
    form.clearErrors("slug");
  };
  const submit = form.handleSubmit(async (values) => {
    const created = await create(values, form.setError);
    if (created) await onCreated(created, values);
  });
  return { form, formRef, rules, onNameChange, submit };
}
