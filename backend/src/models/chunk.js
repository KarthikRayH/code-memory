import mongoose from "mongoose";

const chunkSchema = new mongoose.Schema(
    {
        repoId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Repository",
            required: true,
        },
        fileId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "File",
            required: true,
        },
        filePath: { type: String, required: true }, // e.g. backend/auth.js
        symbolName: { type: String },               // e.g. verifyToken
        symbolType: {
            type: String,
            enum: ["function", "class", "method", "other"],
            default: "other",
        },
        startLine: { type: Number, required: true },
        endLine: { type: Number, required: true },
        content: { type: String, required: true },  // the actual code text
        embedding: { type: [Number], default: [] }, // the meaning, as numbers
    },
    { timestamps: true }
);

chunkSchema.index({ repoId: 1, fileId: 1 });

const Chunk = mongoose.model("Chunk", chunkSchema);
export default Chunk;