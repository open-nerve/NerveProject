/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId } from "react";
import { observer } from "mobx-react";
import { useForm, Controller, useFieldArray } from "react-hook-form";
// nerve imports
import type { AddProjectMembersRequest } from "@nerve/api-client";
import { useProject } from "@/hooks/store/use-project";
import { ProfileAvatar } from "@/components/assets/profile-image";
import { Field, FieldError } from "@makeplane/propel/components/field";
import { ROLE_DETAILS } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { AddOutline, ChevronDownOutline, CloseOutline } from "@makeplane/propel/icons";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { CustomSelect, CustomSearchSelect, EModalPosition, EModalWidth, ModalCore, ModalTitle } from "@nerve/ui";
// components
import { useUnsentForm } from "@/components/common/leave-guard";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useEmptiedOnceClosed } from "@/hooks/use-emptied-once-closed";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";
// local imports
import { addableRoles } from "./project-roles";

type Props = {
  /** The workspace the project is in, whose members are offered. */
  workspaceSlug: string;
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
};

type FormValues = AddProjectMembersRequest;

const defaultValues: FormValues = {
  members: [
    {
      role: 5,
      member_id: "",
    },
  ],
};

export const AddProjectMembersModal = observer(function AddProjectMembersModal(props: Props) {
  const { isOpen, onClose, workspaceSlug, projectId } = props;
  const imageWorkspaceID = useProject().getProjectById(projectId)?.workspace_id;
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const toastRefusal = useRefusalToast();
  const {
    project: { getProjectMemberDetails, bulkAddMembersToProject },
    workspace: { getWorkspaceMemberIds, getMemberships },
  } = useMember();
  // form info
  const {
    formState: { errors, isSubmitting, submitCount, isDirty },
    watch,
    setValue,
    reset,
    handleSubmit,
    control,
  } = useForm<FormValues>({ defaultValues, shouldFocusError: false });
  // the first field refused takes the focus once its message shows (useRefusedFocus), not react-hook-form's before
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);
  useUnsentForm(isOpen && isDirty, { isSending: isSubmitting, close: onClose });
  const { fields, append, remove } = useFieldArray({
    control,
    name: "members",
  });
  // the ids of the rows' messages ("Please select a member"), by row
  const messageIds = useId();
  // derived values: the workspace's active members who are not the project's (M3 design 7.6), whom nerve adds
  const memberships = getMemberships(workspaceSlug);
  const nonProjectMemberIds = getWorkspaceMemberIds(workspaceSlug).filter(
    (userId) => memberships?.[userId]?.is_active && getProjectMemberDetails(userId, projectId) === null
  );

  useEmptiedOnceClosed(isOpen, reset);

  // The modal waits for nerve, and cannot be closed meanwhile: it closes once nerve has added them; a refusal shows
  // nerve's reason and keeps the form. The page follows the adding only in the session that sent it (M3 design 7.1).
  const onSubmit = (formData: FormValues) =>
    followInSession(() => bulkAddMembersToProject(projectId, formData), {
      done: () => {
        onClose();
        setToast({
          title: t("toast.success"),
          type: TOAST_TYPE.SUCCESS,
          message: t("project_dialogs.members_added"),
        });
      },
      failed: toastRefusal,
    });

  const appendField = () => {
    append({
      role: 5,
      member_id: "",
    });
  };

  const options = nonProjectMemberIds.flatMap((userId) => {
    const memberDetails = memberships?.[userId];

    if (!memberDetails?.member) return [];
    return [
      {
        value: `${memberDetails?.member.id}`,
        query: `${memberDetails?.member.first_name} ${
          memberDetails?.member.last_name
        } ${memberDetails?.member.display_name.toLowerCase()}`,
        content: (
          <div className="flex w-full items-center gap-2">
            <div className="shrink-0 pt-0.5">
              <ProfileAvatar
                alt={memberDetails?.member.display_name}
                fallback={memberDetails?.member.display_name?.[0]?.toUpperCase()}
                source={{ kind: "member", workspaceID: imageWorkspaceID ?? "", memberID: memberDetails.member.id }}
                size="xs"
              />
            </div>
            <div className="truncate">
              {memberDetails?.member.display_name} (
              {memberDetails?.member.first_name + " " + memberDetails?.member.last_name})
            </div>
          </div>
        ),
      },
    ];
  });

  return (
    <ModalCore
      isOpen={isOpen}
      handleClose={isSubmitting ? undefined : onClose}
      position={EModalPosition.CENTER}
      width={EModalWidth.XXL}
    >
      <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="p-5">
        <div className="space-y-5">
          <ModalTitle className="text-16 leading-6 font-medium text-primary">
            {t("project_settings.members.add_members.title")}
          </ModalTitle>
          <div className="mt-2">
            <p className="text-13 text-secondary">{t("project_settings.members.add_members.sub_heading")}</p>
          </div>

          <div className="mb-3 space-y-4">
            {fields.map((field, index) => (
              <div key={field.id} className="group mb-1 flex w-full items-start justify-between gap-x-4 text-13">
                <div className="flex w-full grow flex-col gap-1">
                  <Field name={`members.${index}.member_id`} invalid={Boolean(errors.members?.[index]?.member_id)}>
                    <Controller
                      control={control}
                      name={`members.${index}.member_id`}
                      rules={{ required: t("project_dialogs.member_required") }}
                      render={({ field: { value, onChange } }) => {
                        const selectedMember = memberships?.[value];
                        const refused = Boolean(errors.members?.[index]?.member_id);
                        return (
                          <CustomSearchSelect
                            describedBy={refused ? `${messageIds}-${index}` : undefined}
                            invalid={refused}
                            value={value}
                            customButton={
                              <span className="shadow-sm flex w-full items-center justify-between gap-1 rounded-md border border-subtle px-3 py-2 text-left text-13 text-secondary duration-300 hover:bg-layer-1 hover:text-primary focus:outline-none">
                                {value && value !== "" ? (
                                  <div className="flex items-center gap-2">
                                    <ProfileAvatar
                                      alt={selectedMember?.member.display_name}
                                      fallback={selectedMember?.member.display_name?.[0]?.toUpperCase()}
                                      source={{ kind: "member", workspaceID: imageWorkspaceID ?? "", memberID: value }}
                                      size="xs"
                                    />
                                    {selectedMember?.member.display_name}
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 py-0.5">
                                    {t("project_dialogs.select_member")}
                                  </div>
                                )}
                                <ChevronDownOutline className="h-3 w-3" aria-hidden="true" />
                              </span>
                            }
                            onChange={(val: string) => {
                              onChange(val);
                              // Update the role to the workspace role when member ID changes
                              setValue(`members.${index}.role`, memberships?.[val]?.role ?? 5);
                            }}
                            options={options}
                            optionsClassName="w-48"
                            searchPlaceholder={t("search")}
                            noResultsMessage={t("common.search.no_matches_found")}
                            loadingMessage={t("loading")}
                          />
                        );
                      }}
                    />
                    {errors.members?.[index]?.member_id?.message && (
                      <FieldError id={`${messageIds}-${index}`} match size="xl">
                        {errors.members[index].member_id.message}
                      </FieldError>
                    )}
                  </Field>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <Controller
                      name={`members.${index}.role`}
                      control={control}
                      render={({ field: roleField }) => (
                        <CustomSelect
                          {...roleField}
                          customButton={
                            <div className="shadow-sm flex w-24 items-center justify-between gap-1 rounded-md border border-subtle px-3 py-2.5 text-left text-13 text-secondary duration-300 hover:bg-layer-1 hover:text-primary focus:outline-none">
                              <span className="capitalize">{t(ROLE_DETAILS[roleField.value].i18n_title)}</span>
                              <ChevronDownOutline className="h-3 w-3" aria-hidden="true" />
                            </div>
                          }
                          input
                        >
                          {addableRoles(memberships?.[watch(`members.${index}.member_id`)]?.role).map((role) => (
                            <CustomSelect.Option key={role} value={role}>
                              {t(ROLE_DETAILS[role].i18n_title)}
                            </CustomSelect.Option>
                          ))}
                        </CustomSelect>
                      )}
                    />
                  </div>

                  {fields.length > 1 && (
                    <div className="flex-item flex w-6">
                      <button
                        type="button"
                        aria-label={t("remove")}
                        className="place-items-center self-center rounded-sm"
                        onClick={() => remove(index)}
                      >
                        <CloseOutline className="h-4 w-4 text-secondary" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            className="flex items-center gap-2 bg-transparent py-2 pr-3 text-13 font-medium text-accent-primary outline-accent-strong"
            onClick={appendField}
          >
            <AddOutline className="h-4 w-4" />
            {t("common.add_more")}
          </button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="lg" onClick={onClose} disabled={isSubmitting}>
              {t("cancel")}
            </Button>
            <Button variant="primary" size="lg" type="submit" loading={isSubmitting}>
              {isSubmitting
                ? `${fields && fields.length > 1 ? `${t("add_members")}...` : `${t("add_member")}...`}`
                : `${fields && fields.length > 1 ? t("add_members") : t("add_member")}`}
            </Button>
          </div>
        </div>
      </form>
    </ModalCore>
  );
});
