const KEY = "cm_api_key";

export function readKey() {
  return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || "";
}

export function saveKey(key) {
  // Migrate the original persistent key after the server accepts it.
  localStorage.removeItem(KEY);
  if (key) sessionStorage.setItem(KEY, key);
  else sessionStorage.removeItem(KEY);
}

async function request(url, { key = readKey(), method, body, timeout = 90000 } = {}) {
  const headers = {};
  if (key) headers["x-api-key"] = key;
  if (body) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    if (error.name === "TimeoutError")
      throw new Error("Request timed out. Check the API and refresh the repository list.", { cause: error });
    throw new Error("Cannot reach Code Memory. Check that the API is running.", { cause: error });
  }
  const data = await res.json().catch(() => null);
  if (!data) throw new Error("No API response. Start the Code Memory backend on port 8000.");
  if (!res.ok)
    throw new Error(data.details?.[0]?.message || data.error || "Request failed (" + res.status + ")");
  return data;
}

export async function connect(key) {
  const health = await request("/health", { key: "", timeout: 8000 });
  if (health.dbState !== 1) throw new Error("The API is online but MongoDB is unavailable.");
  return listRepos(key);
}

export async function listRepos(key) {
  const data = await request("/api/repos", { key, timeout: 15000 });
  if (!Array.isArray(data.repos)) throw new Error("Could not read repositories from the API.");
  return data.repos;
}

export function ingestRepo(repoUrl, sync) {
  return request("/api/repos" + (sync ? "?sync=true" : ""), {
    method: "POST",
    body: { repoUrl },
    timeout: sync ? 900000 : 20000,
  });
}

export function getJobStatus(jobId) {
  return request("/api/repos/jobs/" + encodeURIComponent(jobId), { timeout: 15000 });
}

export const live = {
  ask(repo, question, topK) {
    return request("/api/repos/" + repo._id + "/query", { method: "POST", body: { question, topK } });
  },
  source(repo, chunkId) {
    return request("/api/repos/" + repo._id + "/chunks/" + chunkId);
  },
  feedback(id, feedback) {
    return request("/api/repos/query-logs/" + id + "/feedback", { method: "PATCH", body: { feedback } });
  },
  changes(repo, question = "") {
    return request("/api/repos/" + repo._id + "/changes?q=" + encodeURIComponent(question));
  },
  files(repo, path) {
    return request("/api/repos/" + repo._id + "/files?q=" + encodeURIComponent(path.slice(0, 256)));
  },
  impact(repo, path) {
    return request("/api/repos/" + repo._id + "/impact?file=" + encodeURIComponent(path));
  },
};
