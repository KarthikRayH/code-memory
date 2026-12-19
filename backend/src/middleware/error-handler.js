import { ZodError } from "zod";
import { env } from "../config/env.js";

export class AppError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.statusCode = statusCode;
    }
}

export function notFoundHandler(req, res, next) {
    next(new AppError(
        `Route not found: ${req.originalUrl}`, 404
    ));
}

export function errorHandler(err, req, res, next) {

    if (err instanceof ZodError) {
        return res.status(400).json({
            error: "Validation error",
            details: err.issues
        });
    }

    if (err.name === "CastError") {
        return res.status(400).json({
            error: "Invalid ID format"
        });
    }

    const status = err.statusCode || 500;

    if (status >= 500) console.error(err.message);

    const response = {
        error: err.message || "Internal server error"
    };

    if (env.NODE_ENV === "development") {
        response.stack = err.stack;
    }

    return res.status(status).json(response);
}