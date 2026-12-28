/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Command } from "cmdk";
import { useTranslation } from "@nerve/i18n";
// hooks
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
// lib
import type { PageReadFailure } from "@/lib/page-read";
// local imports
import { PowerKModalCommandItem } from "../ui/modal/command-item";
import { PowerKMenuEmptyState } from "./empty-state";

/**
 * What the palette shows in place of what it could not read: why, and a row that reads it again, chosen by Enter as any
 * other, unless nerve refused it. The focus stays in the search all along.
 */
export function PowerKReadFailure({ failure: { error, retry } }: { failure: PageReadFailure }) {
  const { t } = useTranslation();
  const message = useRefusalMessage();
  return (
    <>
      <div role="alert">
        <PowerKMenuEmptyState emptyText={message(error)} />
      </div>
      {retry && (
        <Command.Group>
          <PowerKModalCommandItem label={t("common.retry")} onSelect={() => void retry()} />
        </Command.Group>
      )}
    </>
  );
}
