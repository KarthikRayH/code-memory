import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env.js";
import { connectDB } from "../config/db.js";
import Repository from "../models/repository.js";
import { parseAndChunkFile } from "../services/chunker.js";
import { answerQuestion, hybridSearch } from "../services/retrieval.js";
import { generateRawText } from "../services/ai.js";

function naiveFixedLineChunk(content, maxLines = 40) {
  const lines = content.split("\n");
  const chunks = [];
  for (let i = 0; i < lines.length; i += maxLines) {
    const slice = lines.slice(i, i + maxLines).join("\n").trim();
    if (slice) {
      chunks.push({
        startLine: i + 1,
        endLine: Math.min(i + maxLines, lines.length),
        content: slice,
      });
    }
  }
  return chunks;
}

function countBrokenBraces(chunkContent) {
  let balance = 0;
  for (const ch of chunkContent) {
    if (ch === "{") balance++;
    if (ch === "}") balance--;
  }
  return balance !== 0;
}

export async function compareChunkingStrategies(sampleFiles) {
  const stats = {
    ast: { chunks: 0, brokenBlocks: 0, totalLines: 0 },
    fixed: { chunks: 0, brokenBlocks: 0, totalLines: 0 },
  };

  for (const file of sampleFiles) {
    const astResult = await parseAndChunkFile(file);
    for (const c of astResult.chunks) {
      stats.ast.chunks++;
      stats.ast.totalLines += c.endLine - c.startLine + 1;
      if (countBrokenBraces(c.content)) stats.ast.brokenBlocks++;
    }

    const fixedChunks = naiveFixedLineChunk(file.content);
    for (const c of fixedChunks) {
      stats.fixed.chunks++;
      stats.fixed.totalLines += c.endLine - c.startLine + 1;
      if (countBrokenBraces(c.content)) stats.fixed.brokenBlocks++;
    }
  }

  return {
    ast: {
      ...stats.ast,
      avgLines: stats.ast.chunks ? +(stats.ast.totalLines / stats.ast.chunks).toFixed(1) : 0,
    },
    fixed: {
      ...stats.fixed,
      avgLines: stats.fixed.chunks ? +(stats.fixed.totalLines / stats.fixed.chunks).toFixed(1) : 0,
    },
  };
}

async function judgeFaithfulness(question, answer, citations) {
  const prompt = [
    `Question: ${question}`,
    `Answer: ${answer}`,
    `Cited Locations: ${citations.map((c) => `${c.filePath}:${c.startLine}-${c.endLine}`).join(", ")}`,
    `Score faithfulness from 0.0 to 1.0 (1.0 = answer stays grounded and cites valid locations, 0.0 = hallucinated or unsupported). Return ONLY JSON: {"score": number, "reason": string}.`,
  ].join("\n\n");

  try {
    const raw = await generateRawText({
      contents: prompt,
      systemInstruction: "You are a strict RAG evaluator. Respond with JSON only.",
      temperature: 0,
    });
    const cleaned = raw.replace(/```json|```/g, "").trim();
    return JSON.parse(cleaned);
  } catch {
    return { score: null, reason: "Judge parse failed" };
  }
}

export async function runEvaluation({ repoId, datasetPath, k = 5 } = {}) {
  // 1. Offline chunking comparison on our own src/services files
  const serviceDir = path.resolve("src/services");
  const serviceNames = (await fs.readdir(serviceDir)).filter((f) => f.endsWith(".js"));
  const sampleFiles = await Promise.all(
    serviceNames.map(async (name) => ({
      path: `src/services/${name}`,
      language: "javascript",
      content: await fs.readFile(path.join(serviceDir, name), "utf8"),
    }))
  );

  const chunkComparison = await compareChunkingStrategies(sampleFiles);
  console.log("\n=== Chunking Strategy Comparison ===");
  console.table(chunkComparison);

  if (!repoId) {
    console.log("Pass a repoId argument to also run Recall@K & Faithfulness against MongoDB.");
    return { chunkComparison };
  }

  const dataset = JSON.parse(await fs.readFile(datasetPath, "utf8"));
  let recallHits = 0;
  const faithfulnessScores = [];

  for (const item of dataset) {
    const { chunks } = await hybridSearch(repoId, item.question, k);
    const retrievedFiles = new Set(chunks.slice(0, k).map((c) => c.filePath));
    const hit = item.expectedFiles.some((expected) => retrievedFiles.has(expected));
    if (hit) recallHits++;

    const qa = await answerQuestion(repoId, item.question, { topK: k });
    const judge = await judgeFaithfulness(item.question, qa.answer, qa.citations);
    if (typeof judge.score === "number") faithfulnessScores.push(judge.score);

    console.log(
      `[eval] "${item.question}" -> Recall@${k}: ${hit ? "HIT" : "MISS"} | Faithfulness: ${judge.score}`
    );
  }

  const recallAtK = dataset.length ? +(recallHits / dataset.length).toFixed(2) : 0;
  const avgFaithfulness = faithfulnessScores.length
    ? +(
        faithfulnessScores.reduce((a, b) => a + b, 0) / faithfulnessScores.length
      ).toFixed(2)
    : null;

  console.log(`\n=== Summary: Recall@${k}=${recallAtK}, Avg Faithfulness=${avgFaithfulness} ===`);
  return { chunkComparison, recallAtK, avgFaithfulness };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve("src/eval/run-eval.js");
if (isMain) {
  const repoIdArg = process.argv[2];
  const datasetArg = process.argv[3] || path.resolve("src/eval/dataset.example.json");

  if (repoIdArg) {
    await connectDB(env.MONGO_URI);
    const exists = await Repository.exists({ _id: repoIdArg });
    if (!exists) {
      console.error(`Repository not found: ${repoIdArg}`);
      process.exit(1);
    }
  }

  await runEvaluation({ repoId: repoIdArg, datasetPath: datasetArg, k: 5 });
  process.exit(0);
}
