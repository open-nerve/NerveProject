/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// nerve types
import type { TSearchEntities } from "@nerve/types";

export type TMentionSuggestion = {
  entity_identifier: string;
  entity_name: TSearchEntities;
  icon: React.ReactNode;
  id: string;
  subTitle?: string;
  title: string;
};

export type TMentionSection = {
  key: string;
  i18n_title?: string;
  items: TMentionSuggestion[];
};

export type TCallbackMentionComponentProps = Pick<TMentionSuggestion, "entity_identifier" | "entity_name"> & {
  /** Of what can be gone to in the mention: no stop of the Tab key in a text that is edited. */
  tabIndex?: number;
};

/** What the list of an "@" shows for what is typed after it. */
export type TMentionSearch = (query: string) => Promise<TMentionSection[]>;

/** Host lifetime only; the editor does not interpret permission facts. */
export type TMentionScope = {
  capture: () => () => boolean;
  subscribe: (invalidate: () => void) => () => void;
};

export type TMentionHandler = {
  scope?: TMentionScope;
  getMentionedEntityDetails?: (entity_identifier: string) => { display_name: string } | undefined;
  renderComponent: (props: TCallbackMentionComponentProps) => React.ReactNode;
  /** The search of one list, for as long as that is open: what it looks through may be read once for all it is asked. */
  openSearch?: () => TMentionSearch;
  renderError?: (error: unknown, retry: () => void) => React.ReactNode;
};
