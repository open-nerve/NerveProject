import assert from "node:assert/strict";
import test from "node:test";
import { refusals } from "./web-layers.mjs";

// Files with a line of theirs, and whether the rules refuse it: each way of reading an import and each rule has a sample
// that fails once the tool takes it otherwise. Theirs is an app of one index, INDEXED's.
const INDEXED = new Set(["core/components/cycles"]);
const SAMPLES = {
  hit: [
    ["core/lib/today.ts", 'import { RootStore } from "@/store/root.store";'],
    ["core/lib/today.ts", 'import type { RootStore } from "@/store/root.store";'],
    ["core/lib/auth/token.ts", 'import { useUser } from "../../hooks/store/user";'],
    ["core/services/user.service.ts", 'export * from "@/store/user";'],
    ["core/store/theme.store.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["core/hooks/use-drop.ts", 'import {\n  A,\n  type B,\n} from "@/components/common/drop";'],
    ["core/hooks/store/use-user.ts", 'const page = () => import("@/components/user");'],
    ["core/components/cycles/form.tsx", 'import { filterKey } from "@/store/cycles";'],
    ["core/components/cycles/form.tsx", 'import { UserService } from "@/services/user.service";'],
    ["core/components/cycles/form.tsx", 'import "@/layouts/wrappers/store-wrapper";'],
    ["core/components/common/logo.tsx", 'import { CycleForm } from "../cycles/form";'],
    ["core/components/common/logo.tsx", 'import type { Cycle } from "@/components/cycles/form";'],
    ["core/layouts/wrappers/store-wrapper.tsx", 'import Page from "@/app/page";'],
    ["app/page.tsx", 'import { inIntake } from "@/store/issue";'],
    ["helpers/covers.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["core/lib/today.ts", 'import { rootStore } from "@/lib/../hooks/store/store-context";'],
    ["core/lib/today.ts", "import { useUser } from '@/hooks/store/user';"],
    ["core/lib/today.ts", 'import { feature } from "../../features/feature";'],
    ["core/lib/today.fixture.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["core/newlayer/today.ts", 'import { clone } from "lodash-es";'],
    ["features/feature.ts", 'import { clone } from "lodash-es";'],
    ["core/components/cycles/form.tsx", 'import { type ICycle } from "@/store/cycles";'],
    ["core/components/cycles/form.tsx", 'import { CycleList } from "@/components/cycles";'],
    ["core/components/cycles/modals/delete.tsx", 'import { CycleList } from "../index";'],
  ],
  miss: [
    ["core/lib/today.ts", 'import { apiFor } from "./auth/api-client";'],
    ["core/lib/today.ts", 'import { COVERS } from "@/helpers/covers";'],
    ["core/services/user.service.ts", 'import { unwrap } from "@/lib/api-error";'],
    ["core/store/theme.store.ts", 'import { UserService } from "@/services/user.service";'],
    ["core/hooks/editor/use-images.ts", 'import { useUser } from "../store/user";'],
    ["core/hooks/use-drop.ts", 'import { ALL } from "@/store/drops";'],
    ["core/components/cycles/form.tsx", 'import type { ICycle } from "@/store/cycles";'],
    ["core/components/cycles/form.tsx", 'type Store = import("@/store/cycles").CycleStore;'],
    ["core/components/cycles/form.tsx", 'import { IssueList } from "@/components/issues/list";'],
    ["core/components/cycles/form.tsx", 'import empty from "@/app/assets/empty-state/cycle.svg?url";'],
    ["core/components/cycles/form.tsx", 'import type { CycleProps } from "@/components/cycles";'],
    ["core/components/issues/list.tsx", 'import { CycleList } from "@/components/cycles";'],
    ["core/components/common/logo.tsx", 'import { Button } from "../ui/button";'],
    ["core/components/common/logo.tsx", ' * import { CycleForm } from "../cycles/form";'],
    ["core/layouts/wrappers/store-wrapper.tsx", 'import { Logo } from "@/components/common/logo";'],
    ["app/page.tsx", 'import StoreWrapper from "@/layouts/wrappers/store-wrapper";'],
    ["app/root.tsx", 'import styles from "@/styles/globals.css?url";'],
    ["core/lib/fake-today.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["core/lib/today.test.ts", 'import { useUser } from "@/hooks/store/user";'],
    ["vite.config.ts", 'import { emojibase } from "./emojibase";'],
  ],
};

for (const [file, text] of SAMPLES.hit)
  test(`refuses in ${file}: ${text}`, () => assert.equal(refusals(file, text, INDEXED).length, 1));
for (const [file, text] of SAMPLES.miss)
  test(`takes in ${file}: ${text}`, () => assert.deepEqual(refusals(file, text, INDEXED), []));
