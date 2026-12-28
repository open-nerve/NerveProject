// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TickOutline } from "@makeplane/propel/icons";
import { Button, PlainButton } from "@nerve/propel/button";
import { IconButton } from "@nerve/propel/icon-button";
import { button, click, draw, strike } from "@/lib/fake-dom";

// The app's buttons while what they were pressed for is out (loading), when whoever pressed one keeps it, and no press of
// it does anything, whichever way it is pressed; and once there is nothing more to press one for, when the focus on it
// goes back to where it was. A browser would take it to the page's body.

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean };
const BUTTONS = [
  { kind: "PlainButton", Drawn: (props: Props) => <PlainButton {...props}>Save</PlainButton> },
  { kind: "Button", Drawn: (props: Props) => <Button {...props}>Save</Button> },
  { kind: "IconButton", Drawn: (props: Props) => <IconButton {...props} icon={TickOutline} aria-label="Save" /> },
];

/** A form of the fields, by their ids, and the button. */
const form = (Drawn: (props: Props) => ReactNode, props: Props, fields: string[]) => (
  <form>
    {fields.map((field) => (
      <input key={field} id={field} />
    ))}
    <Drawn {...props} />
  </form>
);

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

  it.each([{ loading: true }, { disabled: true }])("is no press of the row around it with %j", async (without) => {
    const row = vi.fn();
    const show = (props: Props) =>
      draw(
        <div role="presentation" onClick={row}>
          <Drawn {...props} />
        </div>
      );
    await show(without);
    await click("Save");
    expect(row).not.toHaveBeenCalled();
    await show({});
    await click("Save");
    expect(row).toHaveBeenCalledOnce();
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

  describe("natively disabled with the focus on it", () => {
    /** Enter on the button after the field of id had the focus, and it is saved. */
    const saved = async (id: string, gone = false) => {
      await draw(form(Drawn, {}, ["name", "key"]));
      document.getElementById(id)!.focus();
      await strike(button("Save"), "Enter");
      await draw(form(Drawn, { loading: true, disabled: true }, ["name", "key"]));
      expect(document.activeElement).toBe(button("Save"));
      await draw(form(Drawn, { disabled: true }, gone ? ["name"] : ["name", "key"]));
      return document.activeElement;
    };

    it("gives it back to the field that had it before", async () => {
      expect((await saved("key"))?.id).toBe("key");
    });
    it("gives it to the first field of its form, that one gone", async () => {
      expect((await saved("key", true))?.id).toBe("name");
    });
    it("leaves it, on a touch screen, where a field that has it opens the keyboard", async () => {
      vi.spyOn(window, "matchMedia").mockImplementation((query) => {
        expect(query).toBe("(hover: none)");
        return Object.assign(new EventTarget(), { matches: true }) as MediaQueryList;
      });
      expect(await saved("key")).toBe(button("Save"));
    });
  });
});
