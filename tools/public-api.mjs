// Writes server/internal/platform/apidoc/openapi.json, the API description nerve gives to those who write programs
// against it (GET /api/v0/openapi.json, shown at /api-docs), from the bundled contract api/dist/openapi.yaml, which
// nerve's own tests and client keep to. It says the same as the contract but for two things.
//
// What the contract holds in extensions, which a documentation page does not show, is written out in the texts: the
// problem codes of each operation, with their statuses, at the end of its description, and every code, its status and
// what it means at the end of the API's.
//
// The contract closes every object, so that nerve's tests see a property an answer has and the contract does not. Here
// only what a request holds is closed, as nerve refuses a property it does not know there. Anyone else who reads an
// answer or a webhook delivery must let nerve add properties, and so must a client generated from this description.
//
// A code's status and its meaning are the server's own (api/problem-codes.json, exported from its source). Where the
// server does not say one same sentence each time, the contract's x-problem-code-notes has it. A code without a status
// or a meaning, or with a note it does not need, stops the script.
//
// usage: node tools/public-api.mjs   (make gen-web runs it on the bundle)
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";

const file = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(file(path), "utf8");

const methods = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);
const { "x-problem-code-notes": notes, ...contract } = parse(read("api/dist/openapi.yaml"));
const { codes: source } = JSON.parse(read("api/problem-codes.json"));
const operations = Object.values(contract.paths).flatMap((item) =>
  Object.entries(item)
    .filter(([method]) => methods.has(method))
    .map(([, operation]) => operation)
);

// unauthorized is for every operation that needs a token, and not_found for the paths and methods no operation has:
// the contract declares neither on its operations.
const ofAnyRequest = [...contract["x-problem-codes"], "unauthorized", "not_found"];
const ofOperations = [...new Set(operations.flatMap((operation) => operation["x-problem-codes"]))].filter(
  (code) => !ofAnyRequest.includes(code)
);
const ofSignedAddresses = JSON.parse(read("api/storage-local.json"))["x-problem-codes"];

const declared = new Set([...ofAnyRequest, ...ofOperations, ...ofSignedAddresses]);
const wrong = Object.keys(notes)
  .filter((code) => !declared.has(code))
  .map((code) => `${code}: has a note, but nothing declares it`);
for (const code of declared) {
  const said = source[code]?.details ?? [];
  if (!source[code]) wrong.push(`${code}: declared, but no problem of the server has it (make gen-go exports them)`);
  else if (said.length === 1 && notes[code]) wrong.push(`${code}: has a note, but the server says "${said[0]}" itself`);
  else if (said.length !== 1 && !notes[code])
    wrong.push(`${code}: needs a note, the server says ${said.length} things`);
}
if (wrong.length > 0) {
  console.error(`public-api: the problem codes of api/ and of the server do not agree:\n${wrong.join("\n")}`);
  process.exit(1);
}

/** The platform's codes before the modules', each in the alphabet's order. */
const inOrder = (codes) =>
  codes.toSorted((a, b) => Number(a.includes(".")) - Number(b.includes(".")) || (a < b ? -1 : 1));

/** codes by status: "403 `forbidden`; 404 `issue.not_found`, `project.not_found`". */
const byStatus = (codes) =>
  [...Map.groupBy(inOrder(codes), (code) => source[code].status)]
    .toSorted(([a], [b]) => a - b)
    .map(([status, group]) => `${status} ${group.map((code) => `\`${code}\``).join(", ")}`)
    .join("; ");

/** One line for each of codes: "- 404 `issue.not_found`: The work item does not exist, or you cannot see it.". */
const list = (codes) =>
  inOrder(codes)
    .map((code) => `- ${source[code].status} \`${code}\`: ${notes[code] ?? source[code].details[0]}`)
    .join("\n");

/** The components node refers to, and those they refer to, added to found. */
const reach = (node, found) => {
  for (const [, kind, name] of JSON.stringify(node).matchAll(/"\$ref":"#\/components\/(\w+)\/([^"]+)"/g)) {
    const component = contract.components[kind][name];
    if (found.has(component)) continue;
    found.add(component);
    reach(component, found);
  }
  return found;
};
const inRequests = reach(
  [
    Object.values(contract.paths).map(({ parameters }) => parameters),
    operations.map(({ parameters, requestBody }) => [parameters, requestBody]),
  ],
  new Set()
);
/** Opens every object of node but those a request holds. */
const open = (node) => {
  if (typeof node !== "object" || node === null || inRequests.has(node)) return;
  if (node.additionalProperties === false) delete node.additionalProperties;
  for (const child of Object.values(node)) open(child);
};
open([operations.map(({ responses }) => responses), contract.webhooks, contract.components]);

for (const operation of operations) {
  const own = byStatus(operation["x-problem-codes"]);
  operation.description += `\n\n**Problem codes**: ${own ? `${own}; and ` : ""}those of any request.`;
}

contract.info.description += `

## Problem codes

### Of any request

\`unauthorized\` comes only from an operation that needs a token, \`not_found\` only from a path or a method that no
operation has.

${list(ofAnyRequest)}

### Of single operations

The description of each operation ends with those it can answer.

${list(ofOperations)}

### Of signed file addresses

An instance that keeps the files itself signs addresses of its own, under \`/static/local/\`, for sending and reading a
file's bytes. They answer errors the same way, with the codes of any request, \`server_busy\` and these.

${list(ofSignedAddresses)}`;

writeFileSync(file("server/internal/platform/apidoc/openapi.json"), JSON.stringify(contract, null, 2));
