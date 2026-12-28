import assert from "node:assert/strict";
import test from "node:test";
import { unsaid } from "./import-rules.mjs";

const RULE = "no-restricted-imports";
const exempt = (specifier) => `// oxlint-disable-next-line ${RULE} -- why\nimport { Menu } from "${specifier}";`;
/** A text, and what is said of it: the module of each exception, and of each import("…") that is refused. */
const SAMPLES = [
  [exempt("@headlessui/react"), ["exception @headlessui/react"]],
  [`// eslint-disable-next-line ${RULE}\nimport {\n  A,\n} from 'swr';`, ["exception swr"]],
  [`// oxlint-disable-next-line no-console, eslint/${RULE} -- why\nexport * from "swr";`, ["exception swr"]],
  [`/* oxlint-disable ${RULE} */\nimport useSWR from "swr";`, ["exception of the whole file"]],
  ["/* oxlint-disable */", ["exception of the whole file"]],
  ["// oxlint-disable-next-line\nimport useSWR from 'swr';", ["exception swr"]],
  [`import useSWR from "swr"; // oxlint-disable-line ${RULE}`, ["exception of the whole file"]],
  ["// oxlint-disable-next-line no-console -- why\nconsole.log(1);", []],
  ["/* oxlint-disable no-await-in-loop -- in turn */", []],
  ['const ui = await import("@headlessui/react");', ["import @headlessui/react"]],
  ["lazy(() => import(\n  '@makeplane/propel/components/button'\n))", ["import @makeplane/propel/components/button"]],
  ['import("@makeplane/propel")', ["import @makeplane/propel"]],
  ['import("@/lib/fake-session-swr")', ["import @/lib/fake-session-swr"]],
  ['import("@makeplane/propel/components/tooltip")', []],
  ['import("@/layouts/wrappers/store-wrapper")', []],
  ['type Menu = import("@headlessui/react").MenuProps;', []],
  ['type Headless = typeof import("@headlessui/react");', []],
];

for (const [text, want] of SAMPLES)
  test(text, () =>
    assert.deepEqual(
      Array.from(unsaid(text), ({ said }) => said),
      want
    )
  );
