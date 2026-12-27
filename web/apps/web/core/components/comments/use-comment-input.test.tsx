// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What becomes of a comment's input once nerve has answered what was sent of it, the user having gone on meanwhile, as
// in a body drawn since: the real input, kept as a detail keeps it (../issues/fake-detail-inputs.tsx).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { observer } from "mobx-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import { heldChange } from "@/lib/auth/fake-tab";
import { track } from "@/lib/auth/fake-time";
import { COMPOSER } from "@/hooks/issue-detail/detail-input-state";
import { detailInputs, Kept } from "../issues/fake-detail-inputs";
import { useCommentInput } from "./use-comment-input";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", () => ({ rootStore: {} }));

const [NOTHING, MINE] = ["<p></p>", "<p>Mine</p>"];
let input: ReturnType<typeof useCommentInput>;
/** The input of a comment being written; or of the edit of one, given as nerve has it: a key is a key. */
const Form = observer(function Form({ comment = NOTHING }: { comment?: string }) {
  input = useCommentInput(COMPOSER, comment);
  return null;
});
/** nerve has the comment so now, as the page draws it. */
const edits = (comment: string) =>
  act(async () =>
    root.render(
      <Kept by={kept.inputs}>
        <Form comment={comment} />
      </Kept>
    )
  );
let root: Root;
let kept: Awaited<ReturnType<typeof detailInputs>>;
beforeEach(async () => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  kept = await detailInputs();
  root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <Kept by={kept.inputs}>
        <Form />
      </Kept>
    )
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  kept.dispose();
  vi.useRealTimers();
});

const write = (html: string) => act(async () => input.change(html));
const choose = (...ids: string[]) => act(async () => input.attachments.select(ids));
/** What the input holds, whether it waits for nerve's answer, and what it says went wrong. */
const holds = () => {
  const { html, attachmentIDs, unknown, error } = input.value;
  return { html, files: attachmentIDs, waits: !!unknown, error };
};
const free = { waits: false, error: undefined };
/** Sends the input. The test says when nerve has it, and then how what follows that ended. */
async function send() {
  const { sent, answer, refuse } = heldChange<void>();
  let confirm!: (html: string) => void;
  let outcome!: ReturnType<typeof track<void>>;
  await act(async () => {
    outcome = track(
      input.send((confirmed) => {
        confirm = confirmed;
        return sent;
      })
    );
  });
  return {
    outcome,
    arrives: (comment = NOTHING) => act(async () => confirm(comment)),
    ends: () => act(async () => answer()),
    fails: (error: unknown) => act(async () => refuse(error)),
  };
}
const refused = new ApiError(403, { status: 403, code: "forbidden", title: "Forbidden" });

describe("what was sent is taken off once nerve has it, and what the user has added since stays", () => {
  const next = async () => choose("notes", "next");
  it.each<[string, () => Promise<unknown>, string, string[]]>([
    ["nothing", async () => {}, NOTHING, []],
    ["another file", next, NOTHING, ["next"]],
    ["words", () => write("<p>Mine, and more</p>"), "<p>Mine, and more</p>", []],
    [
      "both",
      async () => {
        await write("<p>More</p>");
        await next();
      },
      "<p>More</p>",
      ["next"],
    ],
    ["another file in place of the one sent", () => choose("next"), NOTHING, ["next"]],
    [
      "words, and then as they were",
      async () => {
        await write("<p>More</p>");
        await write(MINE);
      },
      NOTHING,
      [],
    ],
  ])("%s", async (_what, add, html, files) => {
    await write(MINE);
    await choose("notes");
    const comment = await send();
    expect(holds()).toEqual({ html: MINE, files: ["notes"], waits: true, error: undefined });
    await add();
    await comment.arrives();
    expect(holds()).toEqual({ html, files, ...free });
    await comment.ends();
    expect(holds()).toEqual({ html, files, ...free });
  });
});

it("a comment that nerve has says nothing of the next one, however what follows it ends", async () => {
  await write(MINE);
  const first = await send();
  await first.arrives();
  await write("<p>Next</p>");
  const next = await send();
  const waiting = { html: "<p>Next</p>", files: [], waits: true, error: undefined };
  expect(holds()).toEqual(waiting);
  await first.fails(new TypeError("the read after it"));
  expect(holds()).toEqual(waiting);
  await next.fails(refused);
  expect(holds()).toEqual({ ...waiting, waits: false, error: refused });
  expect([first.outcome, next.outcome]).toEqual([
    { settled: true, value: undefined },
    { settled: true, error: refused },
  ]);
});

it.each<[string, (comment: Awaited<ReturnType<typeof send>>) => Promise<void>]>([
  ["has", (comment) => comment.arrives()],
  ["refuses", (comment) => comment.fails(refused)],
])(
  "what nerve %s says nothing of an input begun since in its place, as a cancelled edit is, sent or not",
  async (_how, answered) => {
    await write(MINE);
    await choose("notes");
    const [given, again] = [await send(), "<p>Another</p>"];
    await act(async () => input.end(NOTHING));
    await write(again);
    await choose("notes");
    await answered(given);
    expect(holds()).toEqual({ html: again, files: ["notes"], ...free });
    const [over, sent] = [await send(), { html: again, files: ["notes"], waits: true, error: undefined }];
    await act(async () => input.end(NOTHING));
    await write(again);
    await choose("notes");
    await send();
    await answered(over);
    expect(holds()).toEqual(sent);
  }
);

it("a comment that nerve has after all, as the user is about to send it again, is taken off", async () => {
  await write(MINE);
  const comment = await send();
  await act(async () => input.verify());
  await act(async () => input.allowResend());
  expect(holds()).toEqual({ html: MINE, files: [], ...free });
  await comment.arrives();
  expect(holds()).toEqual({ html: NOTHING, files: [], ...free });
});

describe("an edit begun as the save of the one before, given up since, is still out", () => {
  const [OLD, FIRST, SECOND, THEIRS] = ["<p>Old</p>", "<p>First</p>", "<p>Second</p>", "<p>Theirs</p>"];
  /** The user saves the comment as FIRST, cancels and edits it again, as yet the old one. */
  async function editedAgain() {
    await edits(OLD);
    await write(FIRST);
    const first = await send();
    await act(async () => input.end(OLD));
    return first;
  }
  it("is in no conflict with it: that change is the user's own", async () => {
    const first = await editedAgain();
    await write(SECOND);
    expect(input.conflict).toBe(false);
    await edits(FIRST);
    await first.arrives(FIRST);
    expect([input.conflict, input.value.html, input.edited()]).toEqual([false, SECOND, true]);
    const second = await send();
    await first.ends();
    await edits(SECOND);
    await second.arrives(SECOND);
    expect([input.conflict, input.edited(), holds()]).toEqual([false, false, { html: SECOND, files: [], ...free }]);
  });
  it("is in conflict with what another has written over it since", async () => {
    const first = await editedAgain();
    await write(SECOND);
    await edits(THEIRS);
    await first.arrives(FIRST);
    expect([input.conflict, input.value.html]).toEqual([true, SECOND]);
  });
  it("takes it over, with nothing typed yet", async () => {
    const first = await editedAgain();
    await first.arrives(FIRST);
    await edits(FIRST);
    expect([input.edited(), input.value.html]).toEqual([false, FIRST]);
  });
});
