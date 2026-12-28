import { expect, test } from "@playwright/test";
import { watchForFaults } from "../fixtures/document-faults";

// What the look at every page of the stories finds, and what it leaves: each document here is a page of one body.

/** A row as the app draws one: a link of its name alone, whose layer its first positioned ancestor bounds. */
const row = (between: string, control: string) => `
  <div data-linked-row style="position: relative">
    <div style="${between}"><a data-row-link href="/x">Name</a></div>
    <div><button style="${control}">Options</button></div>
  </div>`;
const over = "position: relative";

for (const { what, body, faults } of [
  { what: "an id twice", body: '<p id="a"></p><p id="a"></p>', faults: ["two elements of the id a on /"] },
  { what: "an icon's parts twice", body: '<svg><g id="a" /></svg><svg><g id="a" /></svg>', faults: [] },
  {
    what: "a button in a link",
    body: '<a href="/x">Name <button>Options</button></a>',
    faults: ['button "Options" inside a "Name Options" on /'],
  },
  {
    what: "a field in what is a button by its role",
    body: '<div role="button">Pick <input aria-label="Search" /></div>',
    faults: ['input "Search" inside div[role=button] "Pick" on /'],
  },
  { what: "what only scripts focus in a link", body: '<a href="/x"><div tabindex="-1">Chart</div></a>', faults: [] },
  { what: "a row", body: row("", over), faults: [] },
  {
    what: "a row whose link's layer ends short of it",
    body: row(over, over),
    faults: ['the layer of a "Name" is not its row\'s on /'],
  },
  {
    what: "a row whose control lies under the layer",
    body: row("", ""),
    faults: ['button "Options" lies under a "Name" on /'],
  },
  {
    what: "a control over the layer by its place, but before the link",
    body: `<div data-linked-row style="${over}"><button style="${over}">Open</button><a data-row-link href="/x">Name</a></div>`,
    faults: ['button "Open" lies under a "Name" on /'],
  },
])
  test(`the watch for a document's faults: ${what}`, async ({ page, context }) => {
    const found = await watchForFaults(context);
    await page.route("http://faults.test/", (route) => route.fulfill({ contentType: "text/html", body }));
    await page.goto("http://faults.test/");
    expect(await found()).toEqual(faults);
  });
