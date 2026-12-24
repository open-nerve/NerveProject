/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// The protocols the server lets a stored link have (AllowURLSchemes in the issue module's content policy). It drops a
// link with any other and keeps its text, so the editor makes no such link either. This is also what keeps javascript:,
// data: and the like out of the page.
const WEB_PROTOCOLS = new Set(["http", "https"]);
const LINK_PROTOCOLS = new Set([...WEB_PROTOCOLS, "mailto", "tel"]);

const HOST_WITH_PORT = /^[^\s/?#:]+:\d+(?:[/?#]|$)/;

const NO_ADDRESS = /^(?:\/\/)?#?$/;

// a % that starts no escape
const BAD_ESCAPE = /%(?![\da-f]{2})/i;

// //, the user with its @, the host, whose only escapes are those of other scripts, and the port
const AUTHORITY = /^\/\/(?:[\w.~!$&'()*+,;=:%@-]*@)?(?:\[[^\]]+\]|(?:[^\\^`{|}%:@[\]]|%[89a-f][\da-f])*)(?::\d*)?$/i;

const protocolOf = (address: string): string | undefined => /^[a-z][a-z\d+.-]*(?=:)/i.exec(address)?.[0].toLowerCase();

/**
 * Whether the server keeps a link to this address, by the rules of its URL parser (Go's) and content policy, which are
 * not the browser's. Were this stricter, opening a stored text would lose a link; were it looser, saving would. An
 * address with whitespace or a control character is refused, so none can hide its protocol behind one
 * (GHSA-v2vv-7wq3-8w2j).
 */
export const isStorableHref = (href: string): boolean => {
  const address = href.trim();
  // oxlint-disable-next-line no-control-regex -- the characters are what is refused
  if (NO_ADDRESS.test(address) || /[\u0000-\u0020\u007F]/.test(address)) return false;
  const protocol = protocolOf(address);
  if (protocol && !LINK_PROTOCOLS.has(protocol)) return false;

  const [, beforeQuery, fragment] = /^([^?#]*)(?:\?[^#]*)?(.*)$/su.exec(
    address.slice(protocol ? protocol.length + 1 : 0)
  )!;
  if (BAD_ESCAPE.test(fragment)) return false;
  // mailto:ada@example.com, whose rest the server takes as it is
  if (protocol && !beforeQuery.startsWith("/")) return true;
  if (BAD_ESCAPE.test(beforeQuery)) return false;
  // a relative path's first colon would read as the end of a protocol
  if (!beforeQuery.startsWith("/")) return !beforeQuery.split("/")[0].includes(":");
  const authority = /^\/\/[^/]*/.exec(beforeQuery)?.[0];
  return authority === undefined || AUTHORITY.test(authority);
};

/**
 * The address to link to for what was typed as one, or null when the server would not keep it. What has no protocol gets
 * https://, and so does host:port, whose host reads as a protocol. An address that starts with /, ? or # is relative to
 * the page and stays as it is.
 */
export const toLinkUrl = (typed: string): string | null => {
  const address = typed.trim();
  const protocol = protocolOf(address);
  const known = protocol !== undefined && LINK_PROTOCOLS.has(protocol);
  if (protocol && !known && !HOST_WITH_PORT.test(address)) return null;
  if (/^[/?#]/.test(address) || (known && !WEB_PROTOCOLS.has(protocol)))
    return isStorableHref(address) ? address : null;
  try {
    const { href } = new URL(known ? address : `https://${address}`);
    return isStorableHref(href) ? href : null;
  } catch {
    return null;
  }
};
