/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * @description Truncates text to specified length and adds ellipsis
 * @param {string} str - String to truncate
 * @param {number} length - Maximum length before truncation
 * @returns {string} Truncated string with ellipsis if needed
 * @example
 * truncateText("This is a long text", 7) // returns "This is..."
 */
export const truncateText = (str: string, length: number) => {
  if (!str || str === "") return "";

  return str.length > length ? `${str.substring(0, length)}...` : str;
};

/**
 * @description Copies full URL (origin + path) to clipboard
 * @param {string} path - URL path to copy
 * @returns {Promise<void>} Promise that resolves when copying is complete
 * @example
 * await copyUrlToClipboard("issues/123") // copies "https://example.com/issues/123"
 */
export const copyUrlToClipboard = async (path: string) => {
  // get origin or default to empty string if not in browser
  const originUrl = typeof window !== "undefined" ? window.location.origin : "";
  // create URL object and ensure proper path formatting
  const url = new URL(path, originUrl);
  await copyTextToClipboard(url.toString());
};

/**
 * @description Formats number count, showing "99+" for numbers over 99
 * @param {number} number - Number to format
 * @returns {string} Formatted number string
 * @example
 * getNumberCount(50) // returns "50"
 * getNumberCount(100) // returns "99+"
 */
export const getNumberCount = (number: number): string => {
  if (number > 99) {
    return "99+";
  }
  return number.toString();
};

/**
 * @description: This function will capitalize the first letter of a string
 * @param str String
 * @returns String
 */
export const capitalizeFirstLetter = (str: string) => str.charAt(0).toUpperCase() + str.slice(1);

// the body of an HTML fragment, as the browser parses it
const parseHTML = (html: string) => new DOMParser().parseFromString(html, "text/html").body;

// Rule P, the one rule of e-mail addresses of the pages and nerve (M8 P5 spec §2.6, R4; M3-08), on the raw input: (1)
// trim ASCII white space from both ends, nothing else; (2) require every character to be printable ASCII, so that an
// internationalised domain comes only in its xn-- form; (3) fold A-Z to a-z, nothing else. nerve's
// ValidEmail(NormalizeEmail(raw)) (server/internal/shared/email.go) is the same rule, and
// api/testdata/email-address.json pins the two to the same answers.

/** The ASCII white space at either end of a value: the space, \t, \n, \v, \f and \r. */
const ASCII_SPACE_AT_ENDS = /^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g;

/**
 * Trims an address as nerve does (rule P's first step): the ASCII white space at either end, nothing else. trim()
 * would take U+00A0 and U+FEFF too, which nerve keeps, and refuses.
 */
export const trimEmail = (email: string): string => email.replace(ASCII_SPACE_AT_ENDS, "");

/** Folds A-Z to a-z and nothing else: toLowerCase() would turn İ (U+0130) and K (U+212A) into ASCII. */
const foldAZ = (value: string): string =>
  value.replace(/[A-Z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32));

// Django 5.2's EmailValidator without its Unicode, as nerve has it. Every class is printable ASCII, so an address that
// matches is printable ASCII: rule P's second step. A domain label is 1-63 letters, digits and hyphens, neither first
// nor last a hyphen; a quoted local part holds printable ASCII, a quote or a backslash escaped, never a space.
const EMAIL_LABEL = String.raw`[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?`;
const EMAIL_LOCAL = /^(?:[-!#$%&'*+/=?^_`{|}~0-9a-z]+(?:\.[-!#$%&'*+/=?^_`{|}~0-9a-z]+)*|"(?:[!#-[\]-~]|\\[!-~])*")$/;
const EMAIL_DOMAIN = new RegExp(
  String.raw`^${EMAIL_LABEL}(?:\.${EMAIL_LABEL})*\.(?:[a-z][a-z-]{0,61}[a-z]|xn--[a-z0-9]{1,59})$`
);
const EMAIL_LITERAL = /^\[([0-9a-f:.]+)\]$/;

/** An IPv4 address as Go's netip.ParseAddr reads it: four decimal fields of 0-255, none with a leading zero. */
const isIPv4 = (value: string): boolean => {
  const fields = value.split(".");
  return fields.length === 4 && fields.every((field) => /^(?:0|[1-9][0-9]{0,2})$/.test(field) && Number(field) <= 255);
};

/** Hexadecimal IPv6 groups as netip.ParseAddr reads them: eight of 1-4 digits, or fewer with one :: for one or more. */
const isIPv6Groups = (value: string): boolean => {
  const halves = value.split("::");
  if (halves.length > 2) return false;
  const groups = halves.flatMap((half) => (half === "" ? [] : half.split(":")));
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return false;
  return halves.length === 2 ? groups.length < 8 : groups.length === 8;
};

/**
 * An IP address as netip.ParseAddr reads it, without a zone (the literal's class has no %): IPv4 when a dot comes
 * before any colon, else IPv6, whose last two groups may be an IPv4 address.
 */
const isIPAddress = (value: string): boolean => {
  const mark = value.search(/[.:]/);
  if (mark < 0) return false;
  if (value[mark] === ".") return isIPv4(value);
  const last = value.lastIndexOf(":") + 1;
  if (!value.includes(".", last)) return isIPv6Groups(value);
  return isIPv4(value.slice(last)) && isIPv6Groups(`${value.slice(0, last)}0:0`);
};

/**
 * Whether an address, as typed, is one by rule P: trimmed of ASCII white space and A-Z folded, at most 255 printable
 * ASCII characters, a dot-atom or a quoted local part before the last @, and a domain that is localhost, LDH labels
 * with a top-level domain of letters or xn--, or a bracketed IPv4 or IPv6 literal.
 * @example checkEmailValidity("hello world") => false
 * @example checkEmailValidity(" User@Example.COM ") => true
 * @example checkEmailValidity("ab@bücher.de") => false (ab@xn--bcher-kva.de => true)
 */
export const checkEmailValidity = (email: string): boolean => {
  const address = foldAZ(trimEmail(email));
  if (address.length > 255) return false;
  const at = address.lastIndexOf("@");
  if (at < 0 || !EMAIL_LOCAL.test(address.slice(0, at))) return false;
  const domain = address.slice(at + 1);
  if (domain === "localhost" || EMAIL_DOMAIN.test(domain)) return true;
  const literal = EMAIL_LITERAL.exec(domain);
  return literal !== null && isIPAddress(literal[1]);
};

// the tags the editor writes for content that has no text: images and mentions
const TEXTLESS_CONTENT_TAGS = "img, mention-component, image-component";

// true when the HTML has no text and none of the editor's textless content (an image-only or mention-only
// description or comment is not empty)
export const isEmptyHtmlString = (htmlString: string) => {
  const body = parseHTML(htmlString);
  return (body.textContent ?? "").trim() === "" && !body.querySelector(TEXTLESS_CONTENT_TAGS);
};

// true when a comment's HTML has no content; undefined is the comment form before it holds a value
export const isCommentEmpty = (comment: string | undefined): boolean =>
  comment === undefined || isEmptyHtmlString(comment);

/**
 * @returns {boolean} true if searchQuery is substring of text in the same order, false otherwise
 * @description Returns true if searchQuery is substring of text in the same order, false otherwise
 * @param {string} text string to compare from
 * @param {string} searchQuery
 * @example substringMatch("hello world", "hlo") => true
 * @example substringMatch("hello world", "hoe") => false
 */
export const substringMatch = (text: string, searchQuery: string): boolean => {
  try {
    let searchIndex = 0;

    for (let i = 0; i < text.length; i++) {
      if (text[i].toLowerCase() === searchQuery[searchIndex]?.toLowerCase()) searchIndex++;

      // All characters of searchQuery found in order
      if (searchIndex === searchQuery.length) return true;
    }

    // Not all characters of searchQuery found in order
    return false;
  } catch (_err) {
    return false;
  }
};

/**
 * @description copies text by selecting it in a textarea and running document.execCommand("copy"). The command
 * is deprecated, but it is the only copy where navigator.clipboard is undefined: on an origin that is not secure,
 * such as a server on plain http.
 * @param {string} text - Text to copy
 * @throws when the copy fails: execCommand throws, or returns false
 */
const fallbackCopyTextToClipboard = (text: string) => {
  const textArea = document.createElement("textarea");
  textArea.value = text;

  // Avoid scrolling to bottom
  textArea.style.top = "0";
  textArea.style.left = "0";
  textArea.style.position = "fixed";

  document.body.appendChild(textArea);
  try {
    textArea.focus();
    textArea.select();
    // https://developer.mozilla.org/en-US/docs/Web/API/Document/execCommand
    if (!document.execCommand("copy")) throw new Error("The text could not be copied to the clipboard.");
  } finally {
    document.body.removeChild(textArea);
  }
};

/**
 * @description Copies text to clipboard
 * @param {string} text - Text to copy
 * @returns {Promise<void>} Promise that resolves when copying is complete, and rejects when it fails
 * @example
 * await copyTextToClipboard("Hello, World!") // copies "Hello, World!" to clipboard
 */
export const copyTextToClipboard = async (text: string): Promise<void> => {
  if (!navigator.clipboard) {
    fallbackCopyTextToClipboard(text);
    return;
  }
  await navigator.clipboard.writeText(text);
};

/**
 * @description Joins URL path segments properly, removing duplicate slashes using URL encoding
 * @param {...string} segments - URL path segments to join
 * @returns {string} Properly joined URL path
 * @example
 * joinUrlPath("/workspace", "/projects") => "/workspace/projects"
 * joinUrlPath("/workspace", "projects") => "/workspace/projects"
 * joinUrlPath("workspace", "projects") => "/workspace/projects"
 * joinUrlPath("/workspace/", "/projects/") => "/workspace/projects/"
 */
export const joinUrlPath = (...segments: string[]): string => {
  if (segments.length === 0) return "";

  // Filter out empty segments
  const validSegments = segments.filter((segment) => segment !== "");
  if (validSegments.length === 0) return "";

  // Process segments to normalize slashes
  const processedSegments = validSegments.map((segment, index) => {
    let processed = segment;

    // Remove leading slashes from all segments except the first
    while (processed.startsWith("/")) {
      processed = processed.substring(1);
    }

    // Remove trailing slashes from all segments except the last
    if (index < validSegments.length - 1) {
      while (processed.endsWith("/")) {
        processed = processed.substring(0, processed.length - 1);
      }
    }

    return processed;
  });

  // Join segments with single slash
  const joined = processedSegments.join("/");

  // Use URL constructor to normalize the path and handle double slashes
  try {
    // Create a dummy URL to leverage browser's URL normalization
    const dummyUrl = new URL(`http://example.com/${joined}`);
    return dummyUrl.pathname;
  } catch {
    // Fallback: manually handle double slashes by splitting and filtering
    const pathParts = joined.split("/").filter((part) => part !== "");
    return pathParts.length > 0 ? `/${pathParts.join("/")}` : "";
  }
};
