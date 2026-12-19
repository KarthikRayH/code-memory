import { GoogleGenAI } from "@google/genai";
import { codeContext, resolveCitations } from "../utils/citations.js";
import { env } from "../config/env.js";

const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

const EMBEDDING_MODEL = "gemini-embedding-001";
const EMBEDDING_DIMENSIONS = 768;
const CHAT_MODEL = env.GEMINI_MODEL;
const BATCH_SIZE = 50;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRetry(fn, maxRetries = 3) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const isRateLimit =
        error?.status === 429 || String(error?.message).includes("429");

      if (!isRateLimit || attempt === maxRetries) {
        throw error;
      }

      // Exponential backoff + small random jitter so retries don't collide
      const delayMs = 1000 * 2 ** attempt + Math.floor(Math.random() * 250);
      console.warn(`Rate limited (429). Retrying in ${delayMs}ms...`);
      await sleep(delayMs);
    }
  }
}

export async function embedTexts(texts, taskType = "RETRIEVAL_DOCUMENT") {
  if (!texts.length) return [];

  const vectors = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);

    const response = await withRetry(() =>
      ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: batch,
        config: {
          outputDimensionality: EMBEDDING_DIMENSIONS,
          taskType,
        },
      })
    );

    vectors.push(...response.embeddings.map((item) => item.values));
  }

  return vectors;
}

export async function embedQuery(question) {
  const [vector] = await embedTexts([question], "RETRIEVAL_QUERY");
  return vector;
}

export async function rerankCandidates(question, candidates, topK = 5) {
  if (candidates.length <= topK) return candidates;

  const list = candidates
    .map(
      (c, i) =>
        `[${i}] ${c.filePath}:${c.startLine}-${c.endLine} (${c.symbolName || c.symbolType})\n${c.content.slice(0, 500)}`
    )
    .join("\n---\n");

  try {
    const res = await withRetry(() =>
      ai.models.generateContent({
        model: CHAT_MODEL,
        contents: `Question: ${question}\n\nSnippets:\n${list}\n\nReturn a JSON array of the top ${topK} snippet indices (numbers only) from most to least relevant, like [2, 0, 4].`,
        config: { responseMimeType: "application/json" },
      })
    );

    const indices = JSON.parse(res.text);
    const seen = new Set();
    const picked = [];

    for (const i of Array.isArray(indices) ? indices : []) {
      if (Number.isInteger(i) && i >= 0 && i < candidates.length && !seen.has(i)) {
        seen.add(i);
        picked.push(candidates[i]);
        if (picked.length === topK) break;
      }
    }

    return picked.length > 0 ? picked : candidates.slice(0, topK);
  } catch {
    return candidates.slice(0, topK);
  }
}

export async function generateAnswer({ question, chunks }) {
  const context = codeContext(chunks);

  const res = await withRetry(() =>
    ai.models.generateContent({
      model: CHAT_MODEL,
      contents: `Question: ${question}\n\nCode Context:\n${context}`,
      config: {
        systemInstruction: [
          "You are Code Memory, a senior codebase assistant.",
          "Answer ONLY using the provided Code Context.",
          "Cite each claim with its source ID and the exact L labels printed beside the supporting code, e.g. [S2:L42-L45].",
          "If a source has no L labels, cite only its ID, e.g. [S3]. Never count lines or invent labels. Use this citation format even when the question requests file paths. The server resolves IDs to paths.",
          "If the Code Context does not contain enough information, clearly state that you don't have enough evidence in the indexed files.",
        ].join(" "),
        temperature: 0.2,
      },
    })
  );

  return resolveCitations(res.text, chunks);
}

export async function generateRawText({ contents, systemInstruction, temperature = 0.2 }) {
  const res = await withRetry(() =>
    ai.models.generateContent({
      model: CHAT_MODEL,
      contents,
      config: { systemInstruction, temperature },
    })
  );

  return res.text;
}
