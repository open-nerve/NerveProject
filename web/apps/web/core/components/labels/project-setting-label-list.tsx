/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { EmptyStateCompact } from "@nerve/propel/empty-state";
import type { Label } from "@nerve/api-client";
import { Loader } from "@nerve/ui";
// components
import { ReadGate } from "@/components/common/read-gate";
// hooks
import { useLabel } from "@/hooks/store/use-label";
import { useUserPermissions } from "@/hooks/store/user";
import { useShellReads } from "@/hooks/use-shell-reads";
// local imports
import { SettingsHeading } from "../settings/heading";
import { CreateUpdateLabelInline } from "./create-update-label-inline";
import { DeleteLabelModal } from "./delete-label-modal";
import { ProjectSettingLabelGroup } from "./project-setting-label-group";
import { ProjectSettingLabelItem } from "./project-setting-label-item";
import { useLabelChanges } from "./use-label-changes";

type TProjectSettingsLabelList = {
  workspaceSlug: string;
  projectId: string;
};

export const ProjectSettingsLabelList = observer(function ProjectSettingsLabelList(props: TProjectSettingsLabelList) {
  const { workspaceSlug, projectId } = props;
  // states
  const [showLabelForm, setLabelForm] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [selectDeleteLabel, setSelectDeleteLabel] = useState<Label | null>(null);
  // nerve hooks
  const { t } = useTranslation();
  // store hooks
  const { getProjectLabels, getProjectLabelsTree } = useLabel();
  const { move } = useLabelChanges();
  const { can } = useUserPermissions();
  const reads = useShellReads();

  // derived values
  const projectLabels = getProjectLabels(projectId);
  const projectLabelsTree = getProjectLabelsTree(projectId);
  // who may change the labels (label.create and the others): its admins, and its members who are the workspace's
  const isEditable = can("label.update", workspaceSlug, projectId);

  const newLabel = () => {
    setIsUpdating(false);
    setLabelForm(true);
  };

  const onDrop = (
    draggingLabelId: string,
    droppedParentId: string | null,
    droppedLabelId: string | undefined,
    dropAtEndOfList: boolean
  ) => {
    void move(draggingLabelId, droppedParentId, droppedLabelId, dropAtEndOfList);
  };

  return (
    <>
      <DeleteLabelModal
        isOpen={!!selectDeleteLabel}
        data={selectDeleteLabel ?? null}
        onClose={() => setSelectDeleteLabel(null)}
      />
      <SettingsHeading
        title={t("project_settings.labels.heading")}
        description={t("project_settings.labels.description")}
        control={
          isEditable && (
            <Button variant="primary" size="lg" onClick={newLabel}>
              {t("common.add_label")}
            </Button>
          )
        }
      />
      <div className="mt-6 w-full">
        {showLabelForm && (
          <div className="my-2 w-full rounded-sm border border-subtle px-3.5 py-2">
            <CreateUpdateLabelInline
              projectId={projectId}
              onClose={() => {
                setLabelForm(false);
                setIsUpdating(false);
              }}
            />
          </div>
        )}
        <ReadGate
          reads={[reads.labels]}
          held={projectLabels}
          loader={
            !showLabelForm && (
              <Loader className="space-y-5">
                <Loader.Item height="42px" />
                <Loader.Item height="42px" />
                <Loader.Item height="42px" />
                <Loader.Item height="42px" />
              </Loader>
            )
          }
        >
          {(held) =>
            held.length === 0 && !showLabelForm ? (
              <EmptyStateCompact
                assetKey="label"
                assetClassName="size-20"
                title={t("settings_empty_state.labels.title")}
                description={t("settings_empty_state.labels.description")}
                actions={
                  isEditable
                    ? [
                        {
                          label: t("settings_empty_state.labels.cta_primary"),
                          onClick: () => {
                            newLabel();
                          },
                        },
                      ]
                    : undefined
                }
                align="start"
                rootClassName="py-20"
              />
            ) : (
              projectLabelsTree?.map((label, index) => {
                if (label.children.length > 0) {
                  return (
                    <ProjectSettingLabelGroup
                      key={label.id}
                      label={label}
                      labelChildren={label.children}
                      handleLabelDelete={setSelectDeleteLabel}
                      isUpdating={isUpdating}
                      setIsUpdating={setIsUpdating}
                      isLastChild={index === projectLabelsTree.length - 1}
                      onDrop={onDrop}
                      isEditable={isEditable}
                    />
                  );
                }
                return (
                  <ProjectSettingLabelItem
                    label={label}
                    key={label.id}
                    setIsUpdating={setIsUpdating}
                    handleLabelDelete={setSelectDeleteLabel}
                    isChild={false}
                    isLastChild={index === projectLabelsTree.length - 1}
                    onDrop={onDrop}
                    isEditable={isEditable}
                  />
                );
              })
            )
          }
        </ReadGate>
      </div>
    </>
  );
});
