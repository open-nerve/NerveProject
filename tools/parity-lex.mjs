// The parity check's lexer (M8 P6 spec §2.5 rule 3), apart from tools/parity-read.mjs so that each stays within 400
// lines (M8 P6 whole-branch review M12): the tokens of a spec file, read for its story titles and imports.
const WORD = /[\w$]+/y;
const KEYWORDS = new Set("return typeof case in of void delete throw new await yield else".split(" "));

export const lineOf = (src, at) => src.slice(0, at).split("\n").length;

// The tokens of a TypeScript source, comments dropped: words, punctuation, regular expressions and literals ("str": a
// string, or a template whose substitutions read "${…}", their own tokens following it between "{" and "}"). A "/"
// starts a regular expression where no division can: first, after a keyword, or after punctuation but ")", "]", "}".
export function lex(src) {
  const tokens = [];
  const unclosed = (what, at) => {
    throw new Error(`an unclosed ${what} at line ${lineOf(src, at)}`);
  };
  const endOfLine = (i) => (src.includes("\n", i) ? src.indexOf("\n", i) : src.length);
  const regexMayStart = (prev) =>
    !prev || (prev.kind === "punct" ? !")]}".includes(prev.text) : prev.kind === "word" && KEYWORDS.has(prev.text));
  const quoted = (start) => {
    const token = { kind: "str", text: "", at: start };
    let i = start + 1;
    while (src[i] !== src[start]) {
      if (i >= src.length || src[i] === "\n") unclosed("string", start);
      token.text += src[i] === "\\" ? src[++i] : src[i];
      i++;
    }
    tokens.push(token);
    return i + 1;
  };
  const template = (start) => {
    const token = { kind: "str", text: "", at: start };
    tokens.push(token);
    let i = start + 1;
    while (src[i] !== "`") {
      if (i >= src.length) unclosed("template", start);
      if (src.startsWith("${", i)) {
        token.text += "${…}";
        tokens.push({ kind: "punct", text: "{", at: i + 1 });
        i = scan(i + 2, true);
        tokens.push({ kind: "punct", text: "}", at: i - 1 });
      } else {
        token.text += src[i] === "\\" ? src[++i] : src[i];
        i++;
      }
    }
    return i + 1;
  };
  const regex = (start) => {
    let i = start + 1;
    for (let inClass = false; src[i] !== "/" || inClass; i++) {
      if (i >= src.length || src[i] === "\n") unclosed("regular expression", start);
      if (src[i] === "\\") i++;
      else if (src[i] === "[" || src[i] === "]") inClass = src[i] === "[";
    }
    tokens.push({ kind: "regex", text: src.slice(start, i + 1), at: start });
    i++;
    while (/[a-z]/.test(src[i] ?? "")) i++;
    return i;
  };
  // tokens from i on: to the end, or (in a substitution) past the "}" that closes it
  function scan(i, substitution) {
    for (let depth = 0; i < src.length; ) {
      const c = src[i];
      if (/\s/.test(c)) i++;
      else if (src.startsWith("//", i)) i = endOfLine(i);
      else if (src.startsWith("/*", i))
        i = src.includes("*/", i + 2) ? src.indexOf("*/", i + 2) + 2 : unclosed("comment", i);
      else if (c === '"' || c === "'") i = quoted(i);
      else if (c === "`") i = template(i);
      else if (c === "/" && regexMayStart(tokens.at(-1))) i = regex(i);
      else if (/[\w$]/.test(c)) {
        WORD.lastIndex = i;
        const [word] = WORD.exec(src);
        tokens.push({ kind: "word", text: word, at: i });
        i += word.length;
      } else {
        if (substitution && c === "}" && depth === 0) return i + 1;
        if (c === "{") depth++;
        else if (c === "}") depth--;
        tokens.push({ kind: "punct", text: c, at: i });
        i++;
      }
    }
    return substitution ? unclosed("template substitution", i) : i;
  }
  scan(0, false);
  return tokens;
}
