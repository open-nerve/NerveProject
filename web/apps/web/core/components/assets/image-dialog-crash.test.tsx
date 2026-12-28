// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, useState, type ComponentType } from "react";
import { observer } from "mobx-react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CoverDraftModal } from "@/components/project/cover-draft-modal";
import { useCoverDraft } from "@/components/project/use-cover-draft";
import { StoreContext } from "@/hooks/store/store-context";
import { until } from "@/lib/auth/fake-time";
import type { RootStore } from "@/store/root.store";
import { avatarTarget } from "@/store/asset/fake-assets";
import { ImageUploadModal } from "./image-upload-modal";
import { pickerTab, waitForPickerDOM } from "./fake-image-picker";

// The dialogs whose content tells them that it is busy: it may crash, and so go, while it is.

vi.mock("@/lib/auth/api-client", () => ({ tokenManager: {}, publicClient: {} }));
vi.mock("@/hooks/store/store-context", async () => ({
  StoreContext: (await import("react")).createContext<RootStore | undefined>(undefined),
}));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
/** The picker's own buttons crash as they render while content.crashes; those of what stands in for it do not. */
const content = vi.hoisted(() => ({ crashes: false }));
vi.mock("@nerve/propel/button", async (original) => {
  const actual = await original<typeof import("@nerve/propel/button")>();
  return {
    ...actual,
    Button: (props: Parameters<typeof actual.Button>[0]) => {
      if (content.crashes && String(props.children).startsWith("image_upload.")) throw new Error("the picker crashed");
      return <actual.Button {...props} />;
    },
  };
});

let tab: Awaited<ReturnType<typeof pickerTab>>;
/** Renders the page again, down to the picker (a turn is a new prop to an observer). */
let rerender: () => void;
function ProfileImage(_: Turn) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      <ImageUploadModal
        title="Avatar"
        isOpen={open}
        target={avatarTarget}
        onSubmit={async () => {}}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
const ProjectCover = observer(function ProjectCover(_: Turn) {
  const draft = useCoverDraft(tab.project.id, true);
  return (
    <>
      <button type="button" onClick={draft.begin}>
        open
      </button>
      <CoverDraftModal draft={draft} busyBinding={false} currentImage={null} />
    </>
  );
});
type Turn = { turn: number };
function Page({ dialog: Dialog }: { dialog: ComponentType<Turn> }) {
  const [turn, setTurn] = useState(0);
  rerender = () => setTurn((value) => value + 1);
  return (
    <StoreContext.Provider value={tab.app}>
      <Dialog turn={turn} />
    </StoreContext.Provider>
  );
}
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  vi.spyOn(console, "error").mockImplementation(() => {});
  content.crashes = false;
  tab = await pickerTab();
});
afterEach(async () => {
  await tab.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const dialog = () => document.querySelector('[role="dialog"]');
/** What stands in for the crashed content offers. */
const offered = () => [...(dialog()?.querySelectorAll('[role="alert"] button') ?? [])].map((b) => b.textContent);
const escape = () =>
  act(async () =>
    dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
  );

it.each([
  { name: "profile image", Dialog: ProfileImage, chooseUpload: async () => {} },
  { name: "project cover", Dialog: ProjectCover, chooseUpload: () => tab.click("project_cover.upload") },
])(
  "a $name dialog whose content crashes while its upload is out closes once that has ended",
  async ({ Dialog, chooseUpload }) => {
    await act(async () => tab.renderer.render(<Page dialog={Dialog} />));
    await tab.click("open");
    await chooseUpload();
    await tab.select();
    await tab.click("image_upload.upload_save");
    await act(async () => until(() => tab.puts.length === 1, "the upload"));

    content.crashes = true;
    await act(async () => rerender());
    expect(offered()).toEqual(["common.retry"]);
    await escape();
    expect(dialog()).not.toBeNull();

    await act(async () => tab.puts[0]!.answer(new Response(null, { status: 204 })));
    await waitForPickerDOM(() => offered().length > 1, "a way to close");
    expect(offered()).toEqual(["common.retry", "close"]);
    // the content back, its own ways to close work too
    content.crashes = false;
    await tab.click("common.retry");
    expect(offered()).toEqual([]);
    await escape();
    await waitForPickerDOM(() => !dialog(), "the dialog closed");
  }
);
