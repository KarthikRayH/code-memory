import path from "node:path";
import { simpleGit } from "simple-git";
import Commit from "../models/commit.js";
import File from "../models/file.js";
import { embedQuery, embedTexts, generateRawText } from "./ai.js";
import { cosineSimilarity, reciprocalRankFusion } from "../utils/rag-math.js";

function parseNumstat(raw) {
  const filesChanged = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split("\t");
    if (parts.length < 3) continue;
    const [addRaw, delRaw, filePath] = parts;
    filesChanged.push({
      path: filePath,
      status: "modified",
      additions: Number.isNaN(Number(addRaw)) ? 0 : Number(addRaw),
      deletions: Number.isNaN(Number(delRaw)) ? 0 : Number(delRaw),
    });
  }
  return filesChanged;
}

export async function indexCommits(repoId, localPath, maxCount = 50) {
  const git = simpleGit(localPath);
  const log = await git.log({ maxCount });
  if (!log.all.length) return { indexed: 0, latestSha: null };

  const existing = await Commit.find({ repoId }).select("sha").lean();
  const existingShas = new Set(existing.map((c) => c.sha));

  const pendingCommits = [];
  for (const entry of log.all) {
    if (existingShas.has(entry.hash)) continue;

    let filesChanged = [];
    try {
      const rawStats = await git.show([entry.hash, "--numstat", "--format="]);
      filesChanged = parseNumstat(rawStats);
    } catch {
      filesChanged = [];
    }

    const prMatch = entry.message.match(/#(\d+)/);
    const prTitle = entry.message.split("\n")[0];
    const prDescription = entry.body?.trim() || undefined;
    const fileList = filesChanged
      .map((f) => f.path)
      .slice(0, 15)
      .join(", ");

    pendingCommits.push({
      repoId,
      sha: entry.hash,
      author: entry.author_name,
      date: entry.date ? new Date(entry.date) : undefined,
      message: entry.message,
      filesChanged,
      diffSummary: `Commit: ${entry.message}${prDescription ? `\nPR/Body: ${prDescription}` : ""}\nFiles: ${fileList}`,
      prNumber: prMatch ? Number(prMatch[1]) : undefined,
      prTitle,
      prDescription,
    });
  }

  if (pendingCommits.length === 0) {
    return { indexed: 0, latestSha: log.latest?.hash || null };
  }

  const vectors = await embedTexts(
    pendingCommits.map((c) => c.diffSummary),
    "RETRIEVAL_DOCUMENT"
  );

  const docs = pendingCommits.map((c, idx) => ({
    ...c,
    embedding: vectors[idx],
  }));

  await Commit.insertMany(docs);
  return { indexed: docs.length, latestSha: log.latest?.hash || null };
}

function resolveImportPath(fromFile, importSpec, allPathsSet) {
  if (!importSpec.startsWith(".")) return null;

  const baseDir = path.posix.dirname(fromFile.replace(/\\/g, "/"));
  const candidateBase = path.posix.normalize(path.posix.join(baseDir, importSpec));

  const candidates = [
    candidateBase,
    `${candidateBase}.js`,
    `${candidateBase}.mjs`,
    `${candidateBase}.ts`,
    `${candidateBase}.tsx`,
    `${candidateBase}.jsx`,
    `${candidateBase}/index.js`,
    `${candidateBase}/index.ts`,
    `${candidateBase}/index.tsx`,
    `${candidateBase}/index.jsx`,
    `${candidateBase}/index.mjs`,
  ];

  return candidates.find((c) => allPathsSet.has(c)) || null;
}

export async function predictImpact(repoId, targetFilePath) {
  const files = await File.find({ repoId })
    .select("path imports exports")
    .lean();

  return traceImpact(files, targetFilePath);
}

export function traceImpact(files, targetFilePath) {
  const normalizedTarget = targetFilePath.replace(/\\/g, "/");
  const allPaths = new Set(files.map((f) => f.path.replace(/\\/g, "/")));

  const targetFile = files.find((f) => f.path.replace(/\\/g, "/") === normalizedTarget);
  if (!targetFile) {
    return null;
  }

  // Reverse adjacency graph: filePath -> Set of files that directly import it
  const reverseDeps = new Map();
  for (const f of files) {
    const fromPath = f.path.replace(/\\/g, "/");
    for (const imp of f.imports || []) {
      const resolved = resolveImportPath(fromPath, imp, allPaths);
      if (!resolved || resolved === fromPath) continue;
      if (!reverseDeps.has(resolved)) reverseDeps.set(resolved, new Set());
      reverseDeps.get(resolved).add(fromPath);
    }
  }

  const directDependents = Array.from(reverseDeps.get(normalizedTarget) || []);
  const visited = new Set([normalizedTarget, ...directDependents]);
  const queue = directDependents.map((f) => ({ path: f, via: normalizedTarget }));
  const transitiveDependents = [];

  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    const callers = reverseDeps.get(current.path) || [];
    for (const caller of callers) {
      if (visited.has(caller)) continue;
      visited.add(caller);
      transitiveDependents.push({ path: caller, via: current.path });
      queue.push({ path: caller, via: current.path });
    }
  }

  return {
    targetFile: normalizedTarget,
    exports: targetFile.exports || [],
    directDependents,
    transitiveDependents,
    totalImpacted: directDependents.length + transitiveDependents.length,
  };
}

export async function getRecentCommits(repoId, limit = 10) {
  return Commit.find({ repoId })
    .sort({ date: -1 })
    .limit(limit)
    .select("-embedding")
    .lean();
}

export async function explainChanges(repoId, question, limit = 8) {
  const commits = await Commit.find({ repoId }).sort({ date: -1 }).limit(100).lean();
  if (commits.length === 0) {
    return { answer: "No git commit history indexed for this repository yet.", commits: [] };
  }

  const queryVector = await embedQuery(question);
  const tokens = question
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);

  const vectorRanked = commits
    .filter((c) => Array.isArray(c.embedding) && c.embedding.length === queryVector.length)
    .map((c) => {
      const { embedding, ...rest } = c;
      return { ...rest, score: cosineSimilarity(queryVector, embedding) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const keywordRanked = commits
    .map((c) => {
      const text = `${c.message} ${c.diffSummary || ""} ${c.prTitle || ""}`.toLowerCase();
      const hits = tokens.reduce((acc, t) => acc + (text.includes(t) ? 1 : 0), 0);
      const { embedding, ...rest } = c;
      return { ...rest, score: hits };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const merged = reciprocalRankFusion([vectorRanked, keywordRanked]);
  const topCommits = (merged.length ? merged.map((m) => m.doc) : commits.slice(0, limit)).slice(
    0,
    limit
  );

  const context = topCommits
    .map(
      (c) =>
        `[${c.sha.slice(0, 7)}] ${c.date ? new Date(c.date).toISOString().slice(0, 10) : ""} by ${c.author || "unknown"}\nMessage: ${c.message}\nFiles: ${(c.filesChanged || []).map((f) => f.path).join(", ")}`
    )
    .join("\n---\n");

  const answer = await generateRawText({
    contents: `Question: ${question}\n\nCommit History:\n${context}`,
    systemInstruction:
      "You are Code Memory. Explain what changed and why using ONLY the provided commits. Cite commit SHAs like [abc1234] and file paths. If the commits don't answer the question, say so.",
  });

  return {
    answer,
    commits: topCommits.map(({ embedding, ...c }) => c),
  };
}
