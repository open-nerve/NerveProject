// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { click, draw, host, settle, type } from "@/lib/fake-dom";
import { heldChange, type HeldChange } from "@/lib/auth/fake-tab";
import { useConfirmedAutosave } from "./use-confirmed-autosave";
import {
  AutosaveWrites,
  type AutosaveOutcome,
  type AutosaveRetention,
  type AutosaveSnapshot,
} from "@/hooks/editor/autosave-retention";

let snapshot: AutosaveSnapshot<string> | undefined;
let canFlush: boolean;
let writes: AutosaveWrites<string>;
/** nerve, which stores a value as it is sent unless a test says otherwise. */
const save = vi.fn<(value: string) => Promise<string>>();
const retention: AutosaveRetention<string> = {
  read: () => snapshot,
  store: (value) => {
    snapshot = { ...value };
  },
  get writes() {
    return writes;
  },
  get canFlushOnUnmount() {
    return canFlush;
  },
};
const same = (a: string, b: string) => a === b;
/** What the host's header says of the save. */
const status = vi.fn<(value: string) => void>();
const send = (value: string) => save(value);
const unsendable = (value: string) =>
  value === "unfinished" ? value : value === "too long" ? { error: new Error("too long") } : undefined;
/** Whether something is under way in the view that `change` has not been told of. */
let underWay: boolean;
const show = vi.fn<(value: string) => void>();
const view = { show, replaceable: () => !underWay };
function Input({ initial = "original", disabled = false }: { initial?: string; disabled?: boolean }) {
  const input = useConfirmedAutosave({
    initial,
    same,
    save: send,
    status,
    disabled,
    retention,
    unsendable,
    view,
  });
  return (
    <>
      <input value={input.value} onChange={(event) => input.change(event.target.value)} {...input.composition} />
      <output>{input.paused ?? "ready"}</output>
      <button onClick={input.resume}>resume</button>
      <button onClick={input.discard}>discard</button>
      <button onClick={input.retry}>retry</button>
      <button onClick={() => void input.replaceWith(() => send("restored"))}>restore</button>
      {input.failure && <span role="alert">refused</span>}
    </>
  );
}
beforeEach(() => {
  vi.useFakeTimers();
  snapshot = undefined;
  writes = new AutosaveWrites();
  canFlush = true;
  underWay = false;
  show.mockReset();
  status.mockReset();
  save.mockReset().mockImplementation(async (value) => value);
});
const render = async (shown: boolean, initial = "original") => draw(shown ? <Input initial={initial} /> : null);
it("retains an unattempted input across owner verification, without flushing or resending on remount", async () => {
  await render(true);
  await type(host.querySelector("input"), "keep local");
  canFlush = false;
  await render(false);
  expect(save).not.toHaveBeenCalled();
  expect(status, "nor does the header call it saved").not.toHaveBeenCalledWith("saved");
  canFlush = true;
  await render(true);
  await settle(3000);
  expect(host.querySelector("input")!.value).toBe("keep local");
  expect(host.querySelector("output")!.textContent).toBe("preserved");
  expect(save).not.toHaveBeenCalled();
  await click("resume");
  expect(save).toHaveBeenCalledExactlyOnceWith("keep local");
  expect(host.querySelector("output")!.textContent).toBe("ready");
});
it("editing a preserved input on an unchanged base resumes the ordinary debounce", async () => {
  await render(true);
  await type(host.querySelector("input"), "keep local");
  canFlush = false;
  await render(false);
  canFlush = true;
  await render(true);
  expect(host.querySelector("output")!.textContent).toBe("preserved");
  await type(host.querySelector("input"), "keep local, amended");
  await settle(3000);
  expect(save).toHaveBeenCalledExactlyOnceWith("keep local, amended");
  expect(host.querySelector("output")!.textContent).toBe("ready");
});
it("preserves a refused revision and never retries it merely because the body mounts", async () => {
  save.mockRejectedValueOnce(new Error("refused"));
  await render(true);
  await type(host.querySelector("input"), "keep refusal");
  await settle(3000);
  canFlush = false;
  await render(false);
  canFlush = true;
  await render(true);
  await settle(3000);
  expect(host.querySelector("input")!.value).toBe("keep refusal");
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  expect(save).toHaveBeenCalledTimes(1);
  await click("resume");
  expect(save).toHaveBeenCalledTimes(2);
});
it("a changed canonical base preserves local text and requires an explicit conflict decision", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  canFlush = false;
  await render(false);
  canFlush = true;
  await render(true, "theirs");
  expect(host.querySelector("input")!.value).toBe("mine");
  expect(host.querySelector("output")!.textContent).toBe("conflict");
  await type(host.querySelector("input"), "mine amended");
  await settle(3000);
  expect(save).not.toHaveBeenCalled();
  await click("resume");
  expect(save).toHaveBeenCalledExactlyOnceWith("mine amended");
});
it("choosing the latest canonical base discards only the local input and makes no write", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  canFlush = false;
  await render(false);
  canFlush = true;
  await render(true, "theirs");
  await click("discard");
  await settle(3000);
  expect(host.querySelector("input")!.value).toBe("theirs");
  expect(save).not.toHaveBeenCalled();
  expect(snapshot?.dirty).toBe(false);
});
it("a fresh read proving the local value is already saved removes the resume action without another write", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  canFlush = false;
  await render(false);
  canFlush = true;
  await render(true, "mine");
  await settle(3000);
  expect(host.querySelector("output")!.textContent).toBe("ready");
  expect(save).not.toHaveBeenCalled();
});
it("a later ordinary canonical update exposes a conflict before the debounce may overwrite it", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  await render(true, "theirs");
  await settle(3000);
  expect(host.querySelector("output")!.textContent).toBe("conflict");
  expect(save).not.toHaveBeenCalled();
});

/** nerve holds each write until the test answers it, and stores it in its own writing. */
function heldNerve() {
  const held: HeldChange<string>[] = [];
  save.mockImplementation(() => {
    const next = heldChange<string>();
    held.push(next);
    return next.sent;
  });
  const control = (index: number, how: (write: HeldChange<string>) => void) =>
    act(async () => {
      expect(held.length, `write ${index}`).toBeGreaterThanOrEqual(index);
      how(held[index - 1]!);
    });
  return {
    answer: (index: number, stored: string) => control(index, (write) => write.answer(stored)),
    refuse: (index: number) => control(index, (write) => write.refuse(new Error("refused"))),
  };
}
const shown = () => host.querySelector("input")!.value;
const state = () => host.querySelector("output")!.textContent;
it("a base drawn while a write is out waits for its answer, which says that it is nerve's writing of what was sent", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "it's mine ");
  await settle(3000);
  await render(true, "it&#39;s mine");
  expect([shown(), state()], "before the answer").toEqual(["it's mine ", "ready"]);
  await nerve.answer(1, "it&#39;s mine");
  expect([shown(), state()], "after it").toEqual(["it's mine ", "ready"]);
  expect(snapshot?.dirty).toBe(false);
  await type(host.querySelector("input"), "it's mine too");
  await type(host.querySelector("input"), "it's mine ");
  await settle(3000);
  expect(save, "an edit back to what nerve stored is saved already").toHaveBeenCalledTimes(1);
});
it("another's change drawn while a write is out, and overwritten by it, asks nothing", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine ");
  await settle(3000);
  await render(true, "theirs");
  expect(state()).toBe("ready");
  await render(true, "mine");
  await nerve.answer(1, "mine");
  expect([shown(), state()]).toEqual(["mine ", "ready"]);
});
it("a refused write leaves another's change drawn meanwhile in conflict with the input", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine");
  await settle(3000);
  await render(true, "theirs");
  await nerve.refuse(1);
  expect([shown(), state()]).toEqual(["mine", "conflict"]);
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  await click("resume");
  expect(save).toHaveBeenCalledTimes(2);
});
it("another's change drawn after the write's echo replaces a saved input and conflicts with a newer one", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine ");
  await settle(3000);
  await render(true, "mine");
  await render(true, "theirs");
  await nerve.answer(1, "mine");
  expect([shown(), state()], "nothing typed since").toEqual(["theirs", "ready"]);
  await type(host.querySelector("input"), "mine again ");
  await settle(3000);
  await type(host.querySelector("input"), "mine again and more");
  await render(true, "theirs again");
  await nerve.answer(2, "mine again");
  expect([shown(), state()], "typed since").toEqual(["mine again and more", "conflict"]);
  await settle(3000);
  expect(save).toHaveBeenCalledTimes(2);
});
it("the last edit flushed by a body that is drawn again at once is saved by that write alone", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine ");
  await render(false);
  await render(true);
  expect(save).toHaveBeenCalledTimes(1);
  await render(true, "mine");
  await nerve.answer(1, "mine");
  await settle(3000);
  expect([shown(), state()]).toEqual(["mine ", "ready"]);
  expect(snapshot?.dirty).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
});
it("the answer to a withdrawn body's write is not taken for another's change by input edited since", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine ");
  await settle(3000);
  canFlush = false;
  await render(false);
  canFlush = true;
  await render(true);
  await type(host.querySelector("input"), "mine too ");
  await render(true, "mine");
  await nerve.answer(1, "mine");
  expect([shown(), state()]).toEqual(["mine too ", "ready"]);
  await settle(3000);
  expect(save.mock.calls.map(([value]) => value)).toEqual(["mine ", "mine too "]);
});
it("an answer that comes while no body is drawn is heard by the next: newer input is preserved, not in conflict", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine ");
  await settle(3000);
  await type(host.querySelector("input"), "mine and more");
  canFlush = false;
  await render(false);
  await nerve.answer(1, "mine");
  canFlush = true;
  await render(true, "mine");
  expect([shown(), state()]).toEqual(["mine and more", "preserved"]);
});
it("a refusal that comes while no body is drawn is heard by the next", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine");
  await settle(3000);
  canFlush = false;
  await render(false);
  await nerve.refuse(1);
  canFlush = true;
  await render(true);
  expect([shown(), state()]).toEqual(["mine", "preserved"]);
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
});
it("choosing the latest saved content while a withdrawn body's write is still out ends at what that write stored", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine ");
  await settle(3000);
  canFlush = false;
  await render(false);
  canFlush = true;
  await render(true);
  await click("discard");
  expect([shown(), state()]).toEqual(["original", "ready"]);
  await render(true, "mine");
  await nerve.answer(1, "mine");
  expect([shown(), state()]).toEqual(["mine", "ready"]);
});
it("input taken back to the old base during a conflict can still be kept", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  await render(true, "theirs");
  await type(host.querySelector("input"), "original");
  expect(state()).toBe("conflict");
  await click("resume");
  expect(save).toHaveBeenCalledExactlyOnceWith("original");
  expect(state()).toBe("ready");
});

const waitsFor = () => snapshot?.waitsFor;
it("waits for nerve while a save is out or goes by itself, and for the user once one is refused", async () => {
  const nerve = heldNerve();
  await render(true);
  expect(waitsFor(), "nothing typed").toBeUndefined();
  await type(host.querySelector("input"), "mine");
  expect(waitsFor(), "before the debounce").toBe("nerve");
  await settle(3000);
  expect(waitsFor(), "sent").toBe("nerve");
  await nerve.refuse(1);
  expect(waitsFor(), "refused").toBe("user");
  await click("retry");
  expect(waitsFor(), "sent again").toBe("nerve");
  await nerve.answer(2, "mine");
  expect(waitsFor(), "stored").toBeUndefined();
});
it("waits for the user when another's change is in conflict, and for nerve once he keeps his", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  await render(true, "theirs");
  expect(waitsFor()).toBe("user");
  await type(host.querySelector("input"), "mine too");
  expect(waitsFor()).toBe("user");
  await click("resume");
  await settle(3000);
  expect(waitsFor()).toBeUndefined();
});
it("waits for the user when its body was withdrawn before the save, unless that save is out already", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine");
  canFlush = false;
  await render(false);
  expect(waitsFor(), "no body drawn").toBe("user");
  canFlush = true;
  await render(true);
  expect([state(), waitsFor()]).toEqual(["preserved", "user"]);
  await click("resume");
  canFlush = false;
  await render(false);
  expect(waitsFor(), "sent, no body drawn").toBe("nerve");
  canFlush = true;
  await render(true);
  expect([state(), waitsFor()], "sent").toEqual(["preserved", "nerve"]);
  await nerve.answer(1, "mine");
  expect(waitsFor()).toBeUndefined();
});
it("waits for the user when the end of its body would not save it: unfinished, or read-only", async () => {
  await render(true);
  await type(host.querySelector("input"), "unfinished");
  await settle(3000);
  expect(waitsFor(), "unfinished").toBe("user");
  await type(host.querySelector("input"), "finished");
  expect(waitsFor(), "finished").toBe("nerve");
  await draw(<Input disabled />);
  expect(waitsFor(), "read-only").toBe("user");
  await render(false);
  expect(save).not.toHaveBeenCalled();
});
it("waits for the user over a value nerve would refuse, though an earlier one is still on its way", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine");
  await settle(3000);
  await type(host.querySelector("input"), "too long");
  expect([refusal(), waitsFor()], "before the debounce").toEqual([false, "user"]);
  await settle(3000);
  expect([refusal(), waitsFor()], "refused here, never sent").toEqual([true, "user"]);
  await nerve.answer(1, "mine");
  expect([shown(), refusal(), waitsFor()], "the earlier one stored").toEqual(["too long", true, "user"]);
  expect(sent()).toEqual(["mine"]);
});
it("each edit starts the debounce anew", async () => {
  await render(true);
  await type(host.querySelector("input"), "mi");
  await settle(1000);
  await type(host.querySelector("input"), "mine");
  await settle(1000);
  expect(sent()).toEqual([]);
  await settle(500);
  expect(sent()).toEqual(["mine"]);
});
describe("as the page is hidden", () => {
  const hide = async (visibility: DocumentVisibilityState = "hidden") =>
    act(async () => {
      const page = vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
      document.dispatchEvent(new Event("visibilitychange"));
      page.mockRestore();
    });
  const compose = async (event: "compositionstart" | "compositionend") =>
    act(async () => {
      host.querySelector("input")!.focus();
      host.querySelector("input")!.dispatchEvent(new CompositionEvent(event, { bubbles: true }));
    });
  it("saves the value at once, and not as the page is shown again", async () => {
    await render(true);
    await type(host.querySelector("input"), "mine");
    await hide("visible");
    expect(sent()).toEqual([]);
    await hide();
    expect(sent()).toEqual(["mine"]);
  });
  it("sends nothing that waits for the user: refused, in conflict, unfinished, or not to be flushed", async () => {
    await render(true);
    await type(host.querySelector("input"), "unfinished");
    await hide();
    canFlush = false;
    await type(host.querySelector("input"), "withheld");
    await hide();
    canFlush = true;
    expect(sent()).toEqual([]);
    save.mockRejectedValueOnce(new Error("refused"));
    await type(host.querySelector("input"), "mine");
    await hide();
    expect([sent(), refusal()]).toEqual([["mine"], true]);
    await hide();
    await type(host.querySelector("input"), "mine too");
    await render(true, "theirs");
    await hide();
    expect([sent(), state()]).toEqual([["mine"], "conflict"]);
  });
  it("what another wrote as an input method began to spell is not taken for what the user had typed", async () => {
    await render(true);
    await compose("compositionstart");
    await render(true, "theirs");
    await type(host.querySelector("input"), "theirs ni");
    await hide();
    expect(sent()).toEqual([]);
    await type(host.querySelector("input"), "theirs 你");
    await compose("compositionend");
    await hide();
    expect(sent()).toEqual(["theirs 你"]);
  });
  it("while a spelling that had stood is out, what was there before it is not sent over it", async () => {
    await render(true);
    await compose("compositionstart");
    await type(host.querySelector("input"), "ni");
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    await hide();
    await type(host.querySelector("input"), "nih");
    await hide();
    expect(sent()).toEqual(["ni"]);
  });
});
it("input that turning read-only kept from being saved is saved once editable again", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  await draw(<Input disabled />);
  await settle(3000);
  expect(sent(), "read-only").toEqual([]);
  await render(true);
  expect(sent(), "as after an edit, not at once").toEqual([]);
  await settle(3000);
  expect([sent(), state(), waitsFor()]).toEqual([["mine"], "ready", undefined]);
});
it("turning editable again sends neither what was refused nor what waits for the user", async () => {
  const turned = async (initial = "original") => {
    await draw(<Input initial={initial} disabled />);
    await render(true, initial);
    await settle(3000);
  };
  save.mockRejectedValueOnce(new Error("refused"));
  await render(true);
  await type(host.querySelector("input"), "mine");
  await settle(3000);
  await turned();
  expect([sent(), refusal()]).toEqual([["mine"], true]);
  await type(host.querySelector("input"), "mine too");
  await turned("theirs");
  expect([sent(), state()]).toEqual([["mine"], "conflict"]);
});
it("waits for nerve, not for the user, while a replacement of his input is confirmed", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine");
  await render(true, "theirs");
  expect(waitsFor()).toBe("user");
  await click("restore");
  expect(waitsFor()).toBe("nerve");
  await nerve.answer(1, "restored");
  expect(waitsFor()).toBeUndefined();
});

const refusal = () => !!host.querySelector('[role="alert"]');
const sent = () => save.mock.calls.map(([value]) => value);
it("saving preserved input waits for the write a withdrawn body left out, and once that is refused saves it", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine ");
  await settle(3000);
  canFlush = false;
  await render(false);
  canFlush = true;
  await render(true);
  expect(state()).toBe("preserved");
  await click("resume");
  expect(sent(), "it is on its way already").toEqual(["mine "]);
  await nerve.refuse(1);
  expect([state(), refusal(), waitsFor()]).toEqual(["preserved", true, "user"]);
  await click("resume");
  await nerve.answer(2, "mine");
  expect([state(), refusal(), waitsFor()], "saved").toEqual(["ready", false, undefined]);
  expect(sent()).toEqual(["mine ", "mine "]);
});
it("input kept over another's change stands on it: the old base, typed again, is saved", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "mine");
  await render(true, "theirs");
  await click("resume");
  await nerve.refuse(1);
  await type(host.querySelector("input"), "original");
  await settle(3000);
  expect(sent()).toEqual(["mine", "original"]);
});
it("a replacement confirmed during a conflict ends it, before its own base is drawn", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  await render(true, "theirs");
  await click("restore");
  expect([shown(), state()]).toEqual(["restored", "ready"]);
  await render(true, "restored");
  expect([shown(), state()]).toEqual(["restored", "ready"]);
});
it("an earlier write refused says nothing of the newer input, which is saved", async () => {
  const nerve = heldNerve();
  await render(true);
  await type(host.querySelector("input"), "one");
  await settle(3000);
  await type(host.querySelector("input"), "two");
  await nerve.refuse(1);
  expect([refusal(), waitsFor()]).toEqual([false, "nerve"]);
  await settle(3000);
  await nerve.answer(2, "two");
  expect([sent(), refusal(), state()]).toEqual([["one", "two"], false, "ready"]);
});
it("a conflict whose other change is undone leaves the input preserved, and editing it saves it", async () => {
  await render(true);
  await type(host.querySelector("input"), "mine");
  await render(true, "theirs");
  await render(true, "original");
  expect(state()).toBe("preserved");
  await type(host.querySelector("input"), "mine too");
  await settle(3000);
  expect([sent(), state()]).toEqual([["mine too"], "ready"]);
});

describe("the writes of an input that has ended, with no body to draw it", () => {
  let heard: AutosaveOutcome<string>[];
  beforeEach(() => {
    heard = [];
  });
  const end = () => writes.tellLast((outcome) => heard.push(outcome));
  /** Sends a value, which nerve stores or refuses as the test says. */
  const write = (value: string, revision: number) => {
    const change = heldChange<string>();
    const done = writes.send(value, revision, () => change.sent);
    const control = (now: () => void) => {
      now();
      return done;
    };
    return {
      store: () => control(() => change.answer(value)),
      refuse: () => control(() => change.refuse(new Error(value))),
    };
  };
  it("tell how the last one ends, whether it was out already or goes with the body", async () => {
    const first = write("one", 1);
    end();
    const last = write("two", 2);
    await first.refuse();
    expect(heard, "the first says nothing of the input").toEqual([]);
    await last.store();
    expect(heard).toEqual([{ input: "two", revision: 2, stored: "two" }]);
  });
  it("tell nothing of one that ended before", async () => {
    await write("one", 1).refuse();
    end();
    expect(heard).toEqual([]);
    await write("two", 2).refuse();
    expect(heard).toEqual([{ input: "two", revision: 2, error: new Error("two") }]);
  });
  it("tell it though the last body stops listening after that", async () => {
    const body = vi.fn<(outcome: AutosaveOutcome<string>) => void>();
    const stop = writes.listen(body);
    end();
    stop();
    await write("one", 1).refuse();
    expect([heard.length, body.mock.calls]).toEqual([1, []]);
  });
});

describe("a body that takes the place of another in one render, as when the peek changes its style", () => {
  const next = async (initial = "original") => draw(<Input key="next" initial={initial} />);
  it("knows that the last edit is on its way, sent as the other ended, and waits for the user once it is refused", async () => {
    const nerve = heldNerve();
    await render(true);
    await type(host.querySelector("input"), "mine");
    await next();
    expect([sent(), shown(), waitsFor()]).toEqual([["mine"], "mine", "nerve"]);
    expect(status, "nor does the header call it saved").not.toHaveBeenCalledWith("saved");
    await nerve.refuse(1);
    expect([state(), refusal(), waitsFor()]).toEqual(["preserved", true, "user"]);
    await click("resume");
    await nerve.answer(2, "mine");
    expect([sent(), state(), waitsFor()]).toEqual([["mine", "mine"], "ready", undefined]);
  });
});

describe("another's change that comes while something is under way in the view, with nothing typed", () => {
  const busy = async () => {
    await render(true);
    underWay = true;
    await render(true, "theirs");
  };
  it("waits: the old value is neither replaced nor sent over theirs", async () => {
    await busy();
    expect([shown(), state(), show.mock.calls]).toEqual(["original", "busy", []]);
    expect(waitsFor(), "leaving would end it").toBe("user");
    await click("resume");
    await settle(3000);
    expect([sent(), state()]).toEqual([[], "busy"]);
  });
  it("is in conflict with it once it ends in a change of the value", async () => {
    await busy();
    underWay = false;
    await type(host.querySelector("input"), "original and an image");
    expect(state()).toBe("conflict");
    await settle(3000);
    expect(sent()).toEqual([]);
    await click("resume");
    expect([sent(), state()]).toEqual([["original and an image"], "ready"]);
  });
  it("takes its place once the user chooses the latest", async () => {
    await busy();
    await click("discard");
    expect([shown(), state(), waitsFor()]).toEqual(["theirs", "ready", undefined]);
    expect(show.mock.calls).toEqual([["theirs"]]);
  });
  it("takes its place once it can: at the next base, or as the body turns read-only", async () => {
    await busy();
    underWay = false;
    await render(true, "theirs again");
    expect([shown(), state()]).toEqual(["theirs again", "ready"]);
    underWay = true;
    await render(true, "theirs at last");
    expect(state()).toBe("busy");
    underWay = false;
    await draw(<Input initial="theirs at last" disabled />);
    expect([shown(), state()]).toEqual(["theirs at last", "ready"]);
    expect(sent()).toEqual([]);
  });
  it("leaves nothing to wait for when it is undone, or when the body, and what was under way in it, ends", async () => {
    await busy();
    await render(true, "original");
    expect([shown(), state(), waitsFor()]).toEqual(["original", "ready", undefined]);
    await render(true, "theirs");
    canFlush = false;
    await render(false);
    expect(waitsFor()).toBeUndefined();
    await render(true, "theirs");
    expect([shown(), state()]).toEqual(["theirs", "ready"]);
  });
});
