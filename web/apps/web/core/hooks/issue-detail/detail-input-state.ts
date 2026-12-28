/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { computed, makeObservable, observable, reaction, runInAction } from "mobx";
import { isCommentEmpty } from "@nerve/utils";
import { contentImageIDs, withoutContentImages } from "@/hooks/editor/verify-images";
import { isUnavailable } from "@/lib/api-error";
import type { IssueRootStore } from "@/store/issue/root.store";
import {
  AutosaveWrites,
  type AutosaveRetention,
  type AutosaveSnapshot,
  type AutosaveWait,
} from "@/hooks/editor/autosave-retention";
/** The key of the comment being written; an edit's is its comment's ID. */
export const COMPOSER = "new-comment";
export type RetainedForm = {
  html: string;
  baseHTML: string;
  attachmentIDs: string[];
  revision: number;
  /** The sending of it that nerve has yet to answer: the answer is about no other input than the one that has it. */
  sent?: object;
  error?: unknown;
  unknown?: boolean;
  verified?: boolean;
  editing?: boolean;
};
export const isEdited = ({ html, baseHTML }: RetainedForm): boolean => html !== baseHTML;
/** Whether it holds something of the user's to send. An image without its file is none: no comment goes with one. */
const isUnsent = (form: RetainedForm): boolean =>
  form.attachmentIDs.length > 0 ||
  (isEdited(form) && (contentImageIDs(form.html).length > 0 || !isCommentEmpty(withoutContentImages(form.html))));
class LocalInput<T> {
  private value: T | undefined;
  private awaiting = false;
  constructor(
    protected readonly owner: IssueDetailInputState,
    private readonly epoch: number,
    private readonly clone: (input: T) => T
  ) {
    makeObservable<LocalInput<T>, "value" | "awaiting">(this, { value: observable.ref, awaiting: observable });
  }
  get canFlushOnUnmount(): boolean {
    return this.owner.canFlushOnUnmount;
  }
  protected get current(): boolean {
    return this.owner.current && this.owner.epoch === this.epoch;
  }
  /** Whether files are on their way to it, as the body says that brings them: they go no further than that body. */
  awaitFiles(awaiting: boolean): void {
    runInAction(() => {
      this.awaiting = awaiting;
    });
  }
  protected get awaitsFiles(): boolean {
    return this.current && this.awaiting;
  }
  read(): T | undefined {
    return this.current && this.value !== undefined ? this.clone(this.value) : undefined;
  }
  store(value: T): void {
    if (this.current)
      runInAction(() => {
        this.value = this.clone(value);
      });
  }
  protected clear(): void {
    runInAction(() => {
      this.value = undefined;
    });
  }
}
/** An autosaved text, which goes on hearing of its writes across the bodies that draw it. */
class LocalText extends LocalInput<AutosaveSnapshot<string>> implements AutosaveRetention<string> {
  readonly writes = new AutosaveWrites<string>();
  /** As its body last said, or as nerve has answered its write since, with no body drawn. */
  get waitsFor(): AutosaveWait | undefined {
    if (this.awaitsFiles) return "user";
    const said = this.read()?.waitsFor;
    const { unheard } = this.writes;
    if (said !== "nerve" || !unheard) return said;
    return "error" in unheard ? "user" : undefined;
  }
  get saving(): boolean {
    return this.writes.out || this.waitsFor === "nerve";
  }
  /** Keeps it no more. What was sent goes on, and refused hears why nerve did not take the last of it, if it does not. */
  end(refused: (error: unknown) => void): void {
    this.clear();
    this.writes.tellLast((outcome) => {
      if ("error" in outcome) refused(outcome.error);
    });
  }
}
/** A comment being written, or an edit of one: the user alone sends it, and what is sent goes on without its body. */
class LocalForm extends LocalInput<RetainedForm> {
  /** What nerve does not have yet of what was sent, by the revision it was sent as. */
  private sent: { revision: number | undefined } | undefined = undefined;
  /** Hears why nerve refused what was sent last, once it is kept no more. */
  private refused?: (error: unknown) => void;
  constructor(
    owner: IssueDetailInputState,
    epoch: number,
    private readonly key: string
  ) {
    super(owner, epoch, (form) => ({ ...form, attachmentIDs: [...form.attachmentIDs] }));
    makeObservable<LocalForm, "sent">(this, {
      sent: observable.ref,
      waitsFor: computed,
    });
  }
  /** An edit ends with its comment, whoever deletes that: nothing can send it any more. */
  protected override get current(): boolean {
    return super.current && (this.key === COMPOSER || this.owner.hasComment(this.key));
  }
  override store(form: RetainedForm): void {
    if (!this.current) return;
    super.store(form);
    this.owner.begun(this);
  }
  get waitsFor(): AutosaveWait | undefined {
    if (!this.current) return undefined;
    if (this.awaitsFiles) return "user";
    const form = this.read();
    if (!form || !isUnsent(form)) return undefined;
    return this.sent?.revision === form.revision ? "nerve" : "user";
  }
  get saving(): boolean {
    return this.sent !== undefined;
  }
  /**
   * Sends it by request, which calls arrived once nerve has it: what follows then, the read again, saves nothing more.
   * What the user changes meanwhile is not sent with it.
   */
  async send<T>(request: (arrived: () => void) => Promise<T>): Promise<T> {
    const sent = { revision: this.read()?.revision };
    runInAction(() => {
      this.sent = sent;
    });
    const end = () => {
      if (this.sent === sent)
        runInAction(() => {
          this.sent = undefined;
        });
    };
    try {
      return await request(end);
    } catch (error) {
      // Not once nerve has it, when what fails is the read again, nor when it has been sent again since.
      if (this.sent === sent) this.refused?.(error);
      throw error;
    } finally {
      end();
    }
  }
  /** Keeps it no more. What was sent goes on, and refused hears why nerve did not take it, if it does not. */
  end(refused: (error: unknown) => void): void {
    this.clear();
    this.refused = refused;
  }
  override awaitFiles(awaiting: boolean): void {
    super.awaitFiles(awaiting);
    if (awaiting) this.owner.begun(this);
  }
}
type Texts = Readonly<Record<"title" | "description", LocalText>>;
/** Per mounted detail/peek; only canonical owner conclusions, the end of the session and its host end its input lifetime. */
export class IssueDetailInputState {
  private active = false;
  private terminal = false;
  private seen = false;
  /** Before `text`, whose slots are made for it: fields are initialized in the order written. */
  epoch = 0;
  private text = this.texts();
  private readonly forms = new Map<string, LocalForm>();
  /** The forms begun: forms are made while a body is drawn, when nothing that is observed may change. */
  private readonly written = observable.set<LocalForm>([], { deep: false });
  /** What was kept until the host ended. What was sent of it goes on, the last edit too, sent as its body ends. */
  private readonly ended = observable.array<LocalText | LocalForm>([], { deep: false });
  /** Whether something was on its way as the host ended, until its bodies have ended too: they send the last edits then. */
  private ending = false;
  /** What the dialog of a deleted comment left the focus on, which the user did not choose: it is to go to the composer. */
  private left: { element: Element | null } | undefined = undefined;
  private stopOwner?: () => void;
  constructor(
    private readonly root: IssueRootStore,
    readonly workspaceID: string,
    readonly projectID: string,
    readonly issueID: string,
    /** Hears why the last save of a text, or a comment, was refused, once nothing is kept here any more to show it by. */
    private readonly refusedLate: (what: keyof Texts | "comment", error: unknown) => void
  ) {
    makeObservable<IssueDetailInputState, "active" | "terminal" | "ending" | "text" | "left">(this, {
      active: observable,
      terminal: observable,
      ending: observable,
      epoch: observable,
      text: observable.ref,
      left: observable.ref,
    });
  }
  private ownerInvalid(): boolean {
    if (!this.root.active) return true;
    const error = this.root.verification.getError(this.issueID);
    if (this.root.verification.isMissing(this.issueID) || isUnavailable(error)) return true;
    const issue = this.root.issues.getIssueById(this.issueID);
    if (issue) return issue.workspace_id !== this.workspaceID || issue.project_id !== this.projectID;
    return this.seen && !this.root.verification.isUnsettled(this.issueID);
  }
  get current(): boolean {
    return this.active && !this.terminal && !this.ownerInvalid();
  }
  get canFlushOnUnmount(): boolean {
    return !this.terminal && !this.ownerInvalid() && !this.root.verification.withholds(this.issueID);
  }
  /**
   * The title, the description and the comments. Whom each waits for tells the host what leaving it would lose. A
   * body's own save status does not: it starts at saved each time the body is drawn anew, with the input kept here
   * still unsaved.
   */
  private get kept(): (LocalText | LocalForm)[] {
    return [this.text.title, this.text.description, ...this.written];
  }
  /** Whether some of it is on its way to nerve, or will go by itself: what went as the host ended, too. */
  get saving(): boolean {
    return this.ending || [...this.kept, ...this.ended].some(({ saving }) => saving);
  }
  /** Whether some of it is saved by the user alone, or given up. */
  get held(): boolean {
    return this.kept.some(({ waitsFor }) => waitsFor === "user");
  }
  activate(): void {
    if (this.terminal || this.active) return;
    runInAction(() => {
      this.active = true;
    });
    this.stopOwner = reaction(
      () => {
        const issue = this.root.issues.getIssueById(this.issueID);
        return { present: !!issue, invalid: this.ownerInvalid() };
      },
      ({ present, invalid }) => {
        if (invalid) this.retire();
        else if (present) this.seen = true;
      },
      { fireImmediately: true }
    );
    if (this.terminal) {
      this.stopOwner();
      this.stopOwner = undefined;
    }
  }
  private texts(): Texts {
    const slot = () => new LocalText(this, this.epoch, (value) => ({ ...value }));
    return { title: slot(), description: slot() };
  }
  private clear(): void {
    this.text.title.end((error) => this.refusedLate("title", error));
    this.text.description.end((error) => this.refusedLate("description", error));
    for (const form of this.forms.values()) form.end((error) => this.refusedLate("comment", error));
    this.forms.clear();
    runInAction(() => {
      this.left = undefined;
      this.ended.push(...this.kept);
      this.written.clear();
      ++this.epoch;
      this.text = this.texts();
    });
  }
  deactivate = (): void => {
    runInAction(() => {
      this.ending = this.saving;
      this.active = false;
    });
    // The bodies end in the same commit, after their host.
    queueMicrotask(() =>
      runInAction(() => {
        this.ending = false;
      })
    );
    this.stopOwner?.();
    this.stopOwner = undefined;
    this.clear();
  };
  private retire(): void {
    runInAction(() => {
      this.terminal = true;
    });
    this.deactivate();
  }
  slot(key: keyof Texts): LocalText {
    return this.text[key];
  }
  form(key: string): LocalForm {
    let form = this.forms.get(key);
    if (!form) {
      form = new LocalForm(this, this.epoch, key);
      this.forms.set(key, form);
    }
    return form;
  }
  begun(form: LocalForm): void {
    runInAction(() => this.written.add(form));
  }
  hasComment(id: string): boolean {
    return this.root.issueDetail.comment.getCommentById(this.issueID, id) !== undefined;
  }
  /**
   * The dialog that deleted a comment goes with its card (an effect's cleanup), and the composer is to have the focus. A
   * microtask after its own, which React runs after this caller's, Headless UI gives the focus back to what had it
   * before the dialog and is still there: it may be outside the details, such as the row behind a peek or a link of the
   * sidebar. The user did not choose that, so the composer is told, and what has the focus noted, once Headless UI has.
   */
  commentDeleted(): void {
    queueMicrotask(() =>
      queueMicrotask(() => {
        if (this.current)
          runInAction(() => {
            this.left = { element: document.activeElement };
          });
      })
    );
  }
  /** Whether the focus waits for the composer, which is drawn, to take it. */
  get focusesComposer(): boolean {
    return this.current && this.left !== undefined;
  }
  /**
   * Whether the composer is to take the focus: once, and only while the focus is nowhere, or where the dialog left it. A
   * control the user has chosen keeps it.
   */
  takeFocus(): boolean {
    if (!this.current || !this.left) return false;
    const { element } = this.left;
    runInAction(() => {
      this.left = undefined;
    });
    const holder = document.activeElement;
    return !holder || holder === document.body || holder === element;
  }
}
