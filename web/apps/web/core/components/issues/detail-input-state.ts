/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { computed, makeObservable, observable, reaction, runInAction } from "mobx";
import { isCommentEmpty } from "@nerve/utils";
import { contentImageIDs, withoutContentImages } from "@/hooks/editor/verify-images";
import { ApiError } from "@/lib/api-error";
import type { IssueRootStore } from "@/store/issue/root.store";
import type { DetailRegistration } from "@/store/issue/issue-details/resource";
import {
  AutosaveWrites,
  type AutosaveRetention,
  type AutosaveSnapshot,
  type AutosaveWait,
} from "@/components/editor/autosave-retention";
import type { ContentConfirmation } from "@/store/asset/attachment-resource";
/** The key of the comment being written; an edit's is its comment's ID. */
export const COMPOSER = "new-comment";
export type RetainedForm = {
  html: string;
  baseHTML: string;
  attachmentIDs: string[];
  revision: number;
  rejectedRevision?: number;
  error?: unknown;
  unknown?: boolean;
  verified?: boolean;
  editing?: boolean;
};
export const isEdited = ({ html, baseHTML }: RetainedForm): boolean => html !== baseHTML;
/** Whether it holds something of the user's to send. An image without its file is none: no comment goes with one. */
const isUnsent = (form: RetainedForm): boolean =>
  form.attachmentIDs.length > 0 ||
  (isEdited(form) && (contentImageIDs(form.html).ids.length > 0 || !isCommentEmpty(withoutContentImages(form.html))));
type Receipt = ContentConfirmation;
class LocalInput<T> {
  private value: T | undefined;
  constructor(
    protected readonly owner: IssueDetailInputState,
    private readonly epoch: number,
    private readonly clone: (input: T) => T
  ) {
    makeObservable<LocalInput<T>, "value">(this, { value: observable.ref });
  }
  get canFlushOnUnmount(): boolean {
    return this.owner.canFlushOnUnmount;
  }
  protected get current(): boolean {
    return this.owner.current && this.owner.epoch === this.epoch;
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
  /** Whether files are on their way to it. */
  private awaiting = false;
  /** Hears why nerve refused what was sent last, once it is kept no more. */
  private refused?: (error: unknown) => void;
  constructor(
    owner: IssueDetailInputState,
    epoch: number,
    private readonly key: string
  ) {
    super(owner, epoch, (form) => ({ ...form, attachmentIDs: [...form.attachmentIDs] }));
    makeObservable<LocalForm, "sent" | "awaiting">(this, {
      sent: observable.ref,
      awaiting: observable,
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
    if (this.awaiting) return "user";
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
  /** Whether files are on their way to it, as the body says that brings them: they go no further than that body. */
  awaitFiles(awaiting: boolean): void {
    runInAction(() => {
      this.awaiting = awaiting;
    });
    if (awaiting) this.owner.begun(this);
  }
}
type Texts = Readonly<Record<"title" | "description", LocalText>>;
/** Per mounted detail/peek; only canonical owner conclusions and the issue root end its input lifetime. */
export class IssueDetailInputState implements DetailRegistration {
  private active = false;
  private terminal = false;
  private seen = false;
  private readonly permission: number;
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
  private confirmed: readonly Receipt[] = [];
  /** The control has taken back the focus its command lost: the next withdrawal of the body ends the notice. */
  private delivered = false;
  /**
   * The control that is to have the focus which a confirmed command took from where it was; and what a dialog that is
   * gone left the focus on, which the user did not choose.
   */
  private refocus: { owner: string; left?: Element | null } | undefined = undefined;
  private unregister?: () => void;
  private stopOwner?: () => void;
  constructor(
    private readonly root: IssueRootStore,
    readonly workspaceID: string,
    readonly projectID: string,
    readonly issueID: string,
    /** Hears why the last save of a text, or a comment, was refused, once nothing is kept here any more to show it by. */
    private readonly refusedLate: (what: keyof Texts | "comment", error: unknown) => void
  ) {
    this.permission = root.permissionReads.capture();
    makeObservable<IssueDetailInputState, "active" | "terminal" | "ending" | "confirmed" | "text" | "refocus">(this, {
      active: observable,
      terminal: observable,
      ending: observable,
      epoch: observable,
      confirmed: observable.ref,
      text: observable.ref,
      refocus: observable.ref,
    });
  }
  private permissionCurrent(): boolean {
    return (
      this.root.active && this.root.permissionReads.current(this.permission, this.workspaceID, [this.projectID], true)
    );
  }
  private ownerInvalid(): boolean {
    const error = this.root.verification.getError(this.issueID);
    if (
      this.root.verification.isMissing(this.issueID) ||
      (error instanceof ApiError && [401, 403, 404].includes(error.status))
    )
      return true;
    const issue = this.root.issues.getIssueById(this.issueID);
    if (issue) return issue.workspace_id !== this.workspaceID || issue.project_id !== this.projectID;
    return this.seen && !this.root.verification.isUnsettled(this.issueID);
  }
  get current(): boolean {
    return this.active && !this.terminal && this.permissionCurrent() && !this.ownerInvalid();
  }
  get canFlushOnUnmount(): boolean {
    return (
      !this.terminal &&
      this.permissionCurrent() &&
      !this.ownerInvalid() &&
      !this.root.verification.withholds(this.issueID)
    );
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
  get receipts(): readonly Receipt[] {
    return this.current ? this.confirmed : [];
  }
  activate(): void {
    if (this.terminal || this.active) return;
    if (!this.permissionCurrent()) {
      this.retire();
      return;
    }
    runInAction(() => {
      this.active = true;
    });
    this.unregister = this.root.registerResource(this);
    this.stopOwner = reaction(
      () => {
        const issue = this.root.issues.getIssueById(this.issueID);
        return { present: !!issue, invalid: this.ownerInvalid() };
      },
      ({ present, invalid }) => {
        if (invalid) this.retire();
        else if (present) this.seen = true;
        else if (this.delivered) this.endNotice();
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
    this.delivered = false;
    runInAction(() => {
      this.refocus = undefined;
      this.ended.push(...this.kept);
      this.written.clear();
      this.confirmed = [];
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
    this.unregister?.();
    this.unregister = undefined;
    this.clear();
  };
  private retire(): void {
    runInAction(() => {
      this.terminal = true;
    });
    this.deactivate();
  }
  affects(workspace: string, project?: string): boolean {
    return workspace === this.workspaceID && (!project || project === this.projectID);
  }
  invalidate(): void {
    if (!this.permissionCurrent() || this.ownerInvalid()) this.retire();
  }
  dispose(): void {
    this.retire();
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
  /** owner names the control that sent the command, so that it can take back the focus it loses with its body. */
  confirm(receipt: Receipt, owner: string): void {
    if (!this.current) return;
    this.returnFocus(owner);
    this.delivered = false;
    runInAction(() => {
      this.confirmed = [
        ...this.confirmed.filter((value) => value.id !== receipt.id),
        { kind: receipt.kind, id: receipt.id },
      ];
    });
  }
  /** A content command began on this host: the notice describes only the most recent confirmed result. */
  beginCommand(): void {
    this.aim(undefined);
    this.endNotice();
  }
  private aim(refocus: IssueDetailInputState["refocus"]): void {
    runInAction(() => {
      this.refocus = refocus;
    });
  }
  /** A command nerve confirmed took the focus from where it was: owner's control is to have it. */
  returnFocus(owner: string): void {
    if (this.current) this.aim({ owner });
  }
  /**
   * The dialog that sent a command goes with what it was about (an effect's cleanup), and owner's control is to have the
   * focus. A microtask after its own, which React runs after this caller's, Headless UI gives the focus back to what had
   * it before the dialog and is still there: it may be outside the body, such as the row behind a peek or a link of the
   * sidebar. The user did not choose that, so the control is told, and what has the focus noted, once Headless UI has.
   */
  dialogLeft(owner = this.refocus?.owner): void {
    if (owner === undefined) return;
    queueMicrotask(() =>
      queueMicrotask(() => {
        if (this.current) this.aim({ owner, left: document.activeElement });
      })
    );
  }
  /** Whether the focus waits for owner's control, which is drawn, to take it. */
  returnsFocusTo(owner: string): boolean {
    return this.current && this.refocus?.owner === owner;
  }
  /**
   * Whether owner's control is to take the focus: once, and only while the focus is nowhere, or where the dialog left
   * it. A control the user has chosen keeps it, and the notice then stays until the next command; else it stays with the
   * body shown now and ends when that is withdrawn.
   */
  takeFocus(owner: string): boolean {
    if (!this.current || this.refocus?.owner !== owner) return false;
    const { left } = this.refocus;
    this.aim(undefined);
    const holder = document.activeElement;
    if (holder && holder !== document.body && holder !== left) return false;
    // The control may need a render more: nothing has the focus until then, unless the user gives it to something.
    if (left instanceof HTMLElement) left.blur();
    this.delivered = true;
    return true;
  }
  private endNotice(): void {
    this.delivered = false;
    runInAction(() => {
      this.confirmed = [];
    });
  }
}
