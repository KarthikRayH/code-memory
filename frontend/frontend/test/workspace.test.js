import test from "node:test";
import assert from "node:assert/strict";
import { demo, samples } from "../src/demo.js";
import { connect, live, readKey, saveKey } from "../src/api.js";

test("each example leads to a browsable file, impact result and relevant sample commit", async () => {
  for (const repo of samples) {
    const { files } = await demo.files(repo, "");
    for (const [question, text, path] of repo.topics) {
      const result = await demo.ask(repo, question);
      assert.equal(result.answer, text);
      assert.equal(result.sample, true);
      assert.equal(result.citations[0].filePath, path);
      for (const citation of result.citations) {
        assert.ok(files.includes(citation.filePath));
        const impact = await demo.impact(repo, citation.filePath);
        assert.equal(
          impact.totalImpacted,
          impact.directDependents.length + impact.transitiveDependents.length,
        );
      }
      const { commits } = await demo.changes(repo, question);
      assert.equal(commits[0].filesChanged[0].path, path);
    }
    assert.deepEqual((await demo.ask(repo, "unrelated sample topic")).citations, []);
    await assert.rejects(demo.impact(repo, "unindexed"), /indexed sample/);
  }
});

test("new credentials are sent only to protected routes and stored in the tab after verification", async (t) => {
  function storage() {
    const map = new Map();
    return { getItem: (k) => map.get(k), setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  }
  globalThis.localStorage = storage();
  globalThis.sessionStorage = storage();
  t.after(() => {
    delete globalThis.sessionStorage;
    delete globalThis.localStorage;
  });
  localStorage.setItem("cm_api_key", "legacy");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path, options) => {
    calls.push([path, options.headers["x-api-key"]]);
    if (path === "/health") return Response.json({ dbState: 1 });
    if (options.headers["x-api-key"] !== "valid")
      return Response.json({ error: "Invalid key" }, { status: 401 });
    return Response.json({ repos: [] });
  });
  await assert.rejects(connect("wrong"), /Invalid key/);
  assert.equal(readKey(), "legacy");
  await connect("valid");
  saveKey("valid");
  assert.equal(localStorage.getItem("cm_api_key"), undefined);
  await live.impact({ _id: "1" }, "a b/#file.ts");
  assert.deepEqual(calls[0], ["/health", undefined]);
  assert.deepEqual(calls.at(-1), ["/api/repos/1/impact?file=a%20b%2F%23file.ts", "valid"]);
  saveKey("");
  assert.equal(readKey(), "");
});
