import { Worker } from "bullmq";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { connectDB } from "../config/db.js";
import { createRedisConnection } from "../config/redis.js";
import { INGEST_QUEUE_NAME } from "../queues/ingest-queue.js";
import { ingestRepository } from "../services/ingest.js";

export function startIngestWorker() {
  const worker = new Worker(
    INGEST_QUEUE_NAME,
    async (job) => {
      const { repoUrl } = job.data;
      console.log(`[worker] Starting job ${job.id} for ${repoUrl}`);

      const result = await ingestRepository(repoUrl, {
        onProgress: async (pct) => {
          await job.updateProgress(pct);
        },
      });

      return {
        repoId: String(result.repo._id),
        status: result.repo.status,
        summary: result.summary,
      };
    },
    {
      connection: createRedisConnection(),
      concurrency: 2,
    }
  );

  worker.on("completed", (job) => {
    console.log(`[worker] Job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[worker] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}

// Allow running as a standalone worker process: `node src/workers/ingest-worker.js`
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await connectDB(env.MONGO_URI);
  startIngestWorker();
  console.log("[worker] Listening for repo-ingest jobs...");
}
