/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Command } from "cmdk";
import { useTranslation } from "@nerve/i18n";
// hooks
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
// lib
import { failureOf } from "@/lib/page-read";
import { useSessionSWR } from "@/lib/use-session-swr";
// local imports
import { PowerKModalCommandItem } from "../ui/modal/command-item";
import { PowerKMenuEmptyState } from "./empty-state";

type Props = {
  /** The read of the directory that the project's pages make, whose key this shares. */
  directory: "PROJECT_STATES" | "PROJECT_LABELS" | "PROJECT_MEMBERS";
  projectId: string;
  fetch: (projectId: string) => Promise<unknown>;
};

/**
 * What a page of the palette shows in place of a list of the project's that the tab has not got: it reads it, and says
 * so; or says why nerve did not give it, with a row that reads it again, chosen by Enter as any other, unless nerve
 * refused it. The page draws its list instead once the store holds it.
 */
export function PowerKDirectoryRead({ directory, projectId, fetch }: Props) {
  const { t } = useTranslation();
  const message = useRefusalMessage();
  const read = useSessionSWR([directory, projectId], async (id) => {
    // another read of it overtook this one, and may yet fail: this one's failure offers the retry then
    const answer = await fetch(id);
    if (answer === undefined) throw new Error("Directory read was superseded");
    return answer;
  });

  if (read.isValidating || read.error === undefined)
    return (
      <div role="status">
        <PowerKMenuEmptyState emptyText={t("common.loading")} />
      </div>
    );
  const retry = failureOf([read])?.retry;
  return (
    <>
      <div role="alert">
        <PowerKMenuEmptyState emptyText={message(read.error)} />
      </div>
      {retry && (
        <Command.Group>
          <PowerKModalCommandItem label={t("common.retry")} onSelect={() => void retry()} />
        </Command.Group>
      )}
    </>
  );
}
