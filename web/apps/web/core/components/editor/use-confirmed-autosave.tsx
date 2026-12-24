/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "@nerve/i18n";
import type { TNameDescriptionLoader } from "@nerve/types";
import { useRefusalMessage } from "@/hooks/use-refusal-toast";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { AutosaveWrites, type AutosaveOutcome, type AutosaveRetention, type AutosaveWait } from "./autosave-retention";

/** Sends a value and answers what nerve stored it as; `transient` is what `change` was told of the value. */
type Save<T> = (value: T, transient: boolean) => Promise<T>;

/**
 * Local input revisions only; the caller owns persistence and the authoritative entity (`initial`, the base).
 *
 * A base drawn anew is one of three things. What nerve stored a write of this input as, which is seldom the input to
 * the letter: the user's value stays as it is, and is saved. Another writer's change with nothing unsaved here: it
 * takes the place of the value. Another writer's change with unsaved input: the user decides.
 */
export function useConfirmedAutosave<T>({
  initial,
  same,
  save,
  status,
  disabled = false,
  prepareSave,
  retention,
  canSave,
  resumesOnEdit,
  view,
}: {
  initial: T;
  same: (left: T, right: T) => boolean;
  save: Save<T>;
  status: (value: TNameDescriptionLoader) => void;
  disabled?: boolean;
  prepareSave?: () => Save<T>;
  retention?: AutosaveRetention<T>;
  canSave?: (value: T) => boolean;
  /** False keeps preserved input paused while editing; only an explicit resume may send it. */
  resumesOnEdit?: (value: T) => boolean;
  /** For a view that keeps a document of its own, as an editor does, and does not follow `value`. */
  view?: {
    /** Puts there a value that the user did not enter in it. */
    show: (value: T) => void;
    /** False while that would end what the user has under way there and `change` has not been told of. */
    replaceable: () => boolean;
  };
}) {
  const [ownWrites] = useState(() => new AutosaveWrites<T>());
  const writes = retention?.writes ?? ownWrites;
  const [owner] = useState(() => {
    const kept = retention?.read();
    const input = kept?.dirty ? kept : undefined;
    const shown = input ? input.value : initial;
    return {
      active: false,
      eligible: !canSave || canSave(shown),
      value: shown,
      /** What nerve holds under the value: the value is this and the edits not saved yet. */
      confirmed: input ? input.confirmed : initial,
      /** The input saved last, and what nerve stored it as: the same content, often not to the letter. */
      saved: undefined as { input: T; stored: T } | undefined,
      /** A base drawn since `confirmed` whose writer is not known yet, or which waits for the user's decision. */
      newer: undefined as { base: T } | undefined,
      revision: kept?.revision ?? 0,
      attempted: kept?.attempted ?? -1,
      dirty: !!input,
      transient: false,
      replacing: false,
      paused: !!input,
      conflict: false,
      failure: input?.failure,
      prepared: undefined as Save<T> | undefined,
      timer: undefined as ReturnType<typeof setTimeout> | undefined,
    };
  });
  const [value, setValue] = useState(owner.value);
  const [replacing, setReplacing] = useState(false);
  const [failure, setFailure] = useState(owner.failure);
  const [conflict, setConflict] = useState(owner.conflict);
  const [needsResume, setNeedsResume] = useState(owner.paused);
  const latest = useRef({ save, status, same, disabled, prepareSave, retention, writes, canSave, resumesOnEdit, view });
  useLayoutEffect(() => {
    latest.current = { save, status, same, disabled, prepareSave, retention, writes, canSave, resumesOnEdit, view };
  }, [save, status, same, disabled, prepareSave, retention, writes, canSave, resumesOnEdit, view]);
  /** Whether the end of this body, as things are, sends the value. */
  const flushes = useCallback(
    () =>
      !owner.replacing &&
      !owner.paused &&
      owner.dirty &&
      owner.eligible &&
      owner.attempted !== owner.revision &&
      !latest.current.disabled &&
      // A disappearing canonical owner suspends input. Normal route exit keeps the original last-edit flush.
      (latest.current.retention?.canFlushOnUnmount ?? true),
    [owner]
  );
  const waitsFor = useCallback((): AutosaveWait | undefined => {
    if (owner.replacing) return "nerve";
    if (!owner.dirty) return undefined;
    // The editor's own value is not the user's to give up: the editor makes it again.
    if (owner.transient || flushes()) return "nerve";
    return owner.attempted === owner.revision && latest.current.writes.out ? "nerve" : "user";
  }, [owner, flushes]);
  const remember = useCallback(() => {
    latest.current.retention?.store({
      value: owner.value,
      confirmed: owner.confirmed,
      revision: owner.revision,
      attempted: owner.attempted,
      dirty: owner.dirty,
      failure: owner.failure,
      waitsFor: waitsFor(),
    });
  }, [owner, waitsFor]);
  const fail = useCallback(
    (next: { error: unknown } | undefined) => {
      owner.failure = next;
      setFailure(next);
    },
    [owner]
  );
  const pause = useCallback(
    (paused: boolean, changedBase = false) => {
      owner.paused = paused;
      owner.conflict = changedBase;
      setNeedsResume(paused);
      setConflict(changedBase);
    },
    [owner]
  );
  /** Whether nerve holds `input` when it holds `base`: the same, or what it stored that input as. */
  const holds = useCallback(
    (base: T, input: T) => {
      const { same: equal } = latest.current;
      return (
        equal(input, base) || (!!owner.saved && equal(owner.saved.input, input) && equal(owner.saved.stored, base))
      );
    },
    [owner]
  );
  /** Nothing is unsaved: nerve holds the value as `base`. */
  const rest = useCallback(
    (base: T) => {
      owner.confirmed = base;
      owner.dirty = false;
      fail(undefined);
      pause(false);
    },
    [owner, fail, pause]
  );
  /** Puts what nerve holds in the place of the value. */
  const adopt = useCallback(
    (base: T) => {
      owner.value = base;
      owner.transient = false;
      owner.revision += 1;
      owner.attempted = owner.revision;
      owner.prepared = undefined;
      setValue(base);
      latest.current.view?.show(base);
      rest(base);
    },
    [owner, rest]
  );
  /**
   * Tells whose change the newer base is. While a write is out it may be that write's echo, which only the write's
   * answer can tell from another's change (`hear`), so it waits for the last answer.
   */
  const judge = useCallback(() => {
    if (!owner.newer || owner.replacing || latest.current.writes.out) return;
    const { base } = owner.newer;
    const { status: report, same: equal, retention: kept, view: shown } = latest.current;
    if (holds(base, owner.value)) {
      if (owner.dirty) report("saved");
      rest(base);
    } else if (!equal(base, owner.confirmed)) {
      // The editor's own value is no input of the user's; what is under way in the view is, before `change` is told.
      const input = (owner.dirty && !owner.transient) || shown?.replaceable() === false;
      if (!input) {
        if (owner.dirty) report("saved");
        adopt(base);
      } else if (kept) {
        if (!owner.dirty) report("submitting");
        owner.dirty = true;
        clearTimeout(owner.timer);
        pause(true, true);
        return;
      } else owner.confirmed = base;
    }
    owner.newer = undefined;
  }, [owner, holds, rest, adopt, pause]);
  /** The end of a write, sent by this body or by one withdrawn before it. */
  const hear = useCallback(
    (outcome: AutosaveOutcome<T>) => {
      const { status: report, same: equal, writes: others } = latest.current;
      const newest = outcome.revision === owner.revision;
      // Once the input is discarded, only the base that nerve then draws is left to tell.
      if (owner.dirty && "stored" in outcome) {
        // Edits made while it was out stand on what nerve stored. They leave the value unsaved, unless they brought it
        // back to the input sent and no other write is out (a later one would still overwrite it): their timer would
        // only resend it. This assumes one work item's writes answer in the order sent (FIFO:
        // IssueWrites.enqueueIssueChanges) (callers: M8 P5 spec §2.12).
        owner.confirmed = outcome.stored;
        owner.saved = outcome;
        if (newest || (!others.out && equal(owner.value, outcome.input))) {
          owner.dirty = false;
          pause(false);
          report("submitted");
        }
      } else if (owner.dirty && newest && "error" in outcome) {
        fail({ error: outcome.error });
        report("failed");
      }
      judge();
      remember();
    },
    [owner, fail, pause, judge, remember]
  );
  useLayoutEffect(() => writes.listen(hear), [writes, hear]);
  useLayoutEffect(() => {
    owner.active = true;
    return () => {
      owner.active = false;
      clearTimeout(owner.timer);
      const canFlush = latest.current.retention?.canFlushOnUnmount ?? true;
      if (flushes()) {
        owner.attempted = owner.revision;
        const { value: input, revision, transient } = owner;
        const request = owner.prepared ?? latest.current.save;
        void latest.current.writes.send(input, revision, () => Promise.resolve().then(() => request(input, transient)));
      } else if (!canFlush && owner.dirty && owner.transient) {
        // The editor's own value, made again once mounted again, is no input to keep: the clean base is kept and
        // nothing is pending (M8 P5 spec §2.12, M7-M8-19.1).
        owner.value = owner.confirmed;
        owner.dirty = false;
        latest.current.status("saved");
      }
      remember();
    };
  }, [owner, flushes, remember]);
  useLayoutEffect(() => {
    owner.newer = { base: initial };
    judge();
    remember();
  }, [owner, initial, retention, judge, remember]);
  // Turned read-only, the body no longer saves the last edit as it ends.
  useLayoutEffect(remember, [disabled, remember]);

  const send = useCallback(() => {
    clearTimeout(owner.timer);
    if (
      !owner.active ||
      owner.replacing ||
      owner.paused ||
      !owner.dirty ||
      (latest.current.canSave && !latest.current.canSave(owner.value)) ||
      latest.current.disabled ||
      owner.attempted === owner.revision
    )
      return;
    owner.attempted = owner.revision;
    fail(undefined);
    latest.current.status("submitting");
    const { value: input, revision, transient } = owner;
    void latest.current.writes.send(input, revision, () => (owner.prepared ?? latest.current.save)(input, transient));
    remember();
  }, [owner, fail, remember]);
  /**
   * @param transient True for a value only the editor makes, and makes again once mounted again (M8 P5 spec §2.12): no
   * input of the user's, so a body that disappears without its flush keeps the clean base, not it, and has nothing
   * pending.
   */
  const change = useCallback(
    (next: T, transient = false) => {
      if (!owner.active || owner.replacing || latest.current.disabled || latest.current.same(next, owner.value)) return;
      owner.prepared = latest.current.prepareSave?.();
      owner.value = next;
      owner.transient = transient;
      owner.eligible = !latest.current.canSave || latest.current.canSave(next);
      owner.revision += 1;
      // A write that is out, or a base in conflict, is not the value even when the value is back at the confirmed one.
      owner.dirty = latest.current.writes.out || owner.conflict || !holds(owner.confirmed, next);
      setValue(next);
      fail(undefined);
      clearTimeout(owner.timer);
      // Editing preserved input is allowed, but cannot silently resolve a changed canonical base
      // or resend what the caller must verify again first.
      if (!owner.conflict && (latest.current.resumesOnEdit?.(next) ?? true)) pause(false);
      remember();
      latest.current.status(owner.dirty ? "submitting" : "saved");
      if (owner.dirty && !owner.paused) owner.timer = setTimeout(send, 1500);
    },
    [owner, send, holds, fail, pause, remember]
  );
  const retry = useCallback(() => {
    if (!owner.active || !owner.dirty || latest.current.writes.out || owner.paused) return;
    owner.attempted = -1;
    send();
  }, [owner, send]);
  const resume = useCallback(() => {
    if (!owner.active || !owner.dirty || !owner.paused || latest.current.disabled) return;
    if (owner.newer) owner.confirmed = owner.newer.base;
    owner.newer = undefined;
    owner.prepared = latest.current.prepareSave?.();
    owner.attempted = -1;
    pause(false);
    remember();
    send();
  }, [owner, send, pause, remember]);
  const discard = useCallback(() => {
    if (!owner.active || !owner.paused || owner.replacing) return;
    clearTimeout(owner.timer);
    adopt(owner.newer ? owner.newer.base : owner.confirmed);
    owner.newer = undefined;
    remember();
    latest.current.status("saved");
  }, [owner, adopt, remember]);
  const replaceWith = useCallback(
    async (confirm: () => Promise<T>) => {
      if (!owner.active || owner.replacing || latest.current.disabled) throw new SessionChangedError();
      clearTimeout(owner.timer);
      const attempted = owner.attempted === owner.revision;
      const revision = ++owner.revision;
      if (attempted) owner.attempted = revision;
      const { newer } = owner;
      owner.replacing = true;
      setReplacing(true);
      remember();
      latest.current.status("submitting");
      try {
        const confirmed = await confirm();
        if (!owner.active || revision !== owner.revision) throw new SessionChangedError();
        adopt(confirmed);
        // A base in conflict before is older than the replacement; one drawn since is judged below.
        if (owner.newer === newer) owner.newer = undefined;
        latest.current.status("submitted");
        return confirmed;
      } catch (error) {
        if (owner.active && revision === owner.revision) {
          if (owner.dirty) fail({ error });
          latest.current.status(owner.dirty ? "failed" : "saved");
        }
        throw error;
      } finally {
        owner.replacing = false;
        if (owner.active) {
          setReplacing(false);
          judge();
          remember();
        }
      }
    },
    [owner, adopt, judge, fail, remember]
  );
  return { value, change, failure, retry, replaceWith, replacing, conflict, needsResume, resume, discard };
}

export function PreservedInput({
  conflict,
  resume,
  discard,
  keepEditing = false,
}: {
  conflict: boolean;
  resume(): void;
  discard(): void;
  keepEditing?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div role="status" className="space-x-2 text-13">
      <span>{t(conflict ? "content_files.input.conflict" : "content_files.input.preserved")}</span>
      <button type="button" onClick={resume}>
        {t(
          keepEditing
            ? "content_files.input.keep_editing"
            : conflict
              ? "content_files.input.keep"
              : "content_files.input.save"
        )}
      </button>
      <button type="button" onClick={discard}>
        {t("content_files.input.latest")}
      </button>
    </div>
  );
}

export function AutosaveError({ failure, retry }: { failure: { error: unknown } | undefined; retry?: () => void }) {
  const message = useRefusalMessage();
  const { t } = useTranslation();
  if (!failure || failure.error instanceof SessionChangedError) return null;
  return (
    <div role="alert">
      {message(failure.error)}{" "}
      {retry && (
        <button type="button" onClick={retry}>
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}
