import mongoose from "mongoose";

const repositorySchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        repoUrl: { type: String, required: true, unique: true, trim: true },
        localPath: { type: String },
        defaultBranch: { type: String, default: "main" },
        lastIndexedCommit: { type: String },
        status: {
            type: String,
            enum: ["pending", "indexing", "ready", "failed"],
            default: "pending",
        },
        errorMessage: { type: String },
        stats: {
            totalFiles: { type: Number, default: 0 },
            totalChunks: { type: Number, default: 0 },
            totalCommits: { type: Number, default: 0 },
        },
    },
    { timestamps: true }
);

const Repository = mongoose.model("Repository", repositorySchema);
export default Repository;