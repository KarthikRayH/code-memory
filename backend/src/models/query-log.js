import mongoose from "mongoose";

// One entry per piece of evidence used in the answer
const citationSchema = new mongoose.Schema(
    {
        chunkId: { type: mongoose.Schema.Types.ObjectId, ref: "Chunk" },
        filePath: { type: String },   // e.g. backend/payment.js
        startLine: { type: Number },
        endLine: { type: Number },
        score: { type: Number },      // how close the match was
    },
    { _id: false }
);

const queryLogSchema = new mongoose.Schema(
    {
        repoId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Repository",
            required: true,
        },
        question: { type: String, required: true, trim: true },
        answer: { type: String },
        citations: { type: [citationSchema], default: [] },
        latencyMs: { type: Number },
        feedback: {
            type: String,
            enum: ["helpful", "unhelpful", null],
            default: null,
        },
    },
    { timestamps: true }
);

queryLogSchema.index({ repoId: 1, createdAt: -1 });

const QueryLog = mongoose.model("QueryLog", queryLogSchema);
export default QueryLog;