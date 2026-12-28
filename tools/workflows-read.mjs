// What the rules of tools/workflows.mjs and tools/workflows-rb.mjs read of a workflow: its file as data, with the yaml
// package (YAML 1.2: `on` is a key), so that the style, the quoting and the order of the keys do not matter; its jobs
// and their steps; and the rules both have on a step.
import { parseDocument, visit } from "yaml";

export const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** A workflow's text as data. Throws at a duplicate key, an unresolved tag, a YAML alias and what is no mapping. */
export function parse(text) {
  const doc = parseDocument(text);
  const problem = doc.errors[0] ?? doc.warnings[0];
  if (problem) throw new Error(problem.message.split("\n")[0]);
  visit(doc, {
    Alias() {
      throw new Error("it holds a YAML alias");
    },
  });
  const data = doc.toJS();
  if (!isMap(data)) throw new Error("it is not a mapping");
  return data;
}

const byKey = ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0);
// JSON with every mapping's keys sorted: the same value, whatever order it was written in
export const canon = (value) =>
  JSON.stringify(value, (_, x) => (isMap(x) ? Object.fromEntries(Object.entries(x).toSorted(byKey)) : x)) ?? "nothing";
export const same = (a, b) => canon(a) === canon(b);
export const keys = (value) => (isMap(value) ? `{${Object.keys(value).join(", ")}}` : canon(value));
export const list = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);
export const jobsOf = (doc) => Object.entries(isMap(doc.jobs) ? doc.jobs : {}).filter(([, job]) => isMap(job));
export const stepsOf = (job) => list(job.steps).filter(isMap);
export const using = (job, action) =>
  stepsOf(job).filter((s) => typeof s.uses === "string" && s.uses.startsWith(`${action}@`));
// a step's run, line by line, without comment lines
export const runOf = (step) =>
  (typeof step.run === "string" ? step.run.split("\n") : []).filter((l) => !/^\s*#/.test(l));

/** Refuses a step's keys but these: a shell or a timeout of its own changes what its run does, and an if may skip it. */
export function keysOnly(job, step, allowed, flag) {
  const extra = Object.keys(step).filter((key) => !allowed.includes(key));
  if (extra.length === 0) return;
  flag(`${job}: step ${canon(step.name)} may have only the keys ${allowed.join(", ")} (got ${extra.join(", ")})`);
}

/** Where a job has the step that always runs, and runs exactly this; -1 where it has none, which is refused. */
export function stepRunning(script, name, job, flag) {
  const steps = stepsOf(job);
  const at = steps.findIndex((step) => typeof step.run === "string" && step.run.trimEnd() === script);
  if (at < 0) flag(`${name} has no step that runs exactly ${script}`);
  else keysOnly(name, steps[at], ["name", "id", "env", "run"], flag);
  return at;
}
