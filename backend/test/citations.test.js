import test from "node:test";
import assert from "node:assert/strict";
import { codeContext, resolveCitations } from "../src/utils/citations.js";

const chunks = [
  {
    filePath: "index.js",
    startLine: 78,
    endLine: 81,
    content: "value() {\nif (!rejectOnClear) {\nqueue.clear();\nreturn;",
  },
  { filePath: "app/[id].ts", startLine: 4, endLine: 5, content: "first\nsecond" },
];

test("Gemini gets absolute line labels and source IDs resolve to the correct paths", () => {
  assert.match(codeContext(chunks), /L80 \| queue\.clear\(\);/);
  assert.equal(
    resolveCitations("Clear [S1:L79-L81]. See [S2:4].", chunks),
    "Clear [index.js:79-81]. See [app/[id].ts:4-4].",
  );
  assert.equal(resolveCitations("array[0] and [S2]", chunks), "array[0] and [app/[id].ts:4-5]");
});

test("unknown sources and impossible or ambiguous ranges never create fake line offsets", () => {
  for (const ref of ["[S1:L72-L76]", "[S1:81-79]", "[S1:80-99]"]) {
    assert.equal(resolveCitations(ref, chunks), "[index.js:78-81]");
  }
  assert.equal(resolveCitations("[S99:1-4]", chunks), "[source unavailable]");
  const trimmed = [{ ...chunks[0], startLine: 77 }];
  assert.doesNotMatch(codeContext(trimmed), /L77/);
  assert.equal(resolveCitations("[S1:79-80]", trimmed), "[index.js:77-81]");
});

test("multiple sources in a single Gemini citation each resolve independently", () => {
  assert.equal(resolveCitations("[S1:L79-L81, S2]", chunks), "[index.js:79-81] [app/[id].ts:4-5]");
  assert.equal(resolveCitations("[S1; S2:L5]", chunks), "[index.js:78-81] [app/[id].ts:5-5]");
  assert.equal(resolveCitations("array[i, j]", chunks), "array[i, j]");
});
