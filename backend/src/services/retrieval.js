import mongoose from "mongoose";
import Chunk from "../models/chunk.js";
import QueryLog from "../models/query-log.js";
import { embedQuery, rerankCandidates, generateAnswer } from "./ai.js";
import { cosineSimilarity, reciprocalRankFusion } from "../utils/rag-math.js";
import { buildQueryCacheKey, getCached, setCached } from "../utils/cache.js";

const CHUNK_PROJECTION = {
  repoId: 1,
  fileId: 1,
  filePath: 1,
  symbolName: 1,
  symbolType: 1,
  startLine: 1,
  endLine: 1,
  content: 1,
};

async function atlasVectorSearch(repoObjectId, queryVector, limit = 20) {
  return Chunk.aggregate([
    {
      $vectorSearch: {
        index: "chunk_vector_index",
        path: "embedding",
        queryVector,
        numCandidates: 100,
        limit,
        filter: { repoId: repoObjectId },
      },
    },
    {
      $project: {
        ...CHUNK_PROJECTION,
        score: { $meta: "vectorSearchScore" },
      },
    },
  ]);
}

async function atlasKeywordSearch(repoObjectId, question, limit = 20) {
  return Chunk.aggregate([
    {
      $search: {
        index: "chunk_text_index",
        compound: {
          filter: [{ equals: { path: "repoId", value: repoObjectId } }],
          should: [
            {
              text: {
                query: question,
                path: "symbolName",
                score: { boost: { value: 3 } },
              },
            },
            {
              text: {
                query: question,
                path: ["content", "filePath"],
              },
            },
          ],
          minimumShouldMatch: 1,
        },
      },
    },
    { $limit: limit },
    {
      $project: {
        ...CHUNK_PROJECTION,
        score: { $meta: "searchScore" },
      },
    },
  ]);
}

async function localFallbackSearch(repoObjectId, queryVector, question, limit = 20) {
  const chunks = await Chunk.find({ repoId: repoObjectId }).lean();
  if (chunks.length === 0) return [];

  const tokens = question
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);

  const vectorRanked = chunks
    .filter((c) => Array.isArray(c.embedding) && c.embedding.length === queryVector.length)
    .map((c) => {
      const { embedding, ...rest } = c;
      return { ...rest, score: cosineSimilarity(queryVector, embedding) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const keywordRanked = chunks
    .map((c) => {
      const haystack = `${c.symbolName || ""} ${c.filePath} ${c.content}`.toLowerCase();
      const hits = tokens.reduce((acc, t) => acc + (haystack.includes(t) ? 1 : 0), 0);
      const { embedding, ...rest } = c;
      return { ...rest, score: hits };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const fused = reciprocalRankFusion([vectorRanked, keywordRanked]);
  return fused.slice(0, limit).map((item) => ({
    ...item.doc,
    score: item.score,
  }));
}

export async function hybridSearch(repoId, question, limit = 20) {
  const repoObjectId = new mongoose.Types.ObjectId(repoId);
  const queryVector = await embedQuery(question);

  try {
    const [vectorDocs, keywordDocs] = await Promise.all([
      atlasVectorSearch(repoObjectId, queryVector, limit),
      atlasKeywordSearch(repoObjectId, question, limit),
    ]);

    const fused = reciprocalRankFusion([vectorDocs, keywordDocs]);
    const chunks = fused.slice(0, limit).map((item) => ({
      ...item.doc,
      score: item.score,
    }));

    return { chunks, mode: "atlas-hybrid" };
  } catch (error) {
    console.warn("Atlas search unavailable, using local fallback:", error.message);
    const chunks = await localFallbackSearch(repoObjectId, queryVector, question, limit);
    return { chunks, mode: "local-fallback" };
  }
}

export async function answerQuestion(repoId, question, { topK = 5, revision = "" } = {}) {
  const startMs = Date.now();
  // A separate ingestion worker cannot invalidate the API process cache.
  const cacheKey = `${buildQueryCacheKey(repoId, question, topK)}:${revision}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return {
      ...cached,
      cached: true,
      latencyMs: Date.now() - startMs,
    };
  }

  const { chunks: candidates, mode } = await hybridSearch(repoId, question, 20);

  if (candidates.length === 0) {
    const latencyMs = Date.now() - startMs;
    const answer = "No indexed code was found for this repository yet.";
    const log = await QueryLog.create({
      repoId,
      question,
      answer,
      citations: [],
      latencyMs,
    });
    return {
      answer,
      citations: [],
      queryLogId: log._id,
      latencyMs,
      searchMode: mode,
      cached: false,
    };
  }

  const topChunks = await rerankCandidates(question, candidates, topK);
  const answer = await generateAnswer({ question, chunks: topChunks });
  const latencyMs = Date.now() - startMs;

  const citations = topChunks.map((c) => ({
    chunkId: c._id,
    filePath: c.filePath,
    startLine: c.startLine,
    endLine: c.endLine,
    score: c.score,
  }));

  const log = await QueryLog.create({
    repoId,
    question,
    answer,
    citations,
    latencyMs,
  });

  const payload = {
    answer,
    citations,
    queryLogId: log._id,
    latencyMs,
    searchMode: mode,
  };

  setCached(cacheKey, payload);
  return { ...payload, cached: false };
}
