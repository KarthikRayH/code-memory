import Chunk from "../models/chunk.js";

// Lookup 1: search by MEANING
const vectorIndexSpec = {
  name: "chunk_vector_index",
  type: "vectorSearch",
  definition: {
    fields: [
      {
        type: "vector",
        path: "embedding",
        numDimensions: 768, // must match your embedding model
        similarity: "cosine",
      },
      { type: "filter", path: "repoId" },
    ],
  },
};

// Lookup 2: search by exact WORDS
const textIndexSpec = {
  name: "chunk_text_index",
  type: "search",
  definition: {
    mappings: {
      dynamic: false,
      fields: {
        repoId: { type: "objectId" },
        content: { type: "string" },
        symbolName: { type: "string" },
        filePath: { type: "string" },
      },
    },
  },
};

export async function ensureSearchIndexes() {
  try {
    // Make sure the collection exists on a brand-new database
    await Chunk.createCollection().catch(() => {});

    const existing = await Chunk.listSearchIndexes();
    const existingNames = existing.map((index) => index.name);

    for (const spec of [vectorIndexSpec, textIndexSpec]) {
      if (!existingNames.includes(spec.name)) {
        await Chunk.createSearchIndex(spec);
        console.log(`Created search index: ${spec.name}`);
      }
    }
  } catch (error) {
    // Don't crash if this MongoDB doesn't support search indexes
    console.warn("Could not set up search indexes:", error.message);
  }
}