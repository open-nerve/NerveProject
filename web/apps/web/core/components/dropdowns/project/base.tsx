/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Logo } from "@nerve/propel/emoji-icon-picker";
import { ProjectsOutline } from "@makeplane/propel/icons";
import { cn, sortBySelectedFirst } from "@nerve/utils";
// nerve imports
import type { Project } from "@nerve/api-client";
// local imports
import { DropdownButton } from "../buttons";
import { BUTTON_VARIANTS_WITH_TEXT } from "../constants";
import { PropertySelect, type TPropertySelectProps } from "../property-select";
import type { TDropdownProps } from "../types";

export type ProjectDropdownProps = TDropdownProps &
  Pick<TPropertySelectProps, "describedBy" | "invalid"> & {
    renderCondition?: (projectId: string) => boolean;
  } & (
    | {
        multiple: false;
        onChange: (val: string) => void;
        value: string | null;
      }
    | {
        multiple: true;
        onChange: (val: string[]) => void;
        value: string[];
      }
  );
type Props = ProjectDropdownProps & {
  getProjectById: (projectId: string | null | undefined) => Project | undefined;
  projectIds: string[];
};

/** A project's logo, as the dropdown's button shows it. */
const renderProjectLogo = (logoProps: Project["logo_props"]) => (
  <span className="grid h-4 w-4 flex-shrink-0 place-items-center">
    <Logo logo={logoProps} size={14} />
  </span>
);

export const ProjectDropdownBase = observer(function ProjectDropdownBase(props: Props) {
  const { t } = useTranslation();
  const {
    buttonClassName,
    buttonVariant,
    getProjectById,
    hideIcon = false,
    multiple,
    onChange,
    placeholder = t("common.project"),
    projectIds,
    renderCondition,
    showTooltip = false,
    value,
    ...select
  } = props;
  // store hooks
  const options = projectIds?.map((projectId) => {
    const projectDetails = getProjectById(projectId);
    if (!projectDetails || (renderCondition && !renderCondition(projectId))) return;
    return {
      value: projectId,
      query: `${projectDetails?.name}`,
      content: (
        <div className="flex items-center gap-2">
          {projectDetails?.logo_props && (
            <span className="grid h-4 w-4 flex-shrink-0 place-items-center">
              <Logo logo={projectDetails?.logo_props} size={12} />
            </span>
          )}
          <span className="flex-grow truncate">{projectDetails?.name}</span>
        </div>
      ),
    };
  });

  const sortedOptions = sortBySelectedFirst(
    options.filter((option) => option !== undefined),
    value
  );
  // what the button says: the project picked, how many are, or the placeholder
  const getDisplayName = () => {
    if (Array.isArray(value)) {
      const firstProject = getProjectById(value[0]);
      return value.length
        ? value.length === 1
          ? firstProject?.name
          : t("common.project_count", { count: value.length })
        : placeholder;
    } else {
      return value ? (getProjectById(value)?.name ?? placeholder) : placeholder;
    }
  };

  // the logos of the projects picked; with several to pick and none picked yet, the icon of projects
  const getProjectIcon = () => {
    if (Array.isArray(value)) {
      return (
        <div className="flex items-center gap-0.5">
          {value.length > 0 ? (
            value.map((projectId) => {
              const projectDetails = getProjectById(projectId);
              return projectDetails?.logo_props ? (
                <span key={projectId}>{renderProjectLogo(projectDetails.logo_props)}</span>
              ) : null;
            })
          ) : (
            <ProjectsOutline className="size-3 text-tertiary" />
          )}
        </div>
      );
    } else {
      const projectDetails = getProjectById(value);
      return projectDetails?.logo_props ? renderProjectLogo(projectDetails.logo_props) : null;
    }
  };

  const content = (
    <DropdownButton
      className={cn("group-data-open:bg-layer-transparent-active", buttonClassName)}
      tooltipHeading={placeholder}
      tooltipContent={getDisplayName() ?? placeholder}
      showTooltip={showTooltip}
      variant={buttonVariant}
    >
      {!hideIcon && getProjectIcon()}
      <span className={BUTTON_VARIANTS_WITH_TEXT.includes(buttonVariant) ? "max-w-40 truncate" : "sr-only"}>
        {getDisplayName()}
      </span>
    </DropdownButton>
  );
  const list = { ...select, label: placeholder, content, options: sortedOptions };
  return multiple ? (
    <PropertySelect {...list} multiple value={value} onChange={onChange} />
  ) : (
    <PropertySelect {...list} value={value} onChange={onChange} />
  );
});
