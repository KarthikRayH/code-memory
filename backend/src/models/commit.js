import mongoose from "mongoose";

const fileChangeSchema = new mongoose.Schema(
    {
        path: { type: String, required: true, trim: true },
        status: { type: String, enum: ["added", "modified", "deleted", "renamed"] },
        additions: { type: Number, default: 0 },
        deletions: { type: Number, default: 0 },
    },
    { _id: false }
);

const commitSchema = new mongoose.Schema(
    {
        repoId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Repository",
            required: true,
        },
        sha: {
            type: String,
            required: true,
            trim: true,
        },
        author: {
            type: String,
            trim: true,
        },
        date: {
            type: Date,
        },
        message: {
            type: String,
            required: true,
        },
        filesChanged: {
            type: [fileChangeSchema],
            default: [],
        },
        diffSummary: { type: String },
        prNumber: { type: Number },
        prTitle: { type: String },
        prDescription: { type: String },
        embedding: { type: [Number], default: [] },
    },
    { timestamps: true }
);

commitSchema.index({ repoId: 1, sha: 1 }, { unique: true });
commitSchema.index({ repoId: 1, date: -1 });

const Commit = mongoose.model("Commit", commitSchema);
export default Commit;
