import crypto from "node:crypto";

function writeLog(level, message, meta = {}) {
  const payload = {
    time: new Date().toISOString(),
    level,
    message,
    ...meta,
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (msg, meta) => writeLog("info", msg, meta),
  warn: (msg, meta) => writeLog("warn", msg, meta),
  error: (msg, meta) => writeLog("error", msg, meta),
};

export function requestLogger(req, res, next) {
  const reqId = crypto.randomUUID().slice(0, 8);
  const start = Date.now();
  req.reqId = reqId;
  res.setHeader("x-request-id", reqId);

  res.on("finish", () => {
    logger.info("http_request", {
      reqId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
    });
  });

  next();
}
