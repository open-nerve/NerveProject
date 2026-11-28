/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { reaction } from "mobx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModuleFilterStore } from "@/store/planning/module_filter.store";

// A modules list's favorites filter (M7/P7 spec 2.6, R17): whether the list shows the caller's favorites alone, kept by
// the project's id and the list for the session, apart from the filters of the module's own fields; clearing the
// list's filters clears it too. Whether a list is filtered, which the page, its header and the applied filters show,
// is one answer of the store's (isFiltered, re-98 I3): by its fields' filters, or by its favorites. Like the other
// filters, it never reaches the browser's storage.

const WEB = "p-web";
const OPS = "p-ops";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ModuleFilterStore, the favorites filter", () => {
  it("keeps it by the project and the list, off until set, apart from the filters of the fields", () => {
    const store = new ModuleFilterStore();
    expect(store.getFavoritesOnly(WEB, "default")).toBe(false);
    store.setFavoritesOnly(WEB, "default", true);
    expect(store.getFavoritesOnly(WEB, "default")).toBe(true);
    expect(store.getFavoritesOnly(WEB, "archived")).toBe(false);
    expect(store.getFavoritesOnly(OPS, "default")).toBe(false);
    expect(store.getFilters(WEB, "default")).toEqual({});
    store.updateFilters(WEB, "default", { status: ["planned"] });
    expect(store.getFavoritesOnly(WEB, "default")).toBe(true);
    store.setFavoritesOnly(WEB, "default", false);
    expect(store.getFavoritesOnly(WEB, "default")).toBe(false);
    expect(store.getFilters(WEB, "default")).toEqual({ status: ["planned"] });
  });

  it("clears it with the list's filters, leaving the search and the other project's", () => {
    const store = new ModuleFilterStore();
    store.setFavoritesOnly(WEB, "default", true);
    store.setFavoritesOnly(OPS, "default", true);
    store.updateFilters(WEB, "default", { lead: ["u-ann"] });
    store.updateSearchQuery(WEB, "default", "auth");
    store.clearAllFilters(WEB, "default");
    expect(store.getFavoritesOnly(WEB, "default")).toBe(false);
    expect(store.getFilters(WEB, "default")).toEqual({});
    expect(store.getSearchQuery(WEB, "default")).toBe("auth");
    expect(store.getFavoritesOnly(OPS, "default")).toBe(true);
  });

  it("tells a list filtered by its fields' filters or by its favorites, the search being no filter", () => {
    const store = new ModuleFilterStore();
    store.updateSearchQuery(WEB, "default", "auth");
    expect(store.isFiltered(WEB, "default")).toBe(false);
    store.setFavoritesOnly(WEB, "default", true);
    expect(store.isFiltered(WEB, "default")).toBe(true);
    expect([store.isFiltered(WEB, "archived"), store.isFiltered(OPS, "default")]).toEqual([false, false]);
    store.setFavoritesOnly(WEB, "default", false);
    expect(store.isFiltered(WEB, "default")).toBe(false);
    store.updateFilters(WEB, "default", { members: ["u-bo"] });
    expect(store.isFiltered(WEB, "default")).toBe(true);
    store.updateFilters(WEB, "default", { members: [] });
    expect(store.isFiltered(WEB, "default")).toBe(false);
  });

  it("shows an observer of a project's list each change of it", () => {
    const store = new ModuleFilterStore();
    const seen: unknown[] = [];
    const stop = reaction(
      () => [store.getFavoritesOnly(WEB, "default"), store.isFiltered(WEB, "default")],
      (shown) => seen.push(shown)
    );
    store.setFavoritesOnly(OPS, "default", true);
    store.setFavoritesOnly(WEB, "default", true);
    store.clearAllFilters(WEB, "default");
    stop();
    expect(seen).toEqual([
      [true, true],
      [false, false],
    ]);
  });

  it("keeps it in the session alone: the browser's storage is neither read nor written", () => {
    const touched: string[] = [];
    const storage: Storage = {
      length: 0,
      key: (index) => {
        touched.push(`key ${index}`);
        return null;
      },
      getItem: (key) => {
        touched.push(`get ${key}`);
        return null;
      },
      setItem: (key) => {
        touched.push(`set ${key}`);
      },
      removeItem: (key) => {
        touched.push(`remove ${key}`);
      },
      clear: () => {
        touched.push("clear");
      },
    };
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("sessionStorage", storage);
    vi.stubGlobal("window", { localStorage: storage, sessionStorage: storage });
    const store = new ModuleFilterStore();
    store.setFavoritesOnly(WEB, "default", true);
    expect(store.getFavoritesOnly(WEB, "default")).toBe(true);
    store.clearAllFilters(WEB, "default");
    expect(store.isFiltered(WEB, "default")).toBe(false);
    expect(touched).toEqual([]);
  });
});
