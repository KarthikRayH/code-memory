import mongoose from "mongoose";

const fileSchema = new mongoose.Schema(
  {
    repoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Repository",
      required: true,
    },
    path: { type: String, required: true, trim: true }, // e.g. src/routes/auth.js
    language: { type: String },
    hash: { type: String, required: true }, // SHA-256 of file content
    imports: { type: [String], default: [] },
    exports: { type: [String], default: [] },
    lineCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

fileSchema.index({ repoId: 1, path: 1 }, { unique: true });

const File = mongoose.model("File", fileSchema);

export default File;