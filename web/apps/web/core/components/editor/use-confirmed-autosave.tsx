/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "@nerve/i18n";
import type { TNameDescriptionLoader } from "@nerve/types";
import { isUnanswered } from "@/lib/api-error";
import { SessionChangedError } from "@/lib/auth/token-manager";
import { changeMessageKey } from "@/lib/error-messages";
import type { AutosaveOutcome, AutosaveRetention, AutosaveWait } from "@/hooks/editor/autosave-retention";
import { useHandsFocus } from "@/hooks/use-hands-focus";

/** Sends a value and answers what nerve stored it as. */
type Save<T> = (value: T) => Promise<T>;

/**
 * Why nothing is saved until the user acts. Preserved: his input outlived its body, and may be sent when he says so.
 * Conflict: another's change came to input of his, and he chooses. Busy: another's change came with nothing of his
 * unsaved, but what he has under way in the view would end with it; there is no input to save, only the wait to end.
 */
export type AutosavePause = "preserved" | "conflict" | "busy";
/** Why a value is not sent: it is unfinished, and waits for the next edit; or nerve would refuse it with that error. */
type Unsendable = "unfinished" | { error: unknown };

/**
 * Local input revisions only; the caller owns persistence and the authoritative entity (`initial`, the base).
 *
 * A base drawn anew is one of three things. What nerve stored a write of this input as, which is seldom the input to
 * the letter: the user's value stays as it is, and is saved. Another writer's change with nothing unsaved here: it
 * takes the place of the value, as soon as it can. Another writer's change with unsaved input: the user decides.
 */
export function useConfirmedAutosave<T>({
  initial,
  same,
  save,
  status,
  disabled = false,
  prepareSave,
  retention,
  unsendable,
  resumesOnEdit,
  view,
}: {
  initial: T;
  same: (left: T, right: T) => boolean;
  save: Save<T>;
  status: (value: TNameDescriptionLoader) => void;
  disabled?: boolean;
  prepareSave?: () => Save<T>;
  retention: AutosaveRetention<T>;
  unsendable?: (value: T) => Unsendable | undefined;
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
  const { writes } = retention;
  const [owner] = useState(() => {
    const kept = retention.read();
    const input = kept?.dirty ? kept : undefined;
    const shown = input ? input.value : initial;
    return {
      active: false,
      unsendable: unsendable?.(shown),
      value: shown,
      /** What nerve holds under the value: the value is this and the edits not saved yet. */
      confirmed: input ? input.confirmed : initial,
      /** The input saved last, and what nerve stored it as: the same content, often not to the letter. */
      saved: undefined as { input: T; stored: T } | undefined,
      /** A base drawn since `confirmed`: one whose writer is not known yet, or the one a conflict or a busy view is over. */
      newer: undefined as { base: T } | undefined,
      revision: kept?.revision ?? 0,
      attempted: kept?.attempted ?? -1,
      dirty: !!input,
      replacing: false,
      paused: (input ? "preserved" : undefined) as AutosavePause | undefined,
      failure: input?.failure,
      prepared: undefined as Save<T> | undefined,
      timer: undefined as ReturnType<typeof setTimeout> | undefined,
      /**
       * What the value was as an input method began to compose in the field, while the browser has told of no end; and
       * the revision since which it has composed nothing more for a while, if it has not.
       */
      composing: undefined as { field: Node; from: T; revision: number; still?: number } | undefined,
    };
  });
  const [value, setValue] = useState(owner.value);
  const [replacing, setReplacing] = useState(false);
  const [failure, setFailure] = useState(owner.failure);
  const [paused, setPaused] = useState(owner.paused);
  const [unsaved, setUnsaved] = useState(owner.dirty);
  const latest = useRef({ save, status, same, disabled, prepareSave, retention, unsendable, resumesOnEdit, view });
  useLayoutEffect(() => {
    latest.current = { save, status, same, disabled, prepareSave, retention, unsendable, resumesOnEdit, view };
  }, [save, status, same, disabled, prepareSave, retention, unsendable, resumesOnEdit, view]);
  /** Whether the end of this body, as things are, sends the value. */
  const flushes = useCallback(
    () =>
      !owner.replacing &&
      !owner.paused &&
      owner.dirty &&
      !owner.unsendable &&
      owner.attempted !== owner.revision &&
      !latest.current.disabled &&
      // A disappearing canonical owner suspends input. Normal route exit keeps the original last-edit flush.
      latest.current.retention.canFlushOnUnmount,
    [owner]
  );
  /**
   * The host is told by `remember` alone: whatever changes something that this or `flushes` reads calls it afterwards.
   * `canFlushOnUnmount` is the exception that needs no call: the body is withdrawn as it turns false.
   */
  const waitsFor = useCallback((): AutosaveWait | undefined => {
    if (owner.replacing) return "nerve";
    // What is under way in the view ends with the body.
    if (owner.paused === "busy") return owner.active ? "user" : undefined;
    if (!owner.dirty) return undefined;
    if (flushes()) return "nerve";
    // What nerve would refuse is never sent: a write still out is then an earlier one, which does not save it.
    const sent = owner.attempted === owner.revision && !owner.unsendable;
    return sent && latest.current.retention.writes.out ? "nerve" : "user";
  }, [owner, flushes]);
  const remember = useCallback(() => {
    latest.current.retention.store({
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
    (reason: AutosavePause | undefined) => {
      owner.paused = reason;
      setPaused(reason);
    },
    [owner]
  );
  const mark = useCallback(
    (dirty: boolean) => {
      owner.dirty = dirty;
      setUnsaved(dirty);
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
      mark(false);
      fail(undefined);
      pause(undefined);
    },
    [owner, mark, fail, pause]
  );
  /** Puts what nerve holds in the place of the value. */
  const adopt = useCallback(
    (base: T) => {
      owner.value = base;
      if (owner.composing) owner.composing = { ...owner.composing, from: base, revision: owner.revision };
      setValue(base);
      latest.current.view?.show(base);
      rest(base);
    },
    [owner, rest]
  );
  /**
   * Tells whose change the newer base is, and what comes of it. While a write is out it may be that write's echo, which
   * only the write's answer can tell from another's change (`hear`), so it waits for the last answer.
   */
  const judge = useCallback(() => {
    if (!owner.newer || owner.replacing || latest.current.retention.writes.out) return;
    const { base } = owner.newer;
    const { status: report, same: equal, view: shown } = latest.current;
    if (holds(base, owner.value)) {
      if (owner.dirty) report("saved");
      rest(base);
    } else if (equal(base, owner.confirmed)) {
      // Another's change is undone, if one was waited for: what is left of the pause is the input it stopped, if any.
      if (owner.paused) pause(owner.dirty ? "preserved" : undefined);
    } else {
      if (owner.dirty || shown?.replaceable() === false) {
        pause(owner.dirty ? "conflict" : "busy");
        return;
      }
      adopt(base);
    }
    owner.newer = undefined;
  }, [owner, holds, rest, adopt, pause]);
  /** The end of a write, sent by this body or by one withdrawn before it. */
  const hear = useCallback(
    (outcome: AutosaveOutcome<T>) => {
      const { status: report, same: equal, retention: kept } = latest.current;
      const newest = outcome.revision === owner.revision;
      // Once the input is discarded, only the base that nerve then draws is left to tell.
      if (owner.dirty && "stored" in outcome) {
        // Edits made while it was out stand on what nerve stored. They leave the value unsaved, unless they brought it
        // back to the input sent and no other write is out (a later one would still overwrite it): their timer would
        // only resend it. This assumes one work item's writes answer in the order sent (FIFO:
        // IssueWrites.enqueueIssueChanges) (callers: M8 P5 spec §2.12).
        owner.confirmed = outcome.stored;
        owner.saved = outcome;
        if (newest || (!kept.writes.out && equal(owner.value, outcome.input))) {
          rest(outcome.stored);
          report("submitted");
        }
      } else if (owner.dirty && newest && "error" in outcome) {
        fail({ error: outcome.error });
        report(isUnanswered(outcome.error) ? "unknown" : "failed");
      }
      judge();
      remember();
    },
    [owner, fail, rest, judge, remember]
  );
  useLayoutEffect(() => writes.listen(hear), [writes, hear]);
  useLayoutEffect(() => {
    owner.active = true;
    // The body this one replaces sends its last edit as it ends, which is after this one read what it kept: React renders
    // this body first, then runs the cleanups of the other, then the layout effects of this one.
    const kept = latest.current.retention.read();
    if (kept) owner.attempted = kept.attempted;
    // In a layout effect's cleanup, as the host's own end is: a sign-out that waits for the saves is told of this one
    // only if it is sent in the commit that takes both away (IssueDetailInputState's deactivate).
    return () => {
      owner.active = false;
      clearTimeout(owner.timer);
      if (flushes()) {
        owner.attempted = owner.revision;
        const { value: input, revision } = owner;
        const request = owner.prepared ?? latest.current.save;
        void latest.current.retention.writes.send(input, revision, () => Promise.resolve().then(() => request(input)));
      }
      remember();
    };
  }, [owner, flushes, remember]);
  useLayoutEffect(() => {
    owner.newer = { base: initial };
    judge();
    remember();
  }, [owner, initial, retention, judge, remember]);

  const transmit = useCallback(
    (input: T, revision: number) => {
      owner.attempted = revision;
      fail(undefined);
      latest.current.status("submitting");
      const request = owner.prepared ?? latest.current.save;
      void latest.current.retention.writes.send(input, revision, () => request(input));
      remember();
    },
    [owner, fail, remember]
  );
  const send = useCallback(() => {
    clearTimeout(owner.timer);
    if (
      !owner.active ||
      owner.replacing ||
      owner.paused ||
      !owner.dirty ||
      owner.unsendable === "unfinished" ||
      latest.current.disabled ||
      owner.attempted === owner.revision
    )
      return;
    if (owner.unsendable) {
      owner.attempted = owner.revision;
      fail({ error: owner.unsendable.error });
      latest.current.status("failed");
      remember();
      return;
    }
    transmit(owner.value, owner.revision);
  }, [owner, fail, remember, transmit]);
  /** The composition under way: over once its field has the focus no more, though a browser may tell of no end then. */
  const composed = useCallback(
    () => (owner.composing?.field.contains(document.activeElement) ? owner.composing : undefined),
    [owner]
  );
  /** Sends what stood in the value before the composition, unless nerve has it or has been sent more. */
  const sendBefore = useCallback(
    ({ from, revision }: { from: T; revision: number }) => {
      if (!flushes()) return;
      const sent = owner.attempted >= revision;
      const held = !latest.current.retention.writes.out && holds(owner.confirmed, from);
      if (!sent && !held && !latest.current.unsendable?.(from)) transmit(from, revision);
    },
    [owner, flushes, holds, transmit]
  );
  /**
   * Sends the value after the debounce, counted from now, if it is unsaved and does not wait for the user. While an
   * input method composes, the value is how a word is spelled ("ni hao" for "你好"), which its user may take long to
   * choose: that is no title, and is not sent. What stood before it is, after a longer debounce: some keyboards compose
   * every word until the next begins (Android's), and the last one keeps no more than itself waiting. The end of the
   * body sends the spelling too (flushes). So does a page out of sight, where nobody chooses and which may not come back,
   * once the spelling has stood as it is for as long, whether that began in sight or not.
   */
  const schedule = useCallback(
    function schedule() {
      clearTimeout(owner.timer);
      if (!owner.dirty || owner.paused) return;
      owner.timer = setTimeout(
        () => {
          const composing = composed();
          if (!composing || document.visibilityState === "hidden") return send();
          composing.still = owner.revision;
          sendBefore(composing);
          schedule();
        },
        composed() ? 10_000 : 1500
      );
    },
    [owner, composed, send, sendBefore]
  );
  /** For the field, or an element around it, whose value `change` is told of. */
  const composition = useMemo(
    () => ({
      onCompositionStart: ({ target }: { target: EventTarget }) => {
        owner.composing = { field: target as Node, from: owner.value, revision: owner.revision };
      },
      onCompositionEnd: () => {
        owner.composing = undefined;
        schedule();
      },
    }),
    [owner, schedule]
  );
  // A page out of sight may end with no other word: a phone closes it, or drops it for want of memory, and asks nothing.
  // It may as well be shown again, so what an input method is composing is left to it, and what stood before that is sent.
  useEffect(() => {
    const flush = () => {
      if (!flushes()) return;
      const composing = composed();
      if (composing && composing.still !== owner.revision) sendBefore(composing);
      else send();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", flush);
    };
  }, [owner, flushes, composed, send, sendBefore]);
  // Turned read-only, the body saves the last edit neither after its debounce nor as it ends, and has nothing under
  // way. Turned editable again, it saves that edit like one made just now.
  useLayoutEffect(() => {
    judge();
    remember();
    schedule();
  }, [disabled, judge, remember, schedule]);
  const change = useCallback(
    (next: T) => {
      if (!owner.active || owner.replacing || latest.current.disabled || latest.current.same(next, owner.value)) return;
      owner.prepared = latest.current.prepareSave?.();
      owner.value = next;
      owner.unsendable = latest.current.unsendable?.(next);
      owner.revision += 1;
      // A write that is out, or a base in conflict, is not the value even when the value is back at the confirmed one.
      mark(latest.current.retention.writes.out || owner.paused === "conflict" || !holds(owner.confirmed, next));
      setValue(next);
      fail(undefined);
      // What was under way in the view has come to a value, which another's change is judged against.
      if (owner.paused === "busy") judge();
      // Editing preserved input is allowed, but cannot silently resolve a changed canonical base
      // or resend what the caller must verify again first.
      if (owner.paused === "preserved" && (latest.current.resumesOnEdit?.(next) ?? true)) pause(undefined);
      remember();
      latest.current.status(owner.dirty ? "submitting" : "saved");
      schedule();
    },
    [owner, schedule, holds, mark, fail, judge, pause, remember]
  );
  const retry = useCallback(() => {
    if (!owner.active || !owner.dirty || latest.current.retention.writes.out || owner.paused) return;
    owner.attempted = -1;
    send();
  }, [owner, send]);
  const resume = useCallback(() => {
    const { disabled: readOnly, retention: kept } = latest.current;
    // The answer to a write still out, a withdrawn body's, tells first whether anything is left to save.
    if (!owner.active || !owner.dirty || !owner.paused || readOnly || kept.writes.out) return;
    if (owner.newer) owner.confirmed = owner.newer.base;
    owner.newer = undefined;
    owner.prepared = latest.current.prepareSave?.();
    owner.attempted = -1;
    pause(undefined);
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
  return { value, unsaved, change, composition, failure, retry, replaceWith, replacing, paused, resume, discard };
}

const PAUSED = {
  preserved: { says: "content_files.input.preserved", save: "content_files.input.save" },
  conflict: { says: "content_files.input.conflict", save: "content_files.input.keep" },
  busy: { says: "content_files.input.busy", save: undefined },
} as const satisfies Record<AutosavePause, { says: string; save: string | undefined }>;
export function PreservedInput({
  reason,
  resume,
  discard,
  keepEditing = false,
  isBusy = false,
  field,
}: {
  reason: AutosavePause;
  resume(): void;
  discard(): void;
  keepEditing?: boolean;
  /** Whether a choice is under way: a press does nothing meanwhile, and the button keeps the focus. */
  isBusy?: boolean;
  /** What the choice is about, which has the focus once it is made and its button has gone. */
  field: () => Element | null | undefined;
}) {
  const { t } = useTranslation();
  const row = useHandsFocus(field);
  const { says, save } = PAUSED[reason];
  return (
    <div role="status" ref={row} className="space-x-2 text-13">
      <span>{t(says)}</span>
      {save && (
        <button type="button" aria-disabled={isBusy} onClick={isBusy ? undefined : resume}>
          {t(keepEditing ? "content_files.input.keep_editing" : save)}
        </button>
      )}
      <button type="button" aria-disabled={isBusy} onClick={isBusy ? undefined : discard}>
        {t("content_files.input.latest")}
      </button>
    </div>
  );
}

export function AutosaveError({
  failure,
  retry,
  field,
}: {
  failure: { error: unknown } | undefined;
  retry?: () => void;
  /** What was not saved, which has the focus once the retry has gone as it is pressed. */
  field: () => Element | null | undefined;
}) {
  const { t } = useTranslation();
  const button = useHandsFocus(field);
  if (!failure || failure.error instanceof SessionChangedError) return null;
  return (
    <div role="alert">
      {t(changeMessageKey(failure.error))}{" "}
      {retry && (
        <button type="button" ref={button} onClick={retry}>
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}
