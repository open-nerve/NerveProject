/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import type { Label } from "@nerve/api-client";
import { ProjectCopies } from "@/lib/project-copies";
import { ReconciledByKey } from "@/lib/reconciled";
import { acme, changed, ops, web } from "@/store/fake-project-lists";
import { labelOf, projectOf } from "@/store/project/fake-projects";

// ProjectCopies on its own (M8 P5 spec §2.9, R7): a project's own list and its part of its workspace's catalog, of
// which it shows the one nerve answered last. web and ops are acme's projects the caller is a member of, unarchived;
// gone is one the project store no longer gives.
describe("ProjectCopies", () => {
  it("gives a project's newest list, and each entity held by id from the newest of its project's lists that has it", async () => {
    const gone = projectOf("GONE", acme.id);
    const projects = new ReconciledByKey<Label[]>();
    const workspaces = new ReconciledByKey<Label[]>();
    const copies = new ProjectCopies(projects, workspaces, (id) => [web, ops].find((project) => project.id === id));
    const bug = labelOf(web, "bug", 10000);
    const feature = labelOf(web, "feature", 20000);
    const opsBug = labelOf(ops, "bug", 10000);
    const lost = labelOf(gone, "lost", 10000);
    const renamed = changed(bug, { name: "defect" });

    await projects.fetch(web.id, () => Promise.resolve([bug, feature]));
    // read after web's own list
    await workspaces.fetch(acme.id, () => Promise.resolve([opsBug, renamed, lost]));

    expect([copies.newest(web.id), copies.newest(ops.id), copies.newest(gone.id)]).toEqual([
      [renamed],
      [opsBug],
      undefined,
    ]);
    // feature, in web's own list only, as that list has it; lost, of a project not given, not at all; in the order held
    const byId = copies.byId();
    expect(byId).toEqual({ [opsBug.id]: opsBug, [bug.id]: renamed, [feature.id]: feature });
    expect(Object.keys(byId)).toEqual([opsBug.id, bug.id, feature.id]);
  });
});
