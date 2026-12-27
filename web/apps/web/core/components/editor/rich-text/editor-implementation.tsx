/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { forwardRef } from "react";
// nerve imports
import { RichTextEditorWithRef } from "@nerve/editor";
import type { EditorRefApi, TExtensions } from "@nerve/editor";
import type { RichTextEditorWrapperProps } from "./types";
import { cn } from "@nerve/utils";
// components
import { EditorMentionsRoot } from "@/components/editor/embeds/mentions";
import { EditorMentionsError } from "@/components/editor/mentions-error";
// hooks
import { useEditorMention } from "@/components/editor/use-editor-mention";
import { useMember } from "@/hooks/store/use-member";
import { useParseEditorContent } from "@/hooks/use-parse-editor-content";

/** One value for all renders: the editor package builds its extensions anew when the list is another. */
const NONE_DISABLED: TExtensions[] = [];

export const RichTextEditor = forwardRef(function RichTextEditor(
  props: RichTextEditorWrapperProps,
  ref: React.ForwardedRef<EditorRefApi>
) {
  const {
    containerClassName,
    editable = true,
    workspaceSlug,
    workspaceId,
    projectId,
    disabledExtensions = NONE_DISABLED,
    ...rest
  } = props;
  // store hooks
  const members = useMember();
  const { getUserDetails } = members;
  // use editor mention
  const { fetchMentions, mentionScope } = useEditorMention({ workspaceSlug, projectId, editable, members });
  // parse content
  const { getEditorMetaData } = useParseEditorContent({ workspaceSlug });

  return (
    <RichTextEditorWithRef
      ref={ref}
      disabledExtensions={disabledExtensions}
      editable={editable}
      getEditorMetaData={getEditorMetaData}
      mentionHandler={{
        searchCallback: fetchMentions,
        scope: mentionScope,
        renderError: (error, retry) => <EditorMentionsError error={error} retry={retry} />,
        renderComponent: (mention) => (
          <EditorMentionsRoot
            {...mention}
            workspaceID={workspaceId}
            workspaceSlug={workspaceSlug}
            projectId={projectId}
          />
        ),
        getMentionedEntityDetails: (id) => ({
          display_name: getUserDetails(id)?.display_name ?? "",
        }),
      }}
      {...rest}
      containerClassName={cn("relative pb-3 pl-3", containerClassName)}
    />
  );
});

RichTextEditor.displayName = "RichTextEditor";
