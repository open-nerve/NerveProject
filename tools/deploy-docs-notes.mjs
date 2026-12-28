// D4 of tools/deploy-docs.mjs, what opens with a version (README“维护”): the release notes (M8 P7b spec §2.12, re-121
// m11, m13), their reading and their rule, and compose's default image. The Makefile's default VERSION ?= X.Y.Z[-…] (one
// line) names docs/release-notes/vX.Y.Z.md, which must be there (release.yml's version job reads it, and it is the
// release page's text), and the image compose installs by default is ghcr.io/open-nerve/nerve:X.Y.Z: who installs from a
// tag's deploy/compose.yaml gets that tag's version (the releases push no latest).
// Those notes have the seven second-level headings of HEADINGS, each once and in that order: who reads a version's notes
// looks for the same things in each. Their 本版没有运行过的 names each README unrun block (<!-- unrun: <name> -->, D6) as
// a whole word. The notes of versions that are out are held to neither. No notes file holds a relative Markdown link
// (inline, image or reference; a target not starting with http://, https:// or #): it would break on the release page,
// so the notes link under the tag or write the bare path. Code blocks are not read, nor code spans for links. Fatal
// (exit 2 in the tool): VERSION ?= not once, or no version.
import fs from "node:fs";
import path from "node:path";
import { COMPOSE, README, SERVICE, at, outlineOf } from "./deploy-docs-read.mjs";
import { ROOT } from "./repo.mjs";

const MAKEFILE = "Makefile";
const NOTES = "docs/release-notes";
const IMAGE = "ghcr.io/open-nerve/nerve"; // what release.yml pushes
const UNRUN_SECTION = "本版没有运行过的";
const HEADINGS = ["这是什么", "支持的部署", "安装与升级", "备份与恢复", "已知限制", UNRUN_SECTION, "许可证与第三方"];
const DEFAULT = /^VERSION \?=\s*(.*?)\s*$/;
const VERSION = /^(\d+\.\d+\.\d+)(?:[-+]\S*)?$/;
const H2 = /^##(?!#)\s+(.+?)\s*$/;
const LINK = /!?\[[^\]]*\]\(\s*<?([^)\s>]*)|^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)/g;
const ABSOLUTE = /^(?:https?:\/\/|#)/;

/** The repository's paths D4 reads: the Makefile and each release notes file (none while the directory is not there). */
export function notesPaths() {
  const dir = path.join(ROOT, NOTES);
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith(".md")) : [];
  return [MAKEFILE, ...names.toSorted().map((name) => `${NOTES}/${name}`)];
}

/** What D4 takes from files (a Map of path to text): the Makefile's default version and its line, each note's prose. */
export function notesOf(files, fatal) {
  const defaults = (files.get(MAKEFILE) ?? "")
    .split("\n")
    .flatMap((text, k) => (DEFAULT.test(text) ? [{ n: k + 1, value: text.match(DEFAULT)[1] }] : []));
  const [{ n, value } = {}] = defaults;
  if (defaults.length !== 1) fatal.push(`${MAKEFILE}: VERSION ?= occurs ${defaults.length} times, not once`);
  else if (!VERSION.test(value)) fatal.push(`${at(MAKEFILE, n)}: VERSION ?= ${value} is no X.Y.Z, X.Y.Z-… or X.Y.Z+…`);
  const notes = [...files].filter(([file]) => file.startsWith(`${NOTES}/`) && file.endsWith(".md"));
  // each note's lines outside its code blocks (an opening line is not prose)
  const prose = ([file, text]) => [file, outlineOf(text.split("\n")).filter(({ opens }) => !opens)];
  return { version: value, base: value?.match(VERSION)?.[1], line: n, notes: new Map(notes.map(prose)) };
}

// The notes' second-level headings against the seven: each once, none else, the first of each in order.
function headings(found, report) {
  for (const title of HEADINGS) {
    const same = found.filter((heading) => heading.title === title);
    if (same.length === 0) report(0, `has no ## ${title} (a version's notes have seven headings, each once, in order)`);
    for (const { n } of same.slice(1)) report(n, `## ${title} twice`);
  }
  const seen = new Set();
  let last = -1;
  for (const { n, title } of found) {
    const k = HEADINGS.indexOf(title);
    if (k < 0) report(n, `## ${title} is not one of the seven headings of a version's notes`);
    else if (!seen.has(title) && k < last) report(n, `## ${title} comes after ## ${HEADINGS[last]}`);
    else last = Math.max(last, k);
    seen.add(title);
  }
}

// The notes' 本版没有运行过的 against README's unrun blocks: each name in it as a whole word.
function unnamed(prose, found, unrun, report) {
  const k = found.findIndex(({ title }) => title === UNRUN_SECTION);
  if (k < 0) return;
  const [from, to] = [found[k].n, found[k + 1]?.n ?? Infinity];
  const section = prose.filter(({ n }) => from < n && n < to);
  for (const { n, name } of unrun) {
    const word = new RegExp(`(?<![a-z0-9-])${name}(?![a-z0-9-])`);
    if (section.some(({ line }) => word.test(line))) continue;
    report(from, `## ${UNRUN_SECTION} does not name ${name}, README's unrun block (${at(README, n)})`);
  }
}

/**
 * D4: compose installs the default version; its notes are there, with the seven headings and README's unrun names; no
 * note links relatively.
 */
export function d4({ notes: { version, base, line, notes }, outline, compose }) {
  const problems = [];
  const reportIn = (file) => (n, message) => problems.push(`${at(file, n)}: D4 ${message}`);
  const [image, opened] = [compose.services[SERVICE].image, `\${NERVE_IMAGE:-${IMAGE}:${base}}`];
  if (image !== opened) {
    const why = `VERSION ?= ${version} opens ${base}, which this file installs (README“维护”)`;
    reportIn(COMPOSE)(0, `services.${SERVICE}.image is ${image}, not ${opened}: ${why}`);
  }
  const wanted = `${NOTES}/v${base}.md`;
  if (!notes.has(wanted)) {
    reportIn(MAKEFILE)(line, `${wanted} is missing: VERSION ?= ${version} opens ${base}, its notes too (README“维护”)`);
  }
  for (const [file, prose] of notes) {
    for (const { n, line: text } of prose) {
      for (const [, inline, defined] of text.replace(/`[^`]*`/g, "").matchAll(LINK)) {
        const target = inline ?? defined;
        if (ABSOLUTE.test(target)) continue;
        reportIn(file)(
          n,
          `a relative link ${target}: it breaks on the release page; link under the tag or write the path`
        );
      }
    }
  }
  const unrun = outline.flatMap(({ n, unrun: name }) => (name === undefined ? [] : [{ n, name }]));
  const opening = notes.get(wanted);
  if (opening !== undefined) {
    const found = opening.flatMap(({ n, line: text }) => (H2.test(text) ? [{ n, title: text.match(H2)[1] }] : []));
    headings(found, reportIn(wanted));
    unnamed(opening, found, unrun, reportIn(wanted));
  }
  return {
    problems,
    count: `${version}: compose installs ${base}; release notes: ${notes.size} in ${NOTES}, ${unrun.length} unrun names`,
  };
}
