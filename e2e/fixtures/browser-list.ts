/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import path from "node:path";
import type { FullConfig, Reporter, Suite } from "@playwright/test/reporter";
import { privateProject } from "./mcp-privacy";

// --list only. Playwright's JSON reporter omits use.browserName and capture settings.
export default class BrowserList implements Reporter {
  onBegin(config: FullConfig, suite: Suite) {
    const rows = suite.allTests().map((test) => {
      const project = test.parent.project()!;
      const use = project.use;
      const file = path.relative(config.rootDir, test.location.file).split(path.sep).join("/");
      return {
        project: project.name,
        file,
        line: test.location.line,
        story: file + " " + test.titlePath().slice(3).join(" › "),
        browser: use.browserName ?? use.defaultBrowserType ?? "chromium",
        private:
          privateProject(project.name) &&
          use.trace === "off" &&
          use.video === "off" &&
          use.screenshot === "off" &&
          project.outputDir.includes(path.sep + "test-results-mcp" + path.sep),
      };
    });
    console.log(JSON.stringify(rows));
  }
}
