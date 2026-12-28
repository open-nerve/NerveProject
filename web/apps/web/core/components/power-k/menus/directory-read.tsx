/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useTranslation } from "@nerve/i18n";
// lib
import { failureOf } from "@/lib/page-read";
import { useSessionSWR } from "@/lib/use-session-swr";
// local imports
import { PowerKMenuEmptyState } from "./empty-state";
import { PowerKReadFailure } from "./read-failure";

type Props = {
  /** The read of the directory that the project's pages make, whose key this shares. */
  directory: "PROJECT_STATES" | "PROJECT_LABELS" | "PROJECT_MEMBERS";
  projectId: string;
  fetch: (projectId: string) => Promise<unknown>;
};

/**
 * What a page of the palette shows in place of a list of the project's that the tab has not got: it reads it, and says
 * so; or says why nerve did not give it (PowerKReadFailure). The page draws its list instead once the store holds it.
 */
export function PowerKDirectoryRead({ directory, projectId, fetch }: Props) {
  const { t } = useTranslation();
  const read = useSessionSWR([directory, projectId], async (id) => {
    // another read of it overtook this one, and may yet fail: this one's failure offers the retry then
    const answer = await fetch(id);
    if (answer === undefined) throw new Error("Directory read was superseded");
    return answer;
  });

  const failure = read.isValidating ? undefined : failureOf([read]);
  if (failure) return <PowerKReadFailure failure={failure} />;
  return (
    <div role="status">
      <PowerKMenuEmptyState emptyText={t("common.loading")} />
    </div>
  );
}
