// An older index may have stripped blank lines from the edge of a window.
// In that case its stored range is reliable, but its individual offsets are not.
function numberedLines(chunk) {
  const lines = chunk.content.split("\n");
  return lines.length === chunk.endLine - chunk.startLine + 1 ? lines : null;
}

export function codeContext(chunks) {
  return chunks
    .map((chunk, index) => {
      const lines = numberedLines(chunk);
      const content = lines
        ? lines.map((line, i) => `L${chunk.startLine + i} | ${line}`).join("\n")
        : chunk.content;
      return `[S${index + 1}] ${chunk.filePath}\n${content}`;
    })
    .join("\n\n");
}

// Resolve source identifiers against the actual results. If a model provides
// an invalid range, cite the full indexed excerpt instead of invented lines.
export function resolveCitations(text, chunks) {
  return text.replace(/\[([^\[\]\n]+)\]/g, (raw, group) => {
    const refs = group
      .split(/[,;]/)
      .map((part) => part.trim().match(/^S(\d+)(?::L?(\d+)(?:[-–]L?(\d+))?)?$/i));
    if (refs.some((ref) => !ref)) return raw;
    return refs
      .map(([, source, from, to]) => {
        const chunk = chunks[Number(source) - 1];
        if (!chunk) return "[source unavailable]";
        const start = Number(from);
        const end = Number(to ?? from);
        const valid =
          start >= chunk.startLine && start <= end && end <= chunk.endLine && numberedLines(chunk);
        const range = valid ? `${start}-${end}` : `${chunk.startLine}-${chunk.endLine}`;
        return `[${chunk.filePath}:${range}]`;
      })
      .join(" ");
  });
}
