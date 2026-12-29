// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TickOutline } from "@makeplane/propel/icons";
import { Button, PlainButton } from "@nerve/propel/button";
import { IconButton } from "@nerve/propel/icon-button";
import { button, click, draw, strike } from "@/lib/fake-dom";
import { lostFocus } from "@/lib/fake-lost-focus";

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
const form = (Drawn: (props: Props) => ReactNode, props: Props, fields = ["name", "key"]) => (
  <form>
    {fields.map((field) => (
      <input key={field} id={field} />
    ))}
    <Drawn {...props} />
  </form>
);
const field = (id: string) => document.getElementById(id)!;
/** A dialog of the button alone. */
const inDialog = (Drawn: (props: Props) => ReactNode, props: Props) => (
  <div role="dialog" id="dialog" tabIndex={-1}>
    <Drawn {...props} />
  </div>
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

  it("tells whoever draws it that it has the focus, as a tooltip that opens by it, and has it no more", async () => {
    const told = vi.fn(({ type }: { type: string }) => type);
    await draw(<Drawn onFocus={told} onBlur={told} />);
    button("Save").focus();
    button("Save").blur();
    expect(told.mock.results.map(({ value }) => value)).toEqual(["focus", "blur"]);
  });

  describe("natively disabled with the focus on it", () => {
    /** The form is saved, and has nothing more to save: what has the focus then, one after the other. */
    const savedWith = async (page: ReactNode) => {
      const given: string[] = [];
      const note = ({ target }: Event) => given.push((target as Element).id || "Save");
      document.addEventListener("focusin", note);
      await draw(page);
      document.removeEventListener("focusin", note);
      return given;
    };
    const saved = (fields?: string[]) => savedWith(form(Drawn, { disabled: true }, fields));
    /** The form, its button pressed by the keyboard after the field of id had the focus, and what it is for out. */
    const pressedFrom = async (id: string) => {
      await draw(form(Drawn, {}));
      field(id).focus();
      await strike(button("Save"), "Enter");
      await draw(form(Drawn, { loading: true, disabled: true }));
      expect(document.activeElement).toBe(button("Save"));
    };

    it.each(["name", "key"])("gives it back to the field that had it before, %s, and to no other", async (id) => {
      await pressedFrom(id);
      expect(await saved()).toEqual([id]);
    });
    it("gives it back too having taken it while loading, as Enter in the field sent the form", async () => {
      await draw(form(Drawn, { loading: true }));
      field("key").focus();
      button("Save").focus();
      expect(await saved()).toEqual(["key"]);
    });
    it("gives it back too as the window was left meanwhile, and come back to", async () => {
      await pressedFrom("key");
      // as a browser tells it: the button is the document's active element all along
      for (const type of ["focusout", "focusin"]) button("Save").dispatchEvent(new FocusEvent(type, { bubbles: true }));
      expect(await saved()).toEqual(["key"]);
    });
    it("gives it to the first field of its form, that one gone", async () => {
      await pressedFrom("key");
      expect(await saved(["name"])).toEqual(["name"]);
    });
    it("holds on to that field no longer than it has the focus: taken from nothing then, to the first too", async () => {
      await pressedFrom("key");
      button("Save").blur();
      button("Save").focus();
      expect(await saved()).toEqual(["name"]);
    });
    it("gives it to its dialog, in no form", async () => {
      await draw(inDialog(Drawn, {}));
      button("Save").focus();
      await draw(inDialog(Drawn, { loading: true }));
      expect(await savedWith(inDialog(Drawn, { disabled: true }))).toEqual(["dialog"]);
    });
    it("leaves it where the user has taken it meanwhile", async () => {
      await pressedFrom("key");
      field("name").focus();
      expect(await saved()).toEqual([]);
      expect(document.activeElement).toBe(field("name"));
    });
    it("leaves it to what the page gives it to", async () => {
      function Page() {
        useEffect(() => field("name").focus(), []);
        return null;
      }
      await pressedFrom("key");
      const page = (
        <>
          {form(Drawn, { disabled: true })}
          <Page />
        </>
      );
      expect(await savedWith(page)).toEqual(["name"]);
    });
    it("loses it without having been loading, for whoever waits by disabled to see", async () => {
      await draw(form(Drawn, {}));
      field("key").focus();
      button("Save").focus();
      expect(await saved()).toEqual([]);
      expect(lostFocus()).toHaveLength(1);
    });
    it("leaves it, on a touch screen, where a field that has it opens the keyboard", async () => {
      vi.spyOn(window, "matchMedia").mockImplementation((query) => {
        expect(query).toBe("(hover: none)");
        return Object.assign(new EventTarget(), { matches: true }) as MediaQueryList;
      });
      await pressedFrom("key");
      expect(await saved()).toEqual([]);
      expect(document.activeElement).toBe(button("Save"));
    });
  });
});
