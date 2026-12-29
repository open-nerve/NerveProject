import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Puts a finger down on the middle of target and holds it there until the browser has told the page that it is held, by
 * the contextmenu event it makes of a long press; the function resolved with lifts it. Chromium's own recognition of
 * gestures, by the DevTools protocol: Playwright holds no finger down.
 *
 * The finger is lifted when the story says, not after a time told beforehand (Input.synthesizeTapGesture's duration):
 * where the browser stands still for the rest of such a time, on a busy machine, it takes the finger's lifting before
 * the end of its own half second, and makes no long press of the two. What fails says how far the finger came.
 */
export async function holdFinger(page: Page, target: Locator): Promise<() => Promise<void>> {
  const box = await target.boundingBox();
  if (!box) throw new Error("what the finger is to be held on is not shown");
  // the command takes whole pixels alone
  const [x, y] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
  const at = { x, y, button: "left", clickCount: 1 } as const;
  const heard = await page.evaluateHandle(() => {
    const events: string[] = [];
    for (const type of ["pointerdown", "contextmenu", "pointerup", "pointercancel", "click"])
      window.addEventListener(type, () => events.push(type), { capture: true });
    return events;
  });
  const finger = await page.context().newCDPSession(page);
  await finger.send("Emulation.setEmitTouchEventsForMouse", { enabled: true });
  await finger.send("Input.emulateTouchFromMouseEvent", { type: "mousePressed", ...at });
  await expect
    .poll(() => heard.jsonValue(), "what the page hears of the finger that is held down")
    .toEqual(["pointerdown", "contextmenu"]);
  return async () => {
    await finger.send("Input.emulateTouchFromMouseEvent", { type: "mouseReleased", ...at });
    await expect.poll(() => heard.jsonValue(), "and as it is lifted").toContain("pointerup");
    await finger.send("Emulation.setEmitTouchEventsForMouse", { enabled: false });
    await finger.detach();
  };
}
