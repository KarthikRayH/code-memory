import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { ensureSearchIndexes } from "./config/indexes.js";
import repoRoutes from "./routes/repos.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { apiLimiter } from "./middleware/rate-limit.js";
import { logger, requestLogger } from "./utils/logger.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(requestLogger);

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    dbState: mongoose.connection.readyState,
  });
});

app.use("/api", apiLimiter);
app.use("/api/repos", repoRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

async function start() {
  await connectDB(env.MONGO_URI);
  await ensureSearchIndexes();

  const server = app.listen(env.PORT, () => {
    logger.info("server_started", { mode: env.NODE_ENV, port: env.PORT });
  });

  const shutdown = async (signal) => {
    logger.info("server_stopping", { signal });
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start();
