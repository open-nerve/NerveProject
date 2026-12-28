// The samples of a tool's rules, as the tests of its *.test.mjs (node --test, which make lint-web runs): a small world
// the rules find nothing wrong with, and the same world changed one way at a time, with what they must say of it.
import assert from "node:assert/strict";
import test from "node:test";

/** The text with a part of it replaced. The part must be there exactly once: a sample whose place has moved is not to judge the world as it was. */
export function swapped(text = "", part, by) {
  const count = text.split(part).length - 1;
  assert.equal(count, 1, `${JSON.stringify(part.slice(0, 70))} occurs ${count} times, not once`);
  return text.replace(part, () => by);
}

/** The one element of a list that is so, called what: as with a part of a text, a sample whose place has moved is to fail. */
export function theOne(what, elements, isIt) {
  const found = elements.filter(isIt);
  assert.equal(found.length, 1, `there are ${found.length} of ${what}, not one: a sample changes it`);
  return found[0];
}

/**
 * A test of the world as it is, and one of each sample: [its name, the change to a copy of the world, the problems
 * judge(world) must find]. The problems are all of them, as a list, or how one of them starts, as a string.
 */
export function testSamples({ world, judge, samples }) {
  for (const [name, change, want] of [["the world as it is", () => {}, []], ...samples]) {
    test(name, () => {
      const changed = structuredClone(world);
      change(changed);
      const problems = judge(changed);
      if (Array.isArray(want)) assert.deepEqual(problems.toSorted(), want.toSorted());
      else
        assert.ok(
          problems.some((problem) => problem.startsWith(want)),
          `no "${want}…" in ${JSON.stringify(problems)}`
        );
    });
  }
}
