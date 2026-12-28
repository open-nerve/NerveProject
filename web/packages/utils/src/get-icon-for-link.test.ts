/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { FileArchive, FileSpreadsheet } from "lucide-react";
import { expect, it } from "vitest";
import {
  Chrome,
  CodeOutline,
  DocumentationOutline,
  Figma,
  Github,
  ImageOutline,
  LinkOutline,
  MailOutline,
  VideoOutline,
  X,
} from "@makeplane/propel/icons";
import { getIconForLink } from "./get-icon-for-link";

it.each([
  ["https://github.com/open-nerve", Github, "the site's"],
  ["HTTPS://WWW.GITHUB.COM/open-nerve", Github, "the site's, whatever the case"],
  ["https://x.com/nerve", X, "the site's"],
  ["https://github.com/logo.png", Github, "the site's before the file's"],
  ["https://www.figma.com/file/1", Figma, "the site's"],
  ["https://docs.example.com/guide", DocumentationOutline, "a site of documents"],
  ["https://example.com/a.jpeg", ImageOutline, "the file's"],
  ["https://example.com/a.mp4", VideoOutline, "the file's"],
  ["https://example.com/a.tar.gz", FileArchive, "the file's, by its last extension"],
  ["https://example.com/a.xlsx", FileSpreadsheet, "the file's"],
  ["https://example.com/a.pdf", DocumentationOutline, "the file's"],
  ["https://example.com/a.tsx", CodeOutline, "the file's"],
  ["mailto:ada@example.com", MailOutline, "an address"],
  ["https://example.com/a.pdf/view", Chrome, "any page"],
  ["ftp://example.com/a", LinkOutline, "what is none of these"],
  ["", LinkOutline, "nothing yet"],
])("gives %s its icon", (url, icon, why) => {
  expect(getIconForLink(url), why).toBe(icon);
});
