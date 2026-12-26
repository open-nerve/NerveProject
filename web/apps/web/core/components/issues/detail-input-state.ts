/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { makeObservable, observable, reaction, runInAction } from "mobx";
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
type Receipt = ContentConfirmation;
class LocalInput<T> {
  private value: T | undefined;
  constructor(
    private readonly owner: IssueDetailInputState,
    private readonly epoch: number,
    private readonly clone: (input: T) => T
  ) {
    makeObservable<LocalInput<T>, "value">(this, { value: observable.ref });
  }
  get canFlushOnUnmount(): boolean {
    return this.owner.canFlushOnUnmount;
  }
  read(): T | undefined {
    return this.owner.current && this.owner.epoch === this.epoch && this.value !== undefined
      ? this.clone(this.value)
      : undefined;
  }
  store(value: T): void {
    if (this.owner.current && this.owner.epoch === this.epoch)
      runInAction(() => {
        this.value = this.clone(value);
      });
  }
  clear(): void {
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
  private readonly forms = new Map<string, LocalInput<RetainedForm>>();
  private confirmed: readonly Receipt[] = [];
  /** The control has taken back the focus its remount lost: the next withdrawal of the body ends the notice. */
  private delivered = false;
  /**
   * The control that is to have the focus once the body, which the canonical re-read of a confirmed command withdraws,
   * is shown again; and what a dialog that went with the body left the focus on, which the user did not choose.
   */
  private refocus: { owner: string; left?: Element | null } | undefined;
  private unregister?: () => void;
  private stopOwner?: () => void;
  constructor(
    private readonly root: IssueRootStore,
    readonly workspaceID: string,
    readonly projectID: string,
    readonly issueID: string
  ) {
    this.permission = root.permissionReads.capture();
    makeObservable<IssueDetailInputState, "active" | "terminal" | "confirmed" | "text">(this, {
      active: observable,
      terminal: observable,
      epoch: observable,
      confirmed: observable.ref,
      text: observable.ref,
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
    return this.seen && !this.root.verification.isUncertain(this.issueID);
  }
  get current(): boolean {
    return this.active && !this.terminal && this.permissionCurrent() && !this.ownerInvalid();
  }
  get canFlushOnUnmount(): boolean {
    return (
      !this.terminal &&
      this.permissionCurrent() &&
      !this.ownerInvalid() &&
      !this.root.verification.isUncertain(this.issueID)
    );
  }
  /**
   * Whom the title and the description wait for, by which the host tells what leaving it would lose. A body's own save
   * status does not: it starts at saved each time the body is drawn anew, with the input kept here still unsaved.
   */
  private get waits(): (AutosaveWait | undefined)[] {
    return [this.text.title.waitsFor, this.text.description.waitsFor];
  }
  /** Whether nerve does not hold all of it yet. */
  get unsaved(): boolean {
    return this.waits.some((wait) => wait !== undefined);
  }
  /** Whether some of it is saved by the user alone, or given up. */
  get held(): boolean {
    return this.waits.includes("user");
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
    this.text.title.clear();
    this.text.description.clear();
    for (const form of this.forms.values()) form.clear();
    this.forms.clear();
    this.refocus = undefined;
    this.delivered = false;
    runInAction(() => {
      this.confirmed = [];
      ++this.epoch;
      this.text = this.texts();
    });
  }
  deactivate = (): void => {
    runInAction(() => {
      this.active = false;
    });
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
  form(key: string): LocalInput<RetainedForm> {
    let form = this.forms.get(key);
    if (!form) {
      form = new LocalInput(this, this.epoch, (value) => ({ ...value, attachmentIDs: [...value.attachmentIDs] }));
      this.forms.set(key, form);
    }
    return form;
  }
  /** owner names the control that sent the command, so that it can take back the focus a remount loses. */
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
    this.refocus = undefined;
    this.endNotice();
  }
  /** A command nerve confirmed withdraws the body: owner's control is to have the focus once it is shown again. */
  returnFocus(owner: string): void {
    if (this.current) this.refocus = { owner };
  }
  /**
   * The dialog that sent a command goes with the withdrawn body (an effect's cleanup). A microtask after its own, which
   * React runs after this caller's, Headless UI gives the focus back to what had it before the dialog and is still
   * there: something outside the body, such as the row behind a peek or a link of the sidebar. The user did not choose
   * that, so it is noted once Headless UI has.
   */
  dialogLeft(): void {
    const { refocus } = this;
    if (refocus) queueMicrotask(() => queueMicrotask(() => (refocus.left = document.activeElement)));
  }
  /**
   * Whether owner's control, mounted with the body shown again, is to take the focus: once, and only while the focus is
   * nowhere, or where the dialog left it. A control the user has chosen keeps it, and the notice then stays until the
   * next command; else it stays with the body shown now and ends when that is withdrawn.
   */
  takeFocus(owner: string): boolean {
    if (!this.current || this.refocus?.owner !== owner) return false;
    const { left } = this.refocus;
    this.refocus = undefined;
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
