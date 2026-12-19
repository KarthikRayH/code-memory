// Illustrative fixtures only. Demo interactions never contact the API.
const examples = [
  {
    name: "vercel/next.js",
    totals: [12438, 48612, 50],
    topics: [
      [
        "How does routing work?",
        "The App Router maps nested folders to URL segments. A page supplies the leaf component, and each layout wraps the segments below it. On navigation, the client router updates the changed segments and preserves shared layouts.",
        "packages/next/src/client/components/app-router.tsx",
        "AppRouter",
        "Preserve shared layouts during client navigation",
      ],
      [
        "Where is caching handled?",
        "The incremental cache coordinates reads, writes and revalidation. The server checks for a stored response, evaluates its freshness and can regenerate stale entries in the background.",
        "packages/next/src/server/lib/incremental-cache/index.ts",
        "IncrementalCache",
        "Deduplicate concurrent cache revalidations",
      ],
      [
        "How are API routes resolved?",
        "A route handler exports functions named for HTTP methods. The route module selects the function for the incoming method and runs it with the request and route context.",
        "packages/next/src/server/route-modules/app-route/module.ts",
        "AppRouteRouteModule",
        "Handle unsupported HTTP methods in route handlers",
      ],
    ],
    entry: "packages/next/src/server/base-server.ts",
  },
  {
    name: "facebook/react",
    totals: [3462, 18210, 50],
    topics: [
      [
        "How does reconciliation work?",
        "The reconciler compares incoming children with the existing fiber tree. Stable keys let React match siblings and reuse work when their element types agree.",
        "packages/react-reconciler/src/ReactChildFiber.js",
        "createChildReconciler",
        "Reuse matching keyed children",
      ],
      [
        "Where is useState defined?",
        "The public hook delegates to the active dispatcher. The reconciler associates the update queue with a hook on the component's fiber.",
        "packages/react/src/ReactHooks.js",
        "useState",
        "Clarify dispatcher errors for hooks",
      ],
      [
        "How is work scheduled?",
        "The work loop chooses pending lanes and renders them before committing completed work. Concurrent rendering can yield between units of work.",
        "packages/react-reconciler/src/ReactFiberWorkLoop.js",
        "scheduleUpdateOnFiber",
        "Yield earlier during concurrent renders",
      ],
    ],
    entry: "packages/react-reconciler/src/ReactFiberBeginWork.js",
  },
  {
    name: "tailwindlabs/tailwindcss",
    totals: [983, 5610, 50],
    topics: [
      [
        "How are utilities generated?",
        "Candidate class names are parsed, matched to utility definitions and compiled into CSS declarations.",
        "packages/tailwindcss/src/utilities.ts",
        "createUtilities",
        "Expand utility coverage",
      ],
      [
        "Where are variants defined?",
        "The variant registry associates prefixes with transformations on CSS rules and defines their relative ordering.",
        "packages/tailwindcss/src/variants.ts",
        "createVariants",
        "Stabilize nested variant ordering",
      ],
      [
        "How are themes resolved?",
        "The theme stores tokens by namespace. Utilities resolve a token to a value or CSS variable when compiling a candidate.",
        "packages/tailwindcss/src/theme.ts",
        "Theme",
        "Resolve namespaced theme variables",
      ],
    ],
    entry: "packages/tailwindcss/src/index.ts",
  },
  {
    name: "vitejs/vite",
    totals: [1824, 7024, 50],
    topics: [
      [
        "How does hot reload work?",
        "A file change invalidates affected modules. The server walks importers to find update boundaries before sending updates to the browser.",
        "packages/vite/src/node/server/hmr.ts",
        "handleHMRUpdate",
        "Invalidate affected hot update boundaries",
      ],
      [
        "Where is config loaded?",
        "The config resolver loads the project configuration and merges command-line overrides with the selected mode and plugin defaults.",
        "packages/vite/src/node/config.ts",
        "resolveConfig",
        "Respect mode-specific config overrides",
      ],
      [
        "How are plugins applied?",
        "The plugin container calls hooks in order so plugins can resolve module IDs, load files and transform source.",
        "packages/vite/src/node/server/pluginContainer.ts",
        "createPluginContainer",
        "Preserve transform hook order",
      ],
    ],
    entry: "packages/vite/src/node/server/index.ts",
  },
];

export const samples = examples.map(({ name, totals, topics, entry }, index) => ({
  _id: "sample-" + index,
  name,
  topics,
  entry,
  status: "ready",
  repoUrl: "https://github.com/" + name,
  stats: { totalFiles: totals[0], totalChunks: totals[1], totalCommits: totals[2] },
}));

function match(repo, text) {
  const words = text.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  const appRouter = repo.name === "vercel/next.js" && /app router|pages router/i.test(text);
  return (
    (appRouter && repo.topics[0]) ||
    repo.topics.find((t) => t[0] === text) ||
    repo.topics.find((t) =>
      words.some(
        (word) =>
          ![
            "why",
            "how",
            "the",
            "can",
            "are",
            "and",
            "for",
            "was",
            "where",
            "does",
            "what",
            "work",
            "with",
            "from",
            "have",
            "that",
            "this",
            "when",
            "which",
            "about",
            "changes",
          ].includes(word) && (t[0] + " " + t[3] + " " + t[4]).toLowerCase().includes(word.slice(0, 5)),
      ),
    )
  );
}

export function exampleAnswer(repo, question) {
  const topic = match(repo, question);
  return {
    question,
    sample: true,
    answer:
      topic?.[1] ||
      "This demo has three example topics for " +
        repo.name +
        ". Try a question below or connect your API to search your own code.",
    citations: topic
      ? [topic[2], repo.entry].map((filePath, i) => ({
          filePath,
          startLine: i ? 18 : 42,
          endLine: i ? 36 : 91,
        }))
      : [],
  };
}

export const demo = {
  async ask(repo, question) {
    return exampleAnswer(repo, question);
  },
  async changes(repo, question) {
    const topic = question && match(repo, question);
    const commits = repo.topics.map((t, i) => ({
      sha: ["8ae0d1c", "f083b25", "63cbe91"][i],
      message: t[4],
      date: ["2026-12-16", "2026-12-15", "2026-12-14"][i],
      author: ["Alex", "Sam", "Jo"][i],
      filesChanged: [
        { path: t[2], additions: 23 + i, deletions: 7 + i },
        { path: repo.entry, additions: 3, deletions: 2 },
      ],
    }));
    const selected = commits[repo.topics.indexOf(topic)];
    const answer = selected
      ? "In this sample, " + selected.sha + " changed " + topic[3] + " to " + topic[4].toLowerCase() + "."
      : question
        ? "No sample commit matches this question. Try a term from the list below."
        : "";
    return { commits: selected ? [selected] : commits, answer };
  },
  async files(repo, path) {
    return {
      files: [...repo.topics.map((t) => t[2]), repo.entry].filter((f) =>
        f.toLowerCase().includes(path.toLowerCase()),
      ),
    };
  },
  async impact(repo, path) {
    const i = repo.topics.findIndex((t) => t[2] === path);
    if (i < 0 && path !== repo.entry) throw new Error("Choose an indexed sample file from the list.");
    const directDependents = i < 0 ? [] : [i === 0 ? repo.topics[1][2] : repo.entry];
    const transitiveDependents = i === 0 ? [{ path: repo.entry, via: directDependents[0] }] : [];
    return {
      targetFile: path,
      exports: i < 0 ? [] : [repo.topics[i][3]],
      directDependents,
      transitiveDependents,
      totalImpacted: directDependents.length + transitiveDependents.length,
    };
  },
};
