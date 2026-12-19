import IORedis from "ioredis";
import { env } from "./env.js";

export function createRedisConnection() {
  const conn = new IORedis(env.REDIS_URL, {
    // BullMQ requires maxRetriesPerRequest to be null on blocking connections
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });

  conn.on("error", (err) => {
    console.warn("Redis error:", err.message);
  });

  return conn;
}
