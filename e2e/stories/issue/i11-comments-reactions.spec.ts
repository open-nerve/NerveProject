import { moveWithinApp } from "../../fixtures/addresses";
import { addProjectMembers, createProject, createWorkspace, inviteAndAccept, slugFor } from "../../fixtures/api";
import { commentDeletion } from "../../fixtures/assert/issue";
import { storedRows } from "../../fixtures/assert/stored";
import { bearer, accountId, emailFor, shownNameOf } from "../../fixtures/auth";
import { transitionsEnded } from "../../fixtures/browser";
import {
  commentDeleted,
  commentPage,
  commentUpdated,
  createCommentReaction,
  createIssueComment,
  createIssueReaction,
} from "../../fixtures/comments";
import { closedByEscape } from "../../fixtures/dialogs";
import { createIssue, issueArchived } from "../../fixtures/issues";
import { cancelButton, deleteButton, deleteItem, saveButton } from "../../fixtures/locators/controls";
import { editable, editorImages } from "../../fixtures/locators/editor";
import { commentOf, descriptionBox, newCommentEditor } from "../../fixtures/locators/issue-detail";
import { newAccount, registerOnboarded } from "../../fixtures/people";
import { answerTo, sentHeld } from "../../fixtures/requests";
import { filePixel, storedFile } from "../../fixtures/storage";
import { expect, test } from "../../fixtures/test";
import { descriptionMounted, openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { VISIT } from "../../fixtures/mounts";
import { toast } from "../../fixtures/toasts";

// I11 exercises comment authorship and both reaction resources through the real server.
test("I11 (API): comment authors edit and delete; admins delete others but cannot edit; own reaction removal preserves other actors and PATCH preserves embedded live reactions", async ({
  api,
  db,
}, testInfo) => {
  const admin = await newAccount(api, testInfo, "admin");
  const ann = await newAccount(api, testInfo, "ann");
  const bob = await newAccount(api, testInfo, "bob");
  const slug = slugFor(testInfo);
  await createWorkspace(api, admin.token, { name: "Acme", slug });
  await Promise.all([ann, bob].map((who) => inviteAndAccept(api, admin.token, slug, who, 15)));
  const project = await createProject(api, admin.token, slug, { name: "Web", identifier: "WEB" });
  await addProjectMembers(
    api,
    admin.token,
    project.id,
    [ann, bob].map((who) => ({ member_id: who.id, role: 15 }))
  );
  const issue = await createIssue(api, ann.token, project.id, { name: "Discuss the release" });
  const comment = await createIssueComment(api, ann.token, issue.id, "<p>Ready</p>");
  expect(comment).toMatchObject({ actor_id: ann.id, edited_at: null, reactions: [] });
  const initially = await storedRows(db, "issue_activities", { issue_id: issue.id }, "id");

  await Promise.all([ann, bob].map((who) => createCommentReaction(api, who.token, comment.id)));
  const withReactions = (await commentPage(api, ann.token, issue.id)).data[0];
  expect(withReactions?.reactions.map((row) => row.actor_id).toSorted()).toEqual([ann.id, bob.id].toSorted());
  const same = await commentUpdated(api, ann.token, comment.id, comment.comment_html);
  expect(same).toEqual({ status: 200, comment: withReactions });
  const edited = await commentUpdated(api, ann.token, comment.id, "<p>Ready now</p>");
  expect(edited).toMatchObject({
    status: 200,
    comment: { comment_html: "<p>Ready now</p>", reactions: withReactions?.reactions },
  });
  if (!("comment" in edited)) throw new Error("successful edit omitted comment");
  expect(edited.comment.edited_at).not.toBeNull();
  expect(edited.comment.edited_at).toBe(edited.comment.updated_at);
  expect(await commentUpdated(api, admin.token, comment.id, "<p>Admin edit</p>")).toEqual({
    status: 403,
    code: "issue.not_author",
  });
  expect(await commentUpdated(api, bob.token, comment.id, "<p>Bob edit</p>")).toEqual({
    status: 403,
    code: "issue.not_author",
  });

  const removeCommentReaction = async (token: string) => {
    const { response, error } = await api.DELETE("/api/v0/issue-comments/{comment_id}/reactions/{reaction}", {
      params: { path: { comment_id: comment.id, reaction: "128077" } },
      headers: bearer(token),
    });
    return { status: response.status, code: error?.code };
  };
  const stamps = await storedRows(db, "issues", { id: issue.id }, "updated_at", "updated_by_id");
  expect(await removeCommentReaction(ann.token)).toEqual({ status: 204, code: undefined });
  expect(await removeCommentReaction(ann.token)).toEqual({ status: 404, code: "issue.reaction_not_found" });
  expect((await commentPage(api, ann.token, issue.id)).data[0]?.reactions).toEqual(
    withReactions?.reactions.filter((row) => row.actor_id === bob.id)
  );
  expect(await storedRows(db, "issues", { id: issue.id }, "updated_at", "updated_by_id")).toEqual(stamps);

  await Promise.all([ann, bob].map((who) => createIssueReaction(api, who.token, issue.id)));
  const reactions = async () => {
    const { response, data } = await api.GET("/api/v0/issues/{issue_id}/reactions", {
      params: { path: { issue_id: issue.id } },
      headers: bearer(ann.token),
    });
    expect(response.status).toBe(200);
    expect(data).toEqual({ data: expect.any(Array) });
    return data?.data ?? [];
  };
  const before = await reactions();
  expect(before.map((row) => row.actor_id).toSorted()).toEqual([ann.id, bob.id].toSorted());
  const removeIssueReaction = async () =>
    api.DELETE("/api/v0/issues/{issue_id}/reactions/{reaction}", {
      params: { path: { issue_id: issue.id, reaction: "128077" } },
      headers: bearer(ann.token),
    });
  expect((await removeIssueReaction()).response.status).toBe(204);
  const absent = await removeIssueReaction();
  expect(absent.response.status).toBe(404);
  expect(absent.error?.code).toBe("issue.reaction_not_found");
  expect(await reactions()).toEqual(before.filter((row) => row.actor_id === bob.id));

  expect(await commentDeleted(api, bob.token, comment.id)).toEqual({ status: 403, code: "issue.not_author" });
  expect(await commentDeleted(api, admin.token, comment.id)).toEqual({ status: 204 });
  expect((await commentPage(api, ann.token, issue.id)).data).toEqual([]);
  const own = await createIssueComment(api, bob.token, issue.id, "<p>Own comment</p>");
  expect(await commentDeleted(api, bob.token, own.id)).toEqual({ status: 204 });
  expect(await commentDeleted(api, bob.token, own.id)).toEqual({ status: 404, code: "issue.comment_not_found" });
  expect(await storedRows(db, "issue_activities", { issue_id: issue.id }, "id")).toEqual(initially);
  const [deleted] = await commentDeletion(db, comment.id, admin.id, bob.id);
  expect(deleted).toEqual({ deleted: true, reactions_deleted: true });
});

test("I11 (page): real comment input ignores IME and empty submission, retains a field refusal, and confirms one create and author edit", async ({
  api,
  page,
  browserName,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Comment input" });
  const watch = await openIssueDetail(page, seed, issue);
  const editor = newCommentEditor(page, issue.id);
  const submit = page.getByRole("button", { name: "Comment", exact: true });
  await expect(editor).toBeVisible();
  await expect(editor).toHaveClass(/prose-brand/);
  await expect(submit).toBeDisabled();
  await editor.press("Enter");
  await editor.fill("中文输入");
  await editor.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  await editor.dispatchEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true });
  await expect(editor).toHaveText("中文输入");
  const path = `/api/v0/issues/${issue.id}/comments`;
  expect(watch.apiRequests.filter((request) => request === `POST ${path}`)).toEqual([]);
  let refused = false;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== "POST" || refused) return route.fallback();
      refused = true;
      await route.fulfill({
        status: 422,
        contentType: "application/problem+json",
        body: JSON.stringify({
          type: "about:blank",
          title: "Validation failed",
          status: 422,
          code: "validation_failed",
          errors: [{ field: "comment_html", code: "required" }],
        }),
      });
    }
  );
  expect((await answerTo(page, "POST", path, () => submit.click())).status()).toBe(422);
  const field = page.getByRole("textbox", { name: "New comment", exact: true });
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription("Required");
  await expect(editor).toHaveText("中文输入");
  // Use the editor's keyboard selection so refocus reconciliation preserves the replacement range.
  await editor.press("ControlOrMeta+A");
  await page.keyboard.insertText("Confirmed comment");
  await expect(editor).toHaveText("Confirmed comment");
  const held = await sentHeld(page, "POST", path, () => submit.dblclick());
  // A new comment sends the files chosen for it (M5/P7b), here none, in the same single POST.
  expect(held.body).toEqual({
    comment_html: expect.stringMatching(/^<p\b[^>]*>Confirmed comment<\/p>$/),
    attachment_ids: [],
  });
  await expect(submit).toBeDisabled();
  expect(watch.apiRequests.filter((request) => request === `POST ${path}`)).toHaveLength(2);
  const created = await held.release();
  expect(created.status()).toBe(201);
  const comment = await created.json();
  const row = commentOf(page, comment.id);
  await expect(row.getByText("Confirmed comment", { exact: true })).toBeVisible();
  await expect(editor).toBeEmpty();
  const options = row.getByRole("button", {
    name: `Options for ${shownNameOf(seed.member.email)}’s comment`,
    exact: true,
  });
  await expect(options.locator("button")).toHaveCount(0);
  await options.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Edit", exact: true }).press("Enter");
  const editing = editable(row);
  await expect(editing).toBeFocused();
  await editing.press("ControlOrMeta+A");
  await page.keyboard.insertText("Edited comment");
  await expect(editing).toHaveText("Edited comment");
  await editing.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  await editing.dispatchEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true });
  const editPath = `/api/v0/issue-comments/${comment.id}`;
  expect(watch.apiRequests.filter((request) => request === `PATCH ${editPath}`)).toEqual([]);
  const editHeld = await sentHeld(page, "PATCH", editPath, () => editing.press("Enter"));
  await expect(saveButton(row)).toBeDisabled();
  expect(editHeld.body).toEqual({ comment_html: expect.stringMatching(/^<p\b[^>]*>Edited comment<\/p>$/) });
  expect((await editHeld.release()).status()).toBe(200);
  await expect(row.getByText("Edited comment", { exact: true })).toBeVisible();
  await expect(editable(row)).toHaveCount(0);
  await expect(options).toBeFocused();
  expect(watch.apiRequests.filter((request) => request === `PATCH ${editPath}`)).toHaveLength(1);
  await expectListPageQuiet(page, watch, {
    failures: [`422 POST ${path}`],
    errors:
      browserName === "firefox"
        ? []
        : ["Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)"],
  });
});

// The answer to an edit comes when it comes: the page stays where its author has scrolled it to meanwhile. The focus is
// on the comment's menu then; once he has pressed elsewhere, on nothing, it is left so.
test("I11 (page): an edit saved after its author has scrolled away leaves the page and the focus where he is", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const { token, email } = seed.member;
  const issue = await createIssue(api, token, seed.project.id, { name: "Much to say" });
  const long = "Words that go on for long enough to break into another line of the column. ".repeat(4);
  for (let index = 0; index < 12; index += 1)
    await createIssueComment(api, token, issue.id, `<p>Filler ${index}</p><p>${long}</p>`);
  const last = await createIssueComment(api, token, issue.id, "<p>Last</p>");
  const watch = await openIssueDetail(page, seed, issue);
  const row = commentOf(page, last.id);
  const options = row.getByRole("button", { name: `Options for ${shownNameOf(email)}’s comment`, exact: true });
  const title = page.getByText(`${seed.project.identifier}-${issue.sequence_id}`, { exact: true }).last();
  for (const [text, isPressed] of [
    ["Scrolled away", false],
    ["Pressed elsewhere", true],
  ] as const) {
    await options.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Edit", exact: true }).press("Enter");
    const editing = editable(row);
    await expect(editing).toBeFocused();
    await editing.press("ControlOrMeta+A");
    await page.keyboard.insertText(text);
    const held = await sentHeld(page, "PATCH", `/api/v0/issue-comments/${last.id}`, () => editing.press("Enter"));
    await expect(saveButton(row)).toBeFocused();
    await title.scrollIntoViewIfNeeded();
    await expect(row).not.toBeInViewport();
    if (isPressed) await page.getByText("Properties", { exact: true }).click();
    expect((await held.release()).status()).toBe(200);
    await expect(editable(row)).toHaveCount(0);
    await expect(isPressed ? page.locator("body") : options).toBeFocused();
    await expect(title).toBeInViewport();
    await expect(row).not.toBeInViewport();
  }
  await expectListPageQuiet(page, watch);
});

test("I11 (page): a named comment menu lets a project administrator delete another author but never edit", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const email = emailFor(info, "comment-author");
  const tokens = await registerOnboarded(api, email);
  const author = { email, token: tokens.access_token, id: await accountId(api, tokens.access_token) };
  await inviteAndAccept(api, seed.member.token, seed.slug, author, 15);
  await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: author.id, role: 15 }]);
  const issue = await createIssue(api, author.token, seed.project.id, { name: "Admin moderates comments" });
  const comment = await createIssueComment(api, author.token, issue.id, "<p>Author content</p>");
  const watch = await openIssueDetail(page, seed, issue);
  const row = commentOf(page, comment.id);
  const options = row.getByRole("button", { name: `Options for ${shownNameOf(email)}’s comment`, exact: true });
  await options.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("menuitem", { name: "Edit", exact: true })).toHaveCount(0);
  await expect(deleteItem(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(options).toBeFocused();
  await options.press("Enter");
  const path = `/api/v0/issue-comments/${comment.id}`;
  await deleteItem(page).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Delete comment", exact: true });
  await expect(dialog).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(options).toBeFocused();
  expect(watch.apiRequests.filter((request) => request === `DELETE ${path}`)).toEqual([]);
  await options.press("Enter");
  await deleteItem(page).press("Enter");
  const held = await sentHeld(page, "DELETE", path, () => deleteButton(dialog).dblclick());
  await expect(row.getByText("Author content", { exact: true })).toBeVisible();
  await expect(cancelButton(dialog)).toBeDisabled();
  expect(await closedByEscape(page)).toBe(false);
  expect((await held.release()).status()).toBe(204);
  await expect(toast(page, "Comment removed successfully")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Add comment", exact: true })).toBeFocused();
  expect(watch.apiRequests.filter((request) => request === `DELETE ${path}`)).toHaveLength(1);
  expect((await commentPage(api, author.token, issue.id)).data).toEqual([]);
  await expectListPageQuiet(page, watch);
});

test("I11 (page): both reactions remove only the current actor after confirmation and remain visible without writes when archived", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const other = await newAccount(api, info, "reaction-other");
  await inviteAndAccept(api, seed.member.token, seed.slug, other, 15);
  await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: other.id, role: 15 }]);
  const issue = await createIssue(api, seed.member.token, seed.project.id, {
    name: "Confirmed reactions",
    state_id: seed.states.Done,
  });
  const comment = await createIssueComment(api, other.token, issue.id, "<p>Other person's comment</p>");
  await Promise.all(
    [seed.member, other].flatMap((who) => [
      createIssueReaction(api, who.token, issue.id),
      createCommentReaction(api, who.token, comment.id),
    ])
  );
  const watch = await openIssueDetail(page, seed, issue);
  const row = commentOf(page, comment.id);
  const commentReaction = row.getByRole("button", { name: "👍\uFE0F 2", exact: true });
  const issueGroup = page.getByRole("button", { name: "Add reaction", exact: true }).locator("..");
  const issueReaction = issueGroup.getByRole("button", { name: "👍\uFE0F 2", exact: true });
  await expect(commentReaction).toBeVisible();
  await expect(row.locator("button button")).toHaveCount(0);
  await expect(issueGroup.locator("button button")).toHaveCount(0);
  await expect(issueReaction.locator("xpath=ancestor::button")).toHaveCount(0);
  const removeComment = `/api/v0/issue-comments/${comment.id}/reactions/128077-65039`;
  const held = await sentHeld(page, "DELETE", removeComment, () => commentReaction.dblclick());
  await expect(commentReaction).toBeDisabled();
  await expect(commentReaction).toHaveText("👍\uFE0F2");
  await expect(page.getByRole("searchbox", { name: "Search", exact: true })).toHaveCount(0);
  expect((await held.release()).status()).toBe(204);
  await expect(row.getByRole("button", { name: "👍\uFE0F 1", exact: true })).toBeEnabled();
  expect(
    (await commentPage(api, seed.member.token, issue.id)).data[0]?.reactions.map((reaction) => reaction.actor_id)
  ).toEqual([other.id]);
  const removeIssue = `/api/v0/issues/${issue.id}/reactions/128077-65039`;
  const issueHeld = await sentHeld(page, "DELETE", removeIssue, () => issueReaction.dblclick());
  await expect(issueReaction).toBeDisabled();
  expect((await issueHeld.release()).status()).toBe(204);
  await expect(page.getByRole("button", { name: "👍\uFE0F 1", exact: true })).toHaveCount(2);
  const remaining = await api.GET("/api/v0/issues/{issue_id}/reactions", {
    params: { path: { issue_id: issue.id } },
    headers: bearer(seed.member.token),
  });
  expect(remaining.data?.data.map((reaction) => reaction.actor_id)).toEqual([other.id]);
  expect(watch.apiRequests.filter((request) => request === `DELETE ${removeIssue}`)).toHaveLength(1);
  expect(watch.apiRequests.filter((request) => request === `DELETE ${removeComment}`)).toHaveLength(1);
  expect(await issueArchived(api, seed.member.token, issue.id)).toMatchObject({ status: 200 });
  await page.reload();
  const archivedReactions = page.getByRole("button", { name: "👍\uFE0F 1", exact: true });
  await expect(archivedReactions).toHaveCount(2);
  await expect(archivedReactions.nth(0)).toBeDisabled();
  await expect(archivedReactions.nth(1)).toBeDisabled();
  await expect(page.getByRole("button", { name: /^Add reaction/ })).toHaveCount(0);
  // the reload's record of the visit aside, in both: its moment is not these steps' (M7/P7 spec 2.13)
  const writes = watch.apiRequests.filter((request) => !request.startsWith("GET ") && !VISIT.includes(request));
  await archivedReactions.nth(0).dispatchEvent("click");
  await archivedReactions.nth(1).dispatchEvent("click");
  expect(watch.apiRequests.filter((request) => !request.startsWith("GET ") && !VISIT.includes(request))).toEqual(
    writes
  );
  await expectListPageQuiet(page, watch);
});

test("C12 (review): comments out of sight can be searched and linked to, and are as high as the editors that take their place", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Many comments" });
  const long = "Words that go on for long enough to break into another line of the column. ".repeat(4);
  const mention = `<mention-component entity_identifier="${seed.member.id}" entity_name="user_mention"></mention-component>`;
  const comments: string[] = [];
  for (const html of [
    ...Array.from({ length: 10 }, (_, index) => `<p>Filler ${index}</p><p>${long}</p>`),
    `<p>${long}</p><p></p><p>a<br>b<br></p><h1>One</h1><h3>Three</h3><p>needle in the hay</p>`,
    `<ul><li><p>one</p><ul><li><p>${long}</p></li></ul></li></ul><ol><li><p>two</p></li></ol><blockquote><p>${long}</p></blockquote>`,
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>done</p></li><li data-type="taskItem" data-checked="false"><p>open</p></li></ul>',
    `<p>${mention} ${long} ${mention}</p><p>${mention}</p><div data-type="horizontalRule"><div></div></div><p>below</p>`,
    "<p>above</p><pre><code>const a = 1;\nconst b = 2;\n</code></pre><p>below</p>",
    '<div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-unicode="128161"><p>note</p></div>',
    "<table><tbody><tr><th><p>a</p></th><th><p>b</p></th></tr><tr><td><p>c</p></td><td><p>d</p><p>e</p></td></tr></tbody></table>",
    "<p>picture</p>",
  ])
    // they are shown in the order they are made in
    comments.push((await createIssueComment(api, seed.member.token, issue.id, html)).id);
  const kinds = comments.slice(10);
  const pictured = kinds.at(-1)!;
  const host = { kind: "comment", id: pictured } as const;
  const { token } = seed.member;
  const image = await storedFile(api, token, "COMMENT_DESCRIPTION", host, filePixel, "image/png", "pixel.png");
  const size = 'width="200px" height="200px" aspectratio="1"';
  const picture = `<p>picture</p><image-component src="${image.id}" ${size}></image-component><p>below</p>`;
  expect((await commentUpdated(api, token, pictured, picture)).status).toBe(200);
  const watch = await openIssueDetail(page, seed, issue);
  const frame = (id: string) => descriptionBox(page, id);
  const editor = (id: string) => frame(id).getByRole("textbox");
  // The picture has its place, and nothing is said of it.
  await expect(frame(pictured)).toHaveText("picturebelow");
  expect((await frame(pictured).boundingBox())!.height).toBeGreaterThan(200);
  await expect(editor(comments[0]!)).toHaveCount(1);
  await Promise.all(kinds.map((id) => expect(editor(id)).toHaveCount(0)));
  await expect(frame(kinds[3]!).locator(".mention-component")).toHaveText([/^@\S/, /^@\S/, /^@\S/]);

  // each height that a frame of the page is drawn with, from here on
  const heights = await page.evaluateHandle((ids) => {
    const seen = Object.fromEntries(ids.map((id) => [id, new Set<number>()]));
    const look = () => {
      for (const id of ids)
        seen[id]!.add(Math.round(document.getElementById(`editor-container-${id}`)!.getBoundingClientRect().height));
      requestAnimationFrame(look);
    };
    look();
    return seen;
  }, kinds);

  // The browser's own search cannot be opened from here. This one finds the same, and selects it, which is to stay.
  const found = await page.evaluate(() => {
    const isFound = (window as unknown as { find: (text: string) => boolean }).find("needle in the");
    getSelection()!.focusNode?.parentElement?.scrollIntoView({ block: "center" });
    return isFound;
  });
  expect(found).toBe(true);
  await expect(frame(kinds[0]!)).toBeInViewport();
  await expect(editor(kinds[1]!)).toHaveCount(1);
  expect(await page.evaluate(() => getSelection()!.toString())).toBe("needle in the");
  await page.evaluate(() => getSelection()!.removeAllRanges());
  await expect(editor(kinds[0]!)).toHaveCount(1);

  // A task is not ticked by a key either, in a text without an editor, which stays as long as the focus is in it.
  const task = frame(kinds[2]!).getByRole("checkbox", { name: "Task item checkbox for open", exact: true });
  await task.focus();
  await page.keyboard.press("Space");
  await expect(task).not.toBeChecked();
  await expect(editor(kinds[2]!)).toHaveCount(0);
  await task.blur();
  await expect(editor(kinds[2]!)).toHaveCount(1);

  for (const id of kinds) {
    // one page scrolls to them, one after another
    await frame(id).scrollIntoViewIfNeeded();
    await expect(editor(id)).toBeVisible();
  }
  await expect(editorImages(frame(pictured))).toHaveJSProperty("complete", true);
  await transitionsEnded(page.locator("body"));
  const drawn = await heights.evaluate((seen) => Object.values(seen).map((each) => Array.from(each)));
  expect(
    drawn.map((each) => each.length),
    JSON.stringify(drawn)
  ).toEqual(kinds.map(() => 1));

  await page.goto(`${new URL(page.url()).pathname}#comment-${kinds[0]!}`);
  await page.reload();
  await expect(editor(kinds[0]!)).toHaveCount(1);
  await expect(frame(kinds[0]!)).toBeInViewport({ ratio: 0.9 });
  await expect(editor(comments[5]!)).toHaveCount(0);
  await expectListPageQuiet(page, watch);
});

test("C6: reaction picker has one named button, keyboard focus returns on Escape, another emoji is taken while one is on its way, and combined emoji data stays on this origin", async ({
  api,
  page,
}, info) => {
  const seed = await issueListProject(api, info);
  const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Emoji controls" });
  const comment = await createIssueComment(api, seed.member.token, issue.id, "<p>Discuss emoji</p>");
  const watch = await openIssueDetail(page, seed, issue);
  const row = commentOf(page, comment.id);
  const name = `Add reaction to ${shownNameOf(seed.member.email)}’s comment`;
  const header = row.getByRole("button", { name, exact: true }).first();
  await expect(header).toBeVisible();
  await expect(row.locator("button button")).toHaveCount(0);
  await header.press("Enter");
  const search = page.getByRole("searchbox", { name: "Search", exact: true });
  await expect(search).toBeFocused();
  await search.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(header).toBeFocused();
  await header.press("Space");
  await search.fill("woman technologist");
  const choice = page.getByRole("gridcell", { name: "Woman technologist", exact: true });
  await expect(choice).toBeVisible();
  const code = "128105-8205-128187";
  const path = `/api/v0/issue-comments/${comment.id}/reactions`;
  const held = await sentHeld(page, "POST", path, () => choice.press("Enter"));
  expect(held.body).toEqual({ reaction: code });
  await expect(search).toHaveCount(0);
  await expect(row.getByRole("button", { name: /👩‍💻/ })).toHaveCount(0);
  // The next emoji is taken meanwhile, and has its turn once nerve has answered this one.
  await header.press("Enter");
  await search.fill("thumbs up");
  await page.getByRole("gridcell", { name: "Thumbs up", exact: true }).press("Enter");
  await expect(search).toHaveCount(0);
  expect((await held.release()).status()).toBe(201);
  await expect(row.getByRole("button", { name: "👩‍💻 1", exact: true })).toBeVisible();
  // As the picker gives it: with the variation selector that one made through the API is without.
  await expect(row.getByRole("button", { name: "👍\uFE0F 1", exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name, exact: true })).toHaveCount(2);
  const footer = row.getByRole("button", { name, exact: true }).last();
  await expect(footer).toBeEnabled();
  await footer.press("Space");
  await expect(search).toBeFocused();
  await search.press("Escape");
  await expect(footer).toBeFocused();
  const issueAdd = page.getByRole("button", { name: "Add reaction", exact: true });
  await expect(issueAdd.locator("button")).toHaveCount(0);
  await issueAdd.press("Enter");
  await search.fill("woman technologist");
  const issuePath = `/api/v0/issues/${issue.id}/reactions`;
  const issueHeld = await sentHeld(page, "POST", issuePath, () => choice.press("Space"));
  expect(issueHeld.body).toEqual({ reaction: code });
  expect((await issueHeld.release()).status()).toBe(201);
  await expect(page.getByRole("button", { name: "👩‍💻 1", exact: true })).toHaveCount(2);
  expect(watch.requestUrls.some((url) => new URL(url).pathname === "/assets/emojibase/15.3.2/en/data.json")).toBe(true);
  expect(watch.apiRequests.filter((request) => request === `POST ${path}`)).toHaveLength(2);
  expect(watch.apiRequests.filter((request) => request === `POST ${issuePath}`)).toHaveLength(1);
  await expectListPageQuiet(page, watch);
});

for (const language of ["en", "zh-CN"] as const) {
  test(`C12 (review): ${language} feedback exposes reaction counts, pressed state, tooltip and a working named toast close`, async ({
    api,
    page,
    browserName,
  }, info) => {
    const seed = await issueListProject(api, info);
    if (language === "zh-CN")
      expect(
        (await api.PATCH("/api/v0/me/profile", { headers: bearer(seed.member.token), body: { language } })).response
          .status
      ).toBe(200);
    const issue = await createIssue(api, seed.member.token, seed.project.id, { name: "Reaction feedback" });
    const comment = await createIssueComment(api, seed.member.token, issue.id, "<p>Comment reaction</p>");
    await createIssueReaction(api, seed.member.token, issue.id);
    await createCommentReaction(api, seed.member.token, comment.id);
    for (const index of [0, 1, 2, 3, 4]) {
      const person = await newAccount(api, info, `reaction-${index}`);
      await inviteAndAccept(api, seed.member.token, seed.slug, person, 15);
      await addProjectMembers(api, seed.member.token, seed.project.id, [{ member_id: person.id, role: 15 }]);
      await createIssueReaction(api, person.token, issue.id);
    }
    // The ordinary sign-in helper's title lookup is translated; use the read-only text argument to select the value host.
    const watch =
      language === "en" ? await openIssueDetail(page, seed, issue) : (await openIssueList(page, seed)).watch;
    const reaction = page.getByRole("button", { name: "👍\uFE0F 6", exact: true });
    if (language === "zh-CN") await moveWithinApp(page, `/${seed.slug}/browse/WEB-${issue.sequence_id}`, reaction);
    await expect(reaction).toHaveAttribute("aria-pressed", "true");
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    await reaction.focus();
    await page.keyboard.press(tab);
    await page.keyboard.press(`Shift+${tab}`);
    await expect(reaction).toBeFocused();
    await expect(reaction).toHaveCSS("outline-style", /^(auto|solid)$/);
    const tooltip = page.getByRole("tooltip").filter({ hasText: language === "en" ? "and 1 more" : "和另外 1 人" });
    await expect(tooltip).toBeVisible();
    expect((await reaction.getAttribute("aria-describedby"))?.split(" ")).toContain(await tooltip.getAttribute("id"));
    await page.keyboard.press("Escape");
    await expect(tooltip).toHaveCount(0);
    await page.locator(`#comment-${comment.id}`).getByRole("button", { name: "👍\uFE0F 1", exact: true }).focus();
    await expect(page.getByRole("tooltip")).toBeVisible();
    await page.keyboard.press("Escape");
    // The description's editor mounts late and moves the reactions down (M6-M8-13); click them once it is there.
    await descriptionMounted(page, issue);
    const path = `/api/v0/issues/${issue.id}/reactions/128077-65039`;
    expect((await answerTo(page, "DELETE", path, () => reaction.click())).status()).toBe(204);
    await expect(page.getByRole("button", { name: "👍\uFE0F 5", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    // A real copy action supplies a toast; only the clipboard boundary is substituted.
    await page.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => {} } })
    );
    await page.getByRole("button", { name: language === "en" ? "Copy link" : "复制链接", exact: true }).click();
    // Base UI exposes toast actions after keyboard focus enters the viewport (F6).
    await page.keyboard.press("F6");
    const close = page
      .getByRole("region")
      .getByRole("button", { name: language === "en" ? "Close" : "关闭", exact: true });
    await expect(close).toHaveCount(1);
    // F6 focuses the region; its first Tab enters the toast root, the next reaches Close.
    await page.keyboard.press(tab);
    await page.keyboard.press(tab);
    await expect(close).toBeFocused();
    await expect(close).toHaveCSS("outline-style", /^(auto|solid)$/);
    await page.keyboard.press("Enter");
    await expect(close).toHaveCount(0);
    await expectListPageQuiet(page, watch);
  });
}
