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
/** A menu as the app draws one, whose lines do not break: two items, each as wide as it. */
const menu = (item: string) => `
  <div role="menu" style="width: 200px; overflow: auto; white-space: nowrap">${["Copy link", "Settings"]
    .map((name) => `<button role="menuitem" style="width: 100%; ${item}">${name}</button>`)
    .join("")}</div>`;
/** A panel as Popper places one by the window, fixed, in a sidebar of style that stands under the top bar. */
const placed = (style: string) => `
  <div style="position: absolute; top: 41px; left: 9px; ${style}">
    <div data-popper-placement="bottom" style="position: fixed; inset: 0 auto auto 0; transform: translate(90px, 60px)">Panel</div>
  </div>`;
/** A panel as Popper and Floating UI place one: drawn at the window's corner, then moved, its transition of what. */
const moved = (what: string, style = "position: absolute", by = "transform = 'translate(90px, 60px)'") => `
  <div id="panel" style="${style}; left: 0; top: 0; scale: 0.75; transition: ${what} 60s">Panel</div>
  <script>
    panel.getBoundingClientRect();
    panel.style.${by};
    panel.style.scale = "1";
    panel.style.opacity = "0.5";
  </script>`;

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
  {
    what: "a button that shows as its row is pointed at alone",
    body: '<div class="md:opacity-0 md:group-hover/row:opacity-100"><button>Add</button></div>',
    faults: ['button "Add" shows to the pointer alone on /'],
  },
  ...["focus-within:opacity-100", "group-focus-within/row:opacity-100", "group-has-data-focus:opacity-100"].map(
    (name) => ({
      what: `a button that shows as its row is pointed at, and to the keyboard by ${name}`,
      body: `<div class="opacity-0 group-hover:opacity-100 ${name}"><button>Add</button></div>`,
      faults: [],
    })
  ),
  {
    what: "a button that is out of sight unless its row is pointed at",
    body: '<button class="not-group-hover:sr-only focus-visible:outline-1">Clear</button>',
    faults: ['button "Clear" shows to the pointer alone on /'],
  },
  {
    what: "a hidden button, which its own focus cannot show",
    body: '<button class="hidden group-hover:flex focus-visible:flex">Clear</button>',
    faults: ['button "Clear" shows to the pointer alone on /'],
  },
  {
    what: "a button out of sight, not hidden, until it is pointed at or has the focus",
    body: '<button class="sr-only group-hover:not-sr-only focus-visible:not-sr-only">More</button><button class="not-group-hover:not-focus-visible:sr-only">Clear</button>',
    faults: [],
  },
  {
    what: "a button in sight, that its row being pointed at only dims",
    body: '<button class="group-hover:opacity-80">Open</button>',
    faults: [],
  },
  {
    what: "a grip and an arrow, which are the pointer's alone",
    body: '<span class="hidden group-hover:flex"><button tabindex="-1">Drag</button></span><button>State <svg class="hidden group-hover:inline" /></button>',
    faults: [],
  },
  {
    what: "a menu whose items stand side by side",
    body: menu(""),
    faults: [
      'button[role=menuitem] "Settings" reaches out of its menu on /',
      'div[role=menu] "Copy linkSettings" scrolls sideways on /',
    ],
  },
  { what: "a menu whose items stand one under another", body: menu("display: block"), faults: [] },
  { what: "a panel that Popper placed by the window", body: placed("translate: none"), faults: [] },
  {
    what: "a panel that Popper placed by the window, in what is translated by nothing",
    body: placed("translate: 0"),
    faults: ['div "Panel" stands away from its button on /'],
  },
  {
    what: "a panel that slides to where it is placed",
    body: moved("all"),
    faults: ['div "Panel" takes its time to where it is placed on /'],
  },
  {
    what: "a panel that grows, and so does the distance that it is moved by",
    body: moved("scale"),
    faults: ['div "Panel" takes its time to where it is placed on /'],
  },
  { what: "a panel that fades in where it is placed", body: moved("opacity"), faults: [] },
  {
    what: "a panel that grows where it is placed",
    body: moved("scale", "position: absolute", "left = '90px'"),
    faults: [],
  },
  {
    what: "the bar over a selection, which goes with it",
    body: moved("transform").replace("<div", "<div data-tippy-root"),
    faults: [],
  },
  { what: "a bar that a transform moves where it stands", body: moved("transform", "color: red"), faults: [] },
])
  test(`the watch for a document's faults: ${what}`, async ({ page, context }) => {
    const found = await watchForFaults(context);
    await page.route("http://faults.test/", (route) => route.fulfill({ contentType: "text/html", body }));
    await page.goto("http://faults.test/");
    // it takes three looks to find a panel away from its button
    await found();
    await found();
    expect(await found()).toEqual(faults);
  });
