/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// The protocols the server lets a stored link have (AllowURLSchemes in the issue module's content policy). It drops a
// link with any other and keeps its text, so the editor makes no such link either. This is also what keeps javascript:,
// data: and the like out of the page.
const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

const HOST_WITH_PORT = /^[^\s/?#:]+:\d+(?:[/?#]|$)/;

const parseUrl = (address: string): URL | null => {
  try {
    return new URL(address);
  } catch {
    return null;
  }
};

/**
 * Whether the server keeps a link to this address. One that is no URL by itself is relative to the page, and stays. The
 * URL parser reads the protocol as a browser does, past the tabs, line breaks and control characters that could hide it
 * (GHSA-v2vv-7wq3-8w2j).
 */
export const isStorableHref = (href: string): boolean => {
  const url = parseUrl(href);
  return url === null || LINK_PROTOCOLS.has(url.protocol);
};

/**
 * The address to link to for what was typed as one, or null when there is none the server keeps. What has no protocol
 * gets https://, and so does host:port, whose host the URL parser takes for a protocol.
 */
export const toLinkUrl = (typed: string): string | null => {
  const address = typed.trim();
  const url = parseUrl(address);
  if (url && LINK_PROTOCOLS.has(url.protocol)) return address;
  if (url && !HOST_WITH_PORT.test(address)) return null;
  const withProtocol = `https://${address}`;
  return parseUrl(withProtocol) ? withProtocol : null;
};
