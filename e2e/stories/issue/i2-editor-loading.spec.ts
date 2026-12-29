import { expectArrival } from "../../fixtures/addresses";
import type { Locator } from "@playwright/test";
import { storedRows } from "../../fixtures/assert/stored";
import { cancelButton, saveButton } from "../../fixtures/locators/controls";
import { editable } from "../../fixtures/locators/editor";
import { descriptionEditor, descriptionOf, issueTitle } from "../../fixtures/locators/issue-detail";
import { newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { addIssueButton, issueRow } from "../../fixtures/locators/issue-list";
import { peekView } from "../../fixtures/locators/issue-peek";
import { displayButton } from "../../fixtures/locators/list-controls";
import { expectPopupBesideButton } from "../../fixtures/menus";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";
import { issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { openIssueDetail } from "../../fixtures/issue-detail-page";
import { createIssueComment } from "../../fixtures/comments";
import { createIssue } from "../../fixtures/issues";
import { password } from "../../fixtures/auth";
import { signInPath, submitSignIn } from "../../fixtures/auth-pages";
import { expectQuietConsole, requestsElsewhere, transitionsEnded, watchPage } from "../../fixtures/browser";
import { editorChunks, holdEditorImplementation } from "../../fixtures/editor-chunks";

/** A cell and a row of a table, as the editor stores them. */
const cell = (text: string, tag = "td", spans = 1) =>
  `<${tag} colspan="${spans}" rowspan="1" colwidth="${Array(spans).fill(150).join()}">${text}</${tag}>`;
const row = (...cells: string[]) => `<tr>${cells.join("")}</tr>`;

test("C10 (page): what is under a description and in the comments stays where it is as the editor finishes loading, and an open list follows its button", async ({
  api,
  page,
}, info) => {
  const { held, release } = await holdEditorImplementation(page);
  try {
    const seed = await issueListProject(api, info);
    const line = "One line of the text, long enough to say something. ";
    // three columns, one cell far taller than those beside it, and one of two columns
    const table = `<table><tbody>${[
      row(...["Name", "State", "Notes"].map((name) => cell(`<p>${name}</p>`, "th"))),
      row(cell("<p>a</p>"), cell("<p>b</p>"), cell(`<p>${line}</p><p>${line}</p>`)),
      row(cell(`<p>${line}</p>`, "td", 2), cell("<p></p>")),
      row(cell("<p>c</p>"), cell("<ul><li><p>one</p></li><li><p>two</p></li></ul>"), cell("<p>d</p>")),
    ].join("")}</tbody></table>`;
    // as another program writes it: no widths, words beside blocks and in cells, and none of the editor's frames
    const others =
      `<table><thead><tr><th>Name</th><th>Text</th></tr></thead><tbody><tr><td>${line.repeat(4)}</td><td>b</td></tr></tbody></table>` +
      `<ul><li>one<ul><li>two<ul><li>three</li></ul></li></ul></li></ul><p>a<br>b<br>c</p><blockquote>${line}</blockquote><hr>` +
      `<ul data-type="taskList"><li data-type="taskItem"><p>do</p></li><li data-type="taskItem"><p>${line.repeat(4)}</p></li></ul>` +
      `<div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-unicode="128161"><p>note</p></div>`;
    const parent = await createIssue(api, seed.member.token, seed.project.id, {
      name: "Loading parent",
      description_html:
        `<h2>Heading</h2><p>${line}</p><ul><li><p>one</p></li><li><p>two</p></li></ul>` +
        `<p>${line.repeat(12)}</p>${table}${others}<p></p><pre><code>code</code></pre>`,
    });
    await createIssue(api, seed.member.token, seed.project.id, { name: "Loading child", parent_id: parent.id });
    await createIssueComment(api, seed.member.token, parent.id, `<p>${line.repeat(3)}</p><p>${line}</p>`);
    const { watch } = await openIssueList(page, seed);
    await issueRow(page, parent.id).click();
    const peek = peekView(page);
    await expect(peek.getByText("Loading child", { exact: true })).toBeVisible();
    const trigger = displayButton(peek);
    const comment = peek.locator('[id^="comment-"]').first();
    await expect(comment).toBeVisible();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    const editor = descriptionOf(peek, parent.id);
    await expect(editor).toHaveCount(0);
    // where both stand from the top of the text above them, however far the peek is scrolled
    const places = async () => {
      const top = (await issueTitle(peek).boundingBox())!.y;
      return [(await trigger.boundingBox())!.y - top, (await comment.boundingBox())!.y - top];
    };
    const before = await places();
    release();
    await expect(editor).toBeVisible();
    await expect(comment.locator(".tiptap")).toBeVisible();
    const after = await places();
    for (const [index, place] of after.entries()) expect(Math.abs(place - before[index]!)).toBeLessThanOrEqual(2);

    // What makes the text above higher later on, an image that arrives say, sends no resize and no scroll.
    const taller = (by: number) =>
      editor.evaluate((element, height) => {
        element.style.paddingBottom = `${height}px`;
      }, by);
    // the work item's own state, after its sub-work item's
    const state = peek.getByRole("button", { name: /^State:/ }).last();
    for (const [at, button] of [trigger, state].entries()) {
      // oxlint-disable-next-line no-await-in-loop -- one list after another
      await test.step(at === 0 ? "The display panel" : "The list of states", async () => {
        await button.focus();
        await page.keyboard.press("Enter");
        await expect(button).toHaveAttribute("aria-expanded", "true");
        const panel = page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
        await transitionsEnded(panel);
        await expectPopupBesideButton(panel, button);
        const was = (await button.boundingBox())!.y;
        await taller(120 * (at + 1));
        expect((await button.boundingBox())!.y).toBeGreaterThan(was + 60);
        await expect(async () => expectPopupBesideButton(panel, button)).toPass({ timeout: 3000 });
        await page.keyboard.press("Escape");
        await expect(panel).toHaveCount(0);
        await expect(button).toBeFocused();
      });
    }
    expect(watch.apiFailures).toEqual([]);
    expect(watch.oldApiRequests).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
    expect(watch.cspViolations).toEqual([]);
    expect(requestsElsewhere(page, watch)).toEqual([]);
    await expectQuietConsole(page, watch);
  } finally {
    release();
  }
});

for (const dirty of [false, true]) {
  for (const action of ["Escape", "Discard"] as const) {
    test(`C10 (page): ${action} can leave a ${dirty ? "dirty" : "clean"} creation while the real editor chunk is still pending`, async ({
      api,
      db,
      page,
    }, info) => {
      const { held, release } = await holdEditorImplementation(page);
      try {
        const seed = await issueListProject(api, info);
        const { watch } = await openIssueList(page, seed);
        const trigger = addIssueButton(page);
        await trigger.click();
        const form = newIssueDialog(page);
        const title = titleField(form);
        await expect(title).toBeVisible();
        await expect.poll(() => held.length).toBeGreaterThan(0);
        await expect(editable(form)).toHaveCount(0);
        if (dirty) {
          await title.fill("Retained before the editor loads");
        }
        if (action === "Escape") {
          await title.focus();
          await page.keyboard.press("Escape");
        } else await form.getByRole("button", { name: "Discard", exact: true }).click();
        if (dirty) {
          const confirm = page.getByRole("dialog", { name: "Save this draft?", exact: true });
          await expect(confirm.getByRole("heading", { name: "Save this draft?", exact: true })).toBeVisible();
          await confirm.getByRole("button", { name: "Save to Drafts", exact: true }).click();
          await expect(
            page.getByText("The description is still loading. Please save again in a moment.", { exact: true })
          ).toBeVisible();
          await cancelButton(confirm).click();
          await expect(title).toHaveValue("Retained before the editor loads");
          await form.getByRole("button", { name: "Discard", exact: true }).click();
          await confirm.getByRole("button", { name: "Discard", exact: true }).click();
        }
        await expect(form).toHaveCount(0);
        await expect(trigger).toBeFocused();
        expect(watch.apiRequests.filter((request) => /^POST .*\/(issues|drafts)$/.test(request))).toEqual([]);
        expect(await storedRows(db, "issues", { project_id: seed.project.id }, "id")).toEqual([]);
        release();
        await expectQuietConsole(page, watch);
        expect(watch.apiFailures).toEqual([]);
        expect(watch.oldApiRequests).toEqual([]);
        expect(watch.pageErrors).toEqual([]);
        expect(watch.cspViolations).toEqual([]);
        expect(requestsElsewhere(page, watch)).toEqual([]);
      } finally {
        release();
      }
    });
  }
}

for (const entry of ["number", "id"] as const) {
  test(`C10 (page): anonymous ${entry} entry loads no editor implementation; signing in loads it and saves real text without warnings`, async ({
    api,
    db,
    page,
  }, info) => {
    const chunks = await editorChunks();
    await info.attach("editor-build.json", { body: JSON.stringify(chunks, null, 2), contentType: "application/json" });
    const seed = await issueListProject(api, info);
    const issue = await createIssue(api, seed.member.token, seed.project.id, {
      name: "Lazy editor",
      description_html: "<p>Ready</p>",
    });
    const numbered = `/${seed.slug}/browse/WEB-${issue.sequence_id}`;
    const target = entry === "number" ? numbered : `/${seed.slug}/projects/${seed.project.id}/issues/${issue.id}`;
    const watch = await watchPage(page);
    await page.goto(target);
    await expect(page.getByRole("button", { name: "Go to workspace", exact: true })).toBeVisible();
    const loaded = () =>
      chunks.filter(({ file }) => watch.requestUrls.some((url) => new URL(url).pathname === `/assets/${file}`));
    expect(loaded(), "signed-out routing must not evaluate the editor").toEqual([]);
    expect(await submitSignIn(page, seed.member.email, password)).toBe(200);
    await expectArrival(page, numbered);
    const editor = descriptionEditor(page, issue.id);
    await expect(editor).toHaveText("Ready");
    expect(loaded()).toEqual(chunks);
    expect(
      (
        await answerTo(page, "PATCH", `/api/v0/issues/${issue.id}`, async () => {
          await editor.click();
          await editor.press("End");
          await page.keyboard.insertText(" after loading");
        })
      ).status()
    ).toBe(200);
    await expect(editor).toHaveText("Ready after loading");
    expect(watch.apiRequests.filter((request) => request === `PATCH /api/v0/issues/${issue.id}`)).toHaveLength(1);
    expect(await storedRows(db, "issues", { id: issue.id }, "description_stripped")).toEqual([
      { description_stripped: "Ready after loading" },
    ]);
    expect(watch.apiFailures).toEqual([]);
    expect(watch.oldApiRequests).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
    expect(watch.cspViolations).toEqual([]);
    expect(requestsElsewhere(page, watch)).toEqual([]);
    await expectQuietConsole(page, watch);
  });
}

test("C10 (page): personal settings keeps the command palette without loading a work-item editor", async ({
  api,
  page,
}, info) => {
  const chunks = await editorChunks();
  const seed = await issueListProject(api, info);
  const watch = await watchPage(page);
  await page.goto(signInPath("/settings/profile/security"));
  expect(await submitSignIn(page, seed.member.email, password)).toBe(200);
  await expectArrival(page, "/settings/profile/security");
  await expect(page.getByRole("textbox", { name: "Old password", exact: true })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    chunks.filter(({ file }) => watch.requestUrls.some((url) => new URL(url).pathname === `/assets/${file}`))
  ).toEqual([]);
  expect(watch.apiFailures).toEqual([]);
  expect(watch.oldApiRequests).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
  expect(watch.cspViolations).toEqual([]);
  await expectQuietConsole(page, watch);
});

test("C10 (page): a native callout saves and reopens without external images or workers", async ({
  api,
  db,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Native callout" });
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const watch = await watchPage(page);
  await page.goto(signInPath(`/${seed.slug}/browse/WEB-${issue.sequence_id}`));
  expect(await submitSignIn(page, seed.member.email, password)).toBe(200);
  const editor = descriptionEditor(page, issue.id);
  await expect(editor).toBeVisible();
  await editor.pressSequentially("/callout");
  await page.getByRole("button", { name: "Callout", exact: true }).click();
  await expect(editor.getByText("💡", { exact: true })).toBeVisible();
  await page.keyboard.insertText("Native callout content");
  const savedHTML = async () =>
    (await storedRows(db, "issues", { id: issue.id }, "description_html"))[0]?.description_html;
  await expect.poll(savedHTML).toContain("Native callout content");
  expect(await savedHTML()).toContain('data-emoji-unicode="128161"');
  expect(await savedHTML()).not.toMatch(/data-emoji-url|<img/);
  await page.reload();
  await expect(editor).toContainText("Native callout content");
  await expect(editor.getByText("💡", { exact: true })).toBeVisible();
  expect(workers).toEqual([]);
  expect(requestsElsewhere(page, watch)).toEqual([]);
  expect(watch.cspViolations).toEqual([]);
  expect(watch.pageErrors).toEqual([]);
  expect(watch.apiFailures).toEqual([]);
  expect(watch.oldApiRequests).toEqual([]);
  await expectQuietConsole(page, watch);
});

/** Pastes and then drops one PNG file into the editor, waiting for its focus to return after the paste target. */
async function pasteAndDropImageFile(editor: Locator) {
  await editor.evaluate((element) => {
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
    const file = new File([Uint8Array.from(atob(png), (char) => char.charCodeAt(0))], "boundary.png", {
      type: "image/png",
    });
    const clipboard = new DataTransfer();
    clipboard.items.add(file);
    // Firefox's synthetic ClipboardEvent ignores the constructor's clipboardData. Give every
    // engine the same actual DataTransfer; editor handlers and persistence remain real.
    const paste = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: clipboard });
    element.dispatchEvent(paste);
    const dropped = new DataTransfer();
    dropped.items.add(file);
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: dropped,
        clientX: rect.left + 5,
        clientY: rect.top + 5,
        bubbles: true,
        cancelable: true,
      })
    );
  });
  // ProseMirror may briefly own a hidden paste target for a file without insertable text.
  // Wait for its real focus restoration before sending the next, separate clipboard input.
  await expect(editor).toBeFocused();
}

// M5/P7b gives an existing work item body images and attachments (their real-page stories are F8, F11 and F12); the
// creation form still has no file host. M7/P4 gives the detail its one subscription action; the creation form has
// none. A pasted document keeps only its text.
const fileBoundary = {
  detail: "has image, attachment and subscription actions; a pasted document keeps its text without its image",
  creation: "has no image, attachment or subscription action; image paste and drop make no upload",
} as const;
for (const owner of ["detail", "creation"] as const) {
  test(`C12 (page): ${owner} ${fileBoundary[owner]} and text still saves`, async ({ api, db, page }, info) => {
    const seed = await issueListProject(api, info);
    const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Image boundary" });
    const watch =
      owner === "detail" ? await openIssueDetail(page, seed, issue) : (await openIssueList(page, seed)).watch;
    if (owner === "creation") {
      await addIssueButton(page).click();
      await titleField(page).fill("Created without images");
    }
    const editor = page.locator(
      owner === "detail"
        ? `[id="editor-container-${issue.id}"] .tiptap[contenteditable="true"]`
        : '[id="editor-container-issue-modal-editor"] .tiptap[contenteditable="true"]'
    );
    await expect(editor).toBeVisible();
    await editor.pressSequentially("/");
    await expect(page.getByRole("button", { name: "Callout", exact: true })).toBeVisible();
    await editor.pressSequentially("image");
    const slash = page.locator("#slash-command");
    if (owner === "detail") {
      // the comment form has an Image of its own
      await expect(slash.getByRole("button", { name: "Image", exact: true })).toBeVisible();
      await editor.press("Escape");
    } else await expect(page.getByRole("button", { name: "Image", exact: true })).toHaveCount(0);
    await expect(slash).toHaveCount(0);
    await editor.press("ControlOrMeta+a");
    await editor.press("Backspace");
    // The detail's image files upload, which F11 proves; here only the creation form refuses them.
    if (owner === "creation") await pasteAndDropImageFile(editor);
    await editor.evaluate((element) => {
      // A file clipboard is handled as a file. Separately paste document HTML: its text remains, and its
      // image, which names no asset of this work item, is neither inserted, loaded nor uploaded.
      const documentClipboard = new DataTransfer();
      const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
      documentClipboard.setData("text/html", `<p>Kept paste text</p><img src="data:image/png;base64,${png}">`);
      documentClipboard.setData("text/plain", "Kept paste text");
      const paste = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(paste, "clipboardData", { value: documentClipboard });
      element.dispatchEvent(paste);
    });
    await expect(editor).toHaveText("Kept paste text");
    await page.keyboard.insertText(" plus typed");
    await expect(editor).toHaveText("Kept paste text plus typed");
    await expect(editor.locator("img,input[type=file],image-component")).toHaveCount(0);
    if (owner === "detail")
      await expect(page.getByRole("button", { name: "Attachments 0", exact: true })).toBeVisible();
    else await expect(page.getByText("Attachments", { exact: true })).toHaveCount(0);
    // The detail's creator is subscribed on creation (M7/P1a), so its one action is "Unsubscribe".
    await expect(page.getByRole("button", { name: /^(un)?subscribe$/i })).toHaveCount(owner === "detail" ? 1 : 0);
    if (owner === "detail") await expect(page.getByRole("button", { name: "Unsubscribe", exact: true })).toBeVisible();
    if (owner === "creation") {
      expect(
        (
          await answerTo(page, "POST", `/api/v0/projects/${seed.project.id}/issues`, () =>
            saveButton(newIssueDialog(page)).click()
          )
        ).status()
      ).toBe(201);
    }
    await expect
      .poll(
        async () =>
          (
            await storedRows(
              db,
              "issues",
              { project_id: seed.project.id, name: owner === "detail" ? "Image boundary" : "Created without images" },
              "description_stripped"
            )
          )[0]?.description_stripped
      )
      .toBe("Kept paste text plus typed");
    const fileRequests = watch.apiRequests.filter((request) => /asset|upload|attachment|subscribe/i.test(request));
    // The detail reads its own attachment list; neither owner sends a file or subscription command.
    expect(owner === "detail" ? fileRequests.filter((request) => !request.startsWith("GET ")) : fileRequests).toEqual(
      []
    );
    expect(watch.oldApiRequests).toEqual([]);
    expect(watch.apiFailures).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
    expect(watch.cspViolations).toEqual([]);
    expect(requestsElsewhere(page, watch)).toEqual([]);
    await expectQuietConsole(page, watch);
  });
}
