import { expectArrival } from "../../fixtures/addresses";
import { shownNameOf } from "../../fixtures/auth";
import { signInPath } from "../../fixtures/auth-pages";
import { refuseClipboardWrites, transitionsEnded } from "../../fixtures/browser";
import { createIssueComment } from "../../fixtures/comments";
import {
  collaborationLANPage,
  copyWithoutUserActivation,
  expectLANClipboardWarnings,
  observeLANClipboard,
} from "../../fixtures/issue-collaboration-page";
import { descriptionEditorMounted, openIssueDetail } from "../../fixtures/issue-detail-page";
import { expectListPageQuiet, issueListProject, openIssueList } from "../../fixtures/issue-list-page";
import { createIssue, createIssueRelations } from "../../fixtures/issues";
import { createIssueLink } from "../../fixtures/links";
import { saveButton } from "../../fixtures/locators/controls";
import { editable } from "../../fixtures/locators/editor";
import { commentOf } from "../../fixtures/locators/issue-detail";
import { newIssueDialog, titleField } from "../../fixtures/locators/issue-dialog";
import { addIssueButton, issueRow } from "../../fixtures/locators/issue-list";
import { closePeekButton } from "../../fixtures/locators/issue-peek";
import { VISIT } from "../../fixtures/mounts";
import { highlightCommand, openCommands } from "../../fixtures/power-k";
import { answerTo } from "../../fixtures/requests";
import { expect, test } from "../../fixtures/test";

// Copying a work item's link or number wherever a page offers it: by the keyboard, refused by the browser, and over HTTP on
// the LAN.

for (const control of [
  "identifier",
  "detail",
  "link",
  "relation",
  "sub-item",
  "peek",
  "comment",
  "layout",
  "creation",
  "command-id",
  "command-title",
  "command-url",
] as const) {
  for (const gesture of [false, true]) {
    test(
      gesture
        ? `C12: ${control} copy on LAN HTTP with a real keyboard gesture reports the native result without writes or navigation`
        : `C8: ${control} copy on LAN HTTP without a user gesture reports one refusal without success, writes or navigation`,
      async ({ api, db, browser, browserName }, info) => {
        const seed = await issueListProject(api, info);
        const source = await createIssue(api, seed.member.token, seed.project.id, { name: "LAN copy source" });
        const comment =
          control === "comment"
            ? await createIssueComment(api, seed.member.token, source.id, "<p>LAN discussion</p>")
            : undefined;
        if (control === "link")
          await createIssueLink(api, seed.member.token, source.id, {
            title: "Guide",
            url: "https://example.test/guide",
          });
        if (control === "relation") {
          const target = await createIssue(api, seed.member.token, seed.project.id, { name: "Related target" });
          await createIssueRelations(api, seed.member.token, source.id, {
            relation_type: "relates_to",
            issue_ids: [target.id],
          });
        }
        if (control === "sub-item")
          await createIssue(api, seed.member.token, seed.project.id, { name: "Child target", parent_id: source.id });
        const lan = await collaborationLANPage(browser, db, info);
        const page = lan.page;
        try {
          const watch = ["layout", "peek", "creation"].includes(control)
            ? (await openIssueList(page, seed)).watch
            : await openIssueDetail(page, seed, source);
          expect(new URL(page.url()).protocol).toBe("http:");
          expect(new URL(page.url()).hostname).not.toMatch(/^(localhost|127\.|\[?::1)/);
          expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
          if (control === "creation") {
            await addIssueButton(page).click();
            const form = newIssueDialog(page);
            await titleField(form).fill("Created on LAN");
            await expect(editable(form)).toBeVisible();
            expect(
              (
                await answerTo(page, "POST", `/api/v0/projects/${seed.project.id}/issues`, () =>
                  saveButton(form).click()
                )
              ).status()
            ).toBe(201);
            await expect(form).toHaveCount(0);
          }
          if (control === "peek") {
            await issueRow(page, source.id).click();
            await expect(closePeekButton(page)).toBeVisible();
          }
          if (control === "relation") {
            const relations = page.getByRole("button", { name: "Relations 1", exact: true });
            await descriptionEditorMounted(page, source);
            await relations.click();
            await transitionsEnded(relations.locator("../.."));
          }
          const before = page.url();
          const requestsBefore = watch.apiRequests.length;
          const nativeClipboard = await observeLANClipboard(page);
          const activate = async (target: Parameters<typeof copyWithoutUserActivation>[0]) => {
            if (gesture) await target.press("Enter");
            else await copyWithoutUserActivation(target);
          };
          if (control.startsWith("command-")) {
            await openCommands(page);
            const command = await highlightCommand(
              page,
              control === "command-id" ? /^Copy ID/ : control === "command-title" ? /^Copy title/ : /^Copy URL/
            );
            await activate(command);
          } else {
            let copy;
            if (["relation", "sub-item", "comment", "layout"].includes(control)) {
              const options =
                control === "comment"
                  ? commentOf(page, comment!.id).getByRole("button", {
                      name: `Options for ${shownNameOf(seed.member.email)}’s comment`,
                      exact: true,
                    })
                  : page.getByRole("button", {
                      name:
                        control === "layout"
                          ? `Options: ${source.name}`
                          : `${control === "relation" ? "Related target" : "Child target"} options`,
                      exact: true,
                    });
              await options.focus();
              await page.keyboard.press("Enter");
              copy = page.getByRole("menuitem", {
                name: control === "sub-item" ? "Copy work item link" : "Copy link",
                exact: true,
              });
            } else {
              copy = page.getByRole("button", {
                name:
                  control === "identifier"
                    ? `Copy ID: WEB-${source.sequence_id}`
                    : control === "link"
                      ? "Copy link: Guide"
                      : "Copy link",
                exact: true,
              });
            }
            await copy.focus();
            await expect(copy).toBeFocused();
            await activate(copy);
          }
          const calls = await nativeClipboard.evaluate((state) => state.calls);
          expect(calls).toHaveLength(1);
          const result = calls[0]!;
          expect(result).toMatchObject({
            command: "copy",
            secureContext: false,
            activeGesture: gesture,
            asyncClipboard: false,
          });
          expect(result.text).toEqual(expect.any(String));
          expect(result.text!.length).toBeGreaterThan(0);
          if (!gesture) expect(result.returned).toBe(false);
          await expect(page.getByText("Something went wrong. Please try again.", { exact: true })).toHaveCount(
            result.returned ? 0 : 1
          );
          const copyNotice = page
            .getByRole("region", { name: "Notifications", exact: true })
            .getByRole("dialog")
            .filter({
              has: page.getByText(
                /^(Link copied!?|Copied!|(?:Work item|Comment) (link|ID|title|URL) copied to clipboard\.?)$/
              ),
            });
          await expect(copyNotice).toHaveCount(result.returned ? 1 : 0);
          await expectArrival(page, before);
          const changes = watch.apiRequests.slice(requestsBefore).filter((r) => /^(POST|PATCH|DELETE) /.test(r));
          expect(changes.filter((r) => !VISIT.includes(r))).toEqual([]);
          await info.attach("lan-http-clipboard", {
            body: JSON.stringify({ origin: lan.origin, control, gesture, native: result }, null, 2),
            contentType: "application/json",
          });
          const loginPath = ["layout", "peek", "creation"].includes(control)
            ? seed.path
            : `/${seed.slug}/browse/WEB-${source.sequence_id}`;
          const warnings = expectLANClipboardWarnings(
            watch,
            browserName,
            lan.origin,
            signInPath(loginPath),
            !result.returned,
            result.diagnosticSource
          );
          await expectListPageQuiet(page, watch, { warnings });
        } catch (error) {
          await info.attach("lan-http-failure", {
            body: await page.locator("body").ariaSnapshot(),
            contentType: "text/plain",
          });
          await info.attach("lan-http-failure-screen", { body: await page.screenshot(), contentType: "image/png" });
          throw error;
        } finally {
          await lan.close();
        }
      }
    );
  }
}

for (const control of ["identifier", "detail", "link", "relation", "sub-item", "peek"] as const) {
  test(`C4 (page): ${control} copy is keyboard reachable and reports a refused clipboard write without success or navigation`, async ({
    api,
    page,
    browserName,
  }, info) => {
    const seed = await issueListProject(api, info);
    const source = await createIssue(api, seed.member.token, seed.project.id, { name: "Copy source" });
    if (control === "link")
      await createIssueLink(api, seed.member.token, source.id, { title: "Guide", url: "https://example.test/guide" });
    if (control === "relation") {
      const target = await createIssue(api, seed.member.token, seed.project.id, { name: "Related target" });
      await createIssueRelations(api, seed.member.token, source.id, {
        relation_type: "relates_to",
        issue_ids: [target.id],
      });
    }
    if (control === "sub-item")
      await createIssue(api, seed.member.token, seed.project.id, { name: "Child target", parent_id: source.id });

    const watch =
      control === "peek" ? (await openIssueList(page, seed)).watch : await openIssueDetail(page, seed, source);
    if (control === "peek") {
      await issueRow(page, source.id).click();
      await expect(closePeekButton(page)).toBeVisible();
    }
    if (control === "relation") {
      const relations = page.getByRole("button", { name: "Relations 1", exact: true });
      await descriptionEditorMounted(page, source);
      await relations.click();
      // A row clipped by the opening panel is not yet a visible keyboard target.
      await transitionsEnded(relations.locator("../.."));
    }
    await refuseClipboardWrites(page);
    const before = page.url();
    const requestsBeforeCopy = watch.apiRequests.length;
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    let copy;
    if (control === "relation" || control === "sub-item") {
      const options = page.getByRole("button", {
        name: `${control === "relation" ? "Related target" : "Child target"} options`,
        exact: true,
      });
      await options.focus();
      await page.keyboard.press(`Shift+${tab}`);
      await page.keyboard.press(tab);
      await expect(options).toBeFocused();
      await page.keyboard.press("Enter");
      copy = page.getByRole("menuitem", {
        name: control === "sub-item" ? "Copy work item link" : "Copy link",
        exact: true,
      });
    } else {
      copy = page.getByRole("button", {
        name:
          control === "identifier"
            ? `Copy ID: WEB-${source.sequence_id}`
            : control === "link"
              ? "Copy link: Guide"
              : "Copy link",
        exact: true,
      });
    }
    await copy.focus();
    if (control === "relation" || control === "sub-item") {
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowDown");
    } else {
      await page.keyboard.press(`Shift+${tab}`);
      await page.keyboard.press(tab);
    }
    await expect(copy).toBeFocused();
    await expect(copy).toHaveCSS("outline-style", /^(auto|solid)$/);
    await page.keyboard.press("Enter");
    await expect(page.getByText("Something went wrong. Please try again.", { exact: true })).toHaveCount(1);
    await expect(page.getByText(/^(Link copied|Work item (link|ID) copied to clipboard)$/)).toHaveCount(0);
    await expectArrival(page, before);
    if (control !== "peek") await expect(closePeekButton(page)).toHaveCount(0);
    // the visit's record aside: its moment is not these steps', and H17 (page) counts it (M7/P7 spec 2.13)
    expect(
      watch.apiRequests
        .slice(requestsBeforeCopy)
        .filter((request) => /^(POST|PATCH|DELETE) /.test(request) && !VISIT.includes(request))
    ).toEqual([]);
    await expectListPageQuiet(page, watch);
  });
}
