// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initPromise, setLanguage, translate } from "@nerve/i18n";
import useTimezone from "./use-timezone";

// the texts are the app's own
vi.unmock("@nerve/i18n");

/** The zones nerve lists, each with its places, in its order (its own source). */
const places = [
  ...readFileSync(
    join(import.meta.dirname, "../../../../../server/internal/modules/instance/domain/timezones.go"),
    "utf8"
  ).matchAll(/\{"([^"]+)", "([^"]+)"\}/g),
].map(([, label, value]) => ({ label: label!, value: value!, utc_offset: "UTC+00:00", gmt_offset: "GMT+00:00" }));
vi.mock("@/services/timezone.service", () => ({
  TimezoneService: class {
    list = async () => places;
  },
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let options: ReturnType<typeof useTimezone>["timezones"];
const Probe = () => {
  options = useTimezone().timezones;
  return options.map(({ value, content }) => <p key={value}>{content}</p>);
};
beforeEach(async () => {
  await initPromise;
  host = document.createElement("div");
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  await setLanguage("en");
});
const render = async (language: "en" | "zh-CN") => {
  await setLanguage(language);
  await act(async () => root.render(<Probe />));
  await vi.waitFor(() => expect(options.length).toBeGreaterThan(1));
};

it("names each zone in English by the places nerve gives it, one option for the places that share it", async () => {
  const zones = [...new Set(places.map(({ value }) => value))];
  const said = (zone: string) => places.filter(({ value }) => value === zone).map(({ label }) => label);
  await render("en");
  expect(options.map(({ value }) => value)).toEqual([...zones, "UTC"]);
  expect([...host.children].map((option) => option.textContent)).toEqual([
    ...zones.map((zone) => `UTC+00:00${said(zone).join(", ")}`),
    "UTC",
  ]);
});

it("names each zone in Chinese, found by its places in either language", async () => {
  await render("zh-CN");
  const names = options.slice(0, -1).map(({ value }) => translate(`timezone_places.${value}`));
  expect(names.filter((name) => !/^[\u4e00-\u9fff、（）]+$/.test(name))).toEqual([]);
  expect([...host.children].slice(0, -1).map((option) => option.textContent)).toEqual(
    names.map((name) => `UTC+00:00${name}`)
  );
  const shanghai = options.find(({ value }) => value === "Asia/Shanghai")!;
  expect(shanghai.query).toContain("北京");
  expect(shanghai.query).toContain("Beijing");
});
