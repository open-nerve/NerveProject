// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Controller, useForm } from "react-hook-form";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { heldChange, type HeldChange } from "@/lib/auth/fake-tab";
import { refusal } from "@/lib/fake-refusal";
import { toasts } from "@/lib/fake-toast";
import { useRefusedFocus } from "@/lib/refused-focus";
import { WebhookUrlField, useWebhookRefusal, useWebhookUrlRule } from "./url-field";

// A webhook's URL field as its forms hold it (M8 P4 spec 2.4, M3 closeout §1): one rule, the page's (a URL left blank
// is none), the rest nerve's, whose refusals of it show under it too; never the browser's own (a text field, typed as
// a URL for the keyboard alone). The form is the dialogs' way of holding it: react-hook-form, the field's rule, nerve's
// refusals under it (useWebhookRefusal), the field refused taking the focus; nerve settles what it sends when the test
// says.

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));

const send = vi.fn();
let sent: HeldChange<void>;
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  toasts.length = 0;
  sent = heldChange<void>();
  send.mockReset().mockImplementation(() => sent.sent);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

/** A form of a webhook with the URL field alone, as a dialog holds it. */
function Form() {
  const rule = useWebhookUrlRule();
  const showRefusal = useWebhookRefusal();
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, submitCount },
  } = useForm({ defaultValues: { url: "" }, shouldFocusError: false });
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);
  const submit = async ({ url }: { url: string }) => {
    try {
      await send(url);
    } catch (error) {
      showRefusal(error, (field, message) => setError(field, { type: "server", message }));
    }
  };
  return (
    <form ref={formRef} onSubmit={(event) => void handleSubmit(submit)(event)}>
      <Controller
        control={control}
        name="url"
        rules={rule}
        render={({ field: { value, onChange } }) => (
          <WebhookUrlField value={value} onChange={onChange} error={errors.url?.message} />
        )}
      />
      <button type="submit">save</button>
      <button type="button">elsewhere</button>
    </form>
  );
}

const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
const input = () => host.querySelector("input")!;
const form = () => host.querySelector("form")!;
const elsewhere = () => [...host.querySelectorAll("button")].find((button) => button.textContent === "elsewhere")!;
/** The texts that describe the field: its explanation, and the message under it while one shows. */
const described = () =>
  (input().getAttribute("aria-describedby")?.split(/\s+/) ?? []).map((id) => document.getElementById(id)?.textContent);
const invalid = () => input().getAttribute("aria-invalid") === "true";
/** How often the page says message. */
const said = (message: string) => (host.textContent ?? "").split(message).length - 1;
async function opened() {
  await act(async () => root.render(<Form />));
  await settle();
}
async function fill(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/** Enter in the field: the form's submission, which checks the browser's constraints of its fields first. */
async function enter() {
  await act(async () => form().requestSubmit());
  await settle();
}
/** Tab out of the field, to the next control. */
async function tab() {
  await act(async () => {
    input().focus();
    elsewhere().focus();
  });
  await settle();
}

it("has none of the browser's constraints: a text field, a URL keyboard alone, neither required nor patterned", async () => {
  await opened();
  expect(input().type).toBe("text");
  expect(input().getAttribute("inputmode")).toBe("url");
  expect(input().getAttribute("autocomplete")).toBe("off");
  expect([input().hasAttribute("required"), input().hasAttribute("pattern")]).toEqual([false, false]);
  await fill("127.0.0.1:9/hook");
  expect(input().validity.valid).toBe(true);
});

it("explains under it what nerve takes, as far as the page may say it (form.url_hint): the field's one description", async () => {
  await opened();
  expect(described()).toEqual(["workspace_settings.settings.webhooks.form.url_hint"]);
});

it("says the page's one rule of a URL left blank under it, at Enter only: invalid and described exactly while it shows", async () => {
  await opened();
  expect([invalid(), said("workspace_settings.settings.webhooks.modal.error")]).toEqual([false, 0]);
  await fill("   ");
  await tab();
  expect([invalid(), said("workspace_settings.settings.webhooks.modal.error")]).toEqual([false, 0]);
  await enter();
  expect(send).not.toHaveBeenCalled();
  expect([invalid(), said("workspace_settings.settings.webhooks.modal.error")]).toEqual([true, 1]);
  expect(described()).toContain("workspace_settings.settings.webhooks.modal.error");
  expect(document.activeElement).toBe(input());
  // typed, the rule holds again: the message goes, and with it the field's invalid state
  await fill("http://127.0.0.1:9/hook");
  await settle();
  expect([invalid(), said("workspace_settings.settings.webhooks.modal.error")]).toEqual([false, 0]);
  expect(described()).not.toContain("workspace_settings.settings.webhooks.modal.error");
});

it("sends a URL without a scheme as typed at Enter: nerve refuses it, not the browser, and says so under the field", async () => {
  await opened();
  await fill("127.0.0.1:9/hook");
  await act(async () => elsewhere().focus());
  await enter();
  expect(send.mock.calls).toEqual([["127.0.0.1:9/hook"]]);
  await act(async () => sent.refuse(refusal(422, "webhook.url_not_allowed")));
  await settle();
  expect([invalid(), said("errors.webhook_url_not_allowed")]).toEqual([true, 1]);
  expect(document.activeElement).toBe(input());
  expect(toasts).toEqual([]);
});

it.each([
  ["a URL nerve does not post to", refusal(422, "webhook.url_not_allowed"), "errors.webhook_url_not_allowed"],
  ["a host name that resolves to nothing", refusal(422, "webhook.url_unresolvable"), "errors.webhook_url_unresolvable"],
  ["the URL of another webhook of the workspace", refusal(409, "webhook.url_taken"), "errors.webhook_url_taken"],
  [
    "a URL left blank",
    refusal(422, "validation_failed", [{ field: "url", code: "required" }]),
    "errors.field.required",
  ],
  ["a URL too long", refusal(422, "validation_failed", [{ field: "url", code: "too_long" }]), "errors.field.too_long"],
])("says nerve's refusal of %s under the field, which takes the focus", async (_, error, why) => {
  await opened();
  await fill("http://127.0.0.1:9/hook");
  await act(async () => elsewhere().focus());
  await enter();
  await act(async () => sent.refuse(error));
  await settle();
  expect(invalid()).toBe(true);
  expect(described()).toContain(why);
  expect(document.activeElement).toBe(input());
  expect(toasts).toEqual([]);
  expect(input().value).toBe("http://127.0.0.1:9/hook");
});

it("says another refusal in a toast, the field as it was", async () => {
  await opened();
  await fill("http://127.0.0.1:9/hook");
  await enter();
  await act(async () => sent.refuse(refusal(409, "webhook.limit_reached")));
  await settle();
  expect(invalid()).toBe(false);
  expect(toasts).toEqual([{ type: "error", title: "toast.error", message: "errors.webhook_limit_reached" }]);
  expect(input().value).toBe("http://127.0.0.1:9/hook");
});
