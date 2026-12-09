/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useEffect, useRef } from "react";
import rapidoc from "rapidoc";
import type { RapiDocAttributes } from "rapidoc";

// The API document, shown by RapiDoc (M8 P3b T3's ruling: rapidoc 15.0.0, a web component), which the docs page loads
// in a chunk of its own. Read mode, every operation on one page; the navigation lists paths, so that a webhooks: item
// shows by its name (read mode draws only a webhook's summary). Switched off: try it and authentication (the page
// sends nothing and asks for no token), choosing a server, loading or downloading a spec, the header and its spec
// address box, keeping authentication, the MCP export, the mock server and writing the address.
const attributes = {
  "render-style": "read",
  "use-path-in-nav-bar": "true",
  "allow-try": "false",
  "allow-authentication": "false",
  "persist-auth": "false",
  "allow-server-selection": "false",
  "allow-spec-url-load": "false",
  "allow-spec-file-load": "false",
  "allow-spec-file-download": "false",
  "show-header": "false",
  mcp: "false",
  "mock-server": "false",
  "update-route": "false",
} satisfies RapiDocAttributes;

/**
 * RapiDoc given the document. Its element, of the class importing rapidoc registers as <rapi-doc>, is made, connected
 * and given the document in an effect, never rendered as JSX: an element React makes in a render it then discards
 * keeps the timer its render-style starts, and that timer (observeExpandedContent, 100 ms) reads the shadow root of an
 * element never connected and throws.
 */
export default function ApiDocument({ spec }: { spec: unknown }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const element = new rapidoc.RapiDoc();
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    element.style.display = "block";
    element.style.height = "100%";
    container.append(element);
    element.loadSpec(spec);
    return () => element.remove();
  }, [spec]);
  return <div ref={host} className="h-full" />;
}
