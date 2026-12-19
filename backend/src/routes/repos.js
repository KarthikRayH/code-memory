import express from "express";
import { z } from "zod";
import { requireApiKey } from "../middleware/auth.js";
import { AppError } from "../middleware/error-handler.js";
import { expensiveLimiter } from "../middleware/rate-limit.js";
import Chunk from "../models/chunk.js";
import File from "../models/file.js";
import Repository from "../models/repository.js";
import QueryLog from "../models/query-log.js";
import { ingestRepository } from "../services/ingest.js";
import { answerQuestion } from "../services/retrieval.js";
import { enqueueIngest, getIngestJob } from "../queues/ingest-queue.js";
import {
  explainChanges,
  getRecentCommits,
  predictImpact,
} from "../services/git-history.js";

const router = express.Router();
router.use(requireApiKey);

const ingestSchema = z.object({
  repoUrl: z
    .string()
    .trim()
    .url()
    .refine(
      (u) => /^https:\/\/github\.com\/[\w-]+\/(?!\.{1,2}\/?$)[\w.-]+\/?$/.test(u),
      "Enter a repository URL such as https://github.com/owner/repo"
    ),
});

const querySchema = z.object({
  question: z.string().trim().min(3, "Question must be at least 3 characters"),
  topK: z.number().int().min(1).max(15).default(5),
});

const feedbackSchema = z.object({
  feedback: z.enum(["helpful", "unhelpful"]),
});

// Enqueue background ingestion by default (202); pass ?sync=true to run inline
router.post("/", expensiveLimiter, async (req, res) => {
  const { repoUrl } = ingestSchema.parse(req.body);

  if (req.query.sync === "true") {
    const result = await ingestRepository(repoUrl);
    return res.status(201).json(result);
  }

  const job = await enqueueIngest(repoUrl);
  return res.status(202).json(job);
});

router.get("/jobs/:jobId", async (req, res) => {
  const job = await getIngestJob(req.params.jobId);
  if (!job) {
    throw new AppError("Job not found", 404);
  }
  res.json(job);
});

router.patch("/query-logs/:logId/feedback", async (req, res) => {
  const { feedback } = feedbackSchema.parse(req.body);
  const log = await QueryLog.findByIdAndUpdate(
    req.params.logId,
    { $set: { feedback } },
    { returnDocument: "after" }
  ).lean();

  if (!log) {
    throw new AppError("QueryLog not found", 404);
  }
  res.json({ queryLogId: log._id, feedback: log.feedback });
});

router.get("/", async (_req, res) => {
  const repos = await Repository.find().sort({ createdAt: -1 }).lean();
  res.json({ repos });
});

router.get("/:id", async (req, res) => {
  const repo = await Repository.findById(req.params.id).lean();
  if (!repo) {
    throw new AppError("Repository not found", 404);
  }
  res.json({ repo });
});

router.post("/:id/query", expensiveLimiter, async (req, res) => {
  const { question, topK } = querySchema.parse(req.body);

  const repo = await Repository.findById(req.params.id).lean();
  if (!repo) {
    throw new AppError("Repository not found", 404);
  }
  if (repo.status !== "ready") {
    throw new AppError(`Repository is not ready (status: ${repo.status})`, 400);
  }

  const result = await answerQuestion(repo._id, question, { topK, revision: repo.updatedAt?.getTime() });
  res.json(result);
});

router.get("/:id/changes", async (req, res) => {
  const repo = await Repository.findById(req.params.id).lean();
  if (!repo) {
    throw new AppError("Repository not found", 404);
  }

  const question = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (question) {
    const result = await explainChanges(repo._id, question);
    return res.json(result);
  }

  const commits = await getRecentCommits(repo._id, 15);
  return res.json({ commits });
});

// Look up the indexed excerpt, never a client-supplied path on disk.
router.get("/:id/chunks/:chunkId", async (req, res) => {
  const chunk = await Chunk.findOne({ repoId: req.params.id, _id: req.params.chunkId })
    .select("filePath startLine endLine content -_id")
    .lean();
  if (!chunk) throw new AppError("This source has changed. Ask again for fresh references.", 404);
  res.json(chunk);
});

// Return a bounded list of indexed paths for the impact picker.
router.get("/:id/files", async (req, res) => {
  const q = z.string().trim().max(256).parse(req.query.q ?? "");
  const filter = { repoId: req.params.id };
  if (q) filter.path = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const files = await File.find(filter).select("path -_id").sort({ path: 1 }).limit(12).lean();
  res.json({ files: files.map(({ path }) => path) });
});

router.get("/:id/impact", async (req, res) => {
  const filePath = typeof req.query.file === "string" ? req.query.file.trim() : "";
  if (!filePath) {
    throw new AppError("Query parameter 'file' is required", 400);
  }

  const repo = await Repository.findById(req.params.id).lean();
  if (!repo) {
    throw new AppError("Repository not found", 404);
  }

  const impact = await predictImpact(repo._id, filePath);
  if (!impact) {
    throw new AppError(`File not found in index: ${filePath}`, 404);
  }
  res.json(impact);
});

export default router;
