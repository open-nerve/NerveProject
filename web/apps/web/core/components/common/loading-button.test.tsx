// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ButtonHTMLAttributes } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TickOutline } from "@makeplane/propel/icons";
import { Button } from "@nerve/propel/button";
import { IconButton } from "@nerve/propel/icon-button";
import { button, click, draw, strike } from "@/lib/fake-dom";

// The app's buttons while what they were pressed for is out (loading): whoever pressed one keeps it, and no press of it
// does anything, whichever way it is pressed.

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean };
const BUTTONS = [
  { kind: "Button", Drawn: (props: Props) => <Button {...props}>Save</Button> },
  { kind: "IconButton", Drawn: (props: Props) => <IconButton {...props} icon={TickOutline} aria-label="Save" /> },
];

beforeEach(() => {
  vi.useFakeTimers();
});

describe.each(BUTTONS)("$kind", ({ Drawn }) => {
  it("does nothing while loading, pressed by the pointer or the keyboard, and keeps the focus", async () => {
    const pressed = vi.fn();
    await draw(<Drawn onClick={pressed} />);
    const drawn = button("Save");
    await strike(drawn, "Enter");
    expect(pressed).toHaveBeenCalledOnce();

    await draw(<Drawn onClick={pressed} loading />);
    // the native disabled takes the focus to the page's body in a browser, for good; jsdom leaves it
    expect(drawn.disabled).toBe(false);
    expect(drawn.getAttribute("aria-disabled")).toBe("true");
    await click(drawn);
    await strike(drawn, "Enter");
    await strike(drawn, " ");
    expect(pressed).toHaveBeenCalledOnce();

    await draw(<Drawn onClick={pressed} />);
    expect(document.activeElement).toBe(drawn);
    expect(drawn.hasAttribute("aria-disabled")).toBe(false);
    await strike(drawn, " ");
    expect(pressed).toHaveBeenCalledTimes(2);
  });

  it("sends its form no more while loading: Enter in a field of the form is a click of its submit button too", async () => {
    const sent = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    const show = (loading: boolean) =>
      draw(
        <form onSubmit={sent}>
          <Drawn type="submit" loading={loading} />
        </form>
      );
    await show(false);
    await click("Save");
    expect(sent).toHaveBeenCalledOnce();
    await show(true);
    await click("Save");
    expect(sent).toHaveBeenCalledOnce();
  });

  it("is natively disabled when it is told to be, but while it loads", async () => {
    await draw(<Drawn disabled />);
    expect(button("Save").disabled).toBe(true);
    await draw(<Drawn disabled loading />);
    expect(button("Save").disabled).toBe(false);
  });
});
