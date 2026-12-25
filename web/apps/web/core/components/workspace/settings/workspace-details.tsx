/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
import { useParams } from "react-router";
// Nerve Imports
import { Field, FieldError } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import {
  ORGANIZATION_SIZE,
  ORGANIZATION_SIZE_I18N_LABEL,
  EUserPermissions,
  EUserPermissionsLevel,
} from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import type { OrganizationSize, Workspace, WorkspaceUpdate } from "@nerve/api-client";
import { CustomSelect } from "@nerve/ui";
import { cn } from "@nerve/utils";
// components
import { WorkspaceLogo } from "@/components/workspace/logo";
import { ImageUploadModal } from "@/components/assets/image-upload-modal";
import { ProfileImageRetry } from "@/components/assets/profile-image";
import { TimezoneSelect } from "@/components/global/timezone-select";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUserPermissions } from "@/hooks/store/user";
import { useCopyLink } from "@/hooks/use-copy-link";
import { useRouteWorkspace } from "@/hooks/use-route-workspace";
// components
import { DeleteWorkspaceSection } from "@/components/workspace/delete-workspace-section";
import { useWorkspaceNameRule } from "@/components/workspace/use-workspace-name-rule";
// lib
import { useFormRefusal } from "@/lib/form-refusal";
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";

/**
 * The form's values: what an admin may change of the workspace. The size is null while the workspace has none, which
 * nerve's WorkspaceUpdate cannot set: the select holds a value from the start (undefined would leave it uncontrolled).
 */
type TWorkspaceForm = Required<Pick<WorkspaceUpdate, "name" | "timezone">> & {
  organization_size: OrganizationSize | null;
};

/** The fields the form shows nerve's refusal under. */
const FIELDS = ["name"] as const;

/** The form's values for a workspace; a size the form does not offer (none was given) shows as none. */
const formValues = (workspace: Pick<Workspace, "name" | "organization_size" | "timezone">): TWorkspaceForm => ({
  name: workspace.name,
  organization_size: ORGANIZATION_SIZE.find((size) => size === workspace.organization_size) ?? null,
  timezone: workspace.timezone,
});

export const WorkspaceDetails = observer(function WorkspaceDetails() {
  // states
  const [isLoading, setIsLoading] = useState(false);
  const [imageWorkspace, setImageWorkspace] = useState<string>();
  // router: the address's workspace, as the caller's list has it (the wrapper shows the page once it has)
  const { workspaceSlug } = useParams();
  // store hooks
  const { updateWorkspace } = useWorkspace();
  const workspace = useRouteWorkspace();
  const { allowPermissions } = useUserPermissions();
  const { t } = useTranslation();
  const refuse = useFormRefusal(FIELDS, {});
  const nameRule = useWorkspaceNameRule();
  const copyLink = useCopyLink();

  // form info
  const {
    handleSubmit,
    control,
    reset,
    setError,
    watch,
    formState: { errors, submitCount },
  } = useForm<TWorkspaceForm>({
    defaultValues: workspace ? formValues(workspace) : { name: "", organization_size: "2-10", timezone: "UTC" },
    shouldFocusError: false,
  });
  // the first field refused takes the focus once its message shows (useRefusedFocus), not react-hook-form's before
  const formRef = useRefusedFocus<HTMLDivElement>(submitCount);

  // the fields the form edits, which nerve's WorkspaceUpdate takes; the page follows the change only in the session it
  // was sent in (M3 design 7.1)
  const onSubmit = async (formData: TWorkspaceForm) => {
    if (!workspace) return;

    setIsLoading(true);

    const payload: WorkspaceUpdate = {
      name: formData.name,
      organization_size: formData.organization_size ?? undefined,
      timezone: formData.timezone,
    };

    await followInSession(() => updateWorkspace(workspace.slug, payload), {
      done: (updated) => {
        if (updated)
          setToast({
            title: t("toast.success"),
            type: TOAST_TYPE.SUCCESS,
            message: t("workspace_settings.settings.general.updated"),
          });
      },
      failed: (error) => refuse(error, (field, message) => setError(field, { type: "server", message })),
    });
    setIsLoading(false);
  };

  const handleCopyUrl = () => {
    if (!workspace) return;
    void copyLink(workspace.slug, t("workspace_settings.settings.general.url_copied"));
  };

  const workspaceID = workspace?.id;
  const workspaceName = workspace?.name;
  const workspaceSize = workspace?.organization_size;
  const workspaceZone = workspace?.timezone;
  useEffect(() => {
    if (workspaceID && workspaceName !== undefined && workspaceZone !== undefined)
      reset(formValues({ name: workspaceName, organization_size: workspaceSize ?? null, timezone: workspaceZone }));
  }, [workspaceID, workspaceName, workspaceSize, workspaceZone, reset]);
  useEffect(() => setImageWorkspace(undefined), [workspaceID]);

  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE, workspaceSlug);

  if (!workspace) return null;
  const logoLabel = t(
    workspace.logo_asset_id
      ? "workspace_settings.settings.general.edit_logo"
      : "workspace_settings.settings.general.upload_logo"
  );
  const logo = (
    <WorkspaceLogo
      source={{ kind: "workspace", workspaceID: workspace.id }}
      name={workspace.name}
      classNames="size-14 text-24"
    />
  );

  return (
    <>
      <ImageUploadModal
        key={workspace.id}
        isOpen={imageWorkspace === workspace.id}
        title={logoLabel}
        target={{ purpose: "WORKSPACE_LOGO", scope: { kind: "workspace", id: workspace.id } }}
        currentImage={logo}
        canRemove={!!workspace.logo_asset_id}
        onSubmit={async (asset) => {
          await updateWorkspace(workspace.slug, { logo_asset_id: asset?.id ?? null });
        }}
        onClose={() => setImageWorkspace(undefined)}
      />
      <div ref={formRef} className={cn("flex w-full flex-col gap-y-7", { "opacity-60": !isAdmin })}>
        <div className="flex items-center gap-5">
          <div className="flex shrink-0 flex-col gap-1">
            {isAdmin ? (
              <button
                type="button"
                aria-label={logoLabel}
                className="rounded-md focus-visible:outline-2 focus-visible:outline-accent-strong"
                onClick={() => setImageWorkspace(workspace.id)}
              >
                {logo}
              </button>
            ) : (
              logo
            )}
          </div>
          <div className="flex flex-col gap-1">
            <div className="mb:-my-5 text-h5-semibold leading-6">{watch("name")}</div>
            <button type="button" onClick={handleCopyUrl} className="text-left text-body-xs-regular tracking-tight">{`${
              typeof window !== "undefined" && window.location.origin.replace("http://", "").replace("https://", "")
            }/${workspace.slug}`}</button>
            {isAdmin && (
              <button
                type="button"
                className="text-left text-caption-sm-medium text-accent-primary"
                onClick={() => setImageWorkspace(workspace.id)}
              >
                {logoLabel}
              </button>
            )}
            <ProfileImageRetry source={{ kind: "workspace", workspaceID: workspace.id }} />
          </div>
        </div>
        <div className="flex flex-col gap-7">
          <div className="grid-col grid w-full grid-cols-1 items-center justify-between gap-10 xl:grid-cols-2 2xl:grid-cols-3">
            <div className="flex flex-col gap-2">
              <h4 className="text-body-sm-medium text-tertiary">{t("workspace_settings.settings.general.name")}</h4>
              <Controller
                control={control}
                name="name"
                rules={{ validate: nameRule }}
                render={({ field: { value, onChange, ref } }) => (
                  <Field name="name" invalid={Boolean(errors.name)}>
                    <InputGroup size="2xl">
                      <Input
                        size="2xl"
                        id="name"
                        name="name"
                        type="text"
                        value={value}
                        onChange={onChange}
                        ref={ref}
                        placeholder={t("workspace_settings.settings.general.name")}
                        disabled={!isAdmin}
                      />
                    </InputGroup>
                    {errors.name?.message && (
                      <FieldError match size="lg">
                        {errors.name.message}
                      </FieldError>
                    )}
                  </Field>
                )}
              />
            </div>
            <div className="flex flex-col gap-2">
              <h4 className="text-body-sm-medium text-tertiary">
                {t("workspace_settings.settings.general.company_size")}
              </h4>
              <Controller
                name="organization_size"
                control={control}
                render={({ field: { value, onChange } }) => (
                  <CustomSelect
                    value={value}
                    onChange={onChange}
                    label={
                      value
                        ? t(ORGANIZATION_SIZE_I18N_LABEL[value])
                        : t("workspace_settings.settings.general.errors.company_size.select_a_range")
                    }
                    buttonClassName="border border-subtle bg-layer-2 !shadow-none !rounded-md"
                    input
                    disabled={!isAdmin}
                  >
                    {ORGANIZATION_SIZE.map((item) => (
                      <CustomSelect.Option key={item} value={item}>
                        {t(ORGANIZATION_SIZE_I18N_LABEL[item])}
                      </CustomSelect.Option>
                    ))}
                  </CustomSelect>
                )}
              />
            </div>
            <div className="flex flex-col gap-2">
              <h4 className="text-body-sm-medium text-tertiary">{t("workspace_settings.settings.general.url")}</h4>
              <Field name="url">
                <InputGroup size="2xl">
                  <Input
                    size="2xl"
                    id="url"
                    name="url"
                    type="url"
                    value={`${
                      typeof window !== "undefined" &&
                      window.location.origin.replace("http://", "").replace("https://", "")
                    }/${workspace.slug}`}
                    readOnly
                    disabled
                  />
                </InputGroup>
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              <h4 className="text-body-sm-medium text-tertiary">
                {t("workspace_settings.settings.general.workspace_timezone")}
              </h4>
              <Controller
                name="timezone"
                control={control}
                render={({ field: { value, onChange } }) => (
                  <>
                    <TimezoneSelect value={value} onChange={onChange} disabled={!isAdmin} />
                  </>
                )}
              />
            </div>
          </div>
        </div>
        {isAdmin && (
          <div className="flex items-center justify-between py-2">
            <Button
              variant="primary"
              size="lg"
              onClick={(e) => {
                void handleSubmit(onSubmit)(e);
              }}
              loading={isLoading}
            >
              {isLoading ? t("updating") : t("workspace_settings.settings.general.update_workspace")}
            </Button>
          </div>
        )}
      </div>
      {isAdmin && (
        <div className="mt-10">
          <DeleteWorkspaceSection workspace={workspace} />
        </div>
      )}
    </>
  );
});
