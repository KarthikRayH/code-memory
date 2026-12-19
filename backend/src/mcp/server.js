// MCP stdio uses stdout exclusively for JSON-RPC frames.
// Redirect console.log -> stderr so imported helpers never corrupt the protocol.
console.log = (...args) => console.error(...args);

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { env } from "../config/env.js";
import { connectDB } from "../config/db.js";
import File from "../models/file.js";
import Chunk from "../models/chunk.js";
import { answerQuestion } from "../services/retrieval.js";
import { generateRawText } from "../services/ai.js";
import {
  explainChanges,
  getRecentCommits,
  predictImpact,
} from "../services/git-history.js";

function toTextResult(data) {
  return {
    content: [
      {
        type: "text",
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

const server = new McpServer({
  name: "code-memory",
  version: "1.0.0",
});

server.registerTool(
  "search_code",
  {
    description:
      "Ask a question about an indexed repository and get an answer with file and line citations.",
    inputSchema: {
      repoId: z.string().describe("MongoDB Repository _id"),
      question: z.string().min(3).describe("Question about the codebase"),
      topK: z.number().int().min(1).max(15).optional(),
    },
  },
  async ({ repoId, question, topK }) => {
    const result = await answerQuestion(repoId, question, {
      topK: topK ?? 5,
    });
    return toTextResult(result);
  }
);

server.registerTool(
  "explain_file",
  {
    description:
      "Explain what a specific file does, its exports, dependencies, and structure.",
    inputSchema: {
      repoId: z.string().describe("MongoDB Repository _id"),
      filePath: z.string().describe("Relative file path inside the repo"),
    },
  },
  async ({ repoId, filePath }) => {
    const file = await File.findOne({ repoId, path: filePath }).lean();
    if (!file) {
      return toTextResult(`File not found in index: ${filePath}`);
    }

    const chunks = await Chunk.find({ fileId: file._id })
      .sort({ startLine: 1 })
      .select("-embedding")
      .lean();

    const code = chunks
      .map((c) => `// Lines ${c.startLine}-${c.endLine}\n${c.content}`)
      .join("\n\n");

    const explanation = await generateRawText({
      contents: `File: ${file.path} (${file.language}, ${file.lineCount} lines)\nImports: ${(file.imports || []).join(", ")}\nExports: ${(file.exports || []).join(", ")}\n\nCode:\n${code.slice(0, 12000)}`,
      systemInstruction:
        "Explain clearly what this file is responsible for, its main functions/classes, and how it connects to other modules.",
    });

    return toTextResult({
      filePath: file.path,
      language: file.language,
      lineCount: file.lineCount,
      imports: file.imports,
      exports: file.exports,
      explanation,
    });
  }
);

server.registerTool(
  "find_usages",
  {
    description:
      "Find direct and transitive files that import a given file (impact analysis: what might break).",
    inputSchema: {
      repoId: z.string().describe("MongoDB Repository _id"),
      filePath: z.string().describe("Relative file path to analyze"),
    },
  },
  async ({ repoId, filePath }) => {
    const impact = await predictImpact(repoId, filePath);
    if (!impact) {
      return toTextResult(`File not found in index: ${filePath}`);
    }
    return toTextResult(impact);
  }
);

server.registerTool(
  "recent_changes",
  {
    description:
      "Show recent git commits or answer what changed and why using indexed commit history.",
    inputSchema: {
      repoId: z.string().describe("MongoDB Repository _id"),
      question: z
        .string()
        .optional()
        .describe("Optional question about why or what changed"),
      limit: z.number().int().min(1).max(25).optional(),
    },
  },
  async ({ repoId, question, limit }) => {
    if (question) {
      const result = await explainChanges(repoId, question, limit ?? 8);
      return toTextResult(result);
    }
    const commits = await getRecentCommits(repoId, limit ?? 10);
    return toTextResult({ commits });
  }
);

await connectDB(env.MONGO_URI);
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("Code Memory MCP server running on stdio");
