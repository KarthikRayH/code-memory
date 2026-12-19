import Parser from "web-tree-sitter";
import path from "node:path";

let initPromise = null; // shared promise so concurrent calls only init once
const languageCache = new Map(); // wasm file name -> loaded grammar

const WASM_FILES = {
  javascript: "tree-sitter-javascript.wasm",
  typescript: "tree-sitter-typescript.wasm",
  python: "tree-sitter-python.wasm",
  java: "tree-sitter-java.wasm",
};

const MAX_AST_CHUNK_LINES = 120;
const FALLBACK_WINDOW_LINES = 80;
const FALLBACK_OVERLAP_LINES = 15;

export async function getLanguageParser(language, filePath = "") {
  if (!initPromise) {
    initPromise = Parser.init();
  }
  await initPromise;

  let wasmFile = WASM_FILES[language];
  if (language === "typescript" && filePath.endsWith(".tsx")) {
    wasmFile = "tree-sitter-tsx.wasm";
  }

  if (!wasmFile) return null;

  if (!languageCache.has(wasmFile)) {
    const wasmPath = path.resolve(
      "node_modules/tree-sitter-wasms/out",
      wasmFile
    );
    const loaded = await Parser.Language.load(wasmPath);
    languageCache.set(wasmFile, loaded);
  }

  const parser = new Parser();
  parser.setLanguage(languageCache.get(wasmFile));
  return parser;
}

function chunkByLines(
  lines,
  baseStartLine = 1,
  maxLines = FALLBACK_WINDOW_LINES,
  overlap = FALLBACK_OVERLAP_LINES,
  symbolName = null,
  symbolType = "other"
) {
  const chunks = [];
  const step = Math.max(1, maxLines - overlap);

  for (let i = 0; i < lines.length; i += step) {
    const slice = lines.slice(i, i + maxLines);
    const content = slice.join("\n").trim();
    if (!content) continue;

    chunks.push({
      symbolName,
      symbolType,
      startLine: baseStartLine + i,
      endLine: baseStartLine + i + slice.length - 1,
      content,
    });

    if (i + maxLines >= lines.length) break;
  }

  return chunks;
}

function stripQuotes(text) {
  return text.replace(/^['"`]|['"`]$/g, "");
}

function getIdentifierName(node) {
  if (!node) return null;
  const nameNode =
    node.childForFieldName("name") ||
    node.namedChildren.find(
      (c) => c.type === "identifier" || c.type === "property_identifier"
    );
  return nameNode ? nameNode.text : null;
}

function pushChunkWithSizeGuard(chunks, node, symbolName, symbolType) {
  const startLine = node.startPosition.row + 1;
  const endLine = node.endPosition.row + 1;
  const lineCount = endLine - startLine + 1;

  if (lineCount > MAX_AST_CHUNK_LINES) {
    const split = chunkByLines(
      node.text.split("\n"),
      startLine,
      FALLBACK_WINDOW_LINES,
      FALLBACK_OVERLAP_LINES,
      symbolName,
      symbolType
    );
    chunks.push(...split);
    return;
  }

  const content = node.text.trim();
  if (!content) return;

  chunks.push({
    symbolName,
    symbolType,
    startLine,
    endLine,
    content,
  });
}

function walkAst(node, { chunks, imports, exports }) {
  switch (node.type) {
    // JS/TS imports: `import x from "./foo"` & Python `import os`
    case "import_statement": {
      const source = node.childForFieldName("source");
      if (source) {
        imports.add(stripQuotes(source.text));
      } else {
        for (const child of node.namedChildren) {
          if (child.type === "dotted_name") imports.add(child.text);
          if (child.type === "aliased_import") {
            const name = child.childForFieldName("name");
            if (name) imports.add(name.text);
          }
        }
      }
      break;
    }

    // CommonJS require("./foo")
    case "call_expression": {
      const fn = node.childForFieldName("function");
      const args = node.childForFieldName("arguments");
      if (fn?.text === "require" && args?.namedChildren?.[0]) {
        const arg = args.namedChildren[0];
        if (arg.type === "string") imports.add(stripQuotes(arg.text));
      }
      break;
    }

    // Python `from x import y`
    case "import_from_statement": {
      const mod = node.childForFieldName("module_name");
      if (mod) imports.add(mod.text);
      break;
    }

    // JS/TS exports
    case "export_statement": {
      const decl = node.childForFieldName("declaration");
      if (decl) {
        const name = getIdentifierName(decl);
        if (name) {
          exports.add(name);
        } else if (
          decl.type === "lexical_declaration" ||
          decl.type === "variable_declaration"
        ) {
          for (const d of decl.namedChildren) {
            const varName = getIdentifierName(d);
            if (varName) exports.add(varName);
          }
        }
      }
      // Recurse into export_statement so exported functions/classes become chunks
      for (const child of node.namedChildren) {
        walkAst(child, { chunks, imports, exports });
      }
      return;
    }

    case "function_declaration":
    case "function_definition": {
      pushChunkWithSizeGuard(
        chunks,
        node,
        getIdentifierName(node),
        "function"
      );
      return;
    }

    case "class_declaration":
    case "class_definition": {
      pushChunkWithSizeGuard(chunks, node, getIdentifierName(node), "class");
      // Also extract individual methods inside large classes
      const body = node.childForFieldName("body");
      if (body) {
        for (const child of body.namedChildren) {
          if (
            child.type === "method_definition" ||
            child.type === "function_definition"
          ) {
            walkAst(child, { chunks, imports, exports });
          }
        }
      }
      return;
    }

    case "method_definition": {
      pushChunkWithSizeGuard(chunks, node, getIdentifierName(node), "method");
      return;
    }

    // Arrow functions assigned to const/let: const verifyJwt = async (req) => { ... }
    case "lexical_declaration":
    case "variable_declaration": {
      for (const declarator of node.namedChildren) {
        if (declarator.type !== "variable_declarator") continue;
        const value = declarator.childForFieldName("value");
        if (
          value &&
          (value.type === "arrow_function" ||
            value.type === "function_expression" ||
            value.type === "function")
        ) {
          const name = getIdentifierName(declarator);
          pushChunkWithSizeGuard(chunks, node, name, "function");
          return;
        }
      }
      break;
    }
  }

  for (const child of node.namedChildren) {
    walkAst(child, { chunks, imports, exports });
  }
}

export async function parseAndChunkFile({ content, language, path: filePath }) {
  const imports = new Set();
  const exports = new Set();
  const chunks = [];

  const parser = await getLanguageParser(language, filePath);

  if (!parser) {
    return {
      chunks: chunkByLines(content.split("\n")),
      imports: [],
      exports: [],
    };
  }

  let tree;
  try {
    tree = parser.parse(content);
    walkAst(tree.rootNode, { chunks, imports, exports });
  } finally {
    // Free WASM linear memory immediately (JS GC does not track WASM heap)
    if (tree) tree.delete();
    parser.delete();
  }

  // Fallback for files with only top-level code (e.g., routes/config files)
  if (chunks.length === 0) {
    return {
      chunks: chunkByLines(content.split("\n")),
      imports: Array.from(imports),
      exports: Array.from(exports),
    };
  }

  return {
    chunks,
    imports: Array.from(imports),
    exports: Array.from(exports),
  };
}
