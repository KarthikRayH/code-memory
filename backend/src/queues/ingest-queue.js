import { Queue } from "bullmq";
import { createRedisConnection } from "../config/redis.js";

export const INGEST_QUEUE_NAME = "repo-ingest";

let queueInstance = null;

export function getIngestQueue() {
  if (!queueInstance) {
    queueInstance = new Queue(INGEST_QUEUE_NAME, {
      connection: createRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 5000,
        },
        removeOnComplete: 50,
        removeOnFail: 50,
      },
    });
  }
  return queueInstance;
}

export async function enqueueIngest(repoUrl) {
  const queue = getIngestQueue();
  const job = await queue.add("ingest-repo", { repoUrl });
  return {
    jobId: job.id,
    repoUrl,
    status: "queued",
  };
}

export async function getIngestJob(jobId) {
  const queue = getIngestQueue();
  const job = await queue.getJob(jobId);
  if (!job) return null;

  const state = await job.getState();
  return {
    jobId: job.id,
    repoUrl: job.data?.repoUrl,
    state,
    progress: job.progress,
    failedReason: job.failedReason || null,
    result: job.returnvalue || null,
  };
}
