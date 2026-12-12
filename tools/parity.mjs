// Parity check (K17, M8 design §2 and §12 "P6 的分母与机械检查"; M8 P6 spec §2.5): each story number of K17's
// denominator, the tables of the M2–M8 designs' "## 2. 用户故事", has a page version and an API version (story titles
// in e2e/stories labelled "(page…)" and "(API…)"), or exactly one reason in tools/parity.json; each pair P6 makes
// ("pairs") has its versions in two files that both call the one assertion function it names. The pairs made before
// P6 are not checked for a shared assertion (M8 design §12's P6). Rules 1–3 (the samples, the denominator, the titles)
// are tools/parity-read.mjs's; this file holds:
// 4. every number in a title is in the denominator or in "outside": S and C numbers only, each with a title and not in
//    the denominator, with a class when it has one kind of version and none otherwise;
// 5. every number of the denominator has both versions or exactly one reason, and a reason is in the denominator; its
//    "lacks" is what it lacks; ui has a page version and no API version, command and task no page version; closeout
//    is exactly G20, H21, K17 and K19 and crosscut exactly H19 (owner 2026-12-12, M8 design §15 J); an "until" has
//    expired once it is no later than tools/keywords.json's "phase" (tools/phase.mjs, as the keyword guard's);
// 6. every pair is in the denominator with both versions, and an API version's file and a page version's file, two
//    files, both import its function as a value from e2e/fixtures/assert/<module> and use it;
// 7. the registry is tidy: a number at most once in it, known keys only, a "why" and a "source" not empty, an
//    "assert" of "<module>:<name>", a "class" the name of one of the five and an "until" a phase (strings both), a
//    reason with a class or an "until".
// Rules 4–7 are one function (judge), first checked against its own samples (JUDGED in tools/parity-samples.mjs) as
// the reading is against SAMPLES (M8 P6 whole-branch review M4).
// usage: node tools/parity.mjs   (from anywhere)
import fs from "node:fs";
import path from "node:path";
import { misreadSamples, readDesigns, readSpecs } from "./parity-read.mjs";
import { JUDGED } from "./parity-samples.mjs";
import { PHASE_RE, comparePhase, parsePhase } from "./phase.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const REGISTRY = "tools/parity.json";
const KEYS = {
  pairs: ["id", "assert"],
  reasons: ["id", "class", "lacks", "until", "why"],
  outside: ["id", "class", "source", "why"],
};
const SECTIONS = Object.keys(KEYS);
const CLASSES = { command: "命令行", task: "任务", ui: "纯界面", closeout: "收尾与发布", crosscut: "横切" };
// the owner's two closed classes (2026-12-12): exactly these numbers, both ways
const CLOSED = { closeout: ["G20", "H21", "K17", "K19"], crosscut: ["H19"] };
const KINDS = ["API", "page"];
const listed = (kinds) => kinds.join(" and ") || "no";

function fail(message) {
  console.error(`parity: ${message}`);
  process.exit(1);
}

const misread = misreadSamples();
if (misread.length > 0) fail(`reads its samples wrongly:\n${misread.join("\n")}`);
const misjudged = misjudgedSamples();
if (misjudged.length > 0) fail(`judges its samples wrongly:\n${misjudged.join("\n")}`);

let registered;
let treePhase;
try {
  registered = JSON.parse(fs.readFileSync(path.join(ROOT, REGISTRY), "utf8"));
  ({ phase: treePhase } = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/keywords.json"), "utf8")));
} catch (error) {
  fail(`cannot read ${REGISTRY} or tools/keywords.json: ${error.message}`);
}
if (!PHASE_RE.test(treePhase ?? "")) fail(`tools/keywords.json needs a "phase" such as "M8/P6"`);
const shape = Object.keys(registered ?? {})
  .toSorted()
  .join();
if (shape !== SECTIONS.toSorted().join() || !SECTIONS.every((section) => Array.isArray(registered[section]))) {
  fail(`${REGISTRY} needs exactly the arrays ${SECTIONS.join(", ")}`);
}
for (const section of SECTIONS) {
  const entry = registered[section].find((e) => typeof e?.id !== "string" || !/^[A-Z]\d+$/.test(e.id));
  if (entry !== undefined) fail(`${REGISTRY}: an entry of ${section} without a story number: ${JSON.stringify(entry)}`);
}

// Rules 4–7: the problems of a registry, given the designs' numbers (readDesigns' ids), the story titles and the
// imports (readSpecs' titles and uses) and the phase; and the numbers that have both versions. A pure function, so
// that its samples (JUDGED) pin it (M8 P6 whole-branch review M4).
function judge(registry, designs, specs, phase) {
  const problems = [];

  // rule 7
  const placed = new Map();
  for (const section of SECTIONS) {
    for (const entry of registry[section]) {
      const { id } = entry;
      if (placed.has(id)) problems.push(`${id} is in ${REGISTRY} twice (${placed.get(id)}, ${section}): once at most`);
      placed.set(id, section);
      const unknown = Object.keys(entry).filter((key) => !KEYS[section].includes(key));
      if (unknown.length > 0) problems.push(`${id}: an entry of ${section} takes no ${unknown.join(", ")}`);
      for (const key of { pairs: [], reasons: ["why"], outside: ["source", "why"] }[section]) {
        if (typeof entry[key] !== "string" || entry[key].trim() === "") problems.push(`${id}: its ${key} is empty`);
      }
      // a value that names something is a string, and a class an own key of CLASSES (M8 P6 whole-branch review I3)
      if (
        section === "pairs" &&
        !(typeof entry.assert === "string" && /^[a-z][\w-]*:[A-Za-z_$][\w$]*$/.test(entry.assert))
      ) {
        problems.push(`${id}: its assert is not "<module>:<name>" (a function of e2e/fixtures/assert/<module>)`);
      }
      if ("class" in entry && !(typeof entry.class === "string" && Object.hasOwn(CLASSES, entry.class))) {
        problems.push(`${id}: its class is none of ${Object.keys(CLASSES).join(", ")}`);
      }
      if (section !== "reasons") continue;
      const { lacks = [], until } = entry;
      if (
        !Array.isArray(lacks) ||
        lacks.length === 0 ||
        new Set(lacks).size !== lacks.length ||
        !lacks.every((k) => KINDS.includes(k))
      ) {
        problems.push(`${id}: its lacks is not a list of "API" and "page"`);
      }
      if (until !== undefined && !(typeof until === "string" && PHASE_RE.test(until))) {
        problems.push(`${id}: its until is not a phase such as "M8/P7"`);
      }
      if (!("class" in entry) && until === undefined) problems.push(`${id}: a reason needs a class or an until`);
    }
  }

  const titled = new Set();
  const versions = new Map();
  for (const { file, ids, kind } of specs.titles) {
    for (const id of ids) {
      titled.add(id);
      if (!versions.has(id)) versions.set(id, { API: new Set(), page: new Set() });
      if (file.startsWith("e2e/stories/") && kind !== "other") versions.get(id)[kind].add(file);
    }
  }
  const lacking = (id) => KINDS.filter((kind) => !versions.get(id)?.[kind].size);
  const both = new Set([...designs.ids.keys()].filter((id) => lacking(id).length === 0));
  const fits = ({ id, class: kind }) => {
    const lacks = lacking(id);
    if (kind === "ui" && (lacks.includes("page") || !lacks.includes("API"))) {
      problems.push(`${id} is ui, which needs a page version and no API version; it lacks ${listed(lacks)} versions`);
    }
    if ((kind === "command" || kind === "task") && !lacks.includes("page")) {
      problems.push(`${id} is ${kind}, which needs no page version; it has one`);
    }
  };

  // rule 4
  for (const id of titled) {
    if (!designs.ids.has(id) && !registry.outside.some((entry) => entry.id === id)) {
      problems.push(`${id} has a story title but is in no design's §2 table and not in "outside" of ${REGISTRY}`);
    }
  }
  for (const entry of registry.outside) {
    const { id } = entry;
    if (!/^[SC]\d+$/.test(id)) problems.push(`${id} is in "outside", which takes S and C numbers only`);
    if (!titled.has(id)) problems.push(`${id} is in "outside" but has no story title`);
    if (designs.ids.has(id)) problems.push(`${id} is in "outside" but in a design's §2 table`);
    const one = lacking(id).length === 1;
    if (one && "class" in entry) fits(entry);
    else if (one) problems.push(`${id} in "outside" lacks ${listed(lacking(id))} versions only and has no class`);
    else if ("class" in entry) {
      problems.push(
        `${id} in "outside" lacks ${listed(lacking(id))} versions: no class (only one kind of version takes one)`
      );
    }
  }

  // rule 5
  const reasons = new Map(registry.reasons.map((entry) => [entry.id, entry]));
  const current = parsePhase(phase);
  for (const id of designs.ids.keys()) {
    if (both.has(id) && reasons.has(id)) problems.push(`${id} has both versions: its reason is stale; delete it`);
    if (!both.has(id) && !reasons.has(id)) {
      problems.push(`${id} lacks ${listed(lacking(id))} versions and has no reason in ${REGISTRY}`);
    }
  }
  for (const entry of registry.reasons) {
    const { id, until } = entry;
    if (!designs.ids.has(id)) {
      problems.push(`${id} has a reason but is in no design's §2 table`);
      continue;
    }
    const lacks = lacking(id);
    if (lacks.length > 0 && String([entry.lacks].flat().toSorted()) !== String(lacks)) {
      problems.push(`${id}: its lacks is ${JSON.stringify(entry.lacks)}, but it lacks ${JSON.stringify(lacks)}`);
    }
    if ("class" in entry) fits(entry);
    if (typeof until === "string" && PHASE_RE.test(until) && comparePhase(parsePhase(until), current) <= 0) {
      problems.push(`${id}: its reason is until ${until}, no later than the phase ${phase}: it has expired`);
    }
  }
  for (const [kind, ids] of Object.entries(CLOSED)) {
    for (const entry of [...registry.reasons, ...registry.outside]) {
      if (entry.class === kind && !ids.includes(entry.id)) {
        problems.push(`${entry.id} is ${kind}, a closed class only ${ids.join(", ")} may take (owner 2026-12-12)`);
      }
    }
    for (const id of ids.filter((closed) => reasons.get(closed)?.class !== kind)) {
      problems.push(`${id} is not ${kind}, a closed class it takes (owner 2026-12-12)`);
    }
  }

  // rule 6
  for (const { id, assert } of registry.pairs) {
    if (!both.has(id)) {
      problems.push(
        `${id} is in "pairs" but ${designs.ids.has(id) ? `lacks ${listed(lacking(id))} versions` : "in no design's §2 table"}`
      );
      continue;
    }
    const [module, name] = String(assert).split(":");
    const users = KINDS.map((kind) => [...versions.get(id)[kind]].filter((file) => specs.uses.get(file)?.has(assert)));
    for (const kind of KINDS.filter((_, n) => users[n].length === 0)) {
      problems.push(
        `${id}: no ${kind} version's file imports ${name} from e2e/fixtures/assert/${module} as a value and uses it`
      );
    }
    const [api, page] = users;
    if (api.length > 0 && page.length > 0 && !api.some((a) => page.some((p) => p !== a))) {
      problems.push(
        `${id}: its API and page versions that use ${assert} are in one file, ${api[0]}; a pair's are in two (M8 P6 spec R7)`
      );
    }
  }
  return { problems, both };
}

// Rules 4–7 on JUDGED: each change to its world whose problems differ from the ones it must give, and the clean world.
function misjudgedSamples() {
  const wrong = [];
  for (const [name, change, want] of [["the clean world", () => {}, []], ...JUDGED.cases]) {
    const world = structuredClone(JUDGED.world);
    change(world);
    const designs = { ids: new Map(world.designs.map((id, n) => [id, `sample:${n + 1}`])) };
    const titles = world.titles.map(([file, id, kind]) => ({ file, ids: [id], kind }));
    const uses = new Map(Object.entries(world.uses).map(([file, names]) => [file, new Set(names)]));
    const got = judge(world.registry, designs, { titles, uses }, world.phase).problems.toSorted();
    if (JSON.stringify(got) !== JSON.stringify(want.toSorted())) {
      wrong.push(`${name}: ${JSON.stringify(got)}, want ${JSON.stringify(want.toSorted())}`);
    }
  }
  return wrong;
}

const designs = readDesigns(ROOT);
const specs = readSpecs(ROOT);
const { problems, both } = judge(registered, designs, specs, treePhase);
problems.unshift(...designs.problems, ...specs.problems);
if (problems.length > 0) {
  console.error(problems.join("\n"));
  fail(
    `${problems.length} problem${problems.length === 1 ? "" : "s"} (M8 P6 spec §2.5; the reasons are in ${REGISTRY}).`
  );
}
const perDesign = [...designs.perDesign].map(([m, n]) => `${m} ${n}`).join("、");
const perClass = Object.entries(CLASSES).map(
  ([kind, name]) => `${name} ${registered.reasons.filter((e) => e.class === kind).length}`
);
const due = new Map();
for (const { id, until } of registered.reasons) if (until) due.set(until, [...(due.get(until) ?? []), id]);
const dues = [...due].map(([until, ids]) => `${until} ${ids.length}（${ids.join(" ")}）`).join("；") || "没有";
console.log(`parity: 分母 ${designs.ids.size}（${perDesign}），表外 ${registered.outside.length}（登记来处、不计）。`);
console.log(
  `parity: 两版 ${both.size}；本段的对 ${registered.pairs.length} 个，两版的文件都导入并用到点名的断言；P6 之前已成对的 ${both.size - registered.pairs.length} 个不核（M8 设计 §12 的 P6）。`
);
console.log(`parity: 理由 ${registered.reasons.length}：${perClass.join("、")}；带 until 的：${dues}。`);
