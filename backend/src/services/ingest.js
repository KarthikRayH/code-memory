import Repository from "../models/repository.js";
import File from "../models/file.js";
import Chunk from "../models/chunk.js";
import Commit from "../models/commit.js";
import { cloneOrPullRepo, walkRepoFiles } from "./repo-loader.js";
import { parseAndChunkFile } from "./chunker.js";
import { embedTexts } from "./ai.js";
import { indexCommits } from "./git-history.js";
import { invalidateRepoCache } from "../utils/cache.js";

function extractRepoName(repoUrl) {
  const cleaned = repoUrl.trim().replace(/\/+$/, "").replace(/\.git$/, "");
  const parts = cleaned.split("/").filter(Boolean);
  return parts.length >= 2 ? `${parts.at(-2)}/${parts.at(-1)}` : cleaned;
}

export async function ingestRepository(repoUrl, { onProgress } = {}) {
  const report = async (pct) => {
    if (typeof onProgress === "function") await onProgress(pct);
  };

  const name = extractRepoName(repoUrl);

  const repo = await Repository.findOneAndUpdate(
    { repoUrl },
    {
      $setOnInsert: { name, repoUrl },
      $set: { status: "indexing", errorMessage: null },
    },
    { upsert: true, returnDocument: "after" }
  );

  try {
    await report(10);
    const localPath = await cloneOrPullRepo(repoUrl, repo._id);
    const diskFiles = await walkRepoFiles(localPath);
    await report(20);

    const existingFiles = await File.find({ repoId: repo._id }).lean();
    const existingByPath = new Map(existingFiles.map((f) => [f.path, f]));
    const diskPaths = new Set(diskFiles.map((f) => f.path));

    // 1. Remove files (and their chunks) that were deleted from the repo
    const deletedIds = existingFiles
      .filter((f) => !diskPaths.has(f.path))
      .map((f) => f._id);

    if (deletedIds.length > 0) {
      await Chunk.deleteMany({ fileId: { $in: deletedIds } });
      await File.deleteMany({ _id: { $in: deletedIds } });
    }

    // 2. Process only new or modified files
    let skipped = 0;
    let processed = 0;
    const total = Math.max(1, diskFiles.length);

    for (let i = 0; i < diskFiles.length; i++) {
      const file = diskFiles[i];
      const existing = existingByPath.get(file.path);
      if (existing && existing.hash === file.hash) {
        skipped++;
        continue;
      }

      const { chunks, imports, exports } = await parseAndChunkFile(file);

      // Embed before overwriting DB chunks so a failed API call leaves old data intact
      let vectors = [];
      if (chunks.length > 0) {
        const inputs = chunks.map(
          (c) =>
            `File: ${file.path}\nSymbol: ${c.symbolName || "top-level"}\n\n${c.content}`
        );
        vectors = await embedTexts(inputs, "RETRIEVAL_DOCUMENT");
      }

      const fileDoc = await File.findOneAndUpdate(
        { repoId: repo._id, path: file.path },
        {
          $set: {
            language: file.language,
            hash: file.hash,
            imports,
            exports,
            lineCount: file.lineCount,
          },
        },
        { upsert: true, returnDocument: "after" }
      );

      await Chunk.deleteMany({ fileId: fileDoc._id });

      if (chunks.length > 0) {
        const chunkDocs = chunks.map((c, idx) => ({
          repoId: repo._id,
          fileId: fileDoc._id,
          filePath: file.path,
          symbolName: c.symbolName,
          symbolType: c.symbolType,
          startLine: c.startLine,
          endLine: c.endLine,
          content: c.content,
          embedding: vectors[idx],
        }));

        await Chunk.insertMany(chunkDocs);
      }

      processed++;
      await report(20 + Math.round(((i + 1) / total) * 60));
    }

    // 3. Index git commit history
    await report(85);
    const commitResult = await indexCommits(repo._id, localPath);

    const [totalFiles, totalChunks, totalCommits] = await Promise.all([
      File.countDocuments({ repoId: repo._id }),
      Chunk.countDocuments({ repoId: repo._id }),
      Commit.countDocuments({ repoId: repo._id }),
    ]);

    repo.localPath = localPath;
    if (commitResult.latestSha) repo.lastIndexedCommit = commitResult.latestSha;
    repo.stats.totalFiles = totalFiles;
    repo.stats.totalChunks = totalChunks;
    repo.stats.totalCommits = totalCommits;
    repo.status = "ready";
    await repo.save();
    invalidateRepoCache(repo._id);
    await report(100);

    return {
      repo,
      summary: {
        processed,
        skipped,
        deleted: deletedIds.length,
        commitsIndexed: commitResult.indexed,
      },
    };
  } catch (error) {
    repo.status = "failed";
    repo.errorMessage = error.message;
    await repo.save();
    throw error;
  }
}
