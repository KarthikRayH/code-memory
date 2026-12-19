import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { once } from "node:events";

Object.assign(process.env, {
  NODE_ENV: "test",
  MONGO_URI: "mongodb://127.0.0.1/test",
  API_KEY: "test-only",
  GEMINI_API_KEY: "test-only",
});
const { traceImpact } = await import("../src/services/git-history.js");
const { default: routes } = await import("../src/routes/repos.js");
const { default: Chunk } = await import("../src/models/chunk.js");
const { default: File } = await import("../src/models/file.js");
const { errorHandler } = await import("../src/middleware/error-handler.js");

test("impact follows TSX directory imports once and handles cycles", () => {
  const files = [
    { path: "ui/index.tsx", imports: ["./index", "../app"], exports: ["Card"] },
    { path: "page.tsx", imports: ["./ui", "./ui/index"] },
    { path: "app.ts", imports: ["./page"] },
    { path: "unrelated.ts", imports: ["ui"] },
  ];
  assert.deepEqual(traceImpact(files, "ui\\index.tsx"), {
    targetFile: "ui/index.tsx",
    exports: ["Card"],
    totalImpacted: 2,
    directDependents: ["page.tsx"],
    transitiveDependents: [{ path: "app.ts", via: "page.tsx" }],
  });
  assert.equal(traceImpact(files, "missing.ts"), null);
  assert.equal(traceImpact(files, "unrelated.ts").totalImpacted, 0);
});

test("API checks keys, scopes cited sources to their repository and searches paths literally", async (t) => {
  const app = express();
  app.use(express.json(), routes, errorHandler);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const headers = { "x-api-key": "test-only", "Content-Type": "application/json" };
  const url = origin + "/example/files?q=%5Bid%5D.ts";
  assert.equal((await fetch(url)).status, 401);
  t.mock.method(File, "find", (filter) => {
    assert.equal(filter.repoId, "example");
    assert.ok(filter.path.test("pages/[id].tsx"));
    assert.ok(!filter.path.test("pages/id.tsx"));
    return {
      select(s) {
        assert.equal(s, "path -_id");
        return this;
      },
      sort() {
        return this;
      },
      limit(n) {
        assert.equal(n, 12);
        return this;
      },
      lean() {
        return [{ path: "pages/[id].tsx" }];
      },
    };
  });
  assert.deepEqual(await (await fetch(url, { headers })).json(), { files: ["pages/[id].tsx"] });
  const source = { filePath: "file.js", startLine: 2, endLine: 2, content: "export const n = 5" };
  t.mock.method(Chunk, "findOne", (filter) => ({
    select(fields) {
      assert.equal(fields, "filePath startLine endLine content -_id");
      return this;
    },
    lean() {
      return filter.repoId === "example" && filter._id === "ref" ? source : null;
    },
  }));
  assert.equal((await fetch(origin + "/example/chunks/ref")).status, 401);
  assert.deepEqual(await (await fetch(origin + "/example/chunks/ref", { headers })).json(), source);
  assert.equal((await fetch(origin + "/other/chunks/ref", { headers })).status, 404);
  const response = await fetch(origin, {
    method: "POST",
    headers,
    body: JSON.stringify({ repoUrl: "https://github.com/org/repo/tree/main" }),
  });
  assert.equal(response.status, 400);
});
