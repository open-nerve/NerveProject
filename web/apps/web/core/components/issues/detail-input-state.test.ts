// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { reaction } from "mobx";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { json, problem } from "@/lib/auth/fake-nerve";
import { heldChange } from "@/lib/auth/fake-tab";
import { track, until } from "@/lib/auth/fake-time";
import { loadProjects } from "@/store/project/fake-projects";
import { contentAssetTab } from "@/store/asset/fake-assets";
import { IssueDetailInputState, type RetainedForm } from "./detail-input-state";
vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/lib/store-context", () => ({ rootStore: {} }));
const close: (() => void)[] = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  close.splice(0).forEach((done) => done());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function fixture() {
  const tab = await contentAssetTab();
  const refusedLate = vi.fn<ConstructorParameters<typeof IssueDetailInputState>[4]>();
  const inputs = new IssueDetailInputState(tab.app.issue, tab.workspace.id, tab.project.id, tab.issue.id, refusedLate);
  inputs.activate();
  close.push(() => {
    inputs.deactivate();
    tab.app.dispose();
  });
  return { ...tab, inputs, refusedLate };
}
const snapshot = {
  value: "Unsent title",
  confirmed: "Server title",
  revision: 3,
  attempted: 2,
  dirty: true,
  failure: undefined,
};
it("keeps only local input and confirmed receipts through a read again and a temporary owner read refusal", async () => {
  const tab = await fixture();
  const slot = tab.inputs.slot("title");
  slot.store(snapshot);
  tab.inputs.confirm({ kind: "uploaded", id: "uploaded-file" }, "files");
  const read = track(tab.app.issue.issues.refreshAuthoritative(tab.issue.id, { afterWrite: true }));
  const reads = () => tab.nerve.to(`/api/v0/issues/${tab.issue.id}`);
  await until(() => reads().length === 1, "owner pending");
  expect([tab.inputs.current, slot.read()]).toEqual([true, snapshot]);
  reads()[0]!.answer(problem(503, "server_busy"));
  await until(() => read.settled, "owner refused");
  expect(read.error).toMatchObject({ status: 503 });
  expect(tab.app.issue.issues.getIssueDetailById(tab.issue.id), "the body is withdrawn").toBeUndefined();
  expect(slot.read()).toEqual(snapshot);
  expect(tab.inputs.receipts).toEqual([{ kind: "uploaded", id: "uploaded-file" }]);
  await tab.readIssue();
  expect(slot.read()).toEqual(snapshot);
  // The focus the command lost returns once, to the control that sent it.
  expect(tab.inputs.takeFocus("other files")).toBe(false);
  expect(tab.inputs.takeFocus("files")).toBe(true);
  expect(tab.inputs.takeFocus("files")).toBe(false);
  // The control has its focus back; the notice stays with the shown body and ends when the body is next withdrawn.
  expect(tab.inputs.receipts).toEqual([{ kind: "uploaded", id: "uploaded-file" }]);
  const later = track(tab.app.issue.issues.refreshAuthoritative(tab.issue.id, { afterWrite: true }));
  await until(() => reads().length === 3, "later owner read");
  expect(tab.inputs.receipts).toEqual([{ kind: "uploaded", id: "uploaded-file" }]);
  reads()[2]!.answer(problem(503, "server_busy"));
  await until(() => later.settled, "later owner read settled");
  expect(tab.inputs.receipts).toEqual([]);
});
it("a body that ends while its work item is read again saves its last edit, but not one withdrawn as that read failed", async () => {
  const tab = await fixture();
  const flushes = () => (["title", "description"] as const).map((key) => tab.inputs.slot(key).canFlushOnUnmount);
  const reads = () => tab.nerve.to(`/api/v0/issues/${tab.issue.id}`);
  const readAgain = async (n: number) => {
    const read = track(tab.app.issue.issues.refreshAuthoritative(tab.issue.id, { afterWrite: true }));
    await until(() => reads().length === n, `read ${n}`);
    return async (answer: Response) => {
      reads()[n - 1]!.answer(answer);
      await until(() => read.settled, `read ${n} answered`);
    };
  };
  const refuse = await readAgain(1);
  expect(flushes()).toEqual([true, true]);
  await refuse(problem(503, "server_busy"));
  expect(flushes(), "the user is asked instead").toEqual([false, false]);
  const give = await readAgain(2);
  expect(flushes(), "still withdrawn").toEqual([false, false]);
  await give(json(200, tab.issue));
  expect(flushes()).toEqual([true, true]);
});
it("a new command ends the previous result's notice and its pending focus return", async () => {
  const tab = await fixture();
  tab.inputs.confirm({ kind: "uploaded", id: "uploaded-file" }, "files");
  tab.inputs.beginCommand();
  expect(tab.inputs.receipts).toEqual([]);
  expect(tab.inputs.takeFocus("files")).toBe(false);
  tab.inputs.confirm({ kind: "deleted", id: "deleted-file" }, "files");
  expect(tab.inputs.receipts).toEqual([{ kind: "deleted", id: "deleted-file" }]);
});
it("the focus goes back once, to the control named, and never from one the user has chosen", async () => {
  const tab = await fixture();
  const [row, chosen] = ["row", "chosen"].map(() => document.body.appendChild(document.createElement("button")));
  onTestFinished(() => [row, chosen].forEach((button) => button!.remove()));
  // The user has it on a control of his while the command is out: what a dialog leaves behind is another matter.
  row!.focus();
  tab.inputs.returnFocus("composer");
  expect(tab.inputs.takeFocus("composer")).toBe(false);
  row!.blur();
  expect(tab.inputs.takeFocus("composer"), "not later either").toBe(false);
  tab.inputs.dialogLeft("composer");
  row!.focus();
  expect(tab.inputs.returnsFocusTo("composer"), "not before the dialog has left it somewhere").toBe(false);
  await Promise.resolve();
  await Promise.resolve();
  expect(tab.inputs.returnsFocusTo("composer")).toBe(true);
  expect(tab.inputs.takeFocus("files")).toBe(false);
  expect(tab.inputs.takeFocus("composer")).toBe(true);
  expect(document.activeElement, "nothing has it until the composer does").toBe(document.body);
  expect([tab.inputs.returnsFocusTo("composer"), tab.inputs.takeFocus("composer")]).toEqual([false, false]);
  tab.inputs.returnFocus("composer");
  tab.inputs.dialogLeft();
  await Promise.resolve();
  await Promise.resolve();
  chosen!.focus();
  expect(tab.inputs.takeFocus("composer")).toBe(false);
});
it("the end of the input ends the return of the focus with it", async () => {
  const tab = await fixture();
  tab.inputs.returnFocus("composer");
  tab.inputs.deactivate();
  tab.inputs.activate();
  expect(tab.inputs.current).toBe(true);
  expect(tab.inputs.takeFocus("composer")).toBe(false);
});
it.each([401, 403, 404])(
  "a final owner %i retires local input permanently, even when the same ID returns",
  async (status) => {
    const tab = await fixture();
    const slot = tab.inputs.slot("title");
    slot.store(snapshot);
    const read = track(tab.app.issue.issues.refreshAuthoritative(tab.issue.id));
    await until(() => tab.nerve.calls.length === 1, "owner read");
    tab.nerve.calls[0]!.answer(problem(status, status === 404 ? "issue.not_found" : "forbidden"));
    await until(() => read.settled, "owner refusal");
    expect(tab.inputs.current).toBe(false);
    expect(slot.read()).toBeUndefined();
    expect(tab.inputs.receipts).toEqual([]);
    await tab.readIssue();
    slot.store(snapshot);
    expect(slot.read()).toBeUndefined();
    expect(tab.inputs.current).toBe(false);
  }
);
it("permission ABA cannot revive an earlier host or its local edits", async () => {
  const tab = await fixture();
  const slot = tab.inputs.slot("title");
  slot.store(snapshot);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, [tab.project]);
  await tab.readIssue();
  expect(tab.inputs.current).toBe(false);
  expect(slot.read()).toBeUndefined();
  tab.inputs.confirm({ kind: "deleted", id: "old" }, "files");
  expect(tab.inputs.receipts).toEqual([]);
  expect(tab.inputs.takeFocus("files")).toBe(false);
  const fresh = new IssueDetailInputState(tab.app.issue, tab.workspace.id, tab.project.id, tab.issue.id, () => {});
  fresh.activate();
  close.push(() => fresh.deactivate());
  expect(fresh.current).toBe(true);
  expect(fresh.slot("title").read()).toBeUndefined();
});
it("a confirmed issue deletion clears input without borrowing another issue's row", async () => {
  const tab = await fixture();
  const slot = tab.inputs.slot("title");
  slot.store(snapshot);
  tab.app.issue.issues.confirmChange(
    { id: tab.issue.id, beforeSnapshot: { kind: "known", issue: tab.issue }, after: null },
    tab.app.issue.permissionReads.capture()
  );
  expect(tab.inputs.current).toBe(false);
  expect(slot.read()).toBeUndefined();
});
it("host instances and form keys do not share local text, receipts or selected IDs", async () => {
  const tab = await fixture();
  const peek = new IssueDetailInputState(tab.app.issue, tab.workspace.id, tab.project.id, tab.issue.id, () => {});
  peek.activate();
  close.push(() => peek.deactivate());
  tab.inputs.slot("title").store(snapshot);
  tab.inputs.slot("description").store({ ...snapshot, value: "<p>Body</p>" });
  tab.inputs
    .form("new-comment")
    .store({ html: "<p>Comment</p>", baseHTML: "", attachmentIDs: ["asset-a"], revision: 1 });
  expect(peek.slot("title").read()).toBeUndefined();
  expect(tab.inputs.slot("description").read()?.value).toBe("<p>Body</p>");
  expect(tab.inputs.form(tab.comment.id).read()).toBeUndefined();
  const form = tab.inputs.form("new-comment").read()!;
  form.attachmentIDs.push("must-not-leak");
  expect(tab.inputs.form("new-comment").read()?.attachmentIDs).toEqual(["asset-a"]);
  tab.inputs.deactivate();
  expect(tab.inputs.slot("title").read()).toBeUndefined();
  expect(peek.current).toBe(true);
});
it("StrictMode reactivation starts empty and old slots cannot write into the new activation", async () => {
  const tab = await fixture();
  const old = tab.inputs.slot("title");
  old.store(snapshot);
  tab.inputs.deactivate();
  tab.inputs.activate();
  old.store(snapshot);
  expect(old.read()).toBeUndefined();
  expect(tab.inputs.slot("title").read()).toBeUndefined();
  expect(tab.inputs.current).toBe(true);
});
it("a known write refusal is local input, not a reason to discard it", async () => {
  const tab = await fixture();
  const error = { status: 422 };
  const slot = tab.inputs.slot("description");
  slot.store({ ...snapshot, failure: { error }, attempted: 3 });
  expect(slot.read()?.failure?.error).toBe(error);
  expect(tab.inputs.current).toBe(true);
});
it("tells what is on its way to nerve from what waits for the user alone", async () => {
  const tab = await fixture();
  const kept = () => [tab.inputs.saving, tab.inputs.held];
  const [title, description] = [tab.inputs.slot("title"), tab.inputs.slot("description")];
  expect(kept()).toEqual([false, false]);
  title.store({ ...snapshot, waitsFor: "nerve" });
  expect(kept(), "a save on its way").toEqual([true, false]);
  description.store({ ...snapshot, waitsFor: "user" });
  expect(kept(), "beside a refused one").toEqual([true, true]);
  description.store({ ...snapshot, dirty: false });
  title.store({ ...snapshot, dirty: false });
  expect(kept(), "both saved").toEqual([false, false]);
  title.store({ ...snapshot, waitsFor: "user" });
  expect(kept(), "refused").toEqual([false, true]);
  tab.app.dispose();
  expect(kept(), "the session ended").toEqual([false, false]);
});
it.each(["refused", "stored"] as const)("knows that a write was %s while no body is drawn to say so", async (how) => {
  const tab = await fixture();
  const slot = tab.inputs.slot("title");
  const write = heldChange<string>();
  const sent = slot.writes.send("Unsent title", 3, () => write.sent);
  slot.store({ ...snapshot, attempted: 3, waitsFor: "nerve" });
  const held = vi.fn<(held: boolean) => void>();
  close.push(reaction(() => tab.inputs.held, held));
  if (how === "refused") write.refuse(new Error("refused"));
  else write.answer("Unsent title");
  await sent;
  expect([tab.inputs.saving, tab.inputs.held]).toEqual([false, how === "refused"]);
  expect(held.mock.calls.map(([now]) => now)).toEqual(how === "refused" ? [true] : []);
});

/** Whom the comments wait for: what waits for the user is lost by leaving, what waits for nerve is not. */
const waitsFor = ({ held, saving }: IssueDetailInputState) => (held ? "user" : saving ? "nerve" : undefined);
const STORED = "<p>Stored</p>";
const ERASED = '<p class="editor-paragraph-block"></p>';
const TEXT = '<p class="editor-paragraph-block">Mine</p>';
const MENTION = '<p><mention-component entity_identifier="u-1" entity_name="user_mention"></mention-component></p>';
const IMAGE = '<image-component id="n-1" src="11111111-1111-4111-8111-000000000001"></image-component>';
const NO_FILE = '<image-component id="n-1" status="pending"></image-component>';
const written = (html: string, rest: Partial<RetainedForm> = {}): RetainedForm => ({
  html,
  baseHTML: "<p></p>",
  attachmentIDs: [],
  revision: 1,
  ...rest,
});
const edited = (html: string, rest: Partial<RetainedForm> = {}) =>
  written(html, { baseHTML: STORED, editing: true, ...rest });
it.each([
  ["a new comment of blanks", written("<p> &nbsp;</p><p></p>"), undefined],
  ["a new comment erased again", written(ERASED, { revision: 9 }), undefined],
  ["a new comment", written(TEXT), "user"],
  ["a new comment that is a mention", written(MENTION), "user"],
  ["a new comment that is an image", written(IMAGE), "user"],
  ["a new comment that is an image without its file, which keeps it from being sent", written(NO_FILE), undefined],
  ["a new comment beside an image without its file", written(TEXT + NO_FILE), "user"],
  ["a new comment that is a prepared file", written("<p></p>", { attachmentIDs: ["file"], revision: 0 }), "user"],
  ["a new comment that nerve refused", written(TEXT, { error: new Error("refused"), rejectedRevision: 1 }), "user"],
  ["a new comment that nerve may have", written(TEXT, { error: new Error("lost"), unknown: true }), "user"],
  ["an edit left as it was", edited(STORED, { revision: 0 }), undefined],
  ["an edit", edited(TEXT), "user"],
  ["an edit taken back", edited(STORED, { revision: 2 }), undefined],
  ["an edit that erased everything", edited(ERASED), undefined],
  ["an edit that has ended", edited(STORED, { revision: 2, editing: false }), undefined],
] as const)("leaving loses of %s what the user alone can send", async (_what, form, whom) => {
  const tab = await fixture();
  const held = vi.fn<(held: boolean) => void>();
  close.push(reaction(() => tab.inputs.held, held));
  const slot = tab.inputs.form(form.editing === undefined ? "new-comment" : tab.comment.id);
  expect(waitsFor(tab.inputs), "nothing written yet").toBeUndefined();
  slot.store(form);
  expect(waitsFor(tab.inputs)).toBe(whom);
  expect(
    held.mock.calls.map(([now]) => now),
    "whoever watches it is told"
  ).toEqual(whom ? [true] : []);
  tab.app.dispose();
  expect(waitsFor(tab.inputs), "the session has ended").toBeUndefined();
});
it("no comment is lost once the permission to it is", async () => {
  const tab = await fixture();
  tab.inputs.form("new-comment").store(written(TEXT));
  expect(waitsFor(tab.inputs)).toBe("user");
  await loadProjects(tab.nerve, tab.app.projectRoot.project, tab.workspace, []);
  expect(waitsFor(tab.inputs)).toBeUndefined();
});
it.each(["refused", "stored"] as const)("a comment on its way waits for nerve, until it is %s", async (how) => {
  const tab = await fixture();
  const comment = tab.inputs.form("new-comment");
  comment.store(written(TEXT));
  const write = heldChange<string>();
  let arrived!: () => void;
  const sent = track(
    comment.send((then) => {
      arrived = then;
      return write.sent;
    })
  );
  expect(waitsFor(tab.inputs)).toBe("nerve");
  if (how === "refused") write.refuse(new Error("refused"));
  else {
    comment.store(written("<p></p>", { revision: 2 }));
    arrived();
    expect(waitsFor(tab.inputs), "nerve has it, though the work item is still to be read again").toBeUndefined();
    write.answer("stored");
  }
  await until(() => sent.settled, "the answer");
  expect(waitsFor(tab.inputs)).toBe(how === "refused" ? "user" : undefined);
  comment.store(written(TEXT, { revision: 3 }));
  expect(waitsFor(tab.inputs), "the next one").toBe("user");
});
it("what the user writes on while the comment is on its way waits for them", async () => {
  const tab = await fixture();
  const comment = tab.inputs.form("new-comment");
  comment.store(written(TEXT));
  const write = heldChange<string>();
  void comment.send(() => write.sent);
  comment.store(written(TEXT + TEXT, { revision: 2 }));
  expect(waitsFor(tab.inputs)).toBe("user");
});
it("leaving loses the files on their way to a comment, with nothing else in it", async () => {
  const tab = await fixture();
  const held = vi.fn<(held: boolean) => void>();
  close.push(reaction(() => tab.inputs.held, held));
  tab.inputs.form("new-comment").awaitFiles(true);
  expect(waitsFor(tab.inputs)).toBe("user");
  tab.inputs.form("new-comment").awaitFiles(false);
  expect(waitsFor(tab.inputs)).toBeUndefined();
  expect(held.mock.calls.map(([now]) => now)).toEqual([true, false]);
});
it("an edit ends with its comment, deleted meanwhile; a comment being written goes on", async () => {
  const tab = await fixture();
  tab.inputs.form(tab.comment.id).store(edited(TEXT));
  expect(waitsFor(tab.inputs)).toBe("user");
  await tab.readComments([]);
  expect([waitsFor(tab.inputs), tab.inputs.form(tab.comment.id).read()]).toEqual([undefined, undefined]);
  tab.inputs.form("new-comment").store(written(TEXT));
  expect(waitsFor(tab.inputs)).toBe("user");
  tab.inputs.deactivate();
  expect(waitsFor(tab.inputs), "the detail has ended").toBeUndefined();
});
it.each(["title", "description"] as const)("a %s too bad to send leaves an earlier one on its way", async (key) => {
  const tab = await fixture();
  const slot = tab.inputs.slot(key);
  const write = heldChange<string>();
  void slot.writes.send("Sent", 2, () => write.sent);
  slot.store({ ...snapshot, waitsFor: "user" });
  expect([tab.inputs.saving, tab.inputs.held]).toEqual([true, true]);
  write.answer("Sent");
  await until(() => !tab.inputs.saving, "the earlier one");
  expect(tab.inputs.held).toBe(true);
});
it.each(["refused", "stored"] as const)("what goes as the detail ends is on its way until it is %s", async (how) => {
  const tab = await fixture();
  const [title, comment] = [tab.inputs.slot("title"), tab.inputs.form("new-comment")];
  const writes = [heldChange<string>(), heldChange<string>()] as const;
  comment.store(written(TEXT));
  void comment.send(() => writes[1].sent).catch(() => undefined);
  tab.inputs.deactivate();
  // The body ends after its host, and sends its last edit then.
  void title.writes.send("Last edit", 4, () => writes[0].sent);
  const settle = async (write: (typeof writes)[number]) => {
    if (how === "refused") write.refuse(new Error("refused"));
    else write.answer("stored");
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };
  expect([tab.inputs.saving, tab.inputs.held]).toEqual([true, false]);
  await settle(writes[0]);
  expect(tab.inputs.saving, "the comment").toBe(true);
  await settle(writes[1]);
  expect([tab.inputs.saving, tab.inputs.held]).toEqual([false, false]);
});

it("has the last edit on its way all along as the detail ends, though the body sends it after that", async () => {
  const tab = await fixture();
  const title = tab.inputs.slot("title");
  title.store({ ...snapshot, waitsFor: "nerve" });
  const saving = vi.fn<(saving: boolean) => void>();
  close.push(reaction(() => tab.inputs.saving, saving));
  const write = heldChange<string>();
  tab.inputs.deactivate();
  const sent = title.writes.send("Unsent title", 3, () => write.sent);
  await Promise.resolve();
  expect([tab.inputs.saving, saving.mock.calls.length]).toEqual([true, 0]);
  write.answer("Unsent title");
  await sent;
  expect(saving.mock.calls.map(([now]) => now)).toEqual([false]);
});
it("has nothing on its way once the detail has ended, when the body sends nothing after that", async () => {
  const tab = await fixture();
  tab.inputs.slot("title").store({ ...snapshot, waitsFor: "nerve" });
  tab.inputs.deactivate();
  await Promise.resolve();
  expect(tab.inputs.saving).toBe(false);
});
it("tells why the last comment sent was refused, once the detail has ended: not before, nor once nerve has it", async () => {
  const tab = await fixture();
  const [first, second, early, stored] = [0, 1, 2, 3].map((count) => new Error(`refusal ${count}`));
  const { inputs, refusedLate } = tab;
  const send = (key: string) => {
    const write = heldChange<string>();
    let arrived!: () => void;
    const sent = track(
      inputs.form(key).send((then) => {
        arrived = then;
        return write.sent;
      })
    );
    const refuse = async (error: Error) => {
      write.refuse(error);
      await until(() => sent.settled, "the refusal");
    };
    return { refuse, arrive: () => arrived() };
  };
  const comment = inputs.form("new-comment");
  comment.store(written(TEXT));
  await send("new-comment").refuse(early!);
  const writes = [send("new-comment"), send("new-comment"), send(tab.comment.id)] as const;
  inputs.deactivate();
  expect(refusedLate, "refused while the detail kept it").not.toHaveBeenCalled();
  await writes[0].refuse(first!);
  expect(refusedLate, "sent again since").not.toHaveBeenCalled();
  await writes[1].refuse(second!);
  writes[2].arrive();
  await writes[2].refuse(stored!);
  expect(refusedLate.mock.calls).toEqual([["comment", second]]);
});
